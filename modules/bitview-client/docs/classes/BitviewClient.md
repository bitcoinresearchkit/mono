[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / BitviewClient

# Class: BitviewClient

Defined in: [modules/bitview-client/index.js:7367](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L7367)

A method per API endpoint, and the typed series tree.

## Extends

- `BitviewClientBase`

## Constructors

### Constructor

> **new BitviewClient**(`options`): `BitviewClient`

Defined in: [modules/bitview-client/core.js:367](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L367)

#### Parameters

##### options

`string` \| [`BitviewClientOptions`](../interfaces/BitviewClientOptions.md)

#### Returns

`BitviewClient`

#### Inherited from

`BitviewClientBase.constructor`

## Properties

### \_browserCache

> **\_browserCache**: `Cache` \| `null`

Defined in: [modules/bitview-client/core.js:378](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L378)

#### Inherited from

`BitviewClientBase._browserCache`

***

### \_browserCachePromise

> **\_browserCachePromise**: `Promise`\<`Cache` \| `null`\>

Defined in: [modules/bitview-client/core.js:376](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L376)

#### Inherited from

`BitviewClientBase._browserCachePromise`

***

### \_memCache

> **\_memCache**: `Map`\<`string`, [`_MemEntry`](../type-aliases/MemEntry.md)\<`unknown`\>\>

Defined in: [modules/bitview-client/core.js:385](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L385)

#### Inherited from

`BitviewClientBase._memCache`

***

### \_pinned

> **\_pinned**: `string` \| `null`

Defined in: [modules/bitview-client/core.js:387](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L387)

The server requests go to, if not the configured URL.

#### Inherited from

`BitviewClientBase._pinned`

***

### \_refused

> **\_refused**: `Map`\<`string`, `number`\>

Defined in: [modules/bitview-client/core.js:389](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L389)

Servers passed over, until when.

#### Inherited from

`BitviewClientBase._refused`

***

### HASH

> `static` **HASH**: `string` = `"0200d7abbe2ae3e2545ecf133d71cce60ec306ad968a99254eeb09080e94eafc"`

Defined in: [modules/bitview-client/index.js:7371](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L7371)

The client's content stamp: the SHA-256 of `core.js`, then this file with this value empty, so any other byte of either changes it.

## Accessors

### series

#### Get Signature

> **get** **series**(): [`SeriesTree`](../type-aliases/SeriesTree.md)

Defined in: [modules/bitview-client/index.js:8161](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8161)

##### Returns

[`SeriesTree`](../type-aliases/SeriesTree.md)

## Methods

### \_fetch()

> **\_fetch**(`path`, `init`, `signal?`): `Promise`\<`Response`\>

Defined in: [modules/bitview-client/core.js:404](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L404)

Fetch `path` from the pinned server, else the configured URL. When several servers answer
one URL, each names itself in `bitview-origin` and the requests after go to it, so what one
server minted (a diff's `since`) stays with it. Whatever such an answer says, 5xx included, is
the server's own and goes to the caller; a server that fails to answer (network, timeout) or
answers without the header is gone: it is passed over and a GET goes through the configured
URL again. A POST is never sent twice.

#### Parameters

##### path

`string`

##### init

`RequestInit`

##### signal?

`AbortSignal`

#### Returns

`Promise`\<`Response`\>

#### Inherited from

`BitviewClientBase._fetch`

***

### \_fetchSeriesData()

> **\_fetchSeriesData**\<`T`\>(`path`, `arg?`, `options?`): `Promise`\<[`DateSeriesData`](../type-aliases/DateSeriesData.md)\<`T`\>\>

Defined in: [modules/bitview-client/core.js:727](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L727)

#### Type Parameters

##### T

`T`

#### Parameters

##### path

`string`

##### arg?

[`DateSeriesFetchArg`](../type-aliases/DateSeriesFetchArg.md)\<`T`\>

##### options?

[`ClientFetchOptions`](../interfaces/ClientFetchOptions.md)\<[`DateSeriesData`](../type-aliases/DateSeriesData.md)\<`T`\>\>

#### Returns

`Promise`\<[`DateSeriesData`](../type-aliases/DateSeriesData.md)\<`T`\>\>

#### Inherited from

`BitviewClientBase._fetchSeriesData`

***

### \_follow()

> **\_follow**(`res`): `Response`

Defined in: [modules/bitview-client/core.js:434](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L434)

Pin the server the answer names, unless it's the configured URL or refused.

#### Parameters

##### res

`Response`

#### Returns

`Response`

#### Inherited from

`BitviewClientBase._follow`

***

### \_getCached()

> **\_getCached**\<`T`\>(`path`, `kind`, `parse`, `options?`, `schema?`): `Promise`\<`T`\>

Defined in: [modules/bitview-client/core.js:548](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L548)

Make a GET request with layered caching.

Contract:
- The returned Promise resolves with the **freshest** value (post-revalidation) and rejects
  when that fails, even if a stale value was already delivered.
- `onValue` fires once with the freshest value, or twice if a stale snapshot
  could be shown first (stale-while-revalidate). On a 304 there is no second fire.
- Responses marked `Cache-Control: no-store` are never cached.

Layers:
- L1 (memCache): parsed values keyed by body kind, JSON key-preservation schema and URL. Lets 304s
  skip the parse entirely. A value it holds is shared by every caller, so it's frozen deeply.
- L2 (browserCache): Cache API, survives reload and feeds onValue fast on cold start.

#### Type Parameters

##### T

`T`

#### Parameters

##### path

`string`

##### kind

`"json"` \| `"text"` \| `"bytes"`

The body reader, part of the memCache key

##### parse

(`res`) => `Promise`\<`T`\>

Response body reader

##### options?

[`ClientFetchOptions`](../interfaces/ClientFetchOptions.md)\<`T`\> = `{}`

##### schema?

`any`

JSON key-preservation schema used by the body reader

#### Returns

`Promise`\<`T`\>

#### Inherited from

`BitviewClientBase._getCached`

***

### \_memGet()

> **\_memGet**\<`T`\>(`key`): [`_MemEntry`](../type-aliases/MemEntry.md)\<`T`\> \| `undefined`

Defined in: [modules/bitview-client/core.js:448](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L448)

#### Type Parameters

##### T

`T`

#### Parameters

##### key

`string`

#### Returns

[`_MemEntry`](../type-aliases/MemEntry.md)\<`T`\> \| `undefined`

#### Inherited from

`BitviewClientBase._memGet`

***

### \_memSet()

> **\_memSet**(`key`, `etag`, `value`): `void`

Defined in: [modules/bitview-client/core.js:462](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L462)

#### Parameters

##### key

`string`

##### etag

`string` \| `null`

##### value

`unknown`

#### Returns

`void`

#### Inherited from

`BitviewClientBase._memSet`

***

### \_signal()

> **\_signal**(`signal?`): `AbortSignal`

Defined in: [modules/bitview-client/core.js:477](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L477)

The request's timeout, joined with the caller's signal when one is given.

#### Parameters

##### signal?

`AbortSignal`

#### Returns

`AbortSignal`

#### Inherited from

`BitviewClientBase._signal`

***

### dateToIndex()

> **dateToIndex**(`index`, `d`): `number`

Defined in: [modules/bitview-client/index.js:8155](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8155)

The floor index (latest index whose date is <= the given date); throws for dates before the
index's first date.

#### Parameters

##### index

[`Index`](../type-aliases/Index.md)

##### d

`Date`

#### Returns

`number`

***

### get()

> **get**(`path`, `options?`): `Promise`\<`Response`\>

Defined in: [modules/bitview-client/core.js:494](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L494)

A failure from 502 up, or no answer, is asked again: after 1 s, doubling and jittered so pages that met one outage
come back apart, never sooner than the server's `Retry-After` (in seconds), at once when the device comes back
online, while the next try starts within 60 s of the call.
Then the last failure is thrown.

#### Parameters

##### path

`string`

##### options?

###### cache?

`boolean` = `true`

###### etag?

`string` \| `null`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`Response`\>

#### Inherited from

`BitviewClientBase.get`

***

### getAddress()

> **getAddress**(`address`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`AddressStats`](../interfaces/AddressStats.md)\>\>

Defined in: [modules/bitview-client/index.js:8759](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8759)

Address information

Balance and transaction counts. Supports P2PKH, P2SH, P2WPKH, P2WSH, P2TR and P2A addresses, and P2PK public keys in hex (33 or 65 bytes).

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-address)*

Endpoint: `GET /api/address/{address}`

#### Parameters

##### address

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`AddressStats`](../interfaces/AddressStats.md)\>\>

***

### getAddressConfirmedTxs()

> **getAddressConfirmedTxs**(`address`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Transaction`](../interfaces/Transaction.md)\>[]\>

Defined in: [modules/bitview-client/index.js:8811](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8811)

Address confirmed transactions

Get the newest confirmed transactions for an address, up to `max_txs` (25 by default and at most). For pagination, request `GET /api/address/{address}/txs/chain/{after_txid}` with the last returned txid.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-address-transactions-chain)*

Endpoint: `GET /api/address/{address}/txs/chain`

#### Parameters

##### address

`string`

##### options?

###### cache?

`boolean`

###### max_txs?

`number`

Transactions to return, at most 25 (the default); larger values return 25.

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Transaction`](../interfaces/Transaction.md)\>[]\>

***

### getAddressConfirmedTxsAfter()

> **getAddressConfirmedTxsAfter**(`address`, `after_txid`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Transaction`](../interfaces/Transaction.md)\>[]\>

Defined in: [modules/bitview-client/index.js:8838](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8838)

Address confirmed transactions (paginated)

Get the next confirmed transactions strictly older than `after_txid`, up to `max_txs` (25 by default and at most); a txid outside the address's history answers `[]` (Esplora-canonical pagination form, matches mempool.space).

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-address-transactions-chain)*

Endpoint: `GET /api/address/{address}/txs/chain/{after_txid}`

#### Parameters

##### address

`string`

##### after\_txid

`string`

Last txid from the previous page (return transactions strictly older than this)

##### options?

###### cache?

`boolean`

###### max_txs?

`number`

Transactions to return, at most 25 (the default); larger values return 25.

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Transaction`](../interfaces/Transaction.md)\>[]\>

***

### getAddressHashPrefixMatches()

> **getAddressHashPrefixMatches**(`address_type`, `prefix`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`AddressHashPrefixMatches`](../interfaces/AddressHashPrefixMatches.md)\>\>

Defined in: [modules/bitview-client/index.js:8737](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8737)

Address hash-prefix matches

Find addresses by address type and by the first 1-16 hex nibbles of RapidHash v3 over the raw address payload bytes. Intended for privacy-preserving client-side wallet discovery without sending raw addresses or xpubs. Fetch metadata with `GET /api/address/{address}`.

Endpoint: `GET /api/address/hash-prefix/{address_type}/{prefix}`

