use std::{
    collections::{BTreeMap, BTreeSet, HashMap},
    fmt::Write,
    path::{Path, PathBuf},
    sync::OnceLock,
};

use axum::{body::Bytes, http::HeaderValue};
use base64::{Engine as _, prelude::BASE64_STANDARD};
use include_dir::{Dir, File as EmbeddedFile, include_dir};
use rapidhash::v3::rapidhash_v3;
use sha2::{Digest, Sha256};

use crate::{Error, cards, minify};

pub(crate) static EMBEDDED: Dir = include_dir!("$CARGO_MANIFEST_DIR/website");

/// The embedded site as served, made once before it's read (`serve`): each file as served (`Entry`), its pages with
/// each file's version written in (`versioned`; its styles' `url()`s too, `written`), and the release itself, one
/// hash of every file's path and hash.
struct Served {
    release: String,
    files: HashMap<&'static Path, Entry>,
}

/// A file as served: its bytes (its scripts, styles and pages minified), their hash, and a page's `policy` and
/// how it answers the addresses under its folder (`ROUTES`).
struct Entry {
    contents: Bytes,
    hash: String,
    policy: Option<HeaderValue>,
    routes: Option<Routes>,
}

/// How a page answers the addresses under its folder, as its head declares (`ROUTES`).
#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Routes {
    /// It reads its own address and says what's there, or that nothing is (Explorer's blocks, Studio's presets).
    Client,
    /// Only the addresses its page info lists are its own (a page's sections); any other is the site's 404.
    Listed,
}

static SERVED: OnceLock<Served> = OnceLock::new();

/// The folder whose next segment names a release (`/v/<release>/<path>`): the file at `<path>` as that release serves
/// it, which never changes, so it's cached for good.
pub(crate) const RELEASES: &str = "v/";

/// The same files at a second address (`/w/<release>/<path>`), for workers: in WebKit, a page's module whose address a
/// worker has also loaded comes from the network on each reload after, so a worker's modules have addresses of their
/// own (`website/studio/workers.js`).
pub(crate) const WORKERS: &str = "w/";

/// A file to serve, with the content type its name declares and its hash, computed once.
pub(crate) struct File {
    /// The file found (a folder's `index.html` for its address).
    pub(crate) path: PathBuf,
    pub(crate) contents: Bytes,
    pub(crate) hash: &'static str,
    pub(crate) content_type: &'static str,
    /// A page's `policy`.
    pub(crate) policy: Option<HeaderValue>,
    /// How a page answers the addresses under its folder (`ROUTES`), if it does.
    pub(crate) routes: Option<Routes>,
}

impl File {
    /// The embedded site's file at `path`, read from the map of what is served: `EMBEDDED.get_file` walks every
    /// embedded file, three times over for an address that names none.
    fn embedded(path: &Path) -> Option<Self> {
        let (&path, entry) = served().files.get_key_value(path)?;
        Some(Self::new(path, entry))
    }

    fn new(path: &'static Path, entry: &'static Entry) -> Self {
        Self {
            path: path.to_owned(),
            contents: entry.contents.clone(),
            hash: &entry.hash,
            content_type: content_type(path),
            policy: entry.policy.clone(),
            routes: entry.routes,
        }
    }
}

/// The hash a file's validator names.
pub(crate) fn hash(contents: &[u8]) -> String {
    format!("{:016x}", rapidhash_v3(contents))
}

/// A file's version in its address (`?v=`): the start of its hash, which only has to differ between one file's
/// versions (one change in 4 billion keeps the old address, its file stale until the next).
pub(crate) fn version(hash: &str) -> &str {
    &hash[..8]
}

/// The content type a file's name declares: the kinds a site holds, bytes otherwise.
fn content_type(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|extension| extension.to_str())
        .unwrap_or_default()
    {
        "css" => "text/css",
        "wasm" => "application/wasm",
        "js" | "mjs" => "application/javascript",
        "json" => "application/json",
        "html" => "text/html",
        "txt" => "text/plain",
        // (A file has no charset of its own to declare, as a page's meta does.)
        "md" => "text/markdown; charset=utf-8",
        "xml" => "application/xml",
        "woff2" => "font/woff2",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "webmanifest" => "application/manifest+json",
        _ => "application/octet-stream",
    }
}

