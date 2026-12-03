[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / BlockExtras

# Interface: BlockExtras

Defined in: [modules/bitview-client/index.js:187](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L187)

## Properties

### avgFee

> **avgFee**: `number`

Defined in: [modules/bitview-client/index.js:198](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L198)

Mean fee per non-coinbase transaction in satoshis, rounded down (0 without any)

***

### avgFeeRate

> **avgFeeRate**: `number`

Defined in: [modules/bitview-client/index.js:199](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L199)

Average fee rate in sat/vB

***

### avgTxSize

> **avgTxSize**: `number`

Defined in: [modules/bitview-client/index.js:205](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L205)

Non-coinbase transaction bytes over the transaction count (coinbase included), rounded to
  2 decimals

***

### coinbaseAddress

> **coinbaseAddress**: `string` \| `null`

Defined in: [modules/bitview-client/index.js:201](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L201)

Primary coinbase output address

***

### coinbaseAddresses

> **coinbaseAddresses**: `string`[]

Defined in: [modules/bitview-client/index.js:202](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L202)

All coinbase output addresses

***

### coinbaseBip54

> **coinbaseBip54**: `boolean` \| `null`

Defined in: [modules/bitview-client/index.js:221](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L221)

Whether the coinbase follows BIP54 (its lock time is the height minus one and its input's
  sequence isn't final), from timestamp 1,771,507,776 on; null before

***

### coinbaseRaw

> **coinbaseRaw**: `string`

Defined in: [modules/bitview-client/index.js:200](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L200)

Raw coinbase transaction scriptsig as hex

***

### coinbaseSignature

> **coinbaseSignature**: `string`

Defined in: [modules/bitview-client/index.js:203](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L203)

Coinbase output script in ASM format

***

### coinbaseSignatureAscii

> **coinbaseSignatureAscii**: `string`

Defined in: [modules/bitview-client/index.js:204](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L204)

Coinbase scriptsig with each byte read as the Unicode code point of the same value

***

### expectedFees

> **expectedFees**: `number` \| `null`

Defined in: [modules/bitview-client/index.js:226](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L226)

Base fees of this server's expected block, excluding coinbase.

***

### expectedWeight

> **expectedWeight**: `number` \| `null`

Defined in: [modules/bitview-client/index.js:227](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L227)

Raw transaction weight of the expected block, excluding header and coinbase reserve.

***

### feePercentiles

> **feePercentiles**: `number`[]

Defined in: [modules/bitview-client/index.js:211](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L211)

Fee amount percentiles in satoshis: [min, 10%, 25%, 50%, 75%, 90%, max]

***

### feeRange

> **feeRange**: `number`[]

Defined in: [modules/bitview-client/index.js:192](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L192)

Effective (CPFP) fee rate range in sat/vB: [min, 10%, 25%, 50%, 75%, 90%, max], the
  percentiles of block space (vsize-weighted, as `medianFee`; mempool.space ranks
  transactions by count), min and max the lower/higher of the 1st/99th percentile and the
  extreme rate in the block's last/first 2% of vsize

***

### firstSeen

> **firstSeen**: `number` \| `null`

Defined in: [modules/bitview-client/index.js:223](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L223)

Timestamp when the block was first seen (always null, not yet supported)

***

### header

> **header**: `string`

Defined in: [modules/bitview-client/index.js:215](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L215)

Raw 80-byte block header as hex

***

### matchRate

> **matchRate**: `number` \| `null`

Defined in: [modules/bitview-client/index.js:225](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L225)

Match rate of this server's live pre-block observation; null for unaudited blocks.

***

### medianFee

> **medianFee**: `number`

Defined in: [modules/bitview-client/index.js:189](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L189)

Median effective (CPFP) fee rate in sat/vB, by vsize: the rate half the block's space
  paid at most (Bitcoin Core's `getblockstats` rule; mempool.space averages the middle
  0.25% of a 4M WU block instead)

***

### medianFeeAmt

> **medianFeeAmt**: `number`

Defined in: [modules/bitview-client/index.js:210](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L210)

Median fee amount in satoshis

***

### orphans

> **orphans**: [`BlockOrphan`](BlockOrphan.md)[]

Defined in: [modules/bitview-client/index.js:224](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L224)

Stale blocks at this height the server's node knows, each server's own

***

### pool

> **pool**: [`BlockPool`](BlockPool.md) \| `null`

Defined in: [modules/bitview-client/index.js:197](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L197)

***

### price

> **price**: `number` \| `null`

Defined in: [modules/bitview-client/index.js:229](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L229)

USD price at block height

***

### reward

> **reward**: `number`

Defined in: [modules/bitview-client/index.js:196](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L196)

Total block reward (subsidy + fees) in satoshis

***

### segwitTotalSize

> **segwitTotalSize**: `number`

Defined in: [modules/bitview-client/index.js:213](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L213)

Total size of segwit transactions in bytes

***

### segwitTotalTxs

> **segwitTotalTxs**: `number`

Defined in: [modules/bitview-client/index.js:212](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L212)

***

### segwitTotalWeight

> **segwitTotalWeight**: `number`

Defined in: [modules/bitview-client/index.js:214](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L214)

***

### similarity

> **similarity**: `number` \| `null`

Defined in: [modules/bitview-client/index.js:228](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L228)

Matched expected weight plus actual coinbase weight, divided by expected plus coinbase.

***

### totalFees

> **totalFees**: `number`

Defined in: [modules/bitview-client/index.js:188](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L188)

Total fees in satoshis

***

### totalInputAmt

> **totalInputAmt**: `number`

Defined in: [modules/bitview-client/index.js:219](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L219)

Total input amount in satoshis

***

### totalInputs

> **totalInputs**: `number`

Defined in: [modules/bitview-client/index.js:207](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L207)

Total number of inputs (excluding coinbase)

***

### totalOutputAmt

> **totalOutputAmt**: `number`

Defined in: [modules/bitview-client/index.js:209](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L209)

Total output amount in satoshis, coinbase excluded

***

### totalOutputs

> **totalOutputs**: `number`

Defined in: [modules/bitview-client/index.js:208](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L208)

***

### utxoSetChange

> **utxoSetChange**: `number`

Defined in: [modules/bitview-client/index.js:216](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L216)

UTXO set change as mempool.space and bitcoin-cli report it: total outputs minus total
  inputs, unspendable outputs (OP_RETURN) included, unlike `utxoSetSize`

***

### utxoSetSize

> **utxoSetSize**: `number`

Defined in: [modules/bitview-client/index.js:218](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L218)

Total spendable UTXO set size at this height (excludes OP_RETURN and other unspendable outputs)

***

### virtualSize

> **virtualSize**: `number`

Defined in: [modules/bitview-client/index.js:220](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L220)

Virtual size in vbytes: weight / 4, unrounded