#### Parameters

##### address\_type

[`AddressOutputType`](../type-aliases/AddressOutputType.md)

##### prefix

`string`

First 1–16 hexadecimal nibbles of the RapidHash v3 hash over the raw
  address payload bytes.

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`AddressHashPrefixMatches`](../interfaces/AddressHashPrefixMatches.md)\>\>

***

### getAddressMempoolTxs()

> **getAddressMempoolTxs**(`address`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Transaction`](../interfaces/Transaction.md)\>[]\>

Defined in: [modules/bitview-client/index.js:8864](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8864)

Address mempool transactions

Get unconfirmed transactions for an address from the mempool, newest first, up to `max_txs` (50 by default and at most).

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-address-transactions-mempool)*

Endpoint: `GET /api/address/{address}/txs/mempool`

#### Parameters

##### address

`string`

##### options?

###### cache?

`boolean`

###### max_txs?

`number`

Transactions to return, at most 50 (the default); larger values return 50.

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Transaction`](../interfaces/Transaction.md)\>[]\>

***

### getAddressPayloadHashPrefixMatches()

> **getAddressPayloadHashPrefixMatches**(`addressType`, `payload`, `nibbles`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`AddressHashPrefixMatches`](../interfaces/AddressHashPrefixMatches.md)\>\>

Defined in: [modules/bitview-client/index.js:8182](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8182)

#### Parameters

##### addressType

[`AddressOutputType`](../type-aliases/AddressOutputType.md)

##### payload

`number`[] \| `ArrayBuffer` \| `Uint8Array`\<`ArrayBufferLike`\> \| `ArrayBufferView`\<`ArrayBufferLike`\>

Raw payload bytes matching addressType length

##### nibbles

`number`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`AddressHashPrefixMatches`](../interfaces/AddressHashPrefixMatches.md)\>\>

***

### getAddressTxs()

> **getAddressTxs**(`address`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Transaction`](../interfaces/Transaction.md)\>[]\>

Defined in: [modules/bitview-client/index.js:8784](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8784)

Address transactions

Get transaction history for an address, newest first: up to `max_txs` (50 by default and at most), mempool transactions first and confirmed ones filling the rest. To continue, pass the last returned txid as `after_txid`, or request `GET /api/address/{address}/txs/chain/{after_txid}` for confirmed history.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-address-transactions)*

Endpoint: `GET /api/address/{address}/txs`

#### Parameters

##### address

`string`

##### options?

###### after_txid?

`string`

Continue after this transaction, a mempool or a confirmed one: the older ones (a confirmed
  cursor skips the mempool). One that is neither answers 422.

###### cache?

`boolean`

###### max_txs?

`number`

Transactions to return, at most 50 (the default); larger values return 50.

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Transaction`](../interfaces/Transaction.md)\>[]\>

***

### getAddressUtxos()

> **getAddressUtxos**(`address`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Utxo`](../interfaces/Utxo.md)\>[]\>

Defined in: [modules/bitview-client/index.js:8889](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8889)

Address UTXOs

Get unspent transaction outputs (UTXOs) for an address, including unconfirmed ones; outputs that mempool transactions spend are left out.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-address-utxo)*

Endpoint: `GET /api/address/{address}/utxo`

#### Parameters

##### address

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Utxo`](../interfaces/Utxo.md)\>[]\>

***

### getApi()

> **getApi**(`options?`): `Promise`\<`any`\>

Defined in: [modules/bitview-client/index.js:10656](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10656)

Compact API summary

Compact custom summary of the OpenAPI specification for LLM reading: types instead of schemas, `returns` instead of responses, no examples; parameters keep their enum, default and bounds. Not valid OpenAPI: build tools from `GET /openapi.json`.

Endpoint: `GET /api.json`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`any`\>

***

### getAuditPredictions()

> **getAuditPredictions**(`time_period`, `options?`): `Promise`\<readonly (readonly \[`number`, `number`, `number`\])[]\>

Defined in: [modules/bitview-client/index.js:9388](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9388)

Time-bucketed canonical audit match rates

Endpoint: `GET /api/v1/mining/blocks/predictions/{time_period}`

#### Parameters

##### time\_period

[`TimePeriod`](../type-aliases/TimePeriod.md)

Lookback period: `24h`, `3d`, `1w`, `1m`, `3m`, `6m`, `1y`, `2y`, `3y`, `4y` or `all`.

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly (readonly \[`number`, `number`, `number`\])[]\>

***

### getAuditScores()

> **getAuditScores**(`height`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`AuditScore`](../interfaces/AuditScore.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9370](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9370)

Audited scores through a canonical height

Endpoint: `GET /api/v1/mining/blocks/audit/scores/{height}`

#### Parameters

##### height

`number`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`AuditScore`](../interfaces/AuditScore.md)\>[]\>

***

### getBlindbitBlockHash()

> **getBlindbitBlockHash**(`height`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlindbitBlockHash`](../interfaces/BlindbitBlockHash.md)\>\>

Defined in: [modules/bitview-client/index.js:10418](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10418)

Block hash

The hash of the block at a height.

Endpoint: `GET /blindbit/mainnet/block-hash/{height}`

#### Parameters

##### height

`number`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlindbitBlockHash`](../interfaces/BlindbitBlockHash.md)\>\>

***

### getBlindbitBlockHeight()

> **getBlindbitBlockHeight**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlindbitBlockHeight`](../interfaces/BlindbitBlockHeight.md)\>\>

Defined in: [modules/bitview-client/index.js:10398](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10398)

Last indexed block

The height of the last indexed block.

Endpoint: `GET /blindbit/mainnet/block-height`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlindbitBlockHeight`](../interfaces/BlindbitBlockHeight.md)\>\>

***

### getBlindbitFilter()

> **getBlindbitFilter**(`kind`, `height`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlindbitFilter`](../interfaces/BlindbitFilter.md)\>\>

Defined in: [modules/bitview-client/index.js:10487](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10487)

Block filter

A BIP158 Golomb-coded set (P = 19, M = 784,931, keyed by the block hash) of the block's new Taproot output keys (`new-utxos`, the x-only keys) or of its spends of Taproot outputs (`spent`, hashed as in `spent-index`). Repeated elements count once, as in BIP158 (BlindBit repeats them), which leaves every membership test's answer the same.

Endpoint: `GET /blindbit/mainnet/filter/{kind}/{height}`

#### Parameters

##### kind

[`BlindbitFilterKind`](../type-aliases/BlindbitFilterKind.md)

##### height

`number`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlindbitFilter`](../interfaces/BlindbitFilter.md)\>\>

***

### getBlindbitInfo()

> **getBlindbitInfo**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlindbitInfo`](../interfaces/BlindbitInfo.md)\>\>

Defined in: [modules/bitview-client/index.js:10380](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10380)

Server info

The network, the last indexed block, and which tweak modes the server serves: the full index and cut-through, both taking a dust limit.

Endpoint: `GET /blindbit/mainnet/info`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlindbitInfo`](../interfaces/BlindbitInfo.md)\>\>

***

### getBlindbitSpentIndex()

> **getBlindbitSpentIndex**(`height`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlindbitSpentIndex`](../interfaces/BlindbitSpentIndex.md)\>\>

Defined in: [modules/bitview-client/index.js:10507](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10507)

Spent index

The block's spends of Taproot outputs, each the first 8 bytes of `sha256(txid ‖ vout ‖ block hash)` in hex (the txid and this block's hash in internal byte order, the vout little-endian): a wallet hashes its own outpoints to find which this block spends. Always an object, even when empty (BlindBit then answers `[]`, which spdk can't read).

Endpoint: `GET /blindbit/mainnet/spent-index/{height}`

#### Parameters

##### height

`number`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlindbitSpentIndex`](../interfaces/BlindbitSpentIndex.md)\>\>

***

### getBlindbitTweakIndex()

> **getBlindbitTweakIndex**(`height`, `options?`): `Promise`\<readonly `string`[]\>

Defined in: [modules/bitview-client/index.js:10439](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10439)

Tweak index

The tweaks of a block's eligible transactions with a Taproot output of at least `dustLimit` sats, as compressed points in hex, in block order. A light wallet multiplies each by its scan key and tests the resulting output keys against the block's `filter/new-utxos`. `dustLimit` is optional and takes any value, as BlindBit takes it (0 when left out), but transactions whose Taproot outputs all hold less than 600 sats aren't held, so any limit below 600 answers as 600.

Endpoint: `GET /blindbit/mainnet/tweak-index/{height}`

#### Parameters

##### height

`number`

##### options?

###### cache?

`boolean`

###### dustLimit?

`number`

Minimum Taproot output value in sats. Defaults to 0.

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly `string`[]\>

***

### getBlindbitTweaks()

> **getBlindbitTweaks**(`height`, `options?`): `Promise`\<readonly `string`[]\>

Defined in: [modules/bitview-client/index.js:10463](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10463)

Cut-through tweaks

`tweak-index`'s tweaks of the transactions that still have an unspent Taproot output of at least `dustLimit` sats, as of the last indexed block: what a wallet restoring its balance alone scans. The wallet's limit applies to unspent outputs even below 600 sats.

Endpoint: `GET /blindbit/mainnet/tweaks/{height}`

#### Parameters

##### height

`number`

##### options?

###### cache?

`boolean`

###### dustLimit?

`number`

Minimum Taproot output value in sats. Defaults to 0.

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly `string`[]\>

***

### getBlindbitUtxos()

> **getBlindbitUtxos**(`height`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlindbitUtxo`](../interfaces/BlindbitUtxo.md)\>[]\>

Defined in: [modules/bitview-client/index.js:10527](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10527)

Taproot outputs

Every Taproot output of the block's eligible transactions (those `tweak-index` lists), in block order, each marked spent or not as of the last indexed block. `block_height` and `timestamp` are the block's (BlindBit sends 0 for the height, and for the time of spent outputs). An output whose key isn't a point on the curve is left out: it can't be a payment, and spdk refuses a whole block over one.

Endpoint: `GET /blindbit/mainnet/utxos/{height}`

#### Parameters

##### height

`number`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlindbitUtxo`](../interfaces/BlindbitUtxo.md)\>[]\>

***

### getBlock()

> **getBlock**(`hash`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockInfo`](../interfaces/BlockInfo.md)\>\>

Defined in: [modules/bitview-client/index.js:8934](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8934)

Block information

Details of a block by hash: height, time, transaction count, size, weight, and difficulty.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block)*

Endpoint: `GET /api/block/{hash}`

#### Parameters

##### hash

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockInfo`](../interfaces/BlockInfo.md)\>\>

***

### getBlockAudit()

> **getBlockAudit**(`hash`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`AuditDetail`](../interfaces/AuditDetail.md)\>\>

Defined in: [modules/bitview-client/index.js:9316](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9316)

Recorded missing, fresh, conflicting, added and unseen transactions

