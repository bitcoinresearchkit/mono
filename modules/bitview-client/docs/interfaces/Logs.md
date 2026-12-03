[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / Logs

# Interface: Logs

Defined in: [modules/bitview-client/index.js:848](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L848)

## Properties

### lines

> **lines**: [`LogLine`](LogLine.md)[]

Defined in: [modules/bitview-client/index.js:851](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L851)

***

### next

> **next**: `string`

Defined in: [modules/bitview-client/index.js:852](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L852)

Where this answer ends: sent back as `after`, the lines since. `{started_unix_ms}-{seq}`, the process and the
  `seq` of the next line it will log; to pass back as it is, not to read.

***

### startedUnixMs

> **startedUnixMs**: `number`

Defined in: [modules/bitview-client/index.js:849](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L849)

When this server process began its log, in Unix milliseconds: another than the last answer's shows the
  server restarted.
