use std::{collections::BTreeMap, ops::Range};

use bitview_compute::{Inputs, write_locked};
use bitview_plugin_indexer::Indexer;
use bitview_primitives::{Count, VersionSignal};
use bitview_traversable::Traversable;
use bitview_vecs::{CumulativeRolling, IndexSources, LazyWindowStartVec, shapes::Windows};
use brk_error::Result;
use brk_exit::Exit;
use brk_types::{Height, Version};
use vecdb::{AnyVec, Database, ReadableVec, Rw, StorageMode, VecIndex};

type Counts<M> = BTreeMap<VersionSignal, CumulativeRolling<Count, M>>;

#[derive(Traversable)]
pub struct VersionSignals<M: StorageMode = Rw> {
    /// Blocks with a bit set in a BIP-9 version: the top three version bits are 001 and the bit
    /// is 1. Bits 0 to 12 only, since BIP-320 leaves 13 to 28 to version rolling. A bit means
    /// what the deployment using it at the time says: `GET /api/deployments` lists them.
    #[traversable(rename = "version_bits", lead = "Blocks signaling a version bit (BIP-9).")]
    bits: Counts<M>,
    /// Blocks whose version, read as a signed integer, is the number or more: how Bitcoin Core's
    /// `IsSuperMajority` counted the version-number upgrades before BIP-9 (BIP-34 version 2,
    /// BIP-66 3, BIP-65 4), over the 1000 blocks before each block.
    #[traversable(
        rename = "version_numbers",
        lead = "Blocks at or above a version number, as the upgrades before BIP-9 signaled."
    )]
    numbers: Counts<M>,
}

impl VersionSignals {
    pub(crate) fn import(
        db: &Database,
        version: Version,
        indexes: &IndexSources,
        window_starts: &Windows<&LazyWindowStartVec>,
    ) -> Result<Self> {
        let count = |signal| -> Result<_> {
            let name = match signal {
                VersionSignal::Bit(bit) => format!("version_bit_{bit}_block_count"),
                VersionSignal::Version(number) => format!("version_{number}_or_higher_block_count"),
            };
            Ok((signal, CumulativeRolling::import(db, &name, version, indexes, window_starts)?))
        };
        Ok(Self {
            bits: VersionSignal::BITS.map(VersionSignal::Bit).map(count).collect::<Result<_>>()?,
            numbers: VersionSignal::VERSIONS
                .map(VersionSignal::Version)
                .map(count)
                .collect::<Result<_>>()?,
        })
    }

    /// Every count in one pass over the block versions.
    pub(crate) fn compute(&mut self, indexer: &Indexer, from: Height, exit: &Exit) -> Result<()> {
        let versions = &indexer.vecs().blocks.version;
        let mut counts = self.bits.iter_mut().chain(&mut self.numbers).collect::<Vec<_>>();
        let Range { start, end } = Inputs::new(Version::ZERO, [versions as &dyn AnyVec]).prepare(
            counts.iter_mut().map(|(_, count)| count.stored_mut()).collect::<Vec<_>>(),
            from.to_usize(),
            exit,
        )?;
        for version in versions.collect_range_at(start, end) {
            for (signal, count) in &mut counts {
                count.push_block(Count::from(version.signals(**signal)));
            }
        }
        write_locked(counts.into_iter().map(|(_, count)| count.stored_mut()), exit)
    }
}
