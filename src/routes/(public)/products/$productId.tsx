import { createFileRoute } from "@tanstack/react-router";
import { StorefrontProductPage } from "#/features/storefront/pages/product";
import { createDefaultSeoHead, siteNameFromMatches } from "#/lib/seo";

export const Route = createFileRoute("/(public)/products/$productId")({
	head: ({ params, matches }) =>
		createDefaultSeoHead({
			path: `/products/${params.productId}`,
			siteName: siteNameFromMatches(matches),
		}),
	component: ProductRoute,
});

function ProductRoute() {
	const { productId } = Route.useParams();
	return <StorefrontProductPage productId={productId} />;
}
