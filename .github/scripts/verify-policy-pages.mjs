import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Browser plugin not available. Run Chromium on the CI host, which can reach
// the public custom domain, without adding browser packages to the app.
const root = process.env.RUNNER_TEMP;
assert(root, "RUNNER_TEMP is required");
const { chromium } = await import(
	pathToFileURL(join(root, "policy-browser/node_modules/playwright/index.mjs"))
		.href
);
const output = join(root, "policy-screenshots");
await mkdir(output, { recursive: true });

async function verifyPolicyBrand(page, path, locale) {
	const url = `https://digitadepot.com${path}`;
	assert.match(await page.title(), /数字商城 · DigitaDepot/);
	assert.equal(
		await page.locator('link[rel="canonical"]').getAttribute("href"),
		url,
	);
	assert.equal(
		await page.locator('meta[property="og:url"]').getAttribute("content"),
		url,
	);
	const article = page.locator("article");
	assert.match(
		await article.locator("section").first().innerText(),
		locale === "zh-CN"
			? /多家文件托管平台的高级会员激活码/
			: /premium membership keys for a range of file hosting services/i,
	);
	assert.match(
		await article.locator("header").innerText(),
		/数字商城 · DigitaDepot.*https:\/\/digitadepot\.com/s,
	);
	assert.equal(
		await article
			.locator('a[href="mailto:support@digitadepot.com"]')
			.innerText(),
		"support@digitadepot.com",
	);
}

const browser = await chromium.launch();
try {
	for (const locale of ["zh-CN", "en-US"]) {
		for (const mobile of [false, true]) {
			const context = await browser.newContext({
				locale,
				viewport: mobile
					? { width: 390, height: 844 }
					: { width: 1440, height: 1000 },
				colorScheme: mobile ? "dark" : "light",
			});
			await context.addCookies([
				{
					name: "PARAGLIDE_LOCALE",
					value: locale,
					url: "https://digitadepot.com",
				},
			]);
			const page = await context.newPage();
			const errors = [];
			page.on("pageerror", (error) => errors.push(error.message));
			page.on("console", (message) => {
				if (message.type() === "error") errors.push(message.text());
			});
			const response = await page.goto("https://digitadepot.com/", {
				waitUntil: "networkidle",
			});
			assert.equal(response.status(), 200);
			await page.locator(".startup-splash").waitFor({ state: "detached" });
			assert.match(
				await page.locator("main h1").innerText(),
				locale === "zh-CN"
					? /文件托管高级会员 Key/
					: /Premium keys for file hosting/,
			);
			const footer = page.locator("footer");
			await footer
				.getByRole("link", {
					name: locale === "zh-CN" ? "隐私政策" : "Privacy Policy",
					exact: true,
				})
				.click();
			await page.waitForURL("https://digitadepot.com/privacy");
			await page
				.getByRole("heading", {
					level: 1,
					name: locale === "zh-CN" ? "隐私政策" : "Privacy Policy",
					exact: true,
				})
				.waitFor();
			await verifyPolicyBrand(page, "/privacy", locale);
			await page.locator(".startup-splash").waitFor({ state: "detached" });
			assert.equal(
				await page.locator("article h1").innerText(),
				locale === "zh-CN" ? "隐私政策" : "Privacy Policy",
			);
			await page.screenshot({
				path: join(
					output,
					`privacy-${locale}-${mobile ? "mobile-dark" : "desktop-light"}.png`,
				),
				fullPage: true,
			});
			await page.screenshot({
				path: join(
					output,
					`privacy-${locale}-${mobile ? "mobile-dark" : "desktop-light"}-viewport.png`,
				),
				fullPage: false,
			});
			await page
				.locator("article nav")
				.getByRole("link", {
					name: locale === "zh-CN" ? "使用条款" : "Terms of Service",
					exact: true,
				})
				.focus();
			await page.keyboard.press("Enter");
			await page.waitForURL("https://digitadepot.com/terms");
			await page
				.getByRole("heading", {
					level: 1,
					name: locale === "zh-CN" ? "使用条款" : "Terms of Service",
					exact: true,
				})
				.waitFor();
			assert.equal(
				await page.locator("article h1").innerText(),
				locale === "zh-CN" ? "使用条款" : "Terms of Service",
			);
			await verifyPolicyBrand(page, "/terms", locale);
			await page.locator(".startup-splash").waitFor({ state: "detached" });
			assert((await page.locator("article h2").count()) >= 9);
			assert(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= window.innerWidth,
				),
				"Horizontal overflow",
			);
			assert.deepEqual(errors, []);
			await page.screenshot({
				path: join(
					output,
					`terms-${locale}-${mobile ? "mobile-dark" : "desktop-light"}.png`,
				),
				fullPage: true,
			});
			console.log(
				`Passed: ${locale}, ${mobile ? "mobile dark" : "desktop light"}, footer click, keyboard navigation, policy content, no runtime errors`,
			);
			await context.close();
		}
	}
} finally {
	await browser.close();
}
