export function isPrivateSeoPath(pathname: string) {
	return /^\/(?:admin|account|api|cart|checkout|orders|pay|sign-in|sign-up|register|forgot-password|reset-password|verify-email|verify-email-sent|install|me|status)(?:\/|$)/i.test(
		pathname,
	);
}
