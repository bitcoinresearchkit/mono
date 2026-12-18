use bitview_cohort::Vintage;
use bitview_distribution::families::{CountWithDeltas, Supply};
use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_primitives::{Count, PartsPerMillion32};
use bitview_traversable::Traversable;
use bitview_vecs::{
    CachedSeries, CumulativeSource, LazyFlow, LazyIndexedVec, LazyPerBlock,
    LazyPercentCumulativeRolling, LazyPercentPerBlock, LazyRollingSumsFromHeight,
    LazyWindowStartVec, PerBlockCumulativeAverage, PerBlockCumulativeRolling, Resolutions,
    import_cached,
    ops::Quotient, shapes::Windows,
};
use brk_error::Result;
use brk_types::{Bitcoin, Cents, Dollars, Height, Sats, Version};
use vecdb::{
    BinaryTransform, Database, Ident, ReadableBoxedVec, ReadableCloneableVec, ReadableVec, Rw,
    StorageMode, WritableVec,
};

use super::{BlockActivityCounts, MemberState, ReuseState, YearSats};

pub struct ImportContext<'a> {
    pub db: &'a Database,
    pub version: Version,
    pub mappings: &'a MappingsVecs,
    pub windows: &'a Windows<&'a LazyWindowStartVec>,
    pub spot: &'a ReadableBoxedVec<Height, Cents>,
}

/// One address type's series, or every type's together (the root). A type's ids start with
/// its key (`p2pk_funded_address_count`); the root's start with the metric.
#[derive(Traversable)]
pub struct AddressVecs<M: StorageMode = Rw> {
    /// Addresses that hold at least one unspent output at the represented block.
    #[traversable(lead = "Funded addresses: how many hold bitcoin.")]
    pub funded: CountWithDeltas<M>,
    /// Previously seen addresses that hold no unspent outputs at the represented
    /// block.
    #[traversable(lead = "Empty addresses: used before, holding nothing now.")]
    pub empty: StoredCount<M>,
    /// All previously seen addresses, funded or empty.
    #[traversable(lead = "Addresses: all ever used, funded or empty.", accumulation = Cumulative)]
    pub total: LazyPerBlock<Count>,
    /// Addresses first observed in each block: the increase in the total address
    /// count.
    #[traversable(lead = "New addresses: seen for the first time.")]
    pub new: NewAddressCount,
    pub activity: ActivityVecs<M>,
    /// Mean balance of a funded address: the supply held by the addresses divided
    /// by the funded address count. Undefined (null) while no address is funded.
    #[traversable(lead = "Average balance of a funded address.")]
    pub avg_balance: AvgBalance,
    /// Addresses that have received more than one output over their lifetime. The two coinbase
    /// outputs overwritten by BIP30 duplicates at heights 91,842 and 91,880 do not count as
    /// received.
    #[traversable(
        client = "Reused",
        lead = "Reused addresses: ones that received more than once."
    )]
    pub reused: ReuseVecs<M>,
    /// Addresses from which more than one output has been spent over their
    /// lifetime.
    #[traversable(client = "Respent", lead = "Addresses spent from more than once.")]
    pub respent: ReuseVecs<M>,
    /// Addresses whose public key or spending script has appeared on-chain. P2PK
    /// and P2TR are exposed when funded; hashed script types become exposed when
    /// spent.
    /// Counted per address: a key made public by another address of the same key isn't counted;
    /// that was 2,832 BTC (0.04% more exposed) at block 979,786.
    #[traversable(lead = "Exposed addresses: ones whose public key or spending script is visible on the chain.")]
    pub exposed: ReuseVecs<M>,
    /// The exposed supply by the calendar year its address last signed: the year of the
    /// address's last spend, or of its funding when new or after being emptied (a pay-to-key or
    /// Taproot address never spent from counts from its first funding). Funding an address more
    /// keeps its year, so a year's supply falls only when its holders sign again or rises by
    /// payments to them. Years are UTC calendar years of the block's monotonic time; the share is
    /// of the exposed supply.
    /// Counted per address: a key made public by another address of the same key isn't counted;
    /// that was 2,832 BTC (0.04% more exposed) at block 979,786.
    #[traversable(wrap = "exposed", lead = "Exposed bitcoin whose address last signed in")]
    pub last_signed: Box<Vintage<PredicateSupply<M>>>,
    /// The supply the addresses hold, and the outputs they received and inputs they spent:
    /// the shares' and average balance's denominators.
    #[traversable(hidden)]
    pub(crate) supply: CachedSeries<Sats, M>,
    #[traversable(hidden)]
    outputs: CumulativeSource<Count, M>,
    #[traversable(hidden)]
    inputs: CumulativeSource<Count, M>,
}

