//! Which pools find blocks on another pool's templates, and when: one table for every series that
//! counts them together.

use std::ops::Range;

use bitview_compute::{Inputs, write_locked};
use bitview_primitives::{Count, PoolSlug};
use bitview_vecs::CumulativeRolling;
use brk_error::Result;
use brk_exit::Exit;
use brk_types::Height;
use vecdb::{AnyVec, BytesVec, ReadableVec, VecIndex, Version};

/// A pool whose blocks, at these heights, count as `builder`'s.
pub struct Member {
    pub pool: PoolSlug,
    pub builder: PoolSlug,
    pub heights: Range<usize>,
}

impl Member {
    /// The height it leaves at, if it has left.
    pub fn end(&self) -> Option<usize> {
        (self.heights.end != NOW).then_some(self.heights.end)
    }
}

const fn member(pool: PoolSlug, builder: PoolSlug, heights: Range<usize>) -> Member {
    Member {
        pool,
        builder,
        heights,
    }
}

/// The first block of 2022-07-01: mainnet.observer assumes the first pools joined AntPool around then.
const ASSUMED: usize = 743_088;
const NOW: usize = usize::MAX;

/// A pool counts where most of its checked blocks, in more than a handful, carry exactly the group's
/// transactions, or where its feed sends the same lists of them as the members' feeds. Both are read from
/// the jobs pools send their miners, which stratum.work has recorded since June 2024. A coinbase (its payout
/// address, its layout, the byte that tells its builder) dates a start and makes no member by itself.
///
/// Out by that rule: Luxor, SECPOOL and 1THash, of whose blocks too few match; MaxiPool, which found eight;
/// EMCD and KuCoin, known by the byte alone.
///
/// Assumed: that AntPool writes the templates, who was in before June 2024, the starts at `ASSUMED`, and that
/// CloverPool, Poolin and Braiins joined when their payout address changed.
///
/// `cargo bindgen` writes this table for the Miners page; the description of `antpool_group` in lib.rs lists
/// it by hand.
pub const MEMBERS: [Member; 9] = [
    member(PoolSlug::BinancePool, PoolSlug::AntPool, ASSUMED..NOW),
    member(PoolSlug::UltimusPool, PoolSlug::AntPool, ASSUMED..NOW),
    member(PoolSlug::MiningSquared, PoolSlug::AntPool, ASSUMED..NOW),
    member(PoolSlug::CloverPool, PoolSlug::AntPool, 748_849..NOW),
    member(PoolSlug::Poolin, PoolSlug::AntPool, 765_204..NOW),
    member(PoolSlug::BraiinsPool, PoolSlug::AntPool, 820_859..956_102),
    member(PoolSlug::BitFuFuPool, PoolSlug::AntPool, 872_580..894_246),
    member(PoolSlug::RedRockPool, PoolSlug::AntPool, 910_338..NOW),
    member(PoolSlug::WhitePool, PoolSlug::AntPool, 956_117..NOW),
];

/// Raised whenever `MEMBERS` changes, so the series that count by it are computed again.
pub(crate) const MEMBERS_VERSION: Version = Version::new(3);

/// The pool a block counts under: the one that found it, unless `MEMBERS` names its builder.
pub(crate) fn builder(pool: PoolSlug, height: usize) -> PoolSlug {
    MEMBERS
        .iter()
        .find(|member| member.pool == pool && member.heights.contains(&height))
        .map_or(pool, |member| member.builder)
}

/// The blocks counted under AntPool, added up from `from`.
pub(crate) fn compute(
    total: &mut CumulativeRolling<Count>,
    block_pool: &BytesVec<Height, PoolSlug>,
    from: Height,
    exit: &Exit,
) -> Result<()> {
    let Range { start, end } = Inputs::new(MEMBERS_VERSION, [block_pool as &dyn AnyVec])
        .prepare([total.stored_mut()], from.to_usize(), exit)?;
    if start < end {
        for (offset, slug) in block_pool
            .collect_range_at(start, end)
            .into_iter()
            .enumerate()
        {
            total.push_block(Count::from(builder(slug, start + offset) == PoolSlug::AntPool));
        }
    }
    write_locked([total.stored_mut()], exit)
}
