use aide::axum::{ApiRouter, routing::get_with};
use axum::{
    extract::{Path, Query},
    http::HeaderMap,
    response::Response,
};
use bitview_primitives::BlockHashPrefix;
use bitview_types::{
    AddressBreakdown, AddressExposed, AddressHashPrefixMatches, AddressStats, AddressValidation, ErrorCode,
    ExposedBalances, Utxo,
};
use brk_types::{Address, AddressOutputType, Transaction, Txid, txs_json};
use schemars::JsonSchema;
use serde::Deserialize;

use crate::{
    AppState, Error,
    answer::{Answer, Content, JSON},
    api::tags,
    extended::TransformResponseExtended,
    params::Empty,
    request_state::RequestState,
};

/// Esplora's page sizes, defaults and maxima of `max_txs`, as mempool.space's: `/txs` and
/// `/txs/mempool` return up to `TXS_PAGE` (on `/txs` mempool entries first, the chain filling
/// the rest), `/txs/chain` up to `CHAIN_PAGE`.
const TXS_PAGE: usize = 50;
const CHAIN_PAGE: usize = 25;

#[derive(Deserialize, JsonSchema)]
struct AddressAfterTxidParam {
    #[serde(rename = "address")]
    addr: Address,

    /// Last txid from the previous page (return transactions strictly older than this)
    after_txid: Txid,
}

#[derive(Deserialize, JsonSchema)]
struct AddressHashPrefixParam {
    address_type: AddressOutputType,
    /// First 1–16 hexadecimal nibbles of the RapidHash v3 hash over the raw
    /// address payload bytes.
    #[schemars(extend("pattern" = "^[0-9a-f]{1,16}$"))]
    prefix: String,
}

#[derive(Deserialize, JsonSchema)]
struct AddressParam {
    #[serde(rename = "address")]
    addr: Address,
}

/// A page of an address's transactions, mempool ones first.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct AddressTxsQuery {
    /// Continue after this transaction, a mempool or a confirmed one: the older ones (a confirmed
    /// cursor skips the mempool). One that is neither answers 422.
    after_txid: Option<Txid>,
    /// Transactions to return, at most 50 (the default); larger values return 50.
    #[serde(default, deserialize_with = "bitview_types::de_plain")]
    max_txs: Option<usize>,
}

/// A page of an address's confirmed transactions.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct AddressChainTxsQuery {
    /// Transactions to return, at most 25 (the default); larger values return 25.
    #[serde(default, deserialize_with = "bitview_types::de_plain")]
    max_txs: Option<usize>,
}

/// A page of an address's mempool transactions.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct AddressMempoolTxsQuery {
    /// Transactions to return, at most 50 (the default); larger values return 50.
    #[serde(default, deserialize_with = "bitview_types::de_plain")]
    max_txs: Option<usize>,
}

/// `max_txs` within `page`, the route's default and maximum, as mempool.space's Esplora caps it.
fn page_size(max_txs: Option<usize>, page: usize) -> usize {
    max_txs.map_or(page, |max_txs| max_txs.min(page))
}

#[derive(Deserialize, JsonSchema)]
struct ValidateAddressParam {
    /// Bitcoin address to validate: 2 to 130 letters and digits (a P2PK public key in hex is 130);
    /// anything else answers 400, as mempool.space does
    #[schemars(
        example = &"04678afdb0fe5548271967f1a67130b7105cd6a828e03909a67962e0ea1f61deb649f6bc3f4cef38c4f35504e51ec112de5c384df7ba0b8d578a4c702b6bf11d5f",
        example = &"1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
        example = &"notavalidaddr",
        example = &"bc1qinvalid"
    )]
    #[serde(rename = "address")]
    addr: String,
}

impl ValidateAddressParam {
    /// The address when it could be one by its characters, as mempool.space checks before asking
    /// its node; 400 otherwise.
    fn checked(&self) -> Result<&str, Error> {
        let len = self.addr.len();
        if (2..=130).contains(&len) && self.addr.bytes().all(|byte| byte.is_ascii_alphanumeric()) {
            Ok(&self.addr)
        } else {
            Err(Error::new(
                axum::http::StatusCode::BAD_REQUEST,
                ErrorCode::InvalidAddress,
                "Invalid address",
            ))
        }
    }
}

