use std::ops::Range;

use brk_error::{Error, Result};
use brk_types::Height;
use rayon::{current_num_threads, prelude::*};

use crate::{UrpdCells, UrpdHistory, urpd_history::UrpdTiles};

/// Blocks per parallel segment: long enough that each segment's restore (a checkpoint and its
/// following changes) stays a small share of its work.
const SEGMENT_BLOCKS: usize = 5000;

struct WalkState {
    end: usize,
    cells: UrpdCells,
    tiles: UrpdTiles,
}

fn init_tiles<const TILED: bool>(cells: &UrpdCells) -> UrpdTiles {
    if TILED {
        UrpdTiles::from_cells(cells)
    } else {
        UrpdTiles::default()
    }
}

/// A consumer's walk over the URPD history: the cells after each block it computes, in block
/// order. The cells after a complete walk are kept, and the next walk resumes from them when it
/// starts where they end on the same chain. So is the consumer's scratch `S` of a walk short
/// enough for one segment, so a new block's walk reuses its buffers instead of growing fresh ones.
#[derive(Default)]
pub struct UrpdWalk<S> {
    last: Option<WalkState>,
    scratch: S,
}

impl<S: Default + Send> UrpdWalk<S> {
    /// Hands `compute`'s result for every block of `range` to `consume`, in block order. A range
    /// longer than a segment walks its segments in parallel, each from its own restore and with
    /// its own scratch, a window of them at a time; a shorter one walks on from the kept cells
    /// with the kept scratch. `worker` builds the cursors for the blocks it is given, so they can
    /// read just those.
    pub fn map<W, R: Send>(
        &mut self,
        range: Range<usize>,
        history: &UrpdHistory,
        worker: impl Fn(Range<usize>) -> W + Sync,
        compute: impl Fn(&mut W, &mut S, Height, &UrpdCells) -> Result<R> + Sync,
        consume: impl FnMut(Height, R) -> Result<()>,
    ) -> Result<()> {
        self.map_inner::<false, _, _>(
            range,
            history,
            worker,
            |worker, scratch, height, cells, _| compute(worker, scratch, height, cells),
            consume,
        )
    }

    pub(crate) fn map_tiled<W, R: Send>(
        &mut self,
        range: Range<usize>,
        history: &UrpdHistory,
        worker: impl Fn(Range<usize>) -> W + Sync,
        compute: impl Fn(&mut W, &mut S, Height, &UrpdCells, &UrpdTiles) -> Result<R> + Sync,
        consume: impl FnMut(Height, R) -> Result<()>,
    ) -> Result<()> {
        self.map_inner::<true, _, _>(range, history, worker, compute, consume)
    }

    fn map_inner<const TILED: bool, W, R: Send>(
        &mut self,
        range: Range<usize>,
        history: &UrpdHistory,
        worker: impl Fn(Range<usize>) -> W + Sync,
        compute: impl Fn(&mut W, &mut S, Height, &UrpdCells, &UrpdTiles) -> Result<R> + Sync,
        mut consume: impl FnMut(Height, R) -> Result<()>,
    ) -> Result<()> {
        let last = self.last.take();
        if range.end > history.len() {
            return Err(Error::Internal("URPD history short of the walk"));
        }
        if range.is_empty() {
            self.last = last;
            return Ok(());
        }
        if range.len() <= SEGMENT_BLOCKS {
            let (mut cells, mut tiles) = match last {
                Some(state) if state.end == range.start && history.follows(&state.cells, state.end)? => {
                    (state.cells, state.tiles)
                }
                _ => {
                    let cells = history.at(range.start, range.end)?;
                    let tiles = init_tiles::<TILED>(&cells);
                    (cells, tiles)
                }
            };
            let mut worker = worker(range.clone());
            let scratch = &mut self.scratch;
            history.walk::<TILED>(range.clone(), &mut cells, &mut tiles, |height, cells, tiles| {
                consume(height, compute(&mut worker, scratch, height, cells, tiles)?)
            })?;
            self.last = Some(WalkState {
                end: range.end,
                cells,
                tiles,
            });
            return Ok(());
        }
        let mut segments = Vec::new();
        let mut start = range.start;
        while start < range.end {
            let end = ((start / SEGMENT_BLOCKS + 1) * SEGMENT_BLOCKS).min(range.end);
            segments.push(start..end);
            start = end;
        }
        let mut last = None;
        for window in segments.chunks(current_num_threads()) {
            let walked = window
                .par_iter()
                .map(|segment| -> Result<_> {
                    let mut cells = history.at(segment.start, range.end)?;
                    let mut tiles = init_tiles::<TILED>(&cells);
                    let mut worker = worker(segment.clone());
                    let mut scratch = S::default();
                    let mut results = Vec::with_capacity(segment.len());
                    history.walk::<TILED>(
                        segment.clone(),
                        &mut cells,
                        &mut tiles,
                        |height, cells, tiles| {
                            results.push(compute(&mut worker, &mut scratch, height, cells, tiles)?);
                            Ok(())
                        },
                    )?;
                    Ok((
                        results,
                        (segment.end == range.end).then_some(WalkState {
                            end: range.end,
                            cells,
                            tiles,
                        }),
                    ))
                })
                .collect::<Vec<_>>();
            for (segment, walked) in window.iter().zip(walked) {
                let (results, state) = walked?;
                for (height, result) in segment.clone().zip(results) {
                    consume(Height::from(height), result)?;
                }
                last = state.or(last);
            }
        }
        self.last = last;
        Ok(())
    }
}