#[derive(Traversable)]
pub struct StoredCount<M: StorageMode = Rw> {
    #[traversable(flatten)]
    pub value: LazyPerBlock<Count>,
    #[traversable(hidden)]
    pub stored: CachedSeries<Count, M>,
}

#[derive(Clone, Traversable)]
pub struct NewAddressCount {
    /// Value for the represented block. At time-period indexes, the total over the period.
    #[traversable(accumulation = Flow)]
    pub block: LazyFlow<Count>,
    /// The running total of new addresses is the address count of the same kind
    /// (`total_address_count`), not a `_cumulative` series.
    pub sum: LazyRollingSumsFromHeight<Count>,
}

#[derive(Traversable)]
#[traversable(client = "AddressesActivity")]
pub struct ActivityVecs<M: StorageMode = Rw> {
    /// Distinct previously funded addresses that received an output in the
    /// represented block while holding no unspent outputs immediately before
    /// that receive was applied (an address holding only zero-value outputs
    /// is not reactivated).
    #[traversable(lead = "Reactivated addresses: empty ones that received again.")]
    pub reactivated: PerBlockCumulativeAverage<Count, M>,
    /// Distinct addresses with at least one output spent in the represented block, zero-value
    /// outputs included.
    #[traversable(lead = "Sending addresses: how many spent in each block.")]
    pub sending: PerBlockCumulativeAverage<Count, M>,
    /// Distinct addresses that received at least one output in the represented block,
    /// zero-value outputs included.
    #[traversable(lead = "Receiving addresses: how many received in each block.")]
    pub receiving: PerBlockCumulativeAverage<Count, M>,
    /// Distinct addresses that both spent and received outputs in the
    /// represented block.
    #[traversable(lead = "Addresses that both sent and received in each block.")]
    pub bidirectional: PerBlockCumulativeAverage<Count, M>,
    /// Distinct addresses active in the represented block: sending plus
    /// receiving minus bidirectional addresses.
    #[traversable(lead = "Active addresses: how many sent or received in each block.")]
    pub active: PerBlockCumulativeAverage<Count, M>,
}

#[derive(Clone, Traversable)]
#[traversable(client = "Value")]
pub struct AvgBalance {
    /// Reported in BTC.
    pub btc: LazyPerBlock<Bitcoin>,
    /// Reported in US dollars: the BTC mean at the spot price.
    pub usd: LazyPerBlock<Dollars>,
}

/// Addresses meeting a predicate: receive-based reuse (more than one lifetime receive),
/// spend-based respending (more than one lifetime spend), or exposure.
#[derive(Traversable)]
pub struct ReuseVecs<M: StorageMode = Rw> {
    pub count: FundedTotal<M>,
    /// Balance held at the represented block by funded addresses meeting the
    /// predicate.
    #[traversable(lead = "The bitcoin these addresses hold.")]
    pub supply: PredicateSupply<M>,
    pub events: ReuseEvents<M>,
}

#[derive(Traversable)]
pub struct FundedTotal<M: StorageMode = Rw> {
    /// Addresses that hold unspent outputs at the represented block and meet
    /// the predicate.
    pub funded: StoredCount<M>,
    /// Addresses that have ever met the predicate, whether or not they hold
    /// unspent outputs at the represented block.
    #[traversable(accumulation = Cumulative)]
    pub total: StoredCount<M>,
}

#[derive(Traversable)]
pub struct PredicateSupply<M: StorageMode = Rw> {
    #[traversable(flatten)]
    pub value: Supply<M>,
    /// The predicate's supply as a share of the supply it is part of: all the addresses hold,
    /// unless the series says another.
    pub share: LazyPercentPerBlock<PartsPerMillion32>,
}

#[derive(Traversable)]
pub struct ReuseEvents<M: StorageMode = Rw> {
    /// Received outputs that leave their address meeting the predicate: for reuse, every output
    /// after an address's first lifetime output; for respending, outputs to an address that had
    /// already spent more than one output when the receive was applied; for exposure, outputs to
    /// an address exposed when paid, in transaction order (every pay-to-key and Taproot output,
    /// and outputs to a hashed address that has spent, the paying transaction included, so the
    /// change back from its first spend counts). Multiple qualifying outputs to one address
    /// count separately. Shares are of the outputs the addresses received; undefined (null) when
    /// there are none.
    pub outputs: EventCount<M>,
    /// Inputs spending from an address that met the predicate immediately before the input was
    /// applied. Multiple qualifying inputs of one address count separately. Shares are of the
    /// inputs the addresses spent; undefined (null) when there are none.
    pub inputs: EventCount<M>,
    /// Distinct active addresses meeting the predicate after their block's
    /// events, and their share of active addresses, counted per block (an
    /// address active in two blocks counts twice); the share is undefined (null) without active
    /// addresses.
    pub active: ActiveEvents<M>,
}

