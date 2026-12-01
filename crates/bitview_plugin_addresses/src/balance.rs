use bitview_cohort::{AmountRange, AmountRangeId, CohortContext, CohortId};
use bitview_distribution::{
    families::{CountWithDeltas, CumulativeFiat, CumulativeValue},
    metrics::{CohortCapital, CohortSupply, ShareTotals},
};
use bitview_primitives::Count;
use bitview_traversable::Traversable;
use bitview_vecs::{CachedSeries, import_cached_rolling};
use brk_error::Result;
use brk_types::{Cents, CentsSats, Height, Sats, Version};
use vecdb::{ReadableBoxedVec, ReadableCloneableVec, ReadableVec, Rw, StorageMode, WritableVec};

use crate::{
    addr::ImportContext,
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
    }

    /// The band's state at the end of `height`, `None` without that block: no value.
    pub fn restore(&self, state: &mut AddrCohortState, height: Height) -> Option<()> {
        state.inner.supply.value = Sats::ZERO;
        state.inner.supply.utxo_count = u64::from(self.utxos.count.stored.collect_one(height)?);
        state.addr_count = u64::from(self.address_count.stored.collect_one(height)?);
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
        Ok(Self {
            address_count: CountWithDeltas::import(
                ctx.db,
                &name("address_count"),
                version,
                ctx.mappings,
                ctx.windows,
            )?,
            supply: CohortSupply::import(
                ctx.db,
                &name("supply"),
                version,
                ctx.mappings,
                ctx.windows,
                ctx.spot,
                totals.supply,
            )?,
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
    }

    /// The band's state at the end of `height`, `None` without that block.
    pub fn restore(&self, state: &mut AddrCohortState, height: Height) -> Option<()> {
        state.inner.supply.value = self.supply.total.stored.collect_one(height)?;
        state.inner.supply.utxo_count = u64::from(self.utxos.count.stored.collect_one(height)?);
        state.addr_count = u64::from(self.address_count.stored.collect_one(height)?);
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
        let capital = import_cached_rolling(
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