Endpoint: `GET /api/v1/mining/blocks/audit/{hash}`

#### Parameters

##### hash

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`AuditDetail`](../interfaces/AuditDetail.md)\>\>

***

### getBlockAuditScore()

> **getBlockAuditScore**(`hash`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`AuditScoreResponse`](../type-aliases/AuditScoreResponse.md)\>\>

Defined in: [modules/bitview-client/index.js:9336](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9336)

Recorded audit score for a block hash

A permanent server-local score. A missing audit returns the JSON string "null".

Endpoint: `GET /api/v1/mining/blocks/audit/score/{hash}`

#### Parameters

##### hash

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`AuditScoreResponse`](../type-aliases/AuditScoreResponse.md)\>\>

***

### getBlockAuditSummary()

> **getBlockAuditSummary**(`hash`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`AuditSummary`](../interfaces/AuditSummary.md)\>\>

Defined in: [modules/bitview-client/index.js:9298](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9298)

This server's recorded block expectation

Endpoint: `GET /api/v1/block/{hash}/audit-summary`

#### Parameters

##### hash

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`AuditSummary`](../interfaces/AuditSummary.md)\>\>

***

### getBlockByTimestamp()

> **getBlockByTimestamp**(`timestamp`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockTimestamp`](../interfaces/BlockTimestamp.md)\>\>

Defined in: [modules/bitview-client/index.js:9022](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9022)

Block by timestamp

Find the block with the greatest header timestamp at or before the given UNIX timestamp, choosing the earliest height on ties.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-timestamp)*

Endpoint: `GET /api/v1/mining/blocks/timestamp/{timestamp}`

#### Parameters

##### timestamp

`number`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockTimestamp`](../interfaces/BlockTimestamp.md)\>\>

***

### getBlockFeeRates()

> **getBlockFeeRates**(`time_period`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockFeeRatesEntry`](../interfaces/BlockFeeRatesEntry.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9752](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9752)

Block fee rates

Get block fee rate percentiles (min, 10th, 25th, median, 75th, 90th, max) for a time period, each a whole sat/vB (`/precise` for 3 decimals).

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-feerates)*

Endpoint: `GET /api/v1/mining/blocks/fee-rates/{time_period}`

#### Parameters

##### time\_period

[`TimePeriod`](../type-aliases/TimePeriod.md)

Lookback period: `24h`, `3d`, `1w`, `1m`, `3m`, `6m`, `1y`, `2y`, `3y`, `4y` or `all`.

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockFeeRatesEntry`](../interfaces/BlockFeeRatesEntry.md)\>[]\>

***

### getBlockFeeRatesPrecise()

> **getBlockFeeRatesPrecise**(`time_period`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockFeeRatesPreciseEntry`](../interfaces/BlockFeeRatesPreciseEntry.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9774](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9774)

Block fee rates (precise)

Get block fee rate percentiles (min, 10th, 25th, median, 75th, 90th, max) for a time period, each in sat/vB to 3 decimals.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-feerates)*

Endpoint: `GET /api/v1/mining/blocks/fee-rates/{time_period}/precise`

#### Parameters

##### time\_period

[`TimePeriod`](../type-aliases/TimePeriod.md)

Lookback period: `24h`, `3d`, `1w`, `1m`, `3m`, `6m`, `1y`, `2y`, `3y`, `4y` or `all`.

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockFeeRatesPreciseEntry`](../interfaces/BlockFeeRatesPreciseEntry.md)\>[]\>

***

### getBlockFees()

> **getBlockFees**(`time_period`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockFeesEntry`](../interfaces/BlockFeesEntry.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9708](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9708)

Block fees

Get average total fees per block for a time period.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-fees)*

Endpoint: `GET /api/v1/mining/blocks/fees/{time_period}`

#### Parameters

##### time\_period

[`TimePeriod`](../type-aliases/TimePeriod.md)

Lookback period: `24h`, `3d`, `1w`, `1m`, `3m`, `6m`, `1y`, `2y`, `3y`, `4y` or `all`.

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockFeesEntry`](../interfaces/BlockFeesEntry.md)\>[]\>

***

### getBlockHashByHeight()

> **getBlockHashByHeight**(`height`, `options?`): `Promise`\<`string`\>

Defined in: [modules/bitview-client/index.js:9000](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9000)

Block hash by height

Block hash as plain text.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-height)*

Endpoint: `GET /api/block-height/{height}`

#### Parameters

##### height

`number`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`string`\>

***

### getBlockHeader()

> **getBlockHeader**(`hash`, `options?`): `Promise`\<`string`\>

Defined in: [modules/bitview-client/index.js:8978](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8978)

Block header

Returns the hex-encoded 80-byte block header.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-header)*

Endpoint: `GET /api/block/{hash}/header`

#### Parameters

##### hash

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`string`\>

***

### getBlockRaw()

> **getBlockRaw**(`hash`, `options?`): `Promise`\<`Uint8Array`\<`ArrayBufferLike`\>\>

Defined in: [modules/bitview-client/index.js:9044](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9044)

Raw block

Returns the raw block data in binary format.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-raw)*

Endpoint: `GET /api/block/{hash}/raw`

#### Parameters

##### hash

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`Uint8Array`\<`ArrayBufferLike`\>\>

***

### getBlockRewards()

> **getBlockRewards**(`time_period`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockRewardsEntry`](../interfaces/BlockRewardsEntry.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9730](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9730)

Block rewards

Get average coinbase reward (subsidy + fees) per block for a time period.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-rewards)*

Endpoint: `GET /api/v1/mining/blocks/rewards/{time_period}`

#### Parameters

##### time\_period

[`TimePeriod`](../type-aliases/TimePeriod.md)

Lookback period: `24h`, `3d`, `1w`, `1m`, `3m`, `6m`, `1y`, `2y`, `3y`, `4y` or `all`.

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockRewardsEntry`](../interfaces/BlockRewardsEntry.md)\>[]\>

***

### getBlocks()

> **getBlocks**(`options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockInfo`](../interfaces/BlockInfo.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9216](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9216)

Recent blocks

The last 10 blocks.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-blocks)*

Endpoint: `GET /api/blocks`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockInfo`](../interfaces/BlockInfo.md)\>[]\>

***

### getBlocksFromHeight()

> **getBlocksFromHeight**(`height`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockInfo`](../interfaces/BlockInfo.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9238](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9238)

Blocks from height

Retrieve up to 10 blocks going backwards from the given height. For example, height=100 returns blocks 100, 99, 98, ..., 91. Height=0 returns only block 0. A height past the tip is not found.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-blocks)*

Endpoint: `GET /api/blocks/{height}`

#### Parameters

##### height

`number`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockInfo`](../interfaces/BlockInfo.md)\>[]\>

***

### getBlockSizesWeights()

> **getBlockSizesWeights**(`time_period`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockSizesWeights`](../interfaces/BlockSizesWeights.md)\>\>

Defined in: [modules/bitview-client/index.js:9796](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9796)

Block sizes and weights

Get average block sizes and weights for a time period.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-sizes-weights)*

Endpoint: `GET /api/v1/mining/blocks/sizes-weights/{time_period}`

#### Parameters

##### time\_period

[`TimePeriod`](../type-aliases/TimePeriod.md)

Lookback period: `24h`, `3d`, `1w`, `1m`, `3m`, `6m`, `1y`, `2y`, `3y`, `4y` or `all`.

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockSizesWeights`](../interfaces/BlockSizesWeights.md)\>\>

***

### getBlockStatus()

> **getBlockStatus**(`hash`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockStatus`](../interfaces/BlockStatus.md)\>\>

Defined in: [modules/bitview-client/index.js:9066](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9066)

Block status

Whether the block is in the best chain and, if so, its height and the hash of the next block. A block outside the best chain (orphaned or unknown) reports `in_best_chain: false`.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-status)*

Endpoint: `GET /api/block/{hash}/status`

#### Parameters

##### hash

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockStatus`](../interfaces/BlockStatus.md)\>\>

***

### getBlocksV1()

> **getBlocksV1**(`options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockInfoV1`](../interfaces/BlockInfoV1.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9258](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9258)

Recent blocks with extras

Retrieve the last 15 blocks with extended data including pool identification and fee statistics.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-blocks-v1)*

Endpoint: `GET /api/v1/blocks`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockInfoV1`](../interfaces/BlockInfoV1.md)\>[]\>

***

### getBlocksV1FromHeight()

> **getBlocksV1FromHeight**(`height`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockInfoV1`](../interfaces/BlockInfoV1.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9280](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9280)

Blocks from height with extras

Retrieve up to 15 blocks with extended data going backwards from the given height: the published blocks among the 15 heights ending at it, so fewer (or none) past the tip.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-blocks-v1)*

Endpoint: `GET /api/v1/blocks/{height}`

#### Parameters

##### height

`number`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockInfoV1`](../interfaces/BlockInfoV1.md)\>[]\>

***

### getBlockTemplate()

> **getBlockTemplate**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockTemplate`](../interfaces/BlockTemplate.md)\>\>

Defined in: [modules/bitview-client/index.js:10017](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10017)

Next block template

The next block's template (BIP 22), built by Bitview: projected block 0's transactions in its order, as `GET /api/mempool-blocks/0` serves them, every parent before its children. It holds `version`, `previousblockhash`, `transactions` (each with `data`, `txid`, `hash`, `depends`, `fee`, `sigops`, `weight`), `coinbasevalue` (the subsidy plus the transactions' fees), `target`, `bits`, `curtime`, `mintime` (the tip's median time past plus one, raised by BIP 94 and BIP 54 at a retarget's edges, as Bitcoin Core computes it), `height`, `default_witness_commitment` and the rest, the format pools and mining software read. A complete block once a miner adds a coinbase paying `coinbasevalue` and carrying `default_witness_commitment`. Built once per projection of block 0 and dated as the request arrives (`curtime`), always on the current tip: `503` for the moment after a new block, until block 0 is projected on it. Bitcoin Core doesn't validate it first: check it as any template from a third party.

*[BIP 22](https://github.com/bitcoin/bips/blob/master/bip-0022.mediawiki)*

Endpoint: `GET /api/block-template`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockTemplate`](../interfaces/BlockTemplate.md)\>\>

***

### getBlockTipHash()

> **getBlockTipHash**(`options?`): `Promise`\<`string`\>

Defined in: [modules/bitview-client/index.js:9106](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9106)

Block tip hash

Hash of the latest block.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-tip-hash)*

Endpoint: `GET /api/blocks/tip/hash`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`string`\>

***

### getBlockTipHeight()

> **getBlockTipHeight**(`options?`): `Promise`\<`number`\>

Defined in: [modules/bitview-client/index.js:9086](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9086)

Block tip height

Height of the latest block.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-tip-height)*

