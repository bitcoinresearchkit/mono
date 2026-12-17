//! Which blocks below `END` carry the Patoshi pattern, read from the chain alone: each block's
//! coinbase counter (`coinbase_extra_nonce`) and the nonce in its header.
//!
//! The rule (the method, the evidence for each constant and what was rejected:
//! brain notes/mono/patoshi-detector-20261216/method.md). Every threshold is set against a null
//! built from the other miners' own blocks, never against spends:
//!
//! 1. Candidates: the blocks whose header nonce has its low byte within 0-9 or 19-58, the 50
//!    values Lerner found the pattern keeps to. Other miners' low bytes are uniform, so their
//!    blocks outside the 50 values are a fair sample of them, and 50 of every 206 of those stand
//!    for one of their blocks inside.
//! 2. A candidate links back to each earlier one at most `REACH` blocks before it whose counter is
//!    lower by at most `RISE + RISE_PER_BLOCK` per block between them (a lane of one machine).
//!    Each link costs `INTRUDER_COST` per block outside the 50 values whose counter falls between
//!    the two (another miner's block sitting on the lane).
//! 3. The best-scoring chain of links (one per member, less those costs) is taken out, again and
//!    again while one scores 2 or more.
//! 4. Chains are kept by Benjamini-Hochberg at false-discovery rate `FDR`, each one's p-value the
//!    chance that the other miners within `AROUND` blocks would give as many members a nonce top
//!    byte of 32 or more: the original client counts the nonce up from 0 for each block template,
//!    so other miners' top bytes are mostly low; the pattern's are spread evenly.
//! 5. Each member's odds of being another miner's block: the other miners' blocks per height
//!    whose counter falls between its two neighbours (from those outside the 50 values within
//!    `AROUND`, times 50/206) over the lane's blocks per height across that gap, times the
//!    likelihood ratios of its top byte, of its low byte's subrange among the lane's within
//!    `SUBRANGE_REACH`, and of its place between its neighbours. Members whose chance of being
//!    another miner's block passes `DROP` are dropped, `ROUNDS` times, neighbours recomputed.
//! 6. A mark is dropped when it sits on another miner's counter line: a block within
//!    `LINE_REACH` heights, its low byte outside the 50 values, has exactly the same counter
//!    less height. The stock client adds 1 to its counter each time it rebuilds its block
//!    template, and it rebuilds when a new block reaches it (also when its nonce runs out, or
//!    new transactions arrive after a minute: rare in 2009-10). So its counter rises by 1 a
//!    block and counter less height holds steady along its run until it restarts (constant over
//!    60-90 blocks on runs whose coinbases were later spent together); the pattern's lanes climb
//!    faster. Bitview counts a coin as the pattern's only from blocks no other miner's line
//!    crosses. Last, so it removes exactly the crossed marks and moves no other. A wider reach or
//!    an off-by-one match drops more marks, mostly the pattern's own by chance.
//!
//! Decided with hindsight up to block 70,000 (`END`), since a miner's pattern only shows across
//! many blocks: a block's value reads the blocks after it. Bitview's rule that a value uses only
//! the chain up to its block yields here, and only here, because this is a fixed fact about who
//! mined a block, not a signal anyone acts on, and it covers only heights below 70,000 (mid 2010).
//! Don't copy the exception to a live signal, and never use a value below `END` as a
//! point-in-time input: supply and outflow take the marked blocks as a fixed set. The
//! classification is computed once the chain holds `END`, no row before it exists until then,
//! and no served value changes after it is served unless a release changes the method. `END`
//! is where the null stops holding (other miners' low bytes skew from 70,000); the last lane
//! found ends at 54,316.
//!
//! A change to any of this resets the plugin's rows through `STORAGE`'s version.

use bitcoin::{BlockHash as BitcoinBlockHash, hashes::Hash};
use bitview_plugin_blocks::read_extra_nonce;
use bitview_plugin_indexer::Indexer;
use brk_error::{Error, Result};
use brk_types::{BlockHash, Height};
use vecdb::ReadableVec;

/// The blocks classified: those below it.
pub(crate) const END: usize = 70_000;

