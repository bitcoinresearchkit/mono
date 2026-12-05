//! Fills this server's gaps in block audits from other Bitview servers. Each server records its
//! own audits and misses a few (it was restarting, or its view of the mempool was stale); this
//! writes every audit a peer holds and this server lacks, for blocks both chains share, into
//! `<bitviewdir>/mempool/audit-imports/`, which bitviewd takes once it is idle. One run, then it
//! exits: run it again (hourly, say) to keep up.

use std::{
    env,
    error::Error,
    fmt::Display,
    fs, io,
    path::Path,
    process::ExitCode,
};

use bitview_client::{BitviewClient, Height};
use lexopt::{
    Arg::{Long, Short, Value},
    Parser, ValueExt,
};

const USAGE: &str = "usage: bitviewd-sync [--bitviewdir DIR] [--server URL] PEER_URL...
    --bitviewdir DIR  bitviewd's data directory (default ~/.bitview)
    --server URL      bitviewd's own API (default http://localhost:3110)";

// The client's, io's and lexopt's errors are only printed: one boxed type carries them all.
type Result<T> = std::result::Result<T, Box<dyn Error>>;

fn main() -> ExitCode {
    match run() {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::FAILURE,
        Err(error) => {
            eprintln!("bitviewd-sync: {error}");
            ExitCode::FAILURE
        }
    }
}

/// Whether every peer was synced.
fn run() -> Result<bool> {
    let mut dir = env::home_dir().map(|home| home.join(".bitview"));
    let mut server = "http://localhost:3110".to_owned();
    let mut peers = Vec::new();
    let mut parser = Parser::from_env();
    while let Some(arg) = parser.next()? {
        match arg {
            Long("bitviewdir") => dir = Some(parser.value()?.into()),
            Long("server") => server = parser.value()?.string()?,
            Value(peer) => peers.push(peer.string()?),
            Short('h') | Long("help") => {
                println!("{USAGE}");
                return Ok(true);
            }
            _ => return Err(arg.unexpected().into()),
        }
    }
    let dir = dir.ok_or("no home directory for ~/.bitview: set --bitviewdir")?;
    if peers.is_empty() {
        return Err(USAGE.into());
    }
    // Only the last folder is made: a wrong --bitviewdir fails here rather than fill one no server reads.
    let imports = dir.join("mempool/audit-imports");
    if let Err(error) = fs::create_dir(&imports)
        && error.kind() != io::ErrorKind::AlreadyExists
    {
        return Err(format!("{}: {error}", imports.display()).into());
    }
    let local = Server::new(server);
    let tip = local.named("/api/blocks/tip/height", local.api.get_block_tip_height())?;
    let ours = local.named("/api/server/audits", local.api.get_audited_heights())?;
    let mut synced = true;
    for peer in peers.into_iter().map(Server::new) {
        match sync(&local, tip, &ours, &peer, &imports) {
            Ok(written) => println!("{}: {written} audits written", peer.url),
            Err(error) => {
                eprintln!("bitviewd-sync: {error}");
                synced = false;
            }
        }
    }
    Ok(synced)
}

/// A server's API, and its URL, which names each request of it that fails.
struct Server {
    url: String,
    api: BitviewClient,
}

impl Server {
    fn new(url: String) -> Self {
        Self { api: BitviewClient::new(url.as_str()), url }
    }

    /// `answer` to the request for `path`, its error naming it.
    fn named<T>(&self, path: impl Display, answer: bitview_client::Result<T>) -> Result<T> {
        answer.map_err(|error| format!("{}{path}: {error}", self.url).into())
    }
}

/// Writes into `imports` each audit `peer` holds of a block of `local`'s chain at a height
/// through `tip` (`local`'s) missing from `ours` (`local`'s audited heights, as
/// [`BitviewClient::get_audited_heights`] gives them). Returns how many it wrote.
fn sync(local: &Server, tip: Height, ours: &[(Height, Height)], peer: &Server, imports: &Path) -> Result<usize> {
    let held = |height: Height| {
        let at = ours.partition_point(|&(_, last)| last < height);
        ours.get(at).is_some_and(|&(first, _)| first <= height)
    };
    let theirs = peer.named("/api/server/audits", peer.api.get_audited_heights())?;
    let missing = theirs.into_iter()
        .flat_map(|(first, last)| u32::from(first)..=u32::from(last.min(tip)))
        .map(Height::from)
        .filter(|height| !held(*height));
    let mut written = 0;
    for height in missing {
        let hash = local.named(format_args!("/api/block-height/{height}"), local.api.get_block_hash_by_height(height))?;
        let name = hash.to_string();
        // Already waiting, from an earlier peer or run.
        if imports.join(&name).try_exists()? {
            continue;
        }
        let record = match peer.api.get_block_audit_record(hash) {
            // The peer's block at this height is another one.
            Err(error) if error.status == Some(404) => continue,
            record => peer.named(format_args!("/api/server/audit/{name}"), record)?,
        };
        write(imports, &name, &record)?;
        written += 1;
    }
    Ok(written)
}

/// Writes `bytes` into `dir` as `name`, under a dotted name, which bitviewd leaves alone, until
/// whole; on failure, nothing is left.
fn write(dir: &Path, name: &str, bytes: &[u8]) -> Result<()> {
    let temp = dir.join(format!(".{name}"));
    fs::write(&temp, bytes).and_then(|()| fs::rename(&temp, dir.join(name))).map_err(|error| {
        let _ = fs::remove_file(&temp);
        format!("{}: {error}", temp.display()).into()
    })
}
