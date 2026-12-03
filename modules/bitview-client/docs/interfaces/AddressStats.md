[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / AddressStats

# Interface: AddressStats

Defined in: [modules/bitview-client/index.js:56](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L56)

## Properties

### address

> **address**: `string`

Defined in: [modules/bitview-client/index.js:57](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L57)

Bitcoin address, or the hex public key of a P2PK output

***

### addressType

> **addressType**: [`OutputType`](../type-aliases/OutputType.md)

Defined in: [modules/bitview-client/index.js:58](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L58)

Output script type

***

### balance

> **balance**: `number`

Defined in: [modules/bitview-client/index.js:61](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L61)

Total current balance in satoshis, including pending (unconfirmed) mempool changes

***

### chainStats

> **chainStats**: [`AddressChainStats`](AddressChainStats.md)

Defined in: [modules/bitview-client/index.js:59](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L59)

Statistics for confirmed transactions on the blockchain

***

### mempoolStats

> **mempoolStats**: [`AddressMempoolStats`](AddressMempoolStats.md)

Defined in: [modules/bitview-client/index.js:60](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L60)

Statistics for unconfirmed transactions in the mempool
