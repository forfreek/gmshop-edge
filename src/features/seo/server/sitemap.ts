import { z } from "zod";
import { absoluteSiteUrl } from "#/lib/site-url";

const pageSize = 1_000;
const pageSchema = z.coerce.number().int().min(1).max(50_000);
const productsSchema = z
	.array(
		z.object({
			id: z.uuid(),
			updated_at: z.number().int().min(0).max(8_640_000_000_000_000),
		}),
	)
	.max(pageSize);
const visibleProducts = `FROM products p WHERE p.status = 'active'
 AND EXISTS (SELECT 1 FROM product_sellable_items s
 WHERE s.product_id = p.id AND s.enabled = 1)`;

export async function sitemapResponse(request: Request, db: D1Database) {
	const url = new URL(request.url);
	const pages = url.searchParams.getAll("page");
	const parsed = pageSchema.safeParse(pages[0]);
	if (pages.length > 1 || (pages.length && !parsed.success))
		return new Response("Invalid sitemap page", { status: 400 });
	const count = await db
		.prepare(`SELECT COUNT(*) AS count ${visibleProducts}`)
		.first<{ count: number }>();
	const pageCount = Math.max(1, Math.ceil((count?.count ?? 0) / pageSize));
	if (pageCount > 50_000)
		return new Response("Sitemap index limit exceeded", { status: 503 });
	if (!pages.length && pageCount > 1) {
		const entries = Array.from(
			{ length: pageCount },
			(_, index) =>
				`<sitemap><loc>${xml(absoluteSiteUrl(`/sitemap.xml?page=${index + 1}`))}</loc></sitemap>`,
		).join("");
		return xmlResponse("sitemapindex", entries);
	}
	const page = parsed.success ? parsed.data : 1;
	if (page > pageCount) return new Response("Not found", { status: 404 });
	const result = await db
		.prepare(`SELECT p.id, p.updated_at ${visibleProducts}
 ORDER BY p.sort_order, p.id LIMIT ? OFFSET ?`)
		.bind(pageSize, (page - 1) * pageSize)
		.all<{ id: string; updated_at: number }>();
	const products = productsSchema.parse(result.results);
	const staticEntries =
		page === 1
			? ["/", "/privacy", "/terms"]
					.map((path) => `<url><loc>${xml(absoluteSiteUrl(path))}</loc></url>`)
					.join("")
			: "";
	const entries = products
		.map(
			(product) =>
				`<url><loc>${xml(absoluteSiteUrl(`/products/${encodeURIComponent(product.id)}`))}</loc><lastmod>${new Date(product.updated_at).toISOString()}</lastmod></url>`,
		)
		.join("");
	return xmlResponse("urlset", staticEntries + entries);
}

function xmlResponse(root: "urlset" | "sitemapindex", entries: string) {
	return new Response(
		`<?xml version="1.0" encoding="UTF-8"?>\n<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</${root}>`,
		{
			headers: {
				"Content-Type": "application/xml; charset=utf-8",
				"Cache-Control": "public, max-age=300, s-maxage=300",
				"X-Content-Type-Options": "nosniff",
			},
		},
	);
}

function xml(value: string) {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&apos;");
}