#[derive(Traversable)]
pub struct EventCount<M: StorageMode = Rw> {
    pub count: PerBlockCumulativeRolling<Count, M>,
    pub share: LazyPercentCumulativeRolling<PartsPerMillion32>,
}

#[derive(Traversable)]
#[traversable(client = "EventCount")]
pub struct ActiveEvents<M: StorageMode = Rw> {
    pub count: PerBlockCumulativeAverage<Count, M>,
    pub share: LazyPercentCumulativeRolling<PartsPerMillion32>,
}

impl AddressVecs {
    /// `prefix` is the member's id prefix (`p2pk_`, empty for the root).
    pub fn import(ctx: &ImportContext<'_>, prefix: &str) -> Result<Self> {
        let name = |metric: &str| format!("{prefix}{metric}");
        let count_version = ctx.version + Version::ONE;
        let supply = import_cached(
            ctx.db,
            &name("address_supply_sats"),
            count_version,
            ctx.mappings,
        )?;
        let outputs = CumulativeSource::import(
            ctx.db,
            &name("address_output_count_cumulative"),
            count_version,
            ctx.mappings,
        )?;
        let inputs = CumulativeSource::import(
            ctx.db,
            &name("address_input_count_cumulative"),
            count_version,
            ctx.mappings,
        )?;
        let funded = CountWithDeltas::import(
            ctx.db,
            &name("funded_address_count"),
            count_version,
            ctx.mappings,
            ctx.windows,
        )?;
        let empty = StoredCount::import(ctx, &name("empty_address_count"), count_version)?;
        let total_name = name("total_address_count");
        let total_source = LazyIndexedVec::new(
            &format!("{total_name}_source"),
            count_version,
            &funded.stored,
            &empty.stored,
            |_, funded, empty| funded + empty,
        );
        let total_periods =
            Resolutions::from_source(&total_name, &total_source, count_version, ctx.mappings);
        let total =
            LazyPerBlock::from_resolutions::<Ident>(&total_name, count_version, &total_periods);
        let new = NewAddressCount::new(
            ctx,
            &name("new_address_count"),
            &total_source,
            &total_periods,
        );
        let activity = ActivityVecs::import(ctx, prefix)?;
        let avg_balance =
            AvgBalance::new(ctx, &name("address_balance_avg"), &supply, &funded.stored);
        let reused = ReuseVecs::import(
            ctx,
            prefix,
            "reused",
            &activity,
            &supply,
            outputs.cumulative_source(),
            inputs.cumulative_source(),
        )?;
        let respent = ReuseVecs::import(
            ctx,
            prefix,
            "respent",
            &activity,
            &supply,
            outputs.cumulative_source(),
            inputs.cumulative_source(),
        )?;
        let exposed = ReuseVecs::import(
            ctx,
            prefix,
            "exposed",
            &activity,
            &supply,
            outputs.cumulative_source(),
            inputs.cumulative_source(),
        )?;
        let last_signed = Box::new(Vintage::try_from_fn(|id| {
            PredicateSupply::import(
                ctx,
                &name(&format!("last_signed_{}_exposed_address_supply", 2009 + id.index())),
                &exposed.supply.value.stored,
            )
        })?);
        Ok(Self {
            funded,
            empty,
            total,
            new,
            activity,
            avg_balance,
            reused,
            respent,
            exposed,
            last_signed,
            supply,
            outputs,
            inputs,
        })
    }

    #[inline(always)]
    pub fn push(&mut self, state: &MemberState) {
        self.funded.push(Count::from(state.funded));
        self.empty.push(state.empty);
        self.supply.push(state.supply);
        self.outputs.push_block(Count::from(state.outputs));
        self.inputs.push_block(Count::from(state.inputs));
        self.activity.push(&state.activity);
        self.reused.push(&state.reused);
        self.respent.push(&state.respent);
        self.exposed.push(&state.exposed);
        for (year, &value) in self.last_signed.iter_mut().zip(&state.last_signed.0) {
            year.value.push(Sats::from(value));
        }
    }

