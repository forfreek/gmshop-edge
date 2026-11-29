import { createFileRoute } from "@tanstack/react-router";
import { sitemapResponse } from "#/features/seo/server/sitemap";
import { getDb } from "#/server/db.server";

export const Route = createFileRoute("/sitemap.xml")({
	server: {
		handlers: {
			GET: ({ request }) => sitemapResponse(request, getDb(request).$client),
		},
	},
});
