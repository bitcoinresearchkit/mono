use bitview_primitives::DifficultyEpoch;
use bitview_types::DifficultyAdjustmentEntry;
use brk_types::Height;
use vecdb::{ReadableVec, VecIndex};

use crate::{Error, Result, plugins::QueryPlugins};

/// One entry per retarget whose first block lies in `[start_height, end_height]` and that changed
/// the difficulty (the first 15 kept it at 1), with the new/previous difficulty ratio to 6
/// significant digits (1.068 = +6.8%), as mempool.space lists them; genesis, or the window's first epoch
/// without a predecessor, at 0. `Error::Internal` for missing published data.
pub fn difficulty_epochs(
    plugins: &QueryPlugins,
    start_height: usize,
    end_height: usize,
) -> Result<Vec<DifficultyAdjustmentEntry>> {
    let start_epoch = DifficultyEpoch::from(Height::from(start_height)).to_usize();
    let end_epoch = DifficultyEpoch::from(Height::from(end_height)).to_usize();
    if end_epoch < start_epoch {
        return Err(Error::Internal("Reversed mining epoch window"));
    }
    // The predecessor too, even when the window starts exactly at a retarget: otherwise the first
    // returned adjustment incorrectly becomes 0.
    let first_epoch = start_epoch.saturating_sub(1);
    let count = end_epoch + 1 - first_epoch;
    let heights = plugins
        .mappings
        .difficulty_epoch
        .first_height
        .collect_range_at(first_epoch, end_epoch + 1);
    if heights.len() != count {
        return Err(Error::Internal("Missing difficulty epoch start height"));
    }
    // A retarget's difficulty is its first block's: on testnet3/4 any later block may be a
    // 20-minute minimum-difficulty one, so the epoch resolution (its last block, or the tip) is
    // wrong there. One sorted read over the first blocks.
    let starts: Vec<usize> = heights.iter().map(|h| h.to_usize()).collect();
    let difficulties = plugins.blocks.difficulty.value.height_source().read_sorted_at(&starts);
    if difficulties.len() != count {
        return Err(Error::Internal("Missing epoch difficulty"));
    }
    let mut timestamp_cursor = plugins.mappings.timestamp.difficulty_epoch.cursor();
    let mut results = Vec::with_capacity(count);
    let mut prev_difficulty: Option<f64> = None;

    for ((epoch, epoch_height), difficulty) in (first_epoch..).zip(heights).zip(difficulties) {
        let epoch_difficulty = *difficulty;
        // Epochs that start before the window are skipped; we still record
        // their difficulty so the next in-window entry can compute its ratio.
        if epoch_height.to_usize() < start_height {
            prev_difficulty = Some(epoch_difficulty);
            continue;
        }

        let epoch_timestamp = timestamp_cursor
            .get(epoch)
            .ok_or(Error::Internal("Missing difficulty epoch timestamp"))?;

        let adjustment = match prev_difficulty {
            Some(prev) if epoch_difficulty == prev => continue,
            // 6 significant digits, as mempool.space stores the ratio.
            Some(prev) => format!("{:.5e}", epoch_difficulty / prev).parse().unwrap(),
            None => 0.0,
        };

        results.push(DifficultyAdjustmentEntry {
            timestamp: epoch_timestamp,
            height: epoch_height,
            difficulty: epoch_difficulty,
            adjustment,
        });

        prev_difficulty = Some(epoch_difficulty);
    }

    Ok(results)
}
