# EPay V1 compatibility

Status: implementation in progress; this document accompanies the draft PR.

The EPay adapter must preserve service URL path prefixes (including VouPay's
`https://voupay.io/epay`), use EPay V1 merchant APIs rather than GMpay APIs,
and acknowledge verified payment notifications with `success`.

The shop generates `notify_url` from the checkout origin and the channel-specific
`/api/shop/payments/<channelId>/webhook` route. It does not require a separate
notification domain setting. PID and the merchant key remain encrypted channel
credentials. GMpay behavior must remain independent.

Protocol references:
- [VouPay EPay setup](https://github.com/voucash/new-api)
- [EPay V1 API](https://yzf.yzfpay.com/doc/v1_legacy_api.html)

Validation will cover prefixed URLs, signed payment requests, merchant queries,
invalid provider responses, signed callbacks, notification acknowledgements,
and payment fulfillment/replay. No real payment smoke tests run automatically.
Provider-owned acceptance is still required before production use.

[简体中文](EPAY.zh-CN.md)
