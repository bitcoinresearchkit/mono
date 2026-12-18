use bitview_plugin_indexer::SafeLengths;
use bitview_primitives::{Date, Day1};
use bitview_types::{UtxoChanges, UtxoOrigins, UtxoSet, UtxoSetDiff};
use brk_types::{Bitcoin, BlockHash, Height, Sats};
use bytes::Bytes;
use rustc_hash::FxHashMap;
use statedb::{Reader, View};
use vecdb::ReadableVec;

use super::json;
use crate::{Error, OptionData, Query, ReadPin, Result, check_bound};

fn btc(sats: u64) -> Bitcoin {
    Bitcoin::from(Sats::new(sats))
}

fn append_changes(body: &mut Vec<u8>, rows: &[(u32, u64, u64)]) {
    body.extend_from_slice(b"{\"height\":");
    json::append_array(body, rows, |out, row| json::int(out, 0, u64::from(row.0)));
    json::key(body, "count");
    json::append_array(body, rows, |out, row| json::int(out, 0, row.1));
    json::key(body, "supply");
    json::append_array(body, rows, |out, row| json::decimal::<8>(out, 0, row.2));
    body.push(b'}');
}

/// The published blocks a point covers: one block, or a UTC day's blocks. It keeps the pin it was
/// resolved under and, unless the publication-cached latest body already proves the history
/// covers every published block, the history opened under it: the tag and the body come from one
/// publication, and no file is opened twice (or at all on a cached latest hit).
pub struct UtxoSetPoint {
    pin: SafeLengths,
    view: Option<View>,
    first: Height,
    last: Height,
    hash: BlockHash,
    date: Date,
    settled: bool,
}

impl UtxoSetPoint {
    /// The last covered block's hash.
    pub fn hash(&self) -> &BlockHash {
        &self.hash
    }

    /// Whether the URL pins the point below the reorg window: appends never change it.
    pub fn is_settled(&self) -> bool {
        self.settled
    }

    /// A reader of the point's history through the blocks its pin publishes: the point lies
    /// within them. Opens the view into `slot` when resolving deferred it.
    fn reader<'a>(&'a self, query: &Query, slot: &'a mut Option<View>) -> Result<Reader<'a>> {
        let view: &'a View = match &self.view {
            Some(view) => view,
            None => slot.insert(query.plugins().utxo_set.view()?),
        };
        Ok(view.reader(usize::from(self.pin.lengths().height))?)
    }

    /// The set after block `last`, as the JSON of `UtxoSet`. For the latest published block the
    /// body is cached per publication and shared across requests without copying.
    pub fn set_json(&self, query: &Query) -> Result<Bytes> {
        // Only cache when utxo_set reaches the published height: if it ever trailed,
        // spends/creations could advance without changing `pin.revision()`, so a
        // revision-keyed entry would serve a stale body under a newer ETag.
        if usize::from(self.last) + 1 == usize::from(self.pin.lengths().height) {
            return query
                .0
                .latest_utxo_set
                .get_or_try_init(self.pin.revision(), || {
                    Ok(Bytes::from(self.build_set_json(query)?))
                });
        }
        Ok(Bytes::from(self.build_set_json(query)?))
    }

    fn build_set_json(&self, query: &Query) -> Result<Vec<u8>> {
        // Borrows the producer's live Arc<State> rather than cloning at the tip; the producer
        // pays one copy-on-write only if it advances during a borrow (intentionally reversing
        // da9fa36a66).
        let mut view = None;
        let state = self
            .reader(query, &mut view)?
            .state_shared_at(usize::from(self.last) + 1)?;
        if state.hash() != *self.hash {
            return Err(Error::updating());
        }
        let (sats, counts, total) = (state.sats(), state.counts(), state.total());
        let mut body = Vec::with_capacity(256 + 16 * sats.len());
        json::open(&mut body, self.last, &self.hash, &self.date)?;
        json::key(&mut body, "count");
        json::append(&mut body, total.count, json::int);
        json::key(&mut body, "supply");
        json::append(&mut body, total.sats, json::decimal::<8>);
        body.extend_from_slice(b",\"origins\":{\"count\":");
        json::append_array(&mut body, counts, |out, &count| {
            json::int(out, 0, u64::from(count))
        });
        json::key(&mut body, "supply");
        json::append_array(&mut body, sats, |out, &sats| {
            json::decimal::<8>(out, 0, sats)
        });
        body.extend_from_slice(b"}}");
        debug_assert!(
            body == serde_json::to_vec(&UtxoSet {
                height: self.last,
                hash: self.hash,
                date: self.date,
                count: total.count,
                supply: btc(total.sats),
                origins: UtxoOrigins {
                    count: counts.iter().map(|&count| u64::from(count)).collect(),
                    supply: sats.iter().map(|&sats| btc(sats)).collect(),
                },
            })?,
            "the UTXO set body is its schema's JSON"
        );
        Ok(body)
    }

    /// What blocks `first` through `last` changed, read from their journals alone, as the JSON
    /// of `UtxoSetDiff`.
    pub fn diff_json(&self, query: &Query) -> Result<Bytes> {
        let mut view = None;
        let reader = self.reader(query, &mut view)?;
        let first = usize::from(self.first);
        let last = usize::from(self.last);
        let mut diffs = reader.diffs(first)?;
        let mut created: Vec<(u32, u64, u64)> = Vec::with_capacity(last - first + 1);
        let mut spent_map = FxHashMap::<u32, (u64, u64)>::default();
        for height in first..=last {
            let diff = diffs.advance()?.data()?;
            created.push((height as u32, diff.created.count, diff.created.sats));
            for (origin, amount) in diff.removed() {
                let (count, sats) = spent_map.entry(origin).or_default();
                *count += amount.count;
                *sats += amount.sats;
            }
        }
        if diffs.hash() != Some(*self.hash) {
            return Err(Error::updating());
        }
        let mut spent: Vec<(u32, u64, u64)> = spent_map
            .into_iter()
            .map(|(origin, (count, sats))| (origin, count, sats))
            .collect();
        spent.sort_unstable_by_key(|&(origin, _, _)| origin);

        let mut body = Vec::with_capacity(256 + (created.len() + spent.len()) * 24);
        body.extend_from_slice(b"{\"first\":");
        json::append(&mut body, u64::from(self.first), json::int);
        json::key(&mut body, "last");
        json::append(&mut body, u64::from(self.last), json::int);
        json::field(&mut body, "hash", &self.hash)?;
        json::field(&mut body, "date", &self.date)?;
        json::key(&mut body, "created");
        append_changes(&mut body, &created);
        json::key(&mut body, "spent");
        append_changes(&mut body, &spent);
        body.push(b'}');

        debug_assert!(
            body == serde_json::to_vec(&UtxoSetDiff {
                first: self.first,
                last: self.last,
                hash: self.hash,
                date: self.date,
                created: UtxoChanges {
                    height: created.iter().map(|row| Height::from(row.0)).collect(),
                    count: created.iter().map(|row| row.1).collect(),
                    supply: created.iter().map(|row| btc(row.2)).collect(),
                },
                spent: UtxoChanges {
                    height: spent.iter().map(|row| Height::from(row.0)).collect(),
                    count: spent.iter().map(|row| row.1).collect(),
                    supply: spent.iter().map(|row| btc(row.2)).collect(),
                },
            })?,
            "the UTXO set diff body is its schema's JSON"
        );
        Ok(Bytes::from(body))
    }
}

