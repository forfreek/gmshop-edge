import { Miniflare } from "miniflare";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sitemapResponse } from "#/features/seo/server/sitemap";
import { applyMigrations } from "./migrations";

describe("sitemap D1 visibility and query plan", () => {
	let miniflare: Miniflare;
	let db: D1Database;
	const ids = Array.from(
		{ length: 5 },
		(_, index) => `11111111-1111-4111-8111-11111111111${index}`,
	);
	beforeAll(async () => {
		miniflare = new Miniflare({
			modules: true,
			script: "export default { fetch() { return new Response('ok') } }",
			d1Databases: { DB: crypto.randomUUID() },
		});
		db = await miniflare.getD1Database("DB");
		await applyMigrations(db);
		for (const [index, status] of [
			"active",
			"draft",
			"trashed",
			"active",
			"active",
		].entries()) {
			await db
				.prepare(
					"INSERT INTO products (id, name, product_type, status, trashed_at, sort_order, created_at, updated_at) VALUES (?, 'Product', 'stock', ?, ?, 1, 1, 1700000000000)",
				)
				.bind(ids[index], status, status === "trashed" ? 1 : null)
				.run();
			if (index < 4)
				await db
					.prepare(
						"INSERT INTO product_sellable_items (id, product_id, name, currency, currency_decimals, price_minor, sort_order, enabled, created_at, updated_at) VALUES (?, ?, 'Default', 'CNY', 2, '100', 1, ?, 1, 1)",
					)
					.bind(`item-${index}`, ids[index], index === 3 ? 0 : 1)
					.run();
		}
	}, 60_000);
	afterAll(async () => miniflare?.dispose());
	it("only exposes active products with enabled sellable items and immediately reflects unpublishing", async () => {
		const request = new Request("https://digitadepot.com/sitemap.xml");
		const body = await (await sitemapResponse(request, db)).text();
		expect(body).toContain(`/products/${ids[0]}`);
		for (const id of ids.slice(1))
			expect(body).not.toContain(`/products/${id}`);
		await db
			.prepare("UPDATE products SET status = 'draft' WHERE id = ?")
			.bind(ids[0])
			.run();
		expect(await (await sitemapResponse(request, db)).text()).not.toContain(
			`/products/${ids[0]}`,
		);
	});
	it("uses existing indexes without a temporary sort", async () => {
		const plan = await db
			.prepare(
				"EXPLAIN QUERY PLAN SELECT p.id, p.updated_at FROM products p WHERE p.status = 'active' AND EXISTS (SELECT 1 FROM product_sellable_items s WHERE s.product_id = p.id AND s.enabled = 1) ORDER BY p.sort_order, p.id LIMIT 1000 OFFSET 0",
			)
			.all<{ detail: string }>();
		const details = plan.results.map((row) => row.detail).join("\n");
		expect(details).toContain("products_status_sort_idx");
		expect(details).toContain(
			"product_sellable_items_product_enabled_sort_idx",
		);
		expect(details).not.toContain("TEMP B-TREE");
	});
});
