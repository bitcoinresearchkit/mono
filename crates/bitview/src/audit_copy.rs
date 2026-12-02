//! A follower's copy of each new block's audit from the one server that records them: audits are
//! a server's own mempool observations, so only one recording keeps every server's answers the same.

use std::{
    cell::Cell,
    fs,
    io::{self, Read, Write},
    net::{TcpStream, ToSocketAddrs},
    path::PathBuf,
    sync::{
        Arc, Mutex,
        mpsc::{Receiver, RecvError, RecvTimeoutError, Sender, channel},
    },
    thread,
    time::{Duration, Instant},
};

use bitview_query::Query;
use brk_mempool::audit::AuditStore;
use brk_types::BlockHash;
use tracing::{info, warn};

const RETRY: Duration = Duration::from_secs(1);
/// One fetch, connection to last byte.
const TIMEOUT: Duration = Duration::from_secs(5);
/// Over the largest record (65,535 rows of each kind, about 2.4 MB) and its headers.
const CAP: usize = 4 << 20;

/// A new block, and the recorder to copy its audit from: none when this server recorded its own.
type Block = (BlockHash, Option<String>);

pub(crate) struct AuditCopier {
    /// The file naming the recorder's base URL, or empty on the recorder itself.
    from: Option<PathBuf>,
    blocks: Sender<Block>,
    warned_absent: Cell<bool>,
}

impl AuditCopier {
    pub(crate) fn spawn(from: Option<PathBuf>, store: Arc<Mutex<AuditStore>>, query: Query) -> Self {
        let (blocks, received) = channel();
        thread::spawn(move || {
            let mut next = received.recv();
            while let Ok((hash, url)) = next {
                next = match url {
                    Some(url) => copy(&store, &query, &received, hash, &url),
                    None => received.recv(),
                };
            }
        });
        Self { from, blocks, warned_absent: Cell::new(false) }
    }

    /// Whether block `hash`'s audit is the recorder's, not this server's: then it is queued to be
    /// copied. The file is read at each block, so the recorder can change without a restart; every
    /// block is sent, so a copy still retrying ends at the next one, whoever records it.
    pub(crate) fn copies(&self, hash: BlockHash) -> bool {
        let Some(path) = &self.from else { return false };
        let (url, copies) = match fs::read_to_string(path) {
            Ok(text) => {
                let url = Some(text.trim().to_owned()).filter(|url| !url.is_empty());
                let copies = url.is_some();
                (url, copies)
            }
            // Only the recorder's file is empty: an absent one means fleet failed to write it, and
            // recording our own would make a second recorder, so a miss, said once per run.
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                if !self.warned_absent.replace(true) {
                    warn!(path = %path.display(), "audit: auditfrom's file is absent: no audits recorded or copied until it is written");
                }
                (None, true)
            }
            // Recording our own could give this block two answers across the servers: a miss instead.
            Err(error) => {
                warn!(%error, path = %path.display(), "audit: block {hash} not copied: recorder unreadable");
                (None, true)
            }
        };
        self.blocks.send((hash, url)).expect("the audit copy thread outlives the daemon loop");
        copies
    }
}

/// Copies block `hash` from `url` unless it is already held (a restart's tip), retrying each second
/// until it arrives or the next block is sent, which is returned.
fn copy(store: &Mutex<AuditStore>, query: &Query, blocks: &Receiver<Block>, hash: BlockHash, url: &str) -> Result<Block, RecvError> {
    if matches!(query.audit_summary(hash), Ok(Some(_))) {
        return blocks.recv();
    }
    loop {
        let missing = match fetch(url, hash) {
            Ok(Some(record)) => {
                match store.lock().expect("audit store poisoned").commit_record(hash, &record) {
                    Ok((summary, true)) => {
                        query.add_audit(summary);
                        info!(%hash, %url, "Block audit copied");
                    }
                    Ok((_, false)) => {}
                    Err(error) => warn!(%error, "audit: block {hash} not copied from {url}"),
                }
                return blocks.recv();
            }
            Ok(None) => "not recorded yet".to_owned(),
            Err(error) => error.to_string(),
        };
        match blocks.recv_timeout(RETRY) {
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return Err(RecvError),
            Ok(next) => {
                warn!(error = %missing, "audit: block {hash} not copied from {url}");
                return Ok(next);
            }
        }
    }
}

/// One GET of the recorder's record of block `hash`: `None` while it has none (404). The recorder
/// is a server of the same fleet, reached over plain HTTP; HTTP/1.0 so the body comes unchunked.
fn fetch(url: &str, hash: BlockHash) -> io::Result<Option<Vec<u8>>> {
    let invalid = |what: String| io::Error::new(io::ErrorKind::InvalidData, what);
    let deadline = Instant::now() + TIMEOUT;
    let left = || {
        deadline.checked_duration_since(Instant::now()).filter(|left| !left.is_zero())
            .ok_or_else(|| io::Error::new(io::ErrorKind::TimedOut, format!("no answer within {TIMEOUT:?}")))
    };
    let host = url
        .strip_prefix("http://")
        .map(|rest| rest.trim_end_matches('/'))
        .filter(|host| !host.contains('/'))
        .ok_or_else(|| invalid(format!("the recorder {url} isn't an http://host[:port] base URL")))?;
    let addresses = if host.contains(':') { host.to_socket_addrs() } else { (host, 80).to_socket_addrs() }?;
    let mut failed = invalid(format!("{host} resolves to no address"));
    let mut stream = None;
    for address in addresses {
        match TcpStream::connect_timeout(&address, left()?) {
            Ok(connected) => { stream = Some(connected); break; }
            Err(error) => failed = error,
        }
    }
    let mut stream = stream.ok_or(failed)?;
    stream.set_write_timeout(Some(left()?))?;
    write!(stream, "GET /api/server/audit/{hash} HTTP/1.0\r\nHost: {host}\r\n\r\n")?;
    let mut response = Vec::new();
    let mut chunk = [0; 64 << 10];
    loop {
        stream.set_read_timeout(Some(left()?))?;
        match stream.read(&mut chunk)? {
            0 => break,
            read => response.extend_from_slice(&chunk[..read]),
        }
        if response.len() > CAP {
            return Err(invalid(format!("an answer over {CAP} bytes")));
        }
    }
    let split = response.windows(4).position(|w| w == b"\r\n\r\n")
        .ok_or_else(|| invalid("a response without a header end".into()))?;
    match response.strip_prefix(b"HTTP/1.").and_then(|rest| rest.get(2..5)) {
        Some(b"200") => Ok(Some(response.split_off(split + 4))),
        Some(b"404") => Ok(None),
        _ => Err(invalid(format!("answered {}", String::from_utf8_lossy(&response[..split.min(64)])))),
    }
}
