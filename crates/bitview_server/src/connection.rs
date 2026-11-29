//! How connections are served, and what closes one that stops moving: a request's head that doesn't
//! arrive within [`HEAD_TIMEOUT`], or a write that takes no byte for [`SEND_STALL`]. A request's
//! body is bounded by its route.

use std::{
    future::Future,
    io::{self, IoSlice},
    pin::Pin,
    task::{Context, Poll},
    time::Duration,
};

use axum::{Router, serve::Listener};
use hyper::server::conn::http1;
use hyper_util::{
    rt::{TokioIo, TokioTimer},
    service::TowerToHyperService,
};
use tokio::{
    io::{AsyncRead, AsyncWrite, ReadBuf},
    net::{TcpListener, TcpStream},
    time::{Instant, Sleep, sleep},
};

/// How long a connection may take to send its next request's head (request line and headers), from
/// its accept or from the last answer's last byte being written: one limit on a silent client, a slow
/// head and an idle keep-alive connection. Longer than common proxies keep their own idle connections
/// to a server (cloudflared 90 s, Caddy 2 min), so they close first and send no request on a
/// connection closing here.
const HEAD_TIMEOUT: Duration = Duration::from_secs(150);

/// How long a write may make no progress. A client that stops reading would otherwise hold its
/// response, and the admission a large one keeps until sent, for as long as it likes. It's enforced
/// on the socket: while one is blocked, no one polls the response's body.
///
/// Any progress starts it over, but a slow reader's socket takes nothing for a while too: its kernel
/// keeps the window shut until the reader has emptied a large part of its buffer, so a stall lasts
/// about that part divided by the read rate (32 s at 16 KiB/s on macOS, over loopback). The limit
/// therefore picks the slowest reader kept: 15 s kept 64 KiB/s but cut about half the downloads of
/// a 4 MB block at 16 KiB/s, which this one keeps. `TCP_NOTSENT_LOWAT` didn't shorten the stall,
/// and more downloads were cut with it. The price: a client that reads nothing holds its admission
/// this long past the last byte it takes (50 to 55 s after its request on macOS), beyond
/// `REQUEST_TIMEOUT`, so while such clients hold a whole budget (some have only 2 permits),
/// requests needing it answer 504.
const SEND_STALL: Duration = Duration::from_secs(45);

/// Serves `app` over HTTP/1 on every connection `listener` accepts, for as long as it runs.
/// (`axum::serve` gives hyper no timer, without which hyper times nothing.)
pub async fn serve(mut listener: TcpListener, app: Router) -> ! {
    let mut http = http1::Builder::new();
    http.timer(TokioTimer::new())
        .header_read_timeout(HEAD_TIMEOUT);
    // Turned into routes here, once, not on each request.
    let app: Router = app.with_state(());
    loop {
        // axum's accept: a failure is logged and retried, after a second when out of files.
        let (stream, _) = Listener::accept(&mut listener).await;
        let connection = http.serve_connection(
            TokioIo::new(StallLimited::new(stream)),
            TowerToHyperService::new(app.clone()),
        );
        // It fails only by its client: gone, too slow, or not speaking HTTP/1.
        tokio::spawn(connection);
    }
}

/// A stream whose writes are limited by [`SEND_STALL`].
struct StallLimited {
    stream: TcpStream,
    stall: Pin<Box<Sleep>>,
    stalled: bool,
}

impl StallLimited {
    fn new(stream: TcpStream) -> Self {
        Self {
            stream,
            stall: Box::pin(sleep(SEND_STALL)),
            stalled: false,
        }
    }

    /// A write's outcome: if pending, an error once it has been for the whole limit.
    fn limit(
        &mut self,
        cx: &mut Context<'_>,
        write: Poll<io::Result<usize>>,
    ) -> Poll<io::Result<usize>> {
        if write.is_ready() {
            self.stalled = false;
            return write;
        }
        if !self.stalled {
            self.stalled = true;
            self.stall.as_mut().reset(Instant::now() + SEND_STALL);
        }
        self.stall
            .as_mut()
            .poll(cx)
            .map(|()| Err(io::ErrorKind::TimedOut.into()))
    }
}

impl AsyncRead for StallLimited {
    fn poll_read(
        self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &mut ReadBuf<'_>,
    ) -> Poll<io::Result<()>> {
        Pin::new(&mut self.get_mut().stream).poll_read(cx, buf)
    }
}

impl AsyncWrite for StallLimited {
    fn poll_write(
        self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &[u8],
    ) -> Poll<io::Result<usize>> {
        let this = self.get_mut();
        let write = Pin::new(&mut this.stream).poll_write(cx, buf);
        this.limit(cx, write)
    }

    fn poll_write_vectored(
        self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        bufs: &[IoSlice<'_>],
    ) -> Poll<io::Result<usize>> {
        let this = self.get_mut();
        let write = Pin::new(&mut this.stream).poll_write_vectored(cx, bufs);
        this.limit(cx, write)
    }

    fn is_write_vectored(&self) -> bool {
        self.stream.is_write_vectored()
    }

    fn poll_flush(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        Pin::new(&mut self.get_mut().stream).poll_flush(cx)
    }

    fn poll_shutdown(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        Pin::new(&mut self.get_mut().stream).poll_shutdown(cx)
    }
}
