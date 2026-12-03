[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / CpfpCluster

# Interface: CpfpCluster

Defined in: [modules/bitview-client/index.js:511](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L511)

## Properties

### chunkIndex

> **chunkIndex**: `number`

Defined in: [modules/bitview-client/index.js:514](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L514)

Index into `chunks` of the chunk containing the seed tx.

***

### chunks

> **chunks**: [`CpfpClusterChunk`](CpfpClusterChunk.md)[]

Defined in: [modules/bitview-client/index.js:513](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L513)

Chunks ordered by descending feerate.

***

### txs

> **txs**: [`CpfpClusterTx`](CpfpClusterTx.md)[]

Defined in: [modules/bitview-client/index.js:512](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L512)

All txs in the cluster, in topological order (parents before children).
