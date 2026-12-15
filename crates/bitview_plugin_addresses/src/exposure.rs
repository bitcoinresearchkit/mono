use bitview_cohort::Vintage;
use bitview_distribution::families::{CumulativeValue, Supply};
use bitview_plugin::SeriesAlias;
use bitview_primitives::PartsPerMillion32;
use bitview_traversable::Traversable;
use bitview_vecs::{
    CachedSeries, LazyIndexedVec, LazyPercentPerBlock, LazySpotValuePerBlock, ops::Quotient,
};
use brk_error::Result;
use brk_types::{Cents, Height, Sats, Version};
use vecdb::{BinaryTransform, ReadableCloneableVec, ReadableVec, Rw, StorageMode};

use crate::{
    addr::{ImportContext, MemberState, PredicateSupply, StoredCount},
    block::Outflow,
    state::{ExposedRanking, RANKS},
};

/// How few of the largest exposed addresses hold half the exposed address supply.
const HALF_ADDRESS_COUNT: &str = "exposed_address_supply_half_address_count";

/// Ids bitview.space served before any release under an earlier name: they answer as their
/// current ids, outside the clients, as no released client had them. The served words are written
/// out. The revealed flow's first name was a `_supply` name, read as a stock. The half count's
/// began with `exposed_supply`, which now names the exposed addresses' supply with bare multisig's.
pub fn aliases() -> Vec<SeriesAlias> {
    ["", "_cumulative", "_sum_24h", "_sum_1w", "_sum_1m", "_sum_1y"]
        .into_iter()
        .flat_map(|span| [span.to_owned(), format!("{span}_usd")])
        .map(|suffix| {
            SeriesAlias::server_only(
                format!("newly_exposed_address_supply{suffix}"),
                format!("exposed_address_revealed{suffix}"),
            )
        })
        .chain([SeriesAlias::server_only(
            "exposed_supply_half_address_count".to_owned(),
            HALF_ADDRESS_COUNT.to_owned(),
        )])
        .collect()
}

