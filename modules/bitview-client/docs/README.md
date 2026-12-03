**bitview-client**

***

# bitview-client

Zero-dependency JavaScript/TypeScript client for the [Bitview](https://bitview.space) Bitcoin analytics API.

Bitview is a free, open-source Bitcoin data server: on-chain metrics, blocks, mempool and mining data, with charts and an API, at [bitview.space](https://bitview.space) or beside your own Bitcoin Core node.

[npm](https://www.npmjs.com/package/bitview-client) | [API Reference](https://github.com/bitcoinresearchkit/mono/blob/main/modules/bitview-client/docs/globals.md) | [Source](https://github.com/bitcoinresearchkit/mono/tree/main/modules/bitview-client)

AI clients can use the same API through the official stateless, read-only MCP
endpoint at [bitview.space/mcp](https://bitview.space/mcp). No authentication
is required.

## Installation

```bash
npm install bitview-client
```

You can also copy `index.js` and `core.js` (which it imports) into a project. The
published client has no runtime dependencies. A page that only makes requests
(`get`, `post`) can import `core.js` alone, for its `BitviewClientBase`.

## Quick start

```javascript
import { BitviewClient } from 'bitview-client';

// Use the public API or point the client at a self-hosted Bitview server.
const client = new BitviewClient('https://bitview.space');

// Mempool.space-compatible blockchain endpoints.
const blockHash = await client.getBlockHashByHeight(800000);
const tx = await client.getTx(
  'a1075db55d416d3ca199f55b6084e2115b9345e16c5cf302fc80e9d5fbf5d48d',
);

// Path parameters stay positional; query parameters share the request options object.
const distribution = await client.getUrpd('all', '2025-01-01', {
  agg: 'log100',
  weight: 'none',
  cache: false,
});
const matches = await client.searchSeries({ q: 'realized price', limit: 5 });

// Typed, chainable series access.
const prices = await client.series.price.close.by.day1
  .last(30)
  .fetch();

// Programmatic access when the series name is only known at runtime.
const samePrices = await client
  .seriesEndpoint('price_close', 'day1')
  .last(30)
  .fetch();
```

Series endpoints support `first(n)`, `last(n)`, `slice(start, end)`, `get(i)`,
`skip(n).take(m)`, `fetchCsv()`, `len()`, and `version()`. They are also
thenable, so `await endpoint.last(30)` is equivalent to calling `.fetch()`.

A value is `null` where it is missing (mostly a date period without blocks) or
undefined (a NaN, or a ratio over zero). The types say exactly where:
`T | null` at the indexes where a value can be missing, and everywhere for value
types that can be undefined (floats, `Cents`, ratios, parts per million).

Pass an options object to configure request behavior:

```javascript
const client = new BitviewClient({
  baseUrl: 'https://bitview.space',
  timeout: 10_000,
  browserCache: true,
  memCache: 100,
});
```

The memory cache retains parsed responses by URL and ETag. Node.js sends
`If-None-Match` when it retains a response. A `304` reuses the parsed value
without downloading or parsing another body.
Browsers handle HTTP revalidation themselves, preserving their HTTP cache and
avoiding extra CORS preflights. Changed responses are parsed and replace the cached value.

A GET the server fails (a 5xx from 502 up, or no answer: network error or the
client's `timeout`, which bounds each try) is asked again on its own: after a
second, then doubling, jittered and never sooner than the server's `Retry-After`
in seconds, or at once when the device comes back online, while the next try
would start within a minute of the call. Then the call throws the last failure.
Calls are independent: one failing route never holds up another. The call's
`signal` ends its wait at once. A POST is never sent twice.
