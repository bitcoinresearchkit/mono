#![doc = include_str!("../README.md")]

#[cfg(feature = "bitcoin")]
use bitcoin::consensus::encode::Error as EncodeError;
#[cfg(feature = "bitcoin")]
use bitcoin::consensus::encode::FromHexError;
#[cfg(feature = "bitcoin")]
use bitcoin::hex::HexToArrayError;
#[cfg(feature = "fjall")]
use fjall::Error as FjallError;
#[cfg(feature = "jiff")]
use jiff::Error as JiffError;
#[cfg(feature = "rpc")]
use serde::Deserialize;
#[cfg(feature = "serde_json")]
use serde_json::Error as SerdeJsonError;
#[cfg(feature = "rpc")]
use serde_json::value::RawValue;
#[cfg(feature = "rpc")]
use std::fmt;
use std::{borrow::Cow, io, panic::Location, path::{Path, PathBuf}, result::Result as StdResult};

use thiserror::Error;

#[cfg(feature = "tokio")]
use tokio::task::JoinError;
#[cfg(feature = "vecdb")]
use vecdb::Error as VecdbError;
#[cfg(feature = "vecdb")]
use vecdb::RawDBError;

pub type Result<T> = StdResult<T, Error>;

/// In plugin code, a missing value fails the computation with an internal error instead of a
/// panic, which aborts the process (`panic = "abort"`).
pub trait OptionData<T> {
    fn data(self) -> Result<T>;
}

impl<T> OptionData<T> for Option<T> {
    #[inline]
    fn data(self) -> Result<T> {
        self.ok_or(Error::Internal("data unavailable"))
    }
}

/// The error object of a node's JSON-RPC answer.
#[cfg(feature = "rpc")]
#[derive(Debug, Deserialize)]
pub struct RpcError {
    pub code: i32,
    pub message: String,
    pub data: Option<Box<RawValue>>,
}

#[cfg(feature = "rpc")]
impl fmt::Display for RpcError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "RPC error response: {self:?}")
    }
}

/// Where a read found the state updating (a 503): the guard that answered so, logged beside the
/// request. Made only by [`Updating::here`], so every such error names its site.
#[derive(Debug, Clone, Copy)]
pub struct Updating(&'static Location<'static>);

impl Updating {
    /// The caller's location. Call it (or an error's `updating`) directly, or from a closure:
    /// passed as a function (`ok_or_else(Error::updating)`), it reports a location in `core`.
    #[track_caller]
    #[inline]
    pub fn here() -> Self {
        Self(Location::caller())
    }

    pub fn location(self) -> &'static Location<'static> {
        self.0
    }
}

