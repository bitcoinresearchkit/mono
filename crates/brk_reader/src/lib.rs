#![doc = include_str!("../README.md")]

use std::{
    fs::File,
    os::unix::fs::FileExt,
    path::{Path, PathBuf},
    sync::Arc,
};

pub use bitcoin::Network;
use brk_error::{Error, Result};
use brk_rpc::{Client, ConnectArgs};
use brk_types::{BlkPosition, BlockHash, Chain, Height};
use canonical::CanonicalRange;
use reader_inner::ReaderInner;
use xor_index::XORIndex;

mod blk_index_to_blk_path;
mod blk_read;
mod canonical;
mod parse;
mod pipeline;
mod reader_inner;
mod scan;
mod xor_bytes;
mod xor_index;

pub(crate) use blk_index_to_blk_path::BlkIndexToBlkPath;
pub use blk_read::BlkRead;
pub use pipeline::BlockReceiver;

pub use xor_bytes::*;

/// Bitcoin Core blk-file reader. Cheap to clone (`Arc`-backed) and
/// thread-safe.
#[derive(Debug, Clone)]
pub struct Reader(Arc<ReaderInner>);

impl Reader {
    /// Resolve the node's blocks directory using the same network read that sets its magic.
    pub fn connect(connect: &ConnectArgs, client: &Client) -> Result<Self> {
        let network = client.get_network()?;
        let blocks_dir = connect.blocks_dir(Chain::for_network(network))?;
        if !blocks_dir.is_dir() {
            return Err(Error::NotFound(format!(
                "{} isn't a valid blocks directory; set --blocksdir or --bitcoindir",
                blocks_dir.display()
            )));
        }
        Self::with_network(blocks_dir, client, network)
    }

    /// Constructs a reader with an already known network, including for offline imports.
    pub fn with_network(blocks_dir: PathBuf, client: &Client, network: Network) -> Result<Self> {
        let inner = ReaderInner::new(blocks_dir, client, network)?;
        inner.chain.activate()?;
        Ok(Self(Arc::new(inner)))
    }

    pub fn chain(&self) -> &'static Chain {
        self.0.chain
    }

    #[inline]
    pub fn client(&self) -> &Client {
        &self.0.client
    }

    #[inline]
    pub fn blocks_dir(&self) -> &Path {
        &self.0.blocks_dir
    }

    /// Path of a Bitcoin Core block file.
    pub fn blk_path(&self, blk_index: u16) -> PathBuf {
        self.0.blk_path(blk_index)
    }

    #[inline]
    pub fn xor_bytes(&self) -> XORBytes {
        self.0.xor_bytes
    }

    /// Errs when the blocks directory's `xor.dat` is unreadable or malformed, or no longer the
    /// mask this reader decodes with: another node's blocks are behind the path now.
    pub fn check_source(&self) -> Result<()> {
        if XORBytes::read(self.blocks_dir())?.unwrap_or_default() != self.xor_bytes() {
            return Err(Error::Internal(
                "Block source changed after the Reader was created",
            ));
        }
        Ok(())
    }

    /// Advises the kernel to start reading `hint_len` bytes at each position in `positions`,
    /// merging adjacent or overlapping spans in the same blk file. Advises even a single position
    /// so callers reading multiple blocks or columns overlap their I/O.
    pub fn advise_positions(&self, positions: &[BlkPosition], hint_len: usize) {
        if positions.is_empty() || hint_len == 0 {
            return;
        }
        let spans = merge_blk_spans(
            positions
                .iter()
                .map(|&pos| (pos.blk_index(), u64::from(pos.offset()), hint_len)),
        );
        for (blk_index, start, end) in spans {
            // Advisory only: ignore open errors so the subsequent read path reports any missing blk file.
            if let Ok(file) = self.0.open_blk(blk_index) {
                rawdb::advise_read(&file, start, (end - start) as usize);
            }
        }
    }

    pub fn read_raw_bytes(&self, position: BlkPosition, size: usize) -> Result<Vec<u8>> {
        let file = self.0.open_blk(position.blk_index())?;
        self.read_raw_in(&file, position, size)
    }

    /// The bytes at each of `places`, in order. A single item reads directly; a single contiguous
    /// span (e.g. a block's transactions) issues one `pread`; multiple spans are advised together
    /// via `F_RDADVISE` before reading on the caller thread (async kernel queue depth with zero
    /// worker-thread wakeups).
    pub fn read_raw_batch(&self, places: &[(BlkPosition, usize)]) -> Result<Vec<Vec<u8>>> {
        let files = places
            .iter()
            .map(|&(position, _)| self.0.open_blk(position.blk_index()))
            .collect::<Result<Vec<_>>>()?;
        if places.len() <= 1 {
            return places
                .iter()
                .zip(&files)
                .map(|(&(position, size), file)| self.read_raw_in(file, position, size))
                .collect();
        }
        let spans = merge_blk_spans(
            places
                .iter()
                .map(|&(pos, size)| (pos.blk_index(), u64::from(pos.offset()), size)),
        );
        if spans.len() == 1 {
            let (_, start, end) = spans[0];
            let span_len = (end - start) as usize;
            let mut bulk = vec![0u8; span_len];
            files[0].read_exact_at(&mut bulk, start)?;
            XORIndex::at_offset(start as usize).bytes(&mut bulk, self.0.xor_bytes);
            return Ok(places
                .iter()
                .map(|&(position, size)| {
                    let rel = (u64::from(position.offset()) - start) as usize;
                    bulk[rel..rel + size].to_vec()
                })
                .collect());
        }
        for (blk_index, start, end) in spans {
            if let Some(pos) = places.iter().position(|&(p, _)| p.blk_index() == blk_index) {
                rawdb::advise_read(&files[pos], start, (end - start) as usize);
            }
        }
        places
            .iter()
            .zip(&files)
            .map(|(&(position, size), file)| self.read_raw_in(file, position, size))
            .collect()
    }

    fn read_raw_in(&self, file: &File, position: BlkPosition, size: usize) -> Result<Vec<u8>> {
        let mut buffer = vec![0u8; size];
        file.read_exact_at(&mut buffer, position.offset() as u64)?;
        XORIndex::at_offset(position.offset() as usize).bytes(&mut buffer, self.0.xor_bytes);
        Ok(buffer)
    }

    /// Streams every canonical block strictly after `hash` (or from
    /// genesis when `None`) up to the height `end`, the chain tip for a sync.
    pub fn after(&self, hash: Option<BlockHash>, end: Height) -> Result<BlockReceiver> {
        Ok(
            match CanonicalRange::walk(&self.0.client, hash.as_ref(), end)? {
                Some(canonical) => pipeline::spawn(self.0.clone(), canonical),
                None => pipeline::failed(Error::Internal("anchor is no longer on the best chain")),
            },
        )
    }
}

fn merge_blk_spans(spans: impl Iterator<Item = (u16, u64, usize)>) -> Vec<(u16, u64, u64)> {
    let mut merged: Vec<(u16, u64, u64)> = spans
        .map(|(blk_index, start, len)| (blk_index, start, start.saturating_add(len as u64)))
        .collect();
    merged.sort_unstable();
    merged.dedup_by(|next, run| {
        let joins = next.0 == run.0 && next.1 <= run.2;
        if joins {
            run.2 = run.2.max(next.2);
        }
        joins
    });
    merged
}
