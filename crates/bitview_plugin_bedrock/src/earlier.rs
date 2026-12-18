use bitview_plugin::SeriesAlias;
use bitview_traversable::Traversable;
use bitview_vecs::{IndexSources, LazyFiatPerBlock, LazySpotValuePerBlock};
use brk_types::{Cents, Height, Version};
use vecdb::ReadableBoxedVec;

use super::{
    EntryLayerId, EntryVecs, LevelId, LossPercentileId, MeasureId, ModeId, PriceBandId,
    ProfitPercentileId,
};

/// The key of v0.14.0's lowest entry band, which v0.15.0 split in three.
const BELOW_P99_9_FLOOR: &str = "below_p99_9_floor";

/// The mode's word in v0.14.0's ids and places; a new mode has none to keep and needs its own arm.
fn released_word(mode: ModeId) -> &'static str {
    match mode {
        ModeId::Awake => "awake",
        ModeId::Mobile => "mobile",
        ModeId::Unweighted => "unweighted",
    }
}

/// v0.14.0's lowest entry band, below the 99.9th-percentile floor, at its released place and
/// ids: the sum of the supply version's three bands it split into (v0.14.0 had only that version).
/// A coin is in one of them when its creation block's share in loss was at or beyond the
/// 99.9th-percentile threshold (v0.14.0 counted only a share past it); views over their stored
/// series.
#[derive(Clone, Traversable)]
pub struct Earlier {
    /// Supply created at a block whose share in loss was at or beyond the version's
    /// 99.9th-percentile threshold, less what has been spent since, each age range of it weighted
    /// as the mode weighs it: the supply version's three deepest rock bands together. Null until a
    /// coin can be placed in them.
    #[traversable(
        wrap = "entry_supply",
        rename = "below_p99_9_floor",
        lead = "Entry supply: the bitcoin that last moved while the price sat below the 99.9th-percentile floor."
    )]
    pub entry_supply_below_p99_9_floor: LazySpotValuePerBlock,
    /// Capital of that supply: each unspent output at its creation price, each age range of it
    /// weighted as the mode weighs it. Null until a coin can be placed in the bands.
    #[traversable(
        wrap = "entry_capital",
        rename = "below_p99_9_floor",
        lead = "Entry capital: what that bitcoin cost."
    )]
    pub entry_capital_below_p99_9_floor: LazyFiatPerBlock<Cents>,
}

impl Earlier {
    /// `supply` is the mode's supply version's entry vecs, imported at `version`. The ids are
    /// built from the mode's released word, as its aliases are.
    pub fn import(
        mode: ModeId,
        supply: &EntryVecs,
        version: Version,
        mappings: &IndexSources,
        spot_price: &ReadableBoxedVec<Height, Cents>,
    ) -> Self {
        let (entry_supply_below_p99_9_floor, entry_capital_below_p99_9_floor) = supply.sum(
            &format!("bedrock_{}", released_word(mode)),
            BELOW_P99_9_FLOOR,
            &[
                EntryLayerId::BetweenP99_9AndP99_99Floors,
                EntryLayerId::BetweenP99_99AndP99_999Floors,
                EntryLayerId::BelowP99_999Floor,
            ],
            version,
            mappings,
            spot_price,
        );
        Self {
            entry_supply_below_p99_9_floor,
            entry_capital_below_p99_9_floor,
        }
    }
}