    /// The running counters at the end of `height`, `None` without that block.
    pub fn restore(&self, height: Height) -> Option<MemberState> {
        let count = |vec: &CachedSeries<Count>| vec.collect_one(height).map(u64::from);
        let supply = |supply: &PredicateSupply| supply.value.stored.collect_one(height);
        let reuse = |vecs: &ReuseVecs| -> Option<ReuseState> {
            Some(ReuseState {
                funded: count(&vecs.count.funded.stored)?,
                total: count(&vecs.count.total.stored)?,
                supply: supply(&vecs.supply)?,
                ..ReuseState::default()
            })
        };
        let mut last_signed = YearSats::default();
        for (slot, year) in last_signed.0.iter_mut().zip(self.last_signed.iter()) {
            *slot = u64::from(supply(year)?);
        }
        Some(MemberState {
            funded: count(&self.funded.stored)?,
            empty: count(&self.empty.stored)?,
            supply: self.supply.collect_one(height)?,
            reused: reuse(&self.reused)?,
            respent: reuse(&self.respent)?,
            exposed: reuse(&self.exposed)?,
            last_signed,
            ..MemberState::default()
        })
    }
}

impl StoredCount {
    pub(crate) fn import(ctx: &ImportContext<'_>, name: &str, version: Version) -> Result<Self> {
        let stored = import_cached(ctx.db, name, version, ctx.mappings)?;
        let value = LazyPerBlock::from_height_source::<Ident>(name, version, &stored, ctx.mappings);
        Ok(Self { value, stored })
    }

    #[inline(always)]
    pub(crate) fn push(&mut self, count: u64) {
        self.stored.push(Count::from(count));
    }
}

impl NewAddressCount {
    fn new(
        ctx: &ImportContext<'_>,
        name: &str,
        total: &impl ReadableCloneableVec<Height, Count>,
        total_periods: &Resolutions<Count>,
    ) -> Self {
        Self {
            block: LazyFlow::new(name, ctx.version, total_periods),
            sum: LazyRollingSumsFromHeight::new(
                &format!("{name}_sum"),
                ctx.version,
                total,
                ctx.windows,
                ctx.mappings,
            ),
        }
    }
}

impl ActivityVecs {
    fn import(ctx: &ImportContext<'_>, prefix: &str) -> Result<Self> {
        let import = |kind: &str| {
            PerBlockCumulativeAverage::import(
                ctx.db,
                &format!("{prefix}{kind}_address_count"),
                ctx.version + Version::TWO,
                ctx.mappings,
                ctx.windows,
            )
        };
        Ok(Self {
            reactivated: import("reactivated")?,
            sending: import("sending")?,
            receiving: import("receiving")?,
            bidirectional: import("bidirectional")?,
            active: import("active")?,
        })
    }

    #[inline(always)]
    fn push(&mut self, counts: &BlockActivityCounts) {
        self.reactivated
            .push_block(Count::from(u64::from(counts.reactivated)));
        self.sending
            .push_block(Count::from(u64::from(counts.sending)));
        self.receiving
            .push_block(Count::from(u64::from(counts.receiving)));
        self.bidirectional
            .push_block(Count::from(u64::from(counts.bidirectional)));
        self.active
            .push_block(Count::from(u64::from(counts.active())));
    }
}

impl AvgBalance {
    fn new(
        ctx: &ImportContext<'_>,
        name: &str,
        supply: &CachedSeries<Sats>,
        funded: &CachedSeries<Count>,
    ) -> Self {
        let version = ctx.version + Version::TWO;
        let btc = LazyIndexedVec::new(
            &format!("{name}_source"),
            version,
            supply,
            funded,
            // No funded address divides by zero: a non-finite mean, served as null.
            |_, supply, count| {
                Bitcoin::from(f64::from(Bitcoin::from(supply)) / u64::from(count) as f64)
            },
        );
        let usd = LazyIndexedVec::new(
            &format!("{name}_usd_source"),
            version,
            &btc,
            ctx.spot,
            |_, btc, spot| Dollars::from(f64::from(btc) * f64::from(Dollars::from(spot))),
        );
        Self {
            btc: LazyPerBlock::from_height_source::<Ident>(name, version, &btc, ctx.mappings),
            usd: LazyPerBlock::from_height_source::<Ident>(
                &format!("{name}_usd"),
                version,
                &usd,
                ctx.mappings,
            ),
        }
    }
}

