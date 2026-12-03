[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / OracleOutputs

# Interface: OracleOutputs

Defined in: [modules/bitview-client/index.js:1077](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1077)

## Properties

### coinbase

> **coinbase**: `number`

Defined in: [modules/bitview-client/index.js:1078](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1078)

The coinbase's: new coins, not payments.

***

### dust

> **dust**: `number`

Defined in: [modules/bitview-client/index.js:1083](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1083)

Under 1,000 sats.

***

### fanOut

> **fanOut**: `number`

Defined in: [modules/bitview-client/index.js:1079](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1079)

Those of transactions with more outputs than the fan-out cap (250; 100 before height
  630,000): batch payouts.

***

### opReturn

> **opReturn**: `number`

Defined in: [modules/bitview-client/index.js:1081](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1081)

Those of transactions carrying an OP_RETURN output: data, not payments.

***

### payments

> **payments**: `number`

Defined in: [modules/bitview-client/index.js:1085](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1085)

The rest: the payments it counted.

***

### roundBtc

> **roundBtc**: `number`

Defined in: [modules/bitview-client/index.js:1084](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1084)

Round amounts in bitcoin (within 0.1% of 1, 2, 3, 5 or 6 times a power of ten sats).

***

### taproot

> **taproot**: `number`

Defined in: [modules/bitview-client/index.js:1082](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1082)

Taproot outputs: mostly protocol traffic.
