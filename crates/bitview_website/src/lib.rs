//! Website router for Bitview: the site embedded in the build, minified at startup.
//!
//! This crate provides website serving without any BRK data layer dependencies.
//!
//! See the `website` example for how to run a standalone server.

mod cards;
mod error;
mod handlers;
mod minify;
mod page_info;
mod router;
mod website;

pub(crate) use error::Error;
pub use cards::{Card, ROUTE as CARD_ROUTE, Recipe as CardRecipe, card, recipe as card_recipe};
pub use router::router;
