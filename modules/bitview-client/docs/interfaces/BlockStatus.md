[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / BlockStatus

# Interface: BlockStatus

Defined in: [modules/bitview-client/index.js:363](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L363)

## Properties

### height?

> `optional` **height?**: `number` \| `null`

Defined in: [modules/bitview-client/index.js:365](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L365)

Block height (null unless in the best chain)

***

### inBestChain

> **inBestChain**: `boolean`

Defined in: [modules/bitview-client/index.js:364](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L364)

***

### nextBest?

> `optional` **nextBest?**: `string` \| `null`

Defined in: [modules/bitview-client/index.js:366](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L366)

Hash of the next block in the best chain (null if tip)
