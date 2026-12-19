//! Transactions' JSON (Esplora's and mempool.space's shape), written straight into bytes: serde
//! went through a formatter call and an escape scan for every hex and assembly string, most of an
//! address or block page's CPU. Every string here is hex, assembly, an address or a type name,
//! all ASCII with nothing to escape.

use bitcoin::{Script, Witness};

use crate::{
    OutputType, RawPrevout, RawTx, RawWitness, SigOps32, Transaction, TxIn, TxIndex, TxOut,
    TxStatus, Txid,
    addr::write_script_address_field,
    bytes::{push_asm, push_hex, reversed_hex},
    tx::p2sh_redeem_script,
};

/// A JSON array of `txs`.
pub fn txs_json<'a>(txs: impl IntoIterator<Item = &'a Transaction>) -> Vec<u8> {
    let mut out = vec![b'['];
    for (n, tx) in txs.into_iter().enumerate() {
        if n > 0 {
            out.push(b',');
        }
        tx.write_json(&mut out);
    }
    out.push(b']');
    out
}

/// Estimated JSON byte length for one transaction, to spare most buffer regrowths: hex doubles
/// each byte and a script's assembly repeats its hex; each input adds its keys and prevout (not
/// in the transaction's bytes), each output its keys and address.
pub const fn tx_json_capacity(total_size: usize, vins: usize, vouts: usize) -> usize {
    total_size * 4 + vins * 512 + vouts * 192 + 256
}

/// Streams a confirmed transaction's JSON straight from raw `.blk` wire bytes and pre-fetched
/// metadata/prevouts, byte-identical to [`Transaction::write_json`] with zero intermediate
/// `bitcoin::Transaction`, `ScriptBuf`, `Witness`, `TxIn`, `TxOut`, or `Address` heap allocations.
pub fn write_confirmed_tx_json(
    raw_tx: &RawTx<'_>,
    index: TxIndex,
    txid: &Txid,
    total_sigop_cost: SigOps32,
    status: &TxStatus,
    prevouts: &[Option<RawPrevout>],
    out: &mut Vec<u8>,
) {
    debug_assert_eq!(prevouts.len(), raw_tx.vin_count());
    let is_coinbase = raw_tx.is_coinbase();
    let fee = if is_coinbase {
        0
    } else {
        debug_assert!(
            prevouts.iter().all(Option::is_some),
            "non-coinbase prevout resolved"
        );
        let total_in: Option<u64> = prevouts
            .iter()
            .map(|p| p.as_ref().map(|p| *p.value))
            .sum();
        let fee = total_in.and_then(|total_in| total_in.checked_sub(raw_tx.total_output_value()));
        debug_assert!(
            fee.is_some(),
            "confirmed transaction input value >= output value"
        );
        fee.unwrap_or(0)
    };

    out.reserve(tx_json_capacity(
        raw_tx.total_size(),
        raw_tx.vin_count(),
        raw_tx.vout_count(),
    ));
    write_tx_header(out, Some(index), txid, raw_tx.version(), raw_tx.lock_time());
    for (n, ((vin, witness), prevout)) in raw_tx
        .vins()
        .zip(raw_tx.witnesses())
        .zip(prevouts)
        .enumerate()
    {
        if n > 0 {
            out.push(b',');
        }
        TxInFields {
            txid: vin.txid,
            vout: vin.vout,
            prevout: prevout.as_ref().map(|p| (p.script.as_script(), *p.value)),
            script_sig: Script::from_bytes(vin.script_sig),
            witness: WitnessRef::Raw(witness),
            is_coinbase,
            sequence: vin.sequence,
        }
        .write_json(out);
    }
    out.extend_from_slice(b"],\"vout\":[");
    for (n, vout) in raw_tx.vouts().enumerate() {
        if n > 0 {
            out.push(b',');
        }
        write_txout_json(Script::from_bytes(vout.script_pubkey), vout.value, out);
    }
    write_tx_trailer(
        out,
        raw_tx.total_size(),
        raw_tx.weight(),
        u64::from(u32::from(total_sigop_cost)),
        fee,
        status,
    );
}

