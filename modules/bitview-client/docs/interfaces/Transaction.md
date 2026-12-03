[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / Transaction

# Interface: Transaction

Defined in: [modules/bitview-client/index.js:1529](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1529)

## Properties

### fee

> **fee**: `number`

Defined in: [modules/bitview-client/index.js:1539](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1539)

Transaction fee in satoshis

***

### index?

> `optional` **index?**: `number` \| `null`

Defined in: [modules/bitview-client/index.js:1530](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1530)

Internal transaction index (brk-specific, not in mempool.space)

***

### locktime

> **locktime**: `number`

Defined in: [modules/bitview-client/index.js:1533](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1533)

***

### sigops

> **sigops**: `number`

Defined in: [modules/bitview-client/index.js:1538](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1538)

BIP-141 signature-operation cost

***

### size

> **size**: `number`

Defined in: [modules/bitview-client/index.js:1536](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1536)

Transaction size in bytes

***

### status

> **status**: [`TxStatus`](TxStatus.md)

Defined in: [modules/bitview-client/index.js:1540](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1540)

***

### txid

> **txid**: `string`

Defined in: [modules/bitview-client/index.js:1531](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1531)

***

### version

> **version**: `number`

Defined in: [modules/bitview-client/index.js:1532](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1532)

Transaction version (the protocol's 32 bits read unsigned, as Esplora reports them; may contain non-standard values in coinbase txs)

***

### vin

> **vin**: [`TxIn`](TxIn.md)[]

Defined in: [modules/bitview-client/index.js:1534](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1534)

Transaction inputs

***

### vout

> **vout**: [`TxOut`](TxOut.md)[]

Defined in: [modules/bitview-client/index.js:1535](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1535)

Transaction outputs

***

### weight

> **weight**: `number`

Defined in: [modules/bitview-client/index.js:1537](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1537)
