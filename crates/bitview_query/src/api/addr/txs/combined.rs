use bitview_plugin_indexer::SafeLengths;
use brk_mempool::PublishedTx;
use brk_types::{Address, Txid};

use super::ResolvedAddrChainTxs;
use crate::{
    Error, Query, RepresentationId, Result,
    api::addr::{mempool::page_identity, parse_addr},
};

/// One address page with frozen mempool bodies and a guarded confirmed selection.
pub struct ResolvedAddrTxs {
    guard: SafeLengths,
    mempool: Vec<PublishedTx>,
    chain: Option<ResolvedAddrChainTxs>,
}

impl ResolvedAddrTxs {
    /// The confirmed selection is fixed by its activity anchor; the captured mempool bodies by
    /// their digests. Revalidation loads and encodes no transaction body.
    pub fn identity(&self) -> RepresentationId {
        let anchor = self
            .chain
            .as_ref()
            .map(ResolvedAddrChainTxs::activity_anchor);
        page_identity(anchor, &self.mempool)
    }

    /// Whether the page is all confirmed and [`ResolvedAddrChainTxs::is_settled`]: one continued
    /// from a confirmed transaction skips the mempool.
    pub fn is_settled(&self) -> bool {
        self.mempool.is_empty()
            && self
                .chain
                .as_ref()
                .is_some_and(ResolvedAddrChainTxs::is_settled)
    }
}

impl Query {
    /// Select both parts against the same indexed chain, `limit` transactions in all: the
    /// mempool's first, the chain's filling the rest, as mempool.space pages. `after_txid`
    /// continues from a mempool or a confirmed transaction (a confirmed one skips the
    /// mempool), one outside the address's history giving an empty page (as Esplora); one
    /// that's neither is `UnknownAfterTxid`. Mempool bodies are immutable shared
    /// values; a prefix pin keeps selected chain rows stable.
    pub fn resolve_addr_txs(
        &self,
        addr: &Address,
        after_txid: Option<Txid>,
        limit: usize,
    ) -> Result<ResolvedAddrTxs> {
        let addr = parse_addr(addr)?;
        let (mempool, guard) = self.mempool_then_pin()?;
        let chain_addr = self.find_addr_bytes(&addr, &guard)?;
        let confirmed_cursor = match after_txid {
            None => false,
            Some(txid) => match self.resolve_tx_index_bounded(&txid, &guard) {
                Ok(_) => true,
                Err(Error::UnknownTxid) => false,
                Err(error) => return Err(error),
            },
        };
        let mempool = match (&mempool, confirmed_cursor) {
            (Some(mempool), false) => match self.pending_view(Some(mempool), &guard)? {
                Some((mempool, view)) => {
                    if let Some(txid) = &after_txid
                        && !mempool.addr_has_tx(&addr, txid, &view)?
                    {
                        if !mempool.is_pending(txid, &view)? {
                            // One a reorg left in limbo is unknown for the moment only.
                            return Err(if view.in_limbo(txid) {
                                Error::updating()
                            } else {
                                Error::UnknownAfterTxid
                            });
                        }
                        // Another address's pending transaction: nothing after it here, as a
                        // confirmed cursor outside the history has nothing before it.
                        return Ok(ResolvedAddrTxs {
                            guard: guard.into_inner(),
                            mempool: Vec::new(),
                            chain: None,
                        });
                    }
                    mempool.addr_txs(&addr, after_txid.as_ref(), limit, &view)?
                }
                // Nothing pending: as without a mempool.
                None if after_txid.is_some() => return Err(Error::UnknownAfterTxid),
                None => Vec::new(),
            },
            (None, false) if after_txid.is_some() => return Err(Error::UnknownAfterTxid),
            _ => Vec::new(),
        };
        let chain_after = after_txid.filter(|_| confirmed_cursor);
        let chain_limit = limit - mempool.len();
        let chain = chain_addr
            .map(|(output_type, type_index)| {
                self.resolve_addr_chain_txs_for(
                    output_type,
                    type_index,
                    chain_after,
                    chain_limit,
                    &guard,
                )
            })
            .transpose()?;
        Ok(ResolvedAddrTxs {
            guard: guard.into_inner(),
            mempool,
            chain,
        })
    }

    /// Load and stream a previously resolved address page directly to JSON bytes, combining
    /// in-memory mempool transactions with zero-copy `.blk`-wire confirmed transactions.
    pub fn addr_txs_json_resolved(&self, resolved: ResolvedAddrTxs) -> Result<Vec<u8>> {
        let ResolvedAddrTxs {
            guard,
            mempool,
            chain,
        } = resolved;
        let mut out = vec![b'['];
        for (n, published) in mempool.iter().enumerate() {
            if n > 0 {
                out.push(b',');
            }
            published.tx.write_json(&mut out);
        }
        if let Some(chain) = chain {
            self.write_addr_txs_chain_pinned(
                chain,
                &self.read_pin(guard),
                &mut out,
                !mempool.is_empty(),
            )?;
        }
        out.push(b']');
        Ok(out)
    }
}
