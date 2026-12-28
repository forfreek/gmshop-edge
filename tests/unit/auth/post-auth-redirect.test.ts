import { describe, expect, it } from "vitest";
import { safePostAuthRedirect } from "#/features/auth/post-auth-redirect";

describe("post-auth redirect", () => {
	it("returns storefront sign-ins without a destination to the home page", () => {
		expect(safePostAuthRedirect(undefined)).toBe("/");
		expect(safePostAuthRedirect(null)).toBe("/");
		expect(safePostAuthRedirect("")).toBe("/");
	});

	it.each([
		"/me",
		"/account/orders",
		"/checkout?quantity=2#payment",
		"/admin",
		"/admin/orders?page=2#latest",
	])("preserves an explicit return path %s", (path) => {
		expect(safePostAuthRedirect(path)).toBe(path);
	});

	it.each([
		"admin",
		"//evil.example",
		"/account/..//evil.example",
		"/\\evil.example",
		"/%5cevil.example",
		"https://evil.example/admin",
		"http://gmshop.invalid/admin",
	])("falls back for unsafe redirect %s", (value) => {
		expect(safePostAuthRedirect(value)).toBe("/");
	});
});
