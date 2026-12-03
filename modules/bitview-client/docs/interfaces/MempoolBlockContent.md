[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / MempoolBlockContent

# Interface: MempoolBlockContent

Defined in: [modules/bitview-client/index.js:874](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L874)

## Properties

### hash

> **hash**: `string`

Defined in: [modules/bitview-client/index.js:875](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L875)

Pass as `since` to `GET /api/mempool-blocks/{index}/diff/{since}` to follow changes.

***

### stats

> **stats**: [`MempoolBlock`](MempoolBlock.md)

Defined in: [modules/bitview-client/index.js:876](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L876)

***

### transactions

> **transactions**: [`MempoolTxSummary`](MempoolTxSummary.md)[]

Defined in: [modules/bitview-client/index.js:877](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L877)

The transactions in block order, each in its light shape: the whole body is at
  `GET /api/tx/{txid}`.
