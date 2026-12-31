import { md5 } from "@noble/hashes/legacy.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { z } from "zod";
import type { PaymentProviderAdapter } from "#/features/shop-payments/provider";
import { epayCredentialSchema } from "#/features/shop-payments/provider";
import {
	constantTimeEqual,
	sha256Hex,
} from "#/features/shop-payments/signature";
import { DomainError } from "#/lib/domain-error";
import { decimalToMinor } from "#/lib/units";
import {
	epusdtFetch,
	epusdtMerchantOrderId,
	manualRefundMethods,
	parseEpusdtJson,
} from "./epusdt";

// Before the callback supplies trade_no, keep an explicitly tagged merchant
// reference. Existing attempts and settled payments still contain trade_no.
const merchantReferencePrefix = "epay-order:";

export function signEpay(params: Record<string, string>, secretKey: string) {
	const canonical = Object.keys(params)
		.filter(
			(key) => key !== "sign" && key !== "sign_type" && params[key] !== "",
		)
		.sort()
		.map((key) => `${key}=${params[key]}`)
		.join("&");
	return bytesToHex(md5(new TextEncoder().encode(canonical + secretKey)));
}

export function isChangsheng({ baseUrl }: { baseUrl: string }) {
	return ["changshengpay.com", "www.changshengpay.com"].includes(
		new URL(baseUrl).hostname,
	);
}
const flag = z
	.union([z.literal(1), z.literal(0), z.literal("1"), z.literal("0")])
	.transform(Number);
const orderResponseSchema = z.object({
	code: z.union([z.literal(1), z.literal("1")]),
	pid: z.union([z.string(), z.number().int()]).transform(String),
	trade_no: z.string().min(1),
	out_trade_no: z.string().min(1),
	money: z.string().regex(/^\d+(?:\.\d{1,2})?$/),
	status: flag,
});

const merchantResponseSchema = z.object({
	code: z.union([z.literal(1), z.literal("1")]),
	pid: z.union([z.string(), z.number().int()]).transform(String),
	active: flag,
});

function epayUrl(baseUrl: string, file: "submit.php" | "api.php") {
	return new URL(file, `${baseUrl}/`);
}

function invalidProviderResponse() {
	return new DomainError(
		"payment_provider_invalid_response",
		502,
		"Payment provider returned an invalid response",
	);
}

const callbackSchema = z.object({
	pid: z.string().min(1),
	trade_no: z.string().min(1),
	out_trade_no: z.string().min(1),
	money: z.string().regex(/^\d+(?:\.\d+)?$/),
	trade_status: z.literal("TRADE_SUCCESS"),
	sign: z.string().min(1),
	sign_type: z.string().toUpperCase().pipe(z.literal("MD5")),
});

