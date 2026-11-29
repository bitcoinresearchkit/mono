use std::{
    env,
    fs::{self, File, TryLockError},
    io::{self, ErrorKind},
    path::PathBuf,
};

use bitview_default::DefaultPlugins;
use bitview_plugin::ImportContext;
use brk_error::{Error, Result};
use brk_exit::Exit;
use brk_reader::Reader;
use brk_rpc::{Auth, Client};
use vecdb::Budgeted;

use crate::workspace_root;

/// A fresh offline import; its store stays locked as long as this value lives.
pub struct Imported {
    pub plugins: DefaultPlugins,
    pub dir: PathBuf,
    /// Declared after `plugins`, so the databases close before another run may wipe the store.
    _lock: File,
}

/// Imports every plugin into the tool's store, without a node.
pub fn import() -> Result<Imported> {
    Budgeted::init_global(bitview::DEFAULT_CACHE_BUDGET)?;
    let (dir, lock) = fresh_store()?;
    let client = Client::new("http://127.0.0.1:1", Auth::None)?;
    let reader = Reader::with_network(dir.join("blocks"), &client, brk_reader::Network::Bitcoin)?;
    let exit = Exit::new();
    let context = ImportContext::new(&dir, &exit);
    let plugins = DefaultPlugins::import(context, &reader)?;
    Ok(Imported {
        plugins,
        dir,
        _lock: lock,
    })
}

/// An empty `target/devtools/<executable>/`, locked through `<executable>.lock` beside it: one store per tool, which a
/// killed run leaves for the next to wipe. A second run of the same tool waits for the first.
fn fresh_store() -> Result<(PathBuf, File)> {
    let executable = env::current_exe()?;
    let name = executable.file_name().ok_or(Error::Internal("the executable has no name"))?;
    let root = workspace_root().join("target/devtools");
    fs::create_dir_all(&root)?;
    let dir = root.join(name);
    let lock = File::create(dir.with_added_extension("lock"))?;
    match lock.try_lock() {
        Err(TryLockError::WouldBlock) => {
            eprintln!("waiting for another run");
            lock.lock()?;
        }
        result => result.map_err(io::Error::from)?,
    }
    match fs::remove_dir_all(&dir) {
        Err(error) if error.kind() != ErrorKind::NotFound => return Err(error.into()),
        _ => fs::create_dir(&dir)?,
    }
    Ok((dir, lock))
}
