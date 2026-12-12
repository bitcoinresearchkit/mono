//! Share cards made on demand: the one recipe (`website/assets/cards.json`, which `scripts/home.mjs` makes the release
//! cards by too), the pages pointing their `og:image` at `/card/<address>` while a server makes them, and the
//! addresses a card is made for.
use std::{
    collections::{BTreeMap, HashMap},
    sync::OnceLock,
};

use serde::{Deserialize, Serialize};

use crate::{
    page_info::Pages,
    website::{self, ORIGIN},
};

/// Where a page's card is made on demand: `/card` and the page's address.
pub const ROUTE: &str = "/card";
const RECIPE: &str = "assets/cards.json";
/// A page's `og:image` as written in its markup, before the release's version.
const STOCK: &str = "<meta property=\"og:image\" content=\"https://bitview.space/assets/cards/";

/// How every card is shot (`website/assets/cards.json`).
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Recipe {
    pub width: u32,
    pub height: u32,
    /// Device pixels per card pixel, as the page is drawn; the card is shrunk back to `width`.
    pub density: u32,
    /// The color scheme the page is drawn in.
    pub theme: String,
    /// The JPEG's quality, 0 to 100.
    pub quality: u32,
    /// Run in each page before its own scripts: `data-card` on its root, which styles a page's own card.
    pub mark: String,
    /// Each app's card, by its folder's name.
    pages: BTreeMap<String, PageRecipe>,
}

/// One app's card: its page's address (the release card's), and how it's finished (`finish` in card.js).
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct PageRecipe {
    url: String,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    own: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    draws: Option<String>,
}

/// The card to make for one address.
pub struct Card {
    /// What the page is finished with once drawn, a promise of card.js's `finish`.
    pub finish: String,
    /// The release card of its app, served while no card can be made.
    pub stock: String,
}

/// The recipe, and each app's `finish` (its recipe and its title), by its name.
struct Cards {
    recipe: Recipe,
    finishes: HashMap<String, String>,
}

static CARDS: OnceLock<Cards> = OnceLock::new();

/// Once the site is served with cards made on demand (`router(_, true)`), the address each card is made for, with its
/// app's name: each app's own (its recipe's `url`), and every address of an app whose folder lists its addresses
/// (Studio's charts), each page's `og:image` naming its own. No other address makes a card: a bounded set, each made
/// once a block.
static ADDRESSES: OnceLock<HashMap<String, String>> = OnceLock::new();

/// How every card is shot. Panics if the embedded recipe is invalid, as a page that isn't.
pub fn recipe() -> &'static Recipe {
    &cards().recipe
}

fn cards() -> &'static Cards {
    CARDS.get_or_init(|| {
        let file = website::EMBEDDED
            .get_file(RECIPE)
            .unwrap_or_else(|| panic!("{RECIPE}: not in the site"));
        let recipe: Recipe = serde_json::from_slice(file.contents())
            .unwrap_or_else(|error| panic!("{RECIPE}: {error}"));
        let finishes = recipe
            .pages
            .iter()
            .map(|(name, page)| {
                let title = title(name).unwrap_or_else(|error| panic!("{RECIPE}: {name}: {error}"));
                let finish = format!(
                    "import(\"/assets/card.js\").then((card) => card.finish({}, {}))",
                    serde_json::to_string(page).unwrap(),
                    serde_json::to_string(&title).unwrap()
                );
                (name.clone(), finish)
            })
            .collect();
        Cards { recipe, finishes }
    })
}

/// An app's name, as its card's headline must show it: its page's head's title, before " · Bitview".
fn title(name: &str) -> Result<String, String> {
    let page = website::EMBEDDED
        .get_file(format!("{name}/index.html"))
        .ok_or("no index.html")?;
    let page = std::str::from_utf8(page.contents()).map_err(|error| error.to_string())?;
    let title = page
        .split_once("<title>")
        .and_then(|(_, rest)| rest.split_once("</title>"))
        .ok_or("no <title>")?
        .0;
    if title.contains('&') {
        return Err(format!("its title {title:?} has a character reference, which isn't read here"));
    }
    Ok(title.strip_suffix(" · Bitview").unwrap_or(title).to_owned())
}

/// The address `og:image` names for the card of the page at `address`.
pub(crate) fn image(address: &str) -> String {
    format!("{ORIGIN}{ROUTE}{address}")
}

/// A page as served while cards are made on demand: its `og:image`, an app's release card, names its app's card made
/// on demand. Any other page is as it was.
pub(crate) fn pointed(html: String) -> String {
    let Some(start) = html.find(STOCK) else {
        return html;
    };
    let rest = &html[start + STOCK.len()..];
    let Some(name) = rest.split_once(".jpg\"").map(|(name, _)| name) else {
        return html;
    };
    let Some(page) = recipe().pages.get(name) else {
        return html;
    };
    let end = start + STOCK.len() + name.len() + ".jpg\"".len();
    let tag = format!("<meta property=\"og:image\" content=\"{}\"", image(&page.url));
    [&html[..start], &tag, &html[end..]].concat()
}

/// The addresses cards are made for (`ADDRESSES`), from the site's page info: by `router(_, true)`.
pub(crate) fn admit(pages: &Pages) {
    ADDRESSES.get_or_init(|| {
        let mut addresses = HashMap::new();
        for (name, page) in &recipe().pages {
            addresses.insert(page.url.clone(), name.clone());
            for address in pages.carded(&format!("{name}/index.html")) {
                addresses.insert(address.to_owned(), name.clone());
            }
        }
        addresses
    });
}

/// The card made for the page at `address` (its path and query), if a page's `og:image` names one there.
pub fn card(address: &str) -> Option<Card> {
    let name = ADDRESSES.get()?.get(address)?;
    Some(Card {
        finish: cards().finishes[name].clone(),
        stock: format!("/assets/cards/{name}.jpg"),
    })
}
