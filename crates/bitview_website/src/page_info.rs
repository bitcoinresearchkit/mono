//! Address-specific content owned by a website folder, loaded and rendered once when its router starts.
use std::{
    collections::HashMap,
    io::Read,
    path::{Path, PathBuf},
    time::Instant,
};

use axum::{body::Bytes, http::HeaderValue};
use flate2::read::GzDecoder;
use include_dir::{Dir, File};
use serde::Deserialize;
use tracing::info;

use crate::{
    cards,
    website::{self, EMBEDDED, hash},
};

const NAME: &str = "page-info.json.gz";
/// Beside a folder's page info, where its addresses once were: a line each, the old address and where it opens now,
/// tab-separated, both folder-relative (the second may carry a fragment). Written by the folder's own generator.
const MOVED: &str = "moved.txt";
/// A folder's page, at the folder's address.
const INDEX: &str = "index.html";
/// What a page's address takes to name its Markdown twin, a folder's page being its `index.html`
/// (`/studio/index.html.md`, `/studio/presets/price/all-time-high.md`): where llmstxt.org has readers look.
const TWIN: &str = ".md";
const HEAD: (&str, &str) = ("<!-- page-info-head -->", "<!-- /page-info-head -->");
const BODY: (&str, &str) = ("<!-- page-info-body -->", "<!-- /page-info-body -->");

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
/// Where a page's two slots begin and end in its folder's index: the head's, then the body's.
type Slots = ((usize, usize), (usize, usize));

/// The address of the Markdown twin of the page at `address`.
pub(crate) fn twin(address: &str) -> String {
    let index = if address.ends_with('/') { INDEX } else { "" };
    format!("{address}{index}{TWIN}")
}

/// The address of the page whose Markdown twin `address` would be.
pub(crate) fn twin_page(address: &str) -> Option<&str> {
    let page = address.strip_suffix(TWIN)?;
    Some(match page.strip_suffix(INDEX) {
        Some(folder) if folder.ends_with('/') => folder,
        _ => page,
    })
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Source {
    title: String,
    description: String,
    canonical: String,
    json_ld: serde_json::Value,
    markdown: String,
}

struct Page {
    head: String,
    body: String,
    markdown: Bytes,
    /// The page's validator and its twin's, made as the site loads.
    tags: [String; 2],
    /// Whether its `og:image` names its card made on demand.
    card: bool,
}

/// A folder's index with its slots found: a page is three slices of it around the page's two strings, and nothing is
/// searched per request.
struct Template {
    html: Bytes,
    slots: Slots,
    policy: Option<HeaderValue>,
}

struct Folder {
    template: Template,
    pages: HashMap<String, Page>,
    /// Each old address, as requested, and where it opens now (`MOVED`).
    moved: HashMap<String, String>,
}

/// The two ways a listed address is sent: the page, and its Markdown twin at an address of its own (`twin`).
#[derive(Clone, Copy)]
pub(crate) enum Form {
    Html,
    Markdown,
}

impl Form {
    pub(crate) fn content_type(self) -> &'static str {
        match self {
            Self::Html => "text/html; charset=utf-8",
            Self::Markdown => "text/markdown; charset=utf-8",
        }
    }
}

/// What a folder's page info makes of an address its index answers.
pub(crate) enum Listing<'a> {
    /// The folder keeps no page info: its index as it is.
    Unlisted,
    /// One of the folder's addresses.
    Listed(Listed<'a>),
    /// Not one of the folder's addresses, which its page info lists in full: nothing is there.
    Unknown,
}

/// One of a folder's addresses: its content, to write into the folder's index or to send as Markdown.
pub(crate) struct Listed<'a> {
    template: &'a Template,
    page: &'a Page,
}

impl Listed<'_> {
    /// The validator of a form, known without its bytes.
    pub(crate) fn tag(&self, form: Form) -> &str {
        let [html, markdown] = &self.page.tags;
        match form {
            Form::Html => html,
            Form::Markdown => markdown,
        }
    }

    /// A form's policy: the folder's index's for the page, none for Markdown.
    pub(crate) fn policy(&self, form: Form) -> Option<HeaderValue> {
        match form {
            Form::Html => self.template.policy.clone(),
            Form::Markdown => None,
        }
    }

    /// The bytes of a form.
    pub(crate) fn contents(&self, form: Form) -> Bytes {
        match form {
            Form::Markdown => self.page.markdown.clone(),
            Form::Html => self.page.written_into(&self.template.html, self.template.slots),
        }
    }
}

