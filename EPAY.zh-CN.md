# EPay V1 兼容性

状态：实现中；本文档与草稿 PR 配套。

EPay 适配器必须保留服务地址的路径前缀（包括 VouPay 的
`https://voupay.io/epay`），使用 EPay V1 商户接口而非 GMpay 接口，
并对验证通过的支付通知返回 `success`。

商城根据下单来源域名和渠道专属的
`/api/shop/payments/<channelId>/webhook` 路由自动生成 `notify_url`，
无需单独配置通知域名。PID 和商户密钥继续作为渠道凭据加密保存。
GMpay 的行为应保持独立。

协议参考：
- [VouPay EPay 配置说明](https://github.com/voucash/new-api)
- [EPay V1 接口文档](https://yzf.yzfpay.com/doc/v1_legacy_api.html)

验证范围包括路径前缀、支付请求签名、商户查询、无效平台响应、通知验签、
通知应答及支付交付与重放。真实支付冒烟测试不自动运行；生产使用前仍需
部署者在实际支付平台完成验收。

[English](EPAY.md)