impl Transaction {
    pub fn to_json(&self) -> Vec<u8> {
        let mut out = Vec::new();
        self.write_json(&mut out);
        out
    }

    pub fn write_json(&self, out: &mut Vec<u8>) {
        out.reserve(tx_json_capacity(
            self.total_size,
            self.input.len(),
            self.output.len(),
        ));
        write_tx_header(
            out,
            self.index,
            &self.txid,
            *self.version,
            u32::from(self.lock_time),
        );
        for (n, input) in self.input.iter().enumerate() {
            if n > 0 {
                out.push(b',');
            }
            input.write_json(out);
        }
        out.extend_from_slice(b"],\"vout\":[");
        for (n, output) in self.output.iter().enumerate() {
            if n > 0 {
                out.push(b',');
            }
            output.write_json(out);
        }
        write_tx_trailer(
            out,
            self.total_size,
            *self.weight,
            *self.total_sigop_cost,
            *self.fee,
            &self.status,
        );
    }
}

impl TxIn {
    fn write_json(&self, out: &mut Vec<u8>) {
        TxInFields {
            txid: &self.txid,
            vout: u32::from(self.vout),
            prevout: self
                .prevout
                .as_ref()
                .map(|p| (p.script_pubkey.as_script(), *p.value)),
            script_sig: &self.script_sig,
            witness: WitnessRef::Parsed(&self.witness),
            is_coinbase: self.is_coinbase,
            sequence: self.sequence,
        }
        .write_json(out);
    }
}

impl TxOut {
    fn write_json(&self, out: &mut Vec<u8>) {
        write_txout_json(&self.script_pubkey, *self.value, out);
    }
}

enum WitnessRef<'a> {
    Raw(RawWitness<'a>),
    Parsed(&'a Witness),
}

impl<'a> WitnessRef<'a> {
    fn witness_script(&self) -> Option<&'a Script> {
        match self {
            Self::Raw(witness) => witness.witness_script(),
            Self::Parsed(witness) => witness.witness_script(),
        }
    }

    fn taproot_leaf_script(&self) -> Option<&'a Script> {
        match self {
            Self::Raw(witness) => witness.taproot_leaf_script(),
            Self::Parsed(witness) => witness.taproot_leaf_script().map(|leaf| leaf.script),
        }
    }

    fn write_json(&self, out: &mut Vec<u8>) {
        match self {
            Self::Raw(witness) if !witness.is_empty() => write_witness_items(witness.iter(), out),
            Self::Parsed(witness) if !witness.is_empty() => {
                write_witness_items(witness.iter(), out)
            }
            _ => {}
        }
    }
}

fn write_witness_items<'a>(items: impl Iterator<Item = &'a [u8]>, out: &mut Vec<u8>) {
    out.extend_from_slice(b",\"witness\":[");
    for (n, item) in items.enumerate() {
        out.extend_from_slice(if n > 0 { b",\"" } else { b"\"" });
        push_hex(item, out);
        out.push(b'"');
    }
    out.push(b']');
}

struct TxInFields<'a> {
    txid: &'a [u8; 32],
    vout: u32,
    prevout: Option<(&'a Script, u64)>,
    script_sig: &'a Script,
    witness: WitnessRef<'a>,
    is_coinbase: bool,
    sequence: u32,
}