/// A file of the site named at `ORIGIN`, written with its version (`?v=`) as `versioned` writes it in a page.
pub(crate) fn with_version(url: &str) -> Option<String> {
    let path = url.strip_prefix(ORIGIN)?.strip_prefix('/')?;
    let file = File::embedded(Path::new(path))?;
    Some(format!("{url}?v={}", version(file.hash)))
}

/// The release the site's files are served under (`RELEASES`).
pub(crate) fn release() -> &'static str {
    &served().release
}

/// Makes the site as served, once, before anything reads it: with `cards`, each page's `og:image` names its card
/// made on demand (`cards::pointed`).
pub(crate) fn serve(cards: bool) {
    SERVED.get_or_init(|| Served::new(cards));
}

/// The file `path` names, else the `index.html` of the folder it names (`""` is the root's). A path
/// naming neither, without an extension, gets the page of the nearest folder above it that has one
/// (never the root's) if that page makes the addresses under its folder (`ROUTES`: Explorer's
/// blocks, Studio's presets). Anything else is not found: a missing file (`studio/x.js`), an address
/// under a page of its own files (a removed blog note), an unknown one at the root.
pub(crate) fn get_file(path: &str) -> Result<File, Error> {
    let path = Path::new(path);
    let files = &served().files;
    let above = || {
        let (&page, entry) = path
            .ancestors()
            .skip(1)
            .take_while(|folder| !folder.as_os_str().is_empty())
            .find_map(|folder| files.get_key_value(folder.join("index.html").as_path()))?;
        entry.routes.is_some().then(|| File::new(page, entry))
    };
    [path.to_path_buf(), path.join("index.html")]
        .iter()
        .find_map(|candidate| File::embedded(candidate))
        .or_else(|| path.extension().is_none().then(above).flatten())
        .ok_or_else(Error::not_found)
}

/// How a page declares, in its head, that the server answers the addresses under its folder with it: `client`, it
/// reads its own address (its page info, if it has one, lists which exist; else every one does); `listed`, its page
/// info lists them all (`Routes`). A `<meta>`'s attributes, exactly these in this order, the content one of the two
/// (`routes_tag`).
const ROUTES: (&str, &str, [(&str, Routes); 2]) = ("name", "routes", [("client", Routes::Client), ("listed", Routes::Listed)]);

/// `ROUTES` as a page writes it.
pub(crate) fn routes_tag() -> String {
    let (key, name, contents) = ROUTES;
    let contents: Vec<&str> = contents.iter().map(|(content, _)| *content).collect();
    format!("<meta {key}=\"{name}\" content=\"{}\" />", contents.join("|"))
}

/// What the page at `path` declares of `ROUTES`. Any other `<meta>` of its name is an error, as is one after `<body>`
/// (every page has one) or a declaration where no address reaches it: on the root's page, or a page not a folder's.
fn routes(path: &Path, page: &str) -> Result<Option<Routes>, String> {
    let (key, name, contents) = ROUTES;
    let (mut routes, mut in_body) = (None, false);
    minify::tags(page, |tag, attributes, _, at| {
        in_body |= tag == "body";
        if tag == "meta" && minify::attribute(attributes, key).is_some_and(|written| written.eq_ignore_ascii_case(name)) {
            let declared = match attributes {
                [(k, n), ("content", content)] if *k == key && *n == name => {
                    contents.iter().find(|(written, _)| written == content).map(|(_, routes)| *routes)
                }
                _ => None,
            };
            match declared {
                Some(declared) if routes.is_none() && !in_body => routes = Some(declared),
                _ => {
                    return Err(format!(
                        "Declare routes once, in the head, exactly as {}: line {}",
                        routes_tag(),
                        minify::line(page, at)
                    ));
                }
            }
        }
        Ok(())
    })?;
    let below_root = path.parent().is_some_and(|folder| !folder.as_os_str().is_empty());
    if routes.is_some() && !(below_root && path.ends_with("index.html")) {
        return Err(format!("Only a folder's page below the root answers its addresses: no {}", routes_tag()));
    }
    Ok(routes)
}

