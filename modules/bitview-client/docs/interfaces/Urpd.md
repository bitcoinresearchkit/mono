[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / Urpd

# Interface: Urpd

Defined in: [modules/bitview-client/index.js:1645](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1645)

## Properties

### aggregation

> **aggregation**: [`UrpdAggregation`](../type-aliases/UrpdAggregation.md)

Defined in: [modules/bitview-client/index.js:1651](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1651)

***

### buckets

> **buckets**: [`UrpdBuckets`](UrpdBuckets.md)

Defined in: [modules/bitview-client/index.js:1654](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1654)

***

### close

> **close**: `number`

Defined in: [modules/bitview-client/index.js:1652](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1652)

Price at `height`, in USD. Anchor for `unrealized_pnl`.

***

### cohort

> **cohort**: [`UrpdCohort`](../type-aliases/UrpdCohort.md)

Defined in: [modules/bitview-client/index.js:1649](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1649)

***

### date

> **date**: `string`

Defined in: [modules/bitview-client/index.js:1648](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1648)

UTC date of the represented block's monotonic timestamp.

***

### hash

> **hash**: `string`

Defined in: [modules/bitview-client/index.js:1647](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1647)

Hash of block `height`.

***

### height

> **height**: `number`

Defined in: [modules/bitview-client/index.js:1646](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1646)

Exact published block represented by this distribution.

***

### supply

> **supply**: `number`

Defined in: [modules/bitview-client/index.js:1653](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1653)

Sum of `buckets.supply`, in BTC.

***

### weight

> **weight**: [`UrpdWeight`](../type-aliases/UrpdWeight.md)

Defined in: [modules/bitview-client/index.js:1650](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1650)
