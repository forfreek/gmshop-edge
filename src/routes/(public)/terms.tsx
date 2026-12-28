import { createFileRoute } from "@tanstack/react-router";
import { LegalPolicyPage } from "#/features/legal/page";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/(public)/terms")({
	head: () => ({
		meta: [{ title: `${m.legal_terms_title()} | ${m.legal_operator()}` }],
	}),
	component: () => <LegalPolicyPage kind="terms" />,
});
