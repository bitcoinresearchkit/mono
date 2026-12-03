[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / DifficultyAdjustment

# Interface: DifficultyAdjustment

Defined in: [modules/bitview-client/index.js:605](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L605)

## Properties

### adjustedTimeAvg

> **adjustedTimeAvg**: `number`

Defined in: [modules/bitview-client/index.js:618](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L618)

Block time the projection uses (milliseconds): `timeAvg`, except in an epoch's first 503
  blocks, where it spans the last 503 blocks, those before the retarget scaled by it

***

### difficultyChange

> **difficultyChange**: `number`

Defined in: [modules/bitview-client/index.js:607](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L607)

Estimated difficulty change at next retarget at the `adjustedTimeAvg` pace (%)

***

### estimatedRetargetDate

> **estimatedRetargetDate**: `number`

Defined in: [modules/bitview-client/index.js:608](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L608)

Estimated timestamp of next retarget (milliseconds): the tip block's time plus
  `remainingTime`, so it moves with blocks, not with the clock. It is early by the tip's
  age, and with a block or two left in the epoch it can be before now: for a date counted
  from now, as mempool.space gives, add `remainingTime` to your own clock

***

### expectedBlocks

> **expectedBlocks**: `number`

Defined in: [modules/bitview-client/index.js:622](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L622)

Blocks expected at the 10-minute target between the epoch's first block and the tip block

***

### nextRetargetHeight

> **nextRetargetHeight**: `number`

Defined in: [modules/bitview-client/index.js:616](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L616)

***

### previousRetarget

> **previousRetarget**: `number`

Defined in: [modules/bitview-client/index.js:614](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L614)

Previous difficulty adjustment (%)

***

### previousTime

> **previousTime**: `number`

Defined in: [modules/bitview-client/index.js:615](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L615)

Timestamp of most recent retarget (seconds)

***

### progressPercent

> **progressPercent**: `number`

Defined in: [modules/bitview-client/index.js:606](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L606)

Progress through current difficulty epoch (0-100%)

***

### remainingBlocks

> **remainingBlocks**: `number`

Defined in: [modules/bitview-client/index.js:612](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L612)

Blocks remaining until retarget

***

### remainingTime

> **remainingTime**: `number`

Defined in: [modules/bitview-client/index.js:613](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L613)

Estimated time until retarget at `adjustedTimeAvg` (milliseconds)

***

### timeAvg

> **timeAvg**: `number`

Defined in: [modules/bitview-client/index.js:617](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L617)

Average block time in current epoch (milliseconds)

***

### timeOffset

> **timeOffset**: `number`

Defined in: [modules/bitview-client/index.js:620](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L620)

Testnet's offset for its 20-minute minimum-difficulty rule (milliseconds): always 0 on
  mainnet, as mempool.space