Endpoint: `GET /api/blocks/tip/height`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`number`\>

***

### getBlockTxid()

> **getBlockTxid**(`hash`, `index`, `options?`): `Promise`\<`string`\>

Defined in: [modules/bitview-client/index.js:9129](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9129)

Transaction ID at index

Retrieve a single transaction ID at a specific index within a block. Returns plain text txid.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-transaction-id)*

Endpoint: `GET /api/block/{hash}/txid/{index}`

#### Parameters

##### hash

`string`

##### index

`number`

Transaction index within the block (0-based)

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`string`\>

***

### getBlockTxids()

> **getBlockTxids**(`hash`, `options?`): `Promise`\<readonly `string`[]\>

Defined in: [modules/bitview-client/index.js:9151](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9151)

Block transaction IDs

Transaction IDs in block order.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-transaction-ids)*

Endpoint: `GET /api/block/{hash}/txids`

#### Parameters

##### hash

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly `string`[]\>

***

### getBlockTxs()

> **getBlockTxs**(`hash`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Transaction`](../interfaces/Transaction.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9173](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9173)

Block transactions

Up to 25 transactions starting at index 0.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-transactions)*

Endpoint: `GET /api/block/{hash}/txs`

#### Parameters

##### hash

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Transaction`](../interfaces/Transaction.md)\>[]\>

***

### getBlockTxsFromIndex()

> **getBlockTxsFromIndex**(`hash`, `start_index`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Transaction`](../interfaces/Transaction.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9196](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9196)

Block transactions (paginated)

Up to 25 transactions starting at `start_index`, a multiple of 25.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-transactions)*

Endpoint: `GET /api/block/{hash}/txs/{start_index}`

#### Parameters

##### hash

`string`

##### start\_index

`number`

Starting transaction index within the block (0-based)

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Transaction`](../interfaces/Transaction.md)\>[]\>

***

### getBlockV1()

> **getBlockV1**(`hash`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockInfoV1`](../interfaces/BlockInfoV1.md)\>\>

Defined in: [modules/bitview-client/index.js:8956](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8956)

Block (v1)

Returns block details with extras by hash.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-v1)*

Endpoint: `GET /api/v1/block/{hash}`

#### Parameters

##### hash

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockInfoV1`](../interfaces/BlockInfoV1.md)\>\>

***

### getBytes()

> **getBytes**(`path`, `options?`): `Promise`\<`Uint8Array`\<`ArrayBufferLike`\>\>

Defined in: [modules/bitview-client/core.js:665](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L665)

Cached and supports `onValue`, same as `getJson`.

#### Parameters

##### path

`string`

##### options?

[`ClientFetchOptions`](../interfaces/ClientFetchOptions.md)\<`Uint8Array`\<`ArrayBufferLike`\>\>

#### Returns

`Promise`\<`Uint8Array`\<`ArrayBufferLike`\>\>

#### Inherited from

`BitviewClientBase.getBytes`

***

### getCpfp()

> **getCpfp**(`txid`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Cpfp`](../type-aliases/Cpfp.md)\>\>

Defined in: [modules/bitview-client/index.js:10059](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10059)

CPFP info

Returns ancestors and descendants for a CPFP (Child Pays For Parent) transaction, including the effective fee rate of the package. A mempool transaction answers its live package; a confirmed one its package among its block's transactions; an unknown transaction, or a confirmed one without relatives in its block, `{"ancestors":[]}`.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-children-pay-for-parent)*

Endpoint: `GET /api/v1/cpfp/{txid}`

#### Parameters

##### txid

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Cpfp`](../type-aliases/Cpfp.md)\>\>

***

### getDifficultyAdjustment()

> **getDifficultyAdjustment**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`DifficultyAdjustment`](../interfaces/DifficultyAdjustment.md)\>\>

Defined in: [modules/bitview-client/index.js:8668](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8668)

Difficulty adjustment

Get current difficulty adjustment progress and estimates. Every field is computed from the chain alone, so the answer changes only with a new block: elapsed time is measured to the tip block, and `estimatedRetargetDate` is the tip block's time plus `remainingTime`, where mempool.space counts both from its clock. That date is early by the tip's age and, with a block or two left in the epoch, can be before now; add `remainingTime` to your own clock for a date counted from now.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-difficulty-adjustment)*

Endpoint: `GET /api/v1/difficulty-adjustment`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`DifficultyAdjustment`](../interfaces/DifficultyAdjustment.md)\>\>

***

### getDifficultyAdjustments()

> **getDifficultyAdjustments**(`options?`): `Promise`\<readonly (readonly \[`number`, `number`, `number`, `number`\])[]\>

Defined in: [modules/bitview-client/index.js:9642](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9642)

Difficulty adjustments (all time)

Every difficulty adjustment in the chain's history.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-difficulty-adjustments)*

Endpoint: `GET /api/v1/mining/difficulty-adjustments`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly (readonly \[`number`, `number`, `number`, `number`\])[]\>

***

### getDifficultyAdjustmentsByPeriod()

> **getDifficultyAdjustmentsByPeriod**(`time_period`, `options?`): `Promise`\<readonly (readonly \[`number`, `number`, `number`, `number`\])[]\>

Defined in: [modules/bitview-client/index.js:9664](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9664)

Difficulty adjustments

Get historical difficulty adjustments for a time period.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-difficulty-adjustments)*

Endpoint: `GET /api/v1/mining/difficulty-adjustments/{time_period}`

#### Parameters

##### time\_period

[`TimePeriod`](../type-aliases/TimePeriod.md)

Lookback period: `24h`, `3d`, `1w`, `1m`, `3m`, `6m`, `1y`, `2y`, `3y`, `4y` or `all`.

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly (readonly \[`number`, `number`, `number`, `number`\])[]\>

***

### getDiskUsage()

> **getDiskUsage**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`DiskUsage`](../interfaces/DiskUsage.md)\>\>

Defined in: [modules/bitview-client/index.js:8287](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8287)

Disk usage

Returns the bytes Bitview's data takes on disk and the bytes of the node's block files. Bitview's total is its indexer stores' table files as the stores track them, plus the allocated bytes (file lengths on non-Unix platforms) of every other file in its data directory, the server's own logs left out, measured when the server starts and after each indexed block. The node's total is its own estimate (`getblockchaininfo`'s `size_on_disk`: block and undo files, without its block index), as of the node's last new tip. No request reads the filesystem or asks the node. The ETag is made from both totals.

Endpoint: `GET /api/server/disk`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`DiskUsage`](../interfaces/DiskUsage.md)\>\>

***

### getFullrbfReplacements()

> **getFullrbfReplacements**(`options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`ReplacementNode`](../interfaces/ReplacementNode.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9956](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9956)

Recent full-RBF replacements

Same response shape as `GET /api/v1/replacements`, but limited to trees where at least one predecessor was non-signaling (full-RBF).

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-fullrbf-replacements)*

Endpoint: `GET /api/v1/fullrbf/replacements`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`ReplacementNode`](../interfaces/ReplacementNode.md)\>[]\>

***

### getHashrate()

> **getHashrate**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`HashrateSummary`](../interfaces/HashrateSummary.md)\>\>

Defined in: [modules/bitview-client/index.js:9600](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9600)

Network hashrate (all time)

Get network hashrate and difficulty data for all time.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-hashrate)*

Endpoint: `GET /api/v1/mining/hashrate`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`HashrateSummary`](../interfaces/HashrateSummary.md)\>\>

***

### getHashrateByPeriod()

> **getHashrateByPeriod**(`time_period`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`HashrateSummary`](../interfaces/HashrateSummary.md)\>\>

Defined in: [modules/bitview-client/index.js:9622](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9622)

Network hashrate

Get network hashrate and difficulty data for a time period.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-hashrate)*

Endpoint: `GET /api/v1/mining/hashrate/{time_period}`

#### Parameters

##### time\_period

[`TimePeriod`](../type-aliases/TimePeriod.md)

Lookback period: `24h`, `3d`, `1w`, `1m`, `3m`, `6m`, `1y`, `2y`, `3y`, `4y` or `all`.

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`HashrateSummary`](../interfaces/HashrateSummary.md)\>\>

***

### getHealth()

> **getHealth**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Health`](../interfaces/Health.md)\>\>

Defined in: [modules/bitview-client/index.js:8212](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8212)

Health check

Local health and query-readiness check. Returns server identity, uptime, and the sync status of `GET /api/server/sync`, without a bitcoind round-trip. `status` says the server answers, whatever `blocks_behind` is. Reads the published prefix during processing; an empty index returns 503 `state_updating` at once. Responses are not cached.

Endpoint: `GET /health`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Health`](../interfaces/Health.md)\>\>

***

### getHistoricalPrice()

> **getHistoricalPrice**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`HistoricalPrice`](../interfaces/HistoricalPrice.md)\>\>

Defined in: [modules/bitview-client/index.js:8711](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8711)

Historical price

Completed four-hour BTC/USD closes, newest first as mempool.space lists them, labeled by interval end, from the first priced interval (2010-08-16). With a UNIX timestamp, returns the latest nonempty completed close at or before it; before the first close returns an empty list. The current partial interval is excluded. USD only (`currency` accepts `USD`); exchangeRates is empty.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-historical-price)*

Endpoint: `GET /api/v1/historical-price`

#### Parameters

##### options?

###### cache?

`boolean`

###### currency?

`"USD"`

Quote currency: USD, the only one served

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

###### timestamp?

`number`

UNIX timestamp: the latest close at or before it

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`HistoricalPrice`](../interfaces/HistoricalPrice.md)\>\>

***

### getJson()

> **getJson**\<`T`\>(`path`, `options?`, `keep?`): `Promise`\<[`Frozen`](../type-aliases/Frozen.md)\<`T`\>\>

Defined in: [modules/bitview-client/core.js:645](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L645)

Cached and supports `onValue`. Field names come camelCased, map keys as sent (`keep`). The
value may be the memory cache's, shared and frozen: typed so, as `Frozen<T>` for the `T` given
(`getJson<T>(…)`, or a cast in JavaScript: `unknown` otherwise).

#### Type Parameters

##### T

`T` = `unknown`

#### Parameters

##### path

`string`

##### options?

[`ClientFetchOptions`](../interfaces/ClientFetchOptions.md)\<[`Frozen`](../type-aliases/Frozen.md)\<`T`\>\>

##### keep?

`any`

Where the response has maps, as `_camelKeys` takes it

#### Returns

`Promise`\<[`Frozen`](../type-aliases/Frozen.md)\<`T`\>\>

#### Inherited from

`BitviewClientBase.getJson`

***

### getLivePrice()

> **getLivePrice**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<`number` \| `null`\>\>

Defined in: [modules/bitview-client/index.js:10562](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10562)

Live BTC/USD price

Current BTC/USD price in dollars, derived from on-chain round-dollar output patterns in the oracle's recent-block window, with the mempool's outputs blended in when available, to the cent: `price` of `GET /api/oracle/live`. Confirmed per-height history is available at `GET /api/series/price/height`. Not found before the oracle's first prices.

Endpoint: `GET /api/oracle/price`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<`number` \| `null`\>\>

***

### getLogs()

> **getLogs**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Logs`](../interfaces/Logs.md)\>\>