impl ReuseVecs {
    fn import(
        ctx: &ImportContext<'_>,
        prefix: &str,
        predicate: &str,
        activity: &ActivityVecs,
        address_supply: &CachedSeries<Sats>,
        outputs: &impl ReadableCloneableVec<Height, Count>,
        inputs: &impl ReadableCloneableVec<Height, Count>,
    ) -> Result<Self> {
        let name = |metric: &str| format!("{prefix}{metric}");
        let count = |metric: &str| {
            PerBlockCumulativeRolling::import(
                ctx.db,
                &name(&format!("{metric}_count")),
                ctx.version + Version::ONE,
                ctx.mappings,
                ctx.windows,
            )
        };
        let output_metric = format!("output_to_{predicate}_address");
        let output_count = count(&output_metric)?;
        let output_share = event_share(
            ctx,
            &name(&format!("{output_metric}_share")),
            output_count.cumulative_source(),
            outputs,
        );
        let input_metric = format!("input_from_{predicate}_address");
        let input_count = count(&input_metric)?;
        let input_share = event_share(
            ctx,
            &name(&format!("{input_metric}_share")),
            input_count.cumulative_source(),
            inputs,
        );
        let active_count = PerBlockCumulativeAverage::import(
            ctx.db,
            &name(&format!("active_{predicate}_address_count")),
            ctx.version,
            ctx.mappings,
            ctx.windows,
        )?;
        let active_share = event_share(
            ctx,
            &name(&format!("active_{predicate}_address_share")),
            active_count.cumulative_source(),
            activity.active.cumulative_source(),
        );
        Ok(Self {
            count: FundedTotal::import(ctx, prefix, predicate)?,
            supply: PredicateSupply::import(
                ctx,
                &name(&format!("{predicate}_address_supply")),
                address_supply,
            )?,
            events: ReuseEvents {
                outputs: EventCount {
                    count: output_count,
                    share: output_share,
                },
                inputs: EventCount {
                    count: input_count,
                    share: input_share,
                },
                active: ActiveEvents {
                    count: active_count,
                    share: active_share,
                },
            },
        })
    }

    #[inline(always)]
    fn push(&mut self, state: &ReuseState) {
        self.count.push(state.funded, state.total);
        self.supply.value.push(state.supply);
        let events = &mut self.events;
        events
            .outputs
            .count
            .push_block(Count::from(state.output_events));
        events
            .inputs
            .count
            .push_block(Count::from(state.input_events));
        events.active.count.push_block(Count::from(state.active));
    }
}

impl FundedTotal {
    fn import(ctx: &ImportContext<'_>, prefix: &str, predicate: &str) -> Result<Self> {
        let version = ctx.version + Version::ONE;
        Ok(Self {
            funded: StoredCount::import(
                ctx,
                &format!("{prefix}funded_{predicate}_address_count"),
                version,
            )?,
            total: StoredCount::import(
                ctx,
                &format!("{prefix}total_{predicate}_address_count"),
                version,
            )?,
        })
    }

    #[inline(always)]
    fn push(&mut self, funded: u64, total: u64) {
        self.funded.push(funded);
        self.total.push(total);
    }
}

impl PredicateSupply {
    /// `address_supply` is the supply the predicate is a part of, the share's denominator.
    pub fn import(
        ctx: &ImportContext<'_>,
        name: &str,
        address_supply: &CachedSeries<Sats>,
    ) -> Result<Self> {
        let version = ctx.version + Version::ONE;
        let value = Supply::import(ctx.db, name, version, ctx.mappings, ctx.spot)?;
        let share_name = format!("{name}_share");
        let source = LazyIndexedVec::new(
            &format!("{share_name}_ppm"),
            version,
            &value.stored,
            address_supply,
            |_, part, total| Quotient::<PartsPerMillion32>::apply(part, total),
        );
        let share =
            LazyPercentPerBlock::from_height_source(&share_name, version, &source, ctx.mappings);
        Ok(Self { value, share })
    }
}

/// A cumulative or windowed share of two cumulative counts.
fn event_share(
    ctx: &ImportContext<'_>,
    name: &str,
    numerator: &impl ReadableCloneableVec<Height, Count>,
    denominator: &impl ReadableCloneableVec<Height, Count>,
) -> LazyPercentCumulativeRolling<PartsPerMillion32> {
    LazyPercentCumulativeRolling::from_cumulative_ratio::<Count, Count, Quotient<PartsPerMillion32>>(
        name,
        ctx.version,
        numerator,
        denominator,
        ctx.windows,
        ctx.mappings,
    )
}