impl Query {
    pub fn utxo_set_point_latest(&self) -> Result<UtxoSetPoint> {
        let pin = self.pin_safe_lengths()?;
        let (view, end) = self.utxo_set_view(&pin)?;
        if end == 0 {
            return Err(Error::NotFound("No published UTXO set".into()));
        }
        let last = Height::from(end - 1);
        self.utxo_set_point(pin, view, last, last, false)
    }

    pub fn utxo_set_point_height(&self, height: Height) -> Result<UtxoSetPoint> {
        let pin = self.pin_safe_lengths()?;
        check_bound(&pin, height, pin.lengths().height)?;
        let (view, end) = self.utxo_set_view(&pin)?;
        if usize::from(height) >= end {
            return Err(Error::NotFound(format!("Block {height} is not published")));
        }
        let settled = pin.lengths().is_settled(height);
        self.utxo_set_point(pin, view, height, height, settled)
    }

    pub fn utxo_set_point_date(&self, date: Date) -> Result<UtxoSetPoint> {
        let pin = self.pin_safe_lengths()?;
        let (view, end) = self.utxo_set_view(&pin)?;
        let day = Day1::try_from(date)?;
        let (heights, settled) = self.day_heights(day, end, &pin)?;
        self.utxo_set_point(
            pin,
            view,
            Height::from(heights.start),
            Height::from(heights.end - 1),
            settled,
        )
    }

    /// The UTXO set's history, opened once for a request, and the blocks both it and the chain
    /// publish under `pin`. A cached latest body for this publication proves the history covers
    /// every published block, so opening the view is deferred until a body needs it.
    fn utxo_set_view(&self, pin: &ReadPin) -> Result<(Option<View>, usize)> {
        let published = usize::from(pin.lengths().height);
        if self.0.latest_utxo_set.get(pin.revision()).is_some() {
            return Ok((None, published));
        }
        let view = self.plugins().utxo_set.view()?;
        let end = view.len_within(published);
        Ok((Some(view), end))
    }

    fn utxo_set_point(
        &self,
        pin: ReadPin,
        view: Option<View>,
        first: Height,
        last: Height,
        settled: bool,
    ) -> Result<UtxoSetPoint> {
        let hash = self
            .indexer()
            .vecs()
            .blocks
            .blockhash
            .collect_one(last)
            .data()?;
        let timestamp = self
            .plugins()
            .mappings
            .timestamp
            .monotonic
            .collect_one(last)
            .data()?;
        Ok(UtxoSetPoint {
            pin: pin.into_inner(),
            view,
            first,
            last,
            hash,
            date: Date::from(timestamp),
            settled,
        })
    }
}
