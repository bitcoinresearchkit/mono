use crate::{ReadPin, check_bound};
use bitview_primitives::BlockHashPrefix;
use brk_types::{BlockHash, Height};
use vecdb::ReadableVec;

use crate::{Error, Query, Result};

mod coinbase;
mod header;
pub mod info;
pub mod range;
pub mod range_v1;
pub mod raw;
mod stale;
pub mod status;
pub mod timestamp;
pub mod txs;

pub use range::ResolvedBlocks;
pub(crate) use range_v1::blocks_v1_identity;
pub use range_v1::ResolvedBlocksV1;
pub(crate) use stale::StaleBlocks;
pub use timestamp::ResolvedBlockTimestamp;

/// Sorted unique row indexes expanded with each row's successor (`row + 1 < len`) so a monotonic
/// `first_*_index` column yields every requested `(first, next)` span in one sorted batch read.
struct AdjacentRows {
    rows: Vec<usize>,
    len: usize,
}

impl AdjacentRows {
    fn new(indices: &[usize], len: usize) -> Self {
        debug_assert!(
            indices.windows(2).all(|w| w[0] < w[1]),
            "AdjacentRows requires strictly ascending indices"
        );
        let mut rows = Vec::with_capacity(indices.len() * 2);
        for &row in indices {
            if rows.last() != Some(&row) {
                rows.push(row);
            }
            if row + 1 < len {
                rows.push(row + 1);
            }
        }
        Self { rows, len }
    }

    fn as_slice(&self) -> &[usize] {
        &self.rows
    }

    /// Pairs each requested `row` (the sorted slice passed to [`Self::new`]) with
    /// `(values[row], values[row + 1] or end)`.
    fn spans<'a, T: Copy>(
        &'a self,
        indices: &'a [usize],
        values: &'a [T],
        end: T,
    ) -> impl Iterator<Item = (T, T)> + 'a {
        let mut pos = 0;
        indices.iter().map(move |&row| {
            while self.rows[pos] < row {
                pos += 1;
            }
            let first = values[pos];
            let next = if row + 1 < self.len {
                values[pos + 1]
            } else {
                end
            };
            (first, next)
        })
    }
}

impl Query {
    pub(crate) fn height_by_hash_at(&self, hash: &BlockHash, guard: &ReadPin) -> Result<Height> {
        let height = self
            .indexer()
            .stores()
            .block_height(&BlockHashPrefix::from(hash))?
            .ok_or_else(|| Error::NotFound("Block not found".into()))?;
        self.validate_block_at_height(hash, height, guard)?;
        Ok(height)
    }

    pub(crate) fn validate_block_at_height(
        &self,
        hash: &BlockHash,
        height: Height,
        guard: &ReadPin,
    ) -> Result<()> {
        check_bound(guard, height, guard.lengths().height)?;
        if height >= guard.lengths().height {
            return Err(Error::NotFound("Block not found".into()));
        }

        // Validate one stored row without materializing the hash-history cache.
        if self.indexer().vecs().blocks.blockhash.collect_one(height) != Some(*hash) {
            return Err(Error::NotFound("Block not found".into()));
        }

        Ok(())
    }
}
