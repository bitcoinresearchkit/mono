use std::sync::{Arc, Mutex};

/// A producer's state after its last commit and the version tag it was made at, shared with
/// its readers: a read at that point uses it instead of restoring one from disk. The producer
/// takes it before it moves on, so it copies the state only while a reader still holds it.
pub struct Shared<T, V>(Arc<Mutex<Option<Tagged<T, V>>>>);
/// A state and its version tag.
type Tagged<T, V> = (Arc<T>, V);

impl<T, V> Shared<T, V> {
    pub fn take(&self) -> Option<Tagged<T, V>> {
        self.0.lock().unwrap().take()
    }
    pub fn get(&self) -> Option<Tagged<T, V>>
    where
        V: Clone,
    {
        self.0.lock().unwrap().clone()
    }
    pub fn set(&self, state: Arc<T>, version: V) {
        *self.0.lock().unwrap() = Some((state, version));
    }
}

// Derives would bound `T` and `V`: every clone shares the one slot.
impl<T, V> Clone for Shared<T, V> {
    fn clone(&self) -> Self {
        Self(Arc::clone(&self.0))
    }
}
impl<T, V> Default for Shared<T, V> {
    fn default() -> Self {
        Self(Arc::default())
    }
}
