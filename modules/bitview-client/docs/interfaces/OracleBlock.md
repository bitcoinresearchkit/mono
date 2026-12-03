[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / OracleBlock

# Interface: OracleBlock

Defined in: [modules/bitview-client/index.js:1029](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1029)

## Properties

### bin

> **bin**: `number`

Defined in: [modules/bitview-client/index.js:1036](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1036)

The bin it picked, refined between bins by a parabola through its score and its neighbours'
  when it's their local maximum.

***

### firstBin

> **firstBin**: `number`

Defined in: [modules/bitview-client/index.js:1038](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1038)

The search window's first candidate bin: 12 below the block before's answer, rounded, 24
  candidates in all.

***

### fit

> **fit**: [`OracleFit`](OracleFit.md)

Defined in: [modules/bitview-client/index.js:1050](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1050)

How well the stencil fits around the answer: every bin within 120 of `bin` (rounded),
  scored as `scores` scores a candidate, with each amount's peak taken over this wider
  window. It peaks at the price and echoes where other amounts pass for $100, as at double
  and half.

***

### hash

> **hash**: `string`

Defined in: [modules/bitview-client/index.js:1031](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1031)

The confirmed block it was read at: this block's hash; live with the mempool, the tip's
  (block `height - 1`), the one the mempool is blended onto.

***

### height

> **height**: `number`

Defined in: [modules/bitview-client/index.js:1030](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1030)

The block's height; live with the mempool, the next block's.

***

### histogram

> **histogram**: `number`[]

Defined in: [modules/bitview-client/index.js:1046](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1046)

The smoothed histogram it scored, 2,400 bins: the block's payments and the 11 blocks'
  before it (live, the mempool's as the next block's), each block's counts weighted
  `(2/7) * (5/7)^age`, the newest at age 0.

***

### mempool

> **mempool**: `boolean`

Defined in: [modules/bitview-client/index.js:1033](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1033)

Whether it's the live reading with the mempool blended in as the next block (`outputs` the
  mempool's), rather than a confirmed block's.

***

### outputs

> **outputs**: [`OracleOutputs`](OracleOutputs.md)

Defined in: [modules/bitview-client/index.js:1049](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1049)

The block's own outputs (live, the mempool's) as the oracle's filter judged them.

***

### price

> **price**: `number`

Defined in: [modules/bitview-client/index.js:1035](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1035)

The price it found, in dollars: `bin` as a price, to the cent.

***

### scores

> **scores**: `number`[]

Defined in: [modules/bitview-client/index.js:1040](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1040)

Each candidate's score, from `first_bin` on, unitless: for each of the 19 round-dollar
  amounts ($1, 2, 3, 5, 10, 15, 20, 25, 30, 50, 100, 150, 200, 300, 500, 1k, 2k, 5k, 10k),
  the histogram's count where that amount lands if $100 is at the candidate, over that
  amount's peak in the window, summed. The pick is the highest of the candidates with counts on
  at least two amounts; without one, or with all zero (no payments in the window), the oracle
  kept the block before's answer.

***

### stencil

> **stencil**: [`OracleAmount`](OracleAmount.md)[]

Defined in: [modules/bitview-client/index.js:1054](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1054)

The stencil it scores with: each round-dollar amount and where it lands from $100's bin.