Defined in: [modules/bitview-client/index.js:8266](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8266)

Logs

The server's last log lines, at most 1,000, oldest first: requests (status, method, path and duration; never who made them) and everything else it logs. To read on, send the answer's `next` back as `after`: the lines since, each once. A jump in `seq` shows lines that left memory before the next request; another `started_unix_ms` shows the server restarted (and its answer has every kept line). Answers are cached for a second.

Endpoint: `GET /api/server/logs`

#### Parameters

##### options?

###### after?

`string`

The last answer's `next`: only the lines since. From a process that's since restarted, or none, every kept line.

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Logs`](../interfaces/Logs.md)\>\>

***

### getMempool()

> **getMempool**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`MempoolInfo`](../interfaces/MempoolInfo.md)\>\>

Defined in: [modules/bitview-client/index.js:9876](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9876)

Mempool statistics

Current mempool backlog: transaction count, total virtual size, total fees, and fee histogram.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mempool)*

Endpoint: `GET /api/mempool`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`MempoolInfo`](../interfaces/MempoolInfo.md)\>\>

***

### getMempoolBlock()

> **getMempoolBlock**(`index`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`MempoolBlockContent`](../interfaces/MempoolBlockContent.md)\>\>

Defined in: [modules/bitview-client/index.js:9976](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9976)

Projected mempool block

A projected mempool block with its transactions in block order, each in esplora's light shape as `GET /api/mempool/recent` lists them (`txid`, `fee`, `vsize`, `value`: the whole body is at `GET /api/tx/{txid}`), and its stats, by position as `GET /api/v1/fees/mempool-blocks` lists them: 0 is the next block, packed by Bitview as the rest are. The last one answers 404 while it holds more than a block (what's left of a busy mempool: only its stats are served), as does a block past the projection. The returned `hash` is an opaque content token: poll `GET /api/mempool-blocks/{index}/diff/{hash}` to follow changes instead of refetching the block.

Endpoint: `GET /api/mempool-blocks/{index}`

#### Parameters

##### index

`number`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`MempoolBlockContent`](../interfaces/MempoolBlockContent.md)\>\>

***

### getMempoolBlockDiff()

> **getMempoolBlockDiff**(`index`, `since`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`MempoolBlockDiff`](../interfaces/MempoolBlockDiff.md)\>\>

Defined in: [modules/bitview-client/index.js:9997](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9997)

Projected mempool block changes

The projected mempool block's changes since the client's copy at `since`. `order` is the new block in order: each entry is either `[start, count]`, the client's transactions `start..start + count` kept in order, or a transaction in the same light shape as the block's, to place there, replacing what was known of its txid. Walk `order` once to rebuild, replace the cached `stats` with the response's, and evict what was cached for the txids in `removed`. Use the response `hash` as the next `since`; with `If-None-Match` an unchanged block answers 304. A `since` this server doesn't hold (aged out, another server's, or from before a restart) is answered from no copy, with `since` `"0"`: every entry is new and `removed` is empty, so replace the copy and drop what was cached for txids not in `order`.

Endpoint: `GET /api/mempool-blocks/{index}/diff/{since}`

#### Parameters

##### index

`number`

##### since

`string`

The `hash` of the client's copy, from the block or a previous diff

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`MempoolBlockDiff`](../interfaces/MempoolBlockDiff.md)\>\>

***

### getMempoolBlocks()

> **getMempoolBlocks**(`options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`MempoolBlock`](../interfaces/MempoolBlock.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9816](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9816)

Projected mempool blocks

Projected blocks for fee estimation, up to eight as mempool.space's. Every block, block 0 the next, is packed as Core's block assembler packs (whole CPFP chunks by feerate, in dependency order, within Core's default weight and sigop budgets), ranked by the node's signed modified fees (including `prioritisetransaction`), with paid fees in the statistics. The last holds whatever is left: more than a block when the mempool is busy. `GET /api/mempool-blocks/{index}` serves each with its transactions, except such a last one.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mempool-blocks-fees)*

Endpoint: `GET /api/v1/fees/mempool-blocks`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`MempoolBlock`](../interfaces/MempoolBlock.md)\>[]\>

***

### getMempoolRecent()

> **getMempoolRecent**(`options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`MempoolTxSummary`](../interfaces/MempoolTxSummary.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9916](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9916)

Recent mempool transactions

Get the last 10 transactions to enter the mempool.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mempool-recent)*

Endpoint: `GET /api/mempool/recent`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`MempoolTxSummary`](../interfaces/MempoolTxSummary.md)\>[]\>

***

### getMempoolTxids()

> **getMempoolTxids**(`options?`): `Promise`\<readonly `string`[]\>

Defined in: [modules/bitview-client/index.js:9896](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9896)

Mempool transaction IDs

Get all transaction IDs currently in the mempool.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mempool-transaction-ids)*

Endpoint: `GET /api/mempool/txids`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly `string`[]\>

***

### getOpenapi()

> **getOpenapi**(`options?`): `Promise`\<`any`\>

Defined in: [modules/bitview-client/index.js:10638](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10638)

OpenAPI specification

Full OpenAPI 3.1 specification for this API. Build tools from this document.

Endpoint: `GET /openapi.json`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`any`\>

***

### getOracleBlock()

> **getOracleBlock**(`height`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`OracleBlock`](../interfaces/OracleBlock.md)\>\>

Defined in: [modules/bitview-client/index.js:10600](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10600)

The oracle at a block

How the oracle read a confirmed block, after height 508,000: what it counted (the smoothed histogram of the payments of the block and the 11 before it, by amount on its log scale; the block's outputs as its filter judged them, each skipped one under the first rule that skips it), where it looked (every candidate bin in its window, 12 below the block before's answer to 11 above, with its score), what it found (the bin it picked and its price) and how well its stencil fits around that answer (every bin within 120 of it, with its score), with the stencil's 19 round-dollar amounts. Bins: 200 a decade, a bin `round(log10(sats) * 200)`; as where $100 lands, a bin is the price `10^(10 - bin / 200)` dollars. A settled block's never changes.

Endpoint: `GET /api/oracle/blocks/{height}`

#### Parameters

##### height

`number`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`OracleBlock`](../interfaces/OracleBlock.md)\>\>

***

### getOracleLive()

> **getOracleLive**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`OracleBlock`](../interfaces/OracleBlock.md)\>\>

Defined in: [modules/bitview-client/index.js:10580](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10580)

The oracle now

The oracle's reading now, as `GET /api/oracle/blocks/{height}` reads a block: with the mempool's outputs blended in as the next block (`mempool` true, `height` the next block's, `outputs` the mempool's), its search from the tip's answer, `price` the live price; without a mempool at the tip, the tip block's own. One snapshot: its parts never from two moments, `hash` the confirmed tip it was read at. Not found before the oracle's first prices, nor before height 508,000.

Endpoint: `GET /api/oracle/live`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`OracleBlock`](../interfaces/OracleBlock.md)\>\>

***

### getOraclePayments()

> **getOraclePayments**(`start`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`OraclePayments`](../interfaces/OraclePayments.md)\>\>

Defined in: [modules/bitview-client/index.js:10620](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10620)

The oracle's payments, 144 blocks at a time

For each of the 144 blocks from `start` (a multiple of 144, else a bad request; from 508,032, earlier ones out of range): its payments as the oracle filters them, each read as each of its 19 round-dollar amounts ($1 to $10,000) at its exact amount in sats, counted by the price each reading implies, in buckets a tenth of a bin wide (0.115% of price) over the block's search window: finer than the oracle's bins, the evidence behind its prices. The chunk at the tip holds its blocks so far, `hash` its last block's; a whole, settled chunk never changes.

Endpoint: `GET /api/oracle/payments/{start}`

#### Parameters

##### start

`number`

The first block's height.

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`OraclePayments`](../interfaces/OraclePayments.md)\>\>

***

### getPool()

> **getPool**(`slug`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`PoolDetail`](../interfaces/PoolDetail.md)\>\>

Defined in: [modules/bitview-client/index.js:9471](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9471)

Mining pool details

Block counts and mining shares by time period for one pool.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pool)*

Endpoint: `GET /api/v1/mining/pool/{slug}`

#### Parameters

##### slug

[`PoolSlug`](../type-aliases/PoolSlug.md)

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`PoolDetail`](../interfaces/PoolDetail.md)\>\>

***

### getPoolBlocks()

> **getPoolBlocks**(`slug`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockInfoV1`](../interfaces/BlockInfoV1.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9557](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9557)

Mining pool blocks

Get up to 100 recent blocks mined by a specific pool.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pool-blocks)*

Endpoint: `GET /api/v1/mining/pool/{slug}/blocks`

#### Parameters

##### slug

[`PoolSlug`](../type-aliases/PoolSlug.md)

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockInfoV1`](../interfaces/BlockInfoV1.md)\>[]\>

***

### getPoolBlocksFromHeight()

> **getPoolBlocksFromHeight**(`slug`, `height`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockInfoV1`](../interfaces/BlockInfoV1.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9580](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9580)

Mining pool blocks before height

Get up to 100 blocks mined by a specific pool strictly below the given height (pass the last height of a page to get the next one).

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pool-blocks)*

Endpoint: `GET /api/v1/mining/pool/{slug}/blocks/{height}`

#### Parameters

##### slug

[`PoolSlug`](../type-aliases/PoolSlug.md)

##### height

`number`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`BlockInfoV1`](../interfaces/BlockInfoV1.md)\>[]\>

***

### getPoolHashrate()

> **getPoolHashrate**(`slug`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`PoolHashrateEntry`](../interfaces/PoolHashrateEntry.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9535](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9535)

Mining pool hashrate

Get hashrate history for a specific mining pool.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pool-hashrate)*

Endpoint: `GET /api/v1/mining/pool/{slug}/hashrate`

#### Parameters

##### slug

[`PoolSlug`](../type-aliases/PoolSlug.md)

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`PoolHashrateEntry`](../interfaces/PoolHashrateEntry.md)\>[]\>

***

### getPoolRanking()

> **getPoolRanking**(`time_period`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`PoolsSummary`](../interfaces/PoolsSummary.md)\>\>

Defined in: [modules/bitview-client/index.js:9449](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9449)

Mining pool statistics

Get mining pool statistics for a time period.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pools)*

Endpoint: `GET /api/v1/mining/pools/{time_period}`

#### Parameters

##### time\_period

[`TimePeriod`](../type-aliases/TimePeriod.md)

