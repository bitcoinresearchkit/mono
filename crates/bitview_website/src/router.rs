use std::{panic::resume_unwind, sync::Arc, thread};

use axum::{Router, routing::get};

use crate::{
    handlers::file_handler,
    cards,
    page_info::{self, Pages},
    website,
};

pub(crate) struct Site {
    pub(crate) pages: Pages,
    pub(crate) cdn_purged: bool,
}

/// The site's routes. `cdn_purged` says a CDN in front is purged on every release, so it may keep until then what
/// only a release changes. `cards` says a server makes each page's card on demand (at `cards::ROUTE`): its pages'
/// `og:image` name it there, and `card` answers which addresses have one.
pub fn router(cdn_purged: bool, cards: bool) -> Router {
    // The page info decodes while the site as served is made (every page checked, scripts and styles minified), which
    // its pages are then written into: startup takes the longer of the two, then the pages.
    let decoding = thread::spawn(page_info::decode);
    website::serve(cards);
    let decoded = decoding.join().unwrap_or_else(|panic| resume_unwind(panic));
    let pages = decoded
        .map_err(Into::into)
        .and_then(|decoded| Pages::load(decoded, cards))
        .unwrap_or_else(|error| panic!("Website page info: {error}"));
    if cards {
        cards::admit(&pages);
    }
    Router::new()
        .route("/{*path}", get(file_handler))
        .route("/", get(file_handler))
        .with_state(Arc::new(Site { pages, cdn_purged }))
}
