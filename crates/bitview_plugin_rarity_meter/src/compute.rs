use bitview_plugin::{ComputePlugin, UpdateContext, compute_items};
use bitview_primitives::RarityPercentileId;
use brk_error::Result;
use rayon::{join, prelude::*};

use crate::{Dependencies, Vecs, component::Component, inner::RarityMeterInner};

impl ComputePlugin for Vecs {
    compute_items!(Dependencies, db);

    fn compute_state(
        &mut self,
        dependencies: Self::Dependencies<'_>,
        context: UpdateContext<'_>,
    ) -> Result<()> {
        let exit = context.exit();
        let Dependencies { indexer, price, .. } = dependencies;

        let spot = &price.spot.cents.height;
        let starting_lengths = indexer.compute_start();
        let (components_result, extremes_result) = join(
            || self.components.compute(&starting_lengths, exit),
            || self.extremes.compute(indexer, exit),
        );
        components_result?;
        extremes_result?;

        let starting_height = starting_lengths.height;
        let local = self.components.local();
        let cycle = self.components.cycle();
        // Full combines all 16 components itself: with disputed ranges reading as neither, its
        // boundaries do not follow from Local's and Cycle's.
        let full: Vec<_> = local.iter().chain(&cycle).copied().collect();
        let jobs: [(&mut RarityMeterInner, &[&Component]); 3] = [
            (&mut self.local, &local),
            (&mut self.cycle, &cycle),
            (&mut self.full, &full),
        ];
        jobs.into_par_iter().try_for_each(|(inner, components)| {
            inner.compute(components, spot, starting_height, exit)
        })?;
        self.power_law.compute(
            &self
                .components
                .active_price()
                .bands
                .get(RarityPercentileId::P5)
                .band
                .usd
                .day1,
            starting_height,
            exit,
        )?;
        self.pendulum.compute(starting_height, exit)
    }
}