fn served() -> &'static Served {
    SERVED.get().expect("The site is made by router() before it's read")
}

impl Served {
    fn new(cards: bool) -> Self {
        fn collect(dir: &'static Dir<'static>, files: &mut Vec<&'static EmbeddedFile<'static>>) {
            files.extend(dir.files());
            for dir in dir.dirs() {
                collect(dir, files);
            }
        }
        let mut files = Vec::new();
        collect(&EMBEDDED, &mut files);
        files.sort_unstable_by_key(|file| file.path());
        let mut errors = Vec::new();
        // The pages that make the addresses under their folder, read as written, so an error names the line there.
        // (A page that isn't UTF-8 is reported once, by `as_served`.)
        let routing: HashMap<&Path, Routes> = files
            .iter()
            .filter_map(|file| {
                let page = std::str::from_utf8(file.contents()).ok()?;
                let routes = (content_type(file.path()) == "text/html")
                    .then(|| kept(&mut errors, file.path(), routes(file.path(), page)).flatten())??;
                Some((file.path(), routes))
            })
            .collect();
        let files: Vec<(&Path, Bytes)> = files
            .into_iter()
            .filter_map(|file| {
                let contents = kept(&mut errors, file.path(), as_served(file))?;
                Some((file.path(), contents))
            })
            .collect();
        // A style's own files (fonts, images) at their versions, as a page's preloads of them name them: a style that
        // names one without is a second fetch of it (`versioned`). Its hash is of the style as served, with them.
        let assets: BTreeMap<&str, String> = files
            .iter()
            .filter(|(path, _)| !matches!(content_type(path), "text/html" | "text/css"))
            .filter_map(|(path, contents)| Some((path.to_str()?, version(&hash(contents)).to_owned())))
            .collect();
        let files: Vec<(&Path, Bytes)> = files
            .iter()
            .filter_map(|(path, contents)| {
                if content_type(path) != "text/css" {
                    return Some((*path, contents.clone()));
                }
                let styled = std::str::from_utf8(contents)
                    .map_err(|e| e.to_string())
                    .and_then(|css| written(css, |path| assets.get(path).map(String::as_str), 0));
                Some((*path, Bytes::from(kept(&mut errors, path, styled)?)))
            })
            .collect();
        let hashes: Vec<String> = files.iter().map(|(_, contents)| hash(contents)).collect();
        // (The content type too: how a file is served is part of what the release holds for good.)
        let mut every = String::new();
        for ((path, _), file_hash) in files.iter().zip(&hashes) {
            let kind = content_type(path);
            writeln!(every, "{}\0{kind}\0{file_hash}", path.display()).unwrap();
        }
        let release = hash(every.as_bytes());
        // Each file a page may name, by its path from the root, with its version.
        let versions: BTreeMap<&str, &str> = files
            .iter()
            .zip(&hashes)
            .filter(|((path, _), _)| content_type(path) != "text/html")
            .filter_map(|((path, _), file_hash)| Some((path.to_str()?, version(file_hash))))
            .collect();
        // The modules each module names, for the ones a page reaches (`import_map`).
        let mut named: HashMap<&str, Vec<&str>> = HashMap::new();
        for (path, contents) in &files {
            if content_type(path) != "application/javascript" {
                continue;
            }
            let Some(name) = path.to_str() else {
                continue;
            };
            let names = std::str::from_utf8(contents)
                .map_err(|e| e.to_string())
                .and_then(|text| named_modules(text, name, &versions));
            if let Some(names) = kept(&mut errors, path, names) {
                named.insert(name, names);
            }
        }
        let version_at = |path: &str| versions.get(path).copied();
        let files = files
            .into_iter()
            .zip(&hashes)
            .filter_map(|((path, contents), file_hash)| {
                let result = if content_type(path) == "text/html" {
                    let routes = routing.get(path).copied();
                    std::str::from_utf8(&contents)
                        .map_err(|e| e.to_string())
                        .and_then(|html| {
                            let path = path.to_str().ok_or("Non-UTF-8 page path")?;
                            let map = import_map(
                                named_modules(html, path, &versions)?,
                                &named,
                                &versions,
                                &release,
                            );
                            let page = if cards {
                                versioned(&cards::pointed(html.to_owned()), version_at, &map)?
                            } else {
                                versioned(html, version_at, &map)?
                            };
                            let policy = policy(&page)?;
                            // (The policy too: a fix to it alone reaches a page a browser has, by its validator.)
                            let page_hash = hash(&[page.as_bytes(), policy.as_bytes()].concat());
                            Ok(Entry {
                                contents: Bytes::from(page),
                                hash: page_hash,
                                policy: Some(policy),
                                routes,
                            })
                        })
                } else {
                    Ok(Entry {
                        contents,
                        hash: file_hash.clone(),
                        policy: None,
                        routes: None,
                    })
                };
                kept(&mut errors, path, result).map(|served| (path, served))
            })
            .collect();
        assert!(
            errors.is_empty(),
            "Invalid website pages:\n{}",
            errors.join("\n")
        );
        Served { release, files }
    }
}

