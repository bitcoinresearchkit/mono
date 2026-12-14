//! Share cards made on demand: the one recipe (`website/assets/cards.json`, which `scripts/home.mjs` makes the release
//! cards by too), the pages pointing their `og:image` at `/card/<address>` while a server makes them, and the
//! addresses a card is made for.
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    path::Path,
    sync::OnceLock,
};

use serde::{Deserialize, Serialize};

use axum::body::Bytes;
use include_dir::Dir;

use crate::{
    page_info::{Listing, Pages},
    website::{self, File},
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
#[derive(Clone, Default, Deserialize, Serialize)]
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
    /// Whether its page is one of its app's places (`place`): any address of a kind, not one the site names.
    pub place: bool,
}

/// The recipe, every page's card (`pages`), and each one's `finish` (its recipe and its title), by its name.
struct Cards {
    recipe: Recipe,
    pages: BTreeMap<String, PageRecipe>,
    finishes: HashMap<String, String>,
}

static CARDS: OnceLock<Cards> = OnceLock::new();

/// Once the site is served with cards made on demand (`router(_, Some(site))`), the address each card is made for, with its
/// app's name: each app's own (its recipe's `url`), and every address of an app whose folder lists its addresses
/// (Studio's charts), each page's `og:image` naming its own. No other address makes a card: a bounded set, each made
/// once a block.
static ADDRESSES: OnceLock<HashMap<String, String>> = OnceLock::new();

/// The apps every address beneath whose folder is one of their places, with a card of its own made by its page drawn
/// there (the explorer's blocks, transactions and addresses): each whose page makes those addresses
/// (`website::ROUTES`) and whose folder lists none (page info), by `router(_, Some(site))`.
static PLACES: OnceLock<HashSet<&'static str>> = OnceLock::new();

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
        let pages = pages(&recipe);
        let finishes = pages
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
        Cards { recipe, pages, finishes }
    })
}

/// Every page's card, by its folder: each app's in the recipe, and every other page whose `og:image` names its
/// folder's card (`assets/cards/<folder>.jpg`: a blog post's), a plain crop of it as it opens. `scripts/home.mjs`
/// derives the same.
fn pages(recipe: &Recipe) -> BTreeMap<String, PageRecipe> {
    fn naming(dir: &'static Dir<'static>, pages: &mut BTreeMap<String, PageRecipe>) {
        for dir in dir.dirs() {
            if let Some(folder) = dir.path().to_str()
                && let Some(page) = dir.get_file(dir.path().join("index.html"))
                && page
                    .contents_utf8()
                    .is_some_and(|html| html.contains(&format!("{STOCK}{folder}.jpg\"")))
            {
                pages.entry(folder.to_owned()).or_insert_with(|| PageRecipe {
                    url: format!("/{folder}/"),
                    ..PageRecipe::default()
                });
            }
            naming(dir, pages);
        }
    }
    let mut pages = recipe.pages.clone();
    naming(&website::EMBEDDED, &mut pages);
    pages
}

/// An app's name, as its card's headline must show it: its page's head's title, before " · Bitview", as marked up (card.js
/// reads its character references).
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
    Ok(title.strip_suffix(" · Bitview").unwrap_or(title).to_owned())
}

/// The site's public URL, where its cards made on demand are named (`name_at`): the server that makes them.
static SITE: OnceLock<String> = OnceLock::new();

/// Cards made on demand named at `site`, the site's public URL (`--siteurl`), once, before the site is made.
pub(crate) fn name_at(site: &str) {
    SITE.get_or_init(|| site.trim_end_matches('/').to_owned());
}

/// The address `og:image` names for the card of the page at `address`.
pub(crate) fn image(address: &str) -> String {
    let site = SITE.get().expect("Cards are named at the site (name_at) before its pages are made");
    format!("{site}{ROUTE}{address}")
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
    let Some(page) = cards().pages.get(name) else {
        return html;
    };
    let end = start + STOCK.len() + name.len() + ".jpg\"".len();
    let tag = format!("<meta property=\"og:image\" content=\"{}\"", image(&page.url));
    [&html[..start], &tag, &html[end..]].concat()
}

/// The addresses cards are made for (`ADDRESSES`, `PLACES`), from the site's page info: by `router(_, Some(site))`.
pub(crate) fn admit(pages: &Pages) {
    PLACES.get_or_init(|| {
        cards()
            .pages
            .keys()
            .filter(|name| {
                let index = format!("{name}/index.html");
                website::get_file(&index).is_ok_and(|page| page.routes)
                    && matches!(pages.find(Path::new(&index), ""), Listing::Unlisted)
            })
            .map(String::as_str)
            .collect()
    });
    ADDRESSES.get_or_init(|| {
        let mut addresses = HashMap::new();
        for (name, page) in &cards().pages {
            addresses.insert(page.url.clone(), name.clone());
            for address in pages.carded(&format!("{name}/index.html")) {
                addresses.insert(address.to_owned(), name.clone());
            }
        }
        addresses
    });
}

/// The app whose page at `address` is one of its places (`PLACES`), by its name: an address beneath its folder,
/// written in the few characters a place's address has, so it goes into a page's markup as it is, none of its segments
/// `.` or `..`.
fn place(address: &str) -> Option<&'static str> {
    let (name, place) = address.strip_prefix('/')?.split_once('/')?;
    let name = *PLACES.get()?.get(name)?;
    let plain = place.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"/-_.".contains(&byte));
    (!place.is_empty() && plain && place.split('/').all(|segment| !matches!(segment, "." | "..")))
        .then_some(name)
}

/// A page as served while cards are made on demand that is one of its app's places (`place`): its app's page, the
/// file found, its `og:image` naming the card of `address`.
pub(crate) struct Placed<'a> {
    pub(crate) file: &'a File,
    /// Its app's name.
    name: &'static str,
    address: &'a str,
    /// Its validator: the file's and the address's.
    pub(crate) tag: String,
}

/// The page at `address`, `file` found for it, if it's one of its app's places (`place`) and cards are made.
pub(crate) fn placed<'a>(file: &'a File, address: &'a str) -> Option<Placed<'a>> {
    SITE.get()?;
    let name = place(address)?;
    (file.path == Path::new(name).join("index.html")).then(|| Placed {
        file,
        name,
        address,
        tag: website::hash(format!("{}\0{address}", file.hash).as_bytes()),
    })
}

impl Placed<'_> {
    pub(crate) fn page(&self) -> Bytes {
        let html = std::str::from_utf8(&self.file.contents).expect("A served page is UTF-8");
        let app = format!("content=\"{}\"", image(&cards().pages[self.name].url));
        let start = html.find(&app).expect("A place's page names its app's card (pointed)");
        let own = format!("content=\"{}\"", image(self.address));
        [&html[..start], &own, &html[start + app.len()..]].concat().into()
    }
}

/// The card made for the page at `address` (its path and query), if a page's `og:image` names one there.
pub fn card(address: &str) -> Option<Card> {
    let addresses = ADDRESSES.get()?;
    let (name, place) = match addresses.get(address) {
        Some(name) => (name.as_str(), false),
        None => (place(address)?, true),
    };
    Some(Card {
        finish: cards().finishes[name].clone(),
        stock: format!("/assets/cards/{name}.jpg"),
        place,
    })
}
