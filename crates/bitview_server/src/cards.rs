//! Share cards made on demand (`ServerConfig::card_browser`): each page's card drawn by a Chromium-family browser, which
//! the server drives over its DevTools pipe (`--remote-debugging-pipe`: CDP's JSON on the child's fds 3 and 4, a NUL
//! after each message), by the recipe `scripts/home.mjs` makes the release cards by (`bitview_website::card_recipe`).
//! Made once a block per address, at most `AT_ONCE` at a time; while none can be made, the release card.
use std::{
    collections::HashMap,
    fs::File,
    io::{self, BufRead, BufReader, PipeReader, Write},
    net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr},
    os::{
        fd::{AsRawFd, OwnedFd},
        unix::process::CommandExt,
    },
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

use axum::{
    Router,
    body::{Body, Bytes},
    extract::State,
    http::{HeaderValue, Response, StatusCode, Uri, header},
    response::{IntoResponse, Redirect},
    routing::get,
};
use base64::Engine;
use bitview_http::{CachePolicy, IMMUTABLE};
use bitview_query::AsyncQuery;
use bitview_website::{CARD_ROUTE, CardRecipe};
use serde_json::{Value, json};
use tokio::{
    sync::{Semaphore, oneshot, watch},
    time::timeout,
};
use tracing::{info, warn};

use crate::Error;

/// Cards drawn at once: on an M4 mini, two keep each one's time near a lone card's, three don't (see the commit
/// that set it).
const AT_ONCE: usize = 2;
/// How long a card waits for one of those, past which its request gets the release card.
const QUEUE: Duration = Duration::from_secs(1);
/// How long a request waits for its card (`QUEUE` included), under the server's 5 s request deadline; a card made
/// later is kept for the next request.
const ANSWER: Duration = Duration::from_millis(4_000);
/// How long a page may take to draw, past which its card isn't made.
const DRAWN: Duration = Duration::from_secs(20);
/// How long a browser has to answer a command once a card isn't drawn in time, past which it's wedged and stopped.
const ALIVE: Duration = Duration::from_secs(5);
/// How long after starting a browser that has since exited the server starts another.
const RESTART: Duration = Duration::from_secs(10);
/// The bytes of cards kept for the tip's block (about 600 cards at ~100 KB): past it, a card made is served and not
/// kept. A new block drops them all, as no page names an older block's card.
const KEPT: usize = 64 << 20;
/// The places (an app's blocks, transactions and addresses, which any address of a kind asks for) a block has a card
/// for, made, being made or failed: some 25 MB of `KEPT`, so a flood of addresses never takes the rest from the cards
/// the site names, and no more entries than these (a page that fails is kept too). Past it, a place gets its release card.
const PLACES: usize = 256;

/// Resolves once the page is drawn as it's shot (card.js's `drawn`), after its load.
const LOADED_AND_DRAWN: &str = r#"new Promise((done) => document.readyState === "complete" ? done() : addEventListener("load", () => done(), { once: true })).then(() => import("/assets/card.js")).then((card) => card.drawn())"#;

pub(crate) struct Cards {
    binary: PathBuf,
    /// The browser's profile, made again at each start.
    profile: PathBuf,
    /// Where the browser reads the server's pages.
    origin: String,
    running: Mutex<Running>,
    drawing: Semaphore,
    made: Mutex<Made>,
}

struct Running {
    browser: Arc<Browser>,
    started: Instant,
    /// Whether the last start failed: said once, until one works.
    failing: bool,
}

/// The tip's block's cards, made, being made or failed, by address: each read by every request for it, a card tried
/// once a block.
#[derive(Default)]
struct Made {
    /// The tip block's hash.
    tip: String,
    bytes: usize,
    /// How many of `cards` are places (`PLACES`).
    places: usize,
    cards: HashMap<String, watch::Receiver<Card>>,
}

/// A card of the tip's block.
enum Card {
    Making,
    Made(Bytes),
    /// Its page failed to make one: it isn't tried again until the next block.
    Failed,
}