/// A page's content security policy: no page may frame it, and scripts are the site's files and the page's own inline
/// ones, by hash (every inline script: its import map's, and data's too, one rule rather than a list of the types that
/// run), so an injected one never runs. Styles may be inline, images are the site's and those the page draws (`data:`,
/// `blob:`), and fetches go anywhere: pages read GitHub (Benchmarks) and a reader's own node at any address (Wallets'
/// `?server=`), which no source list can name.
fn policy(page: &str) -> Result<HeaderValue, String> {
    let mut scripts = String::new();
    minify::raw_texts(page, |name, _, text| {
        if name == "script" && !text.is_empty() {
            let hash = BASE64_STANDARD.encode(Sha256::digest(&page[text]));
            write!(scripts, " 'sha256-{hash}'").unwrap();
        }
        Ok(())
    })?;
    HeaderValue::try_from(format!(
        "default-src 'self'; script-src 'self'{scripts}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src *; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
    ))
    .map_err(|e| e.to_string())
}

/// A file's contents as served: the site's scripts, styles and pages minified (`minify`), the rest as embedded.
fn as_served(file: &'static EmbeddedFile<'static>) -> Result<Bytes, String> {
    let minify = match content_type(file.path()) {
        "application/javascript" => minify::js,
        "text/css" => minify::css,
        "text/html" => minify::html,
        _ => return Ok(Bytes::from_static(file.contents())),
    };
    let text = std::str::from_utf8(file.contents()).map_err(|e| e.to_string())?;
    minify(text).map(Bytes::from)
}

/// `result`'s value, or none, its error noted for the file at `path`.
fn kept<T>(errors: &mut Vec<String>, path: &Path, result: Result<T, String>) -> Option<T> {
    result
        .map_err(|e| errors.push(format!("{}: {e}", path.display())))
        .ok()
}

/// The site's own address, as a page names its files absolutely where only a whole address will do (a link preview's
/// image, structured data's).
const ORIGIN: &str = "https://bitview.space";