impl TxInFields<'_> {
    fn write_json(self, out: &mut Vec<u8>) {
        let prevout_script = self.prevout.map(|(script, _)| script);
        let is_p2sh = !self.is_coinbase && prevout_script.is_some_and(Script::is_p2sh);
        let redeem_script = is_p2sh
            .then(|| p2sh_redeem_script(self.script_sig))
            .flatten();
        let inner_witness = prevout_script.and_then(|spk| {
            if spk.is_p2wsh() || redeem_script.is_some_and(Script::is_p2wsh) {
                self.witness.witness_script()
            } else if spk.is_p2tr() {
                self.witness.taproot_leaf_script()
            } else {
                None
            }
        });
        out.extend_from_slice(b"{\"txid\":\"");
        out.extend_from_slice(&reversed_hex(self.txid));
        out.extend_from_slice(b"\",\"vout\":");
        int(out, self.vout);
        out.extend_from_slice(b",\"prevout\":");
        match self.prevout {
            Some((script, value)) => write_txout_json(script, value, out),
            None => out.extend_from_slice(b"null"),
        }
        out.extend_from_slice(b",\"scriptsig\":\"");
        push_hex(self.script_sig.as_bytes(), out);
        out.extend_from_slice(b"\",\"scriptsig_asm\":\"");
        push_asm(self.script_sig, out);
        out.push(b'"');
        self.witness.write_json(out);
        out.extend_from_slice(if self.is_coinbase {
            b",\"is_coinbase\":true,\"sequence\":"
        } else {
            b",\"is_coinbase\":false,\"sequence\":"
        });
        int(out, self.sequence);
        if is_p2sh {
            out.extend_from_slice(b",\"inner_redeemscript_asm\":\"");
            push_asm(redeem_script.unwrap_or(Script::new()), out);
            out.push(b'"');
        }
        if let Some(script) = inner_witness {
            out.extend_from_slice(b",\"inner_witnessscript_asm\":\"");
            push_asm(script, out);
            out.push(b'"');
        }
        out.push(b'}');
    }
}

fn write_tx_header(
    out: &mut Vec<u8>,
    index: Option<TxIndex>,
    txid: &[u8; 32],
    version: u32,
    lock_time: u32,
) {
    out.extend_from_slice(b"{\"index\":");
    match index {
        Some(index) => int(out, *index),
        None => out.extend_from_slice(b"null"),
    }
    out.extend_from_slice(b",\"txid\":\"");
    out.extend_from_slice(&reversed_hex(txid));
    out.extend_from_slice(b"\",\"version\":");
    int(out, version);
    out.extend_from_slice(b",\"locktime\":");
    int(out, lock_time);
    out.extend_from_slice(b",\"vin\":[");
}

fn write_txout_json(script: &Script, value: u64, out: &mut Vec<u8>) {
    let output_type = OutputType::from(script);
    out.extend_from_slice(b"{\"scriptpubkey\":\"");
    push_hex(script.as_bytes(), out);
    out.extend_from_slice(b"\",\"scriptpubkey_asm\":\"");
    push_asm(script, out);
    out.extend_from_slice(b"\",\"scriptpubkey_type\":\"");
    out.extend_from_slice(output_type.normalized().as_str().as_bytes());
    out.push(b'"');
    // As Esplora, P2PK has no address here; the pubkey hex stands for one only in the
    // address endpoints.
    write_script_address_field(script, output_type, out);
    out.extend_from_slice(b",\"value\":");
    int(out, value);
    out.push(b'}');
}

fn write_tx_trailer(
    out: &mut Vec<u8>,
    total_size: usize,
    weight: u64,
    total_sigop_cost: u64,
    fee: u64,
    status: &TxStatus,
) {
    out.extend_from_slice(b"],\"size\":");
    int(out, total_size);
    out.extend_from_slice(b",\"weight\":");
    int(out, weight);
    out.extend_from_slice(b",\"sigops\":");
    int(out, total_sigop_cost);
    out.extend_from_slice(b",\"fee\":");
    int(out, fee);
    out.extend_from_slice(b",\"status\":");
    serde_json::to_writer(&mut *out, status).expect("a status serializes");
    out.push(b'}');
}

#[inline]
fn int(out: &mut Vec<u8>, value: impl itoa::Integer) {
    out.extend_from_slice(itoa::Buffer::new().format(value).as_bytes());
}
