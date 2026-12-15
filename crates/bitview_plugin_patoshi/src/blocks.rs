use std::sync::LazyLock;

use bitview_plugin_indexer::Indexer;
use bitview_primitives::{Boolean, TxOutIndex};
use brk_types::{Height, Sats};
use vecdb::{AnyVec, ReadableVec};

/// Jameson Lopp's list of Patoshi blocks as published (github.com/jlopp/bitcoin-utils, commit
/// 45b9eb0f0d71dc7dd66c51fd3058943c1f6df0cb, `findPatoshiMiningStreaks.php`'s array), one height
/// a line, ascending. Indexed by height: whether the list names it.
static LISTED: LazyLock<Box<[bool]>> = LazyLock::new(|| {
    let heights = include_str!("../blocks.txt")
        .lines()
        .map(|line| line.parse::<usize>().expect("blocks.txt holds one height a line"))
        .collect::<Vec<_>>();
    debug_assert!(
        heights.is_sorted() && heights.len() == 21_953,
        "blocks.txt is Lopp's list: 21,953 heights, ascending"
    );
    let mut listed = vec![false; heights.last().map_or(0, |last| last + 1)];
    heights.into_iter().for_each(|height| listed[height] = true);
    listed.into_boxed_slice()
});

pub(crate) fn is_patoshi(height: Height) -> Boolean {
    Boolean::from(LISTED.get(usize::from(height)).copied().unwrap_or(false))
}

/// The blocks the list names.
fn listed() -> impl Iterator<Item = usize> {
    LISTED.iter().enumerate().filter_map(|(height, &listed)| listed.then_some(height))
}

/// One coinbase output of a listed block.
pub(crate) struct Coin {
    pub(crate) height: Height,
    pub(crate) output: TxOutIndex,
    pub(crate) value: Sats,
}

/// The coinbase outputs of the listed blocks below `end`, by height: `complete` once `end` is past
/// the last of them, which never changes after (a reorg that deep isn't a case).
pub(crate) fn coins(indexer: &Indexer, end: usize) -> (Box<[Coin]>, bool) {
    let vecs = indexer.vecs();
    let first_tx = &vecs.transactions.first_tx_index;
    let first_output = &vecs.transactions.first_txout_index;
    let (tx_count, output_count) = (first_output.len(), vecs.outputs.value.len());
    let coins = listed()
        .take_while(|&height| height < end)
        .flat_map(|height| {
            let coinbase = usize::from(first_tx.collect_one_at(height).expect("an indexed block"));
            let output_at = |tx: usize| {
                (tx < tx_count).then(|| usize::from(TxOutIndex::from(first_output.collect_one_at(tx).unwrap())))
            };
            // The coinbase's outputs end where the next transaction's start.
            let outputs = output_at(coinbase).unwrap()..output_at(coinbase + 1).unwrap_or(output_count);
            outputs.map(move |output| Coin {
                height: Height::from(height),
                output: TxOutIndex::from(output),
                value: vecs.outputs.value.collect_one_at(output).unwrap(),
            })
        })
        .collect();
    (coins, end >= LISTED.len())
}
