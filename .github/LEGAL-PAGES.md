# Public policies / 公开政策页面

- Operator / 经营者署名: 数字商城 · DigitaDepot
- Contact / 联系方式: support@digitadepot.com
- Public URLs / 公开地址: https://digitadepot.com/privacy and https://digitadepot.com/terms
- Effective / 生效日期: 2026-12-28

The store currently resells premium membership keys for file hosting services.
Customers retrieve the key from the order and redeem it with the file host.
The provider runs the hosting service. Do not imply an official partnership.
Google sign-in uses openid/email/profile. No ads are displayed;
Google Analytics is planned. This change adds no analytics scripts.

商城当前代售文件托管平台的高级会员激活码（Key）。顾客从订单中领取激活码，
再到对应平台兑换。文件托管服务由各平台提供，文案不暗示官方授权。
Google 登录仅使用基本身份与邮箱权限。不投放广告，Google Analytics 为计划接入，
本变更不安装统计脚本。

Policy text is maintained in messages/en-US.json and messages/zh-CN.json using
the legal_ prefix. Both routes use the public layout and require no sign-in.
The shared public footer links to both pages. Recheck the policies when adding
analytics, uploads, providers or changing refund practices; do not claim a
consent control exists before implementing it.

The separate Policy browser QA workflow verifies the deployed site only when
manually dispatched. It does not gate or automatically follow app deployments.
It uses temporary Chromium tooling and retains bilingual desktop/light and
mobile/dark screenshots. Repository .github-only changes do not redeploy the app.

政策正文使用 Paraglide 双语消息；两个页面均公开访问，共享商城页脚入口。
后续接入统计、上传、服务商或调整退款规则时，应同步核对正文与实际行为。

Refunds distinguish undisclosed/invalid/wrong delivery from change-of-mind
requests after a valid code is revealed or an entitlement activated. Statutory
consumer rights remain preserved; no arbitrary claim deadline is introduced.

Google Auth Platform branding entries:
- Home page: https://digitadepot.com/
- Privacy policy: https://digitadepot.com/privacy
- Terms of service: https://digitadepot.com/terms
- Authorized domain: digitadepot.com

References used for drafting (paraphrased, not copied):
- https://developers.google.com/identity/protocols/oauth2/policies
- https://policies.google.com/technologies/partner-sites
- https://www.eneba.com/gb/support/article/refund-after-product-purchase
