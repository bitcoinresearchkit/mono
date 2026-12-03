[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / BlockRewardsEntry

# Interface: BlockRewardsEntry

Defined in: [modules/bitview-client/index.js:343](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L343)

## Properties

### avgHeight

> **avgHeight**: `number`

Defined in: [modules/bitview-client/index.js:344](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L344)

Average block height in this bucket

***

### avgRewards

> **avgRewards**: `number`

Defined in: [modules/bitview-client/index.js:346](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L346)

Mean coinbase reward (subsidy + fees) per block in this bucket, rounded half up (sats)

***

### timestamp

> **timestamp**: `number`

Defined in: [modules/bitview-client/index.js:345](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L345)

Average block timestamp in this bucket

***

### USD

> **USD**: `number` \| `null`

Defined in: [modules/bitview-client/index.js:347](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L347)

Mean BTC/USD spot price over the bucket's blocks (the price, not the rewards in USD)
