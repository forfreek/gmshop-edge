# EPay V1 compatibility

Status: implemented in the draft PR; real-provider acceptance is pending.

Configure the service base URL (VouPay: `https://voupay.io/epay`), numeric PID,
merchant key, and the payment method supported by the provider. Do not append
`submit.php` or `api.php`, or add query strings/fragments to the base URL.
Ordinary EPay services can leave the optional token and network fields empty;
these fields and `currency` remain provider extensions, not V1 requirements.

The adapter preserves path prefixes and generates a signed GET `submit.php`
checkout URL for the customer's browser. It does not require a server-side
redirect response or infer a trade number from the checkout path. Before a signed
callback provides `trade_no`, the payment stores `epay-order:<out_trade_no>`.
The existing indexed merchant-order lookup resolves that callback to the attempt;
settlement replaces the provisional reference with the platform trade number.

Queries use `api.php?act=order`, selecting `out_trade_no` for provisional
references and `trade_no` for existing/settled references. Merchant health uses
`api.php?act=query`; both validate response identity and structure. EPay V1 uses
two-decimal money; currencies with another minor-unit scale are rejected before
checkout. GET notifications retain MD5 verification, merchant identity and
amount/order validation, atomic fulfillment and replay protection. Successfully
processed notifications return `success`; GMpay continues to return `ok`.

The shop generates `notify_url` from the checkout origin and the channel-specific
`/api/shop/payments/<channelId>/webhook` route. It does not require a separate
notification domain setting. PID and the merchant key remain encrypted channel
credentials. This change does not modify GMpay endpoints or require migration.

Protocol references:
- [VouPay EPay setup](https://github.com/voucash/new-api)
- [EPay V1 API](https://yzf.yzfpay.com/doc/v1_legacy_api.html)

Automated evidence lives in `tests/unit/shop-payment-epay.test.ts`,
`tests/unit/shop-payment-providers.test.ts`, and
`tests/integration/shop-payment-fulfillment.test.ts`. It covers prefixed URLs,
signed checkout parameters, merchant queries, invalid responses, signed callbacks,
amount mismatch, notification acknowledgements, and duplicate fulfillment.
The PR records the actual outcomes of typecheck, tests, Biome, Workers build and
Bun build, including any environment failures. The D1 integration suites apply
the clean-install baseline to empty local databases. Existing permission, query
plan, private object and queue suites remain part of the full test gate.

No real payment smoke tests run automatically. Before production use, manually
verify the configured provider's payment methods, checkout, merchant APIs and
callbacks, including duplicate notifications. Check checkout and order status in
both locales, both themes, mobile and keyboard navigation. This draft does not
claim VouPay live acceptance or include a deployment.

[简体中文](EPAY.zh-CN.md)
