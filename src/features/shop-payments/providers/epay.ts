import { z } from "zod";
import type { PaymentProviderAdapter } from "#/features/shop-payments/provider";
import { epayCredentialSchema } from "#/features/shop-payments/provider";
import { sha256Hex } from "#/features/shop-payments/signature";
import { DomainError } from "#/lib/domain-error";
import { decimalToMinor, minorToDecimal } from "#/lib/units";
import {
	epusdtFetch,
	epusdtMerchantOrderId,
	manualRefundMethods,
	parseEpusdtJson,
	signEpusdt,
	verifyEpusdtSignature,
} from "./epusdt";

// Before the callback supplies trade_no, keep an explicitly tagged merchant
// reference. Existing attempts and settled payments still contain trade_no.
const merchantReferencePrefix = "epay-order:";

const orderResponseSchema = z.object({
	code: z.literal(1),
	pid: z.union([z.string(), z.number().int()]).transform(String),
	trade_no: z.string().min(1),
	out_trade_no: z.string().min(1),
	money: z.string().regex(/^\d+(?:\.\d{1,2})?$/),
	status: z.union([z.literal(0), z.literal(1)]),
});

const merchantResponseSchema = z.object({
	code: z.literal(1),
	pid: z.union([z.string(), z.number().int()]).transform(String),
	active: z.union([z.literal(0), z.literal(1)]),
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
		if (input.currencyDecimals !== 2)
			throw new DomainError(
				"payment_currency_unsupported",
				400,
				"EPay V1 requires a currency with two decimal places",
			);
		const merchantOrderId = epusdtMerchantOrderId(input.attemptId);
		const params: Record<string, string> = {
			pid: credential.pid,
			money: minorToDecimal(input.amountMinor, input.currencyDecimals),
			out_trade_no: merchantOrderId,
			notify_url: input.webhookUrl,
			return_url: input.successUrl,
			name: input.description,
			type: credential.paymentMethod,
			currency: input.currency.toLowerCase(),
			sign_type: "MD5",
		};
		if (input.defaultToken && input.defaultNetwork) {
			params.token = input.defaultToken;
			params.network = input.defaultNetwork;
		}
		params.sign = signEpusdt(
			params,
			credential.secretKey,
			new Set(["sign", "sign_type"]),
		);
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
			currency: null,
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
		verifyEpusdtSignature(params, credential.secretKey, "sign");
		const event = callbackSchema.parse(params);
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
			currency: null,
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
		const parsed = merchantResponseSchema.safeParse(
			await parseEpusdtJson(response),
		);
		if (
			!parsed.success ||
			parsed.data.pid !== credential.pid ||
			parsed.data.active !== 1
		)
			throw invalidProviderResponse();
	},
};
