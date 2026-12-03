[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / LogLine

# Interface: LogLine

Defined in: [modules/bitview-client/index.js:839](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L839)

## Properties

### level

> **level**: [`LogLevel`](../type-aliases/LogLevel.md)

Defined in: [modules/bitview-client/index.js:842](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L842)

***

### seq

> **seq**: `number`

Defined in: [modules/bitview-client/index.js:840](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L840)

Its place in this process's log, from 0 with no gaps.

***

### text

> **text**: `string`

Defined in: [modules/bitview-client/index.js:843](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L843)

What the log files show after the level: a request's status, method, path and duration, or a message and its fields.

***

### unixMs

> **unixMs**: `number`

Defined in: [modules/bitview-client/index.js:841](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L841)

When it was logged, in Unix milliseconds.
