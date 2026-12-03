[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / TxOut

# Interface: TxOut

Defined in: [modules/bitview-client/index.js:1583](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1583)

## Properties

### scriptpubkey

> **scriptpubkey**: `string`

Defined in: [modules/bitview-client/index.js:1584](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1584)

Script pubkey (locking script), encoded as hexadecimal.

***

### scriptpubkeyAddress?

> `optional` **scriptpubkeyAddress?**: `string`

Defined in: [modules/bitview-client/index.js:1587](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1587)

Bitcoin address, omitted for scripts without an address (P2PK included, as Esplora).

***

### scriptpubkeyAsm

> **scriptpubkeyAsm**: `string`

Defined in: [modules/bitview-client/index.js:1585](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1585)

Script pubkey in assembly format.

***

### scriptpubkeyType

> **scriptpubkeyType**: [`OutputTypeNormalized`](../type-aliases/OutputTypeNormalized.md)

Defined in: [modules/bitview-client/index.js:1586](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1586)

Esplora/mempool.space script type.

***

### value

> **value**: `number`

Defined in: [modules/bitview-client/index.js:1588](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1588)

Value of the output in satoshis.
