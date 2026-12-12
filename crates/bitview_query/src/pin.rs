use std::ops::Deref;
#[cfg(feature = "full-api")]
use std::ops::Range;
#[cfg(feature = "series")]
use std::sync::Arc;

use bitview_plugin_indexer::SafeLengths;
#[cfg(feature = "series")]
use bitview_primitives::{DifficultyEpoch, HalvingEpoch, Index, Lengths};
#[cfg(feature = "full-api")]
use brk_types::{BlockHash, Height};
#[cfg(feature = "full-api")]
use vecdb::VecIndex;
#[cfg(feature = "series")]
use vecdb::{ReadBounds, ReadScope, ReadableVec};

use crate::{Error, Query, Result};
#[cfg(feature = "full-api")]
use crate::OptionData;

#[cfg(feature = "series")]
pub(crate) struct PublishedBounds {
    revision: u64,
    bounds: ReadBounds,
}

/// A pin that bounds this thread's reads, lazy calendar and count views included, by its
/// publication until it drops, so no read under it can see past it. Not `Send`: a value carried
/// to another thread keeps [`ReadPin::into_inner`]'s plain pin.
pub(crate) struct ReadPin {
    pin: SafeLengths,
    #[cfg(feature = "series")]
    bounds: ReadBounds,
    #[cfg(feature = "series")]
    _scope: ReadScope,
}

impl ReadPin {
    #[cfg(feature = "series")]
    pub(crate) fn bounds(&self) -> &ReadBounds {
        &self.bounds
    }

    /// The pin alone, without bounding this thread's reads.
    #[cfg(feature = "series")]
    pub(crate) fn into_inner(self) -> SafeLengths {
        self.pin
    }
}

impl Deref for ReadPin {
    type Target = SafeLengths;

    fn deref(&self) -> &SafeLengths {
        &self.pin
    }
}

/// The published chain pinned at its tip, for an answer that is a function of all of it: the
/// tip's hash names the answer, and the answer is read under this same pin, so the two can't
/// come from different publications.
#[cfg(feature = "full-api")]
pub struct TipPin {
    pub(crate) pin: ReadPin,
    pub(crate) height: Height,
}

#[cfg(feature = "full-api")]
impl TipPin {
    pub fn hash(&self) -> BlockHash {
        self.pin.tip()
    }

    /// The publication pinned: a new block's or a reorg's is always a later one.
    pub fn revision(&self) -> u64 {
        self.pin.revision()
    }
}

/// `StateUpdating` for a read targeting `index` at or past `bound` (its kind's exclusive bound in
/// `pin`) while the pin is lowered: a rollback or rebuild is rewriting the canonical rows there,
/// which are hidden, not missing. Otherwise `Ok`, and the caller treats it like any row past the
/// tip (missing, or clamped); reads wholly inside the retained prefix proceed either way.
#[cfg(feature = "series")]
pub(crate) fn check_bound<T: PartialOrd>(pin: &SafeLengths, index: T, bound: T) -> Result<()> {
    if index >= bound && pin.is_lowered() {
        return Err(Error::updating());
    }
    Ok(())
}

/// Where the block at `height` starts in a column whose per-height firsts are `firsts`: read at
/// `height` below the publication's last block (`lengths`), and `total`, the publication's
/// length of that column, for any height at or past it. A bound is never read from the writer's
/// unpublished rows, the start bound of a block past the pin included.
#[cfg(feature = "full-api")]
pub(crate) fn first_at<I: VecIndex>(
    firsts: &impl ReadableVec<Height, I>,
    height: Height,
    lengths: Lengths,
    total: usize,
) -> Result<usize> {
    if height < lengths.height {
        Ok(firsts.collect_one(height).data()?.to_usize())
    } else {
        Ok(total)
    }
}

/// The block at `height`'s span of that column: from its first to the next block's, as
/// [`first_at`] reads them.
#[cfg(feature = "full-api")]
pub(crate) fn block_span<I: VecIndex>(
    firsts: &impl ReadableVec<Height, I>,
    height: Height,
    lengths: Lengths,
    total: usize,
) -> Result<Range<usize>> {
    Ok(first_at(firsts, height, lengths, total)?
        ..first_at(firsts, height.incremented(), lengths, total)?)
}

