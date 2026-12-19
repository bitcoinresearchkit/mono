use std::{any::Any, ops::Range};

use bitview_primitives::{BlockHashPrefix, Boolean, Count, Index, SeriesName};
use bitview_vecs::CachedSeries;
use brk_types::{Height, TxIndex};
use vecdb::{PcoVec, ReadableVec, Ro, StorageMode, VecIndex, i64_to_usize};

use crate::{
    Error, OptionData, Query, Result, SeriesRegistry, TipPin, check_bound,
    series::SeriesEntryLookup,
};

/// The most transactions one answer holds; served as `x-limits.kind_txs_per_request`.
pub const KIND_TXS_PER_REQUEST: usize = 25;

/// A kind of transaction: whether each transaction is one, and how many there are through a block.
#[derive(Clone, Copy)]
struct Kind {
    flags: &'static <Ro as StorageMode>::Stored<PcoVec<TxIndex, Boolean>>,
    count: &'static CachedSeries<Count, Ro>,
}

impl Kind {
    /// A kind is any the series give both: `has_<kind>` or `is_<kind>` on each transaction, and
    /// `<kind>_tx_count_cumulative`.
    fn find(registry: &SeriesRegistry<'static>, name: &str) -> Option<Self> {
        Some(Self {
            flags: stored(registry, &format!("has_{name}"), Index::TxIndex)
                .or_else(|| stored(registry, &format!("is_{name}"), Index::TxIndex))?,
            count: stored(registry, &format!("{name}_tx_count_cumulative"), Index::Height)?,
        })
    }

    fn names(registry: &SeriesRegistry<'static>) -> Vec<&'static str> {
        let mut names: Vec<_> = (registry.series_names().iter())
            .filter_map(|series| series.strip_prefix("has_").or_else(|| series.strip_prefix("is_")))
            .filter(|name| Self::find(registry, name).is_some())
            .collect();
        names.sort_unstable();
        names
    }

    /// How many there are through the block at `height`.
    fn through(self, height: usize) -> Result<usize> {
        Ok(u64::from(self.count.collect_one_at(height).data()?) as usize)
    }

    /// The block holding transaction `number` of the kind, and how many there are through it;
    /// `last` is a block at or after it, with its count.
    fn holder(self, number: usize, last: (usize, usize)) -> Result<(usize, usize)> {
        let (mut low, mut holder) = (0, last);
        while low < holder.0 {
            let middle = low.midpoint(holder.0);
            let through = self.through(middle)?;
            if through > number {
                holder = (middle, through);
            } else {
                low = middle + 1;
            }
        }
        Ok(holder)
    }
}

/// A series' own stored vector, if that is how it's kept.
fn stored<V: 'static>(
    registry: &SeriesRegistry<'static>,
    series: &str,
    index: Index,
) -> Option<&'static V> {
    match registry.lookup_entry(&SeriesName::from(series), index) {
        SeriesEntryLookup::Found(entry) if entry.available => {
            (entry.vec as &dyn Any).downcast_ref()
        }
        _ => None,
    }
}

/// A range of a kind's transactions, numbered from the oldest, under the pin it was resolved at.
pub struct ResolvedKindTxs {
    pin: TipPin,
    kind: Kind,
    range: Range<usize>,
    /// The block holding the last one, and how many of the kind there are through it; `None` for
    /// an empty range.
    last: Option<(usize, usize)>,
    /// The range, and its last block, whose hash fixes everything before it.
    pub tag: String,
    /// Whether the URL names the range itself, below the reorg window: no block changes it.
    pub settled: bool,
}

impl Query {
    /// The transactions of a kind numbered `start..end` from the oldest, a negative bound counted
    /// from the end. Without one bound, the [`KIND_TXS_PER_REQUEST`] transactions from the other; without both,
    /// the latest.
    pub fn resolve_kind_txs(
        &self,
        kind: &str,
        start: Option<i64>,
        end: Option<i64>,
    ) -> Result<ResolvedKindTxs> {
        let registry = self.registry();
        let kind = Kind::find(registry, kind).ok_or_else(|| {
            let names = Kind::names(registry).join(", ");
            Error::NotFound(format!("Unknown kind of transaction. Try: {names}"))
        })?;
        let pin = self.pin_tip()?;
        let tip = pin.height.to_usize();
        let total = kind.through(tip)?;
        if let Some(start) = start.and_then(|start| usize::try_from(start).ok()) {
            check_bound(&pin.pin, start, total)?;
        }
        let [from, to] = [start, end].map(|bound| bound.map(|bound| i64_to_usize(bound, total)));
        let to = to.unwrap_or_else(|| from.map_or(total, |from| (from + KIND_TXS_PER_REQUEST).min(total)));
        let from = from.unwrap_or_else(|| to.saturating_sub(KIND_TXS_PER_REQUEST));
        let range = from..to.max(from);
        if range.len() > KIND_TXS_PER_REQUEST {
            return Err(Error::LimitExceeded(
                format!("At most {KIND_TXS_PER_REQUEST} transactions per request").into(),
            ));
        }

        let mut tag = format!("kind-{}-{}", range.start, range.end);
        let (mut last, mut settled) = (None, false);
        if !range.is_empty() {
            let holder = kind.holder(range.end - 1, (tip, total))?;
            let height = Height::from(holder.0);
            let hash = self.block_hash_by_height(height, &pin.pin)?;
            tag += &format!("-{:x}", *BlockHashPrefix::from(&hash));
            settled = (start, end) == (Some(range.start as i64), Some(range.end as i64))
                && pin.pin.lengths().is_settled(height);
            last = Some(holder);
        }
        Ok(ResolvedKindTxs { pin, kind, range, last, tag, settled })
    }

    /// The range as the JSON of `KindTxs`.
    pub fn kind_txs_json(&self, resolved: ResolvedKindTxs) -> Result<Vec<u8>> {
        let ResolvedKindTxs { pin, kind, range, last, .. } = resolved;
        let mut indexes = Vec::new();
        if let Some((last, through)) = last {
            // The counts from the first block to the last, read in one go: a search for each
            // number would fault in pages one at a time.
            let first = kind.holder(range.start, (last, through))?.0;
            let mut counted = range.start;
            for (height, count) in (first..).zip(kind.count.collect_range_at(first, last + 1)) {
                let count = u64::from(count) as usize;
                if count > counted {
                    counted = count;
                    let (start, len) = self.block_tx_range(Height::from(height), &pin.pin)?;
                    let flags = kind.flags.collect_range_at(start, start + len);
                    let of_kind = (start..).zip(flags).filter(|(_, flag)| flag.is_true());
                    indexes.extend(of_kind.map(|(row, _)| TxIndex::from(row)));
                }
            }
            // The last one read is number `through - 1`.
            let before = (range.start + indexes.len())
                .checked_sub(through)
                .ok_or(Error::Internal("a kind's flags and count disagree"))?;
            indexes.drain(..before);
            indexes.truncate(range.len());
        }
        let mut out =
            format!("{{\"start\":{},\"end\":{},\"txs\":[", range.start, range.end).into_bytes();
        self.write_transactions_json_at_indices(&indexes, &pin.pin, &mut out, false)?;
        out.extend_from_slice(b"]}");
        Ok(out)
    }
}