/// The places and ids v0.14.0 served each mode's model by, before the capital version: the same
/// series as the supply version's now. Its floors, the cost-basis levels above the 95th-percentile
/// floor and the entry bands between the five floors it had were named without a measure (the
/// entry supply's dollars also as a market cap); its thresholds and rank keep their ids and moved
/// under `supply`. The released words are written out, since they keep answering as aliases whatever the
/// fields are called later; each is paired with the id whose current name the target is built
/// from, so renaming a field re-points its aliases. The registry stops the start if a target is
/// missing.
pub fn aliases() -> Vec<SeriesAlias> {
    const PROFIT_THRESHOLDS: [(&str, ProfitPercentileId); 5] = [
        ("p5", ProfitPercentileId::P5),
        ("p2", ProfitPercentileId::P2),
        ("p1", ProfitPercentileId::P1),
        ("p0_5", ProfitPercentileId::P0_5),
        ("p0_1", ProfitPercentileId::P0_1),
    ];
    const FLOORS: [(&str, LossPercentileId); 5] = [
        ("p95", LossPercentileId::P95),
        ("p98", LossPercentileId::P98),
        ("p99", LossPercentileId::P99),
        ("p99_5", LossPercentileId::P99_5),
        ("p99_9", LossPercentileId::P99_9),
    ];
    const LEVELS: [(&str, LevelId); 9] = [
        ("p10", LevelId::P10),
        ("p20", LevelId::P20),
        ("p30", LevelId::P30),
        ("p40", LevelId::P40),
        ("median", LevelId::Median),
        ("p60", LevelId::P60),
        ("p70", LevelId::P70),
        ("p80", LevelId::P80),
        ("p90", LevelId::P90),
    ];
    const BANDS: [(&str, EntryLayerId); 4] = [
        (
            "between_p95_and_p98_floors",
            EntryLayerId::BetweenP95AndP98Floors,
        ),
        (
            "between_p98_and_p99_floors",
            EntryLayerId::BetweenP98AndP99Floors,
        ),
        (
            "between_p99_and_p99_5_floors",
            EntryLayerId::BetweenP99AndP99_5Floors,
        ),
        (
            "between_p99_5_and_p99_9_floors",
            EntryLayerId::BetweenP99_5AndP99_9Floors,
        ),
    ];
    let supply = MeasureId::Supply;
    let mut aliases = Vec::new();
    for &mode in ModeId::ALL {
        let mode_key = released_word(mode);
        let released = format!("bedrock_{mode_key}");
        let current = mode.id();
        let current_supply = format!("{current}_{}", supply.name());
        let mut alias = |path: &[&str], alias: String, target: String| {
            aliases.push(SeriesAlias {
                path: [mode_key]
                    .iter()
                    .chain(path)
                    .map(|key| (*key).to_owned())
                    .collect(),
                name: alias,
                target,
            });
        };
        for (key, id) in PROFIT_THRESHOLDS {
            alias(
                &["supply_in_profit_share_threshold", key],
                format!("{released}_supply_in_profit_share_threshold_{key}"),
                format!("{current_supply}_in_profit_share_threshold_{}", id.name()),
            );
        }
        for (key, id) in FLOORS {
            alias(
                &["supply_in_loss_share_threshold", key],
                format!("{released}_supply_in_loss_share_threshold_{key}"),
                format!("{current_supply}_in_loss_share_threshold_{}", id.name()),
            );
        }
        alias(
            &["supply_in_profit_share_rank"],
            format!("{released}_supply_in_profit_share_rank"),
            format!("{current_supply}_in_profit_share_rank"),
        );
        for (key, id) in FLOORS {
            alias(
                &["floor", key],
                format!("{released}_floor_{key}"),
                format!("{current}_{}", PriceBandId::Floor(id).suffix(supply)),
            );
        }
        for (key, id) in LEVELS {
            alias(
                &["cost_basis_above_p95_floor", key],
                format!("{released}_cost_basis_above_p95_floor_{key}"),
                format!("{current}_{}", PriceBandId::AboveFloor(id).suffix(supply)),
            );
        }
        for (band, id) in BANDS {
            let layer = id.name_in(supply);
            let btc = format!("{current}_entry_supply_{layer}");
            let usd = format!("{btc}_usd");
            alias(
                &["entry_supply", band, "btc"],
                format!("{released}_entry_supply_{band}"),
                btc,
            );
            alias(
                &["entry_supply", band, "usd"],
                format!("{released}_entry_supply_{band}_usd"),
                usd.clone(),
            );
            alias(
                &["entry_supply", band, "market_cap"],
                format!("{released}_entry_market_cap_{band}"),
                usd,
            );
            alias(
                &["entry_capital", band],
                format!("{released}_entry_capital_{band}"),
                format!("{current}_entry_capital_{layer}"),
            );
        }
        // The band itself is served at its place again under its released ids (`Earlier`), its
        // market cap as its dollars.
        alias(
            &["entry_supply", BELOW_P99_9_FLOOR, "market_cap"],
            format!("{released}_entry_market_cap_{BELOW_P99_9_FLOOR}"),
            format!("{released}_entry_supply_{BELOW_P99_9_FLOOR}_usd"),
        );
    }
    aliases
}
