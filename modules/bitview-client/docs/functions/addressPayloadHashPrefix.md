[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / addressPayloadHashPrefix

# Function: addressPayloadHashPrefix()

> **addressPayloadHashPrefix**(`payload`, `nibbles`): `string`

Defined in: [modules/bitview-client/core.js:882](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/core.js#L882)

Compute the RapidHash v3 hash-prefix used by `/api/address/hash-prefix/{address_type}/{prefix}`.

## Parameters

### payload

`number`[] \| `ArrayBuffer` \| `Uint8Array`\<`ArrayBufferLike`\> \| `ArrayBufferView`\<`ArrayBufferLike`\>

### nibbles

`number`

Prefix length from 1 to 16 hex nibbles

## Returns

`string`
