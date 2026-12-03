[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / CpfpInfo

# Interface: CpfpInfo

Defined in: [modules/bitview-client/index.js:548](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L548)

## Properties

### adjustedVsize

> **adjustedVsize**: `number`

Defined in: [modules/bitview-client/index.js:560](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L560)

Policy-adjusted virtual size: `max(vsize, sigops * 5)`.

***

### ancestors

> **ancestors**: [`CpfpEntry`](CpfpEntry.md)[]

Defined in: [modules/bitview-client/index.js:549](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L549)

***

### bestDescendant?

> `optional` **bestDescendant?**: [`CpfpEntry`](CpfpEntry.md) \| `null`

Defined in: [modules/bitview-client/index.js:550](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L550)

Best (highest fee rate) descendant, if any.

***

### cluster?

> `optional` **cluster?**: [`CpfpCluster`](CpfpCluster.md) \| `null`

Defined in: [modules/bitview-client/index.js:561](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L561)

Cluster the seed belongs to; omitted when the seed has no ancestors and no descendants
  (matches mempool.space).

***

### descendants

> **descendants**: [`CpfpEntry`](CpfpEntry.md)[]

Defined in: [modules/bitview-client/index.js:551](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L551)

***

### effectiveFeePerVsize

> **effectiveFeePerVsize**: `number`

Defined in: [modules/bitview-client/index.js:552](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L552)

Effective fee rate considering CPFP relationships (sat/vB).
  This is the seed's chunk feerate after lift-merging, i.e. the
  rate Core/mempool.space would surface for this tx.

***

### fee

> **fee**: `number`

Defined in: [modules/bitview-client/index.js:558](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L558)

Transaction fee (sats).

***

### sigops

> **sigops**: `number`

Defined in: [modules/bitview-client/index.js:555](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L555)

BIP-141 sigop cost for the seed tx (witness sigops count as 1,
  legacy and P2SH-redeem sigops count as 4), counted from its body:
  at most a block's sigop budget.

***

### vsize

> **vsize**: `number`

Defined in: [modules/bitview-client/index.js:559](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L559)

Virtual size of the seed tx (vbytes).
