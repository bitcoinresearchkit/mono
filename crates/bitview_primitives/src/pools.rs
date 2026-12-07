use std::sync::OnceLock;

use bitcoin::{Address, Network};
use brk_types::AddressBytes;
use rustc_hash::FxHashMap;
use serde::Deserialize;
use serde_json::from_str;

use crate::{Pool, PoolSlug};

#[cfg(feature = "storage")]
use vecdb::Version;

/// Increment when pool IDs, payout addresses, coinbase tags or the matching rule change.
#[cfg(feature = "storage")]
pub const POOL_ATTRIBUTION_VERSION: Version = Version::new(7);

const JSON_DATA: &str = include_str!("../pools-v2.json");
const TESTNET_IDS: &[u16] = &[145, 146, 149, 150, 156, 163];

#[derive(Deserialize)]
struct JsonPoolEntry {
    id: u16,
    name: String,
    #[serde(rename = "addresses")]
    addrs: Vec<String>,
    tags: Vec<String>,
    link: String,
}

fn leak_str(s: String) -> &'static str {
    Box::leak(s.into_boxed_str())
}

fn empty_pool(id: usize) -> Pool {
    Pool {
        slug: PoolSlug::from(id as u8),
        name: "",
        lead: "",
        addrs: Box::new([]),
        tags: Box::new([]),
        tags_lowercase: Box::new([]),
        link: "",
    }
}

#[derive(Debug)]
pub struct Pools {
    pools: Vec<Pool>,
    by_addr: FxHashMap<AddressBytes, PoolSlug>,
}

impl Default for Pools {
    fn default() -> Self {
        // Every PoolSlug has an entry, so `get` can't miss: the reserved ones stay empty.
        Self {
            pools: (0..=usize::from(u8::MAX)).map(empty_pool).collect(),
            by_addr: FxHashMap::default(),
        }
    }
}

impl Pools {
    pub fn empty() -> &'static Self {
        static EMPTY: OnceLock<Pools> = OnceLock::new();
        EMPTY.get_or_init(Self::default)
    }

    /// The first pool with a tag in the coinbase script's bytes, ASCII case aside. Read as UTF-8, which
    /// non-ASCII tags are written in.
    pub fn find_from_coinbase_tag(&self, coinbase_tag: &[u8]) -> Option<&Pool> {
        let mut coinbase_tag = String::from_utf8_lossy(coinbase_tag).into_owned();
        coinbase_tag.make_ascii_lowercase();
        self.iter().find(|pool| {
            pool.tags_lowercase
                .iter()
                .any(|pool_tag| coinbase_tag.contains(pool_tag))
        })
    }

    pub fn find_from_addr(&self, addr: &AddressBytes) -> Option<&Pool> {
        self.by_addr.get(addr).map(|&slug| self.get(slug))
    }

    pub fn unknown(&self) -> &Pool {
        &self.pools[0]
    }

    /// The table's entry for `slug`: an empty one for a reserved slug (no pool has it).
    pub fn get(&self, slug: PoolSlug) -> &Pool {
        &self.pools[usize::from(u8::from(slug))]
    }

    /// The pool named `slug`; none for a reserved slug.
    pub fn find(&self, slug: PoolSlug) -> Option<&Pool> {
        Some(self.get(slug)).filter(|pool| !pool.name.is_empty())
    }

    pub fn iter(&self) -> impl Iterator<Item = &Pool> + '_ {
        self.pools.iter().filter(|pool| !pool.name.is_empty())
    }

    #[allow(clippy::len_without_is_empty)]
    pub fn len(&self) -> usize {
        self.iter().count()
    }
}

pub fn mainnet_pools() -> &'static Pools {
    static POOLS: OnceLock<Pools> = OnceLock::new();
    POOLS.get_or_init(|| {
        let Pools { mut pools, mut by_addr } = Pools::default();

        let entries: Vec<JsonPoolEntry> =
            from_str(JSON_DATA).expect("Failed to parse pools-v2.json");
        pools[0].name = "Unknown";
        pools[0].lead = "Blocks not matched to a known mining pool.";

        for entry in entries {
            if TESTNET_IDS.contains(&entry.id) {
                continue;
            }
            let id = entry.id as usize;
            let slug = PoolSlug::from(id as u8);
            let tags_lowercase = entry
                .tags
                .iter()
                .map(|t| t.to_ascii_lowercase())
                .collect::<Vec<_>>()
                .into_boxed_slice();
            pools[id] = Pool {
                slug,
                lead: leak_str(format!(
                    "Blocks mined by {}{}",
                    entry.name,
                    if entry.name.ends_with('.') { "" } else { "." }
                )),
                name: leak_str(entry.name),
                link: leak_str(entry.link),
                addrs: entry
                    .addrs
                    .into_iter()
                    .map(leak_str)
                    .collect::<Vec<_>>()
                    .into_boxed_slice(),
                tags: entry
                    .tags
                    .into_iter()
                    .map(leak_str)
                    .collect::<Vec<_>>()
                    .into_boxed_slice(),
                tags_lowercase,
            };
        }

        for pool in pools.iter().filter(|pool| !pool.name.is_empty()) {
            for text in &pool.addrs {
                if let Ok(addr) = text.parse::<Address<_>>()
                    && let Ok(addr) = addr.require_network(Network::Bitcoin)
                    && let Ok(bytes) = AddressBytes::try_from(&addr.script_pubkey())
                {
                    by_addr.entry(bytes).or_insert(pool.slug);
                }
            }
        }

        Pools { pools, by_addr }
    })
}
