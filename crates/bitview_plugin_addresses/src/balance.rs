use bitview_cohort::{AmountRange, AmountRangeId, CohortContext, CohortId};
use bitview_distribution::{
    families::{CountWithDeltas, CumulativeFiat, CumulativeValue},
    metrics::{CohortCapital, CohortSupply, ShareTotals},
};
use bitview_primitives::Count;
use bitview_traversable::Traversable;
use bitview_vecs::{CachedSeries, import_cached};
use brk_error::Result;
use brk_types::{Cents, CentsSats, Height, Sats, Version};
use vecdb::{ReadableBoxedVec, ReadableCloneableVec, ReadableVec, Rw, StorageMode, WritableVec};

use crate::{
    addr::{ImportContext, PredicateSupply, StoredCount},
    state::{AddrCohortState, RealizedOps},
};

/// One balance band: the funded addresses whose balance falls in it, ids
/// `balance_<band>_...`.
#[derive(Traversable)]
pub struct BalanceVecs<M: StorageMode = Rw> {
    /// Funded addresses whose balance falls in the band.
    #[traversable(rename = "funded")]
    #[traversable(lead = "Addresses: how many hold a balance in the band.")]
    pub address_count: CountWithDeltas<M>,
    pub supply: CohortSupply<M>,
    pub capital: CohortCapital<M>,
    pub utxos: BalanceUtxos<M>,
    pub activity: BalanceActivity<M>,
    pub realized: BalanceRealized<M>,
    pub exposed: BalanceExposed<M>,
}

/// The band's exposed addresses: ones whose public key or spending script is visible on the
/// chain (pay-to-key and Taproot from their first funding, hashed types once spent from).
#[derive(Traversable)]
pub struct BalanceExposed<M: StorageMode = Rw> {
    /// Funded exposed addresses whose balance falls in the band.
    /// Counted per address: a key made public by another address of the same key isn't counted;
    /// across all bands that was 2,832 BTC (0.04% more exposed) at block 979,786.
    #[traversable(lead = "Exposed addresses: how many hold a balance in the band.")]
    pub count: StoredCount<M>,
    /// Balance the band's exposed addresses hold; the share is of the band's supply.
    /// Counted per address: a key made public by another address of the same key isn't counted;
    /// across all bands that was 2,832 BTC (0.04% more exposed) at block 979,786.
    #[traversable(lead = "The bitcoin exposed addresses hold.")]
    pub supply: PredicateSupply<M>,
}

/// The empty band's exposed addresses: their count alone, holding nothing.
#[derive(Traversable)]
#[traversable(client = "ExposedCount")]
pub struct ZeroBalanceExposed<M: StorageMode = Rw> {
    /// Funded exposed addresses holding only zero-value outputs.
    /// Counted per address: an address whose key another address of the same key made public
    /// isn't counted.
    #[traversable(lead = "Exposed addresses: how many hold a balance in the band.")]
    pub count: StoredCount<M>,
}

#[derive(Traversable)]
pub struct BalanceUtxos<M: StorageMode = Rw> {
    /// Number of unspent outputs the band's addresses hold.
    #[traversable(lead = "Unspent outputs these addresses hold.")]
    pub count: CountWithDeltas<M>,
}

/// The empty band: funded addresses holding zero-value outputs, its counts alone, its amounts and
/// values all zero.
#[derive(Traversable)]
pub struct ZeroBalanceVecs<M: StorageMode = Rw> {
    /// Funded addresses whose balance falls in the band.
    #[traversable(rename = "funded")]
    #[traversable(lead = "Addresses: how many hold a balance in the band.")]
    pub address_count: CountWithDeltas<M>,
    pub utxos: BalanceUtxos<M>,
    pub exposed: ZeroBalanceExposed<M>,
}

