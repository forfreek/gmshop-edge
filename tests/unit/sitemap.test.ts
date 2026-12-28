import { describe, expect, it, vi } from "vitest";
import { sitemapResponse } from "#/features/seo/server/sitemap";
import { createDefaultSeoHead } from "#/lib/seo";
import { absoluteSiteUrl } from "#/lib/site-url";

function database(
	count: number,
	rows: { id: string; updated_at: number }[] = [],
) {
	const bind = vi.fn().mockReturnThis();
	const prepare = vi.fn(() => ({
		first: async () => ({ count }),
		bind,
		all: async () => ({ results: rows }),
	}));
	// The integration suite runs the actual statements against the baseline.
	const db = { prepare } as unknown as D1Database;
	return { db, prepare, bind };
}

describe("storefront sitemap", () => {
	it("uses the production origin for canonical and sharing URLs", () => {
		const path = "/products/11111111-1111-4111-8111-111111111111";
		const head = createDefaultSeoHead({ path });
		expect(head.links).toContainEqual({
			rel: "canonical",
			href: `https://digitadepot.com${path}`,
		});
		expect(head.meta).toContainEqual({
			property: "og:url",
			content: `https://digitadepot.com${path}`,
		});
		expect(absoluteSiteUrl("/")).toBe("https://digitadepot.com/");
	});
	it("lists public fixed pages even when there are no products", async () => {
		const { db } = database(0);
		const response = await sitemapResponse(
			new Request("https://untrusted.example/sitemap.xml"),
			db,
		);
		const body = await response.text();
		expect(body).toContain(
			'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
		);
		expect(body.match(/<loc>/g)).toHaveLength(3);
		expect(body).toContain("https://digitadepot.com/privacy");
		expect(body).not.toContain("untrusted.example");
		expect(body).not.toContain("lastmod");
		expect(response.headers.get("content-type")).toBe(
			"application/xml; charset=utf-8",
		);
		expect(response.headers.get("cache-control")).toContain("max-age=300");
	});
	it("creates an index and bounded pages without silently truncating large catalogs", async () => {
		const row = {
			id: "11111111-1111-4111-8111-111111111111",
			updated_at: 1_700_000_000_000,
		};
		const { db, prepare, bind } = database(1_001, [row]);
		const index = await sitemapResponse(
			new Request("https://digitadepot.com/sitemap.xml"),
			db,
		);
		const indexBody = await index.text();
		expect(indexBody).toContain("<sitemapindex");
		expect(indexBody).toContain("sitemap.xml?page=2");
		expect(prepare).toHaveBeenCalledTimes(1);
		const page = await sitemapResponse(
			new Request("https://digitadepot.com/sitemap.xml?page=2"),
			db,
		);
		const body = await page.text();
		expect(bind).toHaveBeenCalledWith(1000, 1000);
		expect(body).toContain(`/products/${row.id}`);
		expect(body).toContain("<lastmod>2023-11-14T22:13:20.000Z</lastmod>");
		expect(body).not.toContain("/privacy");
	});
	it.each([
		"page=0",
		"page=-1",
		"page=1.5",
		"page=word",
		"page=50001",
		"page=1&page=2",
	])("rejects invalid pagination %s before querying D1", async (search) => {
		const { db, prepare } = database(1);
		expect(
			(
				await sitemapResponse(
					new Request(`https://digitadepot.com/sitemap.xml?${search}`),
					db,
				)
			).status,
		).toBe(400);
		expect(prepare).not.toHaveBeenCalled();
	});
	it("returns 404 for nonexistent pages", async () => {
		const { db, prepare } = database(0);
		expect(
			(
				await sitemapResponse(
					new Request("https://digitadepot.com/sitemap.xml?page=2"),
					db,
				)
			).status,
		).toBe(404);
		expect(prepare).toHaveBeenCalledTimes(1);
	});
});
