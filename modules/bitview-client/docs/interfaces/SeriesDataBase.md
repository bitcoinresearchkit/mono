[**bitview-client**](../README.md)

***

[bitview-client](../globals.md) / SeriesDataBase

# Interface: SeriesDataBase\<T\>

Defined in: [modules/bitview-client/index.js:1825](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1825)

## Type Parameters

### T

`T`

## Properties

### data

> **data**: readonly [`Frozen`](../type-aliases/Frozen.md)\<`T`\>[]

Defined in: [modules/bitview-client/index.js:1831](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1831)

The series data (`null` where a value is missing or undefined), frozen when the memory cache shares it

***

### end

> **end**: `number`

Defined in: [modules/bitview-client/index.js:1830](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1830)

End index (exclusive)

***

### entries

> **entries**: () => \[`number`, [`Frozen`](../type-aliases/Frozen.md)\<`T`\>\][]

Defined in: [modules/bitview-client/index.js:1835](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1835)

Get [index, value] pairs

#### Returns

\[`number`, [`Frozen`](../type-aliases/Frozen.md)\<`T`\>\][]

***

### index

> **index**: [`Index`](../type-aliases/Index.md)

Defined in: [modules/bitview-client/index.js:1827](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1827)

***

### indexes

> **indexes**: () => `number`[]

Defined in: [modules/bitview-client/index.js:1833](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1833)

#### Returns

`number`[]

***

### isDateBased

> **isDateBased**: `boolean`

Defined in: [modules/bitview-client/index.js:1832](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1832)

***

### keys

> **keys**: () => `number`[]

Defined in: [modules/bitview-client/index.js:1834](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1834)

Alias for indexes

#### Returns

`number`[]

***

### start

> **start**: `number`

Defined in: [modules/bitview-client/index.js:1829](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1829)

Start index (inclusive)

***

### toMap

> **toMap**: () => `Map`\<`number`, [`Frozen`](../type-aliases/Frozen.md)\<`T`\>\>

Defined in: [modules/bitview-client/index.js:1836](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1836)

Convert to Map<index, value>

#### Returns

`Map`\<`number`, [`Frozen`](../type-aliases/Frozen.md)\<`T`\>\>

***

### type

> **type**: `string`

Defined in: [modules/bitview-client/index.js:1828](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1828)

Value type (e.g. "Ratio", "Sats", "Cents")

***

### version

> **version**: `number`

Defined in: [modules/bitview-client/index.js:1826](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/index.js#L1826)
