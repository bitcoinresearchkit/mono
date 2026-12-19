use std::{
    collections::VecDeque,
    fmt,
    sync::{
        Weak,
        atomic::{AtomicUsize, Ordering::Relaxed},
    },
};

use parking_lot::Mutex;

pub(super) trait Reclaim: Send + Sync {
    /// Clears stale retained entries if possible. Returns `true` if this cache still holds bytes
    /// and should stay in the reclaim ring, or `false` if it is now empty and unlinked.
    fn try_clear(&self) -> bool;
}

/// Shared limit for retained buffer and span-directory allocations.
///
/// Charges follow allocation lifetimes, including buffers borrowed by active reads
/// after eviction. Decoder scratch and caller-owned results are not retained bytes.
pub struct CacheBudget {
    limit: usize,
    used: AtomicUsize,
    registry: Mutex<VecDeque<Weak<dyn Reclaim>>>,
}

impl CacheBudget {
    pub(super) const fn new(limit: usize) -> Self {
        Self {
            limit,
            used: AtomicUsize::new(0),
            registry: Mutex::new(VecDeque::new()),
        }
    }

    pub(crate) fn limit(&self) -> usize {
        self.limit
    }

    /// Scans at or above 1/32 of the shared budget stream directly from the source instead of
    /// filling and churning the cache.
    pub(crate) fn streams<T>(&self, len: usize) -> bool {
        let limit = (self.limit / 32).max(1);
        len.checked_mul(size_of::<T>())
            .is_none_or(|bytes| bytes >= limit)
    }

    fn used(&self) -> usize {
        self.used.load(Relaxed)
    }

    pub(super) fn register(&self, cache: Weak<dyn Reclaim>) {
        let mut registry = self.registry.lock();
        // Prune before growing, not on every registration: keeping live caches
        // bounded stays amortized linear instead of repeatedly scanning them.
        if registry.len() == registry.capacity() {
            registry.retain(|cache| cache.strong_count() != 0);
        }
        registry.push_back(cache);
    }

    pub(super) fn try_reserve_fast(&self, bytes: usize) -> bool {
        if bytes > self.limit {
            return false;
        }
        self.used
            .try_update(Relaxed, Relaxed, |used| {
                used.checked_add(bytes).filter(|&next| next <= self.limit)
            })
            .is_ok()
    }

    pub(super) fn reserve(&self, bytes: usize) -> bool {
        if self.try_reserve_fast(bytes) {
            return true;
        }
        if bytes > self.limit {
            return false;
        }

        // Two bounded clock passes: a recently used owner gets one second chance.
        // Never wait on a busy cache or call it while holding the registry lock.
        let count = self.registry.lock().len();
        for _ in 0..count * 2 {
            let (owner, cache) = {
                let mut registry = self.registry.lock();
                let Some(owner) = registry.pop_front() else {
                    break;
                };
                let cache = owner.upgrade();
                (owner, cache)
            };
            if let Some(cache) = cache
                && cache.try_clear()
            {
                self.registry.lock().push_back(owner);
            }
            if self.try_reserve_fast(bytes) {
                return true;
            }
        }
        false
    }

    pub(super) fn release(&self, bytes: usize) {
        let previous = self.used.fetch_sub(bytes, Relaxed);
        debug_assert!(previous >= bytes);
    }
}

impl fmt::Debug for CacheBudget {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("CacheBudget")
            .field("limit", &self.limit)
            .field("used", &self.used())
            .finish()
    }
}