const REACH: usize = 100;
const RISE: i64 = 20;
const RISE_PER_BLOCK: i64 = 40;
const INTRUDER_COST: i64 = 2;
const HIGH_TOP_BYTE: u32 = 32;
const AROUND: usize = 1_000;
const FDR: f64 = 0.01;
const SUBRANGE_REACH: usize = 100;
const DROP: f64 = 0.01;
const ROUNDS: usize = 3;
const LINE_REACH: usize = 30;

const HEADER_SIZE: usize = 80;

fn in_pattern(nonce: u32) -> bool {
    matches!(nonce as u8, 0..=9 | 19..=58)
}

fn high(nonce: u32) -> bool {
    nonce >> 24 >= HIGH_TOP_BYTE
}

/// Which tenth of the 50 values the low byte is in: 0-9, 19-28, 29-38, 39-48 or 49-58.
fn subrange(nonce: u32) -> usize {
    match nonce as u8 {
        0..=9 => 0,
        low => 1 + usize::from(low - 19) / 10,
    }
}

/// The Patoshi blocks below `END`, ascending. Every block below it must be indexed.
pub(crate) fn patoshi_heights(indexer: &Indexer) -> Result<Vec<usize>> {
    let blocks = &indexer.vecs().blocks;
    let counters = blocks
        .coinbase_tag
        .collect_range_at(0, END)
        .into_iter()
        .zip(blocks.difficulty.collect_range_at(0, END))
        .enumerate()
        .map(|(height, (tag, difficulty))| {
            read_extra_nonce(Height::from(height), tag, difficulty)
                .map(u64::from)
                .ok_or(Error::Internal(
                    "Patoshi: a block below END has no coinbase counter",
                ))
        })
        .collect::<Result<Vec<_>>>()?;
    let places = blocks
        .position
        .collect_range_at(0, END)
        .into_iter()
        .map(|position| (position, HEADER_SIZE))
        .collect::<Vec<_>>();
    let headers = indexer.reader().read_raw_batch(&places)?;
    let nonces = headers
        .iter()
        .zip(blocks.blockhash.collect_range_at(0, END))
        .map(|(header, hash)| {
            // A wrong position would read another block's nonce: the header must hash to the block.
            if BlockHash::from(BitcoinBlockHash::hash(header)) != hash {
                return Err(Error::Internal(
                    "Patoshi: a block header differs from the index",
                ));
            }
            Ok(u32::from_le_bytes(header[76..80].try_into().unwrap()))
        })
        .collect::<Result<Vec<_>>>()?;
    Ok(detect(&counters, &nonces))
}

