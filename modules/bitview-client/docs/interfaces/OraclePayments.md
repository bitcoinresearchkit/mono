[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / OraclePayments

# Interface: OraclePayments

Defined in: [modules/bitview-client/index.js:1097](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1097)

## Properties

### blocks

> **blocks**: [`OracleBlockPayments`](OracleBlockPayments.md)[]

Defined in: [modules/bitview-client/index.js:1100](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1100)

Each block's, in order.

***

### hash

> **hash**: `string`

Defined in: [modules/bitview-client/index.js:1098](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1098)

The last block's hash: it commits to every block before it.

***

### step

> **step**: `number`

Defined in: [modules/bitview-client/index.js:1099](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1099)

A bucket's width in oracle bins: 0.1, a price range of 0.115%.