/// A page's import map: each module it reaches (`roots`, the ones it names, then each one those name, `named`) at its
/// own version's address, so the page's and its modules' imports (static, dynamic, relative or absolute) load what the
/// release serves, and a release that changes one module changes only that module's address and the pages reaching
/// it. Any other file a script resolves (`import.meta.resolve`: a name it makes, such as a pool's logo), and a worker
/// (`worker/`), at the release's: a version per file there would list every file the site has in every page (956
/// files, 17 KB more of each page compressed).
fn import_map<'a>(
    roots: Vec<&'a str>,
    named: &HashMap<&str, Vec<&'a str>>,
    versions: &BTreeMap<&str, &str>,
    release: &str,
) -> String {
    let mut reached = BTreeSet::new();
    let mut next = roots;
    while let Some(path) = next.pop() {
        if reached.insert(path) {
            next.extend(named.get(path).into_iter().flatten().copied());
        }
    }
    let mut imports = serde_json::Map::new();
    for path in reached {
        imports.insert(
            format!("/{path}"),
            format!("/{path}?v={}", versions[path]).into(),
        );
    }
    // Any other file at the release's address, and what one there imports kept there (not sent there twice).
    imports.insert("/".into(), format!("/{RELEASES}{release}/").into());
    imports.insert(format!("/{RELEASES}"), format!("/{RELEASES}").into());
    imports.insert("worker/".into(), format!("/{WORKERS}{release}/").into());
    format!(
        r#"<script type="importmap">{}</script>"#,
        serde_json::json!({ "imports": imports })
    )
}

/// A page as a release serves it: the `import_map` first in its head, and each of the site's files it names by its
/// path from the root (in `src`, `srcset`, `url()`, a `<link>`'s `href`, a script's string), or at `ORIGIN` as a quoted
/// value (a preview's `og:image`: a link preview keeps a picture per address, so a changed one needs a new address),
/// written with its version (`?v=`), so a page's cached files stay cached until they change. A link's (`<a href>`)
/// stays where readers go, and a module named anywhere but a tag's `src` or `href` (a script's import) stays as
/// written: the map gives it its version, and would send one already written to the release's address. A file named
/// with a query of its own has no address with a version: an error.
fn versioned<'a>(
    html: &str,
    version: impl Fn(&str) -> Option<&'a str>,
    import_map: &str,
) -> Result<String, String> {
    for tag in html
        .split("<script")
        .skip(1)
        .filter_map(|rest| rest.split('>').next())
    {
        if tag.contains("type=\"module\"")
            && let Some((_, rest)) = tag.split_once(" src=\"")
        {
            let src = rest.split('"').next().unwrap_or_default();
            if !src
                .strip_prefix('/')
                .is_some_and(|p| !p.contains(['?', '#']) && version(p).is_some())
            {
                return Err(format!("Cannot rewrite module src {src:?}"));
            }
        }
    }
    let mut page = written(html, version, import_map.len())?;
    let head = page.find("<head>").ok_or("Page has no <head>")? + "<head>".len();
    page.insert_str(head, import_map);
    Ok(page)
}

/// A page's or style's `text` with each of the site's files it names written with its version, as `versioned`
/// describes, with room for `extra` more bytes. A style's (`url()`) are its fonts and images, a page's preloads of
/// them having the same versions.
fn written<'a>(
    text: &str,
    version: impl Fn(&str) -> Option<&'a str>,
    extra: usize,
) -> Result<String, String> {
    let mut page = String::with_capacity(text.len() + extra + 4096);
    let mut last = 0;
    for (at, _) in text.match_indices('/') {
        let before = match text[..at].strip_suffix(ORIGIN) {
            Some(opened) if opened.ends_with(['"', '\'']) => opened,
            _ => &text[..at],
        };
        if !(before.ends_with(['"', '\'', '(']) || before.ends_with(", ")) {
            continue;
        }
        let rest = &text[at + 1..];
        let path = &rest[..rest
            .find(|c: char| matches!(c, '"' | '\'' | ')' | ',' | '?' | '#') || c.is_whitespace())
            .unwrap_or(rest.len())];
        let is_module = content_type(Path::new(path)) == "application/javascript";
        if let Some(version) = version(path)
            && !is_link(before)
            && (!is_module || matches!(attribute(before), Some("src" | "href")))
        {
            let end = at + 1 + path.len();
            if text[end..].starts_with('?') {
                return Err(format!("Cannot version /{path}: it has a query"));
            }
            page.push_str(&text[last..end]);
            page.push_str("?v=");
            page.push_str(version);
            last = end;
        }
    }
    page.push_str(&text[last..]);
    Ok(page)
}

