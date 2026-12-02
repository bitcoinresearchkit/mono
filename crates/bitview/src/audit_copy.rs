//! A follower's copy of each new block's audit from the one server that records them: audits are
//! a server's own mempool observations, so only one recording keeps every server's answers the same.

use std::{
    fs,
    io::{self, Read, Write},
    net::{TcpStream, ToSocketAddrs},
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex,
        mpsc::{Receiver, RecvError, RecvTimeoutError, Sender, channel},
    },
    thread,
    time::Duration,
};

use bitview_query::Query;
use brk_mempool::audit::AuditStore;
use brk_types::BlockHash;
use tracing::{info, warn};

const RETRY: Duration = Duration::from_secs(1);
const TIMEOUT: Duration = Duration::from_secs(5);

/// A new block, and the recorder to copy its audit from: none when this server recorded its own.
type Block = (BlockHash, Option<String>);

pub(crate) struct AuditCopier {
    /// The file naming the recorder's base URL; absent or empty when this server records its own.
    from: Option<PathBuf>,
    blocks: Sender<Block>,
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
        Self { from, blocks }
    }

    /// Whether block `hash`'s audit is the recorder's, not this server's: then it is queued to be
    /// copied. The file is read at each block, so the recorder can change without a restart; every
    /// block is sent, so a copy still retrying ends at the next one, whoever records it.
    pub(crate) fn copies(&self, hash: BlockHash) -> bool {
        let Some(path) = &self.from else { return false };
        let url = recorder(path);
        if let Err(error) = &url {
            warn!(%error, path = %path.display(), "audit: block {hash} not copied: recorder unreadable");
        }
        // Unreadable, recording our own could give this block two answers across the servers: a miss instead.
        let copies = !matches!(url, Ok(None));
        self.blocks.send((hash, url.ok().flatten())).expect("the audit copy thread outlives the daemon loop");
        copies
    }
}

fn recorder(path: &Path) -> io::Result<Option<String>> {
    match fs::read_to_string(path) {
        Ok(text) => Ok(Some(text.trim().to_owned()).filter(|url| !url.is_empty())),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

/// Copies block `hash` from `url`, retrying each second until it arrives or the next block is sent,
/// which is returned.
fn copy(store: &Mutex<AuditStore>, query: &Query, blocks: &Receiver<Block>, hash: BlockHash, url: &str) -> Result<Block, RecvError> {
    loop {
        let missing = match fetch(url, hash) {
            Ok(Some(record)) => {
                match store.lock().expect("audit store poisoned").commit_record(hash, &record) {
                    Ok((summary, _)) => {
                        query.add_audit(summary);
                        info!(%hash, %url, "Block audit copied");
                    }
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
    let host = url
        .strip_prefix("http://")
        .map(|rest| rest.trim_end_matches('/'))
        .filter(|host| !host.contains('/'))
        .ok_or_else(|| invalid(format!("the recorder {url} isn't an http://host[:port] base URL")))?;
    let address = if host.contains(':') { host.to_socket_addrs() } else { (host, 80).to_socket_addrs() }?
        .next()
        .ok_or_else(|| invalid(format!("{host} resolves to no address")))?;
    let mut stream = TcpStream::connect_timeout(&address, TIMEOUT)?;
    stream.set_read_timeout(Some(TIMEOUT))?;
    stream.set_write_timeout(Some(TIMEOUT))?;
    write!(stream, "GET /api/server/audit/{hash} HTTP/1.0\r\nHost: {host}\r\n\r\n")?;
    let mut response = Vec::new();
    stream.read_to_end(&mut response)?;
    let split = response.windows(4).position(|w| w == b"\r\n\r\n")
        .ok_or_else(|| invalid("a response without a header end".into()))?;
    match response.get(9..12) {
        Some(b"200") => Ok(Some(response.split_off(split + 4))),
        Some(b"404") => Ok(None),
        _ => Err(invalid(format!("answered {}", String::from_utf8_lossy(&response[..split.min(64)])))),
    }
}
