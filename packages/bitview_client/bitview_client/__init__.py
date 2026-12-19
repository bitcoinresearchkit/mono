# Auto-generated Bitview Python client
# Do not edit manually

from __future__ import annotations
from dataclasses import dataclass, fields
from functools import cached_property
from typing import TypeVar, Generic, Any, Callable, Dict, Optional, List, Iterator, Literal, TypedDict, Union, Protocol, Tuple, TYPE_CHECKING
from http.client import HTTPException, HTTPSConnection, HTTPConnection
from urllib.parse import quote, urlencode, urlparse
from time import monotonic
from datetime import date, datetime, timedelta, timezone
import gzip
import json
import re
import warnings

if TYPE_CHECKING:
    import pandas as pd  # type: ignore[import-not-found]
    import polars as pl  # type: ignore[import-not-found]

T = TypeVar('T')

# Index of a decade.
Year10 = int
# Index of a year.
Year1 = int
# Proof of work, in the hashes expected to find it.
Work = float
# A mean weight in weight units.
WeightFract = float
# Weight in weight units (WU): non-witness bytes count four and witness bytes one. A block holds
# at most 4,000,000 WU; sums over many blocks use the full 64 bits.
Weight = int
# Index of a week.
Week1 = int
# Index of the output being spent in the previous transaction (coinbase inputs: 4294967295)
Vout = int
# Input index in the spending transaction
Vin = int
# What a block sets in its version to signal for a deployment.
VersionSignal = Union[dict, dict]
# Schema or computation version of a stored vector: when it changes, the data is reset and
# recomputed.
Version = int
# Virtual size in vbytes (weight / 4, rounded up). Max block vsize is ~1,000,000 vB.
VSize = int
# The weight applied to a URPD's age bands: `none` (every satoshi counts once), `wakefulness` (each band
# weighted by the share of its coin days already consumed, Cointime's; the distribution behind the
# `*_awake_*` series) or `mobility` (each band weighted by the estimated probability its coins are ever
# spent, Coinflow's; behind `*_mobile_*`).
UrpdWeight = Literal["none", "wakefulness", "mobility"]
# A URPD cohort, by its series' prefix: an age aggregate (`all`, `sth`, `lth`, `age_under_4m`, ...) or an age band (`age_under_1h`, `age_1h_to_1d`, ...).
UrpdCohort = Literal["all", "sth", "lth", "age_under_4m", "age_under_6m", "age_over_4m", "age_over_6m", "age_under_1h", "age_1h_to_1d", "age_1d_to_1w", "age_1w_to_1m", "age_1m_to_2m", "age_2m_to_3m", "age_3m_to_4m", "age_4m_to_5m", "age_5m_to_6m", "age_6m_to_9m", "age_9m_to_1y", "age_1y_to_18m", "age_18m_to_2y", "age_2y_to_3y", "age_3y_to_4y", "age_4y_to_5y", "age_5y_to_6y", "age_6y_to_7y", "age_7y_to_8y", "age_8y_to_10y", "age_10y_to_12y", "age_12y_to_15y", "age_over_15y"]
# Aggregation strategy for URPD buckets.
# Options: raw (no aggregation), lin200/lin500/lin1000 (linear $200/$500/$1000),
# log10/log50/log100/log200/log500/log1000/log2000 (logarithmic, that many buckets per decade).
UrpdAggregation = Literal["raw", "lin200", "lin500", "lin1000", "log10", "log50", "log100", "log200", "log500", "log1000", "log2000"]
# An index within its type (0 for the first P2WPKH address).
TypeIndex = int
# Index of an output with an unrecognized script.
UnknownScriptOutputIndex = TypeIndex
# Index of a P2WSH address.
P2WSHAddressIndex = TypeIndex
# Index of a P2WPKH address.
P2WPKHAddressIndex = TypeIndex
# Index of a P2TR (taproot) address.
P2TRAddressIndex = TypeIndex
# Index of a P2SH address.
P2SHAddressIndex = TypeIndex
# Index of a P2PKH address.
P2PKHAddressIndex = TypeIndex
# Index of a P2PK address with an uncompressed (65-byte) public key.
P2PK65AddressIndex = TypeIndex
# Index of a P2PK address with a compressed (33-byte) public key.
P2PK33AddressIndex = TypeIndex
# Index of a P2MS (bare multisig) output.
P2MSOutputIndex = TypeIndex
# Index of a P2A (pay-to-anchor) address.
P2AAddressIndex = TypeIndex
# Index of an OP_RETURN output.
OpReturnOutputIndex = TypeIndex
# Index of an output with an empty script.
EmptyScriptOutputIndex = TypeIndex
# A transaction ID: its hash.
Txid = str
# Raw transaction version: the protocol's 32 bits read unsigned, as Esplora reports them.
# Unlike TxVersion (u8, indexed), this preserves non-standard values
# used in coinbase txs for miner signaling/branding.
TxVersionRaw = int
# Compact indexed transaction-version category. Values 1, 2, and 3 preserve
# those exact signed 32-bit Bitcoin transaction versions; 255 represents every
# other version.
TxVersion = int
# Index of a transaction output.
TxOutIndex = int
# Chain-wide transaction index (0 = the genesis coinbase). For an
# in-block position, use `BlockTxIndex` instead.
TxIndex = int
# Index of a transaction input.
TxInIndex = int
# A BIP352 silent payments tweak, `input_hash·A`: the compressed point a wallet multiplies by
# its scan key for the secret it shares with the transaction.
Tweak = str
# A Unix timestamp, in seconds.
Timestamp = int
# Lookback window for mining statistics.
TimePeriod = Literal["24h", "3d", "1w", "1m", "3m", "6m", "1y", "2y", "3y", "4y", "all"]
# A spend of a Taproot output as BlindBit's light clients test for it: the first 8 bytes of
# `sha256(txid ‖ vout ‖ block hash)`, the txid and the spending block's hash in internal
# byte order, the vout little-endian.
SpentOutputHash = str
# BIP-141 signature-operation cost: legacy and P2SH-redeem sigops count four and witness sigops
# one. Sums over many transactions or blocks use the full 64 bits.
SigOps = int
# The server's version: a release's, `v` and its SemVer (`v0.12.2`; a pre-release,
# `v0.13.0-beta.1`); built from a commit of the repository (`cargo install --git`, next's), that
# commit, short (`a1b2c3d`).
ServerVersion = str
SeriesName = str
# Comma-separated list of series names
#
# Deserialization permits at most `bulk_series` names, each exact, and `bulk_name_bytes`
# decoded input string bytes (both in `x-limits` of `/openapi.json`). Array members must all
# be strings and share the byte budget.
SeriesList = str
# A mean duration in seconds.
SecondsFract = float
# A duration in seconds (at most about 136 years).
Seconds = int
# A signed model score; undefined (null) where the model has no calibration yet.
Score = int
# A signed amount in satoshis.
SatsSigned = int
# An amount in satoshis (100,000,000 to a bitcoin).
Sats = int
# Consecutive transactions kept from the prior block, `[start, count]`: its positions
# `start..start + count`, in order.
RetainedRun = List[int]
# One stretch of the new block in a `MempoolBlockDiff`.
#
# Untagged on the wire so JSON type disambiguates the variants:
# - `Retained(run)` serializes as `[start, count]`: the prior block's transactions
#   `start..start + count` (which the client cached at `since`), kept in order.
# - `New(tx)` serializes as a transaction in its light shape: one that was new or changed since
#   the prior block and takes this position.
MempoolBlockDiffEntry = Union[RetainedRun, "MempoolTxSummary"]
# Transaction locktime. Values below 500,000,000 are interpreted as block heights; values at or above are Unix timestamps.
RawLockTime = int
# A dimensionless ratio: a quotient or share, read as a plain number.
Ratio = float
# A positional index, a YYYY-MM-DD date, or a UTC timestamp with uppercase T and Z and an optional fraction of 1 to 9 digits. Offsets are refused.
RangeIndex = Union[int, str, str]
# A mining pool's slug, as written in URLs: `GET /api/v1/mining/pools` lists them.
PoolSlug = Literal["unknown", "blockfills", "ultimuspool", "terrapool", "luxor", "1thash", "cloverpool", "bitfarms", "huobipool", "wayicn", "canoepool", "btctop", "bitcoincom", "175btc", "gbminers", "axbt", "asicminer", "bitminter", "bitcoinrussia", "btcserv", "simplecoinus", "btcguild", "eligius", "ozcoin", "eclipsemc", "maxbtc", "triplemining", "coinlab", "50btc", "ghashio", "stminingcorp", "bitparking", "mmpool", "polmine", "kncminer", "bitalo", "f2pool", "hhtt", "megabigpower", "mtred", "nmcbit", "yourbtcnet", "givemecoins", "braiinspool", "antpool", "multicoinco", "bcpoolio", "cointerra", "kanopool", "solock", "ckpool", "nicehash", "bitclub", "bitcoinaffiliatenetwork", "btcc", "bwpool", "exxbw", "bitsolo", "bitfury", "21inc", "digitalbtc", "8baochi", "mybtccoinpool", "tbdice", "hashpool", "nexious", "bravomining", "hotpool", "okexpool", "bcmonster", "1hash", "bixin", "tatmaspool", "viabtc", "connectbtc", "batpool", "waterhole", "dcexploration", "dcex", "btpool", "58coin", "bitcoinindia", "shawnp0wers", "phashio", "rigpool", "haozhuzhu", "7pool", "miningkings", "hashbx", "dpool", "rawpool", "haominer", "helix", "bitcoinukraine", "poolin", "secretsuperstar", "tigerpoolnet", "sigmapoolcom", "okpooltop", "hummerpool", "tangpool", "bytepool", "spiderpool", "novablock", "miningcity", "binancepool", "minerium", "lubiancom", "okkong", "aaopool", "emcdpool", "foundryusa", "sbicrypto", "arkpool", "purebtccom", "marapool", "kucoinpool", "entrustcharitypool", "okminer", "titan", "pegapool", "btcnuggets", "cloudhashing", "digitalxmintsy", "telco214", "btcpoolparty", "multipool", "transactioncoinmining", "btcdig", "trickysbtcpool", "btcmp", "eobot", "unomp", "patels", "gogreenlight", "bitcoinindiapool", "ekanembtc", "canoe", "tiger", "1m1x", "zulupool", "secpool", "ocean", "whitepool", "wiz", "wk057", "futurebitapollosolo", "carbonnegative", "portlandhodl", "phoenix", "neopool", "maxipool", "bitfufupool", "gdpool", "miningdutch", "publicpool", "miningsquared", "innopolistech", "btclab", "parasite", "redrockpool", "est3lar", "braiinssolo", "solopoolcom", "noderunners", "dmnd", "trustpool", "2miners"]
# A percentage: a ratio times 100.
Percent = float
# Events per second.
PerSecond = float
# A fraction per day.
PerDay = float
# The 32-byte script hash of a P2WSH output.
P2WSHBytes = str
# The 20-byte public key hash of a P2WPKH output.
P2WPKHBytes = str
# The 32-byte output key of a P2TR output.
P2TRBytes = str
# The 20-byte script hash of a P2SH output.
P2SHBytes = str
# The 20-byte public key hash of a P2PKH output.
P2PKHBytes = str
# An uncompressed (65-byte) public key.
P2PK65Bytes = str
# A compressed (33-byte) public key.
P2PK33Bytes = str
# The 2-byte witness program of a P2A (pay-to-anchor) output.
P2ABytes = str
# Output type names used by Esplora and mempool.space.
OutputTypeNormalized = Literal["p2pk", "p2pkh", "multisig", "p2sh", "op_return", "v0_p2wpkh", "v0_p2wsh", "v1_p2tr", "anchor", "empty", "unknown"]
# An output's script type (P2PKH, P2WPKH, P2SH, P2TR…).
OutputType = Literal["p2pk65", "p2pk33", "p2pkh", "p2ms", "p2sh", "op_return", "p2wpkh", "p2wsh", "p2tr", "p2a", "empty_script", "unknown_script"]
# Protocol or format detected in an OP_RETURN output.
OpReturnKind = Literal["runes", "witness_commitment", "veriblock", "omni", "stacks", "blockstack", "colu", "open_assets", "komodo", "coinspark", "poet", "docproof", "factom", "eternity_wall", "memo", "bitproof", "ascribe", "stampery", "bip47", "bare_hash", "text", "empty", "unknown"]
# A number of things that fits 31 bits; undefined (null) where it doesn't apply yet, such as
# a count over a history that hasn't started.
NullableCount = int
# A multiple: one value over another of its kind, 1 at parity (MVRV, SOPR, a price over its
# average).
Multiple = float
# A Pendulum mood: 0 Optimism, 1 Calm, 2 Anxiety, 3 Hope, 4 Doubt, 5 Worry, 6 Relief, 7 Apathy,
# 8 Fear; undefined (null) before the Pendulum has its inputs.
Mood = int
# Index of a half-year (6 months).
Month6 = int
# Index of a quarter (3 months).
Month3 = int
# Index of a month.
Month1 = int
# Index of a 30-minute period.
Minute30 = int
# Index of a 10-minute period.
Minute10 = int
# A merkle tree node: a double-SHA256 hash, hex-encoded in Bitcoin's display byte order.
MerkleNode = str
# A projected mempool block's position, as `/api/v1/fees/mempool-blocks` lists them: 0 is the
# next block.
MempoolBlockIndex = int
# Content hash of a projected mempool block, including its statistics and complete
# transaction bodies. Opaque token, distinct from HTTP ETag formatting: pass back to
# `GET /api/mempool-blocks/{index}/diff/{since}` to follow changes.
# A decimal string, since JavaScript numbers can't hold every 64-bit value.
MempoolBlockHash = str
LogLevel = Literal["error", "warn", "info", "debug", "trace"]
# Maximum number of results to return; each parameter states what omitting it means.
Limit = int
# A JSON Schema type: what a series' values are on the wire.
JsonType = Literal["null", "boolean", "integer", "number", "string", "array", "object"]
# Aggregation dimension for querying series. Includes time-based (date, week, month, year), block-based (height, tx_index), and address/output type indexes.
Index = Literal["minute10", "minute30", "hour1", "hour4", "hour12", "day1", "day3", "week1", "month1", "month3", "month6", "year1", "year10", "halving_epoch", "difficulty_epoch", "height", "tx_index", "txin_index", "txout_index", "empty_script_output_index", "op_return_output_index", "p2a_address_index", "p2ms_output_index", "p2pk33_address_index", "p2pk65_address_index", "p2pkh_address_index", "p2sh_address_index", "p2tr_address_index", "p2wpkh_address_index", "p2wsh_address_index", "unknown_script_output_index"]
# Index of a 4-hour period.
Hour4 = int
# Index of a 12-hour period.
Hour12 = int
# Index of an hour.
Hour1 = int
# Hex-encoded data as a JSON string.
Hex = str
# A block height: how many blocks came before it.
Height = int
# A difficulty adjustment, written as an array (as mempool.space does): `[timestamp, height, difficulty, adjustment]`.
DifficultyAdjustmentEntry = List[Union[Timestamp, Height, float]]
# The server's health: `healthy` whenever it answers.
HealthStatus = Literal["healthy"]
# Hashes per second.
Hashrate = float
# Satoshis per PH/s of hash rate per day.
HashValue = float
# US dollars per PH/s of hash rate per day.
HashPrice = float
# Index of a subsidy halving epoch on the active chain.
HalvingEpoch = int
Format = Literal["json", "csv"]
# A floating-point value without a specific unit.
Float = float
# Yes or no: 1 yes, 0 no; undefined (null) where the question doesn't apply yet.
Flag = int
# Fee rate stored in milli-sat/vB and exposed as sat/vB.
FeeRate = float
# Why an address's public key is on show, in the order the reasons are tried.
ExposedBy = Union[Literal["type"], Literal["spent"], Literal["pending"], Literal["sibling"]]
# A number of things expected from chance: a sum of probabilities.
ExpectedCount = float
# Always empty: prices are quoted in USD only.
ExchangeRates = dict
# Error category, following the HTTP status: `invalid_request` (4xx other than 404),
# `not_found` (404), `unavailable` (503; `Retry-After` when transient), `timeout` (504), `internal`
# (other 5xx).
ErrorType = Literal["invalid_request", "not_found", "unavailable", "timeout", "internal"]
ErrorCode = Literal["not_found", "invalid_address", "invalid_network", "unsupported_type", "no_series", "series_unsupported_index", "weight_exceeded", "too_many_utxos", "limit_exceeded", "unknown_after_txid", "unknown_address", "unknown_txid", "unknown_pool", "out_of_range", "unindexable_date", "no_data", "series_not_found", "mempool_not_available", "state_updating", "internal_error", "bad_request", "overloaded", "timeout", "method_not_allowed"]
# An amount in US dollars.
Dollars = float
# Open, high, low and close prices in US dollars per bitcoin: [open, high, low, close].
OHLCDollars = List[Dollars]
# US dollars multiplied by days, per bitcoin: coin days valued at the spot price, per
# bitcoin of supply.
DollarDaysPerCoin = float
# US dollars multiplied by blocks: coinblocks valued at the spot price.
DollarBlocks = float
# Index of a difficulty epoch on the active chain.
DifficultyEpoch = int
# Proof-of-work difficulty.
Difficulty = float
# A duration in days.
Days = float
# Index of a 3-day period.
Day3 = int
# Index of a day.
Day1 = int
# Calendar date in YYYY-MM-DD format.
Date = str
# A confirmed point of the chain: a block height (`840000`) or a UTC calendar day (`YYYY-MM-DD`).
HeightOrDate = Union[Height, Date]
# A quote currency prices are served in: USD only.
Currency = Literal["USD"]
# Position of a transaction inside a `CpfpCluster.txs` array. Cluster-local,
# has no meaning outside the enclosing cluster.
CpfpClusterTxIndex = int
# A transaction's CPFP (Child Pays For Parent) answer, in mempool.space's shapes, told apart by
# their fields (untagged on the wire): a mempool transaction's package, a confirmed transaction's
# package among its block's transactions, or `{"ancestors":[]}` for an unknown transaction or a
# confirmed one without relatives in its block.
Cpfp = Union["CpfpInfo", "ConfirmedCpfp", "EmptyCpfp"]
# A change in a number of things.
CountSigned = int
# A mean number of things.
CountFract = float
# A number of things that fits 32 bits, such as outputs per block.
Count32 = int
# A number of things.
Count = int
# Up to the first 100 bytes of a coinbase transaction's first-input
# `scriptSig`. Bytes are preserved for storage and exposed as a string by
# mapping each byte to the same-valued Unicode code point. Pool attribution
# may search this raw value, but the value itself is not a normalized pool
# label.
#
# Stored as a fixed 101-byte record (1 byte length + 100 bytes data).
# Uses `[u8; 101]` internally so that `size_of::<CoinbaseTag>()` matches
# the serialized `Bytes::Array` size (vecdb requires this for alignment).
#
# Bitcoin consensus limits coinbase scriptSig to 2-100 bytes.
CoinbaseTag = str
# Bitcoin multiplied by the days it was held.
CoinDays = float
# Bitcoin multiplied by the blocks it was held.
CoinBlocks = float
# How far the node got with a chain (bitcoind's `getchaintips` statuses).
ChainTipStatus = Union[Literal["invalid"], Literal["headers-only"], Literal["valid-headers"], Literal["valid-fork"], Literal["active"], Literal["unknown"]]
# A mean size in bytes.
BytesFract = float
# A size in bytes.
Bytes = int
# Yes or no.
Boolean = bool
# Position of a transaction within a single block (0 = coinbase).
# Distinct from `TxIndex`, which is the chain-wide global tx index.
BlockTxIndex = int
# How far the node validated a fork (bitcoind's `getchaintips` statuses for the forks it holds
# as valid).
BlockOrphanStatus = Union[Literal["valid-headers"], Literal["valid-fork"]]
# Double-SHA256 block-header hash, serialized in Bitcoin's conventional
# hexadecimal byte order.
BlockHash = str
# Mempool v1 uses the JSON string `"null"` for an absent score.
AuditScoreResponse = Union["AuditScore", str]
# Which of a block's two filters.
BlindbitFilterKind = Union[Literal["new-utxos"], Literal["spent"]]
# An amount in bitcoin, as a decimal number (1 BTC = 100,000,000 satoshis).
Bitcoin = float
# An address type: P2PK counts its 33- and 65-byte keys together.
AddressTypeId = Literal["p2pk", "p2pkh", "p2sh", "p2wpkh", "p2wsh", "p2tr"]
# The output type of an address: any output type but `p2ms`, `op_return`, `empty_script` and `unknown_script`.
AddressOutputType = Literal["p2pk65", "p2pk33", "p2pkh", "p2sh", "p2wpkh", "p2wsh", "p2tr", "p2a"]
# Bitcoin address, or the hex public key of a P2PK output.
Address = str
# How a series' values combine over time.
Accumulation = Union[Literal["flow"], Literal["level"], Literal["cumulative"]]
TreeNode = Union[dict[str, "TreeNode"], "SeriesLeafWithSchema"]
class _DeploymentRequired(TypedDict):
    id: str
    name: str
    signal: VersionSignal
    window: int
    threshold: int
    source: str

class Deployment(_DeploymentRequired, total=False):
    """
    A soft-fork deployment that miners signalled for in block versions, with the parameters its
    deployment published.

    Attributes:
        id: Its deployment name: Bitcoin Core's where Core deployed it, else its BIP's.
        name: What it changed, with its BIPs.
        signal: What a block sets in its version to signal for it.
        window: The blocks a count covers: for a version number, the `window` blocks before each block; for a bit, each run of `window` blocks from a height that is a multiple of `window`.
        threshold: The signalling blocks in a window that lock it in (for a version number: that activate it by rejecting blocks of a lower version).
        start_time: Median time past, in Unix seconds, from which signalling counts; null for a version number.
        timeout: Median time past, in Unix seconds, after which it fails if not locked in; null when it has none.
        activation_height: The first height its rules applied at, as its deployment or Bitcoin Core publishes it; null where none does.
        source: Where each value comes from.
    """
    start_time: Optional[int]
    timeout: Optional[int]
    activation_height: Optional[int]

class OutPoint(TypedDict):
    """
    The output a transaction input spends: its transaction index and output position, written as
    `{"tx_index": N, "vout": M}` (coinbase inputs: `{"tx_index": 4294967295, "vout": 4294967295}`).
    """
    tx_index: TxIndex
    vout: Vout

class TxAudit(TypedDict):
    seen: bool
    expected: bool
    added: bool
    prioritized: bool
    conflict: bool
    accelerated: bool

class PoolHashrateEntry(TypedDict):
    """
    Attributes:
        timestamp: Unix timestamp
        avgHashrate: Average hashrate (H/s)
        share: Pool's share of total network hashrate (0.0 - 1.0)
    """
    timestamp: Timestamp
    avgHashrate: int
    share: float
    poolName: str

class HashrateEntry(TypedDict):
    """
    Attributes:
        timestamp: End of the day the hashrate covers (Unix timestamp), as mempool.space stamps it
        avgHashrate: Average hashrate (H/s)
    """
    timestamp: Timestamp
    avgHashrate: int

class PaginatedSeries(TypedDict):
    """
    A paginated list of available series names (up to 1,000 per page)

    Attributes:
        current_page: Current page number (0-indexed)
        max_page: Maximum valid page index (0-indexed)
    """
    current_page: int
    max_page: int
    total_count: int
    per_page: int
    has_more: bool
    series: List[SeriesName]

class SeriesCount(TypedDict):
    """
    Attributes:
        distinct: Number of unique series available (e.g., realized_price, market_cap)
        total: Total number of series-index combinations across all timeframes
        lazy: Number of lazy (computed on-the-fly) series-index combinations
        stored: Number of eager (stored on disk) series-index combinations
    """
    distinct: int
    total: int
    lazy: int
    stored: int

class DetailedSeriesCount(TypedDict):
    """
    Detailed series count with per-database breakdown.

    Attributes:
        distinct: Number of unique series available (e.g., realized_price, market_cap)
        total: Total number of series-index combinations across all timeframes
        lazy: Number of lazy (computed on-the-fly) series-index combinations
        stored: Number of eager (stored on disk) series-index combinations
    """
    distinct: int
    total: int
    lazy: int
    stored: int
    by_db: dict[str, SeriesCount]

class MempoolTxSummary(TypedDict):
    """
    An unconfirmed transaction in esplora's light shape, as `/api/mempool/recent` and the projected
    mempool blocks list them: the whole body is at `GET /api/tx/{txid}`.

    Attributes:
        fee: Transaction fee (sats)
        vsize: Virtual size (vbytes)
        value: Total output value (sats)
    """
    txid: Txid
    fee: Sats
    vsize: VSize
    value: Sats

class MempoolInfo(TypedDict):
    """
    Mempool statistics with incrementally maintained fee histogram.

    Attributes:
        count: Number of transactions in the mempool
        vsize: Total virtual size of all transactions in the mempool (vbytes), sigop-adjusted as Bitcoin Core's `getmempoolinfo` `bytes` and every fee rate measure it
        total_fee: Total fees of all transactions in the mempool (satoshis)
        fee_histogram: Fee histogram as Esplora bins it: `[[fee_rate, vsize], ...]` by descending fee rate, each entry the vsize of the transactions paying from its fee rate up to the previous entry's, a bin closing at the first fee rate change past 50,000 vB
    """
    count: int
    vsize: VSize
    total_fee: Sats
    fee_histogram: List[List[float]]

class CpfpEntry(TypedDict):
    """
    A transaction in a CPFP relationship.
    """
    txid: Txid
    weight: Weight
    fee: Sats

class EmptyCpfp(TypedDict):
    """
    CPFP of a transaction without known relatives: `{"ancestors":[]}`.

    Attributes:
        ancestors: Always empty.
    """
    ancestors: List[CpfpEntry]

class BlockTemplateTransaction(TypedDict):
    """
    One transaction of a [`BlockTemplate`].

    Attributes:
        data: The transaction serialized with its witness, as hex.
        hash: The witness transaction id.
        depends: The 1-based positions in `transactions` of the ones it spends.
        fee: Its fee (sats).
        sigops: Its signature-operation cost.
    """
    data: str
    txid: Txid
    hash: str
    depends: List[int]
    fee: Sats
    sigops: SigOps
    weight: Weight

class AddressMempoolStats(TypedDict):
    """
    Address statistics in the mempool (unconfirmed transactions only), in mempool.space's format.

    Attributes:
        balance_delta: Net pending (unconfirmed) balance change in satoshis; negative when pending spends exceed receipts
        funded_txo_count: Number of unconfirmed transaction outputs funding this address
        funded_txo_sum: Total amount in satoshis being received in unconfirmed transactions
        spent_txo_count: Number of unconfirmed transaction inputs spending from this address
        spent_txo_sum: Total amount in satoshis being spent in unconfirmed transactions
        tx_count: Number of unconfirmed transactions involving this address
    """
    balance_delta: SatsSigned
    funded_txo_count: int
    funded_txo_sum: Sats
    spent_txo_count: int
    spent_txo_sum: Sats
    tx_count: int

class RecommendedFees(TypedDict):
    """
    Recommended fee rates in whole sat/vB (`/api/v1/fees/recommended`)

    Attributes:
        fastestFee: Fee rate for fastest confirmation (next block)
        halfHourFee: Fee rate for confirmation within ~30 minutes (second projected block)
        hourFee: Fee rate for confirmation within ~1 hour (third projected block)
        economyFee: Smoothed, fullness-adjusted third-block fee estimate, bounded by `minimumFee` and twice it; `minimumFee` when no third projected block exists
        minimumFee: The node's current mempool minimum fee rate, rounded up to a whole sat/vB (at least 1)
    """
    fastestFee: int
    halfHourFee: int
    hourFee: int
    economyFee: int
    minimumFee: int

class _PoolStatsRequired(TypedDict):
    poolId: int
    name: str
    link: str
    blockCount: int
    rank: int
    emptyBlocks: int
    slug: PoolSlug
    poolUniqueId: int
    share: float

class PoolStats(_PoolStatsRequired, total=False):
    """
    Mining pool with block statistics for a time period

    Attributes:
        poolId: One-based pool ID, matching mempool.space's `id`
        link: Pool website URL
        rank: Pool ranking by block count (1 = most blocks)
        emptyBlocks: Number of empty (coinbase-only) blocks mined in the time period
        slug: URL-friendly pool identifier
        avgMatchRate: Mean match rate (percent) of the pool's blocks in the period that this server holds an audit of; null when it holds none. Blocks without one are left out: audits start when the server first ran with them, so a period reaching further back averages only the audited part.
        avgFeeDelta: Mean of `(fees - expectedFees) / expectedFees` over the same audited blocks (those expecting fees), a decimal string as mempool.space writes it; null when there are none.
        poolUniqueId: Zero-based pool ID, matching mempool.space's `unique_id`
        share: Pool's share of total blocks (0.0 - 1.0)
    """
    avgMatchRate: Optional[float]
    avgFeeDelta: Optional[str]

class PoolsSummary(TypedDict):
    """
    Attributes:
        pools: List of pools sorted by block count descending
        blockCount: Total blocks in the time period
        lastEstimatedHashrate: Estimated network hashrate (H/s)
        lastEstimatedHashrate3d: Estimated network hashrate over last 3 days (H/s)
        lastEstimatedHashrate1w: Estimated network hashrate over last 1 week (H/s)
    """
    pools: List[PoolStats]
    blockCount: int
    lastEstimatedHashrate: int
    lastEstimatedHashrate3d: int
    lastEstimatedHashrate1w: int

class PoolInfo(TypedDict):
    """
    Attributes:
        slug: URL-friendly pool identifier
        unique_id: Zero-based pool ID, matching mempool.space's `unique_id`
    """
    name: str
    slug: PoolSlug
    unique_id: int

class _BlockPoolRequired(TypedDict):
    id: int
    name: str
    slug: PoolSlug
    blockNumber: int

class BlockPool(_BlockPoolRequired, total=False):
    """
    Attributes:
        id: Zero-based pool ID, matching mempool.space's `unique_id`
        slug: URL-friendly pool identifier
        blockNumber: This block's ordinal among blocks attributed to this pool
        minerNames: Miner name tags found in coinbase scriptsig
    """
    minerNames: Optional[List[str]]

# Pool's share of total blocks for different time periods
PoolBlockShares = TypedDict("PoolBlockShares", {"all": float, "24h": float, "1w": float})

# Block counts for different time periods
PoolBlockCounts = TypedDict("PoolBlockCounts", {"all": int, "24h": int, "1w": int})

class OracleOutputs(TypedDict):
    """
    A block's outputs as the oracle's filter judged them: each skipped one under the first rule
    that skips it, in the filter's order, and the payments it kept. They add up to the block's
    outputs.

    Attributes:
        coinbase: The coinbase's: new coins, not payments.
        fan_out: Those of transactions with more outputs than the fan-out cap (250; 100 before height 630,000): batch payouts.
        op_return: Those of transactions carrying an OP_RETURN output: data, not payments.
        taproot: Taproot outputs: mostly protocol traffic.
        dust: Under 1,000 sats.
        round_btc: Round amounts in bitcoin (within 0.1% of 1, 2, 3, 5 or 6 times a power of ten sats).
        payments: The rest: the payments it counted.
    """
    coinbase: int
    fan_out: int
    op_return: int
    taproot: int
    dust: int
    round_btc: int
    payments: int

class OracleFit(TypedDict):
    """
    Scores over a run of bins.

    Attributes:
        first_bin: The first bin scored.
        scores: Each bin's score, from `first_bin` on, unitless.
    """
    first_bin: int
    scores: List[float]

class OracleAmount(TypedDict):
    """
    One of the stencil's round-dollar amounts.

    Attributes:
        dollars: The amount, in dollars.
        offset: Its bin minus $100's: `round(log10(dollars / 100) * 200)`.
    """
    dollars: int
    offset: int

class LogLine(TypedDict):
    """
    One line of the server's log.

    Attributes:
        seq: Its place in this process's log, from 0 with no gaps.
        unix_ms: When it was logged, in Unix milliseconds.
        text: What the log files show after the level: a request's status, method, path and duration, or a message and its fields.
    """
    seq: int
    unix_ms: int
    level: LogLevel
    text: str

class Logs(TypedDict):
    """
    The server's last log lines, oldest first.

    Attributes:
        started_unix_ms: When this server process began its log, in Unix milliseconds: another than the last answer's shows the server restarted.
        next: Where this answer ends: sent back as `after`, the lines since. `{started_unix_ms}-{seq}`, the process and the `seq` of the next line it will log; to pass back as it is, not to read.
    """
    started_unix_ms: int
    lines: List[LogLine]
    next: str

class SyncStatus(TypedDict):
    """
    Attributes:
        indexed_height: Height of the last indexed block
        computed_height: Height of the last computed block (series)
        tip_height: Height of the Bitcoin node's chain tip, as the server last saw it (it looks for a new tip every second)
        blocks_behind: Number of blocks behind the tip
        last_indexed_at: Human-readable timestamp of the last indexed block (ISO 8601)
        last_indexed_at_unix: Unix timestamp of the last indexed block
    """
    indexed_height: Height
    computed_height: Height
    tip_height: Height
    blocks_behind: Height
    last_indexed_at: str
    last_indexed_at_unix: Timestamp

class RewardStats(TypedDict):
    """
    Block reward statistics over a range of blocks

    Attributes:
        startBlock: First block in the range
        endBlock: Last block in the range
        totalReward: Total coinbase rewards (subsidy + fees) in sats
        totalFee: Total transaction fees in sats
        totalTx: Total transactions, coinbase included
    """
    startBlock: Height
    endBlock: Height
    totalReward: str
    totalFee: str
    totalTx: str

class OracleBlockPayments(TypedDict):
    """
    One block's payments read as round dollars, over the oracle's search window for it.

    Attributes:
        first_bucket: The first bucket's index: the window's first bin's lower edge (half a bin under it) over `step`.
        counts: The readings in each bucket from `first_bucket` on: bucket `first_bucket + k` at index `k`.
    """
    height: Height
    first_bucket: int
    counts: List[int]

class MerkleProof(TypedDict):
    """
    Merkle inclusion proof for a transaction

    Attributes:
        merkle: Merkle proof path, from the transaction's sibling up
        pos: Transaction position in the block (0-indexed)
    """
    block_height: Height
    merkle: List[MerkleNode]
    pos: int

class DifficultyEntry(TypedDict):
    """
    A single difficulty data point in the hashrate summary.

    Attributes:
        time: Unix timestamp of the difficulty adjustment
        adjustment: Adjustment ratio (new/previous, e.g. 1.068 = +6.8%)
    """
    time: Timestamp
    height: Height
    difficulty: float
    adjustment: float

class HashrateSummary(TypedDict):
    """
    Attributes:
        currentHashrate: Current network hashrate over the trailing 7 days (H/s)
    """
    hashrates: List[HashrateEntry]
    difficulty: List[DifficultyEntry]
    currentHashrate: int
    currentDifficulty: float

class DifficultyAdjustment(TypedDict):
    """
    Attributes:
        progressPercent: Progress through current difficulty epoch (0-100%)
        difficultyChange: Estimated difficulty change at next retarget at the `adjustedTimeAvg` pace (%)
        estimatedRetargetDate: Estimated timestamp of next retarget (milliseconds): the tip block's time plus `remainingTime`, so it moves with blocks, not with the clock. It is early by the tip's age, and with a block or two left in the epoch it can be before now: for a date counted from now, as mempool.space gives, add `remainingTime` to your own clock
        remainingBlocks: Blocks remaining until retarget
        remainingTime: Estimated time until retarget at `adjustedTimeAvg` (milliseconds)
        previousRetarget: Previous difficulty adjustment (%)
        previousTime: Timestamp of most recent retarget (seconds)
        timeAvg: Average block time in current epoch (milliseconds)
        adjustedTimeAvg: Block time the projection uses (milliseconds): `timeAvg`, except in an epoch's first 503 blocks, where it spans the last 503 blocks, those before the retarget scaled by it
        timeOffset: Testnet's offset for its 20-minute minimum-difficulty rule (milliseconds): always 0 on mainnet, as mempool.space
        expectedBlocks: Blocks expected at the 10-minute target between the epoch's first block and the tip block
    """
    progressPercent: float
    difficultyChange: float
    estimatedRetargetDate: int
    remainingBlocks: int
    remainingTime: int
    previousRetarget: float
    previousTime: Timestamp
    nextRetargetHeight: Height
    timeAvg: int
    adjustedTimeAvg: int
    timeOffset: int
    expectedBlocks: float

class BlockWeightEntry(TypedDict):
    """
    One time bucket of blocks.

    Attributes:
        avgHeight: Average block height in this bucket
        timestamp: Average block timestamp in this bucket
        avgWeight: Mean block weight in this bucket, rounded half up (weight units)
    """
    avgHeight: Height
    timestamp: Timestamp
    avgWeight: Weight

class BlockSizeEntry(TypedDict):
    """
    One time bucket of blocks.

    Attributes:
        avgHeight: Average block height in this bucket
        timestamp: Average block timestamp in this bucket
        avgSize: Mean block size in this bucket, rounded half up (bytes)
    """
    avgHeight: Height
    timestamp: Timestamp
    avgSize: int

class BlockSizesWeights(TypedDict):
    sizes: List[BlockSizeEntry]
    weights: List[BlockWeightEntry]

class BlockFeeRatesEntry(TypedDict):
    """
    One time bucket of blocks. Each `avgFee_*` field is the bucket's mean of its blocks' own
    percentile of their non-coinbase transactions' effective fee rates, weighted by vsize (a block
    without such transactions counts as 0), rounded to a whole sat/vB.

    Attributes:
        avgHeight: Average block height in this bucket
        timestamp: Average block timestamp in this bucket
        avgFee_0: Mean of the blocks' minimum fee rate (sat/vB)
        avgFee_10: Mean of the blocks' 10th percentile fee rate (sat/vB)
        avgFee_25: Mean of the blocks' 25th percentile fee rate (sat/vB)
        avgFee_50: Mean of the blocks' median fee rate (sat/vB)
        avgFee_75: Mean of the blocks' 75th percentile fee rate (sat/vB)
        avgFee_90: Mean of the blocks' 90th percentile fee rate (sat/vB)
        avgFee_100: Mean of the blocks' maximum fee rate (sat/vB)
    """
    avgHeight: Height
    timestamp: Timestamp
    avgFee_0: int
    avgFee_10: int
    avgFee_25: int
    avgFee_50: int
    avgFee_75: int
    avgFee_90: int
    avgFee_100: int

class BlindbitInfo(TypedDict):
    """
    What the server serves.

    Attributes:
        network: Bitcoin Core's chain name: `main`.
        height: The last indexed block.
        tweaks_only: Whether only tweaks are served: `false`, filters and UTXOs are too.
        tweaks_full_basic: Whether the full tweak index is served without dust limits: `false`, transactions whose Taproot outputs all hold less than 600 sats aren't held.
        tweaks_full_with_dust_filter: Whether the full tweak index takes a dust limit: `true`.
        tweaks_cut_through_with_dust_filter: Whether cut-through tweaks (of transactions with an unspent Taproot output) take a dust limit: `true`.
    """
    network: str
    height: Height
    tweaks_only: bool
    tweaks_full_basic: bool
    tweaks_full_with_dust_filter: bool
    tweaks_cut_through_with_dust_filter: bool

class BlindbitBlockHeight(TypedDict):
    """
    The last indexed block's height.
    """
    block_height: Height

class Health(TypedDict):
    """
    Attributes:
        timestamp: Current server time (ISO 8601)
        started_at: Server start time (ISO 8601)
        uptime_seconds: Uptime in seconds
        indexed_height: Height of the last indexed block
        computed_height: Height of the last computed block (series)
        tip_height: Height of the Bitcoin node's chain tip, as the server last saw it (it looks for a new tip every second)
        blocks_behind: Number of blocks behind the tip
        last_indexed_at: Human-readable timestamp of the last indexed block (ISO 8601)
        last_indexed_at_unix: Unix timestamp of the last indexed block
    """
    status: HealthStatus
    service: Literal["brk"]
    version: ServerVersion
    timestamp: str
    started_at: str
    uptime_seconds: int
    indexed_height: Height
    computed_height: Height
    tip_height: Height
    blocks_behind: Height
    last_indexed_at: str
    last_indexed_at_unix: Timestamp

class ForwardTx(TypedDict):
    """
    BlindBit's transaction submission body.

    Attributes:
        data: The raw transaction, hexadecimal.
    """
    data: str

class _RbfTxRequired(TypedDict):
    txid: Txid
    fee: Sats
    vsize: VSize
    value: Sats
    rate: FeeRate
    time: Timestamp
    rbf: bool

class RbfTx(_RbfTxRequired, total=False):
    """
    Transaction summary carried inside an RBF replacement node. Shape
    matches mempool.space's `/api/v1/tx/:txid/rbf` and
    `/api/v1/replacements` responses.

    Attributes:
        value: Sum of output amounts.
        rbf: BIP-125 signaling: at least one input has sequence < 0xffffffff-1.
        fullRbf: On a transaction that replaced others: whether one it directly replaced didn't signal (mempool.space's `tx.fullRbf`). Absent on one that replaced none.
        mined: `true` when this transaction is confirmed; absent otherwise.
    """
    fullRbf: Optional[bool]
    mined: Optional[bool]

class _ReplacementNodeRequired(TypedDict):
    tx: RbfTx
    time: Timestamp
    fullRbf: bool
    replaces: List["ReplacementNode"]

class ReplacementNode(_ReplacementNodeRequired, total=False):
    """
    One node in an RBF replacement tree. The node's `tx` replaced each
    entry in `replaces`, recursively.

    Attributes:
        time: First-seen timestamp, duplicated here to match mempool.space's on-the-wire shape.
        fullRbf: Any predecessor in this subtree was non-signaling.
        interval: Seconds between this node's `time` and the successor that replaced it. Omitted on the root of an RBF response.
        mined: On a tree's root: `true` when a transaction anywhere in the tree is confirmed (mempool.space's tree `mined`; the confirmed one is marked in its `tx`); absent otherwise.
        truncated: On a tree's root: `true` when the tree was cut to its bounds (the newest 63 versions, at most 4,096 transactions; its `fullRbf` flags then describe what it holds); absent otherwise. mempool.space serves trees whole.
    """
    interval: Optional[int]
    mined: Optional[bool]
    truncated: Optional[bool]

class RbfResponse(TypedDict, total=False):
    """
    Response body for `GET /api/v1/tx/:txid/rbf`. Both fields are null
    when the tx has no known RBF history within the mempool monitor's
    graveyard retention window.
    """
    replacements: Optional[ReplacementNode]
    replaces: Optional[List[Txid]]

class PreciseRecommendedFees(TypedDict):
    """
    Recommended fee rates in sat/vB, to the thousandth (`/api/v1/fees/precise`)

    Attributes:
        fastestFee: Fee rate for fastest confirmation (next block)
        halfHourFee: Fee rate for confirmation within ~30 minutes (second projected block)
        hourFee: Fee rate for confirmation within ~1 hour (third projected block)
        economyFee: Smoothed, fullness-adjusted third-block fee estimate, bounded by `minimumFee` and twice it; `minimumFee` when no third projected block exists
        minimumFee: The node's current mempool minimum fee rate, rounded up to 0.001 sat/vB (at least 0.001)
    """
    fastestFee: FeeRate
    halfHourFee: FeeRate
    hourFee: FeeRate
    economyFee: FeeRate
    minimumFee: FeeRate

class MempoolBlock(TypedDict):
    """
    Block info in a mempool.space like format for fee estimation.

    Attributes:
        blockSize: Sum of the transactions' serialized sizes in bytes (witness + non-witness), without header or coinbase.
        blockVSize: The transactions' weight over 4, unrounded (mempool.space's): the block's virtual size
        nTx: Number of transactions in the projected block
        totalFees: Total fees in satoshis
        medianFee: Median fee rate in sat/vB
        feeRange: Vsize-weighted percentiles of the transactions' CPFP chunk fee rates, in sat/vB: [0, 10, 25, 50, 75, 90, 100] for the first block, [5, 10, 25, 50, 75, 90, 95] for the later projected ones
    """
    blockSize: int
    blockVSize: float
    nTx: int
    totalFees: Sats
    medianFee: FeeRate
    feeRange: List[FeeRate]

class MempoolBlockDiff(TypedDict):
    """
    A projected mempool block's changes since a prior copy identified by `since`. Returned by
    `GET /api/mempool-blocks/{index}/diff/{since}`.
    
    `order` alone is the new block, and a `New` entry replaces what was known of its txid (a
    transaction whose body changed comes back as `New`, not in `removed`). `removed` lists the
    txids that left the block since `since`: evict what was cached for them. When the server
    doesn't hold the copy at `since` (aged out, another server's, or from before a restart), the
    diff is from no copy: `since` is `"0"`, every entry is `New` and `removed` is empty, so replace
    the copy and drop what was cached for txids not in `order`.

    Attributes:
        hash: The block's current hash. Use as `since` on the next diff call.
        since: The prior hash the diff was computed against: the `since` asked for, or `"0"` when the server doesn't hold that copy (then `order` replaces it).
        stats: Stats of the new block; they can change while every transaction is retained.
        order: The new block in order. Each entry is either a run of the prior copy's transactions, `[start, count]`, or a transaction in its light shape.
        removed: Txids that left the projected block since `since` (confirmed, evicted, replaced, or moved to another block).
    """
    hash: MempoolBlockHash
    since: MempoolBlockHash
    stats: MempoolBlock
    order: List[MempoolBlockDiffEntry]
    removed: List[Txid]

class MempoolBlockContent(TypedDict):
    """
    A projected mempool block with its transactions in block order: every block, block 0 the next,
    packed as Core's block assembler packs, ranked by signed modified fees within Core's default
    budgets, with paid-fee statistics. Returned by `GET /api/mempool-blocks/{index}`.

    Attributes:
        hash: Pass as `since` to `GET /api/mempool-blocks/{index}/diff/{since}` to follow changes.
        transactions: The transactions in block order, each in its light shape: the whole body is at `GET /api/tx/{txid}`.
    """
    hash: MempoolBlockHash
    stats: MempoolBlock
    transactions: List[MempoolTxSummary]

class BlockFeeRatesPreciseEntry(TypedDict):
    """
    One time bucket of blocks, as [`BlockFeeRatesEntry`] with each `avgFee_*` field to 3
    decimals.

    Attributes:
        avgHeight: Average block height in this bucket
        timestamp: Average block timestamp in this bucket
        avgFee_0: Mean of the blocks' minimum fee rate (sat/vB)
        avgFee_10: Mean of the blocks' 10th percentile fee rate (sat/vB)
        avgFee_25: Mean of the blocks' 25th percentile fee rate (sat/vB)
        avgFee_50: Mean of the blocks' median fee rate (sat/vB)
        avgFee_75: Mean of the blocks' 75th percentile fee rate (sat/vB)
        avgFee_90: Mean of the blocks' 90th percentile fee rate (sat/vB)
        avgFee_100: Mean of the blocks' maximum fee rate (sat/vB)
    """
    avgHeight: Height
    timestamp: Timestamp
    avgFee_0: FeeRate
    avgFee_10: FeeRate
    avgFee_25: FeeRate
    avgFee_50: FeeRate
    avgFee_75: FeeRate
    avgFee_90: FeeRate
    avgFee_100: FeeRate

class _AddressExposedRequired(TypedDict):
    exposed: bool

class AddressExposed(_AddressExposedRequired, total=False):
    """
    Whether an address's public key is on show, and the first reason it is.

    Attributes:
        exposed: `true` when the chain or the mempool shows the key. `false` says only that they don't: not that the key is safe, which no address can promise.
        by: The first reason that applies, `null` when not exposed.
    """
    by: Optional[ExposedBy]

class ErrorDetail(TypedDict):
    """
    Attributes:
        type: Error category, following the HTTP status
        code: Machine-readable error code
        message: Human-readable description
        doc_url: Link to API documentation
    """
    type: ErrorType
    code: ErrorCode
    message: str
    doc_url: str

class ErrorBody(TypedDict):
    """
    The JSON body of every API error (`application/problem+json`).
    """
    error: ErrorDetail

class PricePoint(TypedDict):
    """
    A BTC/USD price at a time: the current price (`/api/v1/prices`) or one historical close

    Attributes:
        time: Unix timestamp: a historical close's, or for the current price when it was derived (the mempool publication counted in it, else the tip block's time)
        USD: BTC/USD price
    """
    time: Timestamp
    USD: Optional[Dollars]

class HistoricalPrice(TypedDict):
    """
    Attributes:
        exchangeRates: Exchange rates (currently empty)
    """
    prices: List[PricePoint]
    exchangeRates: ExchangeRates

class BlockRewardsEntry(TypedDict):
    """
    One time bucket of blocks.

    Attributes:
        avgHeight: Average block height in this bucket
        timestamp: Average block timestamp in this bucket
        avgRewards: Mean coinbase reward (subsidy + fees) per block in this bucket, rounded half up (sats)
        USD: Mean BTC/USD spot price over the bucket's blocks (the price, not the rewards in USD)
    """
    avgHeight: Height
    timestamp: Timestamp
    avgRewards: Sats
    USD: Optional[Dollars]

class BlockFeesEntry(TypedDict):
    """
    One time bucket of blocks.

    Attributes:
        avgHeight: Average block height in this bucket
        timestamp: Average block timestamp in this bucket
        avgFees: Mean fees per block in this bucket, rounded half up (sats)
        USD: Mean BTC/USD spot price over the bucket's blocks (the price, not the fees in USD)
    """
    avgHeight: Height
    timestamp: Timestamp
    avgFees: Sats
    USD: Optional[Dollars]

class AddressChainStats(TypedDict):
    """
    Address statistics on the blockchain (confirmed transactions only)
    
    Based on mempool.space's format with type_index extension.

    Attributes:
        balance: Current confirmed balance in satoshis
        funded_txo_count: Total number of transaction outputs that funded this address
        funded_txo_sum: Total amount in satoshis received by this address across all funded outputs
        spent_txo_count: Total number of transaction outputs spent from this address
        spent_txo_sum: Total amount in satoshis spent from this address
        tx_count: Total number of confirmed transactions involving this address
        type_index: Index of this address within its type on the blockchain, null for an address without confirmed activity
        realized_price: Realized price (average cost basis) in USD
    """
    balance: Sats
    funded_txo_count: int
    funded_txo_sum: Sats
    spent_txo_count: int
    spent_txo_sum: Sats
    tx_count: int
    type_index: Optional[TypeIndex]
    realized_price: Optional[Dollars]

class DiskUsage(TypedDict):
    """
    Attributes:
        brk: Human-readable brk data size (e.g., "48.8 GiB")
        brk_bytes: brk data size in bytes: the indexer stores' table files plus the allocated bytes of the other files, the server's logs left out
        bitcoin: Human-readable size of the node's block and undo files
        bitcoin_bytes: The node's own estimate of its block and undo files' bytes (`size_on_disk`)
        ratio: Ratio of BRK bytes to Bitcoin bytes; zero when Bitcoin bytes are zero.
    """
    brk: str
    brk_bytes: int
    bitcoin: str
    bitcoin_bytes: int
    ratio: float

class CpfpClusterTx(TypedDict):
    """
    Attributes:
        parents: In-cluster parents of this tx.
    """
    txid: Txid
    weight: Weight
    fee: Sats
    parents: List[CpfpClusterTxIndex]

class CpfpClusterChunk(TypedDict):
    """
    One linearized chunk inside a `CpfpCluster`. `txs` follows `CpfpCluster.txs` order (topological);
    `feerate` is the chunk's, shared by all its transactions.
    """
    txs: List[CpfpClusterTxIndex]
    feerate: FeeRate

class CpfpCluster(TypedDict):
    """
    CPFP cluster: the connected component the seed belongs to, plus its
    linearization.

    Attributes:
        txs: All txs in the cluster, in topological order (parents before children).
        chunks: Chunks ordered by descending feerate.
        chunkIndex: Index into `chunks` of the chunk containing the seed tx.
    """
    txs: List[CpfpClusterTx]
    chunks: List[CpfpClusterChunk]
    chunkIndex: int

class _CpfpInfoRequired(TypedDict):
    ancestors: List[CpfpEntry]
    descendants: List[CpfpEntry]
    effectiveFeePerVsize: FeeRate
    sigops: SigOps
    fee: Sats
    vsize: VSize
    adjustedVsize: VSize

class CpfpInfo(_CpfpInfoRequired, total=False):
    """
    CPFP (Child Pays For Parent) information for a mempool transaction.

    Attributes:
        bestDescendant: Best (highest fee rate) descendant, if any.
        effectiveFeePerVsize: Effective fee rate considering CPFP relationships (sat/vB). This is the seed's chunk feerate after lift-merging, i.e. the rate Core/mempool.space would surface for this tx.
        sigops: BIP-141 sigop cost for the seed tx (witness sigops count as 1, legacy and P2SH-redeem sigops count as 4), counted from its body: at most a block's sigop budget.
        fee: Transaction fee (sats).
        vsize: Virtual size of the seed tx (vbytes).
        adjustedVsize: Policy-adjusted virtual size: `max(vsize, sigops * 5)`.
        cluster: Cluster the seed belongs to; omitted when the seed has no ancestors and no descendants (matches mempool.space).
    """
    bestDescendant: Optional[CpfpEntry]
    cluster: Optional[CpfpCluster]

class ConfirmedCpfp(TypedDict):
    """
    CPFP of a confirmed transaction with relatives in its block: its package there.

    Attributes:
        effectiveFeePerVsize: Feerate of the chunk holding the transaction when its block's relatives are linearized (sat/vB).
        cluster: The transaction's relatives in its block.
    """
    ancestors: List[CpfpEntry]
    descendants: List[CpfpEntry]
    effectiveFeePerVsize: FeeRate
    cluster: CpfpCluster

class _TxStatusRequired(TypedDict):
    confirmed: bool

class TxStatus(_TxStatusRequired, total=False):
    """
    Attributes:
        block_height: Block height (only present if confirmed)
        block_hash: Block hash (only present if confirmed)
        block_time: Block timestamp (only present if confirmed)
    """
    block_height: Optional[Height]
    block_hash: Optional[BlockHash]
    block_time: Optional[Timestamp]

class Utxo(TypedDict):
    """
    Unspent transaction output

    Attributes:
        value: Output value in satoshis
    """
    txid: Txid
    vout: Vout
    status: TxStatus
    value: Sats

class _TxOutspendRequired(TypedDict):
    spent: bool

class TxOutspend(_TxOutspendRequired, total=False):
    """
    Attributes:
        txid: Transaction ID of the spending transaction (only present if spent)
        vin: Input index in the spending transaction (only present if spent)
        status: Status of the spending transaction (only present if spent)
    """
    txid: Optional[Txid]
    vin: Optional[Vin]
    status: Optional[TxStatus]

class OraclePayments(TypedDict):
    """
    144 blocks' payments, each read as each of the oracle's 19 round-dollar amounts ($1 to
    $10,000) at its exact amount in sats, counted by the price each reading implies in buckets a
    tenth of the oracle's bins.
    
    A reading of `sats` as `amount` dollars implies $100 lands at bin
    `(log10(sats) + 2 - log10(amount)) * 200`; bucket `b` holds the readings in bins
    `[b * step, (b + 1) * step)`, prices from `10^(10 - (b + 1) * step / 200)` up to
    `10^(10 - b * step / 200)` dollars.

    Attributes:
        hash: The last block's hash: it commits to every block before it.
        step: A bucket's width in oracle bins: 0.1, a price range of 0.115%.
        blocks: Each block's, in order.
    """
    hash: BlockHash
    step: float
    blocks: List[OracleBlockPayments]

class OracleBlock(TypedDict):
    """
    The oracle at one block: what it counted (`histogram`, `outputs`), where it looked (`first_bin`,
    `scores`), what it found (`bin`, `price`) and how well its stencil fits around that (`fit`,
    `stencil`).
    
    Bins are the oracle's log scale of amounts in sats, 200 a decade: amount `sats` is in bin
    `round(log10(sats) * 200)`, bin 0 at 1 sat to bin 2399 just under 10^12. Read as where $100
    lands, a bin is a price: `10^(10 - bin / 200)` dollars, higher bins lower prices.

    Attributes:
        height: The block's height; live with the mempool, the next block's.
        hash: The confirmed block it was read at: this block's hash; live with the mempool, the tip's (block `height - 1`), the one the mempool is blended onto.
        mempool: Whether it's the live reading with the mempool blended in as the next block (`outputs` the mempool's), rather than a confirmed block's.
        price: The price it found, in dollars: `bin` as a price, to the cent.
        bin: The bin it picked, refined between bins by a parabola through its score and its neighbours' when it's their local maximum.
        first_bin: The search window's first candidate bin: 12 below the block before's answer, rounded, 24 candidates in all.
        scores: Each candidate's score, from `first_bin` on, unitless: for each of the 19 round-dollar amounts ($1, 2, 3, 5, 10, 15, 20, 25, 30, 50, 100, 150, 200, 300, 500, 1k, 2k, 5k, 10k), the histogram's count where that amount lands if $100 is at the candidate, over that amount's peak in the window, summed. The pick is the highest of the candidates with counts on at least two amounts; without one, or with all zero (no payments in the window), the oracle kept the block before's answer.
        histogram: The smoothed histogram it scored, 2,400 bins: the block's payments and the 11 blocks' before it (live, the mempool's as the next block's), each block's counts weighted `(2/7) * (5/7)^age`, the newest at age 0.
        outputs: The block's own outputs (live, the mempool's) as the oracle's filter judged them.
        fit: How well the stencil fits around the answer: every bin within 120 of `bin` (rounded), scored as `scores` scores a candidate, with each amount's peak taken over this wider window. It peaks at the price and echoes where other amounts pass for $100, as at double and half.
        stencil: The stencil it scores with: each round-dollar amount and where it lands from $100's bin.
    """
    height: Height
    hash: BlockHash
    mempool: bool
    price: Dollars
    bin: float
    first_bin: int
    scores: List[float]
    histogram: List[float]
    outputs: OracleOutputs
    fit: OracleFit
    stencil: List[OracleAmount]

class ChainTip(TypedDict):
    """
    The last block of a chain the node knows (bitcoind's `getchaintips`): the best chain's tip,
    or a fork's.

    Attributes:
        branchlen: Length of the branch off the best chain, in blocks: 0 for the best chain's tip
    """
    height: Height
    hash: BlockHash
    branchlen: int
    status: ChainTipStatus

class BlockTimestamp(TypedDict):
    """
    Block information returned for timestamp queries

    Attributes:
        timestamp: Block timestamp in ISO 8601 format
    """
    height: Height
    hash: BlockHash
    timestamp: str

class BlockTemplate(TypedDict):
    """
    The next block's template in BIP 22/23 form, as Bitcoin Core's `getblocktemplate` answers
    (`rules: ["segwit"]`): what pools and mining software read. Complete once a miner adds a
    coinbase paying `coinbasevalue` and carrying `default_witness_commitment`. Returned by
    `GET /api/block-template`.

    Attributes:
        version: The block version: BIP 9 version bits, no deployment signaled.
        rules: The rules the template follows: `!` marks one a client must understand.
        vbavailable: BIP 9 deployments the client may signal: none.
        vbrequired: Version bits the client must set: none.
        transactions: The transactions, every parent before its children.
        coinbaseaux: Data to put in the coinbase's script: none.
        coinbasevalue: What the coinbase may pay: the subsidy at `height` plus every transaction's fee (sats).
        target: The proof-of-work target, as 64 hex digits.
        mintime: The earliest valid `curtime`: the median time past plus one second.
        mutable: What the client may change: the time, the transactions, the previous block.
        sigoplimit: Consensus limits for the whole block, coinbase included.
        curtime: The block time to use: now, or `mintime` if later.
        bits: The compact target, as 8 hex digits.
        default_witness_commitment: The coinbase output committing to the transactions' witnesses (BIP 141), as script hex.
    """
    version: int
    rules: List[str]
    vbavailable: dict[str, int]
    vbrequired: int
    previousblockhash: BlockHash
    transactions: List[BlockTemplateTransaction]
    coinbaseaux: dict[str, str]
    coinbasevalue: Sats
    target: str
    mintime: Timestamp
    mutable: List[str]
    noncerange: str
    sigoplimit: int
    sizelimit: int
    weightlimit: int
    curtime: Timestamp
    bits: str
    height: Height
    default_witness_commitment: str

class _BlockStatusRequired(TypedDict):
    in_best_chain: bool

class BlockStatus(_BlockStatusRequired, total=False):
    """
    Attributes:
        height: Block height (null unless in the best chain)
        next_best: Hash of the next block in the best chain (null if tip)
    """
    height: Optional[Height]
    next_best: Optional[BlockHash]

class BlockOrphan(TypedDict):
    """
    A stale block at a height of the best chain: a block of a fork the node knows (bitcoind's
    `getchaintips`), as mempool.space lists it.

    Attributes:
        branchlen: Length of the fork's branch, in blocks
        prevhash: Hash of the block the stale block builds on
    """
    height: Height
    hash: BlockHash
    branchlen: int
    status: BlockOrphanStatus
    prevhash: BlockHash

class _BlockInfoRequired(TypedDict):
    id: BlockHash
    height: Height
    version: int
    timestamp: Timestamp
    bits: int
    nonce: int
    difficulty: float
    merkle_root: MerkleNode
    tx_count: int
    size: int
    weight: Weight
    mediantime: Timestamp

class BlockInfo(_BlockInfoRequired, total=False):
    """
    Block information matching mempool.space /api/block/{hash}

    Attributes:
        id: Block hash
        timestamp: Block timestamp (Unix time)
        bits: Compact target (bits)
        size: Block size in bytes
        weight: Block weight in weight units
        previousblockhash: Hash of the previous block (null for the genesis block)
        mediantime: Median time of the last 11 blocks
    """
    previousblockhash: Optional[BlockHash]

class BlindbitUtxo(TypedDict):
    """
    A Taproot output of an eligible transaction.

    Attributes:
        scriptpubkey: Its script, `OP_1` and a 32-byte push of the output key.
        timestamp: The block's header time.
        spent: Whether a published block spends it.
    """
    txid: Txid
    vout: Vout
    value: Sats
    scriptpubkey: Hex
    block_height: Height
    block_hash: BlockHash
    timestamp: Timestamp
    spent: bool

class BlindbitSpentIndex(TypedDict):
    """
    A block's spends of Taproot outputs.
    """
    block_hash: BlockHash
    data: List[SpentOutputHash]

class BlindbitFilter(TypedDict):
    """
    A BIP158 Golomb-coded set (the basic filters' parameters, keyed by the block hash).

    Attributes:
        data: The filter: the element count, then the coded deltas.
        filter_type: Always 4, BlindBit's Taproot-only filters.
    """
    block_hash: BlockHash
    block_height: Height
    data: Hex
    filter_type: int

class BlindbitBlockHash(TypedDict):
    """
    A block's hash.
    """
    block_hash: BlockHash

class AuditSummary(TypedDict):
    """
    A block's audit: its health against the block template expected from the mempool.
    """
    version: int
    height: Height
    id: BlockHash
    timestamp: Timestamp
    matchRate: float
    expectedFees: Sats
    expectedWeight: Weight

class AuditScore(TypedDict):
    hash: BlockHash
    matchRate: float
    expectedFees: Sats
    expectedWeight: Weight

class AuditDetail(TypedDict):
    """
    A block's audit: its health against the block template expected from the mempool.
    """
    version: int
    height: Height
    id: BlockHash
    timestamp: Timestamp
    matchRate: float
    expectedFees: Sats
    expectedWeight: Weight
    unseenTxs: List[Txid]
    missingTxs: List[Txid]
    addedTxs: List[Txid]
    prioritizedTxs: List[Txid]
    freshTxs: List[Txid]
    sigopTxs: List[Txid]
    fullrbfTxs: List[Txid]
    acceleratedTxs: List[Txid]

class UtxoOrigins(TypedDict):
    """
    Columnar unspent amounts indexed by creation height.

    Attributes:
        count: Number of unspent outputs per creation height.
        supply: BTC held by the unspent outputs per creation height.
    """
    count: List[int]
    supply: List[Bitcoin]

class UtxoSet(TypedDict):
    """
    The UTXO set after a block, grouped by the height of the block that created each output.
    
    The set excludes `OP_RETURN` outputs and the genesis coinbase, which are unspendable, and the
    coinbases of blocks 91812 and 91722 once duplicates at 91842 and 91880 overwrite them; it
    includes zero-value outputs. The set after block `first - 1` plus a diff's `created` minus its
    `spent` gives the set after block `last`; rounding each supply to 8 decimals keeps it exact.

    Attributes:
        date: UTC date of the represented block's monotonic timestamp (the running maximum of block times).
        count: Number of unspent outputs.
        supply: BTC held by the unspent outputs.
        origins: Unspent outputs by creation height: entry `i` is what remains of block `i`'s outputs.
    """
    height: Height
    hash: BlockHash
    date: Date
    count: int
    supply: Bitcoin
    origins: UtxoOrigins

class UtxoChanges(TypedDict):
    """
    Columnar counts and supplies by creation height.

    Attributes:
        height: Creation height of each row.
        count: Number of outputs in each row.
        supply: BTC held by the outputs in each row.
    """
    height: List[Height]
    count: List[int]
    supply: List[Bitcoin]

class UtxoSetDiff(TypedDict):
    """
    What blocks `first` through `last` changed in the UTXO set.

    Attributes:
        first: First block of the diff; it applies to the set after block `first - 1` (the empty set for block 0).
        last: Last block of the diff, described by `hash` and `date`.
        hash: Hash of block `last`.
        date: UTC date of block `last`'s monotonic timestamp.
        created: Outputs created, one row per block, including those spent again within the range (which `spent` lists too).
        spent: Outputs removed, one row per creation height in ascending order: spent outputs, plus the coinbase outputs of blocks 91812 and 91722, which duplicates at 91842 and 91880 overwrote.
    """
    first: Height
    last: Height
    hash: BlockHash
    date: Date
    created: UtxoChanges
    spent: UtxoChanges

class UrpdBuckets(TypedDict):
    """
    Columnar buckets in ascending price order: entry `i` of each column is bucket `i`.

    Attributes:
        price: Each bucket's price, in USD: its lower bound when aggregated, and for `raw` the price its coins' creation prices round to (four significant digits of the price in cents).
        supply: Supply held with a last-move price inside each bucket, in BTC. With a `wakefulness` or `mobility` weight, the weighted supply, floored to whole satoshis at each grid price.
        realized_cap: Realized cap contribution in USD: `price * supply` summed over the coins in each bucket, each coin's creation price taken on the price grid (the `raw` bucket price, within 0.05% of the exact price), rounded to the cent: a bucket worth under half a cent shows 0. The buckets therefore need not sum to the cohort's realized cap series.
        unrealized_pnl: Unrealized P&L in USD at the represented block: `close * supply` minus each bucket's grid capital, rounded to the cent once. Can be negative.
    """
    price: List[Dollars]
    supply: List[Bitcoin]
    realized_cap: List[Dollars]
    unrealized_pnl: List[Dollars]

class Urpd(TypedDict):
    """
    UTXO Realized Price Distribution for a cohort at a specific block.
    
    Supply is grouped by the price at the block in which each UTXO was last moved; each bucket
    holds its supply, realized cap and unrealized P&L. The same block header as `UtxoSet`
    (`height`, `hash`, `date`), then its own fields and its buckets as an object of columns.

    Attributes:
        height: Exact published block represented by this distribution.
        hash: Hash of block `height`.
        date: UTC date of the represented block's monotonic timestamp.
        close: Price at `height`, in USD. Anchor for `unrealized_pnl`.
        supply: Sum of `buckets.supply`, in BTC.
    """
    height: Height
    hash: BlockHash
    date: Date
    cohort: UrpdCohort
    weight: UrpdWeight
    aggregation: UrpdAggregation
    close: Dollars
    supply: Bitcoin
    buckets: UrpdBuckets

class ExposedBalanceBins(TypedDict):
    """
    Columnar balance bins from 1 satoshi to the 21M BTC cap, each 1/64 of a decade wide (3.7%):
    bin edges are 10^(i/64) satoshis rounded, so every power of ten starts a bin.

    Attributes:
        min: The bin's lowest balance, in BTC.
        max: The next bin's lowest balance, which this bin's balances stay under, in BTC.
        count: Number of exposed addresses in the bin.
        supply: BTC they hold.
    """
    min: List[Bitcoin]
    max: List[Bitcoin]
    count: List[int]
    supply: List[Bitcoin]

class ExposedBalances(TypedDict):
    """
    The exposed addresses after a block, by balance: those whose public key the chain shows (a
    pay-to-key or Taproot address, or any address once it spent) and that hold more than zero.

    Attributes:
        date: UTC date of the represented block's monotonic timestamp (the running maximum of block times).
        count: Number of exposed addresses holding more than zero.
        supply: BTC they hold.
        bins: The balance bins holding any of them, from the lowest balances.
    """
    height: Height
    hash: BlockHash
    date: Date
    count: int
    supply: Bitcoin
    bins: ExposedBalanceBins

class AddressBreakdownBins(TypedDict):
    """
    Columnar balance bins of a group.

    Attributes:
        bin: The bin's index into `edges`.
        count: Number of addresses in the bin.
        supply: BTC they hold.
    """
    bin: List[int]
    count: List[int]
    supply: List[Bitcoin]

class AddressBreakdownGroup(TypedDict):
    """
    The funded addresses of one type, exposure and last-signed year, by balance bin.

    Attributes:
        exposed: Whether their public key is exposed: shown on the chain, as a pay-to-key or Taproot address's always is and any other's is once it spent.
        last_signed_year: UTC calendar year, of the block's monotonic time, the address last signed: its last spend, or its first funding if it never spent. Funding an address more keeps its year; one emptied and funded again counts from that funding.
        count: Number of addresses in the group.
        supply: BTC they hold.
        bins: The bins holding any of them, as columns from the lowest balances.
    """
    type: AddressTypeId
    exposed: bool
    last_signed_year: int
    count: int
    supply: Bitcoin
    bins: AddressBreakdownBins

class AddressBreakdown(TypedDict):
    """
    Every funded address after a block, by address type, exposure, the calendar year it last
    signed and balance.

    Attributes:
        date: UTC date of the represented block's monotonic timestamp (the running maximum of block times).
        count: Number of funded addresses.
        supply: BTC they hold.
        edges: The balance bins' edges in BTC: bin `i` holds balances from `edges[i]` up to, not including, `edges[i + 1]`. Bin 0 is the zero balance (addresses holding only zero-value outputs); the others cover 1 satoshi to the 21M BTC cap, 16 a decade: edges at 10^(k/16) satoshis rounded, each listed once, so every power of ten is one and the lowest bins are a satoshi or two wide. The last edge is the cap.
        groups: The groups holding any address, by type, hidden before exposed, then by year.
    """
    height: Height
    hash: BlockHash
    date: Date
    count: int
    supply: Bitcoin
    edges: List[Bitcoin]
    groups: List[AddressBreakdownGroup]

class _TxOutRequired(TypedDict):
    scriptpubkey: Hex
    scriptpubkey_asm: str
    scriptpubkey_type: OutputTypeNormalized
    value: Sats

class TxOut(_TxOutRequired, total=False):
    """
    Attributes:
        scriptpubkey: Script pubkey (locking script), encoded as hexadecimal.
        scriptpubkey_asm: Script pubkey in assembly format.
        scriptpubkey_type: Esplora/mempool.space script type.
        scriptpubkey_address: Bitcoin address, omitted for scripts without an address (P2PK included, as Esplora).
        value: Value of the output in satoshis.
    """
    scriptpubkey_address: Address

class _TxInRequired(TypedDict):
    txid: Txid
    vout: Vout
    prevout: Optional[TxOut]
    scriptsig: Hex
    scriptsig_asm: str
    is_coinbase: bool
    sequence: int

class TxIn(_TxInRequired, total=False):
    """
    Attributes:
        txid: Transaction ID of the output being spent
        vout: Output index being spent (coinbase: 4294967295)
        prevout: The output being spent
        scriptsig: Signature script in hex (empty for native SegWit inputs)
        scriptsig_asm: Signature script in assembly format
        witness: Witness data (stack items, present for SegWit inputs; hex-encoded on the wire)
        inner_redeemscript_asm: Inner redeemscript in assembly (P2SH inputs)
        inner_witnessscript_asm: Inner witnessscript in assembly (P2WSH and P2SH-P2WSH: the witness script; P2TR script path: the leaf script)
    """
    witness: List[Hex]
    inner_redeemscript_asm: str
    inner_witnessscript_asm: str

class _TransactionRequired(TypedDict):
    txid: Txid
    version: TxVersionRaw
    locktime: RawLockTime
    vin: List[TxIn]
    vout: List[TxOut]
    size: int
    weight: Weight
    sigops: SigOps
    fee: Sats
    status: TxStatus

class Transaction(_TransactionRequired, total=False):
    """
    Transaction information compatible with mempool.space API format

    Attributes:
        index: Internal transaction index (brk-specific, not in mempool.space)
        version: Transaction version (the protocol's 32 bits read unsigned, as Esplora reports them; may contain non-standard values in coinbase txs)
        vin: Transaction inputs
        vout: Transaction outputs
        size: Transaction size in bytes
        sigops: BIP-141 signature-operation cost
        fee: Transaction fee in satoshis
    """
    index: Optional[TxIndex]

class KindTxs(TypedDict):
    """
    A range of one kind's transactions, numbered from the oldest

    Attributes:
        start: The first transaction's number, from 0
        end: The number after the last transaction's
        txs: Oldest first
    """
    start: int
    end: int
    txs: List[Transaction]

class PoolDetailInfo(TypedDict):
    """
    Attributes:
        id: One-based pool ID, matching mempool.space's `id`
        link: Pool website URL
        addresses: Known payout addresses
        regexes: Coinbase tags, matched as case-insensitive substrings
        slug: URL-friendly pool identifier
        unique_id: Zero-based pool ID, matching mempool.space's `unique_id`
    """
    id: int
    name: str
    link: str
    addresses: List[Address]
    regexes: List[str]
    slug: PoolSlug
    unique_id: int

class _PoolDetailRequired(TypedDict):
    pool: PoolDetailInfo
    blockCount: PoolBlockCounts
    blockShare: PoolBlockShares
    estimatedHashrate: int
    totalReward: str

class PoolDetail(_PoolDetailRequired, total=False):
    """
    Attributes:
        estimatedHashrate: Estimated hashrate based on blocks mined (H/s)
        reportedHashrate: Self-reported hashrate (if available, H/s)
        avgBlockHealth: Mean match rate (percent) of all the pool's blocks this server holds an audit of; null when it holds none. Blocks without one are left out: audits start when the server first ran with them.
        totalReward: Total reward earned by this pool: coinbase output value of every block it mined (sats), as a decimal string
    """
    reportedHashrate: Optional[int]
    avgBlockHealth: Optional[float]

class BlockExtras(TypedDict):
    """
    Extended block data matching mempool.space /api/v1/blocks extras

    Attributes:
        totalFees: Total fees in satoshis
        medianFee: Median effective (CPFP) fee rate in sat/vB, by vsize: the rate half the block's space paid at most (Bitcoin Core's `getblockstats` rule; mempool.space averages the middle 0.25% of a 4M WU block instead)
        feeRange: Effective (CPFP) fee rate range in sat/vB: [min, 10%, 25%, 50%, 75%, 90%, max], the percentiles of block space (vsize-weighted, as `medianFee`; mempool.space ranks transactions by count), min and max the lower/higher of the 1st/99th percentile and the extreme rate in the block's last/first 2% of vsize
        reward: Total block reward (subsidy + fees) in satoshis
        avgFee: Mean fee per non-coinbase transaction in satoshis, rounded down (0 without any)
        avgFeeRate: Average fee rate in sat/vB
        coinbaseRaw: Raw coinbase transaction scriptsig as hex
        coinbaseAddress: Primary coinbase output address
        coinbaseAddresses: All coinbase output addresses
        coinbaseSignature: Coinbase output script in ASM format
        coinbaseSignatureAscii: Coinbase scriptsig with each byte read as the Unicode code point of the same value
        avgTxSize: Non-coinbase transaction bytes over the transaction count (coinbase included), rounded to 2 decimals
        totalInputs: Total number of inputs (excluding coinbase)
        totalOutputAmt: Total output amount in satoshis, coinbase excluded
        medianFeeAmt: Median fee amount in satoshis
        feePercentiles: Fee amount percentiles in satoshis: [min, 10%, 25%, 50%, 75%, 90%, max]
        segwitTotalSize: Total size of segwit transactions in bytes
        header: Raw 80-byte block header as hex
        utxoSetChange: UTXO set change as mempool.space and bitcoin-cli report it: total outputs minus total inputs, unspendable outputs (OP_RETURN) included, unlike `utxoSetSize`
        utxoSetSize: Total spendable UTXO set size at this height (excludes OP_RETURN and other unspendable outputs)
        totalInputAmt: Total input amount in satoshis
        virtualSize: Virtual size in vbytes: weight / 4, unrounded
        coinbaseBip54: Whether the coinbase follows BIP54 (its lock time is the height minus one and its input's sequence isn't final), from timestamp 1,771,507,776 on; null before
        firstSeen: Timestamp when the block was first seen (always null, not yet supported)
        orphans: Stale blocks at this height the server's node knows, each server's own
        matchRate: Match rate of this server's live pre-block observation; null for unaudited blocks.
        expectedFees: Base fees of this server's expected block, excluding coinbase.
        expectedWeight: Raw transaction weight of the expected block, excluding header and coinbase reserve.
        similarity: Matched expected weight plus actual coinbase weight, divided by expected plus coinbase.
        price: USD price at block height
    """
    totalFees: Sats
    medianFee: FeeRate
    feeRange: List[FeeRate]
    reward: Sats
    pool: Optional[BlockPool]
    avgFee: Sats
    avgFeeRate: FeeRate
    coinbaseRaw: Hex
    coinbaseAddress: Optional[Address]
    coinbaseAddresses: List[Address]
    coinbaseSignature: str
    coinbaseSignatureAscii: str
    avgTxSize: float
    totalInputs: int
    totalOutputs: int
    totalOutputAmt: Sats
    medianFeeAmt: Sats
    feePercentiles: List[Sats]
    segwitTotalTxs: int
    segwitTotalSize: int
    segwitTotalWeight: Weight
    header: Hex
    utxoSetChange: int
    utxoSetSize: int
    totalInputAmt: Sats
    virtualSize: float
    coinbaseBip54: Optional[bool]
    firstSeen: Optional[Timestamp]
    orphans: List[BlockOrphan]
    matchRate: Optional[float]
    expectedFees: Optional[Sats]
    expectedWeight: Optional[Weight]
    similarity: Optional[float]
    price: Optional[Dollars]

class _BlockInfoV1Required(TypedDict):
    id: BlockHash
    height: Height
    version: int
    timestamp: Timestamp
    bits: int
    nonce: int
    difficulty: float
    merkle_root: MerkleNode
    tx_count: int
    size: int
    weight: Weight
    mediantime: Timestamp
    extras: BlockExtras

class BlockInfoV1(_BlockInfoV1Required, total=False):
    """
    Block information with extras, matching mempool.space /api/v1/blocks

    Attributes:
        id: Block hash
        timestamp: Block timestamp (Unix time)
        bits: Compact target (bits)
        size: Block size in bytes
        weight: Block weight in weight units
        previousblockhash: Hash of the previous block (null for the genesis block)
        mediantime: Median time of the last 11 blocks
        stale: Whether this block has been replaced by a longer chain
    """
    previousblockhash: Optional[BlockHash]
    stale: bool

class _AddressValidationRequired(TypedDict):
    isvalid: bool

class AddressValidation(_AddressValidationRequired, total=False):
    """
    Attributes:
        address: The validated address
        scriptPubKey: The scriptPubKey in hex
        isscript: Whether the address is P2SH, P2WSH or P2TR
        witness_version: Witness version (0 for P2WPKH/P2WSH, 1 for P2TR, 2 to 16 for future versions; none for P2A)
        witness_program: Witness program in hex
        error_locations: Positions of the characters at fault in an invalid address (Bitcoin Core's), possibly none; omitted for valid ones
        error: Error message for invalid addresses
    """
    address: Optional[Address]
    scriptPubKey: Optional[Hex]
    isscript: Optional[bool]
    iswitness: Optional[bool]
    witness_version: Optional[int]
    witness_program: Optional[Hex]
    error_locations: Optional[List[int]]
    error: Optional[str]

class AddressStats(TypedDict):
    """
    Address information compatible with mempool.space API format.

    Attributes:
        address: Bitcoin address, or the hex public key of a P2PK output
        address_type: Output script type
        chain_stats: Statistics for confirmed transactions on the blockchain
        mempool_stats: Statistics for unconfirmed transactions in the mempool
        balance: Total current balance in satoshis, including pending (unconfirmed) mempool changes
    """
    address: Address
    address_type: OutputType
    chain_stats: AddressChainStats
    mempool_stats: AddressMempoolStats
    balance: Sats

class AddressHashPrefixMatches(TypedDict):
    """
    Attributes:
        prefix: The requested prefix, lowercased.
    """
    address_type: AddressOutputType
    prefix: str
    truncated: bool
    addresses: List[Address]

class _SeriesLeafWithSchemaRequired(TypedDict):
    name: SeriesName
    kind: str
    indexes: List[Index]
    nullable: List[Index]
    accumulation: Accumulation
    type: JsonType

class SeriesLeafWithSchema(_SeriesLeafWithSchemaRequired, total=False):
    """
    Series leaf with JSON Schema for client generation.

    Attributes:
        kind: The value type, by its schema's name (e.g., "Sats", "Ratio").
        nullable: Indexes whose values can be null: a missing value (e.g. a period before the first block) or an undefined one (e.g. NaN).
        description: Human-readable metric definition, when documented.
        accumulation: How its values combine over time: summed over a window, read at a point, or differenced across one.
        unit: What its values measure, when that isn't its value type's unit (e.g. dollars that are a price per bitcoin, not an amount).
        type: What the values are on the wire.
    """
    description: Optional[str]
    unit: Optional[str]

class _SeriesInfoRequired(TypedDict):
    indexes: List[Index]
    nullable: List[Index]
    type: str
    accumulation: Accumulation

class SeriesInfo(_SeriesInfoRequired, total=False):
    """
    Attributes:
        description: Human-readable metric definition, when documented
        nullable: Indexes whose values can be null: a missing value (e.g. a period before the first block) or an undefined one (e.g. NaN)
        type: Value type (e.g. "Ratio", "Sats", "Cents")
        unit: What the values measure, when documented: the series' own unit, else its value type's (e.g. "A duration in days.")
        accumulation: How values combine over time: a `flow` sums over a window, a `level` is read at a point, and a `cumulative` series is already a running total, its flow the difference.
        aliases: The series' earlier ids, from renames: each answers as this id does (the same series, so the same meaning and unit)
    """
    description: Optional[str]
    unit: Optional[str]
    aliases: List[SeriesName]


# Each date-based index's buckets as (unit, size, phase): bucket i starts i * size - phase units
# after 2009-01-01 UTC, except that a month calendar's bucket 0 starts at January 2009.
_CALENDARS: Dict[str, Tuple[str, int, int]] = {
    'minute10': ('second', 600, 0),
    'minute30': ('second', 1800, 0),
    'hour1': ('second', 3600, 0),
    'hour4': ('second', 14400, 0),
    'hour12': ('second', 43200, 0),
    'day1': ('day', 1, 0),
    'day3': ('day', 3, 1),
    'week1': ('day', 7, 3),
    'month1': ('month', 1, 0),
    'month3': ('month', 3, 0),
    'month6': ('month', 6, 0),
    'year1': ('month', 12, 0),
    'year10': ('month', 120, 108),
}

# Each address type's payload length in bytes.
_ADDRESS_PAYLOAD_LENGTHS: Dict[str, int] = {
    'p2pk65': 65,
    'p2pk33': 33,
    'p2pkh': 20,
    'p2sh': 20,
    'p2wpkh': 20,
    'p2wsh': 32,
    'p2tr': 32,
    'p2a': 2,
}


class BitviewError(Exception):
    """A failed request: the HTTP status and the server's error code and message, when it sent them."""

    def __init__(self, message: str, status: Optional[int] = None, code: Optional[ErrorCode] = None):
        super().__init__(message)
        self.status = status
        self.code = code


def _response_error(status: int, data: bytes, url: str) -> BitviewError:
    """The server's error body as a BitviewError; a body this client can't read is named by its
    status and URL, and a redirect is one of these: the client follows none."""
    text = data.decode(errors="replace")
    try:
        detail = json.loads(text).get("error")
    except (ValueError, AttributeError):
        detail = None
    if not isinstance(detail, dict):
        detail = {}
    message = detail.get("message")
    return BitviewError(
        message if isinstance(message, str) else f"HTTP {status} from {url}",
        status,
        detail.get("code"),
    )


def _json(status: int, data: bytes, path: str, or_none: bool = False) -> Any:
    """The decoded JSON. A 204 (no content) raises, or reads as `None` if `or_none`."""
    if status != 204:
        return json.loads(data)
    if or_none:
        return None
    raise BitviewError(f"{path}: 204, no content", status)


def _segment(value: Any) -> str:
    """A path segment, percent-encoded so `/`, `?` or `#` in a value stay inside it."""
    return quote(str(value), safe='')


# How long a server that is gone is passed over: a misconfigured `bitview-origin` costs at most one
# retried request per period, and a restarted server is taken back after it.
_REFUSE_SECONDS = 600.0


class BitviewClientBase:
    """When several servers answer one URL, each names itself in `bitview-origin` on what no cache
    keeps and the requests after go to it, so what one server minted (a diff's `since`) stays with
    it. A success a cache keeps (`immutable`), or whatever a named answer says, 5xx included, is
    the server's own and goes to the caller; a server that fails to answer (network, timeout) or
    answers anything else without the header is gone: it is passed over and a GET goes through the
    configured URL again. A POST is never sent twice."""

    def __init__(self, base_url: str, timeout: float = 30.0):
        self._base = base_url.rstrip('/')
        self._timeout = timeout
        self._pinned: Optional[str] = None
        self._refused: Dict[str, float] = {}
        self._conn: Optional[Union[HTTPSConnection, HTTPConnection]] = None
        self._conn_server: Optional[str] = None

    def _exchange(
        self,
        server: str,
        method: str,
        path: str,
        body: Optional[str],
        content_type: Optional[str],
    ) -> Tuple[int, bytes, Optional[str], bool]:
        """One request to `server`: its status, body, the server it names and whether a cache
        keeps it. A failed exchange closes the connection, which `http.client`
        would otherwise leave mid-request for every later call. A GET goes on the kept connection;
        one the server has since closed fails without the server being down, so that failure (the
        peer's reset or close) is retried once on a fresh connection. A POST takes a fresh
        connection: the same failure there may come after the server got it, so it isn't resent."""
        parsed = urlparse(server)
        headers = {"Accept-Encoding": "gzip"}
        if content_type:
            headers["Content-Type"] = content_type
        while True:
            reused = method == "GET" and self._conn is not None and self._conn_server == server
            try:
                if not reused:
                    self.close()
                    kind = HTTPSConnection if parsed.scheme == 'https' else HTTPConnection
                    self._conn = kind(parsed.netloc, timeout=self._timeout)
                    self._conn_server = server
                self._conn.request(method, parsed.path + path, body=body, headers=headers)
                res = self._conn.getresponse()
                data = res.read()
                if res.getheader("Content-Encoding") == "gzip":
                    data = gzip.decompress(data)
                policy = res.getheader("CDN-Cache-Control") or res.getheader("Cache-Control") or ""
                return res.status, data, res.getheader("bitview-origin"), "immutable" in policy
            except (HTTPException, OSError) as e:
                self.close()
                if not (reused and isinstance(e, (ConnectionResetError, BrokenPipeError))):
                    raise BitviewError(str(e)) from e

    def _request(
        self,
        method: str,
        path: str,
        body: Optional[str] = None,
        content_type: Optional[str] = None,
    ) -> Tuple[int, bytes]:
        """`path` from the pinned server, else the configured URL; any answer but a 2xx raises."""
        pinned = self._pinned
        server = pinned or self._base
        failure = None
        try:
            status, data, origin, kept = self._exchange(server, method, path, body, content_type)
        except BitviewError as e:
            if not pinned:
                raise
            failure = e
        ok = not failure and 200 <= status < 300
        if pinned and (failure or not (origin or (ok and kept))):
            self._refused[pinned] = monotonic() + _REFUSE_SECONDS
            self._pinned = None
            if method == "GET":
                return self._request(method, path, body, content_type)
            if failure:
                raise failure
        # A name a cache kept may be of a server that has since left.
        self._follow(None if kept else origin)
        if not ok:
            raise _response_error(status, data, server + path)
        return status, data

    def _follow(self, origin: Optional[str]) -> None:
        """Pin the server an answer names, unless it's the configured URL or refused."""
        origin = origin.rstrip('/') if origin else None
        if not origin or not origin.startswith(("https://", "http://")):
            return
        if origin == self._base:
            self._pinned = None
        elif self._refused.get(origin, 0.0) <= monotonic():
            self._pinned = origin

    def get(self, path: str) -> bytes:
        return self._request("GET", path)[1]

    def get_json(self, path: str) -> Any:
        return _json(*self._request("GET", path), path)

    def get_json_or_none(self, path: str) -> Any:
        """`get_json` reading a 204 (no content) as `None`."""
        return _json(*self._request("GET", path), path, or_none=True)

    def get_text(self, path: str) -> str:
        return self.get(path).decode()

    def post(self, path: str, body: str = "", content_type: Optional[str] = None) -> bytes:
        return self._request("POST", path, body, content_type)[1]

    def post_json(self, path: str, body: str = "", content_type: Optional[str] = None) -> Any:
        return _json(*self._request("POST", path, body, content_type), path)

    def post_text(self, path: str, body: str = "", content_type: Optional[str] = None) -> str:
        return self.post(path, body, content_type).decode()

    def close(self) -> None:
        if self._conn:
            self._conn.close()
            self._conn = None
            self._conn_server = None

    def __enter__(self) -> BitviewClientBase:
        return self

    def __exit__(self, exc_type: Optional[type], exc_val: Optional[BaseException], exc_tb: Optional[Any]) -> None:
        self.close()


_MASK_64 = (1 << 64) - 1
# RapidHash v3's secrets 1 and 2: the only ones payloads of at most 65 bytes reach.
_RAPIDHASH_SECRET_1 = 0x8bb84b93962eacc9
_RAPIDHASH_SECRET_2 = 0x4b33a62ed433d4a3


def _u64(value: int) -> int:
    return value & _MASK_64


def _rapid_mix(left: int, right: int) -> int:
    result = _u64(left) * _u64(right)
    return _u64(result) ^ _u64(result >> 64)


def _rapid_mum(left: int, right: int) -> Tuple[int, int]:
    result = _u64(left) * _u64(right)
    return _u64(result), _u64(result >> 64)


def _rapid_hash_seed(seed: int) -> int:
    return _u64(seed ^ _rapid_mix(seed ^ _RAPIDHASH_SECRET_2, _RAPIDHASH_SECRET_1))


_RAPIDHASH_SEED = _rapid_hash_seed(0)


def _read_u32(data: bytes, offset: int) -> int:
    return int.from_bytes(data[offset:offset + 4], "little")


def _read_u64(data: bytes, offset: int) -> int:
    return int.from_bytes(data[offset:offset + 8], "little")


def _rapid_hash_v3(payload: Union[bytes, bytearray, memoryview]) -> int:
    data = bytes(payload)
    length = len(data)
    if length == 0:
        raise ValueError("Expected a non-empty address payload")
    if length > 65:
        raise ValueError("Expected at most 65 address payload bytes")

    seed = _RAPIDHASH_SEED
    a = 0
    b = 0

    if length <= 16:
        if length >= 4:
            seed ^= length
            if length >= 8:
                a ^= _read_u64(data, 0)
                b ^= _read_u64(data, length - 8)
            else:
                a ^= _read_u32(data, 0)
                b ^= _read_u32(data, length - 4)
        else:
            a ^= (data[0] << 45) | data[length - 1]
            b ^= data[length >> 1]
        remainder = length
    else:
        seed = _rapid_mix(_read_u64(data, 0) ^ _RAPIDHASH_SECRET_2, _read_u64(data, 8) ^ seed)
        if length > 32:
            seed = _rapid_mix(_read_u64(data, 16) ^ _RAPIDHASH_SECRET_2, _read_u64(data, 24) ^ seed)
            if length > 48:
                seed = _rapid_mix(_read_u64(data, 32) ^ _RAPIDHASH_SECRET_1, _read_u64(data, 40) ^ seed)
                if length > 64:
                    seed = _rapid_mix(_read_u64(data, 48) ^ _RAPIDHASH_SECRET_1, _read_u64(data, 56) ^ seed)
        remainder = length
        a ^= _read_u64(data, length - 16) ^ remainder
        b ^= _read_u64(data, length - 8)

    a ^= _RAPIDHASH_SECRET_1
    b ^= seed
    a, b = _rapid_mum(a, b)
    return _rapid_mix(a ^ 0xaaaaaaaaaaaaaaaa, b ^ _RAPIDHASH_SECRET_1 ^ remainder)


def _validate_hash_prefix_nibbles(nibbles: int) -> None:
    if isinstance(nibbles, bool) or not isinstance(nibbles, int) or nibbles < 1 or nibbles > 16:
        raise ValueError("Expected hash-prefix length from 1 to 16 hex nibbles")


def _validate_address_payload_for_type(address_type: AddressOutputType, payload: Union[bytes, bytearray, memoryview]) -> None:
    length = len(bytes(payload))
    expected = _ADDRESS_PAYLOAD_LENGTHS.get(address_type)
    if expected is None:
        raise ValueError(f"Unsupported address type for address payload hash-prefix: {address_type}")
    if length != expected:
        raise ValueError(f"Expected {address_type} address payload length {expected} bytes")


def address_payload_hash_prefix(payload: Union[bytes, bytearray, memoryview], nibbles: int) -> str:
    """Compute the RapidHash v3 hash-prefix used by `/api/address/hash-prefix/{address_type}/{prefix}`."""
    _validate_hash_prefix_nibbles(nibbles)
    return f"{_rapid_hash_v3(payload):016x}"[:nibbles]


# Date conversion, mirroring the server's indexes (`_CALENDARS`): UTC, from 2009-01-01
_EPOCH = datetime(2009, 1, 1, tzinfo=timezone.utc)
_EPOCH_DATE = _EPOCH.date()


def _calendar(index: str) -> Tuple[str, int, int]:
    calendar = _CALENDARS.get(index)
    if calendar is None:
        raise ValueError(f"{index} is not a date-based index")
    return calendar


def _index_to_date(index: str, i: int) -> Union[date, datetime]:
    """The start of bucket `i`: a UTC datetime for sub-daily indexes, a date otherwise. Raises
    ValueError for an index without a date calendar."""
    unit, size, phase = _calendar(index)
    if unit == 'second':
        return _EPOCH + timedelta(seconds=i * size)
    if unit == 'day':
        return _EPOCH_DATE + timedelta(days=i * size - phase)
    months = i * size - phase if i else 0
    return date(2009 + months // 12, months % 12 + 1, 1)


def _date_to_index(index: str, d: Union[date, datetime]) -> int:
    """Returns the floor index (latest index whose date is <= the given date).
    For sub-day indexes (minute*, hour*), a plain date is treated as midnight UTC.
    Raises ValueError for dates before the index's first date (2009-01-01; day3's is 2008-12-31, week1's 2008-12-29).
    """
    unit, size, phase = _calendar(index)
    if unit == 'second':
        if isinstance(d, datetime):
            dt = d if d.tzinfo else d.replace(tzinfo=timezone.utc)
        else:
            dt = datetime(d.year, d.month, d.day, tzinfo=timezone.utc)
        if dt < _EPOCH:
            raise ValueError("date is before the first index (2009-01-01)")
        return int((dt - _EPOCH).total_seconds()) // size
    if isinstance(d, datetime):
        d = (d.astimezone(timezone.utc) if d.tzinfo else d).date()
    first = _index_to_date(index, 0)
    if d < first:
        raise ValueError(f"date is before the first {index} date ({first})")
    if unit == 'day':
        return ((d - _EPOCH_DATE).days + phase) // size
    return ((d.year - 2009) * 12 + d.month - 1 + phase) // size


@dataclass
class SeriesData(Generic[T]):
    """Always int-indexed; a value is None where it is missing or undefined."""
    version: int
    index: Index
    type: str
    start: int
    end: int
    data: List[T]

    @property
    def is_date_based(self) -> bool:
        return self.index in _CALENDARS

    def indexes(self) -> List[int]:
        return list(range(self.start, self.end))

    def keys(self) -> List[int]:
        """Alias for indexes()."""
        return self.indexes()

    def items(self) -> List[Tuple[int, T]]:
        return list(zip(range(self.start, self.end), self.data))

    def to_dict(self) -> Dict[int, T]:
        return dict(zip(range(self.start, self.end), self.data))

    def __iter__(self) -> Iterator[Tuple[int, T]]:
        return zip(range(self.start, self.end), self.data)

    def __len__(self) -> int:
        return len(self.data)

    def to_polars(self) -> pl.DataFrame:
        """Convert to Polars DataFrame with 'index' and 'value' columns."""
        try:
            import polars as pl  # type: ignore[import-not-found]
        except ImportError:
            raise ImportError("polars is required: pip install polars")
        return pl.DataFrame({"index": self.indexes(), "value": self.data})

    def to_pandas(self) -> pd.DataFrame:
        """Convert to Pandas DataFrame with 'index' and 'value' columns."""
        try:
            import pandas as pd  # type: ignore[import-not-found]
        except ImportError:
            raise ImportError("pandas is required: pip install pandas")
        return pd.DataFrame({"index": self.indexes(), "value": self.data})


@dataclass
class DateSeriesData(SeriesData[T]):
    def dates(self) -> List[Union[date, datetime]]:
        """Get dates for the index range. Returns datetime for sub-daily indexes, date for daily+."""
        return [_index_to_date(self.index, i) for i in range(self.start, self.end)]

    def date_items(self) -> List[Tuple[Union[date, datetime], T]]:
        return list(zip(self.dates(), self.data))

    def to_date_dict(self) -> Dict[Union[date, datetime], T]:
        return dict(zip(self.dates(), self.data))

    def to_polars(self, with_dates: bool = True) -> pl.DataFrame:
        """Columns 'date' and 'value', or 'index' and 'value' with with_dates=False."""
        try:
            import polars as pl  # type: ignore[import-not-found]
        except ImportError:
            raise ImportError("polars is required: pip install polars")
        if with_dates:
            return pl.DataFrame({"date": self.dates(), "value": self.data})
        return pl.DataFrame({"index": self.indexes(), "value": self.data})

    def to_pandas(self, with_dates: bool = True) -> pd.DataFrame:
        """Columns 'date' and 'value', or 'index' and 'value' with with_dates=False."""
        try:
            import pandas as pd  # type: ignore[import-not-found]
        except ImportError:
            raise ImportError("pandas is required: pip install pandas")
        if with_dates:
            return pd.DataFrame({"date": self.dates(), "value": self.data})
        return pd.DataFrame({"index": self.indexes(), "value": self.data})


AnySeriesData = SeriesData[Any]
AnyDateSeriesData = DateSeriesData[Any]


def _read_series(cls: type, raw: Dict[str, Any]) -> Any:
    """`cls` from an answer's own fields: one the server adds is left out, one it drops is None."""
    return cls(**{field.name: raw.get(field.name) for field in fields(cls)})


def _series_data(raw: Dict[str, Any]) -> AnySeriesData:
    """Series data with its helpers (and dates, for a date-based index)."""
    return _read_series(DateSeriesData if raw['index'] in _CALENDARS else SeriesData, raw)


def _contiguous(key: slice) -> slice:
    """Series slices select a contiguous range: a step is rejected, not ignored."""
    if key.step not in (None, 1):
        raise ValueError("series slices do not support a step")
    return key


class _EndpointConfig:
    client: BitviewClient
    name: str
    index: Index
    start: Optional[int]
    end: Optional[int]
    limit: Optional[int]

    def __init__(self, client: BitviewClient, name: str, index: Index,
                 start: Optional[int] = None, end: Optional[int] = None,
                 limit: Optional[int] = None):
        self.client = client
        self.name = name
        self.index = index
        self.start = start
        self.end = end
        self.limit = limit

    def path(self) -> str:
        return f"/api/series/{_segment(self.name)}/{self.index}"

    def _build_path(self, format: Optional[str] = None) -> str:
        params: List[Tuple[str, Any]] = []
        if self.start is not None:
            params.append(("start", self.start))
        if self.end is not None:
            params.append(("end", self.end))
        if self.limit is not None:
            params.append(("limit", self.limit))
        if format is not None:
            params.append(("format", format))
        query = urlencode(params)
        path = self.path()
        return f"{path}?{query}" if query else path

    def _new(self, start: Optional[int] = None, end: Optional[int] = None,
             limit: Optional[int] = None) -> _EndpointConfig:
        """Counted selections pass `limit`: the server ends them after resolving a negative start."""
        return _EndpointConfig(self.client, self.name, self.index, start, end, limit)

    def get_series(self) -> SeriesData[Any]:
        return _read_series(SeriesData, self.client.get_json(self._build_path()))

    def get_date_series(self) -> DateSeriesData[Any]:
        return _read_series(DateSeriesData, self.client.get_json(self._build_path()))

    def get_csv(self) -> str:
        return self.client.get_text(self._build_path(format='csv'))

    def get_len(self) -> int:
        return self.client.get_series_len(self.name, self.index)

    def get_version(self) -> Version:
        return self.client.get_series_version(self.name, self.index)


class RangeBuilder(Generic[T]):
    """Builder with a selection (one item or a range) specified."""

    def __init__(self, config: _EndpointConfig):
        self._config = config

    def fetch(self) -> SeriesData[T]:
        return self._config.get_series()

    def fetch_csv(self) -> str:
        return self._config.get_csv()


class SkippedBuilder(RangeBuilder[T]):
    """After skip(n): take() sets a count; fetch() reads from the skipped position to the end."""

    def take(self, n: int) -> RangeBuilder[T]:
        return RangeBuilder(self._config._new(self._config.start, limit=n))


class DateRangeBuilder(RangeBuilder[T]):
    def fetch(self) -> DateSeriesData[T]:
        return self._config.get_date_series()


class DateSkippedBuilder(SkippedBuilder[T]):
    def take(self, n: int) -> DateRangeBuilder[T]:
        return DateRangeBuilder(self._config._new(self._config.start, limit=n))
    def fetch(self) -> DateSeriesData[T]:
        return self._config.get_date_series()


class SeriesEndpoint(Generic[T]):
    """Builder for series endpoint queries with int-based indexing.

    Examples:
        data = endpoint.fetch()
        data = endpoint[5].fetch()
        data = endpoint[:10].fetch()
        data = endpoint.head(20).fetch()
        data = endpoint.skip(100).take(10).fetch()
    """

    def __init__(self, client: BitviewClient, name: str, index: Index):
        self._config = _EndpointConfig(client, name, index)

    def __getitem__(self, key: Union[int, slice]) -> RangeBuilder[T]:
        if isinstance(key, int):
            return RangeBuilder(self._config._new(key, limit=1))
        key = _contiguous(key)
        return RangeBuilder(self._config._new(key.start, key.stop))

    def head(self, n: int = 10) -> RangeBuilder[T]:
        return RangeBuilder(self._config._new(end=n))

    def tail(self, n: int = 10) -> RangeBuilder[T]:
        return RangeBuilder(self._config._new(end=0) if n == 0 else self._config._new(start=-n))

    def skip(self, n: int) -> SkippedBuilder[T]:
        return SkippedBuilder(self._config._new(start=n))

    def fetch(self) -> SeriesData[T]:
        """Fetch all data."""
        return self._config.get_series()

    def fetch_csv(self) -> str:
        """Fetch all data as CSV."""
        return self._config.get_csv()

    def len(self) -> int:
        """Total number of data points for this series."""
        return self._config.get_len()

    def version(self) -> Version:
        return self._config.get_version()

    def path(self) -> str:
        return self._config.path()


class DateSeriesEndpoint(SeriesEndpoint[T]):
    """Builder for series endpoint queries with date-based indexing.

    Accepts dates in __getitem__ and returns DateSeriesData from fetch().

    Examples:
        data = endpoint[date(2020, 1, 1)].fetch()
        data = endpoint[date(2020, 1, 1):date(2023, 1, 1)].fetch()
    """

    def __getitem__(self, key: Union[int, slice, date, datetime]) -> DateRangeBuilder[T]:
        if isinstance(key, (date, datetime)):
            idx = _date_to_index(self._config.index, key)
            return DateRangeBuilder(self._config._new(idx, limit=1))
        if isinstance(key, int):
            return DateRangeBuilder(self._config._new(key, limit=1))
        key = _contiguous(key)
        start, stop = key.start, key.stop
        if isinstance(start, (date, datetime)):
            start = _date_to_index(self._config.index, start)
        if isinstance(stop, (date, datetime)):
            stop = _date_to_index(self._config.index, stop)
        return DateRangeBuilder(self._config._new(start, stop))

    def head(self, n: int = 10) -> DateRangeBuilder[T]:
        return DateRangeBuilder(self._config._new(end=n))

    def tail(self, n: int = 10) -> DateRangeBuilder[T]:
        return DateRangeBuilder(self._config._new(end=0) if n == 0 else self._config._new(start=-n))

    def skip(self, n: int) -> DateSkippedBuilder[T]:
        return DateSkippedBuilder(self._config._new(start=n))

    def fetch(self) -> DateSeriesData[T]:
        """Fetch all data."""
        return self._config.get_date_series()


AnySeriesEndpoint = SeriesEndpoint[Any]
AnyDateSeriesEndpoint = DateSeriesEndpoint[Any]


class SeriesPattern(Protocol[T]):
    @property
    def name(self) -> str:
        ...

    def indexes(self) -> List[str]:
        ...

    def get(self, index: Index) -> Optional[SeriesEndpoint[T]]:
        """Get an endpoint builder for a specific index, if supported."""
        ...


_i1 = ('minute10', 'minute30', 'hour1', 'hour4', 'hour12', 'day1', 'day3', 'week1', 'month1', 'month3', 'month6', 'year1', 'year10', 'halving_epoch', 'difficulty_epoch', 'height')
_i2 = ('minute10', 'minute30', 'hour1', 'hour4', 'hour12', 'day1', 'day3', 'week1', 'month1', 'month3', 'month6', 'year1', 'year10', 'halving_epoch', 'difficulty_epoch', 'height')
_i3 = ('minute10', 'minute30', 'hour1', 'hour4', 'hour12', 'day1', 'day3', 'week1', 'month1', 'month3', 'month6', 'year1', 'year10', 'halving_epoch', 'difficulty_epoch')
_i4 = ('minute10', 'minute30', 'hour1', 'hour4', 'hour12', 'day1', 'day3', 'week1', 'month1', 'month3', 'month6', 'year1', 'year10', 'halving_epoch', 'difficulty_epoch')
_i5 = ('minute10',)
_i6 = ('minute30',)
_i7 = ('hour1',)
_i8 = ('hour4',)
_i9 = ('hour12',)
_i10 = ('day1',)
_i11 = ('day3',)
_i12 = ('week1',)
_i13 = ('month1',)
_i14 = ('month3',)
_i15 = ('month6',)
_i16 = ('year1',)
_i17 = ('year10',)
_i18 = ('halving_epoch',)
_i19 = ('difficulty_epoch',)
_i20 = ('height',)
_i21 = ('height',)
_i22 = ('tx_index',)
_i23 = ('txin_index',)
_i24 = ('txin_index',)
_i25 = ('txout_index',)
_i26 = ('txout_index',)
_i27 = ('empty_script_output_index',)
_i28 = ('op_return_output_index',)
_i29 = ('p2a_address_index',)
_i30 = ('p2ms_output_index',)
_i31 = ('p2pk33_address_index',)
_i32 = ('p2pk65_address_index',)
_i33 = ('p2pkh_address_index',)
_i34 = ('p2sh_address_index',)
_i35 = ('p2tr_address_index',)
_i36 = ('p2wpkh_address_index',)
_i37 = ('p2wsh_address_index',)
_i38 = ('unknown_script_output_index',)

def _endpoint(c: BitviewClient, n: str, i: Index) -> Union[SeriesEndpoint[Any], DateSeriesEndpoint[Any]]:
    """The endpoint for any index: with date helpers for a date-based one."""
    return DateSeriesEndpoint(c, n, i) if i in _CALENDARS else SeriesEndpoint(c, n, i)

class _SeriesPattern1By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def minute10(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'minute10')
    def minute30(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'minute30')
    def hour1(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'hour1')
    def hour4(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'hour4')
    def hour12(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'hour12')
    def day1(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'day1')
    def day3(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'day3')
    def week1(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'week1')
    def month1(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'month1')
    def month3(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'month3')
    def month6(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'month6')
    def year1(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'year1')
    def year10(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'year10')
    def halving_epoch(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'halving_epoch')
    def difficulty_epoch(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'difficulty_epoch')
    def height(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'height')

class SeriesPattern1(Generic[T]):
    by: _SeriesPattern1By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern1By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i1)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[Optional[T]], DateSeriesEndpoint[Optional[T]]]]: return _endpoint(self.by._c, self._n, index) if index in _i1 else None

class _SeriesPattern2By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def minute10(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'minute10')
    def minute30(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'minute30')
    def hour1(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'hour1')
    def hour4(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'hour4')
    def hour12(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'hour12')
    def day1(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'day1')
    def day3(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'day3')
    def week1(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'week1')
    def month1(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'month1')
    def month3(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'month3')
    def month6(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'month6')
    def year1(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'year1')
    def year10(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'year10')
    def halving_epoch(self) -> SeriesEndpoint[Optional[T]]: return SeriesEndpoint(self._c, self._n, 'halving_epoch')
    def difficulty_epoch(self) -> SeriesEndpoint[Optional[T]]: return SeriesEndpoint(self._c, self._n, 'difficulty_epoch')
    def height(self) -> SeriesEndpoint[Optional[T]]: return SeriesEndpoint(self._c, self._n, 'height')

class SeriesPattern2(Generic[T]):
    by: _SeriesPattern2By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern2By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i2)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[Optional[T]], DateSeriesEndpoint[Optional[T]]]]: return _endpoint(self.by._c, self._n, index) if index in _i2 else None

class _SeriesPattern3By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def minute10(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'minute10')
    def minute30(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'minute30')
    def hour1(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'hour1')
    def hour4(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'hour4')
    def hour12(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'hour12')
    def day1(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'day1')
    def day3(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'day3')
    def week1(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'week1')
    def month1(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'month1')
    def month3(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'month3')
    def month6(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'month6')
    def year1(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'year1')
    def year10(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'year10')
    def halving_epoch(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'halving_epoch')
    def difficulty_epoch(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'difficulty_epoch')

class SeriesPattern3(Generic[T]):
    by: _SeriesPattern3By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern3By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i3)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i3 else None

class _SeriesPattern4By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def minute10(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'minute10')
    def minute30(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'minute30')
    def hour1(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'hour1')
    def hour4(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'hour4')
    def hour12(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'hour12')
    def day1(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'day1')
    def day3(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'day3')
    def week1(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'week1')
    def month1(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'month1')
    def month3(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'month3')
    def month6(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'month6')
    def year1(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'year1')
    def year10(self) -> DateSeriesEndpoint[Optional[T]]: return DateSeriesEndpoint(self._c, self._n, 'year10')
    def halving_epoch(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'halving_epoch')
    def difficulty_epoch(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'difficulty_epoch')

class SeriesPattern4(Generic[T]):
    by: _SeriesPattern4By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern4By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i4)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[Optional[T]], DateSeriesEndpoint[Optional[T]]]]: return _endpoint(self.by._c, self._n, index) if index in _i4 else None

class _SeriesPattern5By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def minute10(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'minute10')

class SeriesPattern5(Generic[T]):
    by: _SeriesPattern5By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern5By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i5)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i5 else None

class _SeriesPattern6By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def minute30(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'minute30')

class SeriesPattern6(Generic[T]):
    by: _SeriesPattern6By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern6By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i6)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i6 else None

class _SeriesPattern7By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def hour1(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'hour1')

class SeriesPattern7(Generic[T]):
    by: _SeriesPattern7By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern7By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i7)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i7 else None

class _SeriesPattern8By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def hour4(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'hour4')

class SeriesPattern8(Generic[T]):
    by: _SeriesPattern8By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern8By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i8)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i8 else None

class _SeriesPattern9By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def hour12(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'hour12')

class SeriesPattern9(Generic[T]):
    by: _SeriesPattern9By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern9By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i9)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i9 else None

class _SeriesPattern10By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def day1(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'day1')

class SeriesPattern10(Generic[T]):
    by: _SeriesPattern10By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern10By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i10)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i10 else None

class _SeriesPattern11By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def day3(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'day3')

class SeriesPattern11(Generic[T]):
    by: _SeriesPattern11By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern11By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i11)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i11 else None

class _SeriesPattern12By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def week1(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'week1')

class SeriesPattern12(Generic[T]):
    by: _SeriesPattern12By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern12By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i12)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i12 else None

class _SeriesPattern13By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def month1(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'month1')

class SeriesPattern13(Generic[T]):
    by: _SeriesPattern13By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern13By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i13)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i13 else None

class _SeriesPattern14By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def month3(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'month3')

class SeriesPattern14(Generic[T]):
    by: _SeriesPattern14By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern14By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i14)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i14 else None

class _SeriesPattern15By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def month6(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'month6')

class SeriesPattern15(Generic[T]):
    by: _SeriesPattern15By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern15By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i15)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i15 else None

class _SeriesPattern16By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def year1(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'year1')

class SeriesPattern16(Generic[T]):
    by: _SeriesPattern16By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern16By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i16)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i16 else None

class _SeriesPattern17By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def year10(self) -> DateSeriesEndpoint[T]: return DateSeriesEndpoint(self._c, self._n, 'year10')

class SeriesPattern17(Generic[T]):
    by: _SeriesPattern17By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern17By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i17)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i17 else None

class _SeriesPattern18By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def halving_epoch(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'halving_epoch')

class SeriesPattern18(Generic[T]):
    by: _SeriesPattern18By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern18By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i18)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i18 else None

class _SeriesPattern19By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def difficulty_epoch(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'difficulty_epoch')

class SeriesPattern19(Generic[T]):
    by: _SeriesPattern19By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern19By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i19)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i19 else None

class _SeriesPattern20By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def height(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'height')

class SeriesPattern20(Generic[T]):
    by: _SeriesPattern20By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern20By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i20)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i20 else None

class _SeriesPattern21By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def height(self) -> SeriesEndpoint[Optional[T]]: return SeriesEndpoint(self._c, self._n, 'height')

class SeriesPattern21(Generic[T]):
    by: _SeriesPattern21By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern21By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i21)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[Optional[T]], DateSeriesEndpoint[Optional[T]]]]: return _endpoint(self.by._c, self._n, index) if index in _i21 else None

class _SeriesPattern22By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def tx_index(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'tx_index')

class SeriesPattern22(Generic[T]):
    by: _SeriesPattern22By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern22By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i22)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i22 else None

class _SeriesPattern23By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def txin_index(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'txin_index')

class SeriesPattern23(Generic[T]):
    by: _SeriesPattern23By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern23By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i23)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i23 else None

class _SeriesPattern24By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def txin_index(self) -> SeriesEndpoint[Optional[T]]: return SeriesEndpoint(self._c, self._n, 'txin_index')

class SeriesPattern24(Generic[T]):
    by: _SeriesPattern24By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern24By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i24)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[Optional[T]], DateSeriesEndpoint[Optional[T]]]]: return _endpoint(self.by._c, self._n, index) if index in _i24 else None

class _SeriesPattern25By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def txout_index(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'txout_index')

class SeriesPattern25(Generic[T]):
    by: _SeriesPattern25By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern25By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i25)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i25 else None

class _SeriesPattern26By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def txout_index(self) -> SeriesEndpoint[Optional[T]]: return SeriesEndpoint(self._c, self._n, 'txout_index')

class SeriesPattern26(Generic[T]):
    by: _SeriesPattern26By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern26By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i26)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[Optional[T]], DateSeriesEndpoint[Optional[T]]]]: return _endpoint(self.by._c, self._n, index) if index in _i26 else None

class _SeriesPattern27By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def empty_script_output_index(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'empty_script_output_index')

class SeriesPattern27(Generic[T]):
    by: _SeriesPattern27By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern27By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i27)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i27 else None

class _SeriesPattern28By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def op_return_output_index(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'op_return_output_index')

class SeriesPattern28(Generic[T]):
    by: _SeriesPattern28By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern28By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i28)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i28 else None

class _SeriesPattern29By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def p2a_address_index(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'p2a_address_index')

class SeriesPattern29(Generic[T]):
    by: _SeriesPattern29By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern29By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i29)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i29 else None

class _SeriesPattern30By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def p2ms_output_index(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'p2ms_output_index')

class SeriesPattern30(Generic[T]):
    by: _SeriesPattern30By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern30By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i30)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i30 else None

class _SeriesPattern31By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def p2pk33_address_index(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'p2pk33_address_index')

class SeriesPattern31(Generic[T]):
    by: _SeriesPattern31By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern31By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i31)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i31 else None

class _SeriesPattern32By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def p2pk65_address_index(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'p2pk65_address_index')

class SeriesPattern32(Generic[T]):
    by: _SeriesPattern32By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern32By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i32)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i32 else None

class _SeriesPattern33By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def p2pkh_address_index(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'p2pkh_address_index')

class SeriesPattern33(Generic[T]):
    by: _SeriesPattern33By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern33By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i33)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i33 else None

class _SeriesPattern34By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def p2sh_address_index(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'p2sh_address_index')

class SeriesPattern34(Generic[T]):
    by: _SeriesPattern34By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern34By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i34)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i34 else None

class _SeriesPattern35By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def p2tr_address_index(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'p2tr_address_index')

class SeriesPattern35(Generic[T]):
    by: _SeriesPattern35By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern35By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i35)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i35 else None

class _SeriesPattern36By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def p2wpkh_address_index(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'p2wpkh_address_index')

class SeriesPattern36(Generic[T]):
    by: _SeriesPattern36By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern36By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i36)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i36 else None

class _SeriesPattern37By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def p2wsh_address_index(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'p2wsh_address_index')

class SeriesPattern37(Generic[T]):
    by: _SeriesPattern37By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern37By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i37)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i37 else None

class _SeriesPattern38By(Generic[T]):
    def __init__(self, c: BitviewClient, n: str): self._c, self._n = c, n
    def unknown_script_output_index(self) -> SeriesEndpoint[T]: return SeriesEndpoint(self._c, self._n, 'unknown_script_output_index')

class SeriesPattern38(Generic[T]):
    by: _SeriesPattern38By[T]
    def __init__(self, c: BitviewClient, n: str): self._n, self.by = n, _SeriesPattern38By(c, n)
    @property
    def name(self) -> str: return self._n
    def indexes(self) -> List[str]: return list(_i38)
    def get(self, index: Index) -> Optional[Union[SeriesEndpoint[T], DateSeriesEndpoint[T]]]: return _endpoint(self.by._c, self._n, index) if index in _i38 else None

class _Child:
    """A series-tree child, materialized on first access. Its series name (a leaf) or base (a node)
    is the template with `*` replaced by the parent's base, dropping the joining `_` when the base
    is empty. It is made from (client, name) by an accessor or node class, by the index of one of
    the parent's builders, or by a tuple applying a node class to builders."""

    def __init__(self, make: Any, template: str, deprecated: Optional[str]):
        self._make, self._template, self._deprecated = make, template, deprecated

    def __set_name__(self, owner: type, key: str) -> None:
        self._key = key

    def __get__(self, node: Any, owner: Any = None) -> Any:
        if node is None:
            return self
        if self._deprecated:
            warnings.warn(f'{type(node).__name__}.{self._key} is deprecated. {self._deprecated}',
                          DeprecationWarning, stacklevel=2)
        base = node._b
        if base:
            name = self._template.replace('*', base)
        else:
            name = re.sub(r'^\*_|_?\*', '', self._template, count=1)
        value = _builder(node, self._make)(node._c, name)
        node.__dict__[self._key] = value
        return value


def _builder(node: _Node, make: Any) -> Callable[[BitviewClient, str], Any]:
    if isinstance(make, int):
        return node._f[make]
    if isinstance(make, tuple):
        cls, *args = make
        builders = [_builder(node, arg) for arg in args]
        return lambda c, b: cls(c, b, *builders)
    return make


def _at(make: Any, template: str, deprecated: Optional[str] = None) -> Any:
    """A `_Child`, typed `Any` so that each child's annotation can name its type. A deprecated one,
    kept at its released place, warns on access with where its series are now."""
    return _Child(make, template, deprecated)


class _Node:
    """A series-tree node over base `_b`, built with one builder per shape parameter."""

    def __init__(self, c: BitviewClient, b: str, *f: Callable[[BitviewClient, str], Any]):
        self._c, self._b, self._f = c, b, f

A = TypeVar('A')
B = TypeVar('B')
C = TypeVar('C')
D = TypeVar('D')
E = TypeVar('E')
F = TypeVar('F')
G = TypeVar('G')
H = TypeVar('H')

class Awake(_Node):
    index: SeriesPattern10[Optional[Float]] = _at(SeriesPattern10, '*_index')
    short_term_cloud_position: SeriesPattern10[Optional[Float]] = _at(SeriesPattern10, '*_short_term_cloud_position')
    long_term_cloud_position: SeriesPattern10[Optional[Float]] = _at(SeriesPattern10, '*_long_term_cloud_position')
    mood: SeriesPattern10[Optional[Mood]] = _at(SeriesPattern10, '*_mood')
    extreme: SeriesPattern10[Optional[Flag]] = _at(SeriesPattern10, '*_extreme')
    mood_days: SeriesPattern10[Optional[Days]] = _at(SeriesPattern10, '*_mood_days')


class PendulumSeries(_Node):
    index: SeriesPattern10[Optional[Float]] = _at(SeriesPattern10, '*_index')
    short_term_cloud_position: SeriesPattern10[Optional[Float]] = _at(SeriesPattern10, '*_short_term_cloud_position')
    long_term_cloud_position: SeriesPattern10[Optional[Float]] = _at(SeriesPattern10, '*_long_term_cloud_position')
    short_term_cloud_low_price: SeriesPattern10[Optional[Dollars]] = _at(SeriesPattern10, '*_short_term_cloud_low_price')
    short_term_cloud_high_price: SeriesPattern10[Optional[Dollars]] = _at(SeriesPattern10, '*_short_term_cloud_high_price')
    long_term_cloud_low_price: SeriesPattern10[Optional[Dollars]] = _at(SeriesPattern10, '*_long_term_cloud_low_price')
    long_term_cloud_high_price: SeriesPattern10[Optional[Dollars]] = _at(SeriesPattern10, '*_long_term_cloud_high_price')
    mood: SeriesPattern10[Optional[Mood]] = _at(SeriesPattern10, '*_mood')
    extreme: SeriesPattern10[Optional[Flag]] = _at(SeriesPattern10, '*_extreme')
    extreme_low_price: SeriesPattern10[Optional[Dollars]] = _at(SeriesPattern10, '*_extreme_low_price')
    extreme_high_price: SeriesPattern10[Optional[Dollars]] = _at(SeriesPattern10, '*_extreme_high_price')
    index_at_extreme_low: SeriesPattern10[Optional[Float]] = _at(SeriesPattern10, '*_index_at_extreme_low')
    index_at_extreme_high: SeriesPattern10[Optional[Float]] = _at(SeriesPattern10, '*_index_at_extreme_high')
    mood_days: SeriesPattern10[Optional[Days]] = _at(SeriesPattern10, '*_mood_days')


class Pendulum(_Node, Generic[A]):
    mobile: A = _at(0, 'mobile_*')
    awake: A = _at(0, 'awake_*')


class Meter(_Node):
    p0_1: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_p0_1')
    p0_5: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_p0_5')
    p1: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_p1')
    p2: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_p2')
    p5: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_p5')
    p10: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_interpolated_p10')
    p20: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_interpolated_p20')
    p30: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_interpolated_p30')
    p40: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_interpolated_p40')
    median: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_interpolated_midpoint')
    p60: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_interpolated_p60')
    p70: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_interpolated_p70')
    p80: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_interpolated_p80')
    p90: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_interpolated_p90')
    p95: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_p95')
    p98: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_p98')
    p99: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_p99')
    p99_5: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_p99_5')
    p99_9: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_p99_9')
    level: SeriesPattern1[Optional[Score]] = _at(SeriesPattern1, '*_level')
    score: SeriesPattern1[Optional[Score]] = _at(SeriesPattern1, '*_score')


class Extreme(_Node, Generic[A]):
    value: SeriesPattern1[A] = _at(SeriesPattern1, '*')
    p0_1: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_p0_1')
    p0_5: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_p0_5')
    p1: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_p1')
    p2: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_p2')
    p5: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_p5')
    p10: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_p10')
    p20: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_p20')
    p30: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_p30')
    p40: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_p40')
    median: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_median')
    p60: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_p60')
    p70: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_p70')
    p80: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_p80')
    p90: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_p90')
    p95: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_p95')
    p98: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_p98')
    p99: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_p99')
    p99_5: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_p99_5')
    p99_9: SeriesPattern1[A] = _at(SeriesPattern1, '*_rarity_p99_9')


class Extremes(_Node):
    supply_in_loss: Extreme[Optional[Bitcoin]] = _at(Extreme, 'supply_in_loss')
    realized_profit_sum_24h: Extreme[Optional[Dollars]] = _at(Extreme, 'realized_profit_sum_*')
    realized_loss_sum_24h: Extreme[Optional[Dollars]] = _at(Extreme, 'realized_loss_sum_*')
    realized_peak_regret_sum_24h: Extreme[Optional[Dollars]] = _at(Extreme, 'realized_peak_regret_sum_*')
    sell_side_risk_ratio_24h: Extreme[Optional[Ratio]] = _at(Extreme, 'sell_side_risk_ratio_*')


class P99_9(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_p99_9')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_p99_9')


class P99_5(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_p99_5')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_p99_5')


class P99(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_p99')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_p99')


class P98(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_p98')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_p98')


class P95(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_p95')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_p95')


class P90(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_p90')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_p90')


class P80(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_p80')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_p80')


class P70(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_p70')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_p70')


class P60(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_p60')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_p60')


class Median(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_median')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_median')


class P40(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_p40')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_p40')


class P30(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_p30')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_p30')


class P20(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_p20')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_p20')


class P10(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_p10')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_p10')


class P5(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_p5')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_p5')


class P2(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_p2')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_p2')


class P1(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_p1')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_p1')


class P0_5(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_p0_5')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_p0_5')


class P0_1(_Node):
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio_rarity_p0_1')
    band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_rarity_p0_1')


class LazyComponent(_Node):
    value: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*')
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio')
    p0_1: P0_1 = _at(P0_1, '*')
    p0_5: P0_5 = _at(P0_5, '*')
    p1: P1 = _at(P1, '*')
    p2: P2 = _at(P2, '*')
    p5: P5 = _at(P5, '*')
    p10: P10 = _at(P10, '*')
    p20: P20 = _at(P20, '*')
    p30: P30 = _at(P30, '*')
    p40: P40 = _at(P40, '*')
    median: Median = _at(Median, '*')
    p60: P60 = _at(P60, '*')
    p70: P70 = _at(P70, '*')
    p80: P80 = _at(P80, '*')
    p90: P90 = _at(P90, '*')
    p95: P95 = _at(P95, '*')
    p98: P98 = _at(P98, '*')
    p99: P99 = _at(P99, '*')
    p99_5: P99_5 = _at(P99_5, '*')
    p99_9: P99_9 = _at(P99_9, '*')


class RarityPercentiles(_Node):
    p0_1: P0_1 = _at(P0_1, '*')
    p0_5: P0_5 = _at(P0_5, '*')
    p1: P1 = _at(P1, '*')
    p2: P2 = _at(P2, '*')
    p5: P5 = _at(P5, '*')
    p10: P10 = _at(P10, '*')
    p20: P20 = _at(P20, '*')
    p30: P30 = _at(P30, '*')
    p40: P40 = _at(P40, '*')
    median: Median = _at(Median, '*')
    p60: P60 = _at(P60, '*')
    p70: P70 = _at(P70, '*')
    p80: P80 = _at(P80, '*')
    p90: P90 = _at(P90, '*')
    p95: P95 = _at(P95, '*')
    p98: P98 = _at(P98, '*')
    p99: P99 = _at(P99, '*')
    p99_5: P99_5 = _at(P99_5, '*')
    p99_9: P99_9 = _at(P99_9, '*')


class CohortComponents(_Node):
    realized_price: RarityPercentiles = _at(RarityPercentiles, '*_realized_price')
    capitalized_price: RarityPercentiles = _at(RarityPercentiles, '*_capitalized_price')
    median_realized_price: LazyComponent = _at(LazyComponent, '*_median_realized_price')
    median_capitalized_price: LazyComponent = _at(LazyComponent, '*_median_capitalized_price')


class BySupply(_Node):
    realized_price: RarityPercentiles = _at(RarityPercentiles, '*_realized_price')
    capitalized_price: RarityPercentiles = _at(RarityPercentiles, '*_capitalized_price')
    median_realized_price: LazyComponent = _at(LazyComponent, '*_median_realized_price')
    median_capitalized_price: LazyComponent = _at(LazyComponent, '*_median_capitalized_price')
    awake: CohortComponents = _at(CohortComponents, '*_awake')
    mobile: CohortComponents = _at(CohortComponents, '*_mobile')


class AllComponents(_Node):
    realized_price: RarityPercentiles = _at(RarityPercentiles, 'realized_*')
    capitalized_price: RarityPercentiles = _at(RarityPercentiles, 'capitalized_*')
    median_realized_price: LazyComponent = _at(LazyComponent, 'median_realized_*')
    median_capitalized_price: LazyComponent = _at(LazyComponent, 'median_capitalized_*')
    awake: CohortComponents = _at(CohortComponents, 'awake')
    mobile: CohortComponents = _at(CohortComponents, 'mobile')
    vaulted_price: RarityPercentiles = _at(RarityPercentiles, 'vaulted_*')
    true_market_mean: RarityPercentiles = _at(RarityPercentiles, 'true_market_mean')
    cointime_price: RarityPercentiles = _at(RarityPercentiles, 'cointime_*')
    active_price: RarityPercentiles = _at(RarityPercentiles, 'active_*')
    cvdd: LazyComponent = _at(LazyComponent, 'cvdd')
    balanced_price: LazyComponent = _at(LazyComponent, 'balanced_*')
    delta_price: LazyComponent = _at(LazyComponent, 'delta_*')


class RarityMeterAgeAggregate(_Node):
    all: AllComponents = _at(AllComponents, 'price')
    sth: BySupply = _at(BySupply, 'sth')
    lth: BySupply = _at(BySupply, 'lth')
    under_4m: BySupply = _at(BySupply, '*_under_4m')
    under_6m: BySupply = _at(BySupply, '*_under_6m')
    over_4m: BySupply = _at(BySupply, '*_over_4m')
    over_6m: BySupply = _at(BySupply, '*_over_6m')


class RarityMeter(_Node):
    components: RarityMeterAgeAggregate = _at(RarityMeterAgeAggregate, 'age')
    extremes: Extremes = _at(Extremes, '24h')
    full: Meter = _at(Meter, '*_meter')
    local: Meter = _at(Meter, 'local_*_meter')
    cycle: Meter = _at(Meter, 'cycle_*_meter')
    pendulum: Pendulum[PendulumSeries] = _at((Pendulum, PendulumSeries), 'pendulum')
    trend: SeriesPattern10[Optional[Dollars]] = _at(SeriesPattern10, 'active_price_*_p5_power_law')
    low: SeriesPattern10[Optional[Dollars]] = _at(SeriesPattern10, 'active_price_*_p5_power_law_low')
    high: SeriesPattern10[Optional[Dollars]] = _at(SeriesPattern10, 'active_price_*_p5_power_law_high')
    compass: Pendulum[Awake] = _at((Pendulum, Awake), 'compass', "Use `pendulum`: the same series, by their current ids.")


class UnweightedEntrySupplyBetweenP95AndP98Floors(_Node):
    btc: SeriesPattern1[Optional[Bitcoin]] = _at(SeriesPattern1, 'bedrock_unweighted_entry_supply_*')
    usd: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'bedrock_unweighted_entry_supply_*_usd')
    market_cap: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'bedrock_unweighted_entry_market_cap_*')


class MobileEntrySupplyBetweenP95AndP98Floors(_Node):
    btc: SeriesPattern1[Optional[Bitcoin]] = _at(SeriesPattern1, 'bedrock_mobile_entry_supply_*')
    usd: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'bedrock_mobile_entry_supply_*_usd')
    market_cap: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'bedrock_mobile_entry_market_cap_*')


class Floor(_Node, Generic[A]):
    p95: SeriesPattern1[A] = _at(SeriesPattern1, '*_p95')
    p98: SeriesPattern1[A] = _at(SeriesPattern1, '*_p98')
    p99: SeriesPattern1[A] = _at(SeriesPattern1, '*_p99')
    p99_5: SeriesPattern1[A] = _at(SeriesPattern1, '*_p99_5')
    p99_9: SeriesPattern1[A] = _at(SeriesPattern1, '*_p99_9')


class SupplyInProfitShareThreshold(_Node):
    p5: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_p5')
    p2: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_p2')
    p1: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_p1')
    p0_5: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_p0_5')
    p0_1: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_p0_1')


class AwakeEntryCapital(_Node):
    below_p99_9_floor: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_below_p99_9_floor')
    between_p95_and_p98_floors: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_between_p95_and_p98_floors', "Use `../supply.entry_capital.between_p95_and_p98_floors`: the same series, by their current ids.")
    between_p98_and_p99_floors: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_between_p98_and_p99_floors', "Use `../supply.entry_capital.between_p98_and_p99_floors`: the same series, by their current ids.")
    between_p99_and_p99_5_floors: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_between_p99_and_p99_5_floors', "Use `../supply.entry_capital.between_p99_and_p99_5_floors`: the same series, by their current ids.")
    between_p99_5_and_p99_9_floors: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_between_p99_5_and_p99_9_floors', "Use `../supply.entry_capital.between_p99_5_and_p99_9_floors`: the same series, by their current ids.")


class AwakeEntrySupplyBetweenP95AndP98Floors(_Node):
    btc: SeriesPattern1[Optional[Bitcoin]] = _at(SeriesPattern1, 'bedrock_awake_entry_supply_*')
    usd: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'bedrock_awake_entry_supply_*_usd')
    market_cap: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'bedrock_awake_entry_market_cap_*')


class BelowP99_9Floor(_Node):
    btc: SeriesPattern1[Optional[Bitcoin]] = _at(SeriesPattern1, '*_supply_below_p99_9_floor')
    usd: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_supply_below_p99_9_floor_usd')
    market_cap: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_market_cap_below_p99_9_floor', "Use `usd`: the same series, by their current ids.")


class AwakeEntrySupply(_Node, Generic[A]):
    below_p99_9_floor: BelowP99_9Floor = _at(BelowP99_9Floor, '*')
    between_p95_and_p98_floors: A = _at(0, 'between_p95_and_p98_floors', "Use `../supply.entry_supply.between_p95_and_p98_floors`: the same series, by their current ids.")
    between_p98_and_p99_floors: A = _at(0, 'between_p98_and_p99_floors', "Use `../supply.entry_supply.between_p98_and_p99_floors`: the same series, by their current ids.")
    between_p99_and_p99_5_floors: A = _at(0, 'between_p99_and_p99_5_floors', "Use `../supply.entry_supply.between_p99_and_p99_5_floors`: the same series, by their current ids.")
    between_p99_5_and_p99_9_floors: A = _at(0, 'between_p99_5_and_p99_9_floors', "Use `../supply.entry_supply.between_p99_5_and_p99_9_floors`: the same series, by their current ids.")


class EntryLayers(_Node):
    cost_basis_above_p95_floor_above_p90: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_capital_floor_above_p90')
    cost_basis_above_p95_floor_between_p80_and_p90: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_capital_floor_between_p80_and_p90')
    cost_basis_above_p95_floor_between_p70_and_p80: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_capital_floor_between_p70_and_p80')
    cost_basis_above_p95_floor_between_p60_and_p70: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_capital_floor_between_p60_and_p70')
    cost_basis_above_p95_floor_between_median_and_p60: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_capital_floor_between_median_and_p60')
    cost_basis_above_p95_floor_between_p40_and_median: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_capital_floor_between_p40_and_median')
    cost_basis_above_p95_floor_between_p30_and_p40: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_capital_floor_between_p30_and_p40')
    cost_basis_above_p95_floor_between_p20_and_p30: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_capital_floor_between_p20_and_p30')
    cost_basis_above_p95_floor_between_p10_and_p20: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_capital_floor_between_p10_and_p20')
    cost_basis_above_p95_floor_below_p10: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_capital_floor_below_p10')
    between_p95_and_p98_floors: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_between_p95_and_p98_capital_floors')
    between_p98_and_p99_floors: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_between_p98_and_p99_capital_floors')
    between_p99_and_p99_5_floors: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_between_p99_and_p99_5_capital_floors')
    between_p99_5_and_p99_9_floors: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_between_p99_5_and_p99_9_capital_floors')
    between_p99_9_and_p99_99_floors: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_between_p99_9_and_p99_99_capital_floors')
    between_p99_99_and_p99_999_floors: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_between_p99_99_and_p99_999_capital_floors')
    below_p99_999_floor: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_below_p99_999_capital_floor')
    before_floors: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_before_capital_floors')


class SupplyEntryCapital(_Node):
    cost_basis_above_p95_floor_above_p90: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_supply_floor_above_p90')
    cost_basis_above_p95_floor_between_p80_and_p90: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_supply_floor_between_p80_and_p90')
    cost_basis_above_p95_floor_between_p70_and_p80: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_supply_floor_between_p70_and_p80')
    cost_basis_above_p95_floor_between_p60_and_p70: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_supply_floor_between_p60_and_p70')
    cost_basis_above_p95_floor_between_median_and_p60: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_supply_floor_between_median_and_p60')
    cost_basis_above_p95_floor_between_p40_and_median: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_supply_floor_between_p40_and_median')
    cost_basis_above_p95_floor_between_p30_and_p40: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_supply_floor_between_p30_and_p40')
    cost_basis_above_p95_floor_between_p20_and_p30: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_supply_floor_between_p20_and_p30')
    cost_basis_above_p95_floor_between_p10_and_p20: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_supply_floor_between_p10_and_p20')
    cost_basis_above_p95_floor_below_p10: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_above_p95_supply_floor_below_p10')
    between_p95_and_p98_floors: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_between_p95_and_p98_supply_floors')
    between_p98_and_p99_floors: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_between_p98_and_p99_supply_floors')
    between_p99_and_p99_5_floors: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_between_p99_and_p99_5_supply_floors')
    between_p99_5_and_p99_9_floors: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_between_p99_5_and_p99_9_supply_floors')
    between_p99_9_and_p99_99_floors: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_between_p99_9_and_p99_99_supply_floors')
    between_p99_99_and_p99_999_floors: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_between_p99_99_and_p99_999_supply_floors')
    below_p99_999_floor: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_below_p99_999_supply_floor')
    before_floors: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_before_supply_floors')


class Levels(_Node):
    p10: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_p10')
    p20: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_p20')
    p30: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_p30')
    p40: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_p40')
    median: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_median')
    p60: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_p60')
    p70: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_p70')
    p80: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_p80')
    p90: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_p90')


class BedrockPercentiles(_Node):
    p95: SeriesPattern1[Optional[NullableCount]] = _at(SeriesPattern1, '*_p95_block_count')
    p98: SeriesPattern1[Optional[NullableCount]] = _at(SeriesPattern1, '*_p98_block_count')
    p99: SeriesPattern1[Optional[NullableCount]] = _at(SeriesPattern1, '*_p99_block_count')
    p99_5: SeriesPattern1[Optional[NullableCount]] = _at(SeriesPattern1, '*_p99_5_block_count')
    p99_9: SeriesPattern1[Optional[NullableCount]] = _at(SeriesPattern1, '*_p99_9_block_count')
    p99_99: SeriesPattern1[Optional[NullableCount]] = _at(SeriesPattern1, '*_p99_99_block_count')
    p99_999: SeriesPattern1[Optional[NullableCount]] = _at(SeriesPattern1, '*_p99_999_block_count')


class Percentiles(_Node, Generic[A]):
    p95: SeriesPattern1[A] = _at(SeriesPattern1, '*_p95')
    p98: SeriesPattern1[A] = _at(SeriesPattern1, '*_p98')
    p99: SeriesPattern1[A] = _at(SeriesPattern1, '*_p99')
    p99_5: SeriesPattern1[A] = _at(SeriesPattern1, '*_p99_5')
    p99_9: SeriesPattern1[A] = _at(SeriesPattern1, '*_p99_9')
    p99_99: SeriesPattern1[A] = _at(SeriesPattern1, '*_p99_99')
    p99_999: SeriesPattern1[A] = _at(SeriesPattern1, '*_p99_999')


class ProfitPercentiles(_Node):
    p5: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_p5')
    p2: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_p2')
    p1: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_p1')
    p0_5: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_p0_5')
    p0_1: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_p0_1')
    p0_01: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_p0_01')
    p0_001: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_p0_001')


class CointimePriceWithRatio(_Node):
    value: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*')
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio')
    aviv: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, 'aviv')
    aviv_nupl: SeriesPattern1[Optional[Ratio]] = _at(SeriesPattern1, 'aviv_nupl')


class CointimePriceWithMvrv(_Node):
    value: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_price')
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_price_ratio')
    mvrv: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_mvrv')


class Prices(_Node):
    vaulted: CointimePriceWithMvrv = _at(CointimePriceWithMvrv, 'vaulted')
    active: CointimePriceWithMvrv = _at(CointimePriceWithMvrv, 'active')
    true_market_mean: CointimePriceWithRatio = _at(CointimePriceWithRatio, 'true_market_mean')
    cointime: CointimePriceWithMvrv = _at(CointimePriceWithMvrv, 'cointime')
    transferred: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'transferred_*')
    balanced: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'balanced_*')
    terminal: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'terminal_*')
    cvdd: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'cvdd')
    delta: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'delta_*')


class Caps(_Node):
    thermo: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'thermo_*')
    investor: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'investor_*')
    active: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'active_*')
    vaulted: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'vaulted_*')
    cointime: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'cointime_*')
    investorness: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, 'investorness')
    producerness: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, 'producerness')


class Velocity(_Node):
    btc: SeriesPattern1[Optional[Ratio]] = _at(SeriesPattern1, '*_btc')
    usd: SeriesPattern1[Optional[Ratio]] = _at(SeriesPattern1, '*_usd')


class Adjusted(_Node):
    inflation_rate: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_inflation_rate')
    velocity: Velocity = _at(Velocity, '*_velocity')


class BandCapital(_Node):
    total: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_capital')
    realized_cap: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_realized_cap')
    share: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_capital_share')


class Density(_Node):
    total: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*')
    in_profit: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_in_profit')
    in_loss: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_in_loss')


class PriceWithMvrv(_Node):
    value: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_avg')
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_cost_basis_by_coin_avg_ratio')
    mvrv: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_mvrv')


class CostBasisByCoin(_Node):
    avg: PriceWithMvrv = _at(PriceWithMvrv, '*')
    realized_price: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_realized_price')
    p5: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_p5')
    p10: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_p10')
    p15: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_p15')
    p20: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_p20')
    p25: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_p25')
    p30: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_p30')
    p35: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_p35')
    p40: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_p40')
    p45: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_p45')
    median: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_median')
    p55: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_p55')
    p60: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_p60')
    p65: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_p65')
    p70: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_p70')
    p75: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_p75')
    p80: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_p80')
    p85: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_p85')
    p90: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_p90')
    p95: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_p95')
    median_realized_price: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_median_realized_price')


class Unrealized(_Node):
    profit: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_unrealized_profit')
    loss: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_unrealized_loss')
    net_pnl: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_net_unrealized_pnl')
    gross_pnl: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_gross_unrealized_pnl')
    nupl: SeriesPattern1[Optional[Ratio]] = _at(SeriesPattern1, '*_nupl')


class Part(_Node):
    value: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*')
    share: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_share')


class AllSupplyInLoss(_Node):
    btc: SeriesPattern1[Optional[Bitcoin]] = _at(SeriesPattern1, '*_supply_in_loss')
    usd: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_supply_in_loss_usd')
    market_cap: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_market_cap_in_loss')
    share: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_supply_in_loss_share')


class SupplyInProfit(_Node):
    btc: SeriesPattern1[Optional[Bitcoin]] = _at(SeriesPattern1, '*_supply_in_profit')
    usd: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_supply_in_profit_usd')
    market_cap: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_market_cap_in_profit')
    share: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_supply_in_profit_share')


class HoldersSpotValue(_Node):
    btc: SeriesPattern1[Optional[Bitcoin]] = _at(SeriesPattern1, '*')
    usd: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_usd')
    market_cap: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'market_cap')


class ExposedCount(_Node):
    count: SeriesPattern1[Count] = _at(SeriesPattern1, '*')


class FundedTotal(_Node):
    funded: SeriesPattern1[Count] = _at(SeriesPattern1, '*_funded_exposed_address_count')
    total: SeriesPattern1[Count] = _at(SeriesPattern1, '*_total_exposed_address_count')


class RespentCount(_Node):
    funded: SeriesPattern1[Count] = _at(SeriesPattern1, '*_funded_respent_address_count')
    total: SeriesPattern1[Count] = _at(SeriesPattern1, '*_total_respent_address_count')


class PredicateSupply(_Node):
    btc: SeriesPattern1[Optional[Bitcoin]] = _at(SeriesPattern1, '*_supply')
    usd: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_supply_usd')
    market_cap: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_market_cap')
    share: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_supply_share')


class BalanceExposed(_Node):
    count: SeriesPattern1[Count] = _at(SeriesPattern1, '*_count')
    supply: PredicateSupply = _at(PredicateSupply, '*')


class TopExposed(_Node):
    _1: PredicateSupply = _at(PredicateSupply, 'top_1_*')
    _10: PredicateSupply = _at(PredicateSupply, 'top_10_*')
    _100: PredicateSupply = _at(PredicateSupply, 'top_100_*')
    _1k: PredicateSupply = _at(PredicateSupply, 'top_1k_*')
    _10k: PredicateSupply = _at(PredicateSupply, 'top_10k_*')
    _100k: PredicateSupply = _at(PredicateSupply, 'top_100k_*')
    _1m: PredicateSupply = _at(PredicateSupply, 'top_1m_*')


class LastSigned(_Node):
    _2009: PredicateSupply = _at(PredicateSupply, '*_2009_exposed_address')
    _2010: PredicateSupply = _at(PredicateSupply, '*_2010_exposed_address')
    _2011: PredicateSupply = _at(PredicateSupply, '*_2011_exposed_address')
    _2012: PredicateSupply = _at(PredicateSupply, '*_2012_exposed_address')
    _2013: PredicateSupply = _at(PredicateSupply, '*_2013_exposed_address')
    _2014: PredicateSupply = _at(PredicateSupply, '*_2014_exposed_address')
    _2015: PredicateSupply = _at(PredicateSupply, '*_2015_exposed_address')
    _2016: PredicateSupply = _at(PredicateSupply, '*_2016_exposed_address')
    _2017: PredicateSupply = _at(PredicateSupply, '*_2017_exposed_address')
    _2018: PredicateSupply = _at(PredicateSupply, '*_2018_exposed_address')
    _2019: PredicateSupply = _at(PredicateSupply, '*_2019_exposed_address')
    _2020: PredicateSupply = _at(PredicateSupply, '*_2020_exposed_address')
    _2021: PredicateSupply = _at(PredicateSupply, '*_2021_exposed_address')
    _2022: PredicateSupply = _at(PredicateSupply, '*_2022_exposed_address')
    _2023: PredicateSupply = _at(PredicateSupply, '*_2023_exposed_address')
    _2024: PredicateSupply = _at(PredicateSupply, '*_2024_exposed_address')
    _2025: PredicateSupply = _at(PredicateSupply, '*_2025_exposed_address')
    _2026: PredicateSupply = _at(PredicateSupply, '*_2026_exposed_address')
    _2027: PredicateSupply = _at(PredicateSupply, '*_2027_exposed_address')
    _2028: PredicateSupply = _at(PredicateSupply, '*_2028_exposed_address')


class ReusedCount(_Node):
    funded: SeriesPattern1[Count] = _at(SeriesPattern1, '*_funded_reused_address_count')
    total: SeriesPattern1[Count] = _at(SeriesPattern1, '*_total_reused_address_count')


class ByCoin(_Node):
    avg: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_coin_avg')
    realized_price: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_realized_price')


class CohortCostBasis(_Node):
    by_coin: ByCoin = _at(ByCoin, '*')


class CreationUnrealized(_Node):
    profit: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_unrealized_profit')
    loss: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_unrealized_loss')
    net_pnl: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_net_unrealized_pnl')


class InLoss(_Node):
    btc: SeriesPattern1[Optional[Bitcoin]] = _at(SeriesPattern1, '*_supply_in_loss')
    usd: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_supply_in_loss_usd')
    market_cap: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_market_cap_in_loss')


class InProfit(_Node):
    btc: SeriesPattern1[Optional[Bitcoin]] = _at(SeriesPattern1, '*_supply_in_profit')
    usd: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_supply_in_profit_usd')
    market_cap: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_market_cap_in_profit')


class AddressesWindows(_Node):
    _24h: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_24h_percent')
    _1w: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_1w_percent')
    _1m: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_1m_percent')
    _1y: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_1y_percent')


class PowerLaw(_Node):
    burger: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'burger_*')
    burger_floor: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'burger_*_floor')
    mooij_floor: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'mooij_*_floor')
    rainbow_lowest_band: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'rainbow_lowest_band')
    sminston_floor: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'sminston_*_floor')


class PiCycle(_Node):
    sma_111d: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_111d')
    sma_111d_ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_111d_ratio')
    sma_350d: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_350d')
    sma_350d_ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_350d_ratio')
    line: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'pi_cycle_top_line')
    top: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, 'pi_cycle_top')


class MarketPriceWithRatio(_Node):
    value: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*')
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio')
    mayer_multiple: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, 'mayer_multiple')


class PriceWithRatio(_Node):
    value: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*')
    ratio: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_ratio')


class CostBasisByDollar(_Node):
    avg: PriceWithRatio = _at(PriceWithRatio, '*_cost_basis_by_dollar_avg')
    capitalized_price: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_capitalized_price')
    p5: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_p5')
    p10: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_p10')
    p15: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_p15')
    p20: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_p20')
    p25: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_p25')
    p30: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_p30')
    p35: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_p35')
    p40: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_p40')
    p45: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_p45')
    median: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_median')
    p55: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_p55')
    p60: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_p60')
    p65: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_p65')
    p70: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_p70')
    p75: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_p75')
    p80: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_p80')
    p85: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_p85')
    p90: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_p90')
    p95: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_by_dollar_p95')
    median_capitalized_price: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_median_capitalized_price')


class CostBasis(_Node):
    by_coin: CostBasisByCoin = _at(CostBasisByCoin, '*')
    by_dollar: CostBasisByDollar = _at(CostBasisByDollar, '*')
    supply_density: Density = _at(Density, '*_supply_density')
    capital_density: Density = _at(Density, '*_capital_density')


class HoldersCostBasis(_Node):
    by_coin: CostBasisByCoin = _at(CostBasisByCoin, '*')
    by_dollar: CostBasisByDollar = _at(CostBasisByDollar, '*')
    min: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_min')
    max: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_cost_basis_max')
    supply_density: Density = _at(Density, '*_supply_density')
    capital_density: Density = _at(Density, '*_capital_density')


class Ema(_Node, Generic[A]):
    _1w: PriceWithRatio = _at(PriceWithRatio, '*_1w')
    _8d: PriceWithRatio = _at(PriceWithRatio, '*_8d')
    _13d: PriceWithRatio = _at(PriceWithRatio, '*_13d')
    _21d: PriceWithRatio = _at(PriceWithRatio, '*_21d')
    _1m: PriceWithRatio = _at(PriceWithRatio, '*_1m')
    _34d: PriceWithRatio = _at(PriceWithRatio, '*_34d')
    _50d: PriceWithRatio = _at(PriceWithRatio, '*_50d')
    _55d: PriceWithRatio = _at(PriceWithRatio, '*_55d')
    _89d: PriceWithRatio = _at(PriceWithRatio, '*_89d')
    _144d: PriceWithRatio = _at(PriceWithRatio, '*_144d')
    _200d: A = _at(0, '*_200d')
    _1y: PriceWithRatio = _at(PriceWithRatio, '*_1y')
    _2y: PriceWithRatio = _at(PriceWithRatio, '*_2y')
    _200w: PriceWithRatio = _at(PriceWithRatio, '*_200w')
    _4y: PriceWithRatio = _at(PriceWithRatio, '*_4y')


class PriceMinMax(_Node):
    _1w: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_1w')
    _1m: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_1m')
    _1y: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_1y')


class MarketRange(_Node):
    min: PriceMinMax = _at(PriceMinMax, '*_min')
    max: PriceMinMax = _at(PriceMinMax, '*_max')


class ByLookbackPeriod(_Node):
    _24h: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_24h')
    _1w: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_1w')
    _1m: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_1m')
    _3m: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_3m')
    _6m: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_6m')
    _1y: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_1y')
    _2y: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_2y')
    _3y: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_3y')
    _4y: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_4y')
    _5y: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_5y')
    _6y: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_6y')
    _8y: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_8y')
    _10y: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_10y')


class Ath(_Node):
    high: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_ath')
    drawdown: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_drawdown')
    days_since: SeriesPattern1[Optional[Days]] = _at(SeriesPattern1, 'days_since_*_ath')
    days_between_max: SeriesPattern1[Optional[Days]] = _at(SeriesPattern1, 'days_between_*_ath_max')


class Market(_Node):
    ath: Ath = _at(Ath, '*')
    returns: ByLookbackPeriod = _at(ByLookbackPeriod, '*_return')
    range: MarketRange = _at(MarketRange, '*')
    sma: Ema[MarketPriceWithRatio] = _at((Ema, MarketPriceWithRatio), '*_sma')
    pi_cycle: PiCycle = _at(PiCycle, '*_sma')
    ema: Ema[PriceWithRatio] = _at((Ema, PriceWithRatio), '*_ema')
    power_law: PowerLaw = _at(PowerLaw, 'power_law')


class UtxoSetSeries(_Node):
    supply: SeriesPattern1[Optional[Bitcoin]] = _at(SeriesPattern1, '*')
    count: SeriesPattern1[Count] = _at(SeriesPattern1, 'utxo_count')


class SpotValue(_Node):
    btc: SeriesPattern1[Optional[Bitcoin]] = _at(SeriesPattern1, '*_supply')
    usd: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_supply_usd')
    market_cap: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_market_cap')


class CointimeSupply(_Node):
    vaulted: SpotValue = _at(SpotValue, '*')
    hodled_or_lost: SpotValue = _at(SpotValue, 'hodled_or_lost')
    active: SpotValue = _at(SpotValue, 'active')


class Side(_Node):
    supply: SpotValue = _at(SpotValue, '*')


class Range(_Node):
    spending_rate: SeriesPattern1[Optional[PerDay]] = _at(SeriesPattern1, '*_spending_rate')
    spending_exposure: SeriesPattern1[Optional[Float]] = _at(SeriesPattern1, '*_spending_exposure')
    mobility: SeriesPattern1[Optional[Ratio]] = _at(SeriesPattern1, '*_mobility')
    mobile: Side = _at(Side, '*_mobile')
    immobile: Side = _at(Side, '*_immobile')


class BandSupply(_Node):
    total: SpotValue = _at(SpotValue, '*')
    share: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_supply_share')


class Band(_Node):
    supply: BandSupply = _at(BandSupply, '*')
    capital: BandCapital = _at(BandCapital, '*')


class ProfitabilityRange(_Node):
    profit_over_1000_percent: Band = _at(Band, '*_profit_over_1000_percent')
    profit_500_to_1000_percent: Band = _at(Band, '*_profit_500_to_1000_percent')
    profit_300_to_500_percent: Band = _at(Band, '*_profit_300_to_500_percent')
    profit_200_to_300_percent: Band = _at(Band, '*_profit_200_to_300_percent')
    profit_100_to_200_percent: Band = _at(Band, '*_profit_100_to_200_percent')
    profit_90_to_100_percent: Band = _at(Band, '*_profit_90_to_100_percent')
    profit_80_to_90_percent: Band = _at(Band, '*_profit_80_to_90_percent')
    profit_70_to_80_percent: Band = _at(Band, '*_profit_70_to_80_percent')
    profit_60_to_70_percent: Band = _at(Band, '*_profit_60_to_70_percent')
    profit_50_to_60_percent: Band = _at(Band, '*_profit_50_to_60_percent')
    profit_40_to_50_percent: Band = _at(Band, '*_profit_40_to_50_percent')
    profit_30_to_40_percent: Band = _at(Band, '*_profit_30_to_40_percent')
    profit_20_to_30_percent: Band = _at(Band, '*_profit_20_to_30_percent')
    profit_10_to_20_percent: Band = _at(Band, '*_profit_10_to_20_percent')
    profit_0_to_10_percent: Band = _at(Band, '*_profit_0_to_10_percent')
    loss_0_to_10_percent: Band = _at(Band, '*_loss_0_to_10_percent')
    loss_10_to_20_percent: Band = _at(Band, '*_loss_10_to_20_percent')
    loss_20_to_30_percent: Band = _at(Band, '*_loss_20_to_30_percent')
    loss_30_to_40_percent: Band = _at(Band, '*_loss_30_to_40_percent')
    loss_40_to_50_percent: Band = _at(Band, '*_loss_40_to_50_percent')
    loss_50_to_60_percent: Band = _at(Band, '*_loss_50_to_60_percent')
    loss_60_to_70_percent: Band = _at(Band, '*_loss_60_to_70_percent')
    loss_70_to_80_percent: Band = _at(Band, '*_loss_70_to_80_percent')
    loss_80_to_90_percent: Band = _at(Band, '*_loss_80_to_90_percent')
    loss_90_to_100_percent: Band = _at(Band, '*_loss_90_to_100_percent')


class Profitability(_Node):
    all: ProfitabilityRange = _at(ProfitabilityRange, '')
    sth: ProfitabilityRange = _at(ProfitabilityRange, '*')
    lth: ProfitabilityRange = _at(ProfitabilityRange, 'lth')


class NeverSpent(_Node):
    _2009: SpotValue = _at(SpotValue, 'first_funded_2009_*')
    _2010: SpotValue = _at(SpotValue, 'first_funded_2010_*')
    _2011: SpotValue = _at(SpotValue, 'first_funded_2011_*')
    _2012: SpotValue = _at(SpotValue, 'first_funded_2012_*')
    _2013: SpotValue = _at(SpotValue, 'first_funded_2013_*')
    _2014: SpotValue = _at(SpotValue, 'first_funded_2014_*')
    _2015: SpotValue = _at(SpotValue, 'first_funded_2015_*')
    _2016: SpotValue = _at(SpotValue, 'first_funded_2016_*')
    _2017: SpotValue = _at(SpotValue, 'first_funded_2017_*')
    _2018: SpotValue = _at(SpotValue, 'first_funded_2018_*')
    _2019: SpotValue = _at(SpotValue, 'first_funded_2019_*')
    _2020: SpotValue = _at(SpotValue, 'first_funded_2020_*')
    _2021: SpotValue = _at(SpotValue, 'first_funded_2021_*')
    _2022: SpotValue = _at(SpotValue, 'first_funded_2022_*')
    _2023: SpotValue = _at(SpotValue, 'first_funded_2023_*')
    _2024: SpotValue = _at(SpotValue, 'first_funded_2024_*')
    _2025: SpotValue = _at(SpotValue, 'first_funded_2025_*')
    _2026: SpotValue = _at(SpotValue, 'first_funded_2026_*')
    _2027: SpotValue = _at(SpotValue, 'first_funded_2027_*')
    _2028: SpotValue = _at(SpotValue, 'first_funded_2028_*')


class Concentration(_Node):
    top1: SeriesPattern10[Count32] = _at(SeriesPattern10, 'top_1_*')
    top2: SeriesPattern10[Count32] = _at(SeriesPattern10, 'top_2_*')
    top3: SeriesPattern10[Count32] = _at(SeriesPattern10, 'top_3_*')
    top4: SeriesPattern10[Count32] = _at(SeriesPattern10, 'top_4_*')
    top5: SeriesPattern10[Count32] = _at(SeriesPattern10, 'top_5_*')
    top6: SeriesPattern10[Count32] = _at(SeriesPattern10, 'top_6_*')


class HashPriceValue(_Node, Generic[A]):
    value: SeriesPattern1[A] = _at(SeriesPattern1, '*')
    atl: SeriesPattern1[A] = _at(SeriesPattern1, '*_atl')
    rebound: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_rebound')


class HashRateSma(_Node):
    _1w: SeriesPattern1[Optional[Hashrate]] = _at(SeriesPattern1, '*_1w')
    _1m: SeriesPattern1[Optional[Hashrate]] = _at(SeriesPattern1, '*_1m')
    _2m: SeriesPattern1[Optional[Hashrate]] = _at(SeriesPattern1, '*_2m')
    _1y: SeriesPattern1[Optional[Hashrate]] = _at(SeriesPattern1, '*_1y')


class Rate(_Node):
    value: SeriesPattern1[Optional[Hashrate]] = _at(SeriesPattern1, '*')
    sma: HashRateSma = _at(HashRateSma, '*_sma')
    ath: SeriesPattern1[Optional[Hashrate]] = _at(SeriesPattern1, '*_ath')
    drawdown: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_drawdown')


class EffectiveFeeRate(_Node):
    tx: SeriesPattern22[Optional[FeeRate]] = _at(SeriesPattern22, '*')
    min: SeriesPattern1[Optional[FeeRate]] = _at(SeriesPattern1, '*_low_estimate')
    max: SeriesPattern1[Optional[FeeRate]] = _at(SeriesPattern1, '*_high_estimate')
    p10: SeriesPattern1[Optional[FeeRate]] = _at(SeriesPattern1, '*_p10')
    p25: SeriesPattern1[Optional[FeeRate]] = _at(SeriesPattern1, '*_p25')
    median: SeriesPattern1[Optional[FeeRate]] = _at(SeriesPattern1, '*_median')
    p75: SeriesPattern1[Optional[FeeRate]] = _at(SeriesPattern1, '*_p75')
    p90: SeriesPattern1[Optional[FeeRate]] = _at(SeriesPattern1, '*_p90')


class Fee(_Node):
    tx: SeriesPattern22[Sats] = _at(SeriesPattern22, '*')
    min: SeriesPattern1[Sats] = _at(SeriesPattern1, '*_min')
    max: SeriesPattern1[Sats] = _at(SeriesPattern1, '*_max')
    p10: SeriesPattern1[Sats] = _at(SeriesPattern1, '*_p10')
    p25: SeriesPattern1[Sats] = _at(SeriesPattern1, '*_p25')
    median: SeriesPattern1[Sats] = _at(SeriesPattern1, '*_median')
    p75: SeriesPattern1[Sats] = _at(SeriesPattern1, '*_p75')
    p90: SeriesPattern1[Sats] = _at(SeriesPattern1, '*_p90')


class Value(_Node):
    btc: SeriesPattern1[Optional[Bitcoin]] = _at(SeriesPattern1, '*')
    usd: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_usd')


class CapitalEntrySupply(_Node):
    cost_basis_above_p95_floor_above_p90: Value = _at(Value, '*_cost_basis_above_p95_capital_floor_above_p90')
    cost_basis_above_p95_floor_between_p80_and_p90: Value = _at(Value, '*_cost_basis_above_p95_capital_floor_between_p80_and_p90')
    cost_basis_above_p95_floor_between_p70_and_p80: Value = _at(Value, '*_cost_basis_above_p95_capital_floor_between_p70_and_p80')
    cost_basis_above_p95_floor_between_p60_and_p70: Value = _at(Value, '*_cost_basis_above_p95_capital_floor_between_p60_and_p70')
    cost_basis_above_p95_floor_between_median_and_p60: Value = _at(Value, '*_cost_basis_above_p95_capital_floor_between_median_and_p60')
    cost_basis_above_p95_floor_between_p40_and_median: Value = _at(Value, '*_cost_basis_above_p95_capital_floor_between_p40_and_median')
    cost_basis_above_p95_floor_between_p30_and_p40: Value = _at(Value, '*_cost_basis_above_p95_capital_floor_between_p30_and_p40')
    cost_basis_above_p95_floor_between_p20_and_p30: Value = _at(Value, '*_cost_basis_above_p95_capital_floor_between_p20_and_p30')
    cost_basis_above_p95_floor_between_p10_and_p20: Value = _at(Value, '*_cost_basis_above_p95_capital_floor_between_p10_and_p20')
    cost_basis_above_p95_floor_below_p10: Value = _at(Value, '*_cost_basis_above_p95_capital_floor_below_p10')
    between_p95_and_p98_floors: Value = _at(Value, '*_between_p95_and_p98_capital_floors')
    between_p98_and_p99_floors: Value = _at(Value, '*_between_p98_and_p99_capital_floors')
    between_p99_and_p99_5_floors: Value = _at(Value, '*_between_p99_and_p99_5_capital_floors')
    between_p99_5_and_p99_9_floors: Value = _at(Value, '*_between_p99_5_and_p99_9_capital_floors')
    between_p99_9_and_p99_99_floors: Value = _at(Value, '*_between_p99_9_and_p99_99_capital_floors')
    between_p99_99_and_p99_999_floors: Value = _at(Value, '*_between_p99_99_and_p99_999_capital_floors')
    below_p99_999_floor: Value = _at(Value, '*_below_p99_999_capital_floor')
    before_floors: Value = _at(Value, '*_before_capital_floors')


class BedrockCapital(_Node):
    in_profit_share_threshold: ProfitPercentiles = _at(ProfitPercentiles, '*_capital_in_profit_share_threshold')
    in_loss_share_threshold: Percentiles[Optional[Percent]] = _at(Percentiles, '*_capital_in_loss_share_threshold')
    in_loss_share_threshold_block_count: BedrockPercentiles = _at(BedrockPercentiles, '*_capital_in_loss_share_threshold')
    in_loss_share_depth: SeriesPattern1[Optional[NullableCount]] = _at(SeriesPattern1, '*_capital_in_loss_share_depth')
    in_profit_share_rank: SeriesPattern10[Optional[Ratio]] = _at(SeriesPattern10, '*_capital_in_profit_share_rank')
    in_profit_share_low: SeriesPattern10[Optional[Percent]] = _at(SeriesPattern10, '*_capital_in_profit_share_low')
    in_profit_share_low_rank: SeriesPattern10[Optional[Ratio]] = _at(SeriesPattern10, '*_capital_in_profit_share_low_rank')
    floor: Percentiles[Optional[Dollars]] = _at(Percentiles, '*_capital_floor')
    cost_basis_above_p95_floor: Levels = _at(Levels, '*_cost_basis_above_p95_capital_floor')
    entry_supply: CapitalEntrySupply = _at(CapitalEntrySupply, '*_entry_supply')
    entry_capital: EntryLayers = _at(EntryLayers, '*_entry_capital')


class SupplyEntrySupply(_Node):
    cost_basis_above_p95_floor_above_p90: Value = _at(Value, '*_cost_basis_above_p95_supply_floor_above_p90')
    cost_basis_above_p95_floor_between_p80_and_p90: Value = _at(Value, '*_cost_basis_above_p95_supply_floor_between_p80_and_p90')
    cost_basis_above_p95_floor_between_p70_and_p80: Value = _at(Value, '*_cost_basis_above_p95_supply_floor_between_p70_and_p80')
    cost_basis_above_p95_floor_between_p60_and_p70: Value = _at(Value, '*_cost_basis_above_p95_supply_floor_between_p60_and_p70')
    cost_basis_above_p95_floor_between_median_and_p60: Value = _at(Value, '*_cost_basis_above_p95_supply_floor_between_median_and_p60')
    cost_basis_above_p95_floor_between_p40_and_median: Value = _at(Value, '*_cost_basis_above_p95_supply_floor_between_p40_and_median')
    cost_basis_above_p95_floor_between_p30_and_p40: Value = _at(Value, '*_cost_basis_above_p95_supply_floor_between_p30_and_p40')
    cost_basis_above_p95_floor_between_p20_and_p30: Value = _at(Value, '*_cost_basis_above_p95_supply_floor_between_p20_and_p30')
    cost_basis_above_p95_floor_between_p10_and_p20: Value = _at(Value, '*_cost_basis_above_p95_supply_floor_between_p10_and_p20')
    cost_basis_above_p95_floor_below_p10: Value = _at(Value, '*_cost_basis_above_p95_supply_floor_below_p10')
    between_p95_and_p98_floors: Value = _at(Value, '*_between_p95_and_p98_supply_floors')
    between_p98_and_p99_floors: Value = _at(Value, '*_between_p98_and_p99_supply_floors')
    between_p99_and_p99_5_floors: Value = _at(Value, '*_between_p99_and_p99_5_supply_floors')
    between_p99_5_and_p99_9_floors: Value = _at(Value, '*_between_p99_5_and_p99_9_supply_floors')
    between_p99_9_and_p99_99_floors: Value = _at(Value, '*_between_p99_9_and_p99_99_supply_floors')
    between_p99_99_and_p99_999_floors: Value = _at(Value, '*_between_p99_99_and_p99_999_supply_floors')
    below_p99_999_floor: Value = _at(Value, '*_below_p99_999_supply_floor')
    before_floors: Value = _at(Value, '*_before_supply_floors')


class BedrockSupply(_Node):
    in_profit_share_threshold: ProfitPercentiles = _at(ProfitPercentiles, '*_supply_in_profit_share_threshold')
    in_loss_share_threshold: Percentiles[Optional[Percent]] = _at(Percentiles, '*_supply_in_loss_share_threshold')
    in_loss_share_threshold_block_count: BedrockPercentiles = _at(BedrockPercentiles, '*_supply_in_loss_share_threshold')
    in_loss_share_depth: SeriesPattern1[Optional[NullableCount]] = _at(SeriesPattern1, '*_supply_in_loss_share_depth')
    in_profit_share_rank: SeriesPattern10[Optional[Ratio]] = _at(SeriesPattern10, '*_supply_in_profit_share_rank')
    in_profit_share_low: SeriesPattern10[Optional[Percent]] = _at(SeriesPattern10, '*_supply_in_profit_share_low')
    in_profit_share_low_rank: SeriesPattern10[Optional[Ratio]] = _at(SeriesPattern10, '*_supply_in_profit_share_low_rank')
    floor: Percentiles[Optional[Dollars]] = _at(Percentiles, '*_supply_floor')
    cost_basis_above_p95_floor: Levels = _at(Levels, '*_cost_basis_above_p95_supply_floor')
    entry_supply: SupplyEntrySupply = _at(SupplyEntrySupply, '*_entry_supply')
    entry_capital: SupplyEntryCapital = _at(SupplyEntryCapital, '*_entry_capital')


class Mode(_Node, Generic[A]):
    supply: BedrockSupply = _at(BedrockSupply, '*')
    capital: BedrockCapital = _at(BedrockCapital, '*')
    entry_supply: AwakeEntrySupply[A] = _at((AwakeEntrySupply, 0), '*_entry')
    entry_capital: AwakeEntryCapital = _at(AwakeEntryCapital, '*_entry_capital')
    supply_in_profit_share_threshold: SupplyInProfitShareThreshold = _at(SupplyInProfitShareThreshold, '*_supply_in_profit_share_threshold', "Use `supply.in_profit_share_threshold`: the same series, by their current ids.")
    supply_in_loss_share_threshold: Floor[Optional[Percent]] = _at(Floor, '*_supply_in_loss_share_threshold', "Use `supply.in_loss_share_threshold`: the same series, by their current ids.")
    supply_in_profit_share_rank: SeriesPattern10[Optional[Ratio]] = _at(SeriesPattern10, '*_supply_in_profit_share_rank', "Use `supply.in_profit_share_rank`: the same series, by their current ids.")
    floor: Floor[Optional[Dollars]] = _at(Floor, '*_floor', "Use `supply.floor`: the same series, by their current ids.")
    cost_basis_above_p95_floor: Levels = _at(Levels, '*_cost_basis_above_p95_floor', "Use `supply.cost_basis_above_p95_floor`: the same series, by their current ids.")


class Bedrock(_Node):
    awake: Mode[AwakeEntrySupplyBetweenP95AndP98Floors] = _at((Mode, AwakeEntrySupplyBetweenP95AndP98Floors), '*_awake')
    mobile: Mode[MobileEntrySupplyBetweenP95AndP98Floors] = _at((Mode, MobileEntrySupplyBetweenP95AndP98Floors), '*_mobile')
    unweighted: Mode[UnweightedEntrySupplyBetweenP95AndP98Floors] = _at((Mode, UnweightedEntrySupplyBetweenP95AndP98Floors), '*_unweighted')


class OpReturnWindows(_Node):
    _24h: Value = _at(Value, '*_24h')
    _1w: Value = _at(Value, '*_1w')
    _1m: Value = _at(Value, '*_1m')
    _1y: Value = _at(Value, '*_1y')


class PoolFees(_Node):
    cumulative: Value = _at(Value, '*_cumulative')
    sum: OpReturnWindows = _at(OpReturnWindows, '*_sum')
    avg: OpReturnWindows = _at(OpReturnWindows, '*_avg')


class Amount(_Node):
    cumulative: Value = _at(Value, '*_cumulative')
    sum: OpReturnWindows = _at(OpReturnWindows, '*_sum')


class ValueFlow(_Node):
    block: Value = _at(Value, '*')
    cumulative: Value = _at(Value, '*_cumulative')
    sum: OpReturnWindows = _at(OpReturnWindows, '*_sum')


class Hidden(_Node):
    outflow: ValueFlow = _at(ValueFlow, '*')


class Activity(_Node):
    transfer_volume: ValueFlow = _at(ValueFlow, '*')


class HoldersValueFlow(_Node):
    block: Value = _at(Value, '*')
    cumulative: Value = _at(Value, '*_cumulative')
    sum: OpReturnWindows = _at(OpReturnWindows, '*_sum')
    in_profit: ValueFlow = _at(ValueFlow, '*_in_profit')
    in_loss: ValueFlow = _at(ValueFlow, '*_in_loss')


class Patoshi(_Node):
    is_patoshi: SeriesPattern20[Boolean] = _at(SeriesPattern20, 'is_*')
    supply: SpotValue = _at(SpotValue, '*')
    outflow: ValueFlow = _at(ValueFlow, '*_outflow')
    last_outflow_height: SeriesPattern2[Height] = _at(SeriesPattern2, '*_last_outflow_height')


class Share(_Node):
    cumulative: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_cumulative')
    _24h: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_24h')
    _1w: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_1w')
    _1m: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_1m')
    _1y: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_1y')


class ValueFlowStats(_Node):
    block: Value = _at(Value, '*')
    cumulative: Value = _at(Value, '*_cumulative')
    sum: OpReturnWindows = _at(OpReturnWindows, '*_sum')
    avg: OpReturnWindows = _at(OpReturnWindows, '*_avg')
    min: OpReturnWindows = _at(OpReturnWindows, '*_min')
    max: OpReturnWindows = _at(OpReturnWindows, '*_max')
    p10: OpReturnWindows = _at(OpReturnWindows, '*_p10')
    p25: OpReturnWindows = _at(OpReturnWindows, '*_p25')
    median: OpReturnWindows = _at(OpReturnWindows, '*_median')
    p75: OpReturnWindows = _at(OpReturnWindows, '*_p75')
    p90: OpReturnWindows = _at(OpReturnWindows, '*_p90')
    share: Share = _at(Share, 'fee_share')


class FeesSeries(_Node):
    block: Value = _at(Value, '*_fees')
    cumulative: Value = _at(Value, '*_fees_cumulative')
    sum: OpReturnWindows = _at(OpReturnWindows, '*_fees_sum')
    chain_share: Share = _at(Share, '*_fee_chain_share')


class TxValue(_Node):
    block: Value = _at(Value, '*')
    cumulative: Value = _at(Value, '*_cumulative')
    sum: OpReturnWindows = _at(OpReturnWindows, '*_sum')
    share: Share = _at(Share, '*_share')


class Rewards(_Node):
    coinbase: ValueFlow = _at(ValueFlow, 'coinbase')
    subsidy: TxValue = _at(TxValue, 'subsidy')
    puell_multiple: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, 'puell_multiple')
    stock_to_flow: SeriesPattern1[Optional[Float]] = _at(SeriesPattern1, '*')
    stock_to_flow_price: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_price')
    fees: ValueFlowStats = _at(ValueFlowStats, 'fees')
    unclaimed: ValueFlow = _at(ValueFlow, 'unclaimed_rewards')


class Mining(_Node):
    rewards: Rewards = _at(Rewards, 'stock_to_flow')
    hashrate: Rate = _at(Rate, 'hashrate')
    hash_price: HashPriceValue[Optional[HashPrice]] = _at(HashPriceValue, '*_price')
    hash_value: HashPriceValue[Optional[HashValue]] = _at(HashPriceValue, '*_value')


class Halving(_Node):
    epoch: SeriesPattern1[HalvingEpoch] = _at(SeriesPattern1, '*_epoch')
    blocks_to_halving: SeriesPattern1[Count] = _at(SeriesPattern1, 'blocks_to_*')
    days_to_halving: SeriesPattern1[Optional[Days]] = _at(SeriesPattern1, 'days_to_*')


class BlocksDifficulty(_Node):
    value: SeriesPattern1[Optional[Difficulty]] = _at(SeriesPattern1, '*')
    hashrate: SeriesPattern1[Optional[Hashrate]] = _at(SeriesPattern1, '*_hashrate')
    adjustment: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_adjustment')
    epoch: SeriesPattern1[DifficultyEpoch] = _at(SeriesPattern1, '*_epoch')
    blocks_to_retarget: SeriesPattern1[Count] = _at(SeriesPattern1, 'blocks_to_retarget')
    days_to_retarget: SeriesPattern1[Optional[Days]] = _at(SeriesPattern1, 'days_to_retarget')


class Windows(_Node, Generic[A]):
    _24h: SeriesPattern1[A] = _at(SeriesPattern1, '*_24h')
    _1w: SeriesPattern1[A] = _at(SeriesPattern1, '*_1w')
    _1m: SeriesPattern1[A] = _at(SeriesPattern1, '*_1m')
    _1y: SeriesPattern1[A] = _at(SeriesPattern1, '*_1y')


class NewAddressCount(_Node):
    block: SeriesPattern1[Count] = _at(SeriesPattern1, '*')
    sum: Windows[Count] = _at(Windows, '*_sum')


class Delta(_Node, Generic[A]):
    absolute: Windows[A] = _at(Windows, '*')
    percent: AddressesWindows = _at(AddressesWindows, '*')


class SharedCapital(_Node):
    total: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_capital')
    realized_cap: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_realized_cap')
    in_profit: Part = _at(Part, '*_capital_in_profit')
    in_loss: Part = _at(Part, '*_capital_in_loss')
    delta: Delta[Optional[Dollars]] = _at(Delta, '*_capital_delta')
    share: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_capital_share')


class SharedSupply(_Node):
    total: SpotValue = _at(SpotValue, '*')
    in_profit: SupplyInProfit = _at(SupplyInProfit, '*')
    in_loss: AllSupplyInLoss = _at(AllSupplyInLoss, '*')
    delta: Delta[Optional[Bitcoin]] = _at(Delta, '*_supply_delta')
    share: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_supply_share')


class WeightedCohort(_Node):
    supply: SharedSupply = _at(SharedSupply, '*')
    capital: SharedCapital = _at(SharedCapital, '*')
    unrealized: Unrealized = _at(Unrealized, '*')
    cost_basis: CostBasis = _at(CostBasis, '*')


class CoinflowCohort(_Node):
    mobile: WeightedCohort = _at(WeightedCohort, '*_mobile')
    immobile: Side = _at(Side, '*_immobile')


class CointimeCohort(_Node):
    awake: WeightedCohort = _at(WeightedCohort, '*_awake')
    dormant: Side = _at(Side, '*_dormant')


class AgeAggregate(_Node, Generic[A]):
    all: A = _at(0, '')
    sth: A = _at(0, 'sth')
    lth: A = _at(0, 'lth')
    under_4m: A = _at(0, '*_under_4m')
    under_6m: A = _at(0, '*_under_6m')
    over_4m: A = _at(0, '*_over_4m')
    over_6m: A = _at(0, '*_over_6m')


class Capital(_Node):
    total: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*')
    realized_cap: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, 'realized_cap')
    in_profit: Part = _at(Part, '*_in_profit')
    in_loss: Part = _at(Part, '*_in_loss')
    delta: Delta[Optional[Dollars]] = _at(Delta, '*_delta')


class HoldersSupply(_Node):
    total: HoldersSpotValue = _at(HoldersSpotValue, 'circulating_*')
    in_profit: SupplyInProfit = _at(SupplyInProfit, '')
    in_loss: AllSupplyInLoss = _at(AllSupplyInLoss, '')
    delta: Delta[Optional[Bitcoin]] = _at(Delta, '*_delta')


class UtxosCohortSupply(_Node):
    total: Value = _at(Value, '*')
    delta: Delta[Optional[Bitcoin]] = _at(Delta, '*_delta')
    share: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_share')


class CapitalViews(_Node):
    total: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_capital')
    realized_cap: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_realized_cap')
    delta: Delta[Optional[Dollars]] = _at(Delta, '*_capital_delta')
    share: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_capital_share')


class CohortSupply(_Node):
    total: SpotValue = _at(SpotValue, '*')
    delta: Delta[Optional[Bitcoin]] = _at(Delta, '*_supply_delta')
    share: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_supply_share')


class CreationSupply(_Node):
    total: SpotValue = _at(SpotValue, '*')
    delta: Delta[Optional[Bitcoin]] = _at(Delta, '*_supply_delta')
    share: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_supply_share')
    in_profit: InProfit = _at(InProfit, '*')
    in_loss: InLoss = _at(InLoss, '*')


class WithDelta(_Node, Generic[A, B]):
    value: SeriesPattern1[A] = _at(SeriesPattern1, '*')
    delta: Delta[B] = _at(Delta, '*_delta')


class Supply(_Node):
    circulating: SeriesPattern1[Optional[Bitcoin]] = _at(SeriesPattern1, 'circulating_supply')
    burned: ValueFlow = _at(ValueFlow, 'burned')
    inflation_rate: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, 'inflation_rate')
    unmined: SeriesPattern1[Optional[Bitcoin]] = _at(SeriesPattern1, 'unmined_supply')
    velocity: Velocity = _at(Velocity, 'velocity')
    market_cap: WithDelta[Optional[Dollars], Optional[Dollars]] = _at(WithDelta, 'market_cap')
    nvt: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*')
    nvt_signal: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_signal')


class BalanceUtxos(_Node):
    count: WithDelta[Count, CountSigned] = _at(WithDelta, '*')


class ZeroBalance(_Node):
    funded: WithDelta[Count, CountSigned] = _at(WithDelta, '*_address_count')
    utxos: BalanceUtxos = _at(BalanceUtxos, '*_utxo_count')
    exposed: ExposedCount = _at(ExposedCount, '*_exposed_address_count')


class CreationCapital(_Node):
    total: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_capital')
    realized_cap: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_realized_cap')
    delta: Delta[Optional[Dollars]] = _at(Delta, '*_capital_delta')
    share: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_capital_share')
    in_profit: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_capital_in_profit')
    in_loss: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*_capital_in_loss')


class AgeCreationSupply(_Node):
    total: SpotValue = _at(SpotValue, '*')
    delta: Delta[Optional[Bitcoin]] = _at(Delta, '*_supply_delta')
    share: SeriesPattern1[Optional[Percent]] = _at(SeriesPattern1, '*_supply_share')
    in_profit: InProfit = _at(InProfit, '*')
    in_loss: InLoss = _at(InLoss, '*')
    aged_out: ValueFlow = _at(ValueFlow, '*_aged_out_supply')


class DataBytesSeries(_Node):
    block: SeriesPattern1[Bytes] = _at(SeriesPattern1, '*_bytes')
    cumulative: SeriesPattern1[Bytes] = _at(SeriesPattern1, '*_bytes_cumulative')
    sum: Windows[Bytes] = _at(Windows, '*_bytes_sum')
    chain_share: Share = _at(Share, '*_chain_share')


class Inscription(_Node):
    flag: SeriesPattern22[Boolean] = _at(SeriesPattern22, 'has_*')
    block: SeriesPattern1[Count] = _at(SeriesPattern1, '*_tx_count')
    cumulative: SeriesPattern1[Count] = _at(SeriesPattern1, '*_tx_count_cumulative')
    sum: Windows[Count] = _at(Windows, '*_tx_count_sum')
    share: Share = _at(Share, '*_tx_share')
    value: TxValue = _at(TxValue, '*_tx_value')
    fees: FeesSeries = _at(FeesSeries, '*')


class Vsize(_Node):
    tx: SeriesPattern22[VSize] = _at(SeriesPattern22, '*')
    min: SeriesPattern1[VSize] = _at(SeriesPattern1, '*_min')
    max: SeriesPattern1[VSize] = _at(SeriesPattern1, '*_max')
    p10: SeriesPattern1[VSize] = _at(SeriesPattern1, '*_p10')
    p25: SeriesPattern1[VSize] = _at(SeriesPattern1, '*_p25')
    median: SeriesPattern1[VSize] = _at(SeriesPattern1, '*_median')
    p75: SeriesPattern1[VSize] = _at(SeriesPattern1, '*_p75')
    p90: SeriesPattern1[VSize] = _at(SeriesPattern1, '*_p90')
    block: SeriesPattern4[VSize] = _at(SeriesPattern4, '*')
    cumulative: SeriesPattern1[VSize] = _at(SeriesPattern1, '*_cumulative')
    sum: Windows[VSize] = _at(Windows, '*_sum')


class TransactionsFlagged(_Node):
    flag: SeriesPattern22[Boolean] = _at(SeriesPattern22, 'is_*')
    block: SeriesPattern1[Count] = _at(SeriesPattern1, '*_tx_count')
    cumulative: SeriesPattern1[Count] = _at(SeriesPattern1, '*_tx_count_cumulative')
    sum: Windows[Count] = _at(Windows, '*_tx_count_sum')
    share: Share = _at(Share, '*_tx_share')
    value: TxValue = _at(TxValue, '*_tx_value')


class Patterns(_Node):
    coinjoin: TransactionsFlagged = _at(TransactionsFlagged, '*')
    consolidation: TransactionsFlagged = _at(TransactionsFlagged, 'consolidation')
    batch_payout: TransactionsFlagged = _at(TransactionsFlagged, 'batch_payout')


class TxCount(_Node):
    block: SeriesPattern1[Count] = _at(SeriesPattern1, '*_count')
    cumulative: SeriesPattern1[Count] = _at(SeriesPattern1, '*_count_cumulative')
    sum: Windows[Count] = _at(Windows, '*_count_sum')
    share: Share = _at(Share, '*_share')
    value: TxValue = _at(TxValue, '*_value')


class Flagged(_Node):
    flag: SeriesPattern22[Boolean] = _at(SeriesPattern22, 'has_*')
    block: SeriesPattern1[Count] = _at(SeriesPattern1, '*_tx_count')
    cumulative: SeriesPattern1[Count] = _at(SeriesPattern1, '*_tx_count_cumulative')
    sum: Windows[Count] = _at(Windows, '*_tx_count_sum')
    share: Share = _at(Share, '*_tx_share')
    value: TxValue = _at(TxValue, '*_tx_value')


class Signatures(_Node):
    annex: Flagged = _at(Flagged, 'annex')
    sighash_all: Flagged = _at(Flagged, '*_all')
    sighash_none: Flagged = _at(Flagged, '*_none')
    sighash_single: Flagged = _at(Flagged, '*_single')
    sighash_default: Flagged = _at(Flagged, '*_default')
    sighash_anyone_can_pay: Flagged = _at(Flagged, '*_anyone_can_pay')


class TransactionsScripts(_Node):
    p2pk: Flagged = _at(Flagged, 'p2pk')
    p2pkh: Flagged = _at(Flagged, 'p2pkh')
    p2ms: Flagged = _at(Flagged, 'p2ms')
    p2sh: Flagged = _at(Flagged, 'p2sh')
    p2wpkh: Flagged = _at(Flagged, 'p2wpkh')
    p2wsh: Flagged = _at(Flagged, 'p2wsh')
    p2tr: Flagged = _at(Flagged, 'p2tr')
    p2a: Flagged = _at(Flagged, 'p2a')
    empty_script: Flagged = _at(Flagged, 'empty_*')
    unknown_script: Flagged = _at(Flagged, 'unknown_*')
    post_quantum_script: Flagged = _at(Flagged, 'post_quantum_*')
    fake_pubkey: Flagged = _at(Flagged, 'fake_pubkey')
    fake_scripthash: Flagged = _at(Flagged, 'fake_scripthash')


class InputsFlowStats(_Node):
    block: SeriesPattern1[Count] = _at(SeriesPattern1, '*')
    cumulative: SeriesPattern1[Count] = _at(SeriesPattern1, '*_cumulative')
    sum: Windows[Count] = _at(Windows, '*_sum')
    avg: Windows[Optional[CountFract]] = _at(Windows, '*_avg')
    min: Windows[Count] = _at(Windows, '*_min')
    max: Windows[Count] = _at(Windows, '*_max')
    p10: Windows[Count] = _at(Windows, '*_p10')
    p25: Windows[Count] = _at(Windows, '*_p25')
    median: Windows[Count] = _at(Windows, '*_median')
    p75: Windows[Count] = _at(Windows, '*_p75')
    p90: Windows[Count] = _at(Windows, '*_p90')


class Fullness(_Node):
    block: SeriesPattern20[Optional[Percent]] = _at(SeriesPattern20, '*')
    avg: Windows[Optional[Percent]] = _at(Windows, '*_avg')
    min: Windows[Optional[Percent]] = _at(Windows, '*_min')
    max: Windows[Optional[Percent]] = _at(Windows, '*_max')
    p10: Windows[Optional[Percent]] = _at(Windows, '*_p10')
    p25: Windows[Optional[Percent]] = _at(Windows, '*_p25')
    median: Windows[Optional[Percent]] = _at(Windows, '*_median')
    p75: Windows[Optional[Percent]] = _at(Windows, '*_p75')
    p90: Windows[Optional[Percent]] = _at(Windows, '*_p90')


class Flow(_Node, Generic[A]):
    block: SeriesPattern1[A] = _at(SeriesPattern1, '*')
    cumulative: SeriesPattern1[A] = _at(SeriesPattern1, '*_cumulative')
    sum: Windows[A] = _at(Windows, '*_sum')


class ReserveRisk(_Node):
    value: SeriesPattern1[Optional[Float]] = _at(SeriesPattern1, '*')
    hodl_bank: SeriesPattern1[Optional[Float]] = _at(SeriesPattern1, 'hodl_bank')
    vocdd: Flow[Optional[DollarDaysPerCoin]] = _at(Flow, 'vocdd')


class CointimeValue(_Node):
    destroyed: Flow[Optional[DollarBlocks]] = _at(Flow, '*_destroyed')
    created: Flow[Optional[DollarBlocks]] = _at(Flow, '*_created')
    stored: Flow[Optional[DollarBlocks]] = _at(Flow, '*_stored')


class CointimeRange(_Node):
    coindays_created: Flow[Optional[CoinDays]] = _at(Flow, '*_coindays_created')
    coindays_consumed: Flow[Optional[CoinDays]] = _at(Flow, '*_coindays_consumed')
    wakefulness: SeriesPattern1[Optional[Ratio]] = _at(SeriesPattern1, '*_wakefulness')
    awake_to_dormant: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_awake_to_dormant')
    awake: Side = _at(Side, '*_awake')
    dormant: Side = _at(Side, '*_dormant')


class CointimeActivity(_Node):
    coinblocks_created: Flow[Optional[CoinBlocks]] = _at(Flow, '*_created')
    coinblocks_destroyed: Flow[Optional[CoinBlocks]] = _at(Flow, '*_destroyed')
    coinblocks_stored: Flow[Optional[CoinBlocks]] = _at(Flow, '*_stored')
    liveliness: SeriesPattern1[Optional[Ratio]] = _at(SeriesPattern1, 'liveliness')
    vaultedness: SeriesPattern1[Optional[Ratio]] = _at(SeriesPattern1, 'vaultedness')
    liveliness_to_vaultedness: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, 'liveliness_to_vaultedness')
    concurrent_liveliness: Windows[Optional[Ratio]] = _at(Windows, 'concurrent_liveliness')


class HoldersRealized(_Node):
    profit: Flow[Optional[Dollars]] = _at(Flow, '*_realized_profit')
    loss: Flow[Optional[Dollars]] = _at(Flow, '*_realized_loss')
    net_pnl: Flow[Optional[Dollars]] = _at(Flow, '*_net_realized_pnl')
    gross_pnl: Flow[Optional[Dollars]] = _at(Flow, '*_gross_realized_pnl')
    profit_to_loss: Windows[Optional[Multiple]] = _at(Windows, '*_realized_profit_to_loss')
    value_destroyed: Flow[Optional[Dollars]] = _at(Flow, '*_value_destroyed')
    peak_regret: Flow[Optional[Dollars]] = _at(Flow, '*_realized_peak_regret')
    sopr: Windows[Optional[Multiple]] = _at(Windows, '*_sopr')
    sell_side_risk_ratio: Windows[Optional[Ratio]] = _at(Windows, '*_sell_side_risk_ratio')


class AdjustedSopr(_Node):
    _24h: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_sopr_24h')
    _1w: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_sopr_1w')
    _1m: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_sopr_1m')
    _1y: SeriesPattern1[Optional[Multiple]] = _at(SeriesPattern1, '*_sopr_1y')
    value_created: Flow[Optional[Dollars]] = _at(Flow, '*_value_created')
    value_destroyed: Flow[Optional[Dollars]] = _at(Flow, '*_value_destroyed')


class AdjustedRealized(_Node):
    profit: Flow[Optional[Dollars]] = _at(Flow, '*_realized_profit')
    loss: Flow[Optional[Dollars]] = _at(Flow, '*_realized_loss')
    net_pnl: Flow[Optional[Dollars]] = _at(Flow, '*_net_realized_pnl')
    gross_pnl: Flow[Optional[Dollars]] = _at(Flow, '*_gross_realized_pnl')
    profit_to_loss: Windows[Optional[Multiple]] = _at(Windows, '*_realized_profit_to_loss')
    value_destroyed: Flow[Optional[Dollars]] = _at(Flow, '*_value_destroyed')
    peak_regret: Flow[Optional[Dollars]] = _at(Flow, '*_realized_peak_regret')
    sopr: Windows[Optional[Multiple]] = _at(Windows, '*_sopr')
    sell_side_risk_ratio: Windows[Optional[Ratio]] = _at(Windows, '*_sell_side_risk_ratio')
    adjusted_sopr: AdjustedSopr = _at(AdjustedSopr, '*_adjusted')


class HoldersActivity(_Node):
    transfer_volume: HoldersValueFlow = _at(HoldersValueFlow, '*_transfer_volume')
    coindays_destroyed: Flow[Optional[CoinDays]] = _at(Flow, '*_coindays_destroyed')
    dormancy: Windows[Optional[Days]] = _at(Windows, '*_dormancy')


class Realized(_Node):
    profit: Flow[Optional[Dollars]] = _at(Flow, '*_profit')
    loss: Flow[Optional[Dollars]] = _at(Flow, '*_loss')


class Balance(_Node):
    funded: WithDelta[Count, CountSigned] = _at(WithDelta, '*_address_count')
    supply: CohortSupply = _at(CohortSupply, '*')
    capital: CapitalViews = _at(CapitalViews, '*')
    utxos: BalanceUtxos = _at(BalanceUtxos, '*_utxo_count')
    activity: Activity = _at(Activity, '*_transfer_volume')
    realized: Realized = _at(Realized, '*_realized')
    exposed: BalanceExposed = _at(BalanceExposed, '*_exposed_address')


class CreationActivity(_Node):
    transfer_volume: ValueFlow = _at(ValueFlow, '*_transfer_volume')
    coindays_destroyed: Flow[Optional[CoinDays]] = _at(Flow, '*_coindays_destroyed')


class CreationRealized(_Node):
    profit: Flow[Optional[Dollars]] = _at(Flow, '*_realized_profit')
    loss: Flow[Optional[Dollars]] = _at(Flow, '*_realized_loss')
    net_pnl: Flow[Optional[Dollars]] = _at(Flow, '*_net_realized_pnl')
    value_destroyed: Flow[Optional[Dollars]] = _at(Flow, '*_value_destroyed')


class AgeCreationActivity(_Node):
    transfer_volume: HoldersValueFlow = _at(HoldersValueFlow, '*_transfer_volume')
    coindays_destroyed: Flow[Optional[CoinDays]] = _at(Flow, '*_coindays_destroyed')
    coindays_created: Flow[Optional[CoinDays]] = _at(Flow, '*_coindays_created')


class CohortUtxos(_Node):
    count: WithDelta[Count, CountSigned] = _at(WithDelta, '*_utxo_count')
    spent_count: Flow[Count] = _at(Flow, '*_spent_utxo_count')


class Metrics(_Node):
    supply: HoldersSupply = _at(HoldersSupply, '*')
    capital: Capital = _at(Capital, 'capital')
    utxos: CohortUtxos = _at(CohortUtxos, '')
    activity: HoldersActivity = _at(HoldersActivity, '')
    realized: AdjustedRealized = _at(AdjustedRealized, '')
    unrealized: Unrealized = _at(Unrealized, '')
    cost_basis: HoldersCostBasis = _at(HoldersCostBasis, '')


class PostQuantum(_Node):
    supply: UtxosCohortSupply = _at(UtxosCohortSupply, '*_supply')
    utxos: CohortUtxos = _at(CohortUtxos, '*')
    outputs: Flow[Count] = _at(Flow, '*_output_count')


class Cohort(_Node):
    supply: CohortSupply = _at(CohortSupply, '*')
    capital: CapitalViews = _at(CapitalViews, '*')
    utxos: CohortUtxos = _at(CohortUtxos, '*')
    activity: Activity = _at(Activity, '*_transfer_volume')
    realized: Realized = _at(Realized, '*_realized')
    cost_basis: CohortCostBasis = _at(CohortCostBasis, '*')


class UtxosSpendableType(_Node):
    p2pk: Cohort = _at(Cohort, 'p2pk')
    p2pkh: Cohort = _at(Cohort, 'p2pkh')
    p2ms: Cohort = _at(Cohort, 'p2ms')
    p2sh: Cohort = _at(Cohort, 'p2sh')
    p2wpkh: Cohort = _at(Cohort, 'p2wpkh')
    p2wsh: Cohort = _at(Cohort, 'p2wsh')
    p2tr: Cohort = _at(Cohort, 'p2tr')
    p2a: Cohort = _at(Cohort, 'p2a')
    empty_script: Cohort = _at(Cohort, 'empty_*')
    unknown_script: Cohort = _at(Cohort, 'unknown_*')


class Zero(_Node):
    utxos: CohortUtxos = _at(CohortUtxos, '*')


class AmountRange(_Node, Generic[A, B]):
    _0_sats: A = _at(0, '*_0_sats')
    _1_to_10_sats: B = _at(1, '*_1_to_10_sats')
    _10_to_100_sats: B = _at(1, '*_10_to_100_sats')
    _100_to_1k_sats: B = _at(1, '*_100_to_1k_sats')
    _1k_to_10k_sats: B = _at(1, '*_1k_to_10k_sats')
    _10k_to_100k_sats: B = _at(1, '*_10k_to_100k_sats')
    _100k_to_1m_sats: B = _at(1, '*_100k_to_1m_sats')
    _1m_to_10m_sats: B = _at(1, '*_1m_to_10m_sats')
    _10m_to_100m_sats: B = _at(1, '*_10m_to_100m_sats')
    _1_to_10_btc: B = _at(1, '*_1_to_10_btc')
    _10_to_100_btc: B = _at(1, '*_10_to_100_btc')
    _100_to_1k_btc: B = _at(1, '*_100_to_1k_btc')
    _1k_to_10k_btc: B = _at(1, '*_1k_to_10k_btc')
    _10k_to_100k_btc: B = _at(1, '*_10k_to_100k_btc')
    over_100k_btc: B = _at(1, '*_over_100k_btc')


class Utxos(_Node):
    amounts: AmountRange[Zero, Cohort] = _at((AmountRange, Zero, Cohort), '*')
    types: UtxosSpendableType = _at(UtxosSpendableType, 'script')
    post_quantum_script: PostQuantum = _at(PostQuantum, 'post_quantum_script')
    amount_gini: SeriesPattern10[Optional[Float]] = _at(SeriesPattern10, 'utxo_*_gini')


class CreationCohort(_Node, Generic[A, B, C, D, E, F]):
    supply: A = _at(0, '*')
    capital: B = _at(1, '*')
    utxos: CohortUtxos = _at(CohortUtxos, '*')
    activity: C = _at(2, '*')
    realized: D = _at(3, '*')
    unrealized: E = _at(4, '*')
    cost_basis: F = _at(5, '*')


class Entry(_Node):
    discount: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_discount')
    premium: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_premium')


class Holders(_Node):
    all: Metrics = _at(Metrics, 'supply')
    sth: CreationCohort[SharedSupply, SharedCapital, HoldersActivity, AdjustedRealized, Unrealized, HoldersCostBasis] = _at((CreationCohort, SharedSupply, SharedCapital, HoldersActivity, AdjustedRealized, Unrealized, HoldersCostBasis), 'sth')
    lth: CreationCohort[SharedSupply, SharedCapital, HoldersActivity, HoldersRealized, Unrealized, HoldersCostBasis] = _at((CreationCohort, SharedSupply, SharedCapital, HoldersActivity, HoldersRealized, Unrealized, HoldersCostBasis), 'lth')
    under_4m: CreationCohort[SharedSupply, SharedCapital, HoldersActivity, AdjustedRealized, Unrealized, HoldersCostBasis] = _at((CreationCohort, SharedSupply, SharedCapital, HoldersActivity, AdjustedRealized, Unrealized, HoldersCostBasis), '*_under_4m')
    under_6m: CreationCohort[SharedSupply, SharedCapital, HoldersActivity, AdjustedRealized, Unrealized, HoldersCostBasis] = _at((CreationCohort, SharedSupply, SharedCapital, HoldersActivity, AdjustedRealized, Unrealized, HoldersCostBasis), '*_under_6m')
    over_4m: CreationCohort[SharedSupply, SharedCapital, HoldersActivity, HoldersRealized, Unrealized, HoldersCostBasis] = _at((CreationCohort, SharedSupply, SharedCapital, HoldersActivity, HoldersRealized, Unrealized, HoldersCostBasis), '*_over_4m')
    over_6m: CreationCohort[SharedSupply, SharedCapital, HoldersActivity, HoldersRealized, Unrealized, HoldersCostBasis] = _at((CreationCohort, SharedSupply, SharedCapital, HoldersActivity, HoldersRealized, Unrealized, HoldersCostBasis), '*_over_6m')
    mvrv_z: SeriesPattern10[Optional[Float]] = _at(SeriesPattern10, 'mvrv_z')
    seller_exhaustion: SeriesPattern10[Optional[Float]] = _at(SeriesPattern10, 'seller_exhaustion')


class Vintage(_Node):
    _2009: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2009')
    _2010: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2010')
    _2011: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2011')
    _2012: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2012')
    _2013: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2013')
    _2014: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2014')
    _2015: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2015')
    _2016: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2016')
    _2017: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2017')
    _2018: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2018')
    _2019: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2019')
    _2020: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2020')
    _2021: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2021')
    _2022: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2022')
    _2023: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2023')
    _2024: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2024')
    _2025: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2025')
    _2026: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2026')
    _2027: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2027')
    _2028: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2028')


class ByHalvingEpoch(_Node):
    _0: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_0')
    _1: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_1')
    _2: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_2')
    _3: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_3')
    _4: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_4')
    _5: CreationCohort[CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis] = _at((CreationCohort, CreationSupply, CreationCapital, CreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis), '*_5')


class AgeRange(_Node, Generic[A]):
    under_1h: A = _at(0, '*_under_1h')
    _1h_to_1d: A = _at(0, '*_1h_to_1d')
    _1d_to_1w: A = _at(0, '*_1d_to_1w')
    _1w_to_1m: A = _at(0, '*_1w_to_1m')
    _1m_to_2m: A = _at(0, '*_1m_to_2m')
    _2m_to_3m: A = _at(0, '*_2m_to_3m')
    _3m_to_4m: A = _at(0, '*_3m_to_4m')
    _4m_to_5m: A = _at(0, '*_4m_to_5m')
    _5m_to_6m: A = _at(0, '*_5m_to_6m')
    _6m_to_9m: A = _at(0, '*_6m_to_9m')
    _9m_to_1y: A = _at(0, '*_9m_to_1y')
    _1y_to_18m: A = _at(0, '*_1y_to_18m')
    _18m_to_2y: A = _at(0, '*_18m_to_2y')
    _2y_to_3y: A = _at(0, '*_2y_to_3y')
    _3y_to_4y: A = _at(0, '*_3y_to_4y')
    _4y_to_5y: A = _at(0, '*_4y_to_5y')
    _5y_to_6y: A = _at(0, '*_5y_to_6y')
    _6y_to_7y: A = _at(0, '*_6y_to_7y')
    _7y_to_8y: A = _at(0, '*_7y_to_8y')
    _8y_to_10y: A = _at(0, '*_8y_to_10y')
    _10y_to_12y: A = _at(0, '*_10y_to_12y')
    _12y_to_15y: A = _at(0, '*_12y_to_15y')
    over_15y: A = _at(0, '*_over_15y')


class Coinflow(_Node):
    age_ranges: AgeRange[Range] = _at((AgeRange, Range), '*')
    cohorts: AgeAggregate[CoinflowCohort] = _at((AgeAggregate, CoinflowCohort), '*')


class Cointime(_Node):
    activity: CointimeActivity = _at(CointimeActivity, 'coinblocks')
    age_ranges: AgeRange[CointimeRange] = _at((AgeRange, CointimeRange), '*')
    cohorts: AgeAggregate[CointimeCohort] = _at((AgeAggregate, CointimeCohort), '*')
    supply: CointimeSupply = _at(CointimeSupply, 'vaulted')
    value: CointimeValue = _at(CointimeValue, 'cointime_value')
    caps: Caps = _at(Caps, 'cap')
    prices: Prices = _at(Prices, 'price')
    adjusted: Adjusted = _at(Adjusted, 'cointime_adjusted')
    reserve_risk: ReserveRisk = _at(ReserveRisk, 'reserve_risk')


class Age(_Node):
    ranges: AgeRange[CreationCohort[AgeCreationSupply, CreationCapital, AgeCreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis]] = _at((AgeRange, (CreationCohort, AgeCreationSupply, CreationCapital, AgeCreationActivity, CreationRealized, CreationUnrealized, CohortCostBasis)), '*')
    rhodl_ratio: SeriesPattern1[Optional[Ratio]] = _at(SeriesPattern1, 'rhodl_ratio')
    halving_epochs: ByHalvingEpoch = _at(ByHalvingEpoch, 'halving_epoch')
    vintages: Vintage = _at(Vintage, 'vintage')


class StratumV2(_Node):
    tagged_block_count: Flow[Count] = _at(Flow, '*')


class OutputCount(_Node):
    output_count: Flow[Count] = _at(Flow, '*')


class Sizes(_Node):
    over_42_bytes: OutputCount = _at(OutputCount, '*_42_bytes_output_count')
    over_520_bytes: OutputCount = _at(OutputCount, '*_520_bytes_output_count')
    over_10k_bytes: OutputCount = _at(OutputCount, '*_10k_bytes_output_count')


class Bucket(_Node):
    output_count: Flow[Count] = _at(Flow, '*_output_count')
    data_bytes: DataBytesSeries = _at(DataBytesSeries, '*_data')
    tx_count: Flow[Count] = _at(Flow, '*_tx_count')
    tx_share: Share = _at(Share, '*_tx_share')
    tx_vsize: Flow[VSize] = _at(Flow, '*_tx_vsize')
    fees: FeesSeries = _at(FeesSeries, '*')


class Policy(_Node):
    within_pre_v30_relay_limits: Bucket = _at(Bucket, '*_within_pre_v30_relay_limits')
    beyond_pre_v30_relay_limits: Bucket = _at(Bucket, '*_beyond_pre_v30_relay_limits')
    oversized: Bucket = _at(Bucket, '*_oversized')
    multiple: Bucket = _at(Bucket, '*_multiple')


class ByKind(_Node):
    runes: Bucket = _at(Bucket, '*_runes')
    witness_commitment: Bucket = _at(Bucket, '*_witness_commitment')
    veriblock: Bucket = _at(Bucket, '*_veriblock')
    omni: Bucket = _at(Bucket, '*_omni')
    stacks: Bucket = _at(Bucket, '*_stacks')
    blockstack: Bucket = _at(Bucket, '*_blockstack')
    colu: Bucket = _at(Bucket, '*_colu')
    open_assets: Bucket = _at(Bucket, '*_open_assets')
    komodo: Bucket = _at(Bucket, '*_komodo')
    coinspark: Bucket = _at(Bucket, '*_coinspark')
    poet: Bucket = _at(Bucket, '*_poet')
    docproof: Bucket = _at(Bucket, '*_docproof')
    factom: Bucket = _at(Bucket, '*_factom')
    eternity_wall: Bucket = _at(Bucket, '*_eternity_wall')
    memo: Bucket = _at(Bucket, '*_memo')
    bitproof: Bucket = _at(Bucket, '*_bitproof')
    ascribe: Bucket = _at(Bucket, '*_ascribe')
    stampery: Bucket = _at(Bucket, '*_stampery')
    bip47: Bucket = _at(Bucket, '*_bip47')
    bare_hash: Bucket = _at(Bucket, '*_bare_hash')
    text: Bucket = _at(Bucket, '*_text')
    empty: Bucket = _at(Bucket, '*_empty')
    unknown: Bucket = _at(Bucket, '*_unknown')


class OpReturn(_Node):
    flag: SeriesPattern22[Boolean] = _at(SeriesPattern22, 'has_*')
    output_count: Flow[Count] = _at(Flow, '*_output_count')
    data_bytes: DataBytesSeries = _at(DataBytesSeries, '*_data')
    tx_count: Flow[Count] = _at(Flow, '*_tx_count')
    tx_share: Share = _at(Share, '*_tx_share')
    tx_vsize: Flow[VSize] = _at(Flow, '*_tx_vsize')
    fees: FeesSeries = _at(FeesSeries, '*')
    protocols: ByKind = _at(ByKind, '*')
    policies: Policy = _at(Policy, '*')
    sizes: Sizes = _at(Sizes, '*_data_over')


class Spending(_Node):
    only_segwit: Flow[Count] = _at(Flow, 'only_segwit_*')
    only_legacy: Flow[Count] = _at(Flow, 'only_legacy_*')
    segwit_and_legacy: Flow[Count] = _at(Flow, 'segwit_and_legacy_*')


class Timelocks(_Node):
    height: Flow[Count] = _at(Flow, 'height_*')
    time: Flow[Count] = _at(Flow, 'time_*')
    unenforced: Flow[Count] = _at(Flow, 'unenforced_*')
    relative_height: Flow[Count] = _at(Flow, 'relative_height_*')
    relative_time: Flow[Count] = _at(Flow, 'relative_time_*')


class Payments(_Node):
    count: Flow[Count] = _at(Flow, '*')
    segwit_spending: Flow[Count] = _at(Flow, 'segwit_spending_*')
    rbf_signaling: Flow[Count] = _at(Flow, 'rbf_signaling_*')


class VsizeByEffectiveFeeRate(_Node):
    under_0p1_sat_vb: Flow[VSize] = _at(Flow, 'effective_fee_rate_under_0p1_*')
    _0p1_to_0p25_sat_vb: Flow[VSize] = _at(Flow, 'effective_fee_rate_0p1_to_0p25_*')
    _0p25_to_0p5_sat_vb: Flow[VSize] = _at(Flow, 'effective_fee_rate_0p25_to_0p5_*')
    _0p5_to_1_sat_vb: Flow[VSize] = _at(Flow, 'effective_fee_rate_0p5_to_1_*')
    _1_to_2_sat_vb: Flow[VSize] = _at(Flow, 'effective_fee_rate_1_to_2_*')
    _2_to_5_sat_vb: Flow[VSize] = _at(Flow, 'effective_fee_rate_2_to_5_*')
    _5_to_10_sat_vb: Flow[VSize] = _at(Flow, 'effective_fee_rate_5_to_10_*')
    _10_to_25_sat_vb: Flow[VSize] = _at(Flow, 'effective_fee_rate_10_to_25_*')
    _25_to_50_sat_vb: Flow[VSize] = _at(Flow, 'effective_fee_rate_25_to_50_*')
    _50_to_100_sat_vb: Flow[VSize] = _at(Flow, 'effective_fee_rate_50_to_100_*')
    _100_to_250_sat_vb: Flow[VSize] = _at(Flow, 'effective_fee_rate_100_to_250_*')
    _250_to_500_sat_vb: Flow[VSize] = _at(Flow, 'effective_fee_rate_250_to_500_*')
    _500_to_1k_sat_vb: Flow[VSize] = _at(Flow, 'effective_fee_rate_500_to_1k_*')
    over_1k_sat_vb: Flow[VSize] = _at(Flow, 'effective_fee_rate_over_1k_*')


class TxCountByFeeRate(_Node):
    under_0p1_sat_vb: Flow[Count] = _at(Flow, 'fee_rate_under_0p1_*')
    _0p1_to_0p25_sat_vb: Flow[Count] = _at(Flow, 'fee_rate_0p1_to_0p25_*')
    _0p25_to_0p5_sat_vb: Flow[Count] = _at(Flow, 'fee_rate_0p25_to_0p5_*')
    _0p5_to_1_sat_vb: Flow[Count] = _at(Flow, 'fee_rate_0p5_to_1_*')
    _1_to_2_sat_vb: Flow[Count] = _at(Flow, 'fee_rate_1_to_2_*')
    _2_to_5_sat_vb: Flow[Count] = _at(Flow, 'fee_rate_2_to_5_*')
    _5_to_10_sat_vb: Flow[Count] = _at(Flow, 'fee_rate_5_to_10_*')
    _10_to_25_sat_vb: Flow[Count] = _at(Flow, 'fee_rate_10_to_25_*')
    _25_to_50_sat_vb: Flow[Count] = _at(Flow, 'fee_rate_25_to_50_*')
    _50_to_100_sat_vb: Flow[Count] = _at(Flow, 'fee_rate_50_to_100_*')
    _100_to_250_sat_vb: Flow[Count] = _at(Flow, 'fee_rate_100_to_250_*')
    _250_to_500_sat_vb: Flow[Count] = _at(Flow, 'fee_rate_250_to_500_*')
    _500_to_1k_sat_vb: Flow[Count] = _at(Flow, 'fee_rate_500_to_1k_*')
    over_1k_sat_vb: Flow[Count] = _at(Flow, 'fee_rate_over_1k_*')


class ZeroFee(_Node):
    tx_count: Flow[Count] = _at(Flow, '*')


class Fees(_Node):
    fee: Fee = _at(Fee, '*_fee')
    fee_rate: SeriesPattern22[Optional[FeeRate]] = _at(SeriesPattern22, '*_fee_rate')
    effective_fee_rate: EffectiveFeeRate = _at(EffectiveFeeRate, '*_effective_fee_rate')
    cpfp_parent: TransactionsFlagged = _at(TransactionsFlagged, 'cpfp_parent')
    cpfp_child: TransactionsFlagged = _at(TransactionsFlagged, 'cpfp_child')
    zero_fee: ZeroFee = _at(ZeroFee, 'zero_fee_*_count')
    tx_count_by_fee_rate: TxCountByFeeRate = _at(TxCountByFeeRate, 'sat_vb_*_count')
    vsize_by_effective_fee_rate: VsizeByEffectiveFeeRate = _at(VsizeByEffectiveFeeRate, 'sat_vb_*_vsize')


class Features(_Node):
    one_input_one_output: Flow[Count] = _at(Flow, 'one_input_one_output_*_count')
    one_input_two_output: Flow[Count] = _at(Flow, 'one_input_two_output_*_count')
    bip69: Flow[Count] = _at(Flow, 'bip69_*_count')
    bip69_expected_by_chance: Flow[Optional[ExpectedCount]] = _at(Flow, 'bip69_expected_by_chance_*_count')
    scripts: TransactionsScripts = _at(TransactionsScripts, 'script')
    signatures: Signatures = _at(Signatures, 'sighash')
    segwit: TxCount = _at(TxCount, 'segwit_*')
    rbf_signaling: TransactionsFlagged = _at(TransactionsFlagged, 'rbf_signaling')
    dust_output: Flagged = _at(Flagged, 'dust_output')
    epobc: TransactionsFlagged = _at(TransactionsFlagged, 'epobc')
    one_input: TxCount = _at(TxCount, 'one_input_*')
    one_output: TxCount = _at(TxCount, 'one_output_*')


class ByType(_Node):
    p2pk: Flow[Count] = _at(Flow, 'coinbase_p2pk_*')
    p2pkh: Flow[Count] = _at(Flow, 'coinbase_p2pkh_*')
    p2ms: Flow[Count] = _at(Flow, 'coinbase_p2ms_*')
    p2sh: Flow[Count] = _at(Flow, 'coinbase_p2sh_*')
    p2wpkh: Flow[Count] = _at(Flow, 'coinbase_p2wpkh_*')
    p2wsh: Flow[Count] = _at(Flow, 'coinbase_p2wsh_*')
    p2tr: Flow[Count] = _at(Flow, 'coinbase_p2tr_*')
    p2a: Flow[Count] = _at(Flow, 'coinbase_p2a_*')
    empty_script: Flow[Count] = _at(Flow, 'coinbase_empty_script_*')
    unknown_script: Flow[Count] = _at(Flow, 'coinbase_unknown_script_*')
    op_return: Flow[Count] = _at(Flow, 'coinbase_op_return_*')


class Coinbase(_Node):
    count: Flow[Count] = _at(Flow, 'coinbase_*')
    types: ByType = _at(ByType, '*')


class OutputTypeSeries(_Node):
    value: ValueFlow = _at(ValueFlow, '*_value')
    count: Flow[Count] = _at(Flow, '*_count')
    share: Share = _at(Share, '*_share')
    tx_count: Flow[Count] = _at(Flow, '*_tx_count')
    tx_share: Share = _at(Share, '*_tx_share')


class SpentWithin(_Node):
    _1_block: Flow[Count] = _at(Flow, 'within_1_block_*')
    _6_blocks: Flow[Count] = _at(Flow, 'within_6_blocks_*')
    _144_blocks: Flow[Count] = _at(Flow, 'within_144_blocks_*')
    _2016_blocks: Flow[Count] = _at(Flow, 'within_2016_blocks_*')


class Opcodes(_Node):
    checksig: Flow[Count] = _at(Flow, 'op_checksig_*')
    checksigverify: Flow[Count] = _at(Flow, 'op_checksigverify_*')
    checkmultisig: Flow[Count] = _at(Flow, 'op_checkmultisig_*')
    checksigadd: Flow[Count] = _at(Flow, 'op_checksigadd_*')
    checklocktimeverify: Flow[Count] = _at(Flow, 'op_checklocktimeverify_*')
    checksequenceverify: Flow[Count] = _at(Flow, 'op_checksequenceverify_*')
    hash160: Flow[Count] = _at(Flow, 'op_hash160_*')
    sha256: Flow[Count] = _at(Flow, 'op_sha256_*')
    if_: Flow[Count] = _at(Flow, 'op_if_*')
    notif: Flow[Count] = _at(Flow, 'op_notif_*')


class Multisig(_Node):
    p2sh: Flow[Count] = _at(Flow, 'p2sh_*')
    p2sh_p2wsh: Flow[Count] = _at(Flow, 'p2sh_p2wsh_*')
    p2wsh: Flow[Count] = _at(Flow, 'p2wsh_*')


class NestedSegwit(_Node):
    p2wpkh: Flow[Count] = _at(Flow, 'p2sh_p2wpkh_*')
    p2wsh: Flow[Count] = _at(Flow, 'p2sh_p2wsh_*')


class Pubkeys(_Node):
    compressed: Flow[Count] = _at(Flow, 'compressed_*')
    uncompressed: Flow[Count] = _at(Flow, 'uncompressed_*')


class EcdsaSighashes(_Node):
    all: Flow[Count] = _at(Flow, 'sighash_all_*')
    none: Flow[Count] = _at(Flow, 'sighash_none_*')
    single: Flow[Count] = _at(Flow, 'sighash_single_*')
    all_anyone_can_pay: Flow[Count] = _at(Flow, 'sighash_all_anyone_can_pay_*')
    none_anyone_can_pay: Flow[Count] = _at(Flow, 'sighash_none_anyone_can_pay_*')
    single_anyone_can_pay: Flow[Count] = _at(Flow, 'sighash_single_anyone_can_pay_*')


class EcdsaLengths(_Node):
    _70_bytes: Flow[Count] = _at(Flow, 'ecdsa_70_*')
    _71_bytes: Flow[Count] = _at(Flow, 'ecdsa_71_*')
    _72_bytes: Flow[Count] = _at(Flow, 'ecdsa_72_*')
    _73_bytes: Flow[Count] = _at(Flow, 'ecdsa_73_*')
    _74_bytes: Flow[Count] = _at(Flow, 'ecdsa_74_*')
    over_74_bytes: Flow[Count] = _at(Flow, 'ecdsa_over_74_*')


class EcdsaSignatures(_Node):
    count: Flow[Count] = _at(Flow, 'ecdsa_*_count')
    bytes: Flow[Bytes] = _at(Flow, 'ecdsa_*_bytes')
    strict_der: Flow[Count] = _at(Flow, 'strict_der_ecdsa_*_count')
    low_r: Flow[Count] = _at(Flow, 'low_r_ecdsa_*_count')
    low_s: Flow[Count] = _at(Flow, 'low_s_ecdsa_*_count')
    low_r_low_s: Flow[Count] = _at(Flow, 'low_r_low_s_ecdsa_*_count')
    length: EcdsaLengths = _at(EcdsaLengths, 'bytes_*_count')
    sighash: EcdsaSighashes = _at(EcdsaSighashes, 'ecdsa_*_count')


class SchnorrSignatures(_Node):
    count: Flow[Count] = _at(Flow, '*_count')
    bytes: Flow[Bytes] = _at(Flow, '*_bytes')


class InputSignatures(_Node):
    schnorr: SchnorrSignatures = _at(SchnorrSignatures, 'schnorr_*')
    ecdsa: EcdsaSignatures = _at(EcdsaSignatures, '*')


class TypeSeries(_Node):
    count: Flow[Count] = _at(Flow, '*_count')
    share: Share = _at(Share, '*_share')
    tx_count: Flow[Count] = _at(Flow, '*_tx_count')
    tx_share: Share = _at(Share, '*_tx_share')


class Types(_Node):
    p2pk: OutputTypeSeries = _at(OutputTypeSeries, 'p2pk_*')
    p2pkh: OutputTypeSeries = _at(OutputTypeSeries, 'p2pkh_*')
    p2ms: OutputTypeSeries = _at(OutputTypeSeries, 'p2ms_*')
    p2sh: OutputTypeSeries = _at(OutputTypeSeries, 'p2sh_*')
    p2wpkh: OutputTypeSeries = _at(OutputTypeSeries, 'p2wpkh_*')
    p2wsh: OutputTypeSeries = _at(OutputTypeSeries, 'p2wsh_*')
    p2tr: OutputTypeSeries = _at(OutputTypeSeries, 'p2tr_*')
    p2a: OutputTypeSeries = _at(OutputTypeSeries, 'p2a_*')
    empty_script: OutputTypeSeries = _at(OutputTypeSeries, 'empty_script_*')
    unknown_script: OutputTypeSeries = _at(OutputTypeSeries, 'unknown_script_*')
    op_return: TypeSeries = _at(TypeSeries, 'op_return_*')


class Outputs(_Node):
    spending_txin_index: SeriesPattern26[TxInIndex] = _at(SeriesPattern26, 'spending_txin_index')
    spending_txin_height: SeriesPattern26[Height] = _at(SeriesPattern26, 'spending_txin_height')
    count: InputsFlowStats = _at(InputsFlowStats, '*_count')
    per_second: Windows[Optional[PerSecond]] = _at(Windows, 'outputs_per_second')
    non_op_return_count: Flow[Count] = _at(Flow, 'non_op_return_*_count')
    types: Types = _at(Types, '*')
    op_return_value: ValueFlow = _at(ValueFlow, 'op_return_value')
    coinbase: Coinbase = _at(Coinbase, '*_count')
    pubkeys: Pubkeys = _at(Pubkeys, 'pubkey_in_*_count')


class SpendableType(_Node):
    p2pk: TypeSeries = _at(TypeSeries, 'p2pk_*')
    p2pkh: TypeSeries = _at(TypeSeries, 'p2pkh_*')
    p2ms: TypeSeries = _at(TypeSeries, 'p2ms_*')
    p2sh: TypeSeries = _at(TypeSeries, 'p2sh_*')
    p2wpkh: TypeSeries = _at(TypeSeries, 'p2wpkh_*')
    p2wsh: TypeSeries = _at(TypeSeries, 'p2wsh_*')
    p2tr: TypeSeries = _at(TypeSeries, 'p2tr_*')
    p2a: TypeSeries = _at(TypeSeries, 'p2a_*')
    empty_script: TypeSeries = _at(TypeSeries, 'empty_script_*')
    unknown_script: TypeSeries = _at(TypeSeries, 'unknown_script_*')


class FlowStats(_Node, Generic[A, B]):
    block: SeriesPattern20[A] = _at(SeriesPattern20, '*')
    cumulative: SeriesPattern1[A] = _at(SeriesPattern1, '*_cumulative')
    sum: Windows[A] = _at(Windows, '*_sum')
    avg: Windows[B] = _at(Windows, '*_avg')
    min: Windows[A] = _at(Windows, '*_min')
    max: Windows[A] = _at(Windows, '*_max')
    p10: Windows[A] = _at(Windows, '*_p10')
    p25: Windows[A] = _at(Windows, '*_p25')
    median: Windows[A] = _at(Windows, '*_median')
    p75: Windows[A] = _at(Windows, '*_p75')
    p90: Windows[A] = _at(Windows, '*_p90')


class Averaged(_Node, Generic[A, B]):
    block: SeriesPattern1[A] = _at(SeriesPattern1, '*')
    cumulative: SeriesPattern1[A] = _at(SeriesPattern1, '*_cumulative')
    sum: Windows[A] = _at(Windows, '*_sum')
    avg: Windows[B] = _at(Windows, '*_avg')


class EventCount(_Node, Generic[A]):
    count: A = _at(0, '*_count')
    share: Share = _at(Share, '*_share')


class ReuseEvents(_Node):
    outputs: EventCount[Flow[Count]] = _at((EventCount, Flow), '*_output_to_exposed_address')
    inputs: EventCount[Flow[Count]] = _at((EventCount, Flow), '*_input_from_exposed_address')
    active: EventCount[Averaged[Count, Optional[CountFract]]] = _at((EventCount, Averaged), '*_active_exposed_address')


class AddressesReuse(_Node):
    count: FundedTotal = _at(FundedTotal, '*')
    supply: PredicateSupply = _at(PredicateSupply, '*_exposed_address')
    events: ReuseEvents = _at(ReuseEvents, '*')
    last_signed: LastSigned = _at(LastSigned, '*_last_signed')


class Reuse(_Node):
    count: FundedTotal = _at(FundedTotal, '')
    supply: PredicateSupply = _at(PredicateSupply, '*_address')
    events: ReuseEvents = _at(ReuseEvents, '')
    last_signed: LastSigned = _at(LastSigned, 'last_signed')
    all: CohortSupply = _at(CohortSupply, '*')
    inflow: ValueFlow = _at(ValueFlow, '*_address_inflow')
    revealed: ValueFlow = _at(ValueFlow, '*_address_revealed')
    outflow: ValueFlow = _at(ValueFlow, '*_address_outflow')
    top: TopExposed = _at(TopExposed, '*_address')
    half_address_count: SeriesPattern1[Count] = _at(SeriesPattern1, '*_address_supply_half_address_count')
    outflow_to_hidden_address: ValueFlow = _at(ValueFlow, '*_address_outflow_to_hidden_address')
    p2pk_outflow_to_hidden_address: ValueFlow = _at(ValueFlow, 'p2pk_*_address_outflow_to_hidden_address')
    never_spent: NeverSpent = _at(NeverSpent, 'never_spent_*_address')


class RespentEvents(_Node):
    outputs: EventCount[Flow[Count]] = _at((EventCount, Flow), '*_output_to_respent_address')
    inputs: EventCount[Flow[Count]] = _at((EventCount, Flow), '*_input_from_respent_address')
    active: EventCount[Averaged[Count, Optional[CountFract]]] = _at((EventCount, Averaged), '*_active_respent_address')


class Respent(_Node):
    count: RespentCount = _at(RespentCount, '*')
    supply: PredicateSupply = _at(PredicateSupply, '*_respent_address')
    events: RespentEvents = _at(RespentEvents, '*')


class ReusedEvents(_Node):
    outputs: EventCount[Flow[Count]] = _at((EventCount, Flow), '*_output_to_reused_address')
    inputs: EventCount[Flow[Count]] = _at((EventCount, Flow), '*_input_from_reused_address')
    active: EventCount[Averaged[Count, Optional[CountFract]]] = _at((EventCount, Averaged), '*_active_reused_address')


class AddressesReused(_Node):
    count: ReusedCount = _at(ReusedCount, '*')
    supply: PredicateSupply = _at(PredicateSupply, '*_reused_address')
    events: ReusedEvents = _at(ReusedEvents, '*')


class Reused(_Node):
    count: ReusedCount = _at(ReusedCount, '')
    supply: PredicateSupply = _at(PredicateSupply, 'reused_*')
    events: ReusedEvents = _at(ReusedEvents, '')
    direct: OutputCount = _at(OutputCount, 'output_back_to_input_*_count')


class AddressesActivity(_Node):
    reactivated: Averaged[Count, Optional[CountFract]] = _at(Averaged, '*_reactivated_address_count')
    sending: Averaged[Count, Optional[CountFract]] = _at(Averaged, '*_sending_address_count')
    receiving: Averaged[Count, Optional[CountFract]] = _at(Averaged, '*_receiving_address_count')
    bidirectional: Averaged[Count, Optional[CountFract]] = _at(Averaged, '*_bidirectional_address_count')
    active: Averaged[Count, Optional[CountFract]] = _at(Averaged, '*_active_address_count')


class AddressSeries(_Node):
    funded: WithDelta[Count, CountSigned] = _at(WithDelta, '*_funded_address_count')
    empty: SeriesPattern1[Count] = _at(SeriesPattern1, '*_empty_address_count')
    total: SeriesPattern1[Count] = _at(SeriesPattern1, '*_total_address_count')
    new: NewAddressCount = _at(NewAddressCount, '*_new_address_count')
    activity: AddressesActivity = _at(AddressesActivity, '*')
    avg_balance: Value = _at(Value, '*_address_balance_avg')
    reused: AddressesReused = _at(AddressesReused, '*')
    respent: Respent = _at(Respent, '*')
    exposed: AddressesReuse = _at(AddressesReuse, '*')


class AddressType(_Node):
    p2pk: AddressSeries = _at(AddressSeries, '*')
    p2pkh: AddressSeries = _at(AddressSeries, 'p2pkh')
    p2sh: AddressSeries = _at(AddressSeries, 'p2sh')
    p2wpkh: AddressSeries = _at(AddressSeries, 'p2wpkh')
    p2wsh: AddressSeries = _at(AddressSeries, 'p2wsh')
    p2tr: AddressSeries = _at(AddressSeries, 'p2tr')


class Addresses(_Node):
    funded: WithDelta[Count, CountSigned] = _at(WithDelta, 'funded_*_count')
    empty: SeriesPattern1[Count] = _at(SeriesPattern1, 'empty_*_count')
    total: SeriesPattern1[Count] = _at(SeriesPattern1, 'total_*_count')
    new: NewAddressCount = _at(NewAddressCount, 'new_*_count')
    activity: AddressesActivity = _at(AddressesActivity, '')
    avg_balance: Value = _at(Value, '*_balance_avg')
    reused: Reused = _at(Reused, '*')
    respent: Respent = _at(Respent, '')
    exposed: Reuse = _at(Reuse, 'exposed')
    supply: CohortSupply = _at(CohortSupply, '*')
    capital: CapitalViews = _at(CapitalViews, '*')
    types: AddressType = _at(AddressType, 'p2pk')
    hidden: Hidden = _at(Hidden, 'hidden_*_outflow')
    balances: AmountRange[ZeroBalance, Balance] = _at((AmountRange, ZeroBalance, Balance), 'balance')


class CumulativeFlow(_Node):
    block: SeriesPattern4[Count] = _at(SeriesPattern4, '*')
    cumulative: SeriesPattern1[Count] = _at(SeriesPattern1, '*_cumulative')
    sum: Windows[Count] = _at(Windows, '*_sum')


class Antpool(_Node):
    block_count: CumulativeFlow = _at(CumulativeFlow, '*')


class Groups(_Node):
    antpool: Antpool = _at(Antpool, '*')


class Pool(_Node):
    block_count: CumulativeFlow = _at(CumulativeFlow, '*_block_count')
    block_share: Share = _at(Share, '*_block_share')
    coinbase: Amount = _at(Amount, '*_coinbase')
    fees: PoolFees = _at(PoolFees, '*_fees')
    empty_block_count: CumulativeFlow = _at(CumulativeFlow, '*_empty_block_count')
    bip54_coinbase_locktime_block_count: CumulativeFlow = _at(CumulativeFlow, '*_bip54_coinbase_locktime_block_count')
    nonzero_coinbase_locktime_block_count: CumulativeFlow = _at(CumulativeFlow, '*_nonzero_coinbase_locktime_block_count')
    fee_rate_under_0p1_sat_vb_tx_count: CumulativeFlow = _at(CumulativeFlow, '*_fee_rate_under_0p1_sat_vb_tx_count')
    hashrate: Windows[Optional[Hashrate]] = _at(Windows, '*_hashrate')


class Pools(_Node):
    block_pool: SeriesPattern20[PoolSlug] = _at(SeriesPattern20, 'block_*')
    unknown: Pool = _at(Pool, '*_unknown')
    blockfills: Pool = _at(Pool, '*_blockfills')
    ultimuspool: Pool = _at(Pool, '*_ultimuspool')
    terrapool: Pool = _at(Pool, '*_terrapool')
    luxor: Pool = _at(Pool, '*_luxor')
    _1thash: Pool = _at(Pool, '*_1thash')
    cloverpool: Pool = _at(Pool, '*_cloverpool')
    bitfarms: Pool = _at(Pool, '*_bitfarms')
    huobipool: Pool = _at(Pool, '*_huobipool')
    wayicn: Pool = _at(Pool, '*_wayicn')
    canoepool: Pool = _at(Pool, '*_canoepool')
    btctop: Pool = _at(Pool, '*_btctop')
    bitcoincom: Pool = _at(Pool, '*_bitcoincom')
    _175btc: Pool = _at(Pool, '*_175btc')
    gbminers: Pool = _at(Pool, '*_gbminers')
    axbt: Pool = _at(Pool, '*_axbt')
    asicminer: Pool = _at(Pool, '*_asicminer')
    bitminter: Pool = _at(Pool, '*_bitminter')
    bitcoinrussia: Pool = _at(Pool, '*_bitcoinrussia')
    btcserv: Pool = _at(Pool, '*_btcserv')
    simplecoinus: Pool = _at(Pool, '*_simplecoinus')
    btcguild: Pool = _at(Pool, '*_btcguild')
    eligius: Pool = _at(Pool, '*_eligius')
    ozcoin: Pool = _at(Pool, '*_ozcoin')
    eclipsemc: Pool = _at(Pool, '*_eclipsemc')
    maxbtc: Pool = _at(Pool, '*_maxbtc')
    triplemining: Pool = _at(Pool, '*_triplemining')
    coinlab: Pool = _at(Pool, '*_coinlab')
    _50btc: Pool = _at(Pool, '*_50btc')
    ghashio: Pool = _at(Pool, '*_ghashio')
    stminingcorp: Pool = _at(Pool, '*_stminingcorp')
    bitparking: Pool = _at(Pool, '*_bitparking')
    mmpool: Pool = _at(Pool, '*_mmpool')
    polmine: Pool = _at(Pool, '*_polmine')
    kncminer: Pool = _at(Pool, '*_kncminer')
    bitalo: Pool = _at(Pool, '*_bitalo')
    f2pool: Pool = _at(Pool, '*_f2pool')
    hhtt: Pool = _at(Pool, '*_hhtt')
    megabigpower: Pool = _at(Pool, '*_megabigpower')
    mtred: Pool = _at(Pool, '*_mtred')
    nmcbit: Pool = _at(Pool, '*_nmcbit')
    yourbtcnet: Pool = _at(Pool, '*_yourbtcnet')
    givemecoins: Pool = _at(Pool, '*_givemecoins')
    braiinspool: Pool = _at(Pool, '*_braiinspool')
    antpool: Pool = _at(Pool, '*_antpool')
    multicoinco: Pool = _at(Pool, '*_multicoinco')
    bcpoolio: Pool = _at(Pool, '*_bcpoolio')
    cointerra: Pool = _at(Pool, '*_cointerra')
    kanopool: Pool = _at(Pool, '*_kanopool')
    solock: Pool = _at(Pool, '*_solock')
    ckpool: Pool = _at(Pool, '*_ckpool')
    nicehash: Pool = _at(Pool, '*_nicehash')
    bitclub: Pool = _at(Pool, '*_bitclub')
    bitcoinaffiliatenetwork: Pool = _at(Pool, '*_bitcoinaffiliatenetwork')
    btcc: Pool = _at(Pool, '*_btcc')
    bwpool: Pool = _at(Pool, '*_bwpool')
    exxbw: Pool = _at(Pool, '*_exxbw')
    bitsolo: Pool = _at(Pool, '*_bitsolo')
    bitfury: Pool = _at(Pool, '*_bitfury')
    _21inc: Pool = _at(Pool, '*_21inc')
    digitalbtc: Pool = _at(Pool, '*_digitalbtc')
    _8baochi: Pool = _at(Pool, '*_8baochi')
    mybtccoinpool: Pool = _at(Pool, '*_mybtccoinpool')
    tbdice: Pool = _at(Pool, '*_tbdice')
    hashpool: Pool = _at(Pool, '*_hashpool')
    nexious: Pool = _at(Pool, '*_nexious')
    bravomining: Pool = _at(Pool, '*_bravomining')
    hotpool: Pool = _at(Pool, '*_hotpool')
    okexpool: Pool = _at(Pool, '*_okexpool')
    bcmonster: Pool = _at(Pool, '*_bcmonster')
    _1hash: Pool = _at(Pool, '*_1hash')
    bixin: Pool = _at(Pool, '*_bixin')
    tatmaspool: Pool = _at(Pool, '*_tatmaspool')
    viabtc: Pool = _at(Pool, '*_viabtc')
    connectbtc: Pool = _at(Pool, '*_connectbtc')
    batpool: Pool = _at(Pool, '*_batpool')
    waterhole: Pool = _at(Pool, '*_waterhole')
    dcexploration: Pool = _at(Pool, '*_dcexploration')
    dcex: Pool = _at(Pool, '*_dcex')
    btpool: Pool = _at(Pool, '*_btpool')
    _58coin: Pool = _at(Pool, '*_58coin')
    bitcoinindia: Pool = _at(Pool, '*_bitcoinindia')
    shawnp0wers: Pool = _at(Pool, '*_shawnp0wers')
    phashio: Pool = _at(Pool, '*_phashio')
    rigpool: Pool = _at(Pool, '*_rigpool')
    haozhuzhu: Pool = _at(Pool, '*_haozhuzhu')
    _7pool: Pool = _at(Pool, '*_7pool')
    miningkings: Pool = _at(Pool, '*_miningkings')
    hashbx: Pool = _at(Pool, '*_hashbx')
    dpool: Pool = _at(Pool, '*_dpool')
    rawpool: Pool = _at(Pool, '*_rawpool')
    haominer: Pool = _at(Pool, '*_haominer')
    helix: Pool = _at(Pool, '*_helix')
    bitcoinukraine: Pool = _at(Pool, '*_bitcoinukraine')
    poolin: Pool = _at(Pool, '*_poolin')
    secretsuperstar: Pool = _at(Pool, '*_secretsuperstar')
    tigerpoolnet: Pool = _at(Pool, '*_tigerpoolnet')
    sigmapoolcom: Pool = _at(Pool, '*_sigmapoolcom')
    okpooltop: Pool = _at(Pool, '*_okpooltop')
    hummerpool: Pool = _at(Pool, '*_hummerpool')
    tangpool: Pool = _at(Pool, '*_tangpool')
    bytepool: Pool = _at(Pool, '*_bytepool')
    spiderpool: Pool = _at(Pool, '*_spiderpool')
    novablock: Pool = _at(Pool, '*_novablock')
    miningcity: Pool = _at(Pool, '*_miningcity')
    binancepool: Pool = _at(Pool, '*_binancepool')
    minerium: Pool = _at(Pool, '*_minerium')
    lubiancom: Pool = _at(Pool, '*_lubiancom')
    okkong: Pool = _at(Pool, '*_okkong')
    aaopool: Pool = _at(Pool, '*_aaopool')
    emcdpool: Pool = _at(Pool, '*_emcdpool')
    foundryusa: Pool = _at(Pool, '*_foundryusa')
    sbicrypto: Pool = _at(Pool, '*_sbicrypto')
    arkpool: Pool = _at(Pool, '*_arkpool')
    purebtccom: Pool = _at(Pool, '*_purebtccom')
    marapool: Pool = _at(Pool, '*_marapool')
    kucoinpool: Pool = _at(Pool, '*_kucoinpool')
    entrustcharitypool: Pool = _at(Pool, '*_entrustcharitypool')
    okminer: Pool = _at(Pool, '*_okminer')
    titan: Pool = _at(Pool, '*_titan')
    pegapool: Pool = _at(Pool, '*_pegapool')
    btcnuggets: Pool = _at(Pool, '*_btcnuggets')
    cloudhashing: Pool = _at(Pool, '*_cloudhashing')
    digitalxmintsy: Pool = _at(Pool, '*_digitalxmintsy')
    telco214: Pool = _at(Pool, '*_telco214')
    btcpoolparty: Pool = _at(Pool, '*_btcpoolparty')
    multipool: Pool = _at(Pool, '*_multipool')
    transactioncoinmining: Pool = _at(Pool, '*_transactioncoinmining')
    btcdig: Pool = _at(Pool, '*_btcdig')
    trickysbtcpool: Pool = _at(Pool, '*_trickysbtcpool')
    btcmp: Pool = _at(Pool, '*_btcmp')
    eobot: Pool = _at(Pool, '*_eobot')
    unomp: Pool = _at(Pool, '*_unomp')
    patels: Pool = _at(Pool, '*_patels')
    gogreenlight: Pool = _at(Pool, '*_gogreenlight')
    bitcoinindiapool: Pool = _at(Pool, '*_bitcoinindiapool')
    ekanembtc: Pool = _at(Pool, '*_ekanembtc')
    canoe: Pool = _at(Pool, '*_canoe')
    tiger: Pool = _at(Pool, '*_tiger')
    _1m1x: Pool = _at(Pool, '*_1m1x')
    zulupool: Pool = _at(Pool, '*_zulupool')
    secpool: Pool = _at(Pool, '*_secpool')
    ocean: Pool = _at(Pool, '*_ocean')
    whitepool: Pool = _at(Pool, '*_whitepool')
    wiz: Pool = _at(Pool, '*_wiz')
    wk057: Pool = _at(Pool, '*_wk057')
    futurebitapollosolo: Pool = _at(Pool, '*_futurebitapollosolo')
    carbonnegative: Pool = _at(Pool, '*_carbonnegative')
    portlandhodl: Pool = _at(Pool, '*_portlandhodl')
    phoenix: Pool = _at(Pool, '*_phoenix')
    neopool: Pool = _at(Pool, '*_neopool')
    maxipool: Pool = _at(Pool, '*_maxipool')
    bitfufupool: Pool = _at(Pool, '*_bitfufupool')
    gdpool: Pool = _at(Pool, '*_gdpool')
    miningdutch: Pool = _at(Pool, '*_miningdutch')
    publicpool: Pool = _at(Pool, '*_publicpool')
    miningsquared: Pool = _at(Pool, '*_miningsquared')
    innopolistech: Pool = _at(Pool, '*_innopolistech')
    btclab: Pool = _at(Pool, '*_btclab')
    parasite: Pool = _at(Pool, '*_parasite')
    redrockpool: Pool = _at(Pool, '*_redrockpool')
    est3lar: Pool = _at(Pool, '*_est3lar')
    braiinssolo: Pool = _at(Pool, '*_braiinssolo')
    solopoolcom: Pool = _at(Pool, '*_solopoolcom')
    noderunners: Pool = _at(Pool, '*_noderunners')
    dmnd: Pool = _at(Pool, '*_dmnd')
    trustpool: Pool = _at(Pool, '*_trustpool')
    _2miners: Pool = _at(Pool, '*_2miners')
    concentration: Concentration = _at(Concentration, 'pools_block_count')
    concentration_grouped: Concentration = _at(Concentration, 'pools_antpool_group_as_one_block_count')
    top_pool: SeriesPattern10[PoolSlug] = _at(SeriesPattern10, 'top_*')
    groups: Groups = _at(Groups, '*_antpool_group_block_count')
    stratum_v2: StratumV2 = _at(StratumV2, 'stratum_v2_tagged_block_count')


class Inputs(_Node):
    count: InputsFlowStats = _at(InputsFlowStats, 'input_*')
    per_second: Windows[Optional[PerSecond]] = _at(Windows, 'inputs_per_second')
    types: SpendableType = _at(SpendableType, 'input')
    signatures: InputSignatures = _at(InputSignatures, 'signature')
    pubkeys: Pubkeys = _at(Pubkeys, 'pubkey_in_input_*')
    nested_segwit: NestedSegwit = _at(NestedSegwit, 'input_*')
    multisig: Multisig = _at(Multisig, 'multisig_input_*')
    opcodes: Opcodes = _at(Opcodes, 'in_input_*')
    p2tr_script_path: Flow[Count] = _at(Flow, 'p2tr_script_path_input_*')
    inscriptions: Flow[Count] = _at(Flow, 'inscription_input_*')
    spent_within: SpentWithin = _at(SpentWithin, 'spent_utxo_*')
    same_block: Flow[Count] = _at(Flow, 'same_block_spent_utxo_*')
    coinbase_witness: CumulativeFlow = _at(CumulativeFlow, 'coinbase_witness_block_*')
    spent_txout_height: SeriesPattern24[Height] = _at(SeriesPattern24, 'spent_txout_height')


class CoinbaseLocktime(_Node):
    nonzero: CumulativeFlow = _at(CumulativeFlow, 'nonzero_*')
    bip54: CumulativeFlow = _at(CumulativeFlow, 'bip54_*')


class VersionNumbers(_Node):
    v2: CumulativeFlow = _at(CumulativeFlow, 'version_2_*')
    v3: CumulativeFlow = _at(CumulativeFlow, 'version_3_*')
    v4: CumulativeFlow = _at(CumulativeFlow, 'version_4_*')


class VersionBits(_Node):
    bit0: CumulativeFlow = _at(CumulativeFlow, '*_0_block_count')
    bit1: CumulativeFlow = _at(CumulativeFlow, '*_1_block_count')
    bit2: CumulativeFlow = _at(CumulativeFlow, '*_2_block_count')
    bit3: CumulativeFlow = _at(CumulativeFlow, '*_3_block_count')
    bit4: CumulativeFlow = _at(CumulativeFlow, '*_4_block_count')
    bit5: CumulativeFlow = _at(CumulativeFlow, '*_5_block_count')
    bit6: CumulativeFlow = _at(CumulativeFlow, '*_6_block_count')
    bit7: CumulativeFlow = _at(CumulativeFlow, '*_7_block_count')
    bit8: CumulativeFlow = _at(CumulativeFlow, '*_8_block_count')
    bit9: CumulativeFlow = _at(CumulativeFlow, '*_9_block_count')
    bit10: CumulativeFlow = _at(CumulativeFlow, '*_10_block_count')
    bit11: CumulativeFlow = _at(CumulativeFlow, '*_11_block_count')
    bit12: CumulativeFlow = _at(CumulativeFlow, '*_12_block_count')


class Blocks(_Node):
    count: CumulativeFlow = _at(CumulativeFlow, '*_count')
    interval: Averaged[Seconds, Optional[SecondsFract]] = _at(Averaged, '*_interval')
    size: FlowStats[Bytes, Optional[BytesFract]] = _at(FlowStats, '*_size')
    weight: FlowStats[Weight, Optional[WeightFract]] = _at(FlowStats, '*_weight')
    sigop_cost: Flow[SigOps] = _at(Flow, '*_sigop_cost')
    fullness: Fullness = _at(Fullness, '*_fullness')
    difficulty: BlocksDifficulty = _at(BlocksDifficulty, 'difficulty')
    halving: Halving = _at(Halving, 'halving')
    empty_count: CumulativeFlow = _at(CumulativeFlow, 'empty_*_count')
    work: Flow[Optional[Work]] = _at(Flow, '*_work')
    version_bits: VersionBits = _at(VersionBits, 'version_bit')
    version_numbers: VersionNumbers = _at(VersionNumbers, 'or_higher_*_count')
    coinbase_locktime: CoinbaseLocktime = _at(CoinbaseLocktime, 'coinbase_locktime_*_count')
    coinbase_extra_nonce: SeriesPattern21[Count] = _at(SeriesPattern21, 'coinbase_extra_nonce')


class Price(_Node):
    open: SeriesPattern3[Optional[Dollars]] = _at(SeriesPattern3, '*_open')
    high: SeriesPattern3[Optional[Dollars]] = _at(SeriesPattern3, '*_high')
    low: SeriesPattern3[Optional[Dollars]] = _at(SeriesPattern3, '*_low')
    close: SeriesPattern3[Optional[Dollars]] = _at(SeriesPattern3, '*_close')
    ohlc: SeriesPattern3[OHLCDollars] = _at(SeriesPattern3, '*_ohlc')
    spot: SeriesPattern1[Optional[Dollars]] = _at(SeriesPattern1, '*')
    sats_per_dollar: SeriesPattern2[Sats] = _at(SeriesPattern2, 'sats_per_dollar')


class Timestamps(_Node):
    monotonic: SeriesPattern20[Timestamp] = _at(SeriesPattern20, '*_monotonic')
    period_start: SeriesPattern3[Timestamp] = _at(SeriesPattern3, '*')


class TxoutIndex(_Node):
    identity: SeriesPattern25[TxOutIndex] = _at(SeriesPattern25, '*')


class TxinIndex(_Node):
    identity: SeriesPattern23[TxInIndex] = _at(SeriesPattern23, '*')


class MappingsTxIndex(_Node):
    identity: SeriesPattern22[TxIndex] = _at(SeriesPattern22, '*_index')
    input_count: SeriesPattern22[Count] = _at(SeriesPattern22, '*_input_count')
    output_count: SeriesPattern22[Count] = _at(SeriesPattern22, '*_output_count')


class MappingsYear10(_Node):
    date: SeriesPattern17[Date] = _at(SeriesPattern17, '*')
    first_height: SeriesPattern17[Height] = _at(SeriesPattern17, 'first_height')


class MappingsYear1(_Node):
    date: SeriesPattern16[Date] = _at(SeriesPattern16, '*')
    first_height: SeriesPattern16[Height] = _at(SeriesPattern16, 'first_height')


class MappingsMonth6(_Node):
    date: SeriesPattern15[Date] = _at(SeriesPattern15, '*')
    first_height: SeriesPattern15[Height] = _at(SeriesPattern15, 'first_height')


class MappingsMonth3(_Node):
    date: SeriesPattern14[Date] = _at(SeriesPattern14, '*')
    first_height: SeriesPattern14[Height] = _at(SeriesPattern14, 'first_height')


class MappingsMonth1(_Node):
    date: SeriesPattern13[Date] = _at(SeriesPattern13, '*')
    first_height: SeriesPattern13[Height] = _at(SeriesPattern13, 'first_height')


class MappingsWeek1(_Node):
    date: SeriesPattern12[Date] = _at(SeriesPattern12, '*')
    first_height: SeriesPattern12[Height] = _at(SeriesPattern12, 'first_height')


class MappingsDay3(_Node):
    date: SeriesPattern11[Date] = _at(SeriesPattern11, '*')
    first_height: SeriesPattern11[Height] = _at(SeriesPattern11, 'first_height')


class MappingsDay1(_Node):
    date: SeriesPattern10[Date] = _at(SeriesPattern10, '*')
    first_height: SeriesPattern10[Height] = _at(SeriesPattern10, 'first_height')


class MappingsHour12(_Node):
    first_height: SeriesPattern9[Height] = _at(SeriesPattern9, '*')


class MappingsHour4(_Node):
    first_height: SeriesPattern8[Height] = _at(SeriesPattern8, '*')


class MappingsHour1(_Node):
    first_height: SeriesPattern7[Height] = _at(SeriesPattern7, '*')


class MappingsMinute30(_Node):
    first_height: SeriesPattern6[Height] = _at(SeriesPattern6, '*')


class MappingsMinute10(_Node):
    first_height: SeriesPattern5[Height] = _at(SeriesPattern5, '*')


class MappingsHalvingEpoch(_Node):
    first_height: SeriesPattern18[Height] = _at(SeriesPattern18, '*')


class MappingsDifficultyEpoch(_Node):
    first_height: SeriesPattern19[Height] = _at(SeriesPattern19, '*')


class MappingsHeight(_Node):
    minute10: SeriesPattern20[Minute10] = _at(SeriesPattern20, '*_minute10')
    minute30: SeriesPattern20[Minute30] = _at(SeriesPattern20, '*_minute30')
    hour1: SeriesPattern20[Hour1] = _at(SeriesPattern20, '*_hour1')
    hour4: SeriesPattern20[Hour4] = _at(SeriesPattern20, '*_hour4')
    hour12: SeriesPattern20[Hour12] = _at(SeriesPattern20, '*_hour12')
    day1: SeriesPattern20[Day1] = _at(SeriesPattern20, '*_day1')
    day3: SeriesPattern20[Day3] = _at(SeriesPattern20, '*_day3')
    difficulty_epoch: SeriesPattern20[DifficultyEpoch] = _at(SeriesPattern20, 'difficulty_epoch')
    halving_epoch: SeriesPattern20[HalvingEpoch] = _at(SeriesPattern20, 'halving_epoch')
    week1: SeriesPattern20[Week1] = _at(SeriesPattern20, '*_week1')
    month1: SeriesPattern20[Month1] = _at(SeriesPattern20, '*_month1')
    month3: SeriesPattern20[Month3] = _at(SeriesPattern20, '*_month3')
    month6: SeriesPattern20[Month6] = _at(SeriesPattern20, '*_month6')
    year1: SeriesPattern20[Year1] = _at(SeriesPattern20, '*_year1')
    year10: SeriesPattern20[Year10] = _at(SeriesPattern20, '*_year10')


class MappingsOpReturn(_Node):
    identity: SeriesPattern28[OpReturnOutputIndex] = _at(SeriesPattern28, '*')


class MappingsUnknownScript(_Node):
    identity: SeriesPattern38[UnknownScriptOutputIndex] = _at(SeriesPattern38, '*')


class EmptyScript(_Node):
    identity: SeriesPattern27[EmptyScriptOutputIndex] = _at(SeriesPattern27, '*')


class MappingsP2ms(_Node):
    identity: SeriesPattern30[P2MSOutputIndex] = _at(SeriesPattern30, '*')


class Script(_Node):
    p2ms: MappingsP2ms = _at(MappingsP2ms, 'p2ms_*')
    empty_script: EmptyScript = _at(EmptyScript, 'empty_script_*')
    unknown_script: MappingsUnknownScript = _at(MappingsUnknownScript, 'unknown_script_*')
    op_return: MappingsOpReturn = _at(MappingsOpReturn, 'op_return_*')


class MappingsP2a(_Node):
    identity: SeriesPattern29[P2AAddressIndex] = _at(SeriesPattern29, '*_index')
    address: SeriesPattern29[Address] = _at(SeriesPattern29, '*')


class MappingsP2tr(_Node):
    identity: SeriesPattern35[P2TRAddressIndex] = _at(SeriesPattern35, '*_index')
    address: SeriesPattern35[Address] = _at(SeriesPattern35, '*')


class MappingsP2wsh(_Node):
    identity: SeriesPattern37[P2WSHAddressIndex] = _at(SeriesPattern37, '*_index')
    address: SeriesPattern37[Address] = _at(SeriesPattern37, '*')


class MappingsP2wpkh(_Node):
    identity: SeriesPattern36[P2WPKHAddressIndex] = _at(SeriesPattern36, '*_index')
    address: SeriesPattern36[Address] = _at(SeriesPattern36, '*')


class MappingsP2sh(_Node):
    identity: SeriesPattern34[P2SHAddressIndex] = _at(SeriesPattern34, '*_index')
    address: SeriesPattern34[Address] = _at(SeriesPattern34, '*')


class MappingsP2pkh(_Node):
    identity: SeriesPattern33[P2PKHAddressIndex] = _at(SeriesPattern33, '*_index')
    address: SeriesPattern33[Address] = _at(SeriesPattern33, '*')


class MappingsP2pk33(_Node):
    identity: SeriesPattern31[P2PK33AddressIndex] = _at(SeriesPattern31, '*_index')
    address: SeriesPattern31[Address] = _at(SeriesPattern31, '*')


class MappingsP2pk65(_Node):
    identity: SeriesPattern32[P2PK65AddressIndex] = _at(SeriesPattern32, '*_index')
    address: SeriesPattern32[Address] = _at(SeriesPattern32, '*')


class IndexerOpReturn(_Node):
    first_index: SeriesPattern20[OpReturnOutputIndex] = _at(SeriesPattern20, 'first_*_output_index')
    tx_index: SeriesPattern28[TxIndex] = _at(SeriesPattern28, '*_output_tx_index')
    protocol: SeriesPattern28[OpReturnKind] = _at(SeriesPattern28, '*_protocol')
    post_op_return_bytes: SeriesPattern28[Bytes] = _at(SeriesPattern28, 'post_*_bytes')


class IndexerUnknownScript(_Node):
    first_index: SeriesPattern20[UnknownScriptOutputIndex] = _at(SeriesPattern20, 'first_*_output_index')
    tx_index: SeriesPattern38[TxIndex] = _at(SeriesPattern38, '*_output_tx_index')
    legacy_sigop_cost: SeriesPattern38[SigOps] = _at(SeriesPattern38, '*_legacy_sigop_cost')


class ScriptType(_Node):
    first_index: SeriesPattern20[EmptyScriptOutputIndex] = _at(SeriesPattern20, 'first_*_index')
    tx_index: SeriesPattern27[TxIndex] = _at(SeriesPattern27, '*_tx_index')


class IndexerP2ms(_Node):
    first_index: SeriesPattern20[P2MSOutputIndex] = _at(SeriesPattern20, 'first_*_output_index')
    tx_index: SeriesPattern30[TxIndex] = _at(SeriesPattern30, '*_output_tx_index')
    legacy_sigop_cost: SeriesPattern30[SigOps] = _at(SeriesPattern30, '*_legacy_sigop_cost')


class Scripts(_Node):
    p2ms: IndexerP2ms = _at(IndexerP2ms, 'p2ms')
    empty_script: ScriptType = _at(ScriptType, 'empty_*_output')
    unknown_script: IndexerUnknownScript = _at(IndexerUnknownScript, 'unknown_*')


class IndexerP2a(_Node):
    first_index: SeriesPattern20[P2AAddressIndex] = _at(SeriesPattern20, 'first_*_address_index')
    bytes: SeriesPattern29[P2ABytes] = _at(SeriesPattern29, '*_bytes')


class IndexerP2tr(_Node):
    first_index: SeriesPattern20[P2TRAddressIndex] = _at(SeriesPattern20, 'first_*_address_index')
    bytes: SeriesPattern35[P2TRBytes] = _at(SeriesPattern35, '*_bytes')


class IndexerP2wsh(_Node):
    first_index: SeriesPattern20[P2WSHAddressIndex] = _at(SeriesPattern20, 'first_*_address_index')
    bytes: SeriesPattern37[P2WSHBytes] = _at(SeriesPattern37, '*_bytes')


class IndexerP2wpkh(_Node):
    first_index: SeriesPattern20[P2WPKHAddressIndex] = _at(SeriesPattern20, 'first_*_address_index')
    bytes: SeriesPattern36[P2WPKHBytes] = _at(SeriesPattern36, '*_bytes')


class IndexerP2sh(_Node):
    first_index: SeriesPattern20[P2SHAddressIndex] = _at(SeriesPattern20, 'first_*_address_index')
    bytes: SeriesPattern34[P2SHBytes] = _at(SeriesPattern34, '*_bytes')


class IndexerP2pkh(_Node):
    first_index: SeriesPattern20[P2PKHAddressIndex] = _at(SeriesPattern20, 'first_*_address_index')
    bytes: SeriesPattern33[P2PKHBytes] = _at(SeriesPattern33, '*_bytes')


class IndexerP2pk33(_Node):
    first_index: SeriesPattern20[P2PK33AddressIndex] = _at(SeriesPattern20, 'first_*_address_index')
    bytes: SeriesPattern31[P2PK33Bytes] = _at(SeriesPattern31, '*_bytes')


class IndexerP2pk65(_Node):
    first_index: SeriesPattern20[P2PK65AddressIndex] = _at(SeriesPattern20, 'first_*_address_index')
    bytes: SeriesPattern32[P2PK65Bytes] = _at(SeriesPattern32, '*_bytes')


class Addrs(_Node, Generic[A, B, C, D, E, F, G, H]):
    p2pk65: A = _at(0, 'p2pk65_*')
    p2pk33: B = _at(1, 'p2pk33_*')
    p2pkh: C = _at(2, 'p2pkh_*')
    p2sh: D = _at(3, 'p2sh_*')
    p2wpkh: E = _at(4, 'p2wpkh_*')
    p2wsh: F = _at(5, 'p2wsh_*')
    p2tr: G = _at(6, 'p2tr_*')
    p2a: H = _at(7, 'p2a_*')


class Mappings(_Node):
    addresses: Addrs[MappingsP2pk65, MappingsP2pk33, MappingsP2pkh, MappingsP2sh, MappingsP2wpkh, MappingsP2wsh, MappingsP2tr, MappingsP2a] = _at((Addrs, MappingsP2pk65, MappingsP2pk33, MappingsP2pkh, MappingsP2sh, MappingsP2wpkh, MappingsP2wsh, MappingsP2tr, MappingsP2a), 'address')
    scripts: Script = _at(Script, 'output_index')
    height: MappingsHeight = _at(MappingsHeight, 'block')
    difficulty_epoch: MappingsDifficultyEpoch = _at(MappingsDifficultyEpoch, 'first_height')
    halving_epoch: MappingsHalvingEpoch = _at(MappingsHalvingEpoch, 'first_height')
    minute10: MappingsMinute10 = _at(MappingsMinute10, 'first_height')
    minute30: MappingsMinute30 = _at(MappingsMinute30, 'first_height')
    hour1: MappingsHour1 = _at(MappingsHour1, 'first_height')
    hour4: MappingsHour4 = _at(MappingsHour4, 'first_height')
    hour12: MappingsHour12 = _at(MappingsHour12, 'first_height')
    day1: MappingsDay1 = _at(MappingsDay1, '*')
    day3: MappingsDay3 = _at(MappingsDay3, '*')
    week1: MappingsWeek1 = _at(MappingsWeek1, '*')
    month1: MappingsMonth1 = _at(MappingsMonth1, '*')
    month3: MappingsMonth3 = _at(MappingsMonth3, '*')
    month6: MappingsMonth6 = _at(MappingsMonth6, '*')
    year1: MappingsYear1 = _at(MappingsYear1, '*')
    year10: MappingsYear10 = _at(MappingsYear10, '*')
    tx_index: MappingsTxIndex = _at(MappingsTxIndex, 'tx')
    txin_index: TxinIndex = _at(TxinIndex, 'txin_index')
    txout_index: TxoutIndex = _at(TxoutIndex, 'txout_index')
    timestamp: Timestamps = _at(Timestamps, 'timestamp')


class IndexerOutputs(_Node):
    first_txout_index: SeriesPattern20[TxOutIndex] = _at(SeriesPattern20, 'first_txout_index')
    value: SeriesPattern25[Sats] = _at(SeriesPattern25, '*_value')
    output_type: SeriesPattern25[OutputType] = _at(SeriesPattern25, '*_type')
    type_index: SeriesPattern25[TypeIndex] = _at(SeriesPattern25, 'type_index')


class IndexerInputs(_Node):
    first_txin_index: SeriesPattern20[TxInIndex] = _at(SeriesPattern20, 'first_txin_*')
    outpoint: SeriesPattern24[OutPoint] = _at(SeriesPattern24, 'outpoint')
    txout_index: SeriesPattern24[TxOutIndex] = _at(SeriesPattern24, 'spent_txout_*')
    tx_index: SeriesPattern23[TxIndex] = _at(SeriesPattern23, 'input_tx_*')
    output_type: SeriesPattern23[OutputType] = _at(SeriesPattern23, 'output_type')
    type_index: SeriesPattern24[TypeIndex] = _at(SeriesPattern24, 'type_*')
    value: SeriesPattern23[Sats] = _at(SeriesPattern23, 'input_value')


class CountSeries(_Node):
    block: SeriesPattern20[Count] = _at(SeriesPattern20, '*')


class VersionCount(_Node, Generic[A]):
    v1: A = _at(0, 'v1_*')
    v2: A = _at(0, 'v2_*')
    v3: A = _at(0, 'v3_*')
    other: A = _at(0, 'other_version_*')


class Transactions(_Node):
    count: InputsFlowStats = _at(InputsFlowStats, '*_count')
    features: Features = _at(Features, '*')
    vsize: Vsize = _at(Vsize, '*_vsize')
    fees: Fees = _at(Fees, '*')
    inscription: Inscription = _at(Inscription, 'inscription')
    patterns: Patterns = _at(Patterns, 'coinjoin')
    nonstandard: TransactionsFlagged = _at(TransactionsFlagged, 'nonstandard')
    versions: VersionCount[TxCount] = _at((VersionCount, TxCount), '*')
    transfer_volume: ValueFlow = _at(ValueFlow, 'transfer_volume')
    payments: Payments = _at(Payments, 'payment_count')
    timelocks: Timelocks = _at(Timelocks, 'locktime_*_count')
    spending: Spending = _at(Spending, 'spending_*_count')
    ephemeral_dust: Flow[Count] = _at(Flow, 'ephemeral_dust_spending_*_count')
    same_block_spending: Flow[Count] = _at(Flow, 'same_block_spending_*_count')
    per_second: Windows[Optional[PerSecond]] = _at(Windows, '*_per_second')


class IndexerFeature(_Node):
    flag: SeriesPattern22[Boolean] = _at(SeriesPattern22, 'is_*')
    block: SeriesPattern20[Count] = _at(SeriesPattern20, '*_tx_count')


class Feature(_Node):
    flag: SeriesPattern22[Boolean] = _at(SeriesPattern22, 'has_*')
    block: SeriesPattern20[Count] = _at(SeriesPattern20, '*_tx_count')


class TransactionFeatures(_Node):
    p2pk: Feature = _at(Feature, 'p2pk')
    p2pkh: Feature = _at(Feature, 'p2pkh')
    p2ms: Feature = _at(Feature, 'p2ms')
    p2sh: Feature = _at(Feature, 'p2sh')
    p2wpkh: Feature = _at(Feature, 'p2wpkh')
    p2wsh: Feature = _at(Feature, 'p2wsh')
    p2tr: Feature = _at(Feature, 'p2tr')
    p2a: Feature = _at(Feature, 'p2a')
    empty_script: Feature = _at(Feature, 'empty_script')
    unknown_script: Feature = _at(Feature, 'unknown_script')
    post_quantum_script: Feature = _at(Feature, 'post_quantum_script')
    op_return: Feature = _at(Feature, 'op_return')
    fake_pubkey: Feature = _at(Feature, 'fake_pubkey')
    fake_scripthash: Feature = _at(Feature, 'fake_scripthash')
    inscription: Feature = _at(Feature, 'inscription')
    annex: Feature = _at(Feature, 'annex')
    sighash_all: Feature = _at(Feature, '*_all')
    sighash_none: Feature = _at(Feature, '*_none')
    sighash_single: Feature = _at(Feature, '*_single')
    sighash_default: Feature = _at(Feature, '*_default')
    sighash_anyone_can_pay: Feature = _at(Feature, '*_anyone_can_pay')
    rbf_signaling: IndexerFeature = _at(IndexerFeature, 'rbf_signaling')
    dust_output: Feature = _at(Feature, 'dust_output')
    epobc: IndexerFeature = _at(IndexerFeature, 'epobc')
    one_input: CountSeries = _at(CountSeries, 'one_input_tx_count')
    one_output: CountSeries = _at(CountSeries, 'one_output_tx_count')


class IndexerTransactions(_Node):
    first_tx_index: SeriesPattern20[TxIndex] = _at(SeriesPattern20, 'first_*_index')
    txid: SeriesPattern22[Txid] = _at(SeriesPattern22, 'txid')
    version: SeriesPattern22[TxVersion] = _at(SeriesPattern22, '*_version')
    locktime: SeriesPattern22[RawLockTime] = _at(SeriesPattern22, '*_locktime')
    weight: SeriesPattern22[Weight] = _at(SeriesPattern22, '*_weight')
    size: SeriesPattern22[Bytes] = _at(SeriesPattern22, '*_size')
    sigop_cost: SeriesPattern22[SigOps] = _at(SeriesPattern22, '*_sigop_cost')
    first_txin_index: SeriesPattern22[TxInIndex] = _at(SeriesPattern22, 'first_txin_index')
    first_txout_index: SeriesPattern22[TxOutIndex] = _at(SeriesPattern22, 'first_txout_index')
    features: TransactionFeatures = _at(TransactionFeatures, 'sighash')
    versions: VersionCount[CountSeries] = _at((VersionCount, CountSeries), '*_count')


class IndexerBlocks(_Node):
    blockhash: SeriesPattern20[BlockHash] = _at(SeriesPattern20, 'blockhash')
    coinbase_tag: SeriesPattern20[CoinbaseTag] = _at(SeriesPattern20, 'coinbase_tag')
    timestamp: SeriesPattern20[Timestamp] = _at(SeriesPattern20, 'timestamp')
    median_time: SeriesPattern20[Timestamp] = _at(SeriesPattern20, 'median_time')
    size: SeriesPattern20[Bytes] = _at(SeriesPattern20, 'block_size')
    weight: SeriesPattern20[Weight] = _at(SeriesPattern20, 'block_weight')
    segwit_tx_count: SeriesPattern20[Count] = _at(SeriesPattern20, '*_count')
    segwit_tx_size: SeriesPattern20[Bytes] = _at(SeriesPattern20, '*_size')
    segwit_tx_weight: SeriesPattern20[Weight] = _at(SeriesPattern20, '*_weight')


class Indexer(_Node):
    blocks: IndexerBlocks = _at(IndexerBlocks, 'segwit_*')
    transactions: IndexerTransactions = _at(IndexerTransactions, '*')
    inputs: IndexerInputs = _at(IndexerInputs, 'index')
    outputs: IndexerOutputs = _at(IndexerOutputs, 'output')
    addresses: Addrs[IndexerP2pk65, IndexerP2pk33, IndexerP2pkh, IndexerP2sh, IndexerP2wpkh, IndexerP2wsh, IndexerP2tr, IndexerP2a] = _at((Addrs, IndexerP2pk65, IndexerP2pk33, IndexerP2pkh, IndexerP2sh, IndexerP2wpkh, IndexerP2wsh, IndexerP2tr, IndexerP2a), '')
    scripts: Scripts = _at(Scripts, 'script')
    op_return: IndexerOpReturn = _at(IndexerOpReturn, 'op_return')


class SeriesTree(_Node):
    indexer: Indexer = _at(Indexer, 'tx')
    mappings: Mappings = _at(Mappings, 'date')
    price: Price = _at(Price, 'price')
    blocks: Blocks = _at(Blocks, 'block')
    inputs: Inputs = _at(Inputs, 'count')
    outputs: Outputs = _at(Outputs, 'output')
    transactions: Transactions = _at(Transactions, 'tx')
    mining: Mining = _at(Mining, 'hash')
    op_return: OpReturn = _at(OpReturn, 'op_return')
    pools: Pools = _at(Pools, 'pool')
    patoshi: Patoshi = _at(Patoshi, 'patoshi')
    utxo_set: UtxoSetSeries = _at(UtxoSetSeries, 'circulating_supply')
    market: Market = _at(Market, 'price')
    age: Age = _at(Age, 'age')
    utxos: Utxos = _at(Utxos, 'amount')
    addresses: Addresses = _at(Addresses, 'address')
    holders: Holders = _at(Holders, 'age')
    entry: Entry = _at(Entry, 'entry')
    profitability: Profitability = _at(Profitability, 'sth')
    supply: Supply = _at(Supply, 'nvt')
    cointime: Cointime = _at(Cointime, 'age')
    coinflow: Coinflow = _at(Coinflow, 'age')
    bedrock: Bedrock = _at(Bedrock, 'bedrock')
    rarity_meter: RarityMeter = _at(RarityMeter, 'rarity')


if TYPE_CHECKING:
    Exposed = Reuse
    AddressesReuseEvents = ReusedEvents
    EntrySupply = AwakeEntrySupply
    EntryCapital = AwakeEntryCapital
    AwakeEntrySupplyBelowP99_9Floor = AwakeEntrySupplyBetweenP95AndP98Floors
    MobileEntrySupplyBelowP99_9Floor = MobileEntrySupplyBetweenP95AndP98Floors
    UnweightedEntrySupplyBelowP99_9Floor = UnweightedEntrySupplyBetweenP95AndP98Floors

_RELEASED_TYPES = {
    'Exposed': ('Reuse', "Use `Reuse`: the same type under its current name, with every field it had."),
    'AddressesReuseEvents': ('ReusedEvents', "Use `ReusedEvents`: the same type under its current name, with every field it had."),
    'EntrySupply': ('AwakeEntrySupply', "Use `AwakeEntrySupply`: the same type under its current name, with every field it had."),
    'EntryCapital': ('AwakeEntryCapital', "Use `AwakeEntryCapital`: the same type under its current name, with every field it had."),
    'AwakeEntrySupplyBelowP99_9Floor': ('AwakeEntrySupplyBetweenP95AndP98Floors', "Use `AwakeEntrySupplyBetweenP95AndP98Floors`: the same type under its current name, with every field it had."),
    'MobileEntrySupplyBelowP99_9Floor': ('MobileEntrySupplyBetweenP95AndP98Floors', "Use `MobileEntrySupplyBetweenP95AndP98Floors`: the same type under its current name, with every field it had."),
    'UnweightedEntrySupplyBelowP99_9Floor': ('UnweightedEntrySupplyBetweenP95AndP98Floors', "Use `UnweightedEntrySupplyBetweenP95AndP98Floors`: the same type under its current name, with every field it had."),
}


def __getattr__(name: str) -> Any:
    if name in _RELEASED_TYPES:
        current, note = _RELEASED_TYPES[name]
        warnings.warn(f'{name} is deprecated. {note}', DeprecationWarning, stacklevel=2)
        return globals()[current]
    raise AttributeError(f'module {__name__!r} has no attribute {name!r}')


class BitviewClient(BitviewClientBase):
    """A method per API endpoint, and the typed series tree."""

    VERSION = "v0.14.0"

    INDEXES = [
      "minute10",
      "minute30",
      "hour1",
      "hour4",
      "hour12",
      "day1",
      "day3",
      "week1",
      "month1",
      "month3",
      "month6",
      "year1",
      "year10",
      "halving_epoch",
      "difficulty_epoch",
      "height",
      "tx_index",
      "txin_index",
      "txout_index",
      "empty_script_output_index",
      "op_return_output_index",
      "p2a_address_index",
      "p2ms_output_index",
      "p2pk33_address_index",
      "p2pk65_address_index",
      "p2pkh_address_index",
      "p2sh_address_index",
      "p2tr_address_index",
      "p2wpkh_address_index",
      "p2wsh_address_index",
      "unknown_script_output_index"
    ]

    POOL_SLUG_TO_NAME = {
      "175btc": "175btc",
      "1hash": "1Hash",
      "1m1x": "1M1X",
      "1thash": "1THash",
      "21inc": "21 Inc.",
      "2miners": "2Miners",
      "50btc": "50BTC",
      "58coin": "58COIN",
      "7pool": "7pool",
      "8baochi": "8baochi",
      "aaopool": "AAO Pool",
      "antpool": "AntPool",
      "arkpool": "ArkPool",
      "asicminer": "ASICMiner",
      "axbt": "A-XBT",
      "batpool": "BATPOOL",
      "bcmonster": "BCMonster",
      "bcpoolio": "bcpool.io",
      "binancepool": "Binance Pool",
      "bitalo": "Bitalo",
      "bitclub": "BitClub",
      "bitcoinaffiliatenetwork": "Bitcoin Affiliate Network",
      "bitcoincom": "Bitcoin.com",
      "bitcoinindia": "Bitcoin India",
      "bitcoinindiapool": "BitcoinIndia",
      "bitcoinrussia": "BitcoinRussia",
      "bitcoinukraine": "Bitcoin-Ukraine",
      "bitfarms": "Bitfarms",
      "bitfufupool": "BitFuFuPool",
      "bitfury": "BitFury",
      "bitminter": "BitMinter",
      "bitparking": "Bitparking",
      "bitsolo": "Bitsolo",
      "bixin": "Bixin",
      "blockfills": "BlockFills",
      "braiinspool": "Braiins Pool",
      "braiinssolo": "Braiins Solo",
      "bravomining": "Bravo Mining",
      "btcc": "BTCC",
      "btcdig": "BTCDig",
      "btcguild": "BTC Guild",
      "btclab": "BTCLab",
      "btcmp": "BTCMP",
      "btcnuggets": "BTC Nuggets",
      "btcpoolparty": "BTC Pool Party",
      "btcserv": "BTCServ",
      "btctop": "BTC.TOP",
      "btpool": "BTPOOL",
      "bwpool": "BWPool",
      "bytepool": "BytePool",
      "canoe": "CANOE",
      "canoepool": "CanoePool",
      "carbonnegative": "Carbon Negative",
      "ckpool": "CKPool",
      "cloudhashing": "CloudHashing",
      "cloverpool": "CloverPool",
      "coinlab": "CoinLab",
      "cointerra": "Cointerra",
      "connectbtc": "ConnectBTC",
      "dcex": "DCEX",
      "dcexploration": "DCExploration",
      "digitalbtc": "digitalBTC",
      "digitalxmintsy": "digitalX Mintsy",
      "dmnd": "DMND",
      "dpool": "DPOOL",
      "eclipsemc": "EclipseMC",
      "ekanembtc": "EkanemBTC",
      "eligius": "Eligius",
      "emcdpool": "EMCDPool",
      "entrustcharitypool": "Entrust Charity Pool",
      "eobot": "Eobot",
      "est3lar": "Est3lar",
      "exxbw": "EXX&BW",
      "f2pool": "F2Pool",
      "foundryusa": "Foundry USA",
      "futurebitapollosolo": "FutureBit Apollo Solo",
      "gbminers": "GBMiners",
      "gdpool": "GDPool",
      "ghashio": "GHash.IO",
      "givemecoins": "Give Me Coins",
      "gogreenlight": "GoGreenLight",
      "haominer": "haominer",
      "haozhuzhu": "HAOZHUZHU",
      "hashbx": "HashBX",
      "hashpool": "HASHPOOL",
      "helix": "Helix",
      "hhtt": "HHTT",
      "hotpool": "HotPool",
      "hummerpool": "Hummerpool",
      "huobipool": "Huobi.pool",
      "innopolistech": "Innopolis Tech",
      "kanopool": "KanoPool",
      "kncminer": "KnCMiner",
      "kucoinpool": "KuCoinPool",
      "lubiancom": "Lubian.com",
      "luxor": "Luxor",
      "marapool": "MARA Pool",
      "maxbtc": "MaxBTC",
      "maxipool": "MaxiPool",
      "megabigpower": "MegaBigPower",
      "minerium": "Minerium",
      "miningcity": "MiningCity",
      "miningdutch": "Mining-Dutch",
      "miningkings": "MiningKings",
      "miningsquared": "Mining Squared",
      "mmpool": "mmpool",
      "mtred": "Mt Red",
      "multicoinco": "MultiCoin.co",
      "multipool": "Multipool",
      "mybtccoinpool": "myBTCcoin Pool",
      "neopool": "Neopool",
      "nexious": "Nexious",
      "nicehash": "NiceHash",
      "nmcbit": "NMCbit",
      "noderunners": "Noderunners",
      "novablock": "NovaBlock",
      "ocean": "OCEAN",
      "okexpool": "OKExPool",
      "okkong": "OKKONG",
      "okminer": "OKMINER",
      "okpooltop": "okpool.top",
      "ozcoin": "OzCoin",
      "parasite": "Parasite",
      "patels": "Patels",
      "pegapool": "PEGA Pool",
      "phashio": "PHash.IO",
      "phoenix": "Phoenix",
      "polmine": "Polmine",
      "poolin": "Poolin",
      "portlandhodl": "Portland.HODL",
      "publicpool": "Public Pool",
      "purebtccom": "PureBTC.COM",
      "rawpool": "Rawpool",
      "redrockpool": "RedRock Pool",
      "rigpool": "RigPool",
      "sbicrypto": "SBI Crypto",
      "secpool": "SECPOOL",
      "secretsuperstar": "SecretSuperstar",
      "shawnp0wers": "shawnp0wers",
      "sigmapoolcom": "Sigmapool.com",
      "simplecoinus": "simplecoin.us",
      "solock": "Solo CK",
      "solopoolcom": "SoloPool.com",
      "spiderpool": "SpiderPool",
      "stminingcorp": "ST Mining Corp",
      "tangpool": "Tangpool",
      "tatmaspool": "TATMAS Pool",
      "tbdice": "TBDice",
      "telco214": "Telco 214",
      "terrapool": "Terra Pool",
      "tiger": "tiger",
      "tigerpoolnet": "tigerpool.net",
      "titan": "Titan",
      "transactioncoinmining": "transactioncoinmining",
      "trickysbtcpool": "Tricky's BTC Pool",
      "triplemining": "TripleMining",
      "trustpool": "TrustPool",
      "ultimuspool": "ULTIMUSPOOL",
      "unknown": "Unknown",
      "unomp": "UNOMP",
      "viabtc": "ViaBTC",
      "waterhole": "Waterhole",
      "wayicn": "WAYI.CN",
      "whitepool": "WhitePool",
      "wiz": "wiz",
      "wk057": "wk057",
      "yourbtcnet": "Yourbtc.net",
      "zulupool": "Zulupool"
    }

    TERM_NAMES = {
      "short": {
        "id": "sth",
        "short": "STH",
        "long": "Short Term Holders"
      },
      "long": {
        "id": "lth",
        "short": "LTH",
        "long": "Long Term Holders"
      }
    }

    HALVING_EPOCH_NAMES = {
      "_0": {
        "id": "halving_epoch_0",
        "short": "0",
        "long": "Halving epoch 0"
      },
      "_1": {
        "id": "halving_epoch_1",
        "short": "1",
        "long": "Halving epoch 1"
      },
      "_2": {
        "id": "halving_epoch_2",
        "short": "2",
        "long": "Halving epoch 2"
      },
      "_3": {
        "id": "halving_epoch_3",
        "short": "3",
        "long": "Halving epoch 3"
      },
      "_4": {
        "id": "halving_epoch_4",
        "short": "4",
        "long": "Halving epoch 4"
      },
      "_5": {
        "id": "halving_epoch_5",
        "short": "5",
        "long": "Halving epoch 5"
      }
    }

    VINTAGE_NAMES = {
      "_2009": {
        "id": "vintage_2009",
        "short": "2009",
        "long": "Vintage 2009"
      },
      "_2010": {
        "id": "vintage_2010",
        "short": "2010",
        "long": "Vintage 2010"
      },
      "_2011": {
        "id": "vintage_2011",
        "short": "2011",
        "long": "Vintage 2011"
      },
      "_2012": {
        "id": "vintage_2012",
        "short": "2012",
        "long": "Vintage 2012"
      },
      "_2013": {
        "id": "vintage_2013",
        "short": "2013",
        "long": "Vintage 2013"
      },
      "_2014": {
        "id": "vintage_2014",
        "short": "2014",
        "long": "Vintage 2014"
      },
      "_2015": {
        "id": "vintage_2015",
        "short": "2015",
        "long": "Vintage 2015"
      },
      "_2016": {
        "id": "vintage_2016",
        "short": "2016",
        "long": "Vintage 2016"
      },
      "_2017": {
        "id": "vintage_2017",
        "short": "2017",
        "long": "Vintage 2017"
      },
      "_2018": {
        "id": "vintage_2018",
        "short": "2018",
        "long": "Vintage 2018"
      },
      "_2019": {
        "id": "vintage_2019",
        "short": "2019",
        "long": "Vintage 2019"
      },
      "_2020": {
        "id": "vintage_2020",
        "short": "2020",
        "long": "Vintage 2020"
      },
      "_2021": {
        "id": "vintage_2021",
        "short": "2021",
        "long": "Vintage 2021"
      },
      "_2022": {
        "id": "vintage_2022",
        "short": "2022",
        "long": "Vintage 2022"
      },
      "_2023": {
        "id": "vintage_2023",
        "short": "2023",
        "long": "Vintage 2023"
      },
      "_2024": {
        "id": "vintage_2024",
        "short": "2024",
        "long": "Vintage 2024"
      },
      "_2025": {
        "id": "vintage_2025",
        "short": "2025",
        "long": "Vintage 2025"
      },
      "_2026": {
        "id": "vintage_2026",
        "short": "2026",
        "long": "Vintage 2026"
      },
      "_2027": {
        "id": "vintage_2027",
        "short": "2027",
        "long": "Vintage 2027"
      },
      "_2028": {
        "id": "vintage_2028",
        "short": "2028",
        "long": "Vintage 2028"
      }
    }

    ENTRY_NAMES = {
      "discount": {
        "id": "discount",
        "short": "Discount",
        "long": "Bought at a Discount"
      },
      "premium": {
        "id": "premium",
        "short": "Premium",
        "long": "Bought at a Premium"
      }
    }

    SPENDABLE_TYPE_NAMES = {
      "p2pk": {
        "id": "p2pk",
        "short": "P2PK",
        "long": "Pay to Public Key"
      },
      "p2pkh": {
        "id": "p2pkh",
        "short": "P2PKH",
        "long": "Pay to Public Key Hash"
      },
      "p2ms": {
        "id": "p2ms",
        "short": "P2MS",
        "long": "Pay to Multisig"
      },
      "p2sh": {
        "id": "p2sh",
        "short": "P2SH",
        "long": "Pay to Script Hash"
      },
      "p2wpkh": {
        "id": "p2wpkh",
        "short": "P2WPKH",
        "long": "Pay to Witness Public Key Hash"
      },
      "p2wsh": {
        "id": "p2wsh",
        "short": "P2WSH",
        "long": "Pay to Witness Script Hash"
      },
      "p2tr": {
        "id": "p2tr",
        "short": "P2TR",
        "long": "Pay to Taproot"
      },
      "p2a": {
        "id": "p2a",
        "short": "P2A",
        "long": "Pay to Anchor"
      },
      "empty_script": {
        "id": "empty_script",
        "short": "Empty",
        "long": "Empty Script"
      },
      "unknown_script": {
        "id": "unknown_script",
        "short": "Unknown",
        "long": "Unknown Script"
      }
    }

    AGE_RANGE_NAMES = {
      "under_1h": {
        "id": "under_1h",
        "short": "<1h",
        "long": "Under 1 Hour Old"
      },
      "_1h_to_1d": {
        "id": "1h_to_1d",
        "short": "1h-1d",
        "long": "1 Hour to 1 Day Old"
      },
      "_1d_to_1w": {
        "id": "1d_to_1w",
        "short": "1d-1w",
        "long": "1 Day to 1 Week Old"
      },
      "_1w_to_1m": {
        "id": "1w_to_1m",
        "short": "1w-1m",
        "long": "1 Week to 1 Month Old"
      },
      "_1m_to_2m": {
        "id": "1m_to_2m",
        "short": "1m-2m",
        "long": "1 to 2 Months Old"
      },
      "_2m_to_3m": {
        "id": "2m_to_3m",
        "short": "2m-3m",
        "long": "2 to 3 Months Old"
      },
      "_3m_to_4m": {
        "id": "3m_to_4m",
        "short": "3m-4m",
        "long": "3 to 4 Months Old"
      },
      "_4m_to_5m": {
        "id": "4m_to_5m",
        "short": "4m-5m",
        "long": "4 to 5 Months Old"
      },
      "_5m_to_6m": {
        "id": "5m_to_6m",
        "short": "5m-6m",
        "long": "5 to 6 Months Old"
      },
      "_6m_to_9m": {
        "id": "6m_to_9m",
        "short": "6m-9m",
        "long": "6 to 9 Months Old"
      },
      "_9m_to_1y": {
        "id": "9m_to_1y",
        "short": "9m-1y",
        "long": "9 Months to 1 Year Old"
      },
      "_1y_to_18m": {
        "id": "1y_to_18m",
        "short": "1y-18m",
        "long": "1 Year to 18 Months Old"
      },
      "_18m_to_2y": {
        "id": "18m_to_2y",
        "short": "18m-2y",
        "long": "18 Months to 2 Years Old"
      },
      "_2y_to_3y": {
        "id": "2y_to_3y",
        "short": "2y-3y",
        "long": "2 to 3 Years Old"
      },
      "_3y_to_4y": {
        "id": "3y_to_4y",
        "short": "3y-4y",
        "long": "3 to 4 Years Old"
      },
      "_4y_to_5y": {
        "id": "4y_to_5y",
        "short": "4y-5y",
        "long": "4 to 5 Years Old"
      },
      "_5y_to_6y": {
        "id": "5y_to_6y",
        "short": "5y-6y",
        "long": "5 to 6 Years Old"
      },
      "_6y_to_7y": {
        "id": "6y_to_7y",
        "short": "6y-7y",
        "long": "6 to 7 Years Old"
      },
      "_7y_to_8y": {
        "id": "7y_to_8y",
        "short": "7y-8y",
        "long": "7 to 8 Years Old"
      },
      "_8y_to_10y": {
        "id": "8y_to_10y",
        "short": "8y-10y",
        "long": "8 to 10 Years Old"
      },
      "_10y_to_12y": {
        "id": "10y_to_12y",
        "short": "10y-12y",
        "long": "10 to 12 Years Old"
      },
      "_12y_to_15y": {
        "id": "12y_to_15y",
        "short": "12y-15y",
        "long": "12 to 15 Years Old"
      },
      "over_15y": {
        "id": "over_15y",
        "short": "15y+",
        "long": "15+ Years Old"
      }
    }

    AMOUNT_RANGE_NAMES = {
      "_0_sats": {
        "id": "0_sats",
        "short": "0 sats",
        "long": "0 Sats"
      },
      "_1_to_10_sats": {
        "id": "1_to_10_sats",
        "short": "1-10 sats",
        "long": "1-10 Sats"
      },
      "_10_to_100_sats": {
        "id": "10_to_100_sats",
        "short": "10-100 sats",
        "long": "10-100 Sats"
      },
      "_100_to_1k_sats": {
        "id": "100_to_1k_sats",
        "short": "100-1k sats",
        "long": "100-1K Sats"
      },
      "_1k_to_10k_sats": {
        "id": "1k_to_10k_sats",
        "short": "1k-10k sats",
        "long": "1K-10K Sats"
      },
      "_10k_to_100k_sats": {
        "id": "10k_to_100k_sats",
        "short": "10k-100k sats",
        "long": "10K-100K Sats"
      },
      "_100k_to_1m_sats": {
        "id": "100k_to_1m_sats",
        "short": "100k-1M sats",
        "long": "100K-1M Sats"
      },
      "_1m_to_10m_sats": {
        "id": "1m_to_10m_sats",
        "short": "1M-10M sats",
        "long": "1M-10M Sats"
      },
      "_10m_to_100m_sats": {
        "id": "10m_to_100m_sats",
        "short": "0.1-1 BTC",
        "long": "0.1-1 BTC"
      },
      "_1_to_10_btc": {
        "id": "1_to_10_btc",
        "short": "1-10 BTC",
        "long": "1-10 BTC"
      },
      "_10_to_100_btc": {
        "id": "10_to_100_btc",
        "short": "10-100 BTC",
        "long": "10-100 BTC"
      },
      "_100_to_1k_btc": {
        "id": "100_to_1k_btc",
        "short": "100-1k BTC",
        "long": "100-1K BTC"
      },
      "_1k_to_10k_btc": {
        "id": "1k_to_10k_btc",
        "short": "1k-10k BTC",
        "long": "1K-10K BTC"
      },
      "_10k_to_100k_btc": {
        "id": "10k_to_100k_btc",
        "short": "10k-100k BTC",
        "long": "10K-100K BTC"
      },
      "over_100k_btc": {
        "id": "over_100k_btc",
        "short": "100k+ BTC",
        "long": "100K+ BTC"
      }
    }

    PROFITABILITY_RANGE_NAMES = {
      "profit_over_1000_percent": {
        "id": "profit_over_1000_percent",
        "short": "+>1000%",
        "long": "Over 1000% in Profit"
      },
      "profit_500_to_1000_percent": {
        "id": "profit_500_to_1000_percent",
        "short": "+500-1000%",
        "long": "500-1000% in Profit"
      },
      "profit_300_to_500_percent": {
        "id": "profit_300_to_500_percent",
        "short": "+300-500%",
        "long": "300-500% in Profit"
      },
      "profit_200_to_300_percent": {
        "id": "profit_200_to_300_percent",
        "short": "+200-300%",
        "long": "200-300% in Profit"
      },
      "profit_100_to_200_percent": {
        "id": "profit_100_to_200_percent",
        "short": "+100-200%",
        "long": "100-200% in Profit"
      },
      "profit_90_to_100_percent": {
        "id": "profit_90_to_100_percent",
        "short": "+90-100%",
        "long": "90-100% in Profit"
      },
      "profit_80_to_90_percent": {
        "id": "profit_80_to_90_percent",
        "short": "+80-90%",
        "long": "80-90% in Profit"
      },
      "profit_70_to_80_percent": {
        "id": "profit_70_to_80_percent",
        "short": "+70-80%",
        "long": "70-80% in Profit"
      },
      "profit_60_to_70_percent": {
        "id": "profit_60_to_70_percent",
        "short": "+60-70%",
        "long": "60-70% in Profit"
      },
      "profit_50_to_60_percent": {
        "id": "profit_50_to_60_percent",
        "short": "+50-60%",
        "long": "50-60% in Profit"
      },
      "profit_40_to_50_percent": {
        "id": "profit_40_to_50_percent",
        "short": "+40-50%",
        "long": "40-50% in Profit"
      },
      "profit_30_to_40_percent": {
        "id": "profit_30_to_40_percent",
        "short": "+30-40%",
        "long": "30-40% in Profit"
      },
      "profit_20_to_30_percent": {
        "id": "profit_20_to_30_percent",
        "short": "+20-30%",
        "long": "20-30% in Profit"
      },
      "profit_10_to_20_percent": {
        "id": "profit_10_to_20_percent",
        "short": "+10-20%",
        "long": "10-20% in Profit"
      },
      "profit_0_to_10_percent": {
        "id": "profit_0_to_10_percent",
        "short": "+0-10%",
        "long": "0-10% in Profit"
      },
      "loss_0_to_10_percent": {
        "id": "loss_0_to_10_percent",
        "short": "-0-10%",
        "long": "0-10% in Loss"
      },
      "loss_10_to_20_percent": {
        "id": "loss_10_to_20_percent",
        "short": "-10-20%",
        "long": "10-20% in Loss"
      },
      "loss_20_to_30_percent": {
        "id": "loss_20_to_30_percent",
        "short": "-20-30%",
        "long": "20-30% in Loss"
      },
      "loss_30_to_40_percent": {
        "id": "loss_30_to_40_percent",
        "short": "-30-40%",
        "long": "30-40% in Loss"
      },
      "loss_40_to_50_percent": {
        "id": "loss_40_to_50_percent",
        "short": "-40-50%",
        "long": "40-50% in Loss"
      },
      "loss_50_to_60_percent": {
        "id": "loss_50_to_60_percent",
        "short": "-50-60%",
        "long": "50-60% in Loss"
      },
      "loss_60_to_70_percent": {
        "id": "loss_60_to_70_percent",
        "short": "-60-70%",
        "long": "60-70% in Loss"
      },
      "loss_70_to_80_percent": {
        "id": "loss_70_to_80_percent",
        "short": "-70-80%",
        "long": "70-80% in Loss"
      },
      "loss_80_to_90_percent": {
        "id": "loss_80_to_90_percent",
        "short": "-80-90%",
        "long": "80-90% in Loss"
      },
      "loss_90_to_100_percent": {
        "id": "loss_90_to_100_percent",
        "short": "-90-100%",
        "long": "90-100% in Loss"
      }
    }

    OP_RETURN_KIND_NAMES = {
      "runes": "Runes",
      "witness_commitment": "Witness commitment",
      "veriblock": "VeriBlock",
      "omni": "Omni",
      "stacks": "Stacks",
      "blockstack": "Blockstack",
      "colu": "Colu",
      "open_assets": "Open Assets",
      "komodo": "Komodo",
      "coinspark": "CoinSpark",
      "poet": "Po.et",
      "docproof": "DocProof",
      "factom": "Factom",
      "eternity_wall": "Eternity Wall",
      "memo": "Memo",
      "bitproof": "Bitproof",
      "ascribe": "Ascribe",
      "stampery": "Stampery",
      "bip47": "BIP-47",
      "bare_hash": "Bare hash",
      "text": "Text",
      "empty": "Empty",
      "unknown": "Unknown"
    }

    def __init__(self, base_url: str = 'http://localhost:3110', timeout: float = 30.0):
        super().__init__(base_url, timeout)

    @cached_property
    def series(self) -> SeriesTree:
        return SeriesTree(self, '')

    def series_endpoint(self, series: str, index: Index) -> Union[SeriesEndpoint[Any], DateSeriesEndpoint[Any]]:
        """A series by a name known only at runtime; `series` has the typed paths."""
        return _endpoint(self, series, index)

    def index_to_date(self, index: Index, i: int) -> Union[date, datetime]:
        """The start of bucket `i`: a UTC datetime for sub-daily indexes, a date otherwise."""
        return _index_to_date(index, i)

    def date_to_index(self, index: Index, d: Union[date, datetime]) -> int:
        """The floor index (latest index whose date is <= the given date)."""
        return _date_to_index(index, d)

    @staticmethod
    def address_payload_hash_prefix(payload: Union[bytes, bytearray, memoryview], nibbles: int) -> str:
        """Compute the RapidHash v3 hash-prefix for raw address payload bytes."""
        return address_payload_hash_prefix(payload, nibbles)

    def get_address_payload_hash_prefix_matches(
        self,
        address_type: AddressOutputType,
        payload: Union[bytes, bytearray, memoryview],
        nibbles: int,
    ) -> AddressHashPrefixMatches:
        """Fetch address hash-prefix matches from raw payload bytes matching address_type length."""
        _validate_address_payload_for_type(address_type, payload)
        return self.get_address_hash_prefix_matches(address_type, address_payload_hash_prefix(payload, nibbles))

    def get_health(self) -> Health:
        """Health check.

        Local health and query-readiness check. Returns server identity, uptime, and the sync status of `GET /api/server/sync`, without a bitcoind round-trip. `status` says the server answers, whatever `blocks_behind` is. Reads the published prefix during processing; an empty index returns 503 `state_updating` at once. Responses are not cached.

        Endpoint: `GET /health`"""
        return self.get_json('/health')

    def get_version(self) -> ServerVersion:
        """API version

        Endpoint: `GET /version`"""
        return self.get_json('/version')

    def get_sync_status(self) -> SyncStatus:
        """Sync status.

        Returns a coherent local index snapshot and the Bitcoin Core tip height the server last saw: it looks for a new tip every second and no request asks the node. The two heights differ while a new block is being indexed.

        Endpoint: `GET /api/server/sync`"""
        return self.get_json('/api/server/sync')

    def get_logs(self, *, after: Optional[str] = None) -> Logs:
        """Logs.

        The server's last log lines, at most 1,000, oldest first: requests (status, method, path and duration; never who made them) and everything else it logs. To read on, send the answer's `next` back as `after`: the lines since, each once. A jump in `seq` shows lines that left memory before the next request; another `started_unix_ms` shows the server restarted (and its answer has every kept line). Answers are cached for a second.

        Endpoint: `GET /api/server/logs`"""
        params: List[Tuple[str, Any]] = []
        if after is not None: params.append(('after', after))
        query = urlencode(params)
        path = f'/api/server/logs{"?" + query if query else ""}'
        return self.get_json(path)

    def get_disk_usage(self) -> DiskUsage:
        """Disk usage.

        Returns the bytes Bitview's data takes on disk and the bytes of the node's block files. Bitview's total is its indexer stores' table files as the stores track them, plus the allocated bytes (file lengths on non-Unix platforms) of every other file in its data directory, the server's own logs left out, measured when the server starts and after each indexed block. The node's total is its own estimate (`getblockchaininfo`'s `size_on_disk`: block and undo files, without its block index), as of the node's last new tip. No request reads the filesystem or asks the node. The ETag is made from both totals.

        Endpoint: `GET /api/server/disk`"""
        return self.get_json('/api/server/disk')

    def get_series_tree(self) -> TreeNode:
        """Series catalog.

        The available series as a tree of categories and subcategories. A series renamed since a release sits at its released place too, under its released id, which answers as an alias.

        Endpoint: `GET /api/series`"""
        return self.get_json('/api/series')

    def get_series_count(self) -> DetailedSeriesCount:
        """Series count.

        Returns the number of series available per index type.

        Endpoint: `GET /api/series/count`"""
        return self.get_json('/api/series/count')

    def list_indexes(self) -> List[Index]:
        """List available indexes.

        Returns every index a series can be read at, by the name series routes take.

        Endpoint: `GET /api/series/indexes`"""
        return self.get_json('/api/series/indexes')

    def list_series(self, *, page: Optional[int] = None, per_page: Optional[int] = None, q: Optional[str] = None) -> PaginatedSeries:
        """Series list.

        Paginated flat list of the available series names: all of them, or with `q` only those that contain that text as written (a plain match, unlike `search_series`; at most 1024 UTF-8 bytes).

        Endpoint: `GET /api/series/list`"""
        params: List[Tuple[str, Any]] = []
        if page is not None: params.append(('page', page))
        if per_page is not None: params.append(('per_page', per_page))
        if q is not None: params.append(('q', q))
        query = urlencode(params)
        path = f'/api/series/list{"?" + query if query else ""}'
        return self.get_json(path)

    def search_series(self, *, q: str, limit: Optional[int] = None) -> List[SeriesName]:
        """Search series.

        Find on-chain metrics by plain words: MVRV, realized price, SOPR, NUPL, supply held by long-term or short-term holders, coin age, addresses by balance, hashrate, fees, volume, and thousands more. Start here for any metric question: it returns the series ids to pass to `get_series_latest` or `get_series`. Results prioritize whole query words in names, then names matching every word by its start, joined words or a plural, then descriptions holding every word whole, singular or plural (never a part of a word or a typo), then names with a typo. Word order does not matter. Descriptions provide cohort terminology and formulas. The decoded q parameter is limited to 1024 UTF-8 bytes.

        Endpoint: `GET /api/series/search`"""
        params: List[Tuple[str, Any]] = []
        params.append(('q', q))
        if limit is not None: params.append(('limit', limit))
        query = urlencode(params)
        path = f'/api/series/search{"?" + query if query else ""}'
        return self.get_json(path)

    def get_series_info(self, series: SeriesName) -> SeriesInfo:
        """Get series info.

        Returns the optional description, supported indexes, the indexes whose values can be null, the value type, the optional unit (what the values measure), and the accumulation (how its values combine over time) of the specified series. The decoded series name is limited to 1024 UTF-8 bytes.

        Endpoint: `GET /api/series/{series}`"""
        return self.get_json(f'/api/series/{_segment(series)}')

    def get_series(self, series: SeriesName, index: Index, *, start: Optional[RangeIndex] = None, end: Optional[RangeIndex] = None, limit: Optional[Limit] = None, format: Optional[Format] = None) -> Union[AnySeriesData, str]:
        """Get series data.

        History of an on-chain metric, by the series id from `search_series`: rows selected by a range of positions, dates or timestamps, as JSON or CSV.

        Endpoint: `GET /api/series/{series}/{index}`"""
        params: List[Tuple[str, Any]] = []
        if start is not None: params.append(('start', start))
        if end is not None: params.append(('end', end))
        if limit is not None: params.append(('limit', limit))
        if format is not None: params.append(('format', format))
        query = urlencode(params)
        path = f'/api/series/{_segment(series)}/{_segment(index)}{"?" + query if query else ""}'
        if format == 'csv':
            return self.get_text(path)
        return _series_data(self.get_json(path))

    def get_series_data(self, series: SeriesName, index: Index, *, start: Optional[RangeIndex] = None, end: Optional[RangeIndex] = None, limit: Optional[Limit] = None, format: Optional[Format] = None) -> Union[List[Any], str]:
        """Get raw series data.

        The data array without the `SeriesData` wrapper. Supports the same range and format parameters as `GET /api/series/{series}/{index}`.

        Endpoint: `GET /api/series/{series}/{index}/data`"""
        params: List[Tuple[str, Any]] = []
        if start is not None: params.append(('start', start))
        if end is not None: params.append(('end', end))
        if limit is not None: params.append(('limit', limit))
        if format is not None: params.append(('format', format))
        query = urlencode(params)
        path = f'/api/series/{_segment(series)}/{_segment(index)}/data{"?" + query if query else ""}'
        if format == 'csv':
            return self.get_text(path)
        return self.get_json(path)

    def get_series_latest(self, series: SeriesName, index: Index) -> Any:
        """Get latest series value.

        Current value of an on-chain metric, by the series id from `search_series`. Returns the value alone, not inside a SeriesData object.

        Endpoint: `GET /api/series/{series}/{index}/latest`"""
        return self.get_json(f'/api/series/{_segment(series)}/{_segment(index)}/latest')

    def get_series_len(self, series: SeriesName, index: Index) -> int:
        """Get series data length

        Endpoint: `GET /api/series/{series}/{index}/len`"""
        return self.get_json(f'/api/series/{_segment(series)}/{_segment(index)}/len')

    def get_series_version(self, series: SeriesName, index: Index) -> Version:
        """Get series version.

        Returns the vector's schema/computation version, not its length or latest update. Appends and reorgs do not by themselves change this version.

        Endpoint: `GET /api/series/{series}/{index}/version`"""
        return self.get_json(f'/api/series/{_segment(series)}/{_segment(index)}/version')

    def get_series_bulk(self, *, series: SeriesList, index: Index, start: Optional[RangeIndex] = None, end: Optional[RangeIndex] = None, limit: Optional[Limit] = None, format: Optional[Format] = None) -> Union[List[AnySeriesData], str]:
        """Bulk series data.

        Fetch multiple series in a single request. Supports filtering by index and date range. Returns an array of SeriesData objects. For a single series, use `get_series` instead.

        Endpoint: `GET /api/series/bulk`"""
        params: List[Tuple[str, Any]] = []
        params.append(('series', series))
        params.append(('index', index))
        if start is not None: params.append(('start', start))
        if end is not None: params.append(('end', end))
        if limit is not None: params.append(('limit', limit))
        if format is not None: params.append(('format', format))
        query = urlencode(params)
        path = f'/api/series/bulk{"?" + query if query else ""}'
        if format == 'csv':
            return self.get_text(path)
        return [_series_data(raw) for raw in self.get_json(path)]

    def list_urpd_cohorts(self) -> List[UrpdCohort]:
        """Available URPD cohorts.

        Every URPD cohort once a UTXO set is published (none before, and none on a chain without prices, as off mainnet, where every cohort answers no data): the age aggregates (`all`, `sth`, `lth`, `age_under_4m`, ...), then the age bands from the youngest (`age_under_1h`, `age_1h_to_1d`, ...).

        Endpoint: `GET /api/urpd`"""
        return self.get_json('/api/urpd')

    def get_urpd_latest(self, cohort: UrpdCohort, *, agg: Optional[UrpdAggregation] = None, weight: Optional[UrpdWeight] = None) -> Urpd:
        """Latest URPD.

        URPD (UTXO realized price distribution: how much supply last moved at each price) for the latest published block; `date` echoes the date served. Fields, units, price-grid rounding and weighting as in `GET /api/urpd/{cohort}/{point}`.

        Endpoint: `GET /api/urpd/{cohort}`"""
        params: List[Tuple[str, Any]] = []
        if agg is not None: params.append(('agg', agg))
        if weight is not None: params.append(('weight', weight))
        query = urlencode(params)
        path = f'/api/urpd/{_segment(cohort)}{"?" + query if query else ""}'
        return self.get_json(path)

    def get_urpd(self, cohort: UrpdCohort, point: HeightOrDate, *, agg: Optional[UrpdAggregation] = None, weight: Optional[UrpdWeight] = None) -> Urpd:
        """URPD at block height or date.

        URPD (UTXO realized price distribution: how much supply last moved at each price) for a cohort at a block height or the last block of a UTC day. Returns `{ height, hash, date, cohort, weight, aggregation, close, supply, buckets }` where `buckets` is columns, `{ price, supply, realized_cap, unrealized_pnl }`, one entry per bucket in ascending price: the same block header and columnar layout as `GET /api/utxo-set/{point}`. `close`, `price`, `realized_cap`, and `unrealized_pnl` are USD; `supply` is BTC. `unrealized_pnl` can be negative. Bucket `realized_cap` and `unrealized_pnl` value each coin at its creation price on the price grid (four significant digits of the price in cents, within 0.05% of the exact price), rounded to the cent per bucket, so the buckets need not sum to the realized cap series. With a `wakefulness` or `mobility` `weight`, `supply` is the weighted supply (whole satoshis) and the bucket values follow it.

        Endpoint: `GET /api/urpd/{cohort}/{point}`"""
        params: List[Tuple[str, Any]] = []
        if agg is not None: params.append(('agg', agg))
        if weight is not None: params.append(('weight', weight))
        query = urlencode(params)
        path = f'/api/urpd/{_segment(cohort)}/{_segment(point)}{"?" + query if query else ""}'
        return self.get_json(path)

    def get_difficulty_adjustment(self) -> DifficultyAdjustment:
        """Difficulty adjustment.

        Get current difficulty adjustment progress and estimates. Every field is computed from the chain alone, so the answer changes only with a new block: elapsed time is measured to the tip block, and `estimatedRetargetDate` is the tip block's time plus `remainingTime`, where mempool.space counts both from its clock. That date is early by the tip's age and, with a block or two left in the epoch, can be before now; add `remainingTime` to your own clock for a date counted from now.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-difficulty-adjustment)*

        Endpoint: `GET /api/v1/difficulty-adjustment`"""
        return self.get_json('/api/v1/difficulty-adjustment')

    def get_prices(self) -> PricePoint:
        """Current BTC price.

        Returns bitcoin latest price (on-chain derived, USD only).

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-price)*

        Endpoint: `GET /api/v1/prices`"""
        return self.get_json('/api/v1/prices')

    def get_historical_price(self, *, timestamp: Optional[Timestamp] = None, currency: Optional[Currency] = None) -> HistoricalPrice:
        """Historical price.

        Completed four-hour BTC/USD closes, newest first as mempool.space lists them, labeled by interval end, from the first priced interval (2010-08-16). With a UNIX timestamp, returns the latest nonempty completed close at or before it; before the first close returns an empty list. The current partial interval is excluded. USD only (`currency` accepts `USD`); exchangeRates is empty.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-historical-price)*

        Endpoint: `GET /api/v1/historical-price`"""
        params: List[Tuple[str, Any]] = []
        if timestamp is not None: params.append(('timestamp', timestamp))
        if currency is not None: params.append(('currency', currency))
        query = urlencode(params)
        path = f'/api/v1/historical-price{"?" + query if query else ""}'
        return self.get_json(path)

    def get_address_breakdown(self) -> AddressBreakdown:
        """Funded addresses by type, exposure, last signed year and balance.

        Every address holding unspent outputs after the latest published block, by address type, exposure, the calendar year it last signed and balance: each cell's address count and the BTC they hold. Summed, the cells give the funded address count and the bitcoin addresses hold, overall or along any of these. Returns `{ height, hash, date, count, supply, edges, groups }`. `edges` are the balance bins' edges: bin `i` holds balances from `edges[i]` up to, not including, `edges[i + 1]`; bin 0 is a zero balance (only zero-value outputs held), the others cover 1 satoshi to the 21M BTC cap, 16 a decade: edges at 10^(k/16) satoshis rounded, each listed once, so every power of ten is one and the lowest bins are a satoshi or two wide. `groups` has one entry per type, exposure and year holding any address, `{ type, exposed, last_signed_year, count, supply, bins }`, its `bins` columns `{ bin, count, supply }` from the lowest balances. Types are p2pk (33- and 65-byte keys together), p2pkh, p2sh, p2wpkh, p2wsh and p2tr. An address is exposed once the chain shows its public key: a pay-to-key or Taproot address from its funding, any other once it spent. Counted per address: a key made public by another address of the same key isn't counted; that was 2,832 BTC (0.04% more exposed) at block 979,786. The last-signed year is the UTC calendar year of the address's last spend, or of its first funding if it never spent: funding it more keeps the year, and an address emptied and funded again counts from that funding. Amounts are BTC.

        Endpoint: `GET /api/address/breakdown`"""
        return self.get_json('/api/address/breakdown')

    def get_exposed_balances(self) -> ExposedBalances:
        """Exposed addresses by balance.

        The addresses whose public key the chain shows (pay-to-key and Taproot addresses, and any address once it spent) holding more than zero after the latest published block, by balance. Returns `{ height, hash, date, count, supply, bins }` where `bins` is columns, `{ min, max, count, supply }`, one entry per balance bin holding any, from the lowest balances: each bin holds balances from `min` up to, not including, `max`, 1/64 of a decade (3.7%) wide, its edges 10^(i/64) satoshis rounded, from 1 satoshi to the 21M BTC cap. Amounts are BTC. Counted per address: a key made public by another address of the same key isn't counted; that was 2,832 BTC (0.04% more exposed) at block 979,786.

        Endpoint: `GET /api/address/exposed-balances`"""
        return self.get_json('/api/address/exposed-balances')

    def get_address_hash_prefix_matches(self, address_type: AddressOutputType, prefix: str) -> AddressHashPrefixMatches:
        """Address hash-prefix matches.

        Find addresses by address type and by the first 1-16 hex nibbles of RapidHash v3 over the raw address payload bytes. Intended for privacy-preserving client-side wallet discovery without sending raw addresses or xpubs. Fetch metadata with `GET /api/address/{address}`.

        Endpoint: `GET /api/address/hash-prefix/{address_type}/{prefix}`"""
        return self.get_json(f'/api/address/hash-prefix/{_segment(address_type)}/{_segment(prefix)}')

    def get_address(self, address: Address) -> AddressStats:
        """Address information.

        Balance and transaction counts. Supports P2PKH, P2SH, P2WPKH, P2WSH, P2TR and P2A addresses, and P2PK public keys in hex (33 or 65 bytes). Whether the address's public key is on show: `GET /api/address/{address}/exposed`.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-address)*

        Endpoint: `GET /api/address/{address}`"""
        return self.get_json(f'/api/address/{_segment(address)}')

    def get_address_exposed(self, address: Address) -> AddressExposed:
        """Address exposure.

        Whether the address's public key is on the chain or in the mempool: `{"exposed": true, "by": "type"}`, or `{"exposed": false, "by": null}`. `by` is the first reason that applies, in this order: `type`, the address holds the key (`p2pk33`, `p2pk65` and `p2tr`); `spent`, a confirmed transaction spent from it (`p2pkh`, `p2sh`, `p2wpkh` and `p2wsh` show their key, or script, when they spend); `pending`, a transaction in the mempool spends from it; `sibling`, another address of the same key shows it. A `p2pkh` and a `p2wpkh` address of one compressed key share their 20 bytes, so a spend from either, confirmed or pending, shows both; and either is shown by a confirmed `p2pk33` or `p2pk65` output of that key (in its compressed or its uncompressed form). A `p2a` address has no key. `exposed: false` says only that the chain and the mempool don't show the key, never that it is safe. An address that isn't valid answers as it does for `GET /api/address/{address}`.

        Endpoint: `GET /api/address/{address}/exposed`"""
        return self.get_json(f'/api/address/{_segment(address)}/exposed')

    def get_address_txs(self, address: Address, *, after_txid: Optional[Txid] = None, max_txs: Optional[int] = None) -> List[Transaction]:
        """Address transactions.

        Get transaction history for an address, newest first: up to `max_txs` (50 by default and at most), mempool transactions first and confirmed ones filling the rest. To continue, pass the last returned txid as `after_txid`, or request `GET /api/address/{address}/txs/chain/{after_txid}` for confirmed history.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-address-transactions)*

        Endpoint: `GET /api/address/{address}/txs`"""
        params: List[Tuple[str, Any]] = []
        if after_txid is not None: params.append(('after_txid', after_txid))
        if max_txs is not None: params.append(('max_txs', max_txs))
        query = urlencode(params)
        path = f'/api/address/{_segment(address)}/txs{"?" + query if query else ""}'
        return self.get_json(path)

    def get_address_confirmed_txs(self, address: Address, *, max_txs: Optional[int] = None) -> List[Transaction]:
        """Address confirmed transactions.

        Get the newest confirmed transactions for an address, up to `max_txs` (25 by default and at most). For pagination, request `GET /api/address/{address}/txs/chain/{after_txid}` with the last returned txid.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-address-transactions-chain)*

        Endpoint: `GET /api/address/{address}/txs/chain`"""
        params: List[Tuple[str, Any]] = []
        if max_txs is not None: params.append(('max_txs', max_txs))
        query = urlencode(params)
        path = f'/api/address/{_segment(address)}/txs/chain{"?" + query if query else ""}'
        return self.get_json(path)

    def get_address_confirmed_txs_after(self, address: Address, after_txid: Txid, *, max_txs: Optional[int] = None) -> List[Transaction]:
        """Address confirmed transactions (paginated).

        Get the next confirmed transactions strictly older than `after_txid`, up to `max_txs` (25 by default and at most); a txid outside the address's history answers `[]` (Esplora-canonical pagination form, matches mempool.space).

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-address-transactions-chain)*

        Endpoint: `GET /api/address/{address}/txs/chain/{after_txid}`"""
        params: List[Tuple[str, Any]] = []
        if max_txs is not None: params.append(('max_txs', max_txs))
        query = urlencode(params)
        path = f'/api/address/{_segment(address)}/txs/chain/{_segment(after_txid)}{"?" + query if query else ""}'
        return self.get_json(path)

    def get_address_mempool_txs(self, address: Address, *, max_txs: Optional[int] = None) -> List[Transaction]:
        """Address mempool transactions.

        Get unconfirmed transactions for an address from the mempool, newest first, up to `max_txs` (50 by default and at most).

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-address-transactions-mempool)*

        Endpoint: `GET /api/address/{address}/txs/mempool`"""
        params: List[Tuple[str, Any]] = []
        if max_txs is not None: params.append(('max_txs', max_txs))
        query = urlencode(params)
        path = f'/api/address/{_segment(address)}/txs/mempool{"?" + query if query else ""}'
        return self.get_json(path)

    def get_address_utxos(self, address: Address) -> List[Utxo]:
        """Address UTXOs.

        Get unspent transaction outputs (UTXOs) for an address, including unconfirmed ones; outputs that mempool transactions spend are left out.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-address-utxo)*

        Endpoint: `GET /api/address/{address}/utxo`"""
        return self.get_json(f'/api/address/{_segment(address)}/utxo')

    def validate_address(self, address: str) -> AddressValidation:
        """Validate address.

        Validate a Bitcoin address and get information about its type and scriptPubKey. Returns `isvalid: false` with an error message for invalid addresses; a string that isn't 2 to 130 letters and digits answers 400.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-address-validate)*

        Endpoint: `GET /api/v1/validate-address/{address}`"""
        return self.get_json(f'/api/v1/validate-address/{_segment(address)}')

    def get_block(self, hash: BlockHash) -> BlockInfo:
        """Block information.

        Details of a block by hash: height, time, transaction count, size, weight, and difficulty.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-block)*

        Endpoint: `GET /api/block/{hash}`"""
        return self.get_json(f'/api/block/{_segment(hash)}')

    def get_block_v1(self, hash: BlockHash) -> BlockInfoV1:
        """Block (v1).

        Returns block details with extras by hash.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-v1)*

        Endpoint: `GET /api/v1/block/{hash}`"""
        return self.get_json(f'/api/v1/block/{_segment(hash)}')

    def get_block_header(self, hash: BlockHash) -> Hex:
        """Block header.

        Returns the hex-encoded 80-byte block header.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-header)*

        Endpoint: `GET /api/block/{hash}/header`"""
        return self.get_text(f'/api/block/{_segment(hash)}/header')

    def get_block_hash_by_height(self, height: Height) -> BlockHash:
        """Block hash by height.

        Block hash as plain text.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-height)*

        Endpoint: `GET /api/block-height/{height}`"""
        return self.get_text(f'/api/block-height/{_segment(height)}')

    def get_block_by_timestamp(self, timestamp: Timestamp) -> BlockTimestamp:
        """Block by timestamp.

        Find the block with the greatest header timestamp at or before the given UNIX timestamp, choosing the earliest height on ties.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-timestamp)*

        Endpoint: `GET /api/v1/mining/blocks/timestamp/{timestamp}`"""
        return self.get_json(f'/api/v1/mining/blocks/timestamp/{_segment(timestamp)}')

    def get_block_raw(self, hash: BlockHash) -> bytes:
        """Raw block.

        Returns the raw block data in binary format.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-raw)*

        Endpoint: `GET /api/block/{hash}/raw`"""
        return self.get(f'/api/block/{_segment(hash)}/raw')

    def get_block_status(self, hash: BlockHash) -> BlockStatus:
        """Block status.

        Whether the block is in the best chain and, if so, its height and the hash of the next block. A block outside the best chain (orphaned or unknown) reports `in_best_chain: false`.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-status)*

        Endpoint: `GET /api/block/{hash}/status`"""
        return self.get_json(f'/api/block/{_segment(hash)}/status')

    def get_block_tip_height(self) -> Height:
        """Block tip height.

        Height of the latest block.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-tip-height)*

        Endpoint: `GET /api/blocks/tip/height`"""
        return int(self.get_text('/api/blocks/tip/height'))

    def get_block_tip_hash(self) -> BlockHash:
        """Block tip hash.

        Hash of the latest block.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-tip-hash)*

        Endpoint: `GET /api/blocks/tip/hash`"""
        return self.get_text('/api/blocks/tip/hash')

    def get_block_txid(self, hash: BlockHash, index: BlockTxIndex) -> Txid:
        """Transaction ID at index.

        Retrieve a single transaction ID at a specific index within a block. Returns plain text txid.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-transaction-id)*

        Endpoint: `GET /api/block/{hash}/txid/{index}`"""
        return self.get_text(f'/api/block/{_segment(hash)}/txid/{_segment(index)}')

    def get_block_txids(self, hash: BlockHash) -> List[Txid]:
        """Block transaction IDs.

        Transaction IDs in block order.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-transaction-ids)*

        Endpoint: `GET /api/block/{hash}/txids`"""
        return self.get_json(f'/api/block/{_segment(hash)}/txids')

    def get_block_txs(self, hash: BlockHash) -> List[Transaction]:
        """Block transactions.

        Up to 25 transactions starting at index 0.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-transactions)*

        Endpoint: `GET /api/block/{hash}/txs`"""
        return self.get_json(f'/api/block/{_segment(hash)}/txs')

    def get_block_txs_from_index(self, hash: BlockHash, start_index: BlockTxIndex) -> List[Transaction]:
        """Block transactions (paginated).

        Up to 25 transactions starting at `start_index`, a multiple of 25.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-transactions)*

        Endpoint: `GET /api/block/{hash}/txs/{start_index}`"""
        return self.get_json(f'/api/block/{_segment(hash)}/txs/{_segment(start_index)}')

    def get_blocks(self) -> List[BlockInfo]:
        """Recent blocks.

        The last 10 blocks.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-blocks)*

        Endpoint: `GET /api/blocks`"""
        return self.get_json('/api/blocks')

    def get_blocks_from_height(self, height: Height) -> List[BlockInfo]:
        """Blocks from height.

        Retrieve up to 10 blocks going backwards from the given height. For example, height=100 returns blocks 100, 99, 98, ..., 91. Height=0 returns only block 0. A height past the tip is not found.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-blocks)*

        Endpoint: `GET /api/blocks/{height}`"""
        return self.get_json(f'/api/blocks/{_segment(height)}')

    def get_blocks_v1(self) -> List[BlockInfoV1]:
        """Recent blocks with extras.

        Retrieve the last 15 blocks with extended data including pool identification and fee statistics.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-blocks-v1)*

        Endpoint: `GET /api/v1/blocks`"""
        return self.get_json('/api/v1/blocks')

    def get_blocks_v1_from_height(self, height: Height) -> List[BlockInfoV1]:
        """Blocks from height with extras.

        Retrieve up to 15 blocks with extended data going backwards from the given height: the published blocks among the 15 heights ending at it, so fewer (or none) past the tip.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-blocks-v1)*

        Endpoint: `GET /api/v1/blocks/{height}`"""
        return self.get_json(f'/api/v1/blocks/{_segment(height)}')

    def get_chain_tips(self) -> List[ChainTip]:
        """Chain tips.

        Every chain tip the server's node knows (bitcoind's `getchaintips`, read at each new block): the best chain's tip and the last block of each fork, as the node lists them. Only what this node saw: a resynced one knows few forks. 503 until the node's first answer is read.

        Endpoint: `GET /api/v1/chain-tips`"""
        return self.get_json('/api/v1/chain-tips')

    def get_stale_tips(self) -> List[ChainTip]:
        """Stale tips.

        The last blocks of the 25 highest forks the server's node holds as valid (`valid-fork` or `valid-headers` in `getchaintips`), highest first; every fork at the last height listed comes along, so a page ends between heights. Each fork's other blocks are listed in `extras.orphans` of the block rows at their heights. mempool.space's `stale`, `canonical`, `resolvedBy` and `txOverlap` are left out: the stale block's own details aren't indexed, and the canonical blocks at the tip's height and the next are rows of `/api/v1/blocks/{height}`. 503 until the node's first answer is read.

        Endpoint: `GET /api/v1/stale-tips`"""
        return self.get_json('/api/v1/stale-tips')

    def get_stale_tips_below(self, height: Height) -> List[ChainTip]:
        """Stale tips below a height.

        The next page of `/api/v1/stale-tips`: the stale tips below `height`, highest first, 25 forks and every other at the last height listed; empty past the last.

        Endpoint: `GET /api/v1/stale-tips/{height}`"""
        return self.get_json(f'/api/v1/stale-tips/{_segment(height)}')

    def get_block_audit_record(self, hash: BlockHash) -> bytes:
        """Stored block audit.

        This server's audit of the block, byte for byte as stored: the summary, then the difference, each after its length as a big-endian u32. Another server takes it as a file named by the block's hash in its `<bitviewdir>/mempool/audit-imports/` folder, which fills its gaps and never replaces an audit it holds.

        Endpoint: `GET /api/server/audit/{hash}`"""
        return self.get(f'/api/server/audit/{_segment(hash)}')

    def get_audited_heights(self) -> List[List[Height]]:
        """Audited heights.

        The heights of this server's chain whose blocks it holds an audit of, as inclusive runs `[first, last]` in ascending order, such as `[[976752, 978502], [978716, 979120]]`. Another server compares them with its own, then takes each audit it lacks from `GET /api/server/audit/{hash}`.

        Endpoint: `GET /api/server/audits`"""
        return self.get_json('/api/server/audits')

    def get_block_audit_summary(self, hash: BlockHash) -> AuditSummary:
        """Block health of a block.

        The block's health against the block template expected from the mempool: `matchRate`, the percent of the template's counted transactions the block included, as mempool.space computes block health (extra transactions don't lower it; ones too fresh, conflicting, under 1 sat/vB or displaced by better-paying extras aren't counted), with the template's expected fees and weight and the block's height and time. A block with no audit answers 404.

        Endpoint: `GET /api/v1/block/{hash}/audit-summary`"""
        return self.get_json(f'/api/v1/block/{_segment(hash)}/audit-summary')

    def get_block_audit(self, hash: BlockHash) -> AuditDetail:
        """Transactions a block left out of or added to its expected template.

        The block's health and which transactions it left out of, or added to, the block template expected from the mempool: `missingTxs` (expected at 1 sat/vB or more, not mined, and not displaced by better-paying extras), `freshTxs` (expected, their package first seen within 3 minutes of the block, so not counted), `fullrbfTxs` (expected ones the block double-spent, with their descendants, and the mined ones that did it), `addedTxs` (mined, known but not expected) and `unseenTxs` (mined, not in the mempool before); `prioritizedTxs`, `sigopTxs` and `acceleratedTxs` are always empty here. A block with no audit answers 204 with no body, as mempool.space does, which the MCP tool reads as `null`.

        A 204 (no content) fails; the same name ending in "or none" reads it as null.

        Endpoint: `GET /api/v1/mining/blocks/audit/{hash}`"""
        return self.get_json(f'/api/v1/mining/blocks/audit/{_segment(hash)}')

    def get_block_audit_or_none(self, hash: BlockHash) -> Optional[AuditDetail]:
        """Transactions a block left out of or added to its expected template.

        The block's health and which transactions it left out of, or added to, the block template expected from the mempool: `missingTxs` (expected at 1 sat/vB or more, not mined, and not displaced by better-paying extras), `freshTxs` (expected, their package first seen within 3 minutes of the block, so not counted), `fullrbfTxs` (expected ones the block double-spent, with their descendants, and the mined ones that did it), `addedTxs` (mined, known but not expected) and `unseenTxs` (mined, not in the mempool before); `prioritizedTxs`, `sigopTxs` and `acceleratedTxs` are always empty here. A block with no audit answers 204 with no body, as mempool.space does, which the MCP tool reads as `null`.

        A 204 (no content) reads as null.

        Endpoint: `GET /api/v1/mining/blocks/audit/{hash}`"""
        return self.get_json_or_none(f'/api/v1/mining/blocks/audit/{_segment(hash)}')

    def get_block_audit_score(self, hash: BlockHash) -> AuditScoreResponse:
        """Block health score of a block.

        The block's health against the block template expected from the mempool, as `GET /api/v1/block/{hash}/audit-summary` defines it, in mempool.space's score shape: `matchRate` (percent), expected fees and weight. A block with no audit returns the JSON string "null".

        Endpoint: `GET /api/v1/mining/blocks/audit/score/{hash}`"""
        return self.get_json(f'/api/v1/mining/blocks/audit/score/{_segment(hash)}')

    def get_recent_audit_scores(self) -> List[AuditScore]:
        """Block health of the latest 16 blocks.

        The health of each audited block among the latest 16 against the block template expected from the mempool: `matchRate` in percent, mempool.space's block health, as `GET /api/v1/block/{hash}/audit-summary` defines it; each row names its block by hash.

        Endpoint: `GET /api/v1/mining/blocks/audit/scores`"""
        return self.get_json('/api/v1/mining/blocks/audit/scores')

    def get_audit_scores(self, height: Height) -> List[AuditScore]:
        """Block health of the 16 blocks through a height.

        The health of each audited block among the 16 ending at `height` against the block template expected from the mempool: `matchRate` in percent, mempool.space's block health, as `GET /api/v1/block/{hash}/audit-summary` defines it; each row names its block by hash.

        Endpoint: `GET /api/v1/mining/blocks/audit/scores/{height}`"""
        return self.get_json(f'/api/v1/mining/blocks/audit/scores/{_segment(height)}')

    def get_audit_predictions(self, time_period: TimePeriod) -> List[List[Union[int, Height, float]]]:
        """Block health over time.

        Block health against the block templates expected from the mempool over the period, as `[timestamp, height, matchRate]` rows (in percent, as `GET /api/v1/block/{hash}/audit-summary` defines it): one per time bucket, its first audited block. Over HTTP, the `x-total-count` header counts the period's audited blocks.

        Endpoint: `GET /api/v1/mining/blocks/predictions/{time_period}`"""
        return self.get_json(f'/api/v1/mining/blocks/predictions/{_segment(time_period)}')

    def get_transaction_audit(self, hash: BlockHash, txid: Txid) -> TxAudit:
        """Whether a mined transaction was expected.

        How one of the block's transactions compared with the block template expected from the mempool: `expected` (in the template), `seen` (in the mempool before the block) and `conflict` (it double-spent an expected transaction); `added`, `prioritized` and `accelerated` are always false here.

        Endpoint: `GET /api/v1/block/{hash}/tx/{txid}/audit`"""
        return self.get_json(f'/api/v1/block/{_segment(hash)}/tx/{_segment(txid)}/audit')

    def get_deployments(self) -> List[Deployment]:
        """Soft-fork deployments.

        Every soft fork miners signalled for with a block version number or one of version bits 0 to 12, oldest first: its signal, counting window, threshold, start and timeout, activation height and the source of each value. The series `version_bit_{bit}_block_count_*` and `version_{number}_or_higher_block_count_*` count the blocks signalling each.

        Endpoint: `GET /api/deployments`"""
        return self.get_json('/api/deployments')

    def get_pools(self) -> List[PoolInfo]:
        """List all mining pools.

        Every known mining pool.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pools)*

        Endpoint: `GET /api/v1/mining/pools`"""
        return self.get_json('/api/v1/mining/pools')

    def get_pool_ranking(self, time_period: TimePeriod) -> PoolsSummary:
        """Mining pool statistics.

        Get mining pool statistics for a time period.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pools)*

        Endpoint: `GET /api/v1/mining/pools/{time_period}`"""
        return self.get_json(f'/api/v1/mining/pools/{_segment(time_period)}')

    def get_pool(self, slug: PoolSlug) -> PoolDetail:
        """Mining pool details.

        Block counts and mining shares by time period for one pool.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pool)*

        Endpoint: `GET /api/v1/mining/pool/{slug}`"""
        return self.get_json(f'/api/v1/mining/pool/{_segment(slug)}')

    def get_pools_hashrate(self) -> List[PoolHashrateEntry]:
        """All pools hashrate (all time).

        Get weekly hashrate data, over the whole chain, of the mining pools that mined in the last week, by time and then their weekly rank.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pool-hashrates)*

        Endpoint: `GET /api/v1/mining/hashrate/pools`"""
        return self.get_json('/api/v1/mining/hashrate/pools')

    def get_pools_hashrate_by_period(self, time_period: TimePeriod) -> List[PoolHashrateEntry]:
        """All pools hashrate.

        Get weekly hashrate data, for a time period, of the mining pools that mined in the last week, by time and then their weekly rank.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pool-hashrates)*

        Endpoint: `GET /api/v1/mining/hashrate/pools/{time_period}`"""
        return self.get_json(f'/api/v1/mining/hashrate/pools/{_segment(time_period)}')

    def get_pool_hashrate(self, slug: PoolSlug) -> List[PoolHashrateEntry]:
        """Mining pool hashrate.

        Get hashrate history for a specific mining pool.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pool-hashrate)*

        Endpoint: `GET /api/v1/mining/pool/{slug}/hashrate`"""
        return self.get_json(f'/api/v1/mining/pool/{_segment(slug)}/hashrate')

    def get_pool_blocks(self, slug: PoolSlug) -> List[BlockInfoV1]:
        """Mining pool blocks.

        Get up to 100 recent blocks mined by a specific pool.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pool-blocks)*

        Endpoint: `GET /api/v1/mining/pool/{slug}/blocks`"""
        return self.get_json(f'/api/v1/mining/pool/{_segment(slug)}/blocks')

    def get_pool_blocks_from_height(self, slug: PoolSlug, height: Height) -> List[BlockInfoV1]:
        """Mining pool blocks before height.

        Get up to 100 blocks mined by a specific pool strictly below the given height (pass the last height of a page to get the next one).

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pool-blocks)*

        Endpoint: `GET /api/v1/mining/pool/{slug}/blocks/{height}`"""
        return self.get_json(f'/api/v1/mining/pool/{_segment(slug)}/blocks/{_segment(height)}')

    def get_hashrate(self) -> HashrateSummary:
        """Network hashrate (all time).

        Get network hashrate and difficulty data for all time.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-hashrate)*

        Endpoint: `GET /api/v1/mining/hashrate`"""
        return self.get_json('/api/v1/mining/hashrate')

    def get_hashrate_by_period(self, time_period: TimePeriod) -> HashrateSummary:
        """Network hashrate.

        Get network hashrate and difficulty data for a time period.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-hashrate)*

        Endpoint: `GET /api/v1/mining/hashrate/{time_period}`"""
        return self.get_json(f'/api/v1/mining/hashrate/{_segment(time_period)}')

    def get_difficulty_adjustments(self) -> List[DifficultyAdjustmentEntry]:
        """Difficulty adjustments (all time).

        Every difficulty adjustment in the chain's history.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-difficulty-adjustments)*

        Endpoint: `GET /api/v1/mining/difficulty-adjustments`"""
        return self.get_json('/api/v1/mining/difficulty-adjustments')

    def get_difficulty_adjustments_by_period(self, time_period: TimePeriod) -> List[DifficultyAdjustmentEntry]:
        """Difficulty adjustments.

        Get historical difficulty adjustments for a time period.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-difficulty-adjustments)*

        Endpoint: `GET /api/v1/mining/difficulty-adjustments/{time_period}`"""
        return self.get_json(f'/api/v1/mining/difficulty-adjustments/{_segment(time_period)}')

    def get_reward_stats(self, block_count: int) -> RewardStats:
        """Mining reward statistics.

        Get mining reward statistics for the last N blocks including total rewards, fees, and transaction count.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-reward-stats)*

        Endpoint: `GET /api/v1/mining/reward-stats/{block_count}`"""
        return self.get_json(f'/api/v1/mining/reward-stats/{_segment(block_count)}')

    def get_block_fees(self, time_period: TimePeriod) -> List[BlockFeesEntry]:
        """Block fees.

        Get average total fees per block for a time period.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-fees)*

        Endpoint: `GET /api/v1/mining/blocks/fees/{time_period}`"""
        return self.get_json(f'/api/v1/mining/blocks/fees/{_segment(time_period)}')

    def get_block_rewards(self, time_period: TimePeriod) -> List[BlockRewardsEntry]:
        """Block rewards.

        Get average coinbase reward (subsidy + fees) per block for a time period.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-rewards)*

        Endpoint: `GET /api/v1/mining/blocks/rewards/{time_period}`"""
        return self.get_json(f'/api/v1/mining/blocks/rewards/{_segment(time_period)}')

    def get_block_fee_rates(self, time_period: TimePeriod) -> List[BlockFeeRatesEntry]:
        """Block fee rates.

        Get block fee rate percentiles (min, 10th, 25th, median, 75th, 90th, max) for a time period, each a whole sat/vB (`/precise` for 3 decimals).

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-feerates)*

        Endpoint: `GET /api/v1/mining/blocks/fee-rates/{time_period}`"""
        return self.get_json(f'/api/v1/mining/blocks/fee-rates/{_segment(time_period)}')

    def get_block_fee_rates_precise(self, time_period: TimePeriod) -> List[BlockFeeRatesPreciseEntry]:
        """Block fee rates (precise).

        Get block fee rate percentiles (min, 10th, 25th, median, 75th, 90th, max) for a time period, each in sat/vB to 3 decimals.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-feerates)*

        Endpoint: `GET /api/v1/mining/blocks/fee-rates/{time_period}/precise`"""
        return self.get_json(f'/api/v1/mining/blocks/fee-rates/{_segment(time_period)}/precise')

    def get_block_sizes_weights(self, time_period: TimePeriod) -> BlockSizesWeights:
        """Block sizes and weights.

        Get average block sizes and weights for a time period.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-sizes-weights)*

        Endpoint: `GET /api/v1/mining/blocks/sizes-weights/{time_period}`"""
        return self.get_json(f'/api/v1/mining/blocks/sizes-weights/{_segment(time_period)}')

    def get_mempool_blocks(self) -> List[MempoolBlock]:
        """Projected mempool blocks.

        Projected blocks for fee estimation, up to eight as mempool.space's. Every block, block 0 the next, is packed as Core's block assembler packs (whole CPFP chunks by feerate, in dependency order, within Core's default weight and sigop budgets), ranked by the node's signed modified fees (including `prioritisetransaction`), with paid fees in the statistics. The last holds whatever is left: more than a block when the mempool is busy. `GET /api/mempool-blocks/{index}` serves each with its transactions, except such a last one.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-mempool-blocks-fees)*

        Endpoint: `GET /api/v1/fees/mempool-blocks`"""
        return self.get_json('/api/v1/fees/mempool-blocks')

    def get_recommended_fees(self) -> RecommendedFees:
        """Recommended fees.

        Recommended fee rates by confirmation target, in whole sat/vB.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-recommended-fees)*

        Endpoint: `GET /api/v1/fees/recommended`"""
        return self.get_json('/api/v1/fees/recommended')

    def get_precise_fees(self) -> PreciseRecommendedFees:
        """Recommended fee rates (precise).

        Recommended fee rates by confirmation target, with up to three decimal places and support for sub-sat/vB rates.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-recommended-fees-precise)*

        Endpoint: `GET /api/v1/fees/precise`"""
        return self.get_json('/api/v1/fees/precise')

    def get_mempool(self) -> MempoolInfo:
        """Mempool statistics.

        Current mempool backlog: transaction count, total virtual size, total fees, and fee histogram.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-mempool)*

        Endpoint: `GET /api/mempool`"""
        return self.get_json('/api/mempool')

    def get_mempool_txids(self) -> List[Txid]:
        """Mempool transaction IDs.

        Get all transaction IDs currently in the mempool.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-mempool-transaction-ids)*

        Endpoint: `GET /api/mempool/txids`"""
        return self.get_json('/api/mempool/txids')

    def get_mempool_recent(self) -> List[MempoolTxSummary]:
        """Recent mempool transactions.

        Get the last 10 transactions to enter the mempool.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-mempool-recent)*

        Endpoint: `GET /api/mempool/recent`"""
        return self.get_json('/api/mempool/recent')

    def get_replacements(self) -> List[ReplacementNode]:
        """Recent RBF replacements.

        Returns up to 25 most-recent RBF replacement trees across the whole mempool. Each entry has the shape of `replacements` in `GET /api/v1/tx/{txid}/rbf`.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-replacements)*

        Endpoint: `GET /api/v1/replacements`"""
        return self.get_json('/api/v1/replacements')

    def get_fullrbf_replacements(self) -> List[ReplacementNode]:
        """Recent full-RBF replacements.

        Same response shape as `GET /api/v1/replacements`, but limited to trees where at least one predecessor was non-signaling (full-RBF).

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-fullrbf-replacements)*

        Endpoint: `GET /api/v1/fullrbf/replacements`"""
        return self.get_json('/api/v1/fullrbf/replacements')

    def get_mempool_block(self, index: MempoolBlockIndex) -> MempoolBlockContent:
        """Projected mempool block.

        A projected mempool block with its transactions in block order, each in esplora's light shape as `GET /api/mempool/recent` lists them (`txid`, `fee`, `vsize`, `value`: the whole body is at `GET /api/tx/{txid}`), and its stats, by position as `GET /api/v1/fees/mempool-blocks` lists them: 0 is the next block, packed by Bitview as the rest are. The last one answers 404 while it holds more than a block (what's left of a busy mempool: only its stats are served), as does a block past the projection. The returned `hash` is an opaque content token: poll `GET /api/mempool-blocks/{index}/diff/{hash}` to follow changes instead of refetching the block.

        Endpoint: `GET /api/mempool-blocks/{index}`"""
        return self.get_json(f'/api/mempool-blocks/{_segment(index)}')

    def get_mempool_block_diff(self, index: MempoolBlockIndex, since: MempoolBlockHash) -> MempoolBlockDiff:
        """Projected mempool block changes.

        The projected mempool block's changes since the client's copy at `since`. `order` is the new block in order: each entry is either `[start, count]`, the client's transactions `start..start + count` kept in order, or a transaction in the same light shape as the block's, to place there, replacing what was known of its txid. Walk `order` once to rebuild, replace the cached `stats` with the response's, and evict what was cached for the txids in `removed`. Use the response `hash` as the next `since`; with `If-None-Match` an unchanged block answers 304. A `since` this server doesn't hold (aged out, another server's, or from before a restart) is answered from no copy, with `since` `"0"`: every entry is new and `removed` is empty, so replace the copy and drop what was cached for txids not in `order`.

        Endpoint: `GET /api/mempool-blocks/{index}/diff/{since}`"""
        return self.get_json(f'/api/mempool-blocks/{_segment(index)}/diff/{_segment(since)}')

    def get_block_template(self) -> BlockTemplate:
        """Next block template.

        The next block's template (BIP 22), built by Bitview: projected block 0's transactions in its order, as `GET /api/mempool-blocks/0` serves them, every parent before its children. It holds `version`, `previousblockhash`, `transactions` (each with `data`, `txid`, `hash`, `depends`, `fee`, `sigops`, `weight`), `coinbasevalue` (the subsidy plus the transactions' fees), `target`, `bits`, `curtime`, `mintime` (the tip's median time past plus one, raised by BIP 94 and BIP 54 at a retarget's edges, as Bitcoin Core computes it), `height`, `default_witness_commitment` and the rest, the format pools and mining software read. A complete block once a miner adds a coinbase paying `coinbasevalue` and carrying `default_witness_commitment`. Built once per projection of block 0 and dated as the request arrives (`curtime`), always on the current tip: `503` for the moment after a new block, until block 0 is projected on it. Bitcoin Core doesn't validate it first: check it as any template from a third party.

        *[BIP 22](https://github.com/bitcoin/bips/blob/master/bip-0022.mediawiki)*

        Endpoint: `GET /api/block-template`"""
        return self.get_json('/api/block-template')

    def get_txid_by_index(self, index: TxIndex) -> Txid:
        """Txid by index.

        Retrieve the transaction ID (txid) at a given global transaction index. Returns the txid as plain text.

        Endpoint: `GET /api/tx-index/{index}`"""
        return self.get_text(f'/api/tx-index/{_segment(index)}')

    def get_kind_txs(self, kind: str, *, start: Optional[int] = None, end: Optional[int] = None) -> KindTxs:
        """Transactions of a kind.

        Full details of the confirmed transactions of one kind, numbered from the oldest, 25 at most: `start` to `end` as in a series, the latest 25 without them. A kind is any the series both flag on each transaction (`has_{kind}` or `is_{kind}`, by `tx_index`) and count (`{kind}_tx_count_cumulative`, by `height`), such as `post_quantum_script`, `p2pk`, `inscription` or `coinjoin`; an unknown one answers with them all. That count is also each block's place in the list: a block's transactions are numbered from the count through the block before it to its own.

        Endpoint: `GET /api/txs/kind/{kind}`"""
        params: List[Tuple[str, Any]] = []
        if start is not None: params.append(('start', start))
        if end is not None: params.append(('end', end))
        query = urlencode(params)
        path = f'/api/txs/kind/{_segment(kind)}{"?" + query if query else ""}'
        return self.get_json(path)

    def get_cpfp(self, txid: Txid) -> Cpfp:
        """CPFP info.

        Returns ancestors and descendants for a CPFP (Child Pays For Parent) transaction, including the effective fee rate of the package. A mempool transaction answers its live package; a confirmed one its package among its block's transactions; an unknown transaction, or a confirmed one without relatives in its block, `{"ancestors":[]}`.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-children-pay-for-parent)*

        Endpoint: `GET /api/v1/cpfp/{txid}`"""
        return self.get_json(f'/api/v1/cpfp/{_segment(txid)}')

    def get_tx_rbf(self, txid: Txid) -> RbfResponse:
        """RBF replacement history.

        Returns the RBF replacement tree for a transaction, if any. Both `replacements` and `replaces` are null when the tx has no known RBF history within the mempool monitor's retention window. A history past 63 versions or 4,096 transactions comes cut to its newest part, its root marked `"truncated": true`.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction-rbf-history)*

        Endpoint: `GET /api/v1/tx/{txid}/rbf`"""
        return self.get_json(f'/api/v1/tx/{_segment(txid)}/rbf')

    def get_tx(self, txid: Txid) -> Transaction:
        """Transaction information.

        Full details of a transaction by txid: inputs, outputs, fee, size, and confirmation status.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction)*

        Endpoint: `GET /api/tx/{txid}`"""
        return self.get_json(f'/api/tx/{_segment(txid)}')

    def get_tx_hex(self, txid: Txid) -> Hex:
        """Transaction hex.

        Hex-encoded serialized transaction.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction-hex)*

        Endpoint: `GET /api/tx/{txid}/hex`"""
        return self.get_text(f'/api/tx/{_segment(txid)}/hex')

    def get_tx_merkleblock_proof(self, txid: Txid) -> Hex:
        """Transaction merkleblock proof.

        Get the merkleblock proof for a transaction (BIP37 format, hex encoded).

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction-merkleblock-proof)*

        Endpoint: `GET /api/tx/{txid}/merkleblock-proof`"""
        return self.get_text(f'/api/tx/{_segment(txid)}/merkleblock-proof')

    def get_tx_merkle_proof(self, txid: Txid) -> MerkleProof:
        """Transaction merkle proof.

        Merkle inclusion proof of a confirmed transaction in its block.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction-merkle-proof)*

        Endpoint: `GET /api/tx/{txid}/merkle-proof`"""
        return self.get_json(f'/api/tx/{_segment(txid)}/merkle-proof')

    def get_tx_outspend(self, txid: Txid, vout: Vout) -> TxOutspend:
        """Output spend status.

        Whether the output has been spent and, if so, the spending transaction details. An output no known transaction holds is unspent.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction-outspend)*

        Endpoint: `GET /api/tx/{txid}/outspend/{vout}`"""
        return self.get_json(f'/api/tx/{_segment(txid)}/outspend/{_segment(vout)}')

    def get_tx_outspends(self, txid: Txid) -> List[TxOutspend]:
        """All output spend statuses.

        Spend statuses in output-index order.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction-outspends)*

        Endpoint: `GET /api/tx/{txid}/outspends`"""
        return self.get_json(f'/api/tx/{_segment(txid)}/outspends')

    def get_tx_raw(self, txid: Txid) -> bytes:
        """Transaction raw.

        Returns a transaction as binary data.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction-raw)*

        Endpoint: `GET /api/tx/{txid}/raw`"""
        return self.get(f'/api/tx/{_segment(txid)}/raw')

    def get_tx_status(self, txid: Txid) -> TxStatus:
        """Transaction status.

        Retrieve the confirmation status of a transaction. Returns whether the transaction is confirmed and, if so, the block height, hash, and timestamp. A transaction not in the chain, pending or unknown, is `{"confirmed":false}`.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction-status)*

        Endpoint: `GET /api/tx/{txid}/status`"""
        return self.get_json(f'/api/tx/{_segment(txid)}/status')

    def get_transaction_times(self, *, txids: List[Txid]) -> List[Timestamp]:
        """Transaction first-seen times.

        First-seen UNIX timestamps in seconds, in request order, of transactions in the mempool or that recently left it other than by replacement (mined ones included); 0 otherwise.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#get-transaction-times)*

        Endpoint: `GET /api/v1/transaction-times`"""
        params: List[Tuple[str, Any]] = []
        for _v in txids: params.append(('txId[]', _v))
        query = urlencode(params)
        path = f'/api/v1/transaction-times{"?" + query if query else ""}'
        return self.get_json(path)

    def post_tx(self, body: str) -> Txid:
        """Broadcast transaction.

        Submit a raw transaction as hexadecimal text (at most 800000 request bytes, including whitespace: a standard transaction's largest size). Returns its txid as plain text. No responses are cached. Cancellation or a transport error after dispatch may leave the submission outcome unknown; do not automatically retry.

        *[Mempool.space docs](https://mempool.space/docs/api/rest#post-transaction)*

        Endpoint: `POST /api/tx`"""
        return self.post_text('/api/tx', body, 'text/plain; charset=utf-8')

    def get_utxo_set_latest(self) -> UtxoSet:
        """Latest UTXO set.

        The UTXO set after the latest published block, in the layout of `GET /api/utxo-set/{point}`.

        Endpoint: `GET /api/utxo-set`"""
        return self.get_json('/api/utxo-set')

    def get_utxo_set(self, point: HeightOrDate) -> UtxoSet:
        """UTXO set at block height or date.

        The UTXO set after a block (`840000`) or after the last published block of a UTC day (`YYYY-MM-DD`), by creation height. Returns `{ height, hash, date, count, supply, origins }`; entry `i` of `origins.count` and `origins.supply` (BTC) is what remains unspent of block `i`'s outputs.

        Endpoint: `GET /api/utxo-set/{point}`"""
        return self.get_json(f'/api/utxo-set/{_segment(point)}')

    def get_utxo_set_diff(self, point: HeightOrDate) -> UtxoSetDiff:
        """UTXO set changes of a block or date.

        What a block (`840000`) or a UTC day's published blocks (`YYYY-MM-DD`) changed in the UTXO set. Returns `{ first, last, hash, date, created, spent }`: `created` has one row per block, `spent` one row per creation height, each as columnar `height`, `count` and `supply` (BTC). The set after block `first - 1` plus `created` minus `spent` is the set after block `last`.

        Endpoint: `GET /api/utxo-set/{point}/diff`"""
        return self.get_json(f'/api/utxo-set/{_segment(point)}/diff')

    def get_blindbit_info(self) -> BlindbitInfo:
        """Server info.

        The network, the last indexed block, and which tweak modes the server serves: the full index and cut-through, both taking a dust limit.

        Endpoint: `GET /blindbit/mainnet/info`"""
        return self.get_json('/blindbit/mainnet/info')

    def get_blindbit_block_height(self) -> BlindbitBlockHeight:
        """Last indexed block.

        The height of the last indexed block.

        Endpoint: `GET /blindbit/mainnet/block-height`"""
        return self.get_json('/blindbit/mainnet/block-height')

    def get_blindbit_block_hash(self, height: Height) -> BlindbitBlockHash:
        """Block hash.

        The hash of the block at a height.

        Endpoint: `GET /blindbit/mainnet/block-hash/{height}`"""
        return self.get_json(f'/blindbit/mainnet/block-hash/{_segment(height)}')

    def get_blindbit_tweak_index(self, height: Height, *, dustLimit: Optional[int] = None) -> List[Tweak]:
        """Tweak index.

        The tweaks of a block's eligible transactions with a Taproot output of at least `dustLimit` sats, as compressed points in hex, in block order. A light wallet multiplies each by its scan key and tests the resulting output keys against the block's `filter/new-utxos`. `dustLimit` is optional and takes any value, as BlindBit takes it (0 when left out), but transactions whose Taproot outputs all hold less than 600 sats aren't held, so any limit below 600 answers as 600.

        Endpoint: `GET /blindbit/mainnet/tweak-index/{height}`"""
        params: List[Tuple[str, Any]] = []
        if dustLimit is not None: params.append(('dustLimit', dustLimit))
        query = urlencode(params)
        path = f'/blindbit/mainnet/tweak-index/{_segment(height)}{"?" + query if query else ""}'
        return self.get_json(path)

    def get_blindbit_tweaks(self, height: Height, *, dustLimit: Optional[int] = None) -> List[Tweak]:
        """Cut-through tweaks.

        `tweak-index`'s tweaks of the transactions that still have an unspent Taproot output of at least `dustLimit` sats, as of the last indexed block: what a wallet restoring its balance alone scans. The wallet's limit applies to unspent outputs even below 600 sats.

        Endpoint: `GET /blindbit/mainnet/tweaks/{height}`"""
        params: List[Tuple[str, Any]] = []
        if dustLimit is not None: params.append(('dustLimit', dustLimit))
        query = urlencode(params)
        path = f'/blindbit/mainnet/tweaks/{_segment(height)}{"?" + query if query else ""}'
        return self.get_json(path)

    def get_blindbit_filter(self, kind: BlindbitFilterKind, height: Height) -> BlindbitFilter:
        """Block filter.

        A BIP158 Golomb-coded set (P = 19, M = 784,931, keyed by the block hash) of the block's new Taproot output keys (`new-utxos`, the x-only keys) or of its spends of Taproot outputs (`spent`, hashed as in `spent-index`). Repeated elements count once, as in BIP158 (BlindBit repeats them), which leaves every membership test's answer the same.

        Endpoint: `GET /blindbit/mainnet/filter/{kind}/{height}`"""
        return self.get_json(f'/blindbit/mainnet/filter/{_segment(kind)}/{_segment(height)}')

    def get_blindbit_spent_index(self, height: Height) -> BlindbitSpentIndex:
        """Spent index.

        The block's spends of Taproot outputs, each the first 8 bytes of `sha256(txid ‖ vout ‖ block hash)` in hex (the txid and this block's hash in internal byte order, the vout little-endian): a wallet hashes its own outpoints to find which this block spends. Always an object, even when empty (BlindBit then answers `[]`, which spdk can't read).

        Endpoint: `GET /blindbit/mainnet/spent-index/{height}`"""
        return self.get_json(f'/blindbit/mainnet/spent-index/{_segment(height)}')

    def get_blindbit_utxos(self, height: Height) -> List[BlindbitUtxo]:
        """Taproot outputs.

        Every Taproot output of the block's eligible transactions (those `tweak-index` lists), in block order, each marked spent or not as of the last indexed block. `block_height` and `timestamp` are the block's (BlindBit sends 0 for the height, and for the time of spent outputs). An output whose key isn't a point on the curve is left out: it can't be a payment, and spdk refuses a whole block over one.

        Endpoint: `GET /blindbit/mainnet/utxos/{height}`"""
        return self.get_json(f'/blindbit/mainnet/utxos/{_segment(height)}')

    def post_blindbit_forward_tx(self, body: ForwardTx) -> Txid:
        """Broadcast transaction.

        Submits a raw transaction, `{"data": "<hex>"}`, to the node, as `POST /api/tx` does. Returns its txid as a JSON string. No responses are cached.

        Endpoint: `POST /blindbit/mainnet/forward-tx`"""
        return self.post_json('/blindbit/mainnet/forward-tx', json.dumps(body), 'application/json')

    def get_live_price(self) -> Optional[Dollars]:
        """Live BTC/USD price.

        Current BTC/USD price in dollars, derived from on-chain round-dollar output patterns in the oracle's recent-block window, with the mempool's outputs blended in when available, to the cent: `price` of `GET /api/oracle/live`. Confirmed per-height history is available at `GET /api/series/price/height`. Not found before the oracle's first prices.

        Endpoint: `GET /api/oracle/price`"""
        return self.get_json('/api/oracle/price')

    def get_oracle_live(self) -> OracleBlock:
        """The oracle now.

        The oracle's reading now, as `GET /api/oracle/blocks/{height}` reads a block: with the mempool's outputs blended in as the next block (`mempool` true, `height` the next block's, `outputs` the mempool's), its search from the tip's answer, `price` the live price; without a mempool at the tip, the tip block's own. One snapshot: its parts never from two moments, `hash` the confirmed tip it was read at. Not found before the oracle's first prices, nor before height 508,000.

        Endpoint: `GET /api/oracle/live`"""
        return self.get_json('/api/oracle/live')

    def get_oracle_block(self, height: Height) -> OracleBlock:
        """The oracle at a block.

        How the oracle read a confirmed block, after height 508,000: what it counted (the smoothed histogram of the payments of the block and the 11 before it, by amount on its log scale; the block's outputs as its filter judged them, each skipped one under the first rule that skips it), where it looked (every candidate bin in its window, 12 below the block before's answer to 11 above, with its score), what it found (the bin it picked and its price) and how well its stencil fits around that answer (every bin within 120 of it, with its score), with the stencil's 19 round-dollar amounts. Bins: 200 a decade, a bin `round(log10(sats) * 200)`; as where $100 lands, a bin is the price `10^(10 - bin / 200)` dollars. A settled block's never changes.

        Endpoint: `GET /api/oracle/blocks/{height}`"""
        return self.get_json(f'/api/oracle/blocks/{_segment(height)}')

    def get_oracle_payments(self, start: Height) -> OraclePayments:
        """The oracle's payments, 144 blocks at a time.

        For each of the 144 blocks from `start` (a multiple of 144, else a bad request; from 508,032, earlier ones out of range): its payments as the oracle filters them, each read as each of its 19 round-dollar amounts ($1 to $10,000) at its exact amount in sats, counted by the price each reading implies, in buckets a tenth of a bin wide (0.115% of price) over the block's search window: finer than the oracle's bins, the evidence behind its prices. The chunk at the tip holds its blocks so far, `hash` its last block's; a whole, settled chunk never changes.

        Endpoint: `GET /api/oracle/payments/{start}`"""
        return self.get_json(f'/api/oracle/payments/{_segment(start)}')

    def get_openapi(self) -> Any:
        """OpenAPI specification.

        Full OpenAPI 3.1 specification for this API. Build tools from this document.

        Endpoint: `GET /openapi.json`"""
        return self.get_json('/openapi.json')

    def get_api(self) -> Any:
        """Compact API summary.

        Compact custom summary of the OpenAPI specification for LLM reading: types instead of schemas, `returns` instead of responses, no examples; parameters keep their enum, default and bounds. Not valid OpenAPI: build tools from `GET /openapi.json`.

        Endpoint: `GET /api.json`"""
        return self.get_json('/api.json')
