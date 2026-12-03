[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / MempoolInfo

# Interface: MempoolInfo

Defined in: [modules/bitview-client/index.js:929](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L929)

## Properties

### count

> **count**: `number`

Defined in: [modules/bitview-client/index.js:930](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L930)

Number of transactions in the mempool

***

### feeHistogram

> **feeHistogram**: `number`[][]

Defined in: [modules/bitview-client/index.js:934](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L934)

Fee histogram as Esplora bins it: `[[fee_rate, vsize], ...]` by descending fee rate, each
  entry the vsize of the transactions paying from its fee rate up to the previous entry's,
  a bin closing at the first fee rate change past 50,000 vB

***

### totalFee

> **totalFee**: `number`

Defined in: [modules/bitview-client/index.js:933](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L933)

Total fees of all transactions in the mempool (satoshis)

***

### vsize

> **vsize**: `number`

Defined in: [modules/bitview-client/index.js:931](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L931)

Total virtual size of all transactions in the mempool (vbytes), sigop-adjusted as Bitcoin
  Core's `getmempoolinfo` `bytes` and every fee rate measure it
