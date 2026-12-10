use std::borrow::Cow;

use bitview_primitives::VersionSignal;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// A soft-fork deployment that miners signalled for in block versions, with the parameters its
/// deployment published.
#[derive(Debug, Serialize, Deserialize, JsonSchema)]
pub struct Deployment {
    /// Its deployment name: Bitcoin Core's where Core deployed it, else its BIP's.
    #[schemars(example = &"taproot")]
    pub id: Cow<'static, str>,
    /// What it changed, with its BIPs.
    #[schemars(example = &"Taproot (BIP-340, BIP-341, BIP-342)")]
    pub name: Cow<'static, str>,
    /// What a block sets in its version to signal for it.
    pub signal: VersionSignal,
    /// The blocks a count covers: for a version number, the `window` blocks before each block; for
    /// a bit, each run of `window` blocks from a height that is a multiple of `window`.
    #[schemars(example = 2016)]
    pub window: u32,
    /// The signalling blocks in a window that lock it in (for a version number: that activate it
    /// by rejecting blocks of a lower version).
    #[schemars(example = 1815)]
    pub threshold: u32,
    /// Median time past, in Unix seconds, from which signalling counts; null for a version number.
    pub start_time: Option<u64>,
    /// Median time past, in Unix seconds, after which it fails if not locked in; null when it has
    /// none.
    pub timeout: Option<u64>,
    /// The first height its rules applied at, as its deployment or Bitcoin Core publishes it; null
    /// where none does.
    #[schemars(example = 709632)]
    pub activation_height: Option<u32>,
    /// Where each value comes from.
    pub source: Cow<'static, str>,
}

/// Every deployment signalled with a version number or a bit from 0 to 12, oldest first.
pub const DEPLOYMENTS: &[Deployment] = &[
    Deployment {
        id: Cow::Borrowed("bip34"),
        name: Cow::Borrowed("Block height in coinbase (BIP-34)"),
        signal: VersionSignal::Version(2),
        window: 1000,
        threshold: 950,
        start_time: None,
        timeout: None,
        activation_height: Some(227_931),
        source: Cow::Borrowed("Bitcoin Core v0.11.2 chainparams.cpp (nMajorityRejectBlockOutdated 950 of nMajorityWindow \
            1000; nMajorityEnforceBlockUpgrade 750 enforced the rules on upgraded blocks); BIP-34 (version 2); \
            Bitcoin Core chainparams.cpp BIP34Height"),
    },
    Deployment {
        id: Cow::Borrowed("bip66"),
        name: Cow::Borrowed("Strict DER signatures (BIP-66)"),
        signal: VersionSignal::Version(3),
        window: 1000,
        threshold: 950,
        start_time: None,
        timeout: None,
        activation_height: Some(363_725),
        source: Cow::Borrowed("Bitcoin Core v0.11.2 chainparams.cpp (nMajorityRejectBlockOutdated 950 of nMajorityWindow \
            1000; nMajorityEnforceBlockUpgrade 750 enforced the rules on upgraded blocks); BIP-66 (version 3); \
            Bitcoin Core chainparams.cpp BIP66Height"),
    },
    Deployment {
        id: Cow::Borrowed("bip65"),
        name: Cow::Borrowed("CHECKLOCKTIMEVERIFY (BIP-65)"),
        signal: VersionSignal::Version(4),
        window: 1000,
        threshold: 950,
        start_time: None,
        timeout: None,
        activation_height: Some(388_381),
        source: Cow::Borrowed("Bitcoin Core v0.11.2 chainparams.cpp (nMajorityRejectBlockOutdated 950 of nMajorityWindow \
            1000; nMajorityEnforceBlockUpgrade 750 enforced the rules on upgraded blocks); BIP-65 (version 4); \
            Bitcoin Core chainparams.cpp BIP65Height"),
    },
    Deployment {
        id: Cow::Borrowed("csv"),
        name: Cow::Borrowed("Relative lock-time (BIP-68, BIP-112, BIP-113)"),
        signal: VersionSignal::Bit(0),
        window: 2016,
        threshold: 1916,
        start_time: Some(1_462_060_800),
        timeout: Some(1_493_596_800),
        activation_height: Some(419_328),
        source: Cow::Borrowed("Bitcoin Core v0.12.1 chainparams.cpp (DEPLOYMENT_CSV bit 0, nStartTime, nTimeout; \
            nRuleChangeActivationThreshold 1916 of nMinerConfirmationWindow 2016); Bitcoin Core chainparams.cpp \
            CSVHeight"),
    },
    Deployment {
        id: Cow::Borrowed("segwit"),
        name: Cow::Borrowed("Segregated Witness (BIP-141, BIP-143, BIP-147)"),
        signal: VersionSignal::Bit(1),
        window: 2016,
        threshold: 1916,
        start_time: Some(1_479_168_000),
        timeout: Some(1_510_704_000),
        activation_height: Some(481_824),
        source: Cow::Borrowed("Bitcoin Core v0.13.1 chainparams.cpp (DEPLOYMENT_SEGWIT bit 1, nStartTime, nTimeout; \
            nRuleChangeActivationThreshold 1916 of nMinerConfirmationWindow 2016); Bitcoin Core chainparams.cpp \
            SegwitHeight"),
    },
    Deployment {
        id: Cow::Borrowed("segsignal"),
        name: Cow::Borrowed("Reduced-threshold SegWit signalling (BIP-91)"),
        signal: VersionSignal::Bit(4),
        window: 336,
        threshold: 269,
        start_time: Some(1_496_275_200),
        timeout: Some(1_510_704_000),
        activation_height: None,
        source: Cow::Borrowed("BIP-91 Deployment (segsignal: bit 4, 269 of 336, start time, timeout; it ends once SegWit \
            locks in); no activation height is published"),
    },
    Deployment {
        id: Cow::Borrowed("taproot"),
        name: Cow::Borrowed("Taproot (BIP-340, BIP-341, BIP-342)"),
        signal: VersionSignal::Bit(2),
        window: 2016,
        threshold: 1815,
        start_time: Some(1_619_222_400),
        timeout: Some(1_628_640_000),
        activation_height: Some(709_632),
        source: Cow::Borrowed("Bitcoin Core v0.21.1 chainparams.cpp (DEPLOYMENT_TAPROOT bit 2, nStartTime, nTimeout, \
            min_activation_height 709632; nRuleChangeActivationThreshold 1815 of nMinerConfirmationWindow \
            2016); Bitcoin Core chainparams.cpp MinBIP9WarningHeight 711648, taproot's activation height plus \
            2016"),
    },
    Deployment {
        id: Cow::Borrowed("reduced_data"),
        name: Cow::Borrowed("Reduced Data Temporary Softfork (BIP-110)"),
        signal: VersionSignal::Bit(4),
        window: 2016,
        threshold: 1109,
        start_time: Some(1_764_547_200),
        timeout: None,
        activation_height: None,
        source: Cow::Borrowed("BIP-110 Deployment (bit 4, 1109 of 2016, starttime, no timeout; mandatory signalling from \
            961632 to 963647; max_activation_height 965664)"),
    },
];