fn detect(counters: &[u64], nonces: &[u32]) -> Vec<usize> {
    let end = counters.len();
    let candidates = (0..end)
        .filter(|&height| in_pattern(nonces[height]))
        .collect::<Vec<_>>();
    let counter = |candidate: usize| counters[candidates[candidate]] as i64;
    let n = candidates.len();

    // Prefix counts of the blocks outside the 50 values, and of those whose top byte is high.
    let mut others = vec![(0u32, 0u32); end + 1];
    for height in 0..end {
        let (count, high_count) = others[height];
        let other = !in_pattern(nonces[height]);
        others[height + 1] = (
            count + u32::from(other),
            high_count + u32::from(other && high(nonces[height])),
        );
    }

    // Each candidate's links back, (earlier candidate, intruders), flattened.
    let (mut link_starts, mut links) = (Vec::with_capacity(n + 1), Vec::new());
    let mut reach = 0;
    for j in 0..n {
        link_starts.push(links.len());
        while candidates[reach] + REACH < candidates[j] {
            reach += 1;
        }
        for i in reach..j {
            let (rise, blocks) = (
                counter(j) - counter(i),
                (candidates[j] - candidates[i]) as i64,
            );
            if rise > 0 && rise <= RISE + RISE_PER_BLOCK * blocks {
                let intruders = (candidates[i] + 1..candidates[j])
                    .filter(|&height| {
                        let value = counters[height] as i64;
                        !in_pattern(nonces[height]) && value > counter(i) && value < counter(j)
                    })
                    .count() as i64;
                links.push((i, intruders));
            }
        }
    }
    link_starts.push(links.len());

    let mut alive = vec![true; n];
    let mut score = vec![0i64; n];
    let mut before: Vec<Option<usize>> = vec![None; n];
    // The best chain ending at `j` from the candidates still alive; whether that changed it.
    let settle = |j: usize, alive: &[bool], score: &mut [i64], before: &mut [Option<usize>]| {
        let (mut best, mut from) = (i64::from(alive[j]), None);
        if alive[j] {
            for &(i, intruders) in &links[link_starts[j]..link_starts[j + 1]] {
                let value = score[i] + 1 - INTRUDER_COST * intruders;
                if alive[i] && value > best {
                    (best, from) = (value, Some(i));
                }
            }
        }
        let changed = best != score[j] || from != before[j];
        (score[j], before[j]) = (best, from);
        changed
    };
    for j in 0..n {
        settle(j, &alive, &mut score, &mut before);
    }

    let mut chains = Vec::new();
    while let Some(top) = (0..n).reduce(|top, j| if score[j] > score[top] { j } else { top }) {
        if score[top] < 2 {
            break;
        }
        let mut chain = std::iter::successors(Some(top), |&j| before[j]).collect::<Vec<_>>();
        chain.reverse();
        for &j in &chain {
            alive[j] = false;
        }
        let mut changed_to = candidates[chain[0]];
        for (j, &height) in candidates.iter().enumerate().skip(chain[0]) {
            if height > changed_to + REACH {
                break;
            }
            if settle(j, &alive, &mut score, &mut before) {
                changed_to = height;
            }
        }
        chains.push(chain.into_iter().map(|j| candidates[j]).collect::<Vec<_>>());
    }

    // The other miners' share of high top bytes over [from, to), Laplace-smoothed.
    let high_share = |from: usize, to: usize| {
        let (from, to) = (from.min(end), to.min(end));
        let (count, high_count) = (others[to].0 - others[from].0, others[to].1 - others[from].1);
        (f64::from(high_count) + 1.0) / (f64::from(count) + 2.0)
    };
    let p_values = chains
        .iter()
        .map(|chain| {
            let (first, last) = (chain[0], chain[chain.len() - 1]);
            let p = high_share(first.saturating_sub(AROUND), last + 1 + AROUND);
            upper_tail(
                chain.len(),
                chain.iter().filter(|&&h| high(nonces[h])).count(),
                p,
            )
        })
        .collect::<Vec<_>>();
    let mut order = (0..chains.len()).collect::<Vec<_>>();
    order.sort_by(|&a, &b| p_values[a].total_cmp(&p_values[b]));
    let kept = (1..=order.len())
        .rev()
        .find(|&rank| p_values[order[rank - 1]] <= rank as f64 * FDR / chains.len() as f64)
        .unwrap_or(0);
    let mut lanes = order[..kept]
        .iter()
        .map(|&chain| std::mem::take(&mut chains[chain]))
        .collect::<Vec<_>>();

    let outside = (0..end)
        .filter(|&height| !in_pattern(nonces[height]))
        .collect::<Vec<_>>();
    for _ in 0..ROUNDS {
        let other_odds = other_odds(&lanes, counters, nonces, &outside, high_share);
        let mut odds = other_odds.into_iter();
        for lane in &mut lanes {
            lane.retain(|_| {
                let odds = odds.next().expect("one per member");
                odds.is_finite() && odds / (1.0 + odds) <= DROP
            });
        }
        lanes.retain(|lane| !lane.is_empty());
    }
    let mut patoshi = lanes.concat();
    let line = |height: usize| counters[height] as i64 - height as i64;
    patoshi.retain(|&height| {
        let (from, to) = (height.saturating_sub(LINE_REACH), height + LINE_REACH);
        !outside[outside.partition_point(|&h| h < from)..]
            .iter()
            .take_while(|&&h| h <= to)
            .any(|&h| line(h) == line(height))
    });
    patoshi.sort_unstable();
    patoshi
}