impl Cards {
    /// The browser at `binary` started, and answering, for the server bound to `bind` and `port`, its profile in
    /// `data_path`.
    pub(crate) async fn start(binary: PathBuf, data_path: &Path, bind: IpAddr, port: u16) -> Result<Arc<Self>, String> {
        let profile = data_path.join("card-browser");
        let browser = Browser::start(&binary, &profile).map_err(|error| format!("{}: {error}", binary.display()))?;
        let version = match timeout(Duration::from_secs(10), browser.send(None, "Browser.getVersion", json!({}))).await {
            Ok(version) => version?,
            Err(_) => {
                browser.kill();
                return Err(format!("{}: no answer on its DevTools pipe in 10 s", binary.display()));
            }
        };
        info!("Cards made on demand by {}", version["product"].as_str().unwrap_or("the card browser"));
        // (The server's own pages: the address it's bound to, or this machine's if it's bound to all.)
        let host = match bind {
            IpAddr::V4(ip) if ip.is_unspecified() => Ipv4Addr::LOCALHOST.into(),
            IpAddr::V6(ip) if ip.is_unspecified() => Ipv6Addr::LOCALHOST.into(),
            ip => ip,
        };
        Ok(Arc::new(Self {
            binary,
            profile,
            origin: format!("http://{}", SocketAddr::new(host, port)),
            running: Mutex::new(Running { browser, started: Instant::now(), failing: false }),
            drawing: Semaphore::new(AT_ONCE),
            made: Mutex::default(),
        }))
    }

    /// The card's routes.
    pub(crate) fn router(self: Arc<Self>, query: AsyncQuery) -> Router {
        Router::new().route(&format!("{CARD_ROUTE}/{{*page}}"), get(answer)).with_state((query, self))
    }

    /// The browser, started again if it has exited and `RESTART` has passed; none while it can't be.
    fn browser(&self) -> Option<Arc<Browser>> {
        let mut running = self.running.lock().unwrap();
        if running.browser.is_open() {
            return Some(running.browser.clone());
        }
        if running.started.elapsed() < RESTART {
            return None;
        }
        running.started = Instant::now();
        match Browser::start(&self.binary, &self.profile) {
            Ok(browser) => {
                running.browser = browser.clone();
                running.failing = false;
                Some(browser)
            }
            Err(error) => {
                if !running.failing {
                    warn!("Card browser didn't start again ({}: {error}): pages get their release cards", self.binary.display());
                }
                running.failing = true;
                None
            }
        }
    }

    /// The card of the page at `address` at the block `tip`, the tip's: made once, then kept (`Made`); none if it isn't
    /// made in `ANSWER`.
    async fn card(self: &Arc<Self>, address: &str, finish: String, place: bool, tip: String) -> Option<Bytes> {
        let mut card = {
            let mut made = self.made.lock().unwrap();
            if made.tip != tip {
                *made = Made { tip: tip.clone(), ..Made::default() };
            }
            match made.cards.get(address) {
                Some(card) => card.clone(),
                None if place && made.places >= PLACES => return None,
                None => {
                    let (sender, card) = watch::channel(Card::Making);
                    made.cards.insert(address.to_owned(), card.clone());
                    made.places += usize::from(place);
                    tokio::spawn(self.clone().make(address.to_owned(), finish, place, tip, sender));
                    card
                }
            }
        };
        let card = timeout(ANSWER, card.wait_for(|card| !matches!(card, Card::Making))).await.ok()?.ok()?;
        match &*card {
            Card::Made(jpeg) => Some(jpeg.clone()),
            Card::Making | Card::Failed => None,
        }
    }

    /// Makes a card (`Cards::card`), for its waiting requests, and keeps it while `KEPT` allows. A page that failed
    /// to make one is kept as `Failed`, said once; one not made for want of a turn or a browser is dropped, to be
    /// asked again.
    async fn make(self: Arc<Self>, address: String, finish: String, place: bool, tip: String, sender: watch::Sender<Card>) {
        let made: Result<Bytes, Option<String>> = async {
            let _drawing = timeout(QUEUE, self.drawing.acquire()).await.map_err(|_| None)?.map_err(|_| None)?;
            let browser = self.browser().ok_or(None)?;
            let url = format!("{}{address}", self.origin);
            match timeout(DRAWN, browser.card(&url, &finish)).await {
                Ok(Ok(jpeg)) => Ok(jpeg),
                // (A browser that exited has said so once.)
                Ok(Err(_)) if !browser.is_open() => Err(None),
                Ok(Err(error)) => Err(Some(error)),
                Err(_) => {
                    // (A page that never ends is its tab's, closed; a browser that answers nothing is stopped.)
                    browser.answers().await;
                    Err(Some(format!("not drawn in {} s", DRAWN.as_secs())))
                }
            }
        }
        .await;
        let mut kept = self.made.lock().unwrap();
        // (A block that has come since dropped this card's entry with the rest; an entry at this address now is the new
        // block's own, which a late card never touches.)
        let current = kept.tip == tip;
        let (card, forget) = match made {
            Ok(jpeg) if current && kept.bytes + jpeg.len() <= KEPT => {
                kept.bytes += jpeg.len();
                (Card::Made(jpeg), false)
            }
            Ok(jpeg) => (Card::Made(jpeg), true),
            Err(Some(error)) => {
                warn!("Card of {address}: {error}");
                (Card::Failed, false)
            }
            Err(None) => (Card::Failed, true),
        };
        if forget && current && kept.cards.remove(&address).is_some() {
            kept.places -= usize::from(place);
        }
        sender.send_replace(card);
    }
}