Lookback period: `24h`, `3d`, `1w`, `1m`, `3m`, `6m`, `1y`, `2y`, `3y`, `4y` or `all`.

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`PoolsSummary`](../interfaces/PoolsSummary.md)\>\>

***

### getPools()

> **getPools**(`options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`PoolInfo`](../interfaces/PoolInfo.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9427](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9427)

List all mining pools

Every known mining pool.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pools)*

Endpoint: `GET /api/v1/mining/pools`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`PoolInfo`](../interfaces/PoolInfo.md)\>[]\>

***

### getPoolsHashrate()

> **getPoolsHashrate**(`options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`PoolHashrateEntry`](../interfaces/PoolHashrateEntry.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9491](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9491)

All pools hashrate (all time)

Get weekly hashrate data, over the whole chain, of the mining pools that mined in the last week, by time and then their weekly rank.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pool-hashrates)*

Endpoint: `GET /api/v1/mining/hashrate/pools`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`PoolHashrateEntry`](../interfaces/PoolHashrateEntry.md)\>[]\>

***

### getPoolsHashrateByPeriod()

> **getPoolsHashrateByPeriod**(`time_period`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`PoolHashrateEntry`](../interfaces/PoolHashrateEntry.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9513](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9513)

All pools hashrate

Get weekly hashrate data, for a time period, of the mining pools that mined in the last week, by time and then their weekly rank.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pool-hashrates)*

Endpoint: `GET /api/v1/mining/hashrate/pools/{time_period}`

#### Parameters

##### time\_period

[`TimePeriod`](../type-aliases/TimePeriod.md)

Lookback period: `24h`, `3d`, `1w`, `1m`, `3m`, `6m`, `1y`, `2y`, `3y`, `4y` or `all`.

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`PoolHashrateEntry`](../interfaces/PoolHashrateEntry.md)\>[]\>

***

### getPreciseFees()

> **getPreciseFees**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`PreciseRecommendedFees`](../interfaces/PreciseRecommendedFees.md)\>\>

Defined in: [modules/bitview-client/index.js:9856](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9856)

Recommended fee rates (precise)

Recommended fee rates by confirmation target, with up to three decimal places and support for sub-sat/vB rates.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-recommended-fees-precise)*

Endpoint: `GET /api/v1/fees/precise`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`PreciseRecommendedFees`](../interfaces/PreciseRecommendedFees.md)\>\>

***

### getPrices()

> **getPrices**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`PricePoint`](../interfaces/PricePoint.md)\>\>

Defined in: [modules/bitview-client/index.js:8688](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8688)

Current BTC price

Returns bitcoin latest price (on-chain derived, USD only).

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-price)*

Endpoint: `GET /api/v1/prices`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`PricePoint`](../interfaces/PricePoint.md)\>\>

***

### getRecentAuditScores()

> **getRecentAuditScores**(`options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`AuditScore`](../interfaces/AuditScore.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9352](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9352)

Audited scores in the latest sixteen height slots

Endpoint: `GET /api/v1/mining/blocks/audit/scores`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`AuditScore`](../interfaces/AuditScore.md)\>[]\>

***

### getRecommendedFees()

> **getRecommendedFees**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`RecommendedFees`](../interfaces/RecommendedFees.md)\>\>

Defined in: [modules/bitview-client/index.js:9836](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9836)

Recommended fees

Recommended fee rates by confirmation target, in whole sat/vB.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-recommended-fees)*

Endpoint: `GET /api/v1/fees/recommended`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`RecommendedFees`](../interfaces/RecommendedFees.md)\>\>

***

### getReplacements()

> **getReplacements**(`options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`ReplacementNode`](../interfaces/ReplacementNode.md)\>[]\>

Defined in: [modules/bitview-client/index.js:9936](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9936)

Recent RBF replacements

Returns up to 25 most-recent RBF replacement trees across the whole mempool. Each entry has the shape of `replacements` in `GET /api/v1/tx/{txid}/rbf`.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-replacements)*

Endpoint: `GET /api/v1/replacements`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`ReplacementNode`](../interfaces/ReplacementNode.md)\>[]\>

***

### getRewardStats()

> **getRewardStats**(`block_count`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`RewardStats`](../interfaces/RewardStats.md)\>\>

Defined in: [modules/bitview-client/index.js:9686](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9686)

Mining reward statistics

Get mining reward statistics for the last N blocks including total rewards, fees, and transaction count.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-reward-stats)*

Endpoint: `GET /api/v1/mining/reward-stats/{block_count}`

#### Parameters

##### block\_count

`number`

Number of recent blocks to include

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`RewardStats`](../interfaces/RewardStats.md)\>\>

***

### getSeries()

> **getSeries**(`series`, `index`, `options?`): `Promise`\<`string` \| [`AnySeriesData`](../type-aliases/AnySeriesData.md)\>

Defined in: [modules/bitview-client/index.js:8440](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8440)

Get series data

History of an on-chain metric, by the series id from `search_series`: rows selected by a range of positions, dates or timestamps, as JSON or CSV.

Endpoint: `GET /api/series/{series}/{index}`

#### Parameters

##### series

`string`

##### index

[`Index`](../type-aliases/Index.md)

##### options?

###### cache?

`boolean`

###### end?

[`RangeIndex`](../type-aliases/RangeIndex.md)

Exclusive end: integer index, date (YYYY-MM-DD), or UTC timestamp (YYYY-MM-DDTHH:MM:SSZ, optionally with a fraction of 1 to 9 digits before the Z). Negative integers count from end.

###### format?

[`Format`](../type-aliases/Format.md)

###### limit?

`number`

Maximum number of values to return; with `end` too, the tighter of the two applies. Omitted, the rest of the range.

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

###### start?

[`RangeIndex`](../type-aliases/RangeIndex.md)

Inclusive start: integer index, date (YYYY-MM-DD), or UTC timestamp (YYYY-MM-DDTHH:MM:SSZ, optionally with a fraction of 1 to 9 digits before the Z). Negative integers count from end.

#### Returns

`Promise`\<`string` \| [`AnySeriesData`](../type-aliases/AnySeriesData.md)\>

***

### getSeriesBulk()

> **getSeriesBulk**(`options?`): `Promise`\<`string` \| [`AnySeriesData`](../type-aliases/AnySeriesData.md)[]\>

Defined in: [modules/bitview-client/index.js:8566](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8566)

Bulk series data

Fetch multiple series in a single request. Supports filtering by index and date range. Returns an array of SeriesData objects. For a single series, use `get_series` instead.

Endpoint: `GET /api/series/bulk`

#### Parameters

##### options?

###### cache?

`boolean`

###### end?

[`RangeIndex`](../type-aliases/RangeIndex.md)

Exclusive end: integer index, date (YYYY-MM-DD), or UTC timestamp (YYYY-MM-DDTHH:MM:SSZ, optionally with a fraction of 1 to 9 digits before the Z). Negative integers count from end.

###### format?

[`Format`](../type-aliases/Format.md)

###### index

[`Index`](../type-aliases/Index.md)

###### limit?

`number`

Maximum number of values to return; with `end` too, the tighter of the two applies. Omitted, the rest of the range.

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### series

`string`

###### signal?

`AbortSignal`

###### start?

[`RangeIndex`](../type-aliases/RangeIndex.md)

Inclusive start: integer index, date (YYYY-MM-DD), or UTC timestamp (YYYY-MM-DDTHH:MM:SSZ, optionally with a fraction of 1 to 9 digits before the Z). Negative integers count from end.

#### Returns

`Promise`\<`string` \| [`AnySeriesData`](../type-aliases/AnySeriesData.md)[]\>

***

### getSeriesCount()

> **getSeriesCount**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`DetailedSeriesCount`](../interfaces/DetailedSeriesCount.md)\>\>

Defined in: [modules/bitview-client/index.js:8323](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8323)

Series count

Returns the number of series available per index type.

Endpoint: `GET /api/series/count`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`DetailedSeriesCount`](../interfaces/DetailedSeriesCount.md)\>\>

***

### getSeriesData()

> **getSeriesData**(`series`, `index`, `options?`): `Promise`\<`string` \| readonly `any`[]\>

Defined in: [modules/bitview-client/index.js:8472](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8472)

Get raw series data

The data array without the `SeriesData` wrapper. Supports the same range and format parameters as `GET /api/series/{series}/{index}`.

Endpoint: `GET /api/series/{series}/{index}/data`

#### Parameters

##### series

`string`

##### index

[`Index`](../type-aliases/Index.md)

##### options?

###### cache?

`boolean`

###### end?

[`RangeIndex`](../type-aliases/RangeIndex.md)

Exclusive end: integer index, date (YYYY-MM-DD), or UTC timestamp (YYYY-MM-DDTHH:MM:SSZ, optionally with a fraction of 1 to 9 digits before the Z). Negative integers count from end.

###### format?

[`Format`](../type-aliases/Format.md)

###### limit?

`number`

Maximum number of values to return; with `end` too, the tighter of the two applies. Omitted, the rest of the range.

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

###### start?

[`RangeIndex`](../type-aliases/RangeIndex.md)

Inclusive start: integer index, date (YYYY-MM-DD), or UTC timestamp (YYYY-MM-DDTHH:MM:SSZ, optionally with a fraction of 1 to 9 digits before the Z). Negative integers count from end.

#### Returns

`Promise`\<`string` \| readonly `any`[]\>

***

### getSeriesInfo()

> **getSeriesInfo**(`series`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`SeriesInfo`](../interfaces/SeriesInfo.md)\>\>

Defined in: [modules/bitview-client/index.js:8415](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8415)

Get series info

Returns the optional description, supported indexes, the indexes whose values can be null, the value type, the optional unit (what the values measure), and the accumulation (how its values combine over time) of the specified series. The decoded series name is limited to 1024 UTF-8 bytes.

Endpoint: `GET /api/series/{series}`

#### Parameters

##### series

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`SeriesInfo`](../interfaces/SeriesInfo.md)\>\>

***

### getSeriesLatest()

> **getSeriesLatest**(`series`, `index`, `options?`): `Promise`\<`any`\>

Defined in: [modules/bitview-client/index.js:8500](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8500)

Get latest series value

Current value of an on-chain metric, by the series id from `search_series`. Returns the value alone, not inside a SeriesData object.

Endpoint: `GET /api/series/{series}/{index}/latest`

#### Parameters

##### series

`string`

##### index

[`Index`](../type-aliases/Index.md)

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`any`\>

***

### getSeriesLen()

> **getSeriesLen**(`series`, `index`, `options?`): `Promise`\<`number`\>

Defined in: [modules/bitview-client/index.js:8519](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8519)

Get series data length

Endpoint: `GET /api/series/{series}/{index}/len`

#### Parameters

##### series

`string`

##### index

[`Index`](../type-aliases/Index.md)

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`number`\>

***

### getSeriesTree()

> **getSeriesTree**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`TreeNode`](../type-aliases/TreeNode.md)\>\>

