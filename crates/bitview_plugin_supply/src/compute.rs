use bitview_plugin::{ComputePlugin, UpdateContext, compute_items};
use bitview_plugin_indexer::{genesis_output, overwritten_output};
use brk_error::Result;
use brk_types::Sats;

use crate::{Dependencies, Vecs};

impl ComputePlugin for Vecs {
    compute_items!(Dependencies, db);

    fn compute_state(
        &mut self,
        dependencies: Self::Dependencies<'_>,
        context: UpdateContext<'_>,
    ) -> Result<()> {
        let Dependencies {
            indexer,
            outputs,
            mining,
            price,
        } = dependencies;

        self.burned.compute_from_pair(
            indexer.compute_start().height,
            &price.spot.cents.height,
            &outputs.unspendable_value,
            &mining.rewards.unclaimed.block.sats.height,
            |height, unspendable, unclaimed| {
                let genesis = genesis_output(height).unwrap_or(Sats::ZERO);
                // A BIP30 duplicate coinbase made the output it overwrote unspendable.
                let overwritten =
                    overwritten_output(height).map_or(Sats::ZERO, |(_, lost)| lost.value);
                genesis + unspendable + unclaimed + overwritten
            },
            context.exit(),
        )
    }
}