/// The exposed supply's flows and its part at addresses that never spent, for every address type
/// together alone, under the root's `exposed`, and every exposed coin, bare multisig's with the
/// addresses'. P2A, no address type, is not in them.
#[derive(Traversable)]
pub struct Exposure<M: StorageMode = Rw> {
    /// Every spendable coin whose public key is on the chain: the exposed addresses' and bare
    /// multisig's (`p2ms_supply`), whose keys its script holds. Its share is of all unspent
    /// outputs. Read from the two when asked, never stored.
    #[traversable(
        wrap = "exposed",
        rename = "all",
        lead = "Exposed supply: all the bitcoin whose public key is on the chain, at exposed addresses and in bare multisig."
    )]
    pub all: ExposedSupply,
    /// Bitcoin paid in each block to addresses already exposed when paid: every pay-to-key and
    /// Taproot output, and outputs to a hashed address that has spent, its first spending
    /// transaction included (the change back from it). The two coinbase outputs BIP30 duplicates
    /// overwrote at heights 91,842 and 91,880 leave as a negative inflow, netted within their
    /// blocks.
    /// Counted per address: a key made public by another address of the same key isn't counted;
    /// the exposed supply that left out was 2,832 BTC (0.04% more exposed) at block 979,786.
    #[traversable(
        wrap = "exposed",
        rename = "inflow",
        lead = "Exposed inflow: bitcoin paid to addresses already exposed."
    )]
    pub inflow: CumulativeValue<M>,
    /// Bitcoin left unspent at hashed addresses by the spends that exposed them: what an address
    /// holds after its first spending transaction's spends, that transaction's change apart (it is
    /// inflow). Inflow plus revealed minus outflow is each block's change in the exposed supply.
    /// Counted per address: a key made public by another address of the same key isn't counted;
    /// the exposed supply that left out was 2,832 BTC (0.04% more exposed) at block 979,786.
    #[traversable(
        wrap = "exposed",
        rename = "revealed",
        lead = "Exposed revealed: bitcoin newly exposed, left unspent at addresses by the spend that revealed their keys."
    )]
    pub revealed: CumulativeValue<M>,
    /// Bitcoin spent in each block from addresses exposed before the spending transaction.
    /// Counted per address: a key made public by another address of the same key isn't counted;
    /// the exposed supply that left out was 2,832 BTC (0.04% more exposed) at block 979,786.
    #[traversable(
        wrap = "exposed",
        rename = "outflow",
        lead = "Exposed outflow: bitcoin spent from exposed addresses."
    )]
    pub outflow: CumulativeValue<M>,
    /// Bitcoin spent in each block from hashed addresses (P2PKH, P2SH, P2WPKH, P2WSH) whose public
    /// key or script was hidden before the spending transaction: spends that show it. With the
    /// exposed outflow, everything addresses spent. Spends of outputs that are no address, such as
    /// bare multisig, are in neither.
    /// Counted per address: an address whose key another address of the same key made public
    /// counts as hidden; the exposed supply that left out was 2,832 BTC (0.04% more exposed) at
    /// block 979,786.
    #[traversable(
        wrap = "hidden",
        rename = "outflow",
        lead = "Hidden address outflow: bitcoin spent from addresses whose public key was hidden until that spend."
    )]
    pub hidden_outflow: CumulativeValue<M>,
    /// The bitcoin the largest exposed addresses hold, ranked by balance at the end of each block;
    /// the share is of the exposed address supply. Within the 3.7% balance bin a rank falls in, the
    /// addresses count at the bin's average.
    /// Counted per address: a key made public by another address of the same key isn't counted;
    /// that was 2,832 BTC (0.04% more exposed) at block 979,786.
    #[traversable(
        wrap = "exposed",
        rename = "top",
        lead = "Top exposed address supply: the bitcoin the largest exposed addresses hold."
    )]
    pub top: TopExposed<M>,
    /// The fewest exposed addresses that together hold at least half the exposed address supply:
    /// the largest first. Within the 3.7% balance bin the half falls in, the addresses count at
    /// the bin's average.
    /// Counted per address: a key made public by another address of the same key isn't counted;
    /// that was 2,832 BTC (0.04% more exposed) at block 979,786.
    #[traversable(
        wrap = "exposed",
        rename = "half_address_count",
        lead = "Exposed addresses holding half: how few of the largest exposed addresses hold half the bitcoin at exposed addresses."
    )]
    pub half_address_count: StoredCount<M>,
    /// The part of the exposed outflow paid to addresses whose public key isn't shown yet, which a
    /// quantum computer can't attack from the chain alone: hashed addresses (P2PKH, P2SH, P2WPKH,
    /// P2WSH) that had not spent, in the paying transaction included. Change sent to a new address
    /// counts. A transaction that also spends from other addresses counts for the exposed inputs'
    /// share of its inputs' value. The rest of the outflow went to exposed addresses, to outputs
    /// that are no hashed address, and to fees.
    /// Counted per address: an address whose key another address of the same key made public
    /// counts as hidden; the exposed supply that left out was 2,832 BTC (0.04% more exposed) at
    /// block 979,786.
    #[traversable(
        wrap = "exposed",
        rename = "outflow_to_hidden_address",
        lead = "Exposed outflow to hidden addresses: bitcoin moved from exposed addresses to ones whose public key is still hidden."
    )]
    pub outflow_to_hidden: CumulativeValue<M>,
    /// The part of the bitcoin spent from pay-to-public-key outputs (`p2pk_transfer_volume`) paid to
    /// addresses whose public key isn't shown yet, which a quantum computer can't attack from the
    /// chain alone: hashed addresses (P2PKH, P2SH, P2WPKH, P2WSH) that had not spent, in the paying
    /// transaction included. Change sent to a new address counts. A transaction that also spends
    /// other outputs counts for the pay-to-public-key inputs' share of its inputs' value.
    /// Counted per address: an address whose key another address of the same key made public
    /// counts as hidden; the exposed supply that left out was 2,832 BTC (0.04% more exposed) at
    /// block 979,786.
    #[traversable(
        wrap = "exposed",
        rename = "p2pk_outflow_to_hidden_address",
        lead = "Pay-to-public-key (P2PK) outflow to hidden addresses: bitcoin moved from pay-to-key outputs to addresses whose public key is still hidden."
    )]
    pub p2pk_outflow_to_hidden: CumulativeValue<M>,
    /// The exposed supply of addresses that never spent, by the calendar year of the address's
    /// first funding. Only pay-to-key and Taproot addresses can be in it: the other kinds are
    /// exposed only by spending. Never spent doesn't mean lost. Funding an address more keeps its
    /// year, and its first spend takes it out for good, even if it's funded again. Each year is
    /// the never-spent part of the exposed supply last signed in that year. Years are UTC calendar
    /// years of the block's monotonic time.
    #[traversable(
        wrap = "exposed",
        rename = "never_spent",
        lead = "Exposed bitcoin at addresses that never spent, first funded in"
    )]
    pub never_spent: Box<Vintage<Supply<M>>>,
}

#[derive(Clone, Traversable)]
pub struct ExposedSupply {
    #[traversable(flatten)]
    pub value: LazySpotValuePerBlock,
    pub share: LazyPercentPerBlock<PartsPerMillion32>,
}

impl ExposedSupply {
    fn new(
        ctx: &ImportContext<'_>,
        version: Version,
        exposed_address_supply: &CachedSeries<Sats>,
        p2ms_supply: &impl ReadableCloneableVec<Height, Sats>,
        all_supply: &impl ReadableCloneableVec<Height, Sats>,
    ) -> Self {
        let sats = LazyIndexedVec::new(
            "exposed_supply_sats_source",
            version,
            exposed_address_supply,
            p2ms_supply,
            |_, addresses: Sats, multisig: Sats| addresses + multisig,
        );
        let value = LazySpotValuePerBlock::from_sats_source(
            "exposed_supply",
            version,
            &sats,
            ctx.mappings,
            ctx.spot,
        );
        let share = LazyIndexedVec::new(
            "exposed_supply_share_ppm",
            version,
            &value.sats.height,
            all_supply,
            |_, part, total| Quotient::<PartsPerMillion32>::apply(part, total),
        );
        let share = LazyPercentPerBlock::from_height_source(
            "exposed_supply_share",
            version,
            &share,
            ctx.mappings,
        );
        Self { value, share }
    }
}