Defined in: [modules/bitview-client/index.js:8305](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8305)

Series catalog

The available series as a tree of categories and subcategories.

Endpoint: `GET /api/series`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`TreeNode`](../type-aliases/TreeNode.md)\>\>

***

### getSeriesVersion()

> **getSeriesVersion**(`series`, `index`, `options?`): `Promise`\<`number`\>

Defined in: [modules/bitview-client/index.js:8540](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8540)

Get series version

Returns the vector's schema/computation version, not its length or latest update. Appends and reorgs do not by themselves change this version.

Endpoint: `GET /api/series/{series}/{index}/version`

#### Parameters

##### series

`string`

##### index

[`Index`](../type-aliases/Index.md)

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`number`\>

***

### getSyncStatus()

> **getSyncStatus**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`SyncStatus`](../interfaces/SyncStatus.md)\>\>

Defined in: [modules/bitview-client/index.js:8246](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8246)

Sync status

Returns a coherent local index snapshot and the Bitcoin Core tip height the server last saw: it looks for a new tip every second and no request asks the node. The two heights differ while a new block is being indexed.

Endpoint: `GET /api/server/sync`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`SyncStatus`](../interfaces/SyncStatus.md)\>\>

***

### getText()

> **getText**(`path`, `options?`): `Promise`\<`string`\>

Defined in: [modules/bitview-client/core.js:655](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L655)

Cached and supports `onValue`, same as `getJson`.

#### Parameters

##### path

`string`

##### options?

[`ClientFetchOptions`](../interfaces/ClientFetchOptions.md)\<`string`\>

#### Returns

`Promise`\<`string`\>

#### Inherited from

`BitviewClientBase.getText`

***

### getTransactionAudit()

> **getTransactionAudit**(`hash`, `txid`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`TxAudit`](../interfaces/TxAudit.md)\>\>

Defined in: [modules/bitview-client/index.js:9407](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L9407)

How this server's expectation classified a confirmed transaction

Endpoint: `GET /api/v1/block/{hash}/tx/{txid}/audit`

#### Parameters

##### hash

`string`

##### txid

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`TxAudit`](../interfaces/TxAudit.md)\>\>

***

### getTransactionTimes()

> **getTransactionTimes**(`options?`): `Promise`\<readonly `number`[]\>

Defined in: [modules/bitview-client/index.js:10281](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10281)

Transaction first-seen times

First-seen UNIX timestamps in seconds, in request order, of transactions in the mempool or that recently left it other than by replacement (mined ones included); 0 otherwise.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction-times)*

Endpoint: `GET /api/v1/transaction-times`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

###### txids

`string`[]

Transaction IDs to look up (max 100 per request).

#### Returns

`Promise`\<readonly `number`[]\>

***

### getTx()

> **getTx**(`txid`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Transaction`](../interfaces/Transaction.md)\>\>

Defined in: [modules/bitview-client/index.js:10103](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10103)

Transaction information

Full details of a transaction by txid: inputs, outputs, fee, size, and confirmation status.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction)*

Endpoint: `GET /api/tx/{txid}`

#### Parameters

##### txid

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Transaction`](../interfaces/Transaction.md)\>\>

***

### getTxHex()

> **getTxHex**(`txid`, `options?`): `Promise`\<`string`\>

Defined in: [modules/bitview-client/index.js:10125](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10125)

Transaction hex

Hex-encoded serialized transaction.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction-hex)*

Endpoint: `GET /api/tx/{txid}/hex`

#### Parameters

##### txid

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`string`\>

***

### getTxidByIndex()

> **getTxidByIndex**(`index`, `options?`): `Promise`\<`string`\>

Defined in: [modules/bitview-client/index.js:10037](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10037)

Txid by index

Retrieve the transaction ID (txid) at a given global transaction index. Returns the txid as plain text.

Endpoint: `GET /api/tx-index/{index}`

#### Parameters

##### index

`number`

Global transaction index across the chain

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`string`\>

***

### getTxMerkleblockProof()

> **getTxMerkleblockProof**(`txid`, `options?`): `Promise`\<`string`\>

Defined in: [modules/bitview-client/index.js:10147](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10147)

Transaction merkleblock proof

Get the merkleblock proof for a transaction (BIP37 format, hex encoded).

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction-merkleblock-proof)*

Endpoint: `GET /api/tx/{txid}/merkleblock-proof`

#### Parameters

##### txid

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`string`\>

***

### getTxMerkleProof()

> **getTxMerkleProof**(`txid`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`MerkleProof`](../interfaces/MerkleProof.md)\>\>

Defined in: [modules/bitview-client/index.js:10169](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10169)

Transaction merkle proof

Merkle inclusion proof of a confirmed transaction in its block.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction-merkle-proof)*

Endpoint: `GET /api/tx/{txid}/merkle-proof`

#### Parameters

##### txid

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`MerkleProof`](../interfaces/MerkleProof.md)\>\>

***

### getTxOutspend()

> **getTxOutspend**(`txid`, `vout`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`TxOutspend`](../interfaces/TxOutspend.md)\>\>

Defined in: [modules/bitview-client/index.js:10192](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10192)

Output spend status

Whether the output has been spent and, if so, the spending transaction details. An output no known transaction holds is unspent.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction-outspend)*

Endpoint: `GET /api/tx/{txid}/outspend/{vout}`

#### Parameters

##### txid

`string`

##### vout

`number`

Output index

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`TxOutspend`](../interfaces/TxOutspend.md)\>\>

***

### getTxOutspends()

> **getTxOutspends**(`txid`, `options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`TxOutspend`](../interfaces/TxOutspend.md)\>[]\>

Defined in: [modules/bitview-client/index.js:10214](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10214)

All output spend statuses

Spend statuses in output-index order.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction-outspends)*

Endpoint: `GET /api/tx/{txid}/outspends`

#### Parameters

##### txid

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`TxOutspend`](../interfaces/TxOutspend.md)\>[]\>

***

### getTxRaw()

> **getTxRaw**(`txid`, `options?`): `Promise`\<`Uint8Array`\<`ArrayBufferLike`\>\>

Defined in: [modules/bitview-client/index.js:10236](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10236)

Transaction raw

Returns a transaction as binary data.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction-raw)*

Endpoint: `GET /api/tx/{txid}/raw`

#### Parameters

##### txid

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`Uint8Array`\<`ArrayBufferLike`\>\>

***

### getTxRbf()

> **getTxRbf**(`txid`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`RbfResponse`](../interfaces/RbfResponse.md)\>\>

Defined in: [modules/bitview-client/index.js:10081](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10081)

RBF replacement history

Returns the RBF replacement tree for a transaction, if any. Both `replacements` and `replaces` are null when the tx has no known RBF history within the mempool monitor's retention window. A history past 63 versions or 4,096 transactions comes cut to its newest part, its root marked `"truncated": true`.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction-rbf-history)*

Endpoint: `GET /api/v1/tx/{txid}/rbf`

#### Parameters

##### txid

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`RbfResponse`](../interfaces/RbfResponse.md)\>\>

***

### getTxStatus()

> **getTxStatus**(`txid`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`TxStatus`](../interfaces/TxStatus.md)\>\>

Defined in: [modules/bitview-client/index.js:10258](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10258)

Transaction status

Retrieve the confirmation status of a transaction. Returns whether the transaction is confirmed and, if so, the block height, hash, and timestamp. A transaction not in the chain, pending or unknown, is `{"confirmed":false}`.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction-status)*

Endpoint: `GET /api/tx/{txid}/status`

#### Parameters

##### txid

`string`

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`TxStatus`](../interfaces/TxStatus.md)\>\>

***

### getUrpd()

> **getUrpd**(`cohort`, `point`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Urpd`](../interfaces/Urpd.md)\>\>

Defined in: [modules/bitview-client/index.js:8644](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8644)

URPD at block height or date

URPD (UTXO realized price distribution: how much supply last moved at each price) for a cohort at a block height or the last block of a UTC day. Returns `{ height, hash, date, cohort, weight, aggregation, close, supply, buckets }` where `buckets` is columns, `{ price, supply, realized_cap, unrealized_pnl }`, one entry per bucket in ascending price: the same block header and columnar layout as `GET /api/utxo-set/{point}`. `close`, `price`, `realized_cap`, and `unrealized_pnl` are USD; `supply` is BTC. `unrealized_pnl` can be negative. Bucket `realized_cap` and `unrealized_pnl` value each coin at its creation price on the price grid (four significant digits of the price in cents, within 0.05% of the exact price), rounded to the cent per bucket, so the buckets need not sum to the realized cap series. With a `wakefulness` or `mobility` `weight`, `supply` is the weighted supply (whole satoshis) and the bucket values follow it.

Endpoint: `GET /api/urpd/{cohort}/{point}`

#### Parameters

##### cohort

[`UrpdCohort`](../type-aliases/UrpdCohort.md)

##### point

[`HeightOrDate`](../type-aliases/HeightOrDate.md)

Confirmed block height (`840000`) or UTC calendar day (`YYYY-MM-DD`)

##### options?

###### agg?

[`UrpdAggregation`](../type-aliases/UrpdAggregation.md)

Aggregation strategy. Default: raw (no aggregation).

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

###### weight?

[`UrpdWeight`](../type-aliases/UrpdWeight.md)

Supply weighting. Default: none (unweighted).

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Urpd`](../interfaces/Urpd.md)\>\>

***

### getUrpdLatest()

> **getUrpdLatest**(`cohort`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Urpd`](../interfaces/Urpd.md)\>\>

Defined in: [modules/bitview-client/index.js:8617](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8617)

Latest URPD

URPD (UTXO realized price distribution: how much supply last moved at each price) for the latest published block; `date` echoes the date served. Fields, units, price-grid rounding and weighting as in `GET /api/urpd/{cohort}/{point}`.

Endpoint: `GET /api/urpd/{cohort}`

#### Parameters

##### cohort

[`UrpdCohort`](../type-aliases/UrpdCohort.md)

##### options?

###### agg?

[`UrpdAggregation`](../type-aliases/UrpdAggregation.md)

Aggregation strategy. Default: raw (no aggregation).

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

###### weight?

[`UrpdWeight`](../type-aliases/UrpdWeight.md)

