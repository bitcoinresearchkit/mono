//! Graceful process shutdown coordination for BRK.

use std::{
    mem,
    process::exit,
    ptr,
    sync::{
        Arc, OnceLock,
        atomic::{AtomicBool, AtomicI32, Ordering},
    },
    thread,
};

use libc::{
    SA_RESTART, SIG_IGN, SIGHUP, SIGINT, SIGTERM, c_int, pipe, read, sigaction, sigemptyset,
    write as LibcWrite,
};
use log::info;
use parking_lot::{Mutex, RwLock};

mod guard;

pub use guard::ExitGuard;

/// The lock of the coordinator whose signal handlers are installed: one per process.
static INSTALLED: OnceLock<Arc<RwLock<()>>> = OnceLock::new();
static SIGNAL_RECEIVED: AtomicBool = AtomicBool::new(false);
static SIGNAL_PIPE: AtomicI32 = AtomicI32::new(-1);

type CleanupCallback = Box<dyn Fn() + Send + Sync>;

/// Sets the flag and wakes the shutdown thread; only async-signal-safe calls run here, so the
/// thread does the logging.
extern "C" fn signal_handler(_sig: c_int) {
    SIGNAL_RECEIVED.store(true, Ordering::Relaxed);
    let fd = SIGNAL_PIPE.load(Ordering::Relaxed);
    unsafe { LibcWrite(fd, b"x".as_ptr().cast(), 1) };
}

/// On the first SIGINT, SIGTERM or SIGHUP (a closed terminal or a dropped SSH session; not under
/// `nohup`), a background thread closes the lock (waiting only for the current critical sections to
/// finish), runs cleanup callbacks, and exits. Later signals change nothing: the shutdown keeps
/// waiting, and says so.
#[derive(Default, Clone)]
pub struct Exit {
    lock: Arc<RwLock<()>>,
    cleanup_callbacks: Arc<Mutex<Vec<CleanupCallback>>>,
}

impl Exit {
    /// Creates a shutdown coordinator without installing signal handlers.
    pub fn new() -> Self {
        Self::default()
    }

    /// Callbacks run during shutdown, in registration order, before the process exits.
    pub fn register_cleanup<F>(&self, callback: F)
    where
        F: Fn() + Send + Sync + 'static,
    {
        self.cleanup_callbacks.lock().push(Box::new(callback));
    }

    /// Whether a shutdown signal arrived: optional work then returns instead of starting. A
    /// thread that others join, perhaps from under an [`ExitGuard`], asks this and returns.
    pub fn is_shutting_down(&self) -> bool {
        SIGNAL_RECEIVED.load(Ordering::Relaxed)
    }

    /// Blocks the calling thread for good once a shutdown signal arrived, so it starts no new
    /// critical section: back-to-back work would otherwise keep the shutdown thread waiting.
    /// The shutdown thread exits the process when the current sections end, so only a thread
    /// that none of them waits on may park here.
    pub fn park_if_shutting_down(&self) {
        while self.is_shutting_down() {
            thread::park();
        }
    }

    /// Waits until every guard has dropped and grants no new one, for good: the process can then
    /// end without cutting a critical section. Every way out but a crash goes through here.
    pub fn close(&self) {
        mem::forget(self.lock.write());
    }

    /// Registers signal handlers and spawns a background shutdown thread.
    ///
    /// # Panics
    /// Panics if called more than once per process, or if pipe creation or `sigaction` fails.
    pub fn install_signal_handlers(&self) {
        assert!(
            INSTALLED.set(self.lock.clone()).is_ok(),
            "signal handlers are already installed"
        );

        let mut fds = [0i32; 2];
        assert!(
            unsafe { pipe(fds.as_mut_ptr()) } == 0,
            "failed to create pipe"
        );

        let read_fd = fds[0];
        SIGNAL_PIPE.store(fds[1], Ordering::Relaxed);

        unsafe {
            let mut action: sigaction = mem::zeroed();
            action.sa_sigaction = signal_handler as *const () as usize;
            sigemptyset(&raw mut action.sa_mask);
            action.sa_flags = SA_RESTART;

            for signal in [SIGINT, SIGTERM, SIGHUP] {
                // Under `nohup` the process outlives its terminal: an ignored SIGHUP stays so.
                let mut current: sigaction = mem::zeroed();
                let ignored = signal == SIGHUP
                    && sigaction(signal, ptr::null(), &raw mut current) == 0
                    && current.sa_sigaction == SIG_IGN;
                assert!(
                    ignored || sigaction(signal, &action, ptr::null_mut()) == 0,
                    "failed to install the handler of signal {signal}"
                );
            }
        }

        let coordinator = self.clone();
        thread::spawn(move || {
            let signaled = move || {
                let mut buf = [0u8; 1];
                unsafe { read(read_fd, buf.as_mut_ptr().cast(), 1) == 1 }
            };
            signaled();
            info!("Signal received, shutdown pending...");
            // A silent wait reads as a hang and invites a kill.
            thread::spawn(move || {
                while signaled() {
                    info!("Still shutting down: waiting for the write in progress to finish");
                }
            });
            coordinator.close();
            for callback in coordinator.cleanup_callbacks.lock().iter() {
                callback();
            }
            info!("Exiting...");
            exit(0);
        });
    }
}
