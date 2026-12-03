[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / SyncStatus

# Interface: SyncStatus

Defined in: [modules/bitview-client/index.js:1507](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1507)

## Properties

### blocksBehind

> **blocksBehind**: `number`

Defined in: [modules/bitview-client/index.js:1512](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1512)

Number of blocks behind the tip

***

### computedHeight

> **computedHeight**: `number`

Defined in: [modules/bitview-client/index.js:1509](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1509)

Height of the last computed block (series)

***

### indexedHeight

> **indexedHeight**: `number`

Defined in: [modules/bitview-client/index.js:1508](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1508)

Height of the last indexed block

***

### lastIndexedAt

> **lastIndexedAt**: `string`

Defined in: [modules/bitview-client/index.js:1513](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1513)

Human-readable timestamp of the last indexed block (ISO 8601)

***

### lastIndexedAtUnix

> **lastIndexedAtUnix**: `number`

Defined in: [modules/bitview-client/index.js:1514](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1514)

Unix timestamp of the last indexed block

***

### tipHeight

> **tipHeight**: `number`

Defined in: [modules/bitview-client/index.js:1510](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1510)

Height of the Bitcoin node's chain tip, as the server last saw it (it looks for a new tip
  every second)