Supply weighting. Default: none (unweighted).

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Urpd`](../interfaces/Urpd.md)\>\>

***

### getUtxoSet()

> **getUtxoSet**(`point`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`UtxoSet`](../interfaces/UtxoSet.md)\>\>

Defined in: [modules/bitview-client/index.js:10342](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10342)

UTXO set at block height or date

The UTXO set after a block (`840000`) or after the last published block of a UTC day (`YYYY-MM-DD`), by creation height. Returns `{ height, hash, date, count, supply, origins }`; entry `i` of `origins.count` and `origins.supply` (BTC) is what remains unspent of block `i`'s outputs.

Endpoint: `GET /api/utxo-set/{point}`

#### Parameters

##### point

[`HeightOrDate`](../type-aliases/HeightOrDate.md)

Confirmed block height (`840000`) or UTC calendar day (`YYYY-MM-DD`)

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`UtxoSet`](../interfaces/UtxoSet.md)\>\>

***

### getUtxoSetDiff()

> **getUtxoSetDiff**(`point`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`UtxoSetDiff`](../interfaces/UtxoSetDiff.md)\>\>

Defined in: [modules/bitview-client/index.js:10362](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10362)

UTXO set changes of a block or date

What a block (`840000`) or a UTC day's published blocks (`YYYY-MM-DD`) changed in the UTXO set. Returns `{ first, last, hash, date, created, spent }`: `created` has one row per block, `spent` one row per creation height, each as columnar `height`, `count` and `supply` (BTC). The set after block `first - 1` plus `created` minus `spent` is the set after block `last`.

Endpoint: `GET /api/utxo-set/{point}/diff`

#### Parameters

##### point

[`HeightOrDate`](../type-aliases/HeightOrDate.md)

Confirmed block height (`840000`) or UTC calendar day (`YYYY-MM-DD`)

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`UtxoSetDiff`](../interfaces/UtxoSetDiff.md)\>\>

***

### getUtxoSetLatest()

> **getUtxoSetLatest**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`UtxoSet`](../interfaces/UtxoSet.md)\>\>

Defined in: [modules/bitview-client/index.js:10322](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10322)

Latest UTXO set

The UTXO set after the latest published block, in the layout of `GET /api/utxo-set/{point}`.

Endpoint: `GET /api/utxo-set`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`UtxoSet`](../interfaces/UtxoSet.md)\>\>

***

### getVersion()

> **getVersion**(`options?`): `Promise`\<`string`\>

Defined in: [modules/bitview-client/index.js:8228](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8228)

API version

Endpoint: `GET /version`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`string`\>

***

### indexToDate()

> **indexToDate**(`index`, `i`): `Date`

Defined in: [modules/bitview-client/index.js:8144](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8144)

The UTC start of bucket `i`; throws for an index without a date calendar.

#### Parameters

##### index

[`Index`](../type-aliases/Index.md)

##### i

`number`

#### Returns

`Date`

***

### listIndexes()

> **listIndexes**(`options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Index`](../type-aliases/Index.md)\>[]\>

Defined in: [modules/bitview-client/index.js:8341](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8341)

List available indexes

Returns every index a series can be read at, by the name series routes take.

Endpoint: `GET /api/series/indexes`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`Index`](../type-aliases/Index.md)\>[]\>

***

### listSeries()

> **listSeries**(`options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`PaginatedSeries`](../interfaces/PaginatedSeries.md)\>\>

Defined in: [modules/bitview-client/index.js:8363](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8363)

Series list

Paginated flat list of the available series names: all of them, or with `q` only those that contain that text as written (a plain match, unlike `search_series`; at most 1024 UTF-8 bytes).

Endpoint: `GET /api/series/list`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### page?

`number`

Zero-based page number (default: 0)

###### per_page?

`number`

Results per page, 1 to 1,000 (default: 1000)

###### q?

`string`

Only the names that contain this text, as written: no words, case folding or wildcards (default: every name)

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`PaginatedSeries`](../interfaces/PaginatedSeries.md)\>\>

***

### listUrpdCohorts()

> **listUrpdCohorts**(`options?`): `Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`UrpdCohort`](../type-aliases/UrpdCohort.md)\>[]\>

Defined in: [modules/bitview-client/index.js:8595](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8595)

Available URPD cohorts

Every URPD cohort once a UTXO set is published (none before, and none on a chain without prices, as off mainnet, where every cohort answers no data): the age aggregates (`all`, `sth`, `lth`, `age_under_4m`, ...), then the age bands from the youngest (`age_under_1h`, `age_1h_to_1d`, ...).

Endpoint: `GET /api/urpd`

#### Parameters

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly [`FrozenObject`](../type-aliases/FrozenObject.md)\<[`UrpdCohort`](../type-aliases/UrpdCohort.md)\>[]\>

***

### post()

> **post**(`path`, `body`, `options?`): `Promise`\<`Response`\>

Defined in: [modules/bitview-client/core.js:678](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L678)

POST responses are uncached and never invoke `onValue` — every call hits
the network with the same body and returns the upstream response.

#### Parameters

##### path

`string`

##### body

`string`

##### options?

###### contentType?

`string`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`Response`\>

#### Inherited from

`BitviewClientBase.post`

***

### postBlindbitForwardTx()

> **postBlindbitForwardTx**(`body`, `options?`): `Promise`\<`string`\>

Defined in: [modules/bitview-client/index.js:10544](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10544)

Broadcast transaction

Submits a raw transaction, `{"data": "<hex>"}`, to the node, as `POST /api/tx` does. Returns its txid as a JSON string. No responses are cached.

Endpoint: `POST /blindbit/mainnet/forward-tx`

#### Parameters

##### body

[`ForwardTx`](../interfaces/ForwardTx.md)

##### options?

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`string`\>

***

### postBytes()

> **postBytes**(`path`, `body`, `options?`): `Promise`\<`Uint8Array`\<`ArrayBufferLike`\>\>

Defined in: [modules/bitview-client/core.js:715](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L715)

#### Parameters

##### path

`string`

##### body

`string`

##### options?

###### contentType?

`string`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`Uint8Array`\<`ArrayBufferLike`\>\>

#### Inherited from

`BitviewClientBase.postBytes`

***

### postJson()

> **postJson**\<`T`\>(`path`, `body`, `options?`, `keep?`): `Promise`\<`T`\>

Defined in: [modules/bitview-client/core.js:693](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L693)

#### Type Parameters

##### T

`T`

#### Parameters

##### path

`string`

##### body

`string`

##### options?

###### contentType?

`string`

###### signal?

`AbortSignal`

##### keep?

`any`

Where the response has maps, as `_camelKeys` takes it

#### Returns

`Promise`\<`T`\>

#### Inherited from

`BitviewClientBase.postJson`

***

### postText()

> **postText**(`path`, `body`, `options?`): `Promise`\<`string`\>

Defined in: [modules/bitview-client/core.js:704](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L704)

#### Parameters

##### path

`string`

##### body

`string`

##### options?

###### contentType?

`string`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`string`\>

#### Inherited from

`BitviewClientBase.postText`

***

### postTx()

> **postTx**(`body`, `options?`): `Promise`\<`string`\>

Defined in: [modules/bitview-client/index.js:10304](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L10304)

Broadcast transaction

Submit a raw transaction as hexadecimal text (at most 800,000 request bytes, including whitespace: a standard transaction's largest size). Returns its txid as plain text. No responses are cached. Cancellation or a transport error after dispatch may leave the submission outcome unknown; do not automatically retry.

*[Mempool.space docs](https://mempool.space/docs/api/rest#post-transaction)*

Endpoint: `POST /api/tx`

#### Parameters

##### body

`string`

##### options?

###### signal?

`AbortSignal`

#### Returns

`Promise`\<`string`\>

***

### searchSeries()

> **searchSeries**(`options?`): `Promise`\<readonly `string`[]\>

Defined in: [modules/bitview-client/index.js:8390](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8390)

Search series

Find on-chain metrics by plain words: MVRV, realized price, SOPR, NUPL, supply held by long-term or short-term holders, coin age, addresses by balance, hashrate, fees, volume, and thousands more. Start here for any metric question: it returns the series ids to pass to `get_series_latest` or `get_series`. Results prioritize whole query words in names, then names matching every word by its start, joined words or a plural, then descriptions holding every word whole, singular or plural (never a part of a word or a typo), then names with a typo. Word order does not matter. Descriptions provide cohort terminology and formulas. The decoded q parameter is limited to 1024 UTF-8 bytes.

Endpoint: `GET /api/series/search`

#### Parameters

##### options?

###### cache?

`boolean`

###### limit?

`number`

Maximum number of results, 1 to 1,000 (default: 100)

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### q

`string`

Words to find in series names and descriptions (`realized price`, `mvrv`), in any order

###### signal?

`AbortSignal`

#### Returns

`Promise`\<readonly `string`[]\>

***

### seriesEndpoint()

> **seriesEndpoint**\<`I`\>(`series`, `index`): `I` *extends* [`DateIndex`](../type-aliases/DateIndex.md) ? [`DateSeriesEndpoint`](../interfaces/DateSeriesEndpoint.md)\<`unknown`\> : [`SeriesEndpoint`](../interfaces/SeriesEndpoint.md)\<`unknown`\>

Defined in: [modules/bitview-client/index.js:8195](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8195)

A series by a name known only at runtime; `series` has the typed paths.

#### Type Parameters

##### I

`I` *extends* [`Index`](../type-aliases/Index.md)

#### Parameters

##### series

`string`

##### index

`I`

The index name; date indexes also slice by Date

#### Returns

`I` *extends* [`DateIndex`](../type-aliases/DateIndex.md) ? [`DateSeriesEndpoint`](../interfaces/DateSeriesEndpoint.md)\<`unknown`\> : [`SeriesEndpoint`](../interfaces/SeriesEndpoint.md)\<`unknown`\>

***

### validateAddress()

> **validateAddress**(`address`, `options?`): `Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`AddressValidation`](../interfaces/AddressValidation.md)\>\>

Defined in: [modules/bitview-client/index.js:8912](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8912)

Validate address

Validate a Bitcoin address and get information about its type and scriptPubKey. Returns `isvalid: false` with an error message for invalid addresses; a string that isn't 2 to 130 letters and digits answers 400.

*[Mempool.space docs](https://mempool.space/docs/api/rest#get-address-validate)*

Endpoint: `GET /api/v1/validate-address/{address}`

#### Parameters

##### address

`string`

Bitcoin address to validate: 2 to 130 letters and digits (a P2PK public key in hex is 130);
  anything else answers 400, as mempool.space does

##### options?

###### cache?

`boolean`

###### memCache?

`boolean`

###### onValue?

(`value`) => `void`

###### signal?

`AbortSignal`

#### Returns

`Promise`\<[`FrozenObject`](../type-aliases/FrozenObject.md)\<[`AddressValidation`](../interfaces/AddressValidation.md)\>\>

***

### addressPayloadHashPrefix()

> `static` **addressPayloadHashPrefix**(`payload`, `nibbles`): `string`

Defined in: [modules/bitview-client/index.js:8171](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L8171)

Compute the RapidHash v3 hash-prefix for raw address payload bytes.

#### Parameters

##### payload

`number`[] \| `ArrayBuffer` \| `Uint8Array`\<`ArrayBufferLike`\> \| `ArrayBufferView`\<`ArrayBufferLike`\>

##### nibbles

`number`

#### Returns

`string`
