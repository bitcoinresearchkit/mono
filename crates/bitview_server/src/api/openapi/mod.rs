// https://docs.rs/schemars/latest/schemars/derive.JsonSchema.html

mod compact;

use aide::openapi::{Contact, Info, License, OpenApi, Tag};
use axum::body::Bytes;
use serde_json::{Map, Value, to_value, to_vec};

use crate::prepared_json::PreparedJson;

/// The full spec and its compact form for LLMs, pre-serialized at startup with their validators.
pub struct OpenApiBodies {
    pub full: PreparedJson,
    pub compact: PreparedJson,
}

impl OpenApiBodies {
    pub fn new(openapi: &OpenApi) -> Self {
        let json = |bytes: Vec<u8>| PreparedJson::from_bytes(Bytes::from(bytes));
        Self {
            full: json(to_vec(openapi).unwrap()),
            compact: json(compact::compact_json(to_value(openapi).unwrap())),
        }
    }
}

pub mod tags {
    pub const SERVER: &str = "Server";
    pub const SERIES: &str = "Series";
    pub const GENERAL: &str = "General";
    pub const ADDRESSES: &str = "Addresses";
    pub const BLOCKS: &str = "Blocks";
    pub const MINING: &str = "Mining";
    pub const FEES: &str = "Fees";
    pub const MEMPOOL: &str = "Mempool";
    pub const TRANSACTIONS: &str = "Transactions";
    pub const ORACLE: &str = "Oracle";
    pub const UTXO_SET: &str = "UTXO Set";
    pub const URPD: &str = "URPD";
    pub const SILENT_PAYMENTS: &str = "Silent Payments";
}

