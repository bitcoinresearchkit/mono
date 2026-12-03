[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / MempoolBlockDiff

# Interface: MempoolBlockDiff

Defined in: [modules/bitview-client/index.js:891](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L891)

## Properties

### hash

> **hash**: `string`

Defined in: [modules/bitview-client/index.js:892](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L892)

The block's current hash. Use as `since` on the next diff call.

***

### order

> **order**: [`MempoolBlockDiffEntry`](../type-aliases/MempoolBlockDiffEntry.md)[]

Defined in: [modules/bitview-client/index.js:896](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L896)

The new block in order. Each entry is either a run of the prior copy's transactions,
  `[start, count]`, or a transaction in its light shape.

***

### removed

> **removed**: `string`[]

Defined in: [modules/bitview-client/index.js:898](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L898)

Txids that left the projected block since `since` (confirmed, evicted, replaced, or moved
  to another block).

***

### since

> **since**: `string`

Defined in: [modules/bitview-client/index.js:893](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L893)

The prior hash the diff was computed against: the `since` asked for, or `"0"` when the
  server doesn't hold that copy (then `order` replaces it).

***

### stats

> **stats**: [`MempoolBlock`](MempoolBlock.md)

Defined in: [modules/bitview-client/index.js:895](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L895)

Stats of the new block; they can change while every transaction is retained.
