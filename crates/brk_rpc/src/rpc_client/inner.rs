use std::{
    result::Result as StdResult,
    sync::atomic::{AtomicU64, Ordering},
    thread::sleep,
    time::Duration,
};

use brk_error::{Error, Result, RpcError};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{
    from_str,
    value::{RawValue, to_raw_value},
};
use tracing::{debug, info, warn};

use super::{
    http::{Http, HttpError},
    rpc_call::RpcCall,
    wire::{CallError, Request, Response, in_request_order},
};
use crate::Auth;

/// Retries of a blocking single call before it gives up: about 11.6 days at one per second.
const MAX_RETRIES: usize = 1_000_000;
const RETRY_DELAY: Duration = Duration::from_secs(1);

#[derive(Debug)]
pub struct ClientInner {
    /// Kept for [`super::Client::asynchronous`].
    #[cfg(feature = "async")]
    pub url: String,
    #[cfg(feature = "async")]
    pub auth: Auth,
    http: Http,
    /// The next request's id.
    next_id: AtomicU64,
}

impl ClientInner {
    pub fn new(url: &str, auth: Auth) -> Result<Self> {
        Ok(Self {
            http: Http::new(url, &auth)?,
            next_id: AtomicU64::new(1),
            #[cfg(feature = "async")]
            url: url.to_string(),
            #[cfg(feature = "async")]
            auth,
        })
    }

    fn request<'a>(&self, method: &'a str, params: &'a RawValue) -> Request<'a> {
        Request {
            method,
            params,
            id: self.next_id.fetch_add(1, Ordering::Relaxed),
            jsonrpc: "2.0",
        }
    }

    /// One call, answered once.
    fn call<T: DeserializeOwned>(&self, method: &str, params: &RawValue) -> StdResult<T, CallError> {
        let request = self.request(method, params);
        self.http.post::<Response>(&request)?.answering(&request)
    }

    pub fn call_with_retry<T, P>(&self, method: &str, args: &P) -> Result<T>
    where
        T: for<'de> Deserialize<'de>,
        P: Serialize + ?Sized,
    {
        let raw = to_raw_value(args).map_err(Error::from)?;

        for attempt in 0..=MAX_RETRIES {
            if attempt > 0 {
                debug!("Retrying Bitcoin Core RPC {method} (attempt {attempt}/{MAX_RETRIES})");
                sleep(RETRY_DELAY);
            }

            match self.call(method, &raw) {
                Ok(value) => {
                    if attempt > 0 {
                        info!("Bitcoin Core RPC {method} succeeded after {attempt} retries");
                    }
                    return Ok(value);
                }
                Err(e) if is_retriable(&e) => {
                    if attempt == 0 {
                        warn!("Bitcoin Core RPC {method} failed: {e}; retrying");
                    }
                }
                Err(e) => return Err(e.into()),
            }
        }

        warn!(
            "Bitcoin Core RPC {method} failed after {} attempts",
            MAX_RETRIES + 1
        );
        Err(retries_exhausted())
    }