/// `/card/<address>`: the card of the page at that address (its path, then its own query if any), which its
/// `og:image` names, if it has one (`bitview_website::card`). Without the tip block's hash (`h=`, last in the query)
/// it's a redirect there, asked again each second, as the tip moves; at the tip's, the card, held for good (a page's
/// next block names another, and a block that replaces one at its height another still); at any other, a redirect to
/// the tip's. While no card can be made, its app's release card.
async fn answer(State((query, cards)): State<(AsyncQuery, Arc<Cards>)>, uri: Uri) -> Response<Body> {
    let path = uri.path().strip_prefix(CARD_ROUTE).unwrap_or_default();
    let (own, tip_asked) = match uri.query() {
        None => (None, None),
        Some(asked) => match asked.rsplit_once('&') {
            Some((own, last)) => match last.strip_prefix("h=") {
                Some(tip) => (Some(own), Some(tip)),
                None => (Some(asked), None),
            },
            None => match asked.strip_prefix("h=") {
                Some(tip) => (None, Some(tip)),
                None => (Some(asked), None),
            },
        },
    };
    let address = match own {
        Some(own) => format!("{path}?{own}"),
        None => path.to_owned(),
    };
    let Some(card) = bitview_website::card(&address) else {
        return Error::not_found("No page here has a card").into_response();
    };
    let Some(tip) = query.sync(|query| query.tip_block()).map(|(_, hash)| hash.to_string()) else {
        return redirect(&card.stock, CachePolicy::NoStore);
    };
    if tip_asked != Some(tip.as_str()) {
        let then = if own.is_some() { '&' } else { '?' };
        return redirect(&format!("{CARD_ROUTE}{address}{then}h={tip}"), CachePolicy::Revalidate);
    }
    match cards.card(&address, card.finish, card.place, tip).await {
        Some(jpeg) => {
            let mut response = Response::new(Body::from(jpeg));
            let headers = response.headers_mut();
            headers.insert(header::CONTENT_TYPE, HeaderValue::from_static("image/jpeg"));
            bitview_http::insert_cache_policy(headers, IMMUTABLE, IMMUTABLE);
            response
        }
        None => redirect(&card.stock, CachePolicy::NoStore),
    }
}

fn redirect(to: &str, policy: CachePolicy) -> Response<Body> {
    let mut response = Redirect::temporary(to).into_response();
    debug_assert_eq!(response.status(), StatusCode::TEMPORARY_REDIRECT);
    policy.apply(response.headers_mut());
    response
}

/// A browser driven over its DevTools pipe: each command's answer sent to its waiting request by a thread reading
/// the pipe, which notes when the browser exits.
struct Browser {
    to: Mutex<File>,
    waiting: Mutex<HashMap<u64, oneshot::Sender<Value>>>,
    next: AtomicU64,
    /// Its pid while it runs: taken by the reading thread when the pipe closes, before the child is waited for, so a
    /// pid held here isn't yet another process's (`kill`).
    pid: Mutex<Option<u32>>,
}

unsafe extern "C" {
    /// POSIX `dup2`, from the C library std links: the one call that places a pipe at the fd the browser reads.
    fn dup2(from: i32, to: i32) -> i32;
    /// POSIX `setpriority`: the browser, and every process it starts, runs at the lowest priority.
    fn setpriority(which: i32, who: u32, priority: i32) -> i32;
    /// POSIX `kill`.
    fn kill(pid: i32, signal: i32) -> i32;
}

/// `setpriority`'s `PRIO_PROCESS`, the same on macOS and Linux.
const PRIO_PROCESS: i32 = 0;
/// `kill`'s `SIGKILL`, the same on macOS and Linux.
const SIGKILL: i32 = 9;

