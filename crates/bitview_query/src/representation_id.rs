use std::sync::Arc;

use brk_types::{BlockHash, tag_hash};
use serde::Serialize;

/// Identity and provenance of one resolved representation.
#[derive(Debug, Clone, Copy)]
pub enum RepresentationId {
    Content(u64),
    Block(BlockHash),
}

impl RepresentationId {
    /// Identify a representation by its exact serialized bytes.
    pub fn content(bytes: &[u8]) -> Self {
        Self::Content(tag_hash(bytes))
    }

    /// `value` serialized once, to be shared, with its content identity.
    pub(crate) fn json(value: &impl Serialize) -> (Arc<[u8]>, Self) {
        let bytes = serde_json::to_vec(value).expect("published values serialize");
        let identity = Self::content(&bytes);
        (bytes.into(), identity)
    }
}
