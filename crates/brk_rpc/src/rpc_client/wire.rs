//! JSON-RPC's messages as Bitcoin Core reads and answers them, and why a call failed.

use std::fmt;

use brk_error::{Error, RpcError};
use rapidhash::RapidHashMap;
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Value, from_str, from_value, value::RawValue};

use super::http::HttpError;

/// Fields serialize in this order.
#[derive(Serialize)]
pub struct Request<'a> {
    pub method: &'a str,
    pub params: &'a RawValue,
    pub id: u64,
    pub jsonrpc: &'static str,
}

#[derive(Deserialize)]
pub struct Response {
    pub result: Option<Box<RawValue>>,
    pub error: Option<RpcError>,
    pub id: Value,
    jsonrpc: Option<String>,
}

impl Response {
    /// A response may leave its version out, but not name another.
    pub fn is_version_2(&self) -> bool {
        self.jsonrpc.as_deref().is_none_or(|version| version == "2.0")
    }

    /// The node's error if it answered one, else its result, `null` when it holds none.
    pub fn into_result<T: DeserializeOwned>(self) -> Result<T, CallError> {
        if let Some(error) = self.error {
            return Err(CallError::Node(error));
        }
        Ok(match self.result {
            Some(raw) => from_str(raw.get()),
            None => from_value(Value::Null),
        }?)
    }

    /// The result of a single call, from the response to `request`.
    pub fn answering<T: DeserializeOwned>(self, request: &Request) -> Result<T, CallError> {
        if !self.is_version_2() {
            return Err(CallError::Answer("`jsonrpc` field set to non-\"2.0\"".into()));
        }
        if self.id != request.id {
            let message = "nonce of response did not match nonce of request";
            return Err(CallError::Answer(message.into()));
        }
        self.into_result()
    }
}

/// A batch's responses in request order, `None` for a request left unanswered. A response that
/// answers no request, or one answered already, fails the batch.
pub fn in_request_order(
    requests: &[Request],
    responses: Vec<Response>,
) -> Result<Vec<Option<Response>>, CallError> {
    if responses.len() > requests.len() {
        return Err(CallError::Answer("too many responses returned in batch".into()));
    }
    // Ours are numbers. Any other id answers no request: keyed by its text, a repeat still shows.
    let key = |id: &Value| id.as_u64().ok_or_else(|| id.to_string());
    let mut by_id = RapidHashMap::with_capacity_and_hasher(responses.len(), Default::default());
    for response in responses {
        if let Some(earlier) = by_id.insert(key(&response.id), response) {
            let message = format!("duplicate RPC batch response ID: {}", earlier.id);
            return Err(CallError::Answer(message));
        }
    }
    let ordered = requests.iter().map(|request| by_id.remove(&Ok(request.id))).collect();
    if let Some(stray) = by_id.values().next() {
        let message = format!("wrong RPC batch response ID: {}", stray.id);
        return Err(CallError::Answer(message));
    }
    Ok(ordered)
}

/// Why a call failed.
pub enum CallError {
    /// The node answered with an error.
    Node(RpcError),
    /// The exchange failed below JSON-RPC.
    Http(HttpError),
    /// JSON that doesn't read (or write), or a response that doesn't match its request: the
    /// whole message.
    Answer(String),
}

impl fmt::Display for CallError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Self::Node(error) => error.fmt(f),
            Self::Http(error) => write!(f, "transport error: {error}"),
            Self::Answer(message) => f.write_str(message),
        }
    }
}

impl From<HttpError> for CallError {
    fn from(error: HttpError) -> Self {
        Self::Http(error)
    }
}

impl From<serde_json::Error> for CallError {
    fn from(error: serde_json::Error) -> Self {
        Self::Answer(format!("JSON decode error: {error}"))
    }
}

/// Names what callers act on: the node's error, its refusal of the request itself (credentials,
/// `rpcallowip`) and an unreadable cookie.
impl From<CallError> for Error {
    fn from(error: CallError) -> Self {
        match error {
            CallError::Node(error) => Self::Rpc(error),
            CallError::Http(HttpError::Status(401)) => Self::RpcAuthFailed,
            CallError::Http(HttpError::Status(403)) => Self::RpcForbidden,
            CallError::Http(HttpError::Cookie(error)) => Self::IO(error),
            error => Self::RpcFailed(error.to_string()),
        }
    }
}
