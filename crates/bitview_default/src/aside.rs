//! `bitviewd_bench`'s serial recompute computes every plugin but the indexer from zero, over the
//! timed run's indexer. The timed run's own data for them waits in a folder of its own and then
//! replaces what the recompute wrote, so whatever reads the data directory next reads what the timed
//! run wrote.

use std::{
    ffi::OsString,
    fs,
    io::{self, ErrorKind},
    path::{Path, PathBuf},
};

use bitview_plugin::{ImportContext, PluginStorage};
use brk_error::Result;

/// A folder beside the plugins' folder (one volume, so data moves there and back by rename) for
/// every plugin's data but the indexer's. A killed process leaves it behind.
pub struct Aside {
    plugins: PathBuf,
    folder: PathBuf,
}

impl Aside {
    /// Creates the folder, empty. One already there is an error: what it holds is another run's.
    pub fn new(context: ImportContext<'_>) -> Result<Self> {
        let plugins = PluginStorage::plugins_path(context);
        let folder = plugins.with_file_name("plugins-aside");
        fs::create_dir(&folder).map_err(|error| failed("creating", &folder, error))?;
        Ok(Self { plugins, folder })
    }

    /// Moves every plugin's data but the indexer's into the folder. Under the exit lock, while no
    /// plugin it moves is open.
    pub fn take(&self) -> Result<()> {
        for name in names(&self.plugins)? {
            if name != bitview_plugin_indexer::ID.as_str() {
                rename(&self.plugins.join(&name), &self.folder.join(&name))?;
            }
        }
        Ok(())
    }

    /// Moves back whatever [`Self::take`] moved, however far it came, each in place of what was
    /// computed under its name since, and removes the folder. Under the exit lock, or in the
    /// shutdown that closed it.
    pub fn restore(self) -> Result<()> {
        for name in names(&self.folder)? {
            let computed = self.plugins.join(&name);
            match fs::remove_dir_all(&computed) {
                Err(error) if error.kind() != ErrorKind::NotFound => {
                    return Err(failed("removing", &computed, error).into());
                }
                _ => {}
            }
            rename(&self.folder.join(&name), &computed)?;
        }
        fs::remove_dir(&self.folder).map_err(|error| failed("removing", &self.folder, error))?;
        Ok(())
    }
}

/// The names in `folder`, all read before any is moved: a folder changed while it is read may skip
/// some.
fn names(folder: &Path) -> io::Result<Vec<OsString>> {
    fs::read_dir(folder)
        .and_then(|entries| entries.map(|entry| Ok(entry?.file_name())).collect())
        .map_err(|error| failed("reading", folder, error))
}

fn rename(from: &Path, to: &Path) -> io::Result<()> {
    fs::rename(from, to).map_err(|error| failed("moving", from, error))
}

fn failed(action: &str, path: &Path, error: io::Error) -> io::Error {
    io::Error::new(error.kind(), format!("{action} {}: {error}", path.display()))
}