export const epayPaymentProvider: PaymentProviderAdapter = {
	checkoutPresentation: "redirect",
	refundMode: "manual",
	async createPayment(input, rawCredential) {
		const credential = epayCredentialSchema.parse(rawCredential);
		if (
			input.currencyDecimals !== 2 ||
			(isChangsheng(credential) && input.currency !== "CNY")
		)
			throw new DomainError(
				"payment_currency_unsupported",
				400,
				"EPay V1 requires a currency with two decimal places",
			);
		const merchantOrderId = epusdtMerchantOrderId(input.attemptId);
		const cents = BigInt(input.amountMinor);
		const params: Record<string, string> = {
			pid: credential.pid,
			money: `${cents / 100n}.${(cents % 100n).toString().padStart(2, "0")}`,
			out_trade_no: merchantOrderId,
			notify_url: input.webhookUrl,
			return_url: input.successUrl,
			name: input.description,
			type: credential.paymentMethod,
			sign_type: "MD5",
		};
		params.sign = signEpay(params, credential.secretKey);
		const checkoutUrl = epayUrl(credential.baseUrl, "submit.php");
		checkoutUrl.search = new URLSearchParams(params).toString();
		return {
			providerPaymentId: `${merchantReferencePrefix}${merchantOrderId}`,
			checkoutUrl: checkoutUrl.toString(),
			expiresAt: null,
		};
	},
	async queryPayment(providerPaymentId, rawCredential, fetcher = fetch) {
		const credential = epayCredentialSchema.parse(rawCredential);
		const merchantReference = providerPaymentId.startsWith(
			merchantReferencePrefix,
		);
		const reference = merchantReference
			? providerPaymentId.slice(merchantReferencePrefix.length)
			: providerPaymentId;
		const field = merchantReference ? "out_trade_no" : "trade_no";
		const url = epayUrl(credential.baseUrl, "api.php");
		url.search = new URLSearchParams({
			act: "order",
			pid: credential.pid,
			key: credential.secretKey,
			[field]: reference,
		}).toString();
		const response = await epusdtFetch(url, {}, fetcher);
		const parsed = orderResponseSchema.safeParse(
			await parseEpusdtJson(response),
		);
		if (
			!parsed.success ||
			parsed.data.pid !== credential.pid ||
			parsed.data[field] !== reference
		)
			throw invalidProviderResponse();
		return {
			status: parsed.data.status === 1 ? "succeeded" : "pending",
			amountMinor: decimalToMinor(parsed.data.money, 2).toString(),
			currency: isChangsheng(credential) ? "CNY" : null,
		};
	},
	async parseWebhook(request, rawCredential) {
		const credential = epayCredentialSchema.parse(rawCredential);
		if (request.method !== "GET")
			throw new DomainError(
				"invalid_payment_callback",
				405,
				"Invalid payment callback method",
			);
		const url = new URL(request.url);
		const params = Object.fromEntries(url.searchParams);
		if (Object.keys(params).length !== url.searchParams.size)
			throw new DomainError(
				"invalid_payment_callback",
				400,
				"Duplicate callback fields",
			);
		if (
			!params.sign ||
			!constantTimeEqual(
				params.sign.toLowerCase(),
				signEpay(params, credential.secretKey),
			)
		)
			throw new DomainError(
				"invalid_payment_signature",
				401,
				"Invalid EPay signature",
			);
		const parsed = callbackSchema.safeParse(params);
		if (!parsed.success)
			throw new DomainError(
				"invalid_payment_callback",
				400,
				"Invalid EPay callback",
			);
		const event = parsed.data;
		if (event.pid !== credential.pid)
			throw new DomainError(
				"invalid_payment_signature",
				401,
				"Invalid payment credential",
			);
		return {
			providerEventId: `epay:${event.trade_no}:${event.trade_status}`,
			providerPaymentId: event.trade_no,
			type: "payment_succeeded",
			amountMinor: null,
			amountDecimal: event.money,
			currency: isChangsheng(credential) ? "CNY" : null,
			merchantOrderId: event.out_trade_no,
			payloadDigest: await sha256Hex(url.searchParams.toString()),
		};
	},
	...manualRefundMethods,
	async checkHealth(rawCredential, fetcher = fetch) {
		const credential = epayCredentialSchema.parse(rawCredential);
		const url = epayUrl(credential.baseUrl, "api.php");
		url.search = new URLSearchParams({
			act: "query",
			pid: credential.pid,
			key: credential.secretKey,
		}).toString();
		const response = await epusdtFetch(url, {}, fetcher);
		if (response.status === 404)
			throw new DomainError(
				"epay_endpoint_missing",
				502,
				"Merchant endpoint unavailable",
			);
		if (response.status === 401 || response.status === 403)
			throw new DomainError(
				"epay_access_denied",
				502,
				"Merchant API denied access",
			);
		const body: unknown = await parseEpusdtJson(response);
		if (
			body &&
			typeof body === "object" &&
			"code" in body &&
			(body.code === 0 ||
				body.code === -1 ||
				body.code === "0" ||
				body.code === "-1")
		)
			throw new DomainError(
				"epay_merchant_rejected",
				502,
				"Merchant query rejected",
			);
		const parsed = merchantResponseSchema.safeParse(body);
		if (!parsed.success) throw invalidProviderResponse();
		if (parsed.data.pid !== credential.pid)
			throw new DomainError(
				"epay_pid_mismatch",
				502,
				"Merchant identity mismatch",
			);
		if (!parsed.data.active)
			throw new DomainError("epay_merchant_disabled", 502, "Merchant disabled");
	},
};