#[derive(Default)]
pub(crate) struct Pages(HashMap<PathBuf, Folder>);

/// Every folder's page info as embedded, decoded: the bulk of loading it, which needs nothing of the served site.
pub(crate) struct Decoded(Vec<(&'static Path, HashMap<String, Source>)>);

/// Every folder's page info decoded (`Decoded`), its file named in an error.
pub(crate) fn decode() -> std::result::Result<Decoded, String> {
    fn embedded(dir: &'static Dir<'static>, files: &mut Vec<&'static File<'static>>) {
        files.extend(
            dir.files()
                .filter(|file| file.path().file_name().is_some_and(|name| name == NAME)),
        );
        for dir in dir.dirs() {
            embedded(dir, files);
        }
    }
    let start = Instant::now();
    let mut files = Vec::new();
    embedded(&EMBEDDED, &mut files);
    let decoded = files
        .into_iter()
        .map(|file| {
            let decode = || -> Result<HashMap<String, Source>> {
                let mut decoded = Vec::new();
                GzDecoder::new(file.contents()).read_to_end(&mut decoded)?;
                Ok(serde_json::from_slice(&decoded)?)
            };
            decode()
                .map(|sources| (file.path(), sources))
                .map_err(|error| format!("{}: {error}", file.path().display()))
        })
        .collect::<std::result::Result<_, _>>()?;
    info!(elapsed = ?start.elapsed(), "Website page info decoded");
    Ok(Decoded(decoded))
}

impl Pages {
    /// The pages of every folder's page info, `decoded`, written into the folder's index as served. With `cards`,
    /// each page's `og:image` names its own card made on demand, or the image its JSON-LD names, in place of its index's.
    pub(crate) fn load(Decoded(decoded): Decoded, cards: bool) -> Result<Self> {
        let start = Instant::now();
        // The embedded site's files are what they are for good: its templates and tags are made here, once.
        let mut pages = Self::default();
        for (path, sources) in decoded {
            let load = || -> Result<Folder> {
                let index = path.with_file_name(INDEX);
                let template = website::get_file(index.to_str().ok_or("Non-UTF-8 index path")?)
                    .map_err(|_| "Cannot read page-info index.html")?;
                let mut html = String::from_utf8(template.contents.to_vec())?;
                if cards {
                    html = without_image(&html)?;
                }
                let slots = slots(&html)?;
                // Kept by the address as requested: the folder's own path, then the key.
                let folder = path
                    .parent()
                    .and_then(Path::to_str)
                    .ok_or("Non-UTF-8 website folder")?;
                let prefix = if folder.is_empty() {
                    String::new()
                } else {
                    format!("/{folder}")
                };
                let pages = sources
                    .into_iter()
                    .map(|(address, source)| {
                        if !address.starts_with('/') || address.contains(['?', '#']) {
                            return Err("Page-info keys must be folder-relative addresses starting with /, without query or fragment".into());
                        }
                        let address = format!("{prefix}{address}");
                        // A page that names its own image (Studio's folders, which show no chart to shoot) keeps it.
                        let own = source.json_ld.get("image").and_then(|image| image.as_str());
                        let card = cards && own.is_none();
                        let image = match (cards, own) {
                            (false, _) => None,
                            (true, None) => Some(cards::image(&address)),
                            (true, Some(own)) => Some(website::with_version(own).ok_or_else(|| {
                                format!("{address}: its JSON-LD image is no file of the site: {own}")
                            })?),
                        };
                        let page = Page {
                            card,
                            ..Page::new(source, template.hash, image.as_deref())
                        };
                        Ok((address, page))
                    })
                    .collect::<Result<HashMap<_, _>>>()?;
                // (Only a page that makes the addresses under its folder is served at them.)
                let own = format!("{prefix}/");
                if let Some(below) = pages.keys().filter(|address| **address != own).min()
                    && template.routes.is_none()
                {
                    return Err(format!(
                        "{below} is under a page that doesn't make it: its head needs {}",
                        website::routes_tag()
                    )
                    .into());
                }
                let moved = match website::get_file(
                    path.with_file_name(MOVED).to_str().ok_or("Non-UTF-8 moved path")?,
                ) {
                    Ok(moved) => std::str::from_utf8(&moved.contents)?
                        .lines()
                        .map(|line| {
                            let (from, to) = line
                                .split_once('\t')
                                .filter(|(from, to)| from.starts_with('/') && to.starts_with('/'))
                                .ok_or_else(|| {
                                    format!("{MOVED}: not an old and a new address: {line}")
                                })?;
                            let (from, to) = (format!("{prefix}{from}"), format!("{prefix}{to}"));
                            // (A row for a live address would never be reached: the page answers first. The other
                            // slash spelling may be a row: an old folder address beside a live preset of its name.)
                            if pages.contains_key(&from) {
                                return Err(format!("{MOVED}: {from} is still a page").into());
                            }
                            // (Each to a page of the folder: never a redirect to a 404, or to another.)
                            let place = to.split_once('#').map_or(to.as_str(), |(place, _)| place);
                            if !pages.contains_key(place) {
                                return Err(format!("{MOVED}: {from} opens no page: {to}").into());
                            }
                            Ok((from, to))
                        })
                        .collect::<Result<_>>()?,
                    Err(error) if error.is_not_found() => HashMap::new(),
                    Err(error) => return Err(format!("Cannot read {MOVED}: {error:?}").into()),
                };
                Ok(Folder {
                    template: Template {
                        html: html.into(),
                        slots,
                        policy: template.policy,
                    },
                    pages,
                    moved,
                })
            };
            let folder = load().map_err(|error| format!("{}: {error}", path.display()))?;
            info!(file = %path.display(), entries = folder.pages.len(), "Loaded website page info");
            pages.0.insert(path.with_file_name(INDEX), folder);
        }
        info!(elapsed = ?start.elapsed(), "Website page info ready");
        Ok(pages)
    }

    /// Every address the folder of `index` lists whose `og:image` names its card made on demand.
    pub(crate) fn carded(&self, index: &str) -> impl Iterator<Item = &str> {
        self.0.get(Path::new(index)).into_iter().flat_map(|folder| {
            folder
                .pages
                .iter()
                .filter(|(_, page)| page.card)
                .map(|(address, _)| address.as_str())
        })
    }

    /// Whether the folder of `index` has page info.
    pub(crate) fn has_info(&self, index: &Path) -> bool {
        self.0.contains_key(index)
    }

    /// Where `address` opens in the folder of `index`: itself if the folder lists it, else where the folder says it
    /// opens now if it once was one of its addresses (`MOVED`).
    pub(crate) fn opens<'a>(&'a self, index: &Path, address: &'a str) -> Option<&'a str> {
        let folder = self.0.get(index)?;
        if folder.pages.contains_key(address) {
            Some(address)
        } else {
            folder.moved.get(address).map(String::as_str)
        }
    }

    /// What the folder of `index`, the file that answers `address`, makes of it: only that folder owns the
    /// address's content.
    pub(crate) fn find(&self, index: &Path, address: &str) -> Listing<'_> {
        let Some(folder) = self.0.get(index) else {
            return Listing::Unlisted;
        };
        match folder.pages.get(address) {
            Some(page) => Listing::Listed(Listed {
                template: &folder.template,
                page,
            }),
            None => Listing::Unknown,
        }
    }
}

/// A folder's index without its `og:image`, which each of its pages names in its own head instead.
fn without_image(html: &str) -> Result<String> {
    const TAG: &str = "<meta property=\"og:image\" ";
    let start = html.find(TAG).ok_or("No og:image to give each page its own card")?;
    let end = start + html[start..].find('>').ok_or("An og:image tag left open")? + 1;
    Ok([&html[..start], &html[end..]].concat())
}

/// The two explicit replacement slots, each exactly once, in document order.
fn slots(html: &str) -> Result<Slots> {
    let slot = |(open, close): (&str, &str)| -> Result<(usize, usize)> {
        if html.matches(open).count() != 1 || html.matches(close).count() != 1 {
            return Err(format!("Expected one {open} and {close}").into());
        }
        let start = html.find(open).unwrap() + open.len();
        let end = html.find(close).unwrap();
        if start > end {
            return Err(format!("Reversed {open} slot").into());
        }
        Ok((start, end))
    };
    let head = slot(HEAD)?;
    let body = slot(BODY)?;
    if head.1 >= body.0 {
        return Err("Page-info head must precede body".into());
    }
    Ok((head, body))
}

impl Page {
    /// A page's content as written into its folder's index, and its validators: the page's from the index's hash and
    /// what is written in, so no page is rendered to name it.
    fn new(source: Source, template_hash: &str, image: Option<&str>) -> Self {
        let title = escape(&source.title);
        let description = escape(&source.description);
        let canonical = escape(&source.canonical);
        let twin = escape(&twin(&source.canonical));
        // JSON inside a script is raw text: escaping '<' prevents any case of </script> ending it.
        let json = source.json_ld.to_string().replace('<', "\\u003c");
        let image = image.map_or_else(String::new, |image| {
            format!("<meta property=\"og:image\" content=\"{}\">\n", escape(image))
        });
        let head = format!(
            "\n<title>{title}</title>\n<meta name=\"description\" content=\"{description}\">\n<link rel=\"canonical\" href=\"{canonical}\">\n<link rel=\"alternate\" type=\"text/markdown\" href=\"{twin}\">\n<meta property=\"og:title\" content=\"{title}\">\n<meta property=\"og:description\" content=\"{description}\">\n<meta property=\"og:url\" content=\"{canonical}\">\n{image}<script type=\"application/ld+json\">{json}</script>\n"
        );
        let body = markdown(&source.markdown);
        let written = [template_hash, "\0", &head, "\0", &body].concat();
        let tags = [hash(written.as_bytes()), hash(source.markdown.as_bytes())];
        Self {
            head,
            body,
            markdown: source.markdown.into(),
            tags,
            card: false,
        }
    }

    /// The folder's index `html` with this page's content in its `slots`.
    fn written_into(&self, html: &[u8], (head, body): Slots) -> Bytes {
        let mut page = Vec::with_capacity(html.len() + self.head.len() + self.body.len());
        page.extend_from_slice(&html[..head.0]);
        page.extend_from_slice(self.head.as_bytes());
        page.extend_from_slice(&html[head.1..body.0]);
        page.extend_from_slice(self.body.as_bytes());
        page.extend_from_slice(&html[body.1..]);
        page.into()
    }
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

/// Inline text and links only; HTML and unsafe link schemes are always plain text.
fn inline(mut text: &str) -> String {
    let mut html = String::new();
    while let Some(start) = text.find('[') {
        html.push_str(&escape(&text[..start]));
        text = &text[start..];
        if let Some((label, rest)) = text[1..].split_once("](")
            && let Some((url, after)) = rest.split_once(')')
            && (url.starts_with("https://")
                || url.starts_with("http://")
                || url.starts_with('/')
                || url.starts_with('#'))
        {
            html.push_str(&format!(
                "<a href=\"{}\">{}</a>",
                escape(url),
                escape(label)
            ));
            text = after;
        } else {
            html.push('[');
            text = &text[1..];
        }
    }
    html.push_str(&escape(text));
    html
}

/// A deliberately small Markdown subset: headings, paragraphs, unordered lists and links.
fn markdown(text: &str) -> String {
    let mut html = String::new();
    let mut open = "";
    for line in text.lines().map(str::trim) {
        let heading = line.bytes().take_while(|b| *b == b'#').count();
        let tag = if line.is_empty() {
            ""
        } else if line.starts_with("- ") {
            "ul"
        } else {
            "p"
        };
        if open != tag || (1..=6).contains(&heading) && line.as_bytes().get(heading) == Some(&b' ')
        {
            if !open.is_empty() {
                html.push_str(&format!("</{open}>\n"));
            }
            open = "";
        }
        if (1..=6).contains(&heading) && line.as_bytes().get(heading) == Some(&b' ') {
            html.push_str(&format!(
                "<h{heading}>{}</h{heading}>\n",
                inline(&line[heading + 1..])
            ));
        } else if !tag.is_empty() {
            if open.is_empty() {
                html.push_str(&format!("<{tag}>"));
                open = tag;
            }
            if tag == "ul" {
                html.push_str(&format!("<li>{}</li>\n", inline(&line[2..])));
            } else {
                html.push_str(&inline(line));
                html.push('\n');
            }
        }
    }
    if !open.is_empty() {
        html.push_str(&format!("</{open}>\n"));
    }
    html
}