/// The tags in the spec's order, each with its description.
const TAGS: [(&str, &str); 13] = [
    (
        tags::SERVER,
        "API metadata, health monitoring, and OpenAPI specifications.",
    ),
    (
        tags::SERIES,
        "Thousands of historical Bitcoin series across calendar, block and entity indexes, as JSON \
        or CSV. An alias, a renamed series' earlier id, answers with the series' current values, \
        corrections included; the series' info lists its aliases. A request may read at most \
        `series_value_bytes` of values (`x-limits` in `info`), counted as rows times series times \
        each value's size in bytes, before any formatting: past it the request is refused with 400 \
        `weight_exceeded`.",
    ),
    (
        tags::GENERAL,
        "Difficulty adjustments and BTC/USD price data.\n\n\
        *[Mempool.space](https://mempool.space/docs/api/rest) compatible.*",
    ),
    (
        tags::ADDRESSES,
        "Address balances, transaction history and UTXOs. Supports P2PKH, P2SH, P2WPKH, P2WSH, \
        P2TR and P2A addresses, and P2PK public keys in hex (33 or 65 bytes).\n\n\
        *[Mempool.space](https://mempool.space/docs/api/rest) compatible.*",
    ),
    (
        tags::BLOCKS,
        "Blocks by hash or height: headers, transaction lists and raw block bytes.\n\n\
        *[Mempool.space](https://mempool.space/docs/api/rest) compatible.*",
    ),
    (
        tags::MINING,
        "Mining statistics including pool distribution, hashrate, difficulty adjustments, \
        block rewards, and fee rates across configurable time periods.\n\n\
        *[Mempool.space](https://mempool.space/docs/api/rest) compatible.*",
    ),
    (
        tags::FEES,
        "Fee estimation and projected mempool blocks.\n\n\
        *[Mempool.space](https://mempool.space/docs/api/rest) compatible.*",
    ),
    (
        tags::MEMPOOL,
        "Mempool statistics, transaction IDs, fee histogram and recent transactions.\n\n\
        *[Mempool.space](https://mempool.space/docs/api/rest) compatible.*",
    ),
    (
        tags::TRANSACTIONS,
        "Transactions by txid: details, confirmation status, raw hex, merkle proofs and output \
        spends.\n\n\
        *[Mempool.space](https://mempool.space/docs/api/rest) compatible.*",
    ),
    (
        tags::ORACLE,
        "On-chain BTC/USD price derived purely from round-dollar payment patterns in \
        transaction outputs, with no external price feed. Payment activity is binned on a \
        log scale, and a smoothed EMA over recent blocks locates the price.\n\n\
        The live price is at `/api/oracle/price`, confirmed per-height price history at \
        `/api/series/price/height`. How it read each block (what it counted, where it looked, what \
        it found) is at `/api/oracle/blocks/{height}`, and now at `/api/oracle/live`; the payments \
        behind its prices, 144 blocks at a time, at `/api/oracle/payments/{start}`.",
    ),
    (
        tags::UTXO_SET,
        "The UTXO set by creation height: what remains unspent of each block's outputs \
        after a block or a UTC day, and what a block or a day changed. Reconstructed from \
        the UTXO set's history on demand. Supplies are in BTC; a set plus the next diff \
        gives the next set, exact when each supply is rounded to 8 decimals. A date \
        covers the day's published blocks, by each block's monotonic timestamp (the \
        running maximum of block times), like URPD.\n\n\
        The set excludes `OP_RETURN` outputs and the genesis coinbase (unspendable), and \
        the coinbases of blocks 91812 and 91722 once duplicates at 91842 and 91880 \
        overwrite them; it includes zero-value outputs.",
    ),
    (
        tags::URPD,
        "UTXO Realized Price Distribution. For each (cohort, block) pair, supply is \
        grouped by the price at which each UTXO was last moved. Distributions are \
        reconstructed from the UTXO set's history on demand.\n\n\
        The buckets are columns, one entry per bucket in ascending `price`: `supply` (BTC), \
        `realized_cap` (USD, the sum of each coin's creation price times its supply, so not \
        `price * supply` once aggregated), and `unrealized_pnl` (USD, = `close * supply - \
        realized_cap`, can be negative).\n\n\
        Aggregate with the `agg` query parameter:\n\
        - `raw`: one bucket per rounded price (default).\n\
        - `lin200` / `lin500` / `lin1000`: linear buckets, $200 / $500 / $1000 wide.\n\
        - `log10` / `log50` / `log100` / `log200` / `log500` / `log1000` / `log2000`: logarithmic \
        buckets, N bins per price decade.\n\n\
        Weight supply with the `weight` query parameter:\n\
        - `none`: unweighted supply (default).\n\
        - `wakefulness`: each age band weighted by its wakefulness (Cointime), the distribution behind \
        the `*_awake_*` series.\n\
        - `mobility`: each age band weighted by its mobility (Coinflow), behind the `*_mobile_*` series.\n\n\
        Unweighted and weighted age-range, `all`, `sth`, and `lth` distributions share \
        the same block state. Weights are evaluated at the requested block.\n\n\
        Discovery flow: `GET /api/urpd` (cohorts), `GET /api/urpd/{cohort}` (latest), \
        `GET /api/urpd/{cohort}/{point}` (any block height or UTC day with a block).",
    ),
    (
        tags::SILENT_PAYMENTS,
        "BIP352 silent payments for light wallets: BlindBit oracle v1's HTTP API (what spdk \
        and Dana, Bull Bitcoin and blindbitd speak) under `/blindbit/mainnet/`, the public \
        oracle's paths, so a wallet switches by changing the host. Per block: the tweaks of its \
        eligible transactions, BIP158 filters of its new Taproot outputs and of its spends of \
        Taproot outputs, its eligible transactions' Taproot outputs and its spent index. \
        Precomputed: no tweak or filter math per request.\n\n\
        Transactions whose Taproot outputs all hold less than 600 sats are left out: such an \
        output costs more to spend than it holds, and wallets skip it already. `dustLimit` is \
        optional and defaults to 0. Cut-through checks each unspent Taproot output against it.\n\n\
        Out on purpose: mempool tweaks and a server-side scan. Both need a push subscription, \
        which Bitview's API doesn't offer, and a scan would hold a wallet's scan key and minutes \
        of CPU per request on a stateless public server.",
    ),
];

/// Every cap a request is refused over, as `info["x-limits"]`: each read from the setting or
/// constant its refusal reads, so a self-hosted node reports its own. The unit is in the name.
fn limits(max_weight: usize, max_utxos: usize) -> Map<String, Value> {
    #[allow(unused_mut)]
    let mut limits = Map::new();
    #[cfg(feature = "series")]
    for (key, cap) in [
        ("series_value_bytes", max_weight),
        ("bulk_series", bitview_types::MAX_BULK_SERIES),
        ("bulk_name_bytes", bitview_types::MAX_BULK_NAME_BYTES),
        ("series_name_bytes", super::series::MAX_INPUT_BYTES),
    ] {
        limits.insert(key.to_owned(), cap.into());
    }
    #[cfg(feature = "full-api")]
    for (key, cap) in [
        ("address_unspent_outputs", max_utxos),
        ("txids_per_request", crate::params::MAX_TXIDS),
        ("kind_txs_per_request", bitview_query::KIND_TXS_PER_REQUEST),
        ("broadcast_body_bytes", super::broadcast::MAX_BODY_BYTES),
    ] {
        limits.insert(key.to_owned(), cap.into());
    }
    limits
}