/// The bitcoin the largest 1, 10, … 1M exposed addresses hold, ids `top_<n>_exposed_address_supply`.
#[derive(Traversable)]
pub struct TopExposed<M: StorageMode = Rw> {
    pub _1: PredicateSupply<M>,
    pub _10: PredicateSupply<M>,
    pub _100: PredicateSupply<M>,
    pub _1k: PredicateSupply<M>,
    pub _10k: PredicateSupply<M>,
    pub _100k: PredicateSupply<M>,
    pub _1m: PredicateSupply<M>,
}

impl TopExposed {
    fn import(
        ctx: &ImportContext<'_>,
        exposed_address_supply: &CachedSeries<Sats>,
    ) -> Result<Self> {
        let top = |rank: &str| {
            PredicateSupply::import(
                ctx,
                &format!("top_{rank}_exposed_address_supply"),
                exposed_address_supply,
            )
        };
        Ok(Self {
            _1: top("1")?,
            _10: top("10")?,
            _100: top("100")?,
            _1k: top("1k")?,
            _10k: top("10k")?,
            _100k: top("100k")?,
            _1m: top("1m")?,
        })
    }

    /// In [`RANKS`] order.
    fn iter_mut(&mut self) -> [&mut PredicateSupply; RANKS.len()] {
        [
            &mut self._1,
            &mut self._10,
            &mut self._100,
            &mut self._1k,
            &mut self._10k,
            &mut self._100k,
            &mut self._1m,
        ]
    }
}

impl Exposure {
    /// `exposed_address_supply` is the root's, the top addresses' share denominator; `all_supply`
    /// is all unspent outputs'.
    pub fn import(
        ctx: &ImportContext<'_>,
        exposed_address_supply: &CachedSeries<Sats>,
        p2ms_supply: &impl ReadableCloneableVec<Height, Sats>,
        all_supply: &impl ReadableCloneableVec<Height, Sats>,
    ) -> Result<Self> {
        let version = ctx.version + Version::ONE;
        let flow =
            |name: &str| CumulativeValue::import(ctx.db, name, version, ctx.mappings, ctx.windows);
        Ok(Self {
            all: ExposedSupply::new(
                ctx,
                version,
                exposed_address_supply,
                p2ms_supply,
                all_supply,
            ),
            inflow: flow("exposed_address_inflow")?,
            revealed: flow("exposed_address_revealed")?,
            outflow: flow("exposed_address_outflow")?,
            hidden_outflow: flow("hidden_address_outflow")?,
            top: TopExposed::import(ctx, exposed_address_supply)?,
            half_address_count: StoredCount::import(ctx, HALF_ADDRESS_COUNT, version)?,
            outflow_to_hidden: flow("exposed_address_outflow_to_hidden_address")?,
            p2pk_outflow_to_hidden: flow("p2pk_exposed_address_outflow_to_hidden_address")?,
            never_spent: Box::new(Vintage::try_from_fn(|id| {
                Supply::import(
                    ctx.db,
                    &format!(
                        "first_funded_{}_never_spent_exposed_address_supply",
                        2009 + id.index()
                    ),
                    version,
                    ctx.mappings,
                    ctx.spot,
                )
            })?),
        })
    }

    /// `root` is every type's counters together (`AddrMetricsState::all`), `supply_before` the
    /// exposed supply before the block. What the paid-in and spent coins leave unexplained of its
    /// change is what the block's first spends revealed.
    #[inline(always)]
    pub fn push(
        &mut self,
        root: &MemberState,
        supply_before: Sats,
        outflow: Outflow,
        ranking: ExposedRanking,
        price: Cents,
    ) {
        let flows = &root.flows;
        let revealed = root.exposed.supply + outflow.total - supply_before - flows.inflow;
        for (vecs, value) in [
            (&mut self.inflow, flows.inflow),
            (&mut self.revealed, revealed),
            (&mut self.outflow, outflow.total),
            (&mut self.hidden_outflow, outflow.from_hidden),
            (&mut self.outflow_to_hidden, outflow.to_hidden),
            (&mut self.p2pk_outflow_to_hidden, outflow.p2pk_to_hidden),
        ] {
            vecs.push_block(value, value.value_at(price));
        }
        for (top, value) in self.top.iter_mut().into_iter().zip(ranking.top) {
            top.value.push(value);
        }
        self.half_address_count.push(ranking.half_count);
        for (year, &change) in self.never_spent.iter_mut().zip(&flows.never_spent.0) {
            let before = year.stored.collect_last().map_or(0, u64::from);
            year.push(Sats::from(before.strict_add_signed(change)));
        }
    }
}
