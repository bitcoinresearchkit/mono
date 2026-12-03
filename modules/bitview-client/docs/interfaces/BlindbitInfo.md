[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / BlindbitInfo

# Interface: BlindbitInfo

Defined in: [modules/bitview-client/index.js:154](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L154)

## Properties

### height

> **height**: `number`

Defined in: [modules/bitview-client/index.js:156](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L156)

The last indexed block.

***

### network

> **network**: `string`

Defined in: [modules/bitview-client/index.js:155](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L155)

Bitcoin Core's chain name: `main`.

***

### tweaksCutThroughWithDustFilter

> **tweaksCutThroughWithDustFilter**: `boolean`

Defined in: [modules/bitview-client/index.js:161](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L161)

Whether cut-through tweaks (of transactions with an unspent Taproot output) take a dust
  limit: `true`.

***

### tweaksFullBasic

> **tweaksFullBasic**: `boolean`

Defined in: [modules/bitview-client/index.js:158](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L158)

Whether the full tweak index is served without dust limits: `false`, transactions whose
  Taproot outputs all hold less than 600 sats aren't held.

***

### tweaksFullWithDustFilter

> **tweaksFullWithDustFilter**: `boolean`

Defined in: [modules/bitview-client/index.js:160](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L160)

Whether the full tweak index takes a dust limit: `true`.

***

### tweaksOnly

> **tweaksOnly**: `boolean`

Defined in: [modules/bitview-client/index.js:157](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L157)

Whether only tweaks are served: `false`, filters and UTXOs are too.
