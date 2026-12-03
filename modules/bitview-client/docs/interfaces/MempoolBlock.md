[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / MempoolBlock

# Interface: MempoolBlock

Defined in: [modules/bitview-client/index.js:858](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L858)

## Properties

### blockSize

> **blockSize**: `number`

Defined in: [modules/bitview-client/index.js:859](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L859)

Sum of the transactions' serialized sizes in bytes (witness + non-witness), without header
  or coinbase.

***

### blockVSize

> **blockVSize**: `number`

Defined in: [modules/bitview-client/index.js:861](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L861)

The transactions' weight over 4, unrounded (mempool.space's): the block's virtual size

***

### feeRange

> **feeRange**: `number`[]

Defined in: [modules/bitview-client/index.js:865](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L865)

Vsize-weighted percentiles of the transactions' CPFP chunk fee rates, in sat/vB:
  [0, 10, 25, 50, 75, 90, 100] for the first block, [5, 10, 25, 50, 75, 90, 95] for the
  later projected ones

***

### medianFee

> **medianFee**: `number`

Defined in: [modules/bitview-client/index.js:864](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L864)

Median fee rate in sat/vB

***

### nTx

> **nTx**: `number`

Defined in: [modules/bitview-client/index.js:862](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L862)

Number of transactions in the projected block

***

### totalFees

> **totalFees**: `number`

Defined in: [modules/bitview-client/index.js:863](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L863)

Total fees in satoshis
