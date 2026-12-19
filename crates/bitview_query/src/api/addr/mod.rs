mod tables;
pub mod exposed;
pub mod hash_prefix;
pub mod mempool;
pub mod resolve;
pub mod stats;
pub mod txs;
pub mod utxos;

use brk_types::{AddressBytes, OutputType};

use crate::{Error, Result};

pub use mempool::ResolvedAddrMempoolTxs;
pub use txs::{ResolvedAddrChainTxs, ResolvedAddrTxs};
pub use utxos::ResolvedAddrUtxos;

/// Parses a client-supplied address: a string that is no address (or one for another
/// network) is invalid input; a valid address of a kind Bitview does not index (a future
/// witness version, say) is an unsupported type.
pub(crate) fn parse_addr(addr: &str) -> Result<AddressBytes> {
    AddressBytes::parse_for_network(addr, brk_types::chain().network).map_err(|error| match error {
        brk_error::Error::InvalidNetwork => Error::InvalidNetwork,
        brk_error::Error::WrongAddrType => {
            Error::UnsupportedType(OutputType::UnknownScript.to_string())
        }
        _ => Error::InvalidAddress,
    })
}