impl AppState {
    /// A page of an address's confirmed transactions: named by the newest block holding one of
    /// them (`a-{block hash prefix:x}`; the tip's while it has none).
    async fn respond_addr_chain_txs(
        &self,
        headers: &HeaderMap,
        addr: Address,
        after_txid: Option<Txid>,
        max_txs: Option<usize>,
    ) -> Response {
        self.respond(headers, self.chain(), move |q| {
            let source =
                q.resolve_addr_chain_txs(&addr, after_txid, page_size(max_txs, CHAIN_PAGE))?;
            let anchor = BlockHashPrefix::from(&source.activity_anchor());
            let settled = source.is_settled();
            let tag = format!("a-{:x}", *anchor);
            Ok(Answer::new(tag, move |q| {
                Ok(Content::txs(&q.addr_txs_chain_resolved(source)?))
            })
            .settled(settled))
        })
        .await
    }
}

pub(super) fn add_routes(router: ApiRouter<AppState>) -> ApiRouter<AppState> {
    router.api_route("/api/address/breakdown", get_with(
        async |headers: HeaderMap, _: Empty, RequestState(state): RequestState| {
            state.respond_built(&headers, state.chain(), |q| q.address_breakdown()).await
        },
        |op| op.id("get_address_breakdown").tag(tags::ADDRESSES).summary("Funded addresses by type, exposure, last signed year and balance")
            .description("Every address holding unspent outputs after the latest published block, by address type, \
                exposure, the calendar year it last signed and balance: each cell's address count and the BTC \
                they hold. Summed, the cells give the funded address count and the bitcoin addresses hold, \
                overall or along any of these. Returns `{ height, hash, date, count, supply, edges, groups }`. \
                `edges` are the balance bins' edges: bin `i` holds balances from `edges[i]` up to, not \
                including, `edges[i + 1]`; bin 0 is a zero balance (only zero-value outputs held), the others \
                cover 1 satoshi to the 21M BTC cap, 16 a decade: edges at 10^(k/16) satoshis rounded, each \
                listed once, so every power of ten is one and the lowest bins are a satoshi or two wide. \
                `groups` has one \
                entry per type, exposure and year holding any address, `{ type, exposed, last_signed_year, \
                count, supply, bins }`, its `bins` columns `{ bin, count, supply }` from the lowest balances. \
                Types are p2pk (33- and 65-byte keys together), p2pkh, p2sh, p2wpkh, p2wsh and p2tr. An \
                address is exposed once the chain shows its public key: a pay-to-key or Taproot address from \
                its funding, any other once it spent. Counted per address: a key made public by another \
                address of the same key isn't counted; that was 2,832 BTC (0.04% more exposed) at block \
                979,786. The last-signed year is the UTC calendar year of the address's last spend, or of \
                its first funding if it never spent: funding it more keeps the year, and an address emptied \
                and funded again counts from that funding. Amounts are BTC.")
            .json_response::<AddressBreakdown>().not_modified(),
    )).api_route("/api/address/exposed-balances", get_with(
        async |headers: HeaderMap, _: Empty, RequestState(state): RequestState| {
            state.respond_built(&headers, state.chain(), |q| q.exposed_balances()).await
        },
        |op| op.id("get_exposed_balances").tag(tags::ADDRESSES).summary("Exposed addresses by balance")
            .description("The addresses whose public key the chain shows (pay-to-key and Taproot addresses, and any \
                address once it spent) holding more than zero after the latest published block, by balance. \
                Returns `{ height, hash, date, count, supply, bins }` where `bins` is columns, \
                `{ min, max, count, supply }`, one entry per balance bin holding any, from the lowest \
                balances: each bin holds balances from `min` up to, not including, `max`, 1/64 of a \
                decade (3.7%) wide, its edges 10^(i/64) satoshis rounded, from 1 satoshi to the 21M BTC \
                cap. Amounts are BTC. Counted per \
                address: a key made public by another address of the same key isn't counted; that was \
                2,832 BTC (0.04% more exposed) at block 979,786.")
            .json_response::<ExposedBalances>().not_modified(),
    )).api_route("/api/address/hash-prefix/{address_type}/{prefix}", get_with(
        async |headers: HeaderMap, Path(path): Path<AddressHashPrefixParam>, _: Empty, RequestState(state): RequestState| {
            state.respond(&headers, state.chain(), move |q| {
                let matches = q.addr_hash_prefix_matches(path.address_type, &path.prefix)?;
                Ok(Answer::built(Content::json(&matches)?))
            }).await
        },
        |op| op.id("get_address_hash_prefix_matches").tag(tags::ADDRESSES).summary("Address hash-prefix matches")
            .description("Find addresses by address type and by the first 1-16 hex nibbles of RapidHash v3 over the raw address payload bytes. Intended for privacy-preserving client-side wallet discovery without sending raw addresses or xpubs. Fetch metadata with `GET /api/address/{address}`.")
            .json_response::<AddressHashPrefixMatches>().not_modified(),
    )).api_route("/api/address/{address}", get_with(
        async |headers: HeaderMap, Path(path): Path<AddressParam>, _: Empty, RequestState(state): RequestState| {
            state.respond(&headers, state.chain(), move |q| {
                Ok(Answer::built(Content::json(&q.addr(path.addr)?)?))
            }).await
        },
        |op| op.id("get_address").tag(tags::ADDRESSES).summary("Address information")
            .description("Balance and transaction counts. Supports P2PKH, P2SH, P2WPKH, P2WSH, P2TR and P2A addresses, and P2PK public keys in hex (33 or 65 bytes). Whether the address's public key is on show: `GET /api/address/{address}/exposed`.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-address)*")
            .json_response::<AddressStats>().not_modified(),
    )).api_route("/api/address/{address}/exposed", get_with(
        async |headers: HeaderMap, Path(path): Path<AddressParam>, _: Empty, RequestState(state): RequestState| {
            state.respond(&headers, state.chain(), move |q| {
                Ok(Answer::built(Content::json(&q.addr_exposed(path.addr)?)?))
            }).await
        },
        |op| op.id("get_address_exposed").tag(tags::ADDRESSES).summary("Address exposure")
            .description("Whether the address's public key is on the chain or in the mempool: `{\"exposed\": true, \"by\": \"type\"}`, or `{\"exposed\": false, \"by\": null}`. `by` is the first reason that applies, in this order: `type`, the address holds the key (`p2pk33`, `p2pk65` and `p2tr`); `spent`, a confirmed transaction spent from it (`p2pkh`, `p2sh`, `p2wpkh` and `p2wsh` show their key, or script, when they spend); `pending`, a transaction in the mempool spends from it; `sibling`, another address of the same key shows it. A `p2pkh` and a `p2wpkh` address of one compressed key share their 20 bytes, so a spend from either, confirmed or pending, shows both; and either is shown by a confirmed `p2pk33` or `p2pk65` output of that key (in its compressed or its uncompressed form). A `p2a` address has no key. `exposed: false` says only that the chain and the mempool don't show the key, never that it is safe. An address that isn't valid answers as it does for `GET /api/address/{address}`.")
            .json_response::<AddressExposed>().not_modified(),
    )).api_route("/api/address/{address}/txs", get_with(
        async |headers: HeaderMap, Path(path): Path<AddressParam>, Query(query): Query<AddressTxsQuery>,
               RequestState(state): RequestState| {
            serve_txs(state, &headers, path.addr, query).await
        },
        |op| op.id("get_address_txs").tag(tags::ADDRESSES).summary("Address transactions")
            .description("Get transaction history for an address, newest first: up to `max_txs` (50 by default and at most), mempool transactions first and confirmed ones filling the rest. To continue, pass the last returned txid as `after_txid`, or request `GET /api/address/{address}/txs/chain/{after_txid}` for confirmed history.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-address-transactions)*")
            .json_response::<Vec<Transaction>>().not_modified().unknown_cursor(),
    )).api_route("/api/address/{address}/txs/chain", get_with(
        async |headers: HeaderMap, Path(path): Path<AddressParam>, Query(query): Query<AddressChainTxsQuery>,
               RequestState(state): RequestState| {
            state.respond_addr_chain_txs(&headers, path.addr, None, query.max_txs).await
        },
        |op| op.id("get_address_confirmed_txs").tag(tags::ADDRESSES).summary("Address confirmed transactions")
            .description("Get the newest confirmed transactions for an address, up to `max_txs` (25 by default and at most). For pagination, request `GET /api/address/{address}/txs/chain/{after_txid}` with the last returned txid.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-address-transactions-chain)*")
            .json_response::<Vec<Transaction>>().not_modified(),
    )).api_route("/api/address/{address}/txs/chain/{after_txid}", get_with(
        async |headers: HeaderMap, Path(path): Path<AddressAfterTxidParam>, Query(query): Query<AddressChainTxsQuery>,
               RequestState(state): RequestState| {
            state.respond_addr_chain_txs(&headers, path.addr, Some(path.after_txid), query.max_txs).await
        },
        |op| op.id("get_address_confirmed_txs_after").tag(tags::ADDRESSES).summary("Address confirmed transactions (paginated)")
            .description("Get the next confirmed transactions strictly older than `after_txid`, up to `max_txs` (25 by default and at most); a txid outside the address's history answers `[]` (Esplora-canonical pagination form, matches mempool.space).\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-address-transactions-chain)*")
            .json_response::<Vec<Transaction>>().not_modified(),
    )).api_route("/api/address/{address}/txs/mempool", get_with(
        async |headers: HeaderMap, Path(path): Path<AddressParam>, Query(query): Query<AddressMempoolTxsQuery>,
               RequestState(state): RequestState| {
            state.respond_resolved(
                &headers,
                JSON,
                Answer::settled,
                move |q| {
                    let resolved = q.resolve_addr_mempool_txs(
                        &path.addr,
                        page_size(query.max_txs, TXS_PAGE),
                    )?;
                    let identity = resolved.identity();
                    Ok((resolved, identity, false))
                },
                |_, resolved| Ok(resolved.json()),
            ).await
        },
        |op| op.id("get_address_mempool_txs").tag(tags::ADDRESSES).summary("Address mempool transactions")
            .description("Get unconfirmed transactions for an address from the mempool, newest first, up to `max_txs` (50 by default and at most).\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-address-transactions-mempool)*")
            .json_response::<Vec<Transaction>>().not_modified(),
    )).api_route("/api/address/{address}/utxo", get_with(
        async |headers: HeaderMap, Path(path): Path<AddressParam>, _: Empty, RequestState(state): RequestState| {
            serve_utxos(state, &headers, path.addr).await
        },
        |op| op.id("get_address_utxos").tag(tags::ADDRESSES).summary("Address UTXOs")
            .description("Get unspent transaction outputs (UTXOs) for an address, including unconfirmed ones; outputs that mempool transactions spend are left out.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-address-utxo)*")
            .json_response::<Vec<Utxo>>().not_modified(),
    )).api_route("/api/v1/validate-address/{address}", get_with(
        async |headers: HeaderMap, Path(path): Path<ValidateAddressParam>, _: Empty,
               RequestState(state): RequestState| -> crate::error::Result<Response> {
            let validation = AddressValidation::from_addr(path.checked()?);
            // The URL fixes the address and the build prefix covers changes to validation.
            let answer = Answer::ready("d".to_owned(), Content::json(&validation)?).settled(true);
            Ok(state.respond_now(&headers, answer))
        },
        |op| op.id("validate_address").tag(tags::ADDRESSES).summary("Validate address")
            .description("Validate a Bitcoin address and get information about its type and scriptPubKey. Returns `isvalid: false` with an error message for invalid addresses; a string that isn't 2 to 130 letters and digits answers 400.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-address-validate)*")
            .json_response::<AddressValidation>().not_modified(),
    ))
}

async fn serve_txs(
    state: AppState,
    headers: &HeaderMap,
    addr: Address,
    query: AddressTxsQuery,
) -> Response {
    state
        .respond_resolved(
            headers,
            JSON,
            Answer::settled,
            move |q| {
                let resolved = q.resolve_addr_txs(
                    &addr,
                    query.after_txid,
                    page_size(query.max_txs, TXS_PAGE),
                )?;
                let (identity, settled) = (resolved.identity(), resolved.is_settled());
                Ok((resolved, identity, settled))
            },
            |q, resolved| {
                Ok(txs_json(
                    q.addr_txs_resolved(resolved)?.iter().map(|tx| &**tx),
                ))
            },
        )
        .await
}

/// Validate policy and select the representation in one admitted worker.
async fn serve_utxos(state: AppState, headers: &HeaderMap, addr: Address) -> Response {
    let max_utxos = state.max_utxos;
    state
        .respond(headers, state.chain(), move |q| {
            let resolved = q.resolve_addr_utxos(&addr, max_utxos)?;
            let tag = format!("addr-utxos-{}", resolved.representation());
            Ok(Answer::json(tag, move |q| q.addr_utxos_resolved(resolved)))
        })
        .await
}