#[derive(Debug, Error)]
pub enum Error {
    #[error(transparent)]
    IO(#[from] io::Error),

    #[error("opening storage at {path}: {source}{}", if .source.is_lock_error() || .source.is_data_error() {
        ""
    } else {
        ". This error does not trigger a rebuild. Check permissions and disk health, then restart"
    })]
    OpeningStorage {
        path: PathBuf,
        source: Box<Error>,
    },

    /// What was running when `source` stopped it (a plugin's compute, a commit).
    #[error("{what}: {source}")]
    Context {
        what: Cow<'static, str>,
        source: Box<Error>,
    },

    /// The node answered an RPC call with an error.
    #[cfg(feature = "rpc")]
    #[error("{0}")]
    Rpc(RpcError),

    /// An RPC call that failed otherwise: in transport, or on an answer that doesn't read or
    /// doesn't match its request.
    #[cfg(feature = "rpc")]
    #[error("{0}")]
    RpcFailed(String),

    #[cfg(feature = "jiff")]
    #[error(transparent)]
    Jiff(#[from] JiffError),

    #[cfg(feature = "fjall")]
    #[error(transparent)]
    Fjall(#[from] FjallError),

    #[cfg(feature = "vecdb")]
    #[error(transparent)]
    VecDB(#[from] VecdbError),

    #[cfg(feature = "bitcoin")]
    #[error(transparent)]
    BitcoinConsensusEncode(#[from] EncodeError),

    #[cfg(feature = "bitcoin")]
    #[error(transparent)]
    BitcoinHexError(#[from] FromHexError),

    #[cfg(feature = "bitcoin")]
    #[error(transparent)]
    BitcoinHexToArrayError(#[from] HexToArrayError),

    #[cfg(feature = "serde_json")]
    #[error(transparent)]
    SerdeJSON(#[from] SerdeJsonError),

    #[cfg(feature = "tokio")]
    #[error(transparent)]
    TokioJoin(#[from] JoinError),

    #[error("Wrong length, expected: {expected}, received: {received}")]
    WrongLength { expected: usize, received: usize },

    #[error("Wrong address type")]
    WrongAddrType,

    #[error("Date is outside the supported index range")]
    UnindexableDate,

    #[error("Invalid address")]
    InvalidAddress,

    #[error("Invalid network")]
    InvalidNetwork,

    #[error("State is updating")]
    StateUpdating(Updating),

    #[error("Unsupported type ({0})")]
    UnsupportedType(String),

    #[error("{0}")]
    NotFound(String),

    #[error("{0}")]
    OutOfRange(Cow<'static, str>),

    #[error("{0}")]
    Parse(String),

    /// Stored data failed an owner-level consistency check and must be rebuilt.
    #[error("Invalid data: {0}")]
    InvalidData(&'static str),

    #[error("Internal error: {0}")]
    Internal(&'static str),

    /// A request asking for more than one of the server's bounds serves.
    #[error("{0}")]
    LimitExceeded(std::borrow::Cow<'static, str>),

    #[error(
        "No RPC credentials: no rpcpassword is set and there's no cookie file at {cookie:?} (is bitcoind running?)"
    )]
    NoRpcCredentials { cookie: PathBuf },

    #[error(
        "Bitcoin Core rejected the RPC credentials (check rpcuser and rpcpassword, or the cookie file)"
    )]
    RpcAuthFailed,

    #[error(
        "Bitcoin Core refused this RPC request (check rpcallowip, or rpcwhitelist for this user)"
    )]
    RpcForbidden,

    /// The node refused a submitted transaction (policy or consensus); the reason is the node's.
    #[error("{0}")]
    TxRejected(String),

    #[error("Data without a version marker at {path:?}")]
    MissingVersion { path: PathBuf },

    #[error("Version mismatch at {path:?}: expected {expected}, found {found}")]
    VersionMismatch {
        path: PathBuf,
        expected: usize,
        found: usize,
    },
}

/// Raw database errors go through vecdb's, which owns their lock and corruption classification.
#[cfg(feature = "vecdb")]
impl From<RawDBError> for Error {
    #[inline]
    fn from(error: RawDBError) -> Self {
        Self::VecDB(error.into())
    }
}

impl Error {
    /// Names the storage being opened while preserving the engine's recovery classification.
    pub fn opening_storage(self, path: &Path) -> Self {
        Self::OpeningStorage {
            path: path.to_owned(),
            source: Box::new(self),
        }
    }

    /// Names what was running while preserving the recovery classification.
    pub fn context(self, what: impl Into<Cow<'static, str>>) -> Self {
        Self::Context {
            what: what.into(),
            source: Box::new(self),
        }
    }

    /// [`Error::StateUpdating`] at the caller's location ([`Updating::here`]).
    #[track_caller]
    #[inline]
    pub fn updating() -> Self {
        Self::StateUpdating(Updating::here())
    }

    /// Returns true if this error is due to a file lock (another process has the database open).
    /// Lock errors are transient and should not trigger data deletion.
    pub fn is_lock_error(&self) -> bool {
        match self {
            Error::OpeningStorage { source, .. } | Error::Context { source, .. } => {
                source.is_lock_error()
            }
            #[cfg(feature = "vecdb")]
            Error::VecDB(e) => e.is_lock_error(),
            #[cfg(feature = "fjall")]
            Error::Fjall(FjallError::Locked) => true,
            _ => false,
        }
    }

    /// Returns true if this error indicates data corruption or version incompatibility.
    /// These errors may require resetting/deleting the data to recover.
    pub fn is_data_error(&self) -> bool {
        match self {
            Error::OpeningStorage { source, .. } | Error::Context { source, .. } => {
                source.is_data_error()
            }
            #[cfg(feature = "vecdb")]
            Error::VecDB(e) => e.is_data_error(),
            #[cfg(feature = "fjall")]
            Error::Fjall(e) => e.is_data_error(),
            Error::VersionMismatch { .. } | Error::MissingVersion { .. } | Error::InvalidData(_) => true,
            _ => false,
        }
    }
}
