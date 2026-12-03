[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / BlockTemplate

# Interface: BlockTemplate

Defined in: [modules/bitview-client/index.js:374](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L374)

## Properties

### bits

> **bits**: `string`

Defined in: [modules/bitview-client/index.js:391](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L391)

The compact target, as 8 hex digits.

***

### coinbaseaux

> **coinbaseaux**: `object`

Defined in: [modules/bitview-client/index.js:381](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L381)

Data to put in the coinbase's script: none.

#### Index Signature

\[`key`: `string`\]: `string`

***

### coinbasevalue

> **coinbasevalue**: `number`

Defined in: [modules/bitview-client/index.js:382](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L382)

What the coinbase may pay: the subsidy at `height` plus every transaction's fee (sats).

***

### curtime

> **curtime**: `number`

Defined in: [modules/bitview-client/index.js:390](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L390)

The block time to use: now, or `mintime` if later.

***

### defaultWitnessCommitment

> **defaultWitnessCommitment**: `string`

Defined in: [modules/bitview-client/index.js:393](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L393)

The coinbase output committing to the transactions' witnesses (BIP 141), as script hex.

***

### height

> **height**: `number`

Defined in: [modules/bitview-client/index.js:392](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L392)

***

### mintime

> **mintime**: `number`

Defined in: [modules/bitview-client/index.js:384](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L384)

The earliest valid `curtime`: the median time past plus one second.

***

### mutable

> **mutable**: `string`[]

Defined in: [modules/bitview-client/index.js:385](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L385)

What the client may change: the time, the transactions, the previous block.

***

### noncerange

> **noncerange**: `string`

Defined in: [modules/bitview-client/index.js:386](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L386)

***

### previousblockhash

> **previousblockhash**: `string`

Defined in: [modules/bitview-client/index.js:379](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L379)

***

### rules

> **rules**: `string`[]

Defined in: [modules/bitview-client/index.js:376](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L376)

The rules the template follows: `!` marks one a client must understand.

***

### sigoplimit

> **sigoplimit**: `number`

Defined in: [modules/bitview-client/index.js:387](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L387)

Consensus limits for the whole block, coinbase included.

***

### sizelimit

> **sizelimit**: `number`

Defined in: [modules/bitview-client/index.js:388](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L388)

***

### target

> **target**: `string`

Defined in: [modules/bitview-client/index.js:383](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L383)

The proof-of-work target, as 64 hex digits.

***

### transactions

> **transactions**: [`BlockTemplateTransaction`](BlockTemplateTransaction.md)[]

Defined in: [modules/bitview-client/index.js:380](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L380)

The transactions, every parent before its children.

***

### vbavailable

> **vbavailable**: `object`

Defined in: [modules/bitview-client/index.js:377](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L377)

BIP 9 deployments the client may signal: none.

#### Index Signature

\[`key`: `string`\]: `number`

***

### vbrequired

> **vbrequired**: `number`

Defined in: [modules/bitview-client/index.js:378](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L378)

Version bits the client must set: none.

***

### version

> **version**: `number`

Defined in: [modules/bitview-client/index.js:375](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L375)

The block version: BIP 9 version bits, no deployment signaled.

***

### weightlimit

> **weightlimit**: `number`

Defined in: [modules/bitview-client/index.js:389](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L389)