impl Browser {
    fn start(binary: &Path, profile: &Path) -> io::Result<Arc<Self>> {
        // (A profile of its own, empty, each time: nothing an earlier run left.)
        if let Err(error) = std::fs::remove_dir_all(profile) && error.kind() != io::ErrorKind::NotFound {
            return Err(error);
        }
        let (commands, to) = io::pipe()?;
        let (from, events) = io::pipe()?;
        let (commands, events) = (OwnedFd::from(commands), OwnedFd::from(events));
        let fds = [commands.as_raw_fd(), events.as_raw_fd()];
        // (dup2 onto 3 and 4 would close one of them first: the server opens both long before.)
        if fds.iter().any(|fd| matches!(fd, 3 | 4)) {
            return Err(io::Error::other(format!("its pipes are at fds {fds:?}, where they go")));
        }
        let mut command = Command::new(binary);
        command
            .args([
                "--headless",
                "--remote-debugging-pipe",
                "--hide-scrollbars",
                "--no-first-run",
                "--disable-background-timer-throttling",
                "--disable-renderer-backgrounding",
                "--disable-backgrounding-occluded-windows",
                "about:blank",
            ])
            .arg(format!("--user-data-dir={}", profile.display()))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        // SAFETY: only dup2 and setpriority run between fork and exec, both async-signal-safe; the fds dup2 reads are
        // open until the spawn returns.
        unsafe {
            command.pre_exec(move || {
                // (Lowest priority: what a card costs, at most two at once from any address asked, never slows the
                // server's own work.)
                if dup2(fds[0], 3) < 0 || dup2(fds[1], 4) < 0 || setpriority(PRIO_PROCESS, 0, 19) < 0 {
                    return Err(io::Error::last_os_error());
                }
                Ok(())
            })
        };
        let child = command.spawn()?;
        // (Its pid, for whoever stops it by hand: it and its helpers, never one found by name.)
        info!("Card browser started: pid {}", child.id());
        drop((commands, events));
        let browser = Arc::new(Self {
            to: Mutex::new(File::from(OwnedFd::from(to))),
            waiting: Mutex::default(),
            next: AtomicU64::new(1),
            pid: Mutex::new(Some(child.id())),
        });
        let reader = browser.clone();
        thread::Builder::new()
            .name("card-browser".into())
            .spawn(move || reader.read(from, child))?;
        Ok(browser)
    }

    fn is_open(&self) -> bool {
        self.pid.lock().unwrap().is_some()
    }

    /// Stops it, if it still runs: its pipe closes, and the reading thread says it gone.
    fn kill(&self) {
        if let Some(pid) = *self.pid.lock().unwrap() {
            // SAFETY: a plain syscall; the pid is this browser's own, not yet waited for (see `pid`).
            unsafe { kill(pid as i32, SIGKILL) };
        }
    }

    /// Whether it answers a command in `ALIVE`; if not, it's stopped, to be started again at the next card.
    async fn answers(&self) -> bool {
        let answered = timeout(ALIVE, self.send(None, "Browser.getVersion", json!({}))).await.is_ok();
        if !answered {
            let pid = self.pid.lock().unwrap().unwrap_or_default();
            warn!("Card browser (pid {pid}) doesn't answer in {} s: stopped, to be started again", ALIVE.as_secs());
            self.kill();
        }
        answered
    }

    /// Each answer to its command, until the browser closes the pipe; then it's waited for and said gone.
    fn read(&self, from: PipeReader, mut child: Child) {
        let mut from = BufReader::new(from);
        let mut message = Vec::new();
        while from.read_until(0, &mut message).is_ok_and(|read| read > 0) {
            message.pop();
            if let Ok(answer) = serde_json::from_slice::<Value>(&message)
                && let Some(id) = answer["id"].as_u64()
                && let Some(waiting) = self.waiting.lock().unwrap().remove(&id)
            {
                _ = waiting.send(answer);
            }
            message.clear();
        }
        self.pid.lock().unwrap().take();
        self.waiting.lock().unwrap().clear();
        let status = child.wait().map_or_else(|error| error.to_string(), |status| status.to_string());
        warn!("Card browser exited ({status}): pages get their release cards until it's started again");
    }

    fn write(&self, id: u64, session: Option<&str>, method: &str, params: Value) -> Result<(), String> {
        let mut message = json!({ "id": id, "method": method, "params": params });
        if let Some(session) = session {
            message["sessionId"] = session.into();
        }
        let mut bytes = serde_json::to_vec(&message).map_err(|error| error.to_string())?;
        bytes.push(0);
        self.to.lock().unwrap().write_all(&bytes).map_err(|error| format!("{method}: {error}"))
    }

    /// A command's result, or its error.
    async fn send(&self, session: Option<&str>, method: &str, params: Value) -> Result<Value, String> {
        let id = self.next.fetch_add(1, Ordering::Relaxed);
        let (answer, answered) = oneshot::channel();
        self.waiting.lock().unwrap().insert(id, answer);
        let _waiting = Waiting(self, id);
        if !self.is_open() {
            return Err("the browser exited".into());
        }
        self.write(id, session, method, params)?;
        let mut answer = answered.await.map_err(|_| format!("{method}: the browser exited"))?;
        match answer.get("error") {
            Some(error) => Err(format!("{method}: {error}")),
            None => Ok(answer["result"].take()),
        }
    }

