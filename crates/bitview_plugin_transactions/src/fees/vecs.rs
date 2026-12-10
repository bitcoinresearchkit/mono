use bitview_traversable::Traversable;
use bitview_vecs::CachedSeries;
use brk_types::{FeeRate, Height, Sats, TxIndex};
use vecdb::{PcoVec, Rw, StorageMode};

use super::ranges::Ranges;
use crate::{distribution::PerTxDistribution, flagged::Classified};

#[derive(Traversable)]
pub struct Vecs<M: StorageMode = Rw> {
    /// Coinbase output sum retained from the fee pass for mining rewards.
    #[traversable(hidden)]
    pub coinbase_value: M::Stored<PcoVec<Height, Sats>>,
    /// Transaction fee in satoshis: input value minus output value; coinbase is
    /// zero. The statistics count each of the block's non-coinbase transactions
    /// equally, zero fees included, as mempool.space's fee percentiles: sorted,
    /// min the first, max the last and percentile `p` at
    /// `sorted[max(0, floor(n * p) - 1)]`; zero for a block without them.
    /// Time-period indexes take the last block at or before the period's end.
    #[traversable(
        lead = "Transaction fee: what each transaction paid miners.",
        accumulation = Flow
    )]
    pub fee: PerTxDistribution<Sats, M>,
    /// Canonical block fee total: the sum of the block's transaction fees.
    #[traversable(hidden)]
    #[traversable(lead = "Fees: what a block's transactions paid miners, in all.")]
    pub total: M::Stored<PcoVec<Height, Sats>>,
    /// Fees of every block through this one: the denominator of fee chain shares.
    #[traversable(hidden)]
    pub total_cumulative: CachedSeries<Sats, M>,
    /// Raw transaction fee rate in sat/vB: fee divided by virtual size and
    /// rounded upward to the nearest 0.001 sat/vB. Coinbase and zero-fee
    /// transactions are zero.
    #[traversable(lead = "Fee rate: what transactions paid per virtual byte.")]
    pub(crate) fee_rate: M::Stored<PcoVec<TxIndex, FeeRate>>,
    /// Effective transaction fee rate in sat/vB after linearizing each same-block
    /// dependency component by ancestor set and chunking it so chunk feerates never
    /// increase. Every transaction in a chunk receives
    /// four times the chunk's combined fees divided by combined policy-adjusted weight:
    /// each transaction contributes max(weight, 20 * sigop cost). Rates use the exact
    /// quarter of that weight (no per-transaction vsize rounding), rounded upward to the
    /// nearest 0.001 sat/vB. The statistics weight the block's
    /// non-coinbase transactions, zero rates included, by virtual size, with
    /// Bitcoin Core's `getblockstats` rank rule (the first rate whose cumulative
    /// vsize reaches the percentile); min is the lower of the 1st percentile and
    /// the lowest rate among the transactions overlapping the block's last 2% of
    /// vsize, max the higher of the 99th percentile and the highest among those
    /// overlapping its first 2% (mempool.space's heuristic); null for a block
    /// without them. Time-period indexes take the last block at or before the period's end.
    #[traversable(
        lead = "Effective fee rate: what transactions paid per sigop-adjusted virtual byte, with the related transactions they confirm with."
    )]
    pub effective_fee_rate: PerTxDistribution<FeeRate, M>,
    /// Child-pays-for-parent (CPFP) parents: transactions whose effective (chunk) fee rate is
    /// higher than their own rate over the same policy-adjusted weight because same-block
    /// descendants raise their chunk's rate. This comparison uses 4 * fee / max(weight,
    /// 20 * sigop cost), not the separately published raw fee / ceil(weight / 4).
    #[traversable(
        client = "TransactionsFlagged",
        lead = "CPFP parents: transactions a later one paid to confirm (child pays for parent)."
    )]
    pub(crate) cpfp_parent: Classified<M>,
    /// Child-pays-for-parent (CPFP) children: transactions whose effective (chunk) fee rate is
    /// lower than their own rate over the same policy-adjusted weight because their fee
    /// raises a same-block chunk's rate. This comparison uses 4 * fee / max(weight,
    /// 20 * sigop cost), not the separately published raw fee / ceil(weight / 4).
    #[traversable(
        client = "TransactionsFlagged",
        lead = "CPFP children: transactions paying extra to confirm the ones before them (child pays for parent)."
    )]
    pub(crate) cpfp_child: Classified<M>,
    #[traversable(flatten)]
    pub ranges: Ranges<M>,
}
