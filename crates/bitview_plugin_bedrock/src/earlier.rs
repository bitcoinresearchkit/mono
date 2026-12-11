use bitview_plugin::SeriesAlias;

use super::{
    EntryLayerId, LevelId, LossPercentileId, MeasureId, ModeId, PriceBandId, ProfitPercentileId,
};

/// The places and ids v0.14.0 served each mode's model by, before the capital version: the same
/// series as the supply version's now. Its floors, the cost-basis levels above the 95th-percentile
/// floor and the entry bands between the five floors it had were named without a measure (the
/// entry supply's dollars also as a market cap); its thresholds and rank keep their ids and moved
/// under `supply`. The released words are written out, since they answer for good whatever the
/// fields are called later; each is paired with the id whose current name the target is built
/// from, so renaming a field re-points its aliases. The registry stops the start if a target is
/// missing.
pub fn aliases() -> Vec<SeriesAlias> {
    const MODES: [(&str, ModeId); 3] = [
        ("awake", ModeId::Awake),
        ("mobile", ModeId::Mobile),
        ("unweighted", ModeId::Unweighted),
    ];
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
    for (mode_key, mode) in MODES {
        let released = format!("bedrock_{mode_key}");
        let current = format!("bedrock_{}", mode.name());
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
    }
    aliases
}