    /// An expression's value in the page, awaited.
    async fn eval(&self, session: &str, expression: &str) -> Result<Value, String> {
        let params = json!({ "expression": expression, "awaitPromise": true, "returnByValue": true });
        let mut result = self.send(Some(session), "Runtime.evaluate", params).await?;
        match result.get("exceptionDetails") {
            Some(error) => Err(error["exception"]["description"].as_str().unwrap_or("its script threw").to_owned()),
            None => Ok(result["result"]["value"].take()),
        }
    }

    /// The card of the page at `url`, in a tab of its own, as scripts/home.mjs shoots one: its screen at the card's
    /// size and density, in its theme with less motion, marked as a card, loaded and drawn, then finished by card.js
    /// (`finish`), which hands over a card the page draws itself.
    async fn card(&self, url: &str, finish: &str) -> Result<Bytes, String> {
        let recipe: &CardRecipe = bitview_website::card_recipe();
        let target = self.send(None, "Target.createTarget", json!({ "url": "about:blank" })).await?;
        let target = target["targetId"].as_str().ok_or("no tab")?.to_owned();
        // (Closed however the card ends, its answer not awaited.)
        let _tab = Tab(self, &target);
        let session = self.send(None, "Target.attachToTarget", json!({ "targetId": target, "flatten": true })).await?;
        let session = session["sessionId"].as_str().ok_or("no session")?;
        let on = Some(session);
        let (width, height) = (recipe.width, recipe.height);
        let metrics = json!({ "width": width, "height": height, "deviceScaleFactor": recipe.density, "mobile": false });
        self.send(on, "Emulation.setDeviceMetricsOverride", metrics).await?;
        self.send(on, "Emulation.setTimezoneOverride", json!({ "timezoneId": "UTC" })).await?;
        let media = [("prefers-color-scheme", recipe.theme.as_str()), ("prefers-reduced-motion", "reduce")];
        let features: Vec<Value> = media.iter().map(|(name, value)| json!({ "name": name, "value": value })).collect();
        self.send(on, "Emulation.setEmulatedMedia", json!({ "features": features })).await?;
        self.send(on, "Page.enable", json!({})).await?;
        self.send(on, "Page.addScriptToEvaluateOnNewDocument", json!({ "source": recipe.mark })).await?;
        let went = self.send(on, "Page.navigate", json!({ "url": url })).await?;
        if let Some(error) = went["errorText"].as_str() {
            return Err(format!("{url}: {error}"));
        }
        self.eval(session, LOADED_AND_DRAWN).await?;
        let finished = self.eval(session, finish).await?;
        if finished["own"] == false {
            return Err("its page's card style isn't on (no --card: own under [data-card])".into());
        }
        // (What home.mjs fails a release card for: a word cut, covered or too small.)
        if let Some(broken) = finished["broken"].as_array().filter(|broken| !broken.is_empty()) {
            return Err(format!("broken: {}", Value::Array(broken.clone())));
        }
        let jpeg = match finished["jpeg"].as_str() {
            Some(drawn) => drawn.strip_prefix("data:image/jpeg;base64,").ok_or("its own card isn't a JPEG")?.to_owned(),
            None => {
                let clip = json!({ "x": 0, "y": 0, "width": width, "height": height, "scale": 1.0 / f64::from(recipe.density) });
                let shot = json!({ "format": "jpeg", "quality": recipe.quality, "clip": clip });
                let mut shot = self.send(on, "Page.captureScreenshot", shot).await?;
                shot["data"].take().as_str().ok_or("no picture")?.to_owned()
            }
        };
        base64::engine::general_purpose::STANDARD
            .decode(jpeg)
            .map(Bytes::from)
            .map_err(|error| format!("its picture: {error}"))
    }
}

/// A command's place in `waiting`, taken out however its wait ends: answered (the reading thread has), not written, or
/// given up on.
struct Waiting<'a>(&'a Browser, u64);

impl Drop for Waiting<'_> {
    fn drop(&mut self) {
        self.0.waiting.lock().unwrap().remove(&self.1);
    }
}

/// A tab, closed when its card is done with it.
struct Tab<'a>(&'a Browser, &'a str);

impl Drop for Tab<'_> {
    fn drop(&mut self) {
        let id = self.0.next.fetch_add(1, Ordering::Relaxed);
        _ = self.0.write(id, None, "Target.closeTarget", json!({ "targetId": self.1 }));
    }
}
