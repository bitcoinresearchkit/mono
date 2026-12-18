use crate::{Amount, BlockDiff, util::invalid};
use std::{io::Result, ops::Range};

#[derive(Clone, Debug, Default)]
pub struct State {
    sats: Vec<u64>,
    counts: Vec<u32>,
    hash: [u8; 32],
    total: Amount,
}
impl State {
    pub(crate) fn new(sats: Vec<u64>, counts: Vec<u32>, hash: [u8; 32]) -> Result<Self> {
        debug_assert_eq!(sats.len(), counts.len());
        let mut state = Self {
            sats,
            counts,
            hash,
            total: Amount::default(),
        };
        let mut total = Amount::default();
        for amount in state.amounts() {
            if amount.count == 0 && amount.sats != 0 {
                return Err(invalid("supply without outputs"));
            }
            total = total.checked_add(amount)?;
        }
        state.total = total;
        Ok(state)
    }
    pub fn len(&self) -> usize {
        self.sats.len()
    }
    pub fn is_empty(&self) -> bool {
        self.sats.is_empty()
    }
    pub fn sats(&self) -> &[u64] {
        &self.sats
    }
    pub fn counts(&self) -> &[u32] {
        &self.counts
    }
    pub fn amount(&self, origin: usize) -> Amount {
        self.amounts_in(origin..origin + 1).next().unwrap()
    }
    pub fn amounts(&self) -> impl ExactSizeIterator<Item = Amount> + '_ {
        self.amounts_in(0..self.len())
    }
    pub(crate) fn amounts_in(
        &self,
        range: Range<usize>,
    ) -> impl ExactSizeIterator<Item = Amount> + '_ {
        self.sats[range.clone()]
            .iter()
            .zip(&self.counts[range])
            .map(|(&sats, &count)| Amount {
                sats,
                count: u64::from(count),
            })
    }
    pub fn hash(&self) -> [u8; 32] {
        self.hash
    }
    /// Every origin's amounts summed.
    pub fn total(&self) -> Amount {
        self.total
    }
    /// Drops the origins from `end` on: the first `end` blocks' state, once `unremove` gives back
    /// what the later blocks removed from them.
    pub(crate) fn truncate(&mut self, end: usize, hash: [u8; 32]) {
        let dropped = self
            .amounts_in(end..self.len())
            .fold(Amount::default(), |sum, amount| sum + amount);
        self.total = self.total - dropped;
        self.sats.truncate(end);
        self.counts.truncate(end);
        self.hash = hash;
    }
    /// Gives back what a block past the state's end removed from its origins: those past the end
    /// left with `truncate`.
    pub(crate) fn unremove(&mut self, diff: &BlockDiff) {
        for (origin, removed) in diff.removed() {
            let origin = origin as usize;
            if origin < self.sats.len() {
                debug_assert!(u32::try_from(removed.count).is_ok());
                self.sats[origin] += removed.sats;
                self.counts[origin] += removed.count as u32;
                self.total = self.total + removed;
            }
        }
    }
    /// Applies one block of the validated producer chain: its rows were checked when produced.
    pub(crate) fn apply(&mut self, diff: &BlockDiff) {
        debug_assert_eq!(
            diff.removed()
                .fold(Amount::default(), |sum, (_, removed)| sum + removed),
            diff.removed_total,
            "origin total mismatch"
        );
        debug_assert!(u32::try_from(diff.created.count).is_ok());
        self.sats.push(diff.created.sats);
        self.counts.push(diff.created.count as u32);
        for (origin, removed) in diff.removed() {
            debug_assert!(removed.count != 0, "removal without outputs");
            debug_assert!(u32::try_from(removed.count).is_ok());
            let origin = origin as usize;
            self.sats[origin] -= removed.sats;
            self.counts[origin] -= removed.count as u32;
            debug_assert!(
                self.counts[origin] != 0 || self.sats[origin] == 0,
                "remaining sats without outputs"
            );
        }
        self.hash = diff.hash;
        self.total = self.total + diff.created - diff.removed_total;
    }
}
