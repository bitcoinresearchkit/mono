use bitview_plugin::SeriesAlias;

use super::{
    EntryLayerId, LevelId, LossPercentileId, MeasureId, ModeId, PriceBandId, ProfitPercentileId,
};

/// The places and ids v0.14.0 served each mode's model by, before the capital version: the same
/// series as the supply version's now. Its floors, the cost-basis levels above the 95th-percentile
/// floor and the entry bands between the five floors it had were named without a measure (the
/// entry supply's dollars also as a market cap); its thresholds and rank keep their ids and moved
/// under `supply`. Each target is named by the code that names the series, so renaming one
/// carries its aliases along; the registry stops the start if a target is missing.
pub fn aliases() -> Vec<SeriesAlias> {
    const FLOORS: [LossPercentileId; 5] = [
        LossPercentileId::P95,
        LossPercentileId::P98,
        LossPercentileId::P99,
        LossPercentileId::P99_5,
        LossPercentileId::P99_9,
    ];
    const PROFIT_THRESHOLDS: [ProfitPercentileId; 5] = [
        ProfitPercentileId::P5,
        ProfitPercentileId::P2,
        ProfitPercentileId::P1,
        ProfitPercentileId::P0_5,
        ProfitPercentileId::P0_1,
    ];
    const BANDS: [EntryLayerId; 4] = [
        EntryLayerId::BetweenP95AndP98Floors,
        EntryLayerId::BetweenP98AndP99Floors,
        EntryLayerId::BetweenP99AndP99_5Floors,
        EntryLayerId::BetweenP99_5AndP99_9Floors,
    ];
    let supply = MeasureId::Supply;
    let mut aliases = Vec::new();
    for mode in ModeId::ALL {
        let key = mode.name();
        let name = format!("bedrock_{key}");
        let named = format!("{name}_{}", supply.name());
        let mut alias = |path: &[&str], alias: String, target: String| {
            aliases.push(SeriesAlias {
                path: [key]
                    .iter()
                    .chain(path)
                    .map(|key| (*key).to_owned())
                    .collect(),
                name: alias,
                target,
            });
        };
        for id in PROFIT_THRESHOLDS {
            let id = id.name();
            alias(
                &["supply_in_profit_share_threshold", id],
                format!("{name}_supply_in_profit_share_threshold_{id}"),
                format!("{named}_in_profit_share_threshold_{id}"),
            );
        }
        for id in FLOORS {
            let id = id.name();
            alias(
                &["supply_in_loss_share_threshold", id],
                format!("{name}_supply_in_loss_share_threshold_{id}"),
                format!("{named}_in_loss_share_threshold_{id}"),
            );
        }
        alias(
            &["supply_in_profit_share_rank"],
            format!("{name}_supply_in_profit_share_rank"),
            format!("{named}_in_profit_share_rank"),
        );
        for id in FLOORS {
            alias(
                &["floor", id.name()],
                format!("{name}_floor_{}", id.name()),
                format!("{name}_{}", PriceBandId::Floor(id).suffix(supply)),
            );
        }
        for id in LevelId::ALL.iter().copied() {
            alias(
                &["cost_basis_above_p95_floor", id.name()],
                format!("{name}_cost_basis_above_p95_floor_{}", id.name()),
                format!("{name}_{}", PriceBandId::AboveFloor(id).suffix(supply)),
            );
        }
        for id in BANDS {
            let (band, layer) = (id.name(), id.name_in(supply));
            let btc = format!("{name}_entry_supply_{layer}");
            let usd = format!("{btc}_usd");
            alias(
                &["entry_supply", band, "btc"],
                format!("{name}_entry_supply_{band}"),
                btc,
            );
            alias(
                &["entry_supply", band, "usd"],
                format!("{name}_entry_supply_{band}_usd"),
                usd.clone(),
            );
            alias(
                &["entry_supply", band, "market_cap"],
                format!("{name}_entry_market_cap_{band}"),
                usd,
            );
            alias(
                &["entry_capital", band],
                format!("{name}_entry_capital_{band}"),
                format!("{name}_entry_capital_{layer}"),
            );
        }
    }
    aliases
}
