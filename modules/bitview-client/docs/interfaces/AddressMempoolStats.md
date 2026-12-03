[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / AddressMempoolStats

# Interface: AddressMempoolStats

Defined in: [modules/bitview-client/index.js:40](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L40)

## Properties

### balanceDelta

> **balanceDelta**: `number`

Defined in: [modules/bitview-client/index.js:41](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L41)

Net pending (unconfirmed) balance change in satoshis; negative when pending spends exceed receipts

***

### fundedTxoCount

> **fundedTxoCount**: `number`

Defined in: [modules/bitview-client/index.js:42](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L42)

Number of unconfirmed transaction outputs funding this address

***

### fundedTxoSum

> **fundedTxoSum**: `number`

Defined in: [modules/bitview-client/index.js:43](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L43)

Total amount in satoshis being received in unconfirmed transactions

***

### spentTxoCount

> **spentTxoCount**: `number`

Defined in: [modules/bitview-client/index.js:44](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L44)

Number of unconfirmed transaction inputs spending from this address

***

### spentTxoSum

> **spentTxoSum**: `number`

Defined in: [modules/bitview-client/index.js:45](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L45)

Total amount in satoshis being spent in unconfirmed transactions

***

### txCount

> **txCount**: `number`

Defined in: [modules/bitview-client/index.js:46](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L46)

Number of unconfirmed transactions involving this address
