[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / BlockTemplateTransaction

# Interface: BlockTemplateTransaction

Defined in: [modules/bitview-client/index.js:398](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L398)

## Properties

### data

> **data**: `string`

Defined in: [modules/bitview-client/index.js:399](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L399)

The transaction serialized with its witness, as hex.

***

### depends

> **depends**: `number`[]

Defined in: [modules/bitview-client/index.js:402](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L402)

The 1-based positions in `transactions` of the ones it spends.

***

### fee

> **fee**: `number`

Defined in: [modules/bitview-client/index.js:403](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L403)

Its fee (sats).

***

### hash

> **hash**: `string`

Defined in: [modules/bitview-client/index.js:401](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L401)

The witness transaction id.

***

### sigops

> **sigops**: `number`

Defined in: [modules/bitview-client/index.js:404](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L404)

Its signature-operation cost.

***

### txid

> **txid**: `string`

Defined in: [modules/bitview-client/index.js:400](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L400)

***

### weight

> **weight**: `number`

Defined in: [modules/bitview-client/index.js:405](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L405)