/// `max_weight` and `max_utxos`: the server's settings, whose caps the document serves in `x-limits`.
pub fn create_openapi(max_weight: usize, max_utxos: usize) -> OpenApi {
    let info = Info {
        title: "Bitview".to_string(),
        description: Some(
            r#"Bitview is a free, open-source Bitcoin data server: on-chain metrics, blocks, mempool and mining data, with charts and an API, at bitview.space or beside your own Bitcoin Core node.

API for querying Bitcoin blockchain data, mempool state, and on-chain series.

### Features

- **[Mempool.space](https://mempool.space/docs/api/rest) compatible**: Blocks, transactions, addresses, mining, fees, and mempool endpoints match the mempool.space REST API
- **Series**: Thousands of on-chain time-series across multiple indexes (date, block height, etc.)
- **Multiple formats**: JSON and CSV output
- **For LLMs**: [`/llms.txt`](/llms.txt) for discovery, [`/api.json`](/api.json) a compact custom summary of this spec for reading (not OpenAPI); build tools from [`/openapi.json`](/openapi.json)
- **MCP**: Stateless, read-only access to these operations at [bitview.space/mcp](https://bitview.space/mcp), with no authentication required

### Quick start

```bash
curl -s https://bitview.space/api/blocks/tip/height
curl -s https://bitview.space/api/v1/fees/recommended
curl -s https://bitview.space/api/mempool
curl -s https://bitview.space/api/series/search?q=price
```

### Errors

Errors use `application/problem+json`:

```json
{
  "error": {
    "type": "not_found",
    "code": "series_not_found",
    "message": "'foo' not found, did you mean 'bar'? What became of it: /changes/?id=foo",
    "doc_url": "/api"
  }
}
```

- **`type`**: Error category, following the status — `invalid_request` (4xx other than 404), `not_found` (404), `unavailable` (503), `timeout` (504), or `internal` (other 5xx); see the `ErrorType` schema
- **`code`**: Machine-readable error code (e.g. `invalid_address`, `series_not_found`, `weight_exceeded`); see the `ErrorCode` schema

### Citing

A series answer (values, bulk values or the latest value) carries a `Bitview-Height` header: the height of the last block its values hold data of. Cite a value by its series id and that block: "Bitview (bitview.space), series `mvrv`, block 980,000".

### Stability

From v0.15.0, a series renamed in a release keeps answering at its earlier id, with a `Link: <…>; rel="canonical"` header naming the same request by its current id; a series removed in a release is listed in [/changes/](/changes/) as no longer served.

### Limits

A request past one of these caps is refused with a 400, and `x-limits` (in this `info`) lists each cap's value on the server answering, its unit in the key. On your own server, `series_value_bytes` is the setting `maxweight` and `address_unspent_outputs` is `maxutxos`; the others are fixed.

### Client Libraries

- [JavaScript](https://www.npmjs.com/package/bitview-client)
- [Python](https://pypi.org/project/bitview-client/)
- [Rust](https://crates.io/crates/bitview_client)
- [MCP](https://bitview.space/mcp)

### Links

- [GitHub](https://github.com/bitcoinresearchkit/mono)
- [Bitview Studio](https://bitview.space/studio/) - Charts of any series, built on this API"#
                .to_string(),
        ),
        // (The API's release, not the build's commit (/version's): the docs made from it stay as they are.)
        version: format!("v{}", env!("CARGO_PKG_VERSION")),
        terms_of_service: Some("https://bitview.space/terms/".to_string()),
        // (OpenAPI has fields for terms and contact but none for a privacy policy.)
        extensions: [
            ("x-privacy-policy".to_string(), "https://bitview.space/privacy/".into()),
            ("x-limits".to_string(), limits(max_weight, max_utxos).into()),
        ]
        .into_iter()
        .collect(),
        contact: Some(Contact {
            name: Some("Bitview".to_string()),
            url: Some("https://bitview.space/support/".to_string()),
            email: Some("support@bitview.space".to_string()),
            ..Contact::default()
        }),
        license: Some(License {
            name: "MIT".to_string(),
            url: Some(
                "https://github.com/bitcoinresearchkit/mono/blob/main/LICENSE".to_string(),
            ),
            ..License::default()
        }),
        ..Info::default()
    };

    let tags = TAGS
        .iter()
        .map(|&(name, description)| Tag {
            name: name.to_owned(),
            description: Some(description.to_owned()),
            ..Default::default()
        })
        .collect();

    OpenApi {
        info,
        tags,
        ..OpenApi::default()
    }
}
