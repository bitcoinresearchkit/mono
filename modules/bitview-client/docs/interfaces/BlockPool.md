[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / BlockPool

# Interface: BlockPool

Defined in: [modules/bitview-client/index.js:333](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L333)

## Properties

### blockNumber

> **blockNumber**: `number`

Defined in: [modules/bitview-client/index.js:337](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L337)

This block's ordinal among blocks attributed to this pool

***

### id

> **id**: `number`

Defined in: [modules/bitview-client/index.js:334](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L334)

Zero-based pool ID, matching mempool.space's `unique_id`

***

### minerNames?

> `optional` **minerNames?**: `string`[] \| `null`

Defined in: [modules/bitview-client/index.js:338](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L338)

Miner name tags found in coinbase scriptsig

***

### name

> **name**: `string`

Defined in: [modules/bitview-client/index.js:335](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L335)

***

### slug

> **slug**: [`PoolSlug`](../type-aliases/PoolSlug.md)

Defined in: [modules/bitview-client/index.js:336](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L336)

URL-friendly pool identifier
