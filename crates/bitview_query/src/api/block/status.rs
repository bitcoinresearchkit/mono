use crate::ReadPin;
use bitview_types::BlockStatus;
use brk_types::{BlockHash, Height};
use vecdb::ReadableVec;

use crate::{Error, OptionData, Query, Result};

impl Query {
    /// As Esplora (mempool.space's backend) answers: a block outside the published best chain,
    /// orphaned or never seen, is `in_best_chain: false`, not missing. And whether the answer
    /// is settled: it names the next block, so that block must lie below the reorg window.
    pub fn block_status(&self, hash: &BlockHash) -> Result<(BlockStatus, bool)> {
        let guard = self.pin_safe_lengths()?;
        match self.height_by_hash_at(hash, &guard) {
            Ok(height) => Ok((
                self.block_status_at_height(height, &guard)?,
                guard.lengths().is_settled(height.incremented()),
            )),
            Err(Error::NotFound(_)) => Ok((
                BlockStatus {
                    in_best_chain: false,
                    height: None,
                    next_best: None,
                },
                false,
            )),
            Err(error) => Err(error),
        }
    }

    fn block_status_at_height(&self, height: Height, guard: &ReadPin) -> Result<BlockStatus> {
        let tip = guard.lengths().last_height().data()?;
        let next_best = if height < tip {
            Some(
                self.indexer()
                    .vecs()
                    .blocks
                    .blockhash
                    .collect_one(height.incremented())
                    .data()?,
            )
        } else {
            None
        };

        Ok(BlockStatus::in_best_chain(height, next_best))
    }
}