impl ZeroBalanceVecs {
    pub fn import(ctx: &ImportContext<'_>) -> Result<Self> {
        let name = |metric: &str| {
            CohortContext::Balance.metric_name(CohortId::Amount(AmountRangeId::Zero), metric)
        };
        let version = ctx.version + Version::ONE;
        let count = |metric| {
            CountWithDeltas::import(ctx.db, &name(metric), version, ctx.mappings, ctx.windows)
        };
        Ok(Self {
            address_count: count("address_count")?,
            utxos: BalanceUtxos {
                count: count("utxo_count")?,
            },
            exposed: ZeroBalanceExposed {
                count: StoredCount::import(ctx, &name("exposed_address_count"), version)?,
            },
        })
    }

    #[inline(always)]
    pub fn push(&mut self, state: &AddrCohortState) {
        debug_assert_eq!(
            state.inner.supply.value,
            Sats::ZERO,
            "an empty balance holds value"
        );
        debug_assert_eq!(
            state.inner.realized.cap_raw(),
            CentsSats::ZERO,
            "an empty balance holds capital"
        );
        self.address_count.push(Count::from(state.addr_count));
        self.utxos
            .count
            .push(Count::from(state.inner.supply.utxo_count));
        self.exposed.count.push(state.exposed_count);
    }

    /// The band's state at the end of `height`, `None` without that block: no value.
    pub fn restore(&self, state: &mut AddrCohortState, height: Height) -> Option<()> {
        state.inner.supply.value = Sats::ZERO;
        state.inner.supply.utxo_count = u64::from(self.utxos.count.stored.collect_one(height)?);
        state.addr_count = u64::from(self.address_count.stored.collect_one(height)?);
        state.exposed_count = u64::from(self.exposed.count.stored.collect_one(height)?);
        state.exposed_supply = Sats::ZERO;
        Some(())
    }
}

#[derive(Traversable)]
#[traversable(client = "Activity")]
pub struct BalanceActivity<M: StorageMode = Rw> {
    /// Value the band's addresses spent in each block, each spend attributed by its address's
    /// balance immediately before that input is applied, so one address can contribute to
    /// several bands within a block. BTC representations use the spent output value; USD
    /// representations value it at the spending block's spot price.
    #[traversable(lead = "Transfer volume: the bitcoin these addresses spent.")]
    pub transfer_volume: CumulativeValue<M>,
}

#[derive(Traversable)]
#[traversable(client = "Realized")]
pub struct BalanceRealized<M: StorageMode = Rw> {
    /// Profit realized by the band's spends, each attributed by its address's balance
    /// immediately before that input is applied: spending value minus creation-date value,
    /// counted only for profitable spends.
    #[traversable(lead = "Realized profit: what these addresses' spends gained over what the coins cost.")]
    pub profit: CumulativeFiat<Cents, M>,
    /// Loss realized by the band's spends, each attributed by its address's balance immediately
    /// before that input is applied: creation-date value minus spending value, counted only for
    /// losing spends.
    #[traversable(lead = "Realized loss: what these addresses' spends lost against what the coins cost.")]
    pub loss: CumulativeFiat<Cents, M>,
}

impl BalanceVecs {
    /// `totals` are the supply and capital all addresses hold, the band's share denominators.
    pub fn import(
        ctx: &ImportContext<'_>,
        cohort: CohortId,
        totals: ShareTotals<'_>,
    ) -> Result<Self> {
        let name = |metric: &str| CohortContext::Balance.metric_name(cohort, metric);
        let version = ctx.version + Version::ONE;
        let flow_version = ctx.version + Version::TWO;
        let supply = CohortSupply::import(
            ctx.db,
            &name("supply"),
            version,
            ctx.mappings,
            ctx.windows,
            ctx.spot,
            totals.supply,
        )?;
        let exposed = BalanceExposed {
            count: StoredCount::import(ctx, &name("exposed_address_count"), version)?,
            supply: PredicateSupply::import(
                ctx,
                &name("exposed_address_supply"),
                &supply.total.stored,
            )?,
        };
        Ok(Self {
            address_count: CountWithDeltas::import(
                ctx.db,
                &name("address_count"),
                version,
                ctx.mappings,
                ctx.windows,
            )?,
            supply,
            capital: CohortCapital::import(
                ctx.db,
                name,
                version,
                ctx.mappings,
                ctx.windows,
                totals.capital,
            )?,
            utxos: BalanceUtxos {
                count: CountWithDeltas::import(
                    ctx.db,
                    &name("utxo_count"),
                    version,
                    ctx.mappings,
                    ctx.windows,
                )?,
            },
            activity: BalanceActivity {
                transfer_volume: CumulativeValue::import(
                    ctx.db,
                    &name("transfer_volume"),
                    flow_version,
                    ctx.mappings,
                    ctx.windows,
                )?,
            },
            realized: BalanceRealized {
                profit: CumulativeFiat::import(
                    ctx.db,
                    &name("realized_profit"),
                    flow_version,
                    ctx.mappings,
                    ctx.windows,
                )?,
                loss: CumulativeFiat::import(
                    ctx.db,
                    &name("realized_loss"),
                    flow_version,
                    ctx.mappings,
                    ctx.windows,
                )?,
            },
            exposed,
        })
    }

