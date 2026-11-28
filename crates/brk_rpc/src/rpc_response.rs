use brk_error::{Error, Result};
use serde::de::DeserializeOwned;
use serde_json::from_slice;

use crate::rpc_client::wire::Response;

pub const MAX_RESPONSE_BYTES: usize = 64 * 1024;

/// Decode one bounded request/response exchange with our fixed request id.
pub fn decode<T: DeserializeOwned>(success: bool, bytes: &[u8]) -> Result<T> {
    let response: Response = from_slice(bytes)?;
    if response.id != 1 || !response.is_version_2() {
        return Err(Error::Internal("invalid node RPC response identity"));
    }
    let result = response.into_result()?;
    if !success {
        return Err(Error::Internal("node RPC HTTP error"));
    }
    Ok(result)
}
