export const SITE_URL = "https://digitadepot.com";

export function absoluteSiteUrl(pathOrUrl: string) {
	if (/^https?:\/\//.test(pathOrUrl)) return pathOrUrl;

	return new URL(pathOrUrl, SITE_URL).toString();
}
