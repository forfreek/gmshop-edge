import { describe, expect, it, vi } from "vitest";
import { epayCredentialSchema } from "#/features/shop-payments/provider";
import {
	epayPaymentProvider,
	signEpay,
} from "#/features/shop-payments/providers/epay";

const credential = {
	baseUrl: "https://pay.example/epay/",
	pid: "1000",
	secretKey: "test-merchant-key",
};
const merchantId = "11111111111141118111111111111111";
const order = {
	code: 1,
	pid: 1000,
	trade_no: "platform-1",
	out_trade_no: merchantId,
	money: "123.45",
	status: 1,
};

describe("EPay V1 merchant protocol", () => {
	it("rejects malformed service URLs without throwing outside Zod", () => {
		expect(
			epayCredentialSchema.safeParse({ ...credential, baseUrl: "invalid" })
				.success,
		).toBe(false);
	});
	it.each([
		"https://pay.example/epay?key=secret",
		"https://pay.example/epay#fragment",
	])("rejects an ambiguous service URL %s", (baseUrl) => {
		expect(
			epayCredentialSchema.safeParse({ ...credential, baseUrl }).success,
		).toBe(false);
	});

	it.each([
		[`epay-order:${merchantId}`, "out_trade_no", merchantId, 1, "succeeded"],
		["platform-1", "trade_no", "platform-1", 0, "pending"],
	] as const)(
		"queries %s with the correct merchant API reference",
		async (reference, field, value, status, expected) => {
			const fetcher = vi.fn(async (input: RequestInfo | URL) => {
				const url = new URL(String(input));
				expect(url.origin + url.pathname).toBe(
					"https://pay.example/epay/api.php",
				);
				expect(Object.fromEntries(url.searchParams)).toEqual({
					act: "order",
					pid: "1000",
					key: credential.secretKey,
					[field]: value,
				});
				return Response.json({ ...order, status });
			});
			await expect(
				epayPaymentProvider.queryPayment(reference, credential, fetcher),
			).resolves.toEqual({
				status: expected,
				amountMinor: "12345",
				currency: null,
			});
		},
	);

	it.each([
		{ code: -1 },
		{ pid: 2000 },
		{ trade_no: "another-order" },
		{ status: 2 },
		{ money: "1.001" },
	])("rejects invalid order responses %j", async (change) => {
		await expect(
			epayPaymentProvider.queryPayment("platform-1", credential, async () =>
				Response.json({ ...order, ...change }),
			),
		).rejects.toMatchObject({ code: "payment_provider_invalid_response" });
	});

	it("rejects a merchant order mismatch", async () => {
		await expect(
			epayPaymentProvider.queryPayment(
				`epay-order:${merchantId}`,
				credential,
				async () => Response.json({ ...order, out_trade_no: "other" }),
			),
		).rejects.toMatchObject({ code: "payment_provider_invalid_response" });
	});

	it.each([
		[404, "epay_endpoint_missing"],
		[403, "epay_access_denied"],
	] as const)(
		"classifies HTTP %s without exposing the URL",
		async (status, code) => {
			await expect(
				epayPaymentProvider.checkHealth(
					credential,
					async () => new Response("private", { status }),
				),
			).rejects.toMatchObject({ code });
		},
	);
	it("redacts failed requests", async () => {
		await expect(
			epayPaymentProvider.checkHealth(credential, async () => {
				throw new Error(credential.secretKey);
			}),
		).rejects.toMatchObject({ code: "outbound_request_failed" });
	});
	it("checks merchant identity and enabled status through act=query", async () => {
		const fetcher = vi.fn(async (input: RequestInfo | URL) => {
			const url = new URL(String(input));
			expect(url.pathname).toBe("/epay/api.php");
			expect(Object.fromEntries(url.searchParams)).toEqual({
				act: "query",
				pid: "1000",
				key: credential.secretKey,
			});
			return Response.json({ code: 1, pid: "1000", active: 1 });
		});
		await expect(
			epayPaymentProvider.checkHealth(credential, fetcher),
		).resolves.toBeUndefined();
	});

	it.each([
		[{ code: -1, pid: 1000, active: 1 }, "epay_merchant_rejected"],
		[{ code: 1, pid: 1001, active: 1 }, "epay_pid_mismatch"],
		[{ code: 1, pid: 1000, active: 0 }, "epay_merchant_disabled"],
	])("rejects unavailable merchant %j", async (response, code) => {
		await expect(
			epayPaymentProvider.checkHealth(credential, async () =>
				Response.json(response),
			),
		).rejects.toMatchObject({ code });
	});

	it("does not expose merchant API responses in structured errors", async () => {
		await expect(
			epayPaymentProvider.checkHealth(credential, async () =>
				Response.json({ code: -1, msg: credential.secretKey }),
			),
		).rejects.toMatchObject({
			message: "Merchant query rejected",
		});
	});

	it.each(["signature", "pid"])(
		"rejects an invalid callback %s",
		async (change) => {
			const params = {
				pid: change === "pid" ? "1001" : "1000",
				trade_no: "platform-1",
				out_trade_no: merchantId,
				money: "123.45",
				trade_status: "TRADE_SUCCESS",
				sign_type: "MD5",
			};
			const sign =
				change === "signature"
					? "invalid"
					: signEpay(params, credential.secretKey);
			const request = new Request(
				`https://shop.example/webhook?${new URLSearchParams({ ...params, sign })}`,
			);
			await expect(
				epayPaymentProvider.parseWebhook(request, credential),
			).rejects.toMatchObject({ code: "invalid_payment_signature" });
		},
	);
});
