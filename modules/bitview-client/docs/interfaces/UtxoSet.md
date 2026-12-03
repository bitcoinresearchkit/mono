[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / UtxoSet

# Interface: UtxoSet

Defined in: [modules/bitview-client/index.js:1723](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1723)

## Properties

### count

> **count**: `number`

Defined in: [modules/bitview-client/index.js:1728](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1728)

Number of unspent outputs.

***

### date

> **date**: `string`

Defined in: [modules/bitview-client/index.js:1726](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1726)

UTC date of the represented block's monotonic timestamp (the running maximum of block
  times).

***

### hash

> **hash**: `string`

Defined in: [modules/bitview-client/index.js:1725](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1725)

***

### height

> **height**: `number`

Defined in: [modules/bitview-client/index.js:1724](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1724)

***

### origins

> **origins**: [`UtxoOrigins`](UtxoOrigins.md)

Defined in: [modules/bitview-client/index.js:1730](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1730)

Unspent outputs by creation height: entry `i` is what remains of block `i`'s outputs.

***

### supply

> **supply**: `number`

Defined in: [modules/bitview-client/index.js:1729](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1729)

BTC held by the unspent outputs.