/// The site's modules a module's or page's `text` names (`file`, its path from the root): each quoted name of a module
/// file, from the root or from the file's folder, as an import (static or dynamic), a `src` or a script's string.
/// Wider than its imports (a name in any string counts), never narrower, as long as each dynamic import is given one
/// such name as written: one given anything else (`import(name)`, `import("./" + name + ".js")`, `import("./x")`) is
/// an error, as its module, left out of a page's map, would load at the release's address beside the map's (two of one
/// module). Scripts, a page's inline ones too, are minified by then, so no JavaScript comment hides or fakes one (a
/// page's markup comments are read as written).
fn named_modules<'a>(
    text: &str,
    file: &str,
    versions: &BTreeMap<&'a str, &str>,
) -> Result<Vec<&'a str>, String> {
    let folder = file.rsplit_once('/').map_or("", |(folder, _)| folder);
    let module = |name: &str| {
        if !name.ends_with(".js") && !name.ends_with(".mjs") {
            return None;
        }
        let (&path, _) = versions.get_key_value(from_root(folder, name)?.as_str())?;
        Some(path)
    };
    for (at, _) in text.match_indices("import") {
        let after = text[at + "import".len()..].trim_start();
        let is_dynamic = after.starts_with('(')
            && !text[..at].ends_with(|c: char| c.is_alphanumeric() || matches!(c, '_' | '$' | '.'));
        if is_dynamic && literal_argument(&after[1..]).and_then(module).is_none() {
            let line = text[at..].lines().next().unwrap_or_default();
            return Err(format!(
                "A dynamic import of anything but a site module's name as written: {line}"
            ));
        }
    }
    Ok(text
        .match_indices(['"', '\''])
        .filter_map(|(end, quote)| {
            let before = &text[..end];
            let start = before.rfind(|c: char| quote.starts_with(c) || c.is_whitespace())?;
            module(before[start..].strip_prefix(quote)?)
        })
        .collect())
}

/// A call's first argument when it's one string literal, alone or before the call's options.
fn literal_argument(arguments: &str) -> Option<&str> {
    let arguments = arguments.trim_start();
    let quote = arguments
        .chars()
        .next()
        .filter(|c| matches!(c, '"' | '\''))?;
    let end = 1 + arguments[1..].find([quote, '\n'])?;
    let after = arguments[end..].strip_prefix(quote)?.trim_start();
    after.starts_with([')', ',']).then_some(&arguments[1..end])
}

/// `name` as a path from the site's root: written from it (`/x.js`) or from `folder` (`./x.js`, `../x.js`).
fn from_root(folder: &str, name: &str) -> Option<String> {
    let (mut parts, rest) = match name.strip_prefix('/') {
        Some(rest) => (Vec::new(), rest),
        None if name.starts_with("./") || name.starts_with("../") => (
            folder.split('/').filter(|part| !part.is_empty()).collect(),
            name,
        ),
        None => return None,
    };
    for part in rest.split('/') {
        match part {
            "." => {}
            ".." => {
                parts.pop()?;
            }
            part => parts.push(part),
        }
    }
    Some(parts.join("/"))
}

/// The name of the attribute whose value `before` ends opening (`src` for `<script src="`).
fn attribute(before: &str) -> Option<&str> {
    before
        .strip_suffix(['"', '\''])?
        .strip_suffix('=')?
        .rsplit(char::is_whitespace)
        .next()
}

/// Whether the attribute value that `before` ends opening is a link's (`<a href="`).
fn is_link(before: &str) -> bool {
    attribute(before) == Some("href")
        && before
            .rfind('<')
            .is_some_and(|tag| before[tag + 1..].split_whitespace().next() == Some("a"))
}