    /// One batch round-trip, responses in request order, retried as single calls are (lost
    /// connections, the node's warm-up): every batch only reads. Callers decide batch sizing and
    /// per-item failure semantics.
    fn send_batch<'a>(
        &self,
        label: &str,
        calls: impl IntoIterator<Item = (&'a str, &'a RawValue)>,
    ) -> Result<Vec<Option<Response>>> {
        let requests: Vec<Request> = calls
            .into_iter()
            .map(|(method, params)| self.request(method, params))
            .collect();
        debug_assert!(!requests.is_empty(), "an empty batch asks the node nothing");
        for attempt in 0..=MAX_RETRIES {
            if attempt > 0 {
                debug!("Retrying Bitcoin Core RPC batch {label} (attempt {attempt}/{MAX_RETRIES})");
                sleep(RETRY_DELAY);
            }
            match self
                .http
                .post(&requests)
                .and_then(|responses| in_request_order(&requests, responses))
            {
                // A warming-up node answers every item with its warm-up error. Preserve
                // independently valid items when just one method is unavailable; the caller
                // owns each item's retry/fallback policy (notably stale priority metadata).
                Ok(responses) if !responses.is_empty()
                    && responses.iter().all(|response| response.as_ref().is_some_and(in_warmup)) => {
                    if attempt == 0 {
                        warn!("Bitcoin Core RPC batch {label}: the node is warming up; retrying");
                    }
                }
                Ok(responses) => {
                    if attempt > 0 {
                        info!("Bitcoin Core RPC batch {label} succeeded after {attempt} retries");
                    }
                    return Ok(responses);
                }
                Err(e) if is_retriable(&e) => {
                    if attempt == 0 {
                        warn!("Bitcoin Core RPC batch {label} failed: {e}; retrying");
                    }
                }
                Err(e) => return Err(e.into()),
            }
        }
        warn!(
            "Bitcoin Core RPC batch {label} failed after {} attempts",
            MAX_RETRIES + 1
        );
        Err(retries_exhausted())
    }

    fn serialize_args<P: Serialize>(
        batch_args: impl IntoIterator<Item = P>,
    ) -> Result<Vec<Box<RawValue>>> {
        batch_args
            .into_iter()
            .map(|args| to_raw_value(&args).map_err(Error::from))
            .collect()
    }

    /// Send a batch of calls sharing `method`, one set of args per request.
    /// Any failed item fails the whole batch.
    pub fn call_batch<T, P>(
        &self,
        method: &str,
        batch_args: impl IntoIterator<Item = P>,
    ) -> Result<Vec<T>>
    where
        T: for<'de> Deserialize<'de>,
        P: Serialize,
    {
        let params = Self::serialize_args(batch_args)?;
        self.send_batch(method, params.iter().map(|p| (method, &**p)))?
            .into_iter()
            .map(|response| {
                raw_result(response)
                    .and_then(|raw| Ok(from_str(raw.get())?))
                    .map_err(|e| Error::Parse(format!("batch {method} result: {e}")))
            })
            .collect()
    }

    /// Like `call_batch`, but each item's raw result or RPC error (callers match on its code)
    /// comes back on its own; only a failed round trip fails the outer `Result`.
    pub fn call_batch_raw<P: Serialize>(
        &self,
        method: &str,
        batch_args: impl IntoIterator<Item = P>,
    ) -> Result<Vec<Result<Box<RawValue>>>> {
        let params = Self::serialize_args(batch_args)?;
        Ok(self
            .send_batch(method, params.iter().map(|p| (method, &**p)))?
            .into_iter()
            .map(raw_result)
            .collect())
    }

    /// Mixed-method batch: each `(method, args)` pair becomes one request
    /// in a single round-trip. Each result is independently parsed by the
    /// caller using its own `T`. Outer `Result` fails on transport errors;
    /// inner `Result`s fail on per-item RPC errors.
    pub fn call_mixed_batch(&self, calls: &[RpcCall]) -> Result<Vec<Result<Box<RawValue>>>> {
        Ok(self
            .send_batch(
                "mixed",
                calls.iter().map(|call| (call.method, &*call.params)),
            )?
            .into_iter()
            .map(raw_result)
            .collect())
    }
}

/// Moves one batch item's result out of its response: the raw JSON is neither parsed nor copied.
fn raw_result(response: Option<Response>) -> Result<Box<RawValue>> {
    let response = response.ok_or(Error::Internal("Missing response in JSON-RPC batch"))?;
    match response.error {
        Some(error) => Err(Error::Rpc(error)),
        None => Ok(response.result.unwrap_or_else(|| RawValue::NULL.to_owned())),
    }
}

/// RPC_IN_WARMUP: the node is still loading.
fn in_warmup(response: &Response) -> bool {
    response
        .error
        .as_ref()
        .is_some_and(|error| error.code == -28)
}

fn retries_exhausted() -> Error {
    Error::Rpc(RpcError {
        code: -1,
        message: "Max retries exceeded".to_string(),
        data: None,
    })
}

/// Lost connections, server errors and the node's warm-up answers. Client errors (401, 403 from
/// `rpcallowip` or `rpcwhitelist`, 404 for a wrong path) don't change on their own, except a
/// proxy's timeout and rate limit (408, 429).
fn is_retriable(error: &CallError) -> bool {
    match error {
        CallError::Node(error) => error.code == -28,
        CallError::Http(HttpError::Status(408 | 429)) => true,
        CallError::Http(HttpError::Status(code)) => !(400..500).contains(code),
        CallError::Http(HttpError::Malformed(_) | HttpError::Io(_)) => true,
        CallError::Http(HttpError::Cookie(_)) | CallError::Answer(_) => false,
    }
}
