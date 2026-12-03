[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / BlockFeesEntry

# Interface: BlockFeesEntry

Defined in: [modules/bitview-client/index.js:265](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L265)

## Properties

### avgFees

> **avgFees**: `number`

Defined in: [modules/bitview-client/index.js:268](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L268)

Mean fees per block in this bucket, rounded half up (sats)

***

### avgHeight

> **avgHeight**: `number`

Defined in: [modules/bitview-client/index.js:266](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L266)

Average block height in this bucket

***

### timestamp

> **timestamp**: `number`

Defined in: [modules/bitview-client/index.js:267](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L267)

Average block timestamp in this bucket

***

### USD

> **USD**: `number` \| `null`

Defined in: [modules/bitview-client/index.js:269](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L269)

Mean BTC/USD spot price over the bucket's blocks (the price, not the fees in USD)
