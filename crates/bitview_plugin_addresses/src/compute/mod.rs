mod block_loop;
mod readers;
mod write;
pub use block_loop::{ReplayEnv, process_bulk_from_zero, process_chunk};
pub use readers::{AddrReaders, Workspace};
pub(crate) use write::UnpublishedState;

use bitview_compute::{WRITE_INTERVAL, undo_tail_start};
use bitview_distribution::replay;
use bitview_plugin::{ComputePlugin, UpdateContext, compute_items};
use brk_error::Result;

use crate::{Dependencies, Vecs};

impl ComputePlugin for Vecs {
    compute_items!(Dependencies, db);

    fn compute_state(&mut self, deps: Dependencies<'_>, context: UpdateContext<'_>) -> Result<()> {
        self.discard_unpublished_state();
        let version = deps.version();
        let Dependencies {
            indexer,
            mappings,
            price,
        } = deps;
        let exit = context.exit();
        replay::run(
            self,
            version,
            indexer,
            &price.spot.cents.height,
            exit,
            |vecs, addrs, heights, prices| {
                let output_heights = mappings.output_heights.load_full();
                let mut workspace = Workspace::new(indexer, &output_heights);
                // The bulk, then the protected tail, written with its undo: an ordinary update is
                // the tail alone. From genesis (while every type fits 30-bit keys), the bulk keeps
                // funded addresses in RAM and writes the final state sequentially once at `tail`;
                // incremental catch-ups use the bounded cache and flush every `WRITE_INTERVAL` blocks.
                let env = ReplayEnv {
                    indexer,
                    mappings,
                    prices,
                    exit,
                };
                let tail = undo_tail_start(&heights);
                let bulk_start = if heights.start == 0
                    && tail > 0
                    && process_bulk_from_zero(vecs, addrs, env, &mut workspace.columns, tail)?
                {
                    tail
                } else {
                    heights.start
                };
                let chunks = [
                    (bulk_start..tail, false),
                    (tail..heights.end, heights.end > 1),
                ];
                for (blocks, tail) in chunks {
                    let mut from = blocks.start;
                    while from < blocks.end {
                        from = process_chunk(
                            vecs,
                            addrs,
                            env,
                            &mut workspace,
                            from..blocks.end.min(from + WRITE_INTERVAL),
                            tail,
                        )?;
                    }
                }
                Ok(())
            },
        )
    }
}