    #[inline(always)]
    pub fn push(&mut self, state: &AddrCohortState, price: Cents) {
        let inner = &state.inner;
        self.address_count.push(Count::from(state.addr_count));
        self.supply.total.push(inner.supply.value);
        self.utxos.count.push(Count::from(inner.supply.utxo_count));
        self.activity
            .transfer_volume
            .push_block(inner.sent, inner.sent.value_at(price));
        self.capital.push(inner.realized.cap());
        self.realized.profit.push_block(inner.realized.profit());
        self.realized.loss.push_block(inner.realized.loss());
        self.exposed.count.push(state.exposed_count);
        self.exposed.supply.value.push(state.exposed_supply);
    }

    /// The band's state at the end of `height`, `None` without that block.
    pub fn restore(&self, state: &mut AddrCohortState, height: Height) -> Option<()> {
        state.inner.supply.value = self.supply.total.stored.collect_one(height)?;
        state.inner.supply.utxo_count = u64::from(self.utxos.count.stored.collect_one(height)?);
        state.addr_count = u64::from(self.address_count.stored.collect_one(height)?);
        state.exposed_count = u64::from(self.exposed.count.stored.collect_one(height)?);
        state.exposed_supply = self.exposed.supply.value.stored.collect_one(height)?;
        Some(())
    }
}

/// The balance bands and the capital all addresses hold: the address root's capital and the bands'
/// capital share denominator.
#[derive(Traversable)]
pub struct Balances<M: StorageMode = Rw> {
    /// Address balance bands classify addresses by their aggregate balance.
    #[traversable(flatten)]
    #[traversable(lead = "Addresses, each with a balance of")]
    pub bands: AmountRange<BalanceVecs<M>, ZeroBalanceVecs<M>>,
    #[traversable(hidden)]
    pub capital: CachedSeries<Cents, M>,
}

impl Balances {
    /// `address_supply` is the supply all addresses hold, the bands' supply share denominator.
    pub fn import(
        ctx: &ImportContext<'_>,
        address_supply: &ReadableBoxedVec<Height, Sats>,
    ) -> Result<Self> {
        let capital = import_cached(
            ctx.db,
            "address_capital_cents",
            ctx.version + Version::new(3),
            ctx.mappings,
        )?;
        let address_capital = capital.read_only_boxed_clone();
        let totals = ShareTotals {
            supply: address_supply,
            capital: &address_capital,
        };
        Ok(Self {
            bands: AmountRange::try_from_fns(
                |_| ZeroBalanceVecs::import(ctx),
                |id| BalanceVecs::import(ctx, id.cohort(), totals),
            )?,
            capital,
        })
    }

    /// Writes each band's values and the capital they hold together, summed exactly and
    /// converted to cents once.
    #[inline(always)]
    pub fn push(&mut self, states: &AmountRange<AddrCohortState>, price: Cents) {
        let (zero, bands) = self.bands.split_mut();
        let (zero_state, band_states) = states.split();
        zero.push(zero_state);
        let mut capital = CentsSats::ZERO;
        for (band, state) in bands.into_iter().zip(band_states) {
            band.push(state, price);
            capital += state.inner.realized.cap_raw();
        }
        self.capital.push(capital.to_cents());
    }
}