/// The block at `height`'s span of a column whose per-height ends are `ends`: read from its
/// height and the one before alone.
#[cfg(feature = "full-api")]
pub(crate) fn end_span<I: VecIndex>(
    ends: &impl ReadableVec<Height, I>,
    height: Height,
) -> Result<Range<usize>> {
    let start = match height.decremented() {
        Some(before) => ends.collect_one(before).data()?.to_usize(),
        None => 0,
    };
    Ok(start..ends.collect_one(height).data()?.to_usize())
}

impl Query {
    /// Pins the published state for one read: every plugin's rows below its lengths stay put
    /// (only a rollback waits for the pin; pinning never waits), and this thread's reads stay
    /// below them while the pin lives. Fails past the deadline, and while a rebuild lowered the
    /// publication to genesis: the chain is updating, not empty.
    pub(crate) fn pin_safe_lengths(&self) -> Result<ReadPin> {
        self.check_deadline()?;
        let pin = self.indexer().pin();
        if pin.is_lowered() && pin.lengths().height.is_zero() {
            return Err(Error::updating());
        }
        Ok(self.read_pin(pin))
    }

    /// Bounds this thread's reads by `pin` while the returned pin lives: how a value carried from
    /// an earlier read resumes reading under its pin.
    pub(crate) fn read_pin(&self, pin: SafeLengths) -> ReadPin {
        #[cfg(feature = "series")]
        let bounds = self.publication_bounds(&pin);
        ReadPin {
            #[cfg(feature = "series")]
            _scope: bounds.enter(),
            #[cfg(feature = "series")]
            bounds,
            pin,
        }
    }

    /// The read bounds of `pin`'s publication, with what its plugins published beside their rows:
    /// cached for the newest one, built otherwise.
    #[cfg(feature = "series")]
    fn publication_bounds(&self, pin: &SafeLengths) -> ReadBounds {
        let cached = self.0.bounds.load();
        if let Some(cached) = cached.as_deref()
            && cached.revision == pin.revision()
        {
            return cached.bounds.clone();
        }
        drop(cached);
        let mut bounds = self.read_bounds(pin.lengths());
        bounds.set_snapshot(pin.snapshot());
        let published = Arc::new(PublishedBounds {
            revision: pin.revision(),
            bounds: bounds.clone(),
        });
        // An older pin never replaces a newer publication's bounds.
        self.0.bounds.rcu(|cached| match cached {
            Some(cached) if cached.revision >= published.revision => Some(Arc::clone(cached)),
            _ => Some(Arc::clone(&published)),
        });
        bounds
    }

    /// The published tip height a pin reads at; `StateUpdating` while nothing is published.
    #[cfg(feature = "full-api")]
    pub(crate) fn tip_height(pin: &SafeLengths) -> Result<Height> {
        pin.lengths().last_height().ok_or_else(|| Error::updating())
    }

    /// Pins the published chain for an answer about all of it; `StateUpdating` while nothing is
    /// published.
    #[cfg(feature = "full-api")]
    pub fn pin_tip(&self) -> Result<TipPin> {
        let pin = self.pin_safe_lengths()?;
        let height = Self::tip_height(&pin)?;
        Ok(TipPin { pin, height })
    }

    #[cfg(feature = "series")]
    fn index_read_bounds(safe: Lengths) -> ReadBounds {
        let mut bounds = ReadBounds::new();
        for index in Index::all() {
            if let Some(len) = safe.get(index) {
                bounds.set(index.name(), len);
            }
        }

        let tip = safe.last_height();
        bounds.set(
            Index::DifficultyEpoch.name(),
            tip.map(|height| usize::from(DifficultyEpoch::from(height)) + 1)
                .unwrap_or(0),
        );
        bounds.set(
            Index::HalvingEpoch.name(),
            tip.map(|height| usize::from(HalvingEpoch::from(height)) + 1)
                .unwrap_or(0),
        );

        bounds
    }

    #[cfg(feature = "series")]
    fn read_bounds(&self, safe: Lengths) -> ReadBounds {
        let mut bounds = Self::index_read_bounds(safe);
        let timestamp = safe.last_height().and_then(|height| {
            self.plugins()
                .mappings
                .timestamp
                .monotonic
                .collect_one(height)
        });
        for index in Index::all().into_iter().filter(Index::is_date_based) {
            let len = timestamp
                .and_then(|timestamp| index.timestamp_to_index(timestamp))
                .map(|last| last + 1)
                .unwrap_or(0);
            bounds.set(index.name(), len);
        }

        bounds
    }
}