/// Each lane member's odds of being another miner's block, in lane order (step 5).
fn other_odds(
    lanes: &[Vec<usize>],
    counters: &[u64],
    nonces: &[u32],
    outside: &[usize],
    high_share: impl Fn(usize, usize) -> f64,
) -> Vec<f64> {
    let end = counters.len();
    let counter = |height: usize| counters[height] as i64;
    // Where a member sits between its neighbours' counters, less where it sits between their heights.
    let place = |lane: &[usize], k: usize| {
        let (before, at, after) = (lane[k - 1], lane[k], lane[k + 1]);
        (counter(at) - counter(before)) as f64 / (counter(after) - counter(before)) as f64
            - (at - before) as f64 / (after - before) as f64
    };
    let bin = |place: f64| (((place + 1.0) * 10.0).floor() as usize).min(19);
    let mut places = [0u32; 20];
    for lane in lanes {
        for k in 1..lane.len().saturating_sub(1) {
            places[bin(place(lane, k))] += 1;
        }
    }
    let total: u32 = places.iter().sum();
    let place_density =
        |place: f64| (f64::from(places[bin(place)]) + 1.0) / (f64::from(total) + 20.0) * 10.0;

    let mut odds = Vec::new();
    for lane in lanes {
        for (k, &height) in lane.iter().enumerate() {
            let (before, after) = (k.checked_sub(1).map(|k| lane[k]), lane.get(k + 1).copied());
            let (low, high_end) = match (before, after) {
                (None, None) => {
                    odds.push(f64::INFINITY);
                    continue;
                }
                (Some(b), Some(a)) => (counter(b), counter(a)),
                (Some(b), None) => (
                    counter(b),
                    counter(b) + RISE + RISE_PER_BLOCK * (height - b) as i64,
                ),
                (None, Some(a)) => (
                    counter(a) - RISE - RISE_PER_BLOCK * (a - height) as i64,
                    counter(a),
                ),
            };
            let (from, to) = (height.saturating_sub(AROUND), end.min(height + AROUND + 1));
            let near = &outside
                [outside.partition_point(|&h| h < from)..outside.partition_point(|&h| h < to)];
            let in_band = near
                .iter()
                .filter(|&&h| counter(h) > low && counter(h) < high_end)
                .count();
            let other_rate = in_band as f64 / (to - from) as f64 * 50.0 / 206.0;
            let lane_rate = match (before, after) {
                (Some(b), Some(a)) => 2.0 / (a - b) as f64,
                (Some(b), None) => 1.0 / ((height - b) as f64 + 1.0),
                (None, Some(a)) => 1.0 / ((a - height) as f64 + 1.0),
                (None, None) => unreachable!(),
            };
            let p = high_share(from, to);
            let top_ratio = if high(nonces[height]) {
                p / (224.0 / 256.0)
            } else {
                (1.0 - p) / (32.0 / 256.0)
            };
            let (mut same, mut near_members) = (0usize, 0usize);
            let near_lane = lane[..k]
                .iter()
                .rev()
                .take_while(|&&h| h + SUBRANGE_REACH >= height)
                .chain(
                    lane[k + 1..]
                        .iter()
                        .take_while(|&&h| h <= height + SUBRANGE_REACH),
                );
            for &h in near_lane {
                near_members += 1;
                same += usize::from(subrange(nonces[h]) == subrange(nonces[height]));
            }
            let subrange_ratio = 0.2 / ((same as f64 + 0.5) / (near_members as f64 + 2.5));
            let place_ratio = if before.is_some() && after.is_some() {
                place_density(place(lane, k))
            } else {
                1.0
            };
            odds.push(other_rate / lane_rate * top_ratio * subrange_ratio / place_ratio);
        }
    }
    odds
}

/// P(X >= k) for X ~ Binomial(n, p).
fn upper_tail(n: usize, k: usize, p: f64) -> f64 {
    let (mut sum, mut term) = (0.0, (1.0 - p).powf(n as f64));
    for x in 0..=n {
        if x >= k {
            sum += term;
        }
        term *= (n - x) as f64 / (x + 1) as f64 * p / (1.0 - p);
    }
    sum
}
