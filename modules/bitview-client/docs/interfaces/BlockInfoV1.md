[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / BlockInfoV1

# Interface: BlockInfoV1

Defined in: [modules/bitview-client/index.js:298](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L298)

## Properties

### bits

> **bits**: `number`

Defined in: [modules/bitview-client/index.js:303](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L303)

Compact target (bits)

***

### difficulty

> **difficulty**: `number`

Defined in: [modules/bitview-client/index.js:305](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L305)

***

### extras

> **extras**: [`BlockExtras`](BlockExtras.md)

Defined in: [modules/bitview-client/index.js:313](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L313)

***

### height

> **height**: `number`

Defined in: [modules/bitview-client/index.js:300](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L300)

***

### id

> **id**: `string`

Defined in: [modules/bitview-client/index.js:299](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L299)

Block hash

***

### mediantime

> **mediantime**: `number`

Defined in: [modules/bitview-client/index.js:311](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L311)

Median time of the last 11 blocks

***

### merkleRoot

> **merkleRoot**: `string`

Defined in: [modules/bitview-client/index.js:306](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L306)

***

### nonce

> **nonce**: `number`

Defined in: [modules/bitview-client/index.js:304](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L304)

***

### previousblockhash?

> `optional` **previousblockhash?**: `string` \| `null`

Defined in: [modules/bitview-client/index.js:310](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L310)

Hash of the previous block (null for the genesis block)

***

### size

> **size**: `number`

Defined in: [modules/bitview-client/index.js:308](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L308)

Block size in bytes

***

### stale?

> `optional` **stale?**: `boolean`

Defined in: [modules/bitview-client/index.js:312](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L312)

Whether this block has been replaced by a longer chain

***

### timestamp

> **timestamp**: `number`

Defined in: [modules/bitview-client/index.js:302](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L302)

Block timestamp (Unix time)

***

### txCount

> **txCount**: `number`

Defined in: [modules/bitview-client/index.js:307](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L307)

***

### version

> **version**: `number`

Defined in: [modules/bitview-client/index.js:301](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L301)

***

### weight

> **weight**: `number`

Defined in: [modules/bitview-client/index.js:309](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L309)

Block weight in weight units
