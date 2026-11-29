//! Offline snapshots of Bitview's API and storage surface, used as refactoring gates.
//!
//! The tools import every plugin into a store of their own under `target/devtools/` without a node and render
//! deterministic text. Without arguments they record a local baseline under `snapshots/` at the repository root
//! (gitignored; the previous one is kept as `<file>.prev`); `--check` compares against it and writes `<file>.new`
//! when they differ.
//! Versions are those of a fresh import: dependency versions applied by computation are
//! not included, so a changed version formula must be reviewed by hand.

mod api;
mod errors;
mod import;
mod snapshot;
mod surface;

use std::path::Path;

pub use api::render_api;
pub use import::{Imported, import};
pub use snapshot::{Snapshot, run};
pub use surface::render_surface;

/// The repository root: this crate sits in `crates/`.
pub fn workspace_root() -> &'static Path {
    Path::new(env!("CARGO_MANIFEST_DIR")).ancestors().nth(2).unwrap()
}
