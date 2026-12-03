[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / OracleAmount

# Interface: OracleAmount

Defined in: [modules/bitview-client/index.js:1016](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1016)

## Properties

### dollars

> **dollars**: `number`

Defined in: [modules/bitview-client/index.js:1017](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1017)

The amount, in dollars.

***

### offset

> **offset**: `number`

Defined in: [modules/bitview-client/index.js:1018](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1018)

Its bin minus $100's: `round(log10(dollars / 100) * 200)`.
