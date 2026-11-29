# EPay V1 兼容性

状态：已在草稿 PR 中实现；实际支付平台验收待完成。

配置服务地址（VouPay 为 `https://voupay.io/epay`）、数字 PID、商户密钥
和平台支持的支付方式。服务地址不追加 `submit.php`、`api.php`，不包含
查询参数或片段。普通易支付可将可选的默认币种和网络留空；这两项及
`currency` 为服务商扩展参数，不是 V1 协议必填项。

适配器保留路径前缀，生成签名后的 GET `submit.php` 地址供顾客浏览器
跳转，不依赖服务端返回重定向，也不从收银台路径猜测平台订单号。
收到带签名通知的 `trade_no` 前，支付记录保存 `epay-order:<out_trade_no>`。
现有带索引的商户订单号查找将通知关联到支付尝试；结算后替换为平台订单号。

查单使用 `api.php?act=order`：临时引用按 `out_trade_no` 查询，已有或
已结算的平台订单号按 `trade_no` 查询。商户健康检查使用
`api.php?act=query`，两者均验证返回结构和商户身份。EPay V1 使用两位
小数金额；小数位不同的币种在生成收银台前拒绝。GET 通知保留 MD5 验签、
商户身份与金额/订单核对、原子交付及重放保护；成功处理的通知返回
`success`，GMpay 继续返回 `ok`。

商城根据下单来源域名和渠道专属的
`/api/shop/payments/<channelId>/webhook` 路由自动生成 `notify_url`，
无需单独配置通知域名。PID 和商户密钥继续作为渠道凭据加密保存。
本次不修改 GMpay 接口，不需要数据库迁移。

协议参考：
- [VouPay EPay 配置说明](https://github.com/voucash/new-api)
- [EPay V1 接口文档](https://yzf.yzfpay.com/doc/v1_legacy_api.html)

自动化证据位于 `tests/unit/shop-payment-epay.test.ts`、
`tests/unit/shop-payment-providers.test.ts` 和
`tests/integration/shop-payment-fulfillment.test.ts`，覆盖路径前缀、
签名收银台参数、商户查询、无效响应、通知验签、金额不匹配、通知应答及
重复通知不重复交付。PR 记录类型检查、测试、Biome、Workers 构建和 Bun
构建的实际结果及环境失败。D1 集成测试向空的本地数据库应用全新安装基线；
权限路径、查询计划、私有对象和队列的已有测试继续纳入完整测试门禁。

真实支付冒烟测试不自动运行。生产使用前，需人工验证实际平台支持的支付方式、
收银台、商户接口及通知，包括重复通知；并检查两种语言、深浅主题、手机端和
键盘操作下的结账与订单状态。此草稿不宣称完成 VouPay 真实支付验收，也不部署。

[English](EPAY.md)
