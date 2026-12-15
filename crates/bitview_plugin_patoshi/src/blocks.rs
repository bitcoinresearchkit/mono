use std::sync::LazyLock;

use bitview_primitives::Boolean;
use brk_types::{Height, Version};

/// The list (`blocks.txt`: one height a line, ascending; its source and licence in `blocks.LICENSE`).
const LIST: &str = include_str!("../blocks.txt");

/// The list's bytes, hashed (32-bit FNV-1a) into the plugin's version: an edit to it resets the rows.
pub(crate) const VERSION: Version = Version::new({
    let bytes = LIST.as_bytes();
    let (mut hash, mut at) = (0x811c_9dc5_u32, 0);
    while at < bytes.len() {
        hash = (hash ^ bytes[at] as u32).wrapping_mul(0x0100_0193);
        at += 1;
    }
    hash
});

/// Indexed by height: whether the list names it. Forced at import, so a bad line fails the start.
pub(crate) static LISTED: LazyLock<Box<[bool]>> = LazyLock::new(|| {
    let mut listed = Vec::new();
    for (line, text) in LIST.lines().enumerate() {
        let height = text
            .parse::<usize>()
            .ok()
            .filter(|&height| height >= listed.len())
            .unwrap_or_else(|| {
                panic!("blocks.txt line {}: {text:?} isn't a height above the line before", line + 1)
            });
        listed.resize(height + 1, false);
        listed[height] = true;
    }
    listed.into_boxed_slice()
});

pub(crate) fn is_patoshi(height: Height) -> Boolean {
    Boolean::from(LISTED.get(usize::from(height)).copied().unwrap_or(false))
}

/// The listed heights below `end`, ascending.
pub(crate) fn listed_below(end: usize) -> impl Iterator<Item = usize> {
    LISTED[..end.min(LISTED.len())]
        .iter()
        .enumerate()
        .filter_map(|(height, &listed)| listed.then_some(height))
}
