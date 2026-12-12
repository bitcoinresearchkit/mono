use std::time::Instant;

use axum::{
    body::Body,
    http::{Method, Request, Response, header::ETAG},
    middleware::Next,
};
use bitview_http::CachePolicy;
use brk_error::Updating;
use tracing::{error, info};

pub(crate) async fn respond(request: Request<Body>, next: Next) -> Response<Body> {
    let uri = request.uri().clone();
    let method = request.method().clone();
    let start = Instant::now();
    let mut response = next.run(request).await;
    let latency = start.elapsed();
    let status_code = response.status();
    let status = status_code.as_u16();

    // A client's mistake (4xx) is no fault of ours: at error, a client sending bad requests would use up the error
    // lines' per-second cap in the log file and drop the server's own faults.
    if let Some(at) = response.extensions().get::<Updating>() {
        let at = at.location();
        error!(%method, status, %uri, ?latency, %at);
    } else if status_code.is_server_error() {
        error!(%method, status, %uri, ?latency);
    } else {
        info!(%method, status, %uri, ?latency);
    }

    response.headers_mut().insert(
        "X-Response-Time",
        format!("{}us", latency.as_micros()).parse().unwrap(),
    );
    if method == Method::POST {
        CachePolicy::NoStore.apply(response.headers_mut());
        response.headers_mut().remove(ETAG);
    }
    response
}
