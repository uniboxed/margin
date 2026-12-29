//! A library import and its record must survive together. Before the first rename, keep the previous files in a
//! folder beside the set. Its rename into place starts the transaction and its rename away commits it. An interrupted
//! rollback can be run again: each previous file is either still here or back in its place.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use super::{bak_of, sync_directory, write_all};

const STAGE: &str = ".import-stage";
const UNFINISHED: &str = ".import-rollback";

/// Hold on to an old file, or remember that there was none. The file names in both folders come only from the store.
fn keep(path: &Path, folder: &Path) -> io::Result<()> {
    let name = super::file_name_of(path);
    let copy = folder.join(&name);
    if path.try_exists()? {
        if !path.symlink_metadata()?.is_file() {
            return Err(io::Error::other("expected a library file"));
        }
        if fs::hard_link(path, &copy).is_err() {
            let mut previous = fs::File::create(&copy)?;
            io::copy(&mut fs::File::open(path)?, &mut previous)?;
            previous.sync_all()?;
        }
    } else {
        fs::File::create(folder.join(format!("{name}.absent")))?;
    }
    Ok(())
}

fn prepare(dir: &Path, files: &[(PathBuf, Vec<u8>)]) -> io::Result<()> {
    let stage = dir.join(STAGE);
    let items = stage.join("items");
    fs::create_dir_all(dir)?;
    if stage.try_exists()? {
        fs::remove_dir_all(&stage)?;
    }
    fs::create_dir(&stage)?;
    fs::create_dir(&items)?;
    // set.json occurs twice, once before the collections and once after.
    let mut seen = std::collections::HashSet::new();
    for (path, _) in files {
        if seen.insert(path) {
            let folder = if path.parent() == Some(dir) { &stage } else { &items };
            keep(path, folder)?;
            keep(&bak_of(path), folder)?;
        }
    }
    sync_directory(&items);
    sync_directory(&stage);
    fs::rename(stage, dir.join(UNFINISHED))?;
    sync_directory(dir);
    Ok(())
}

fn finish(dir: &Path) -> io::Result<()> {
    let stage = dir.join(STAGE);
    fs::rename(dir.join(UNFINISHED), &stage)?;
    sync_directory(dir);
    let _ = fs::remove_dir_all(stage);
    Ok(())
}

pub(super) fn recover(dir: &Path) -> io::Result<()> {
    let saved = dir.join(UNFINISHED);
    if !saved.try_exists()? {
        // A stop during preparation or after commit can leave previous copies here.
        let _ = fs::remove_dir_all(dir.join(STAGE));
        return Ok(());
    }
    if !saved.symlink_metadata()?.is_dir() {
        return Err(io::Error::other("expected a recovery folder"));
    }
    for folder in ["items", ""] {
        let into = dir.join(folder);
        let from = saved.join(folder);
        if !from.symlink_metadata()?.is_dir() {
            return Err(io::Error::other("expected a recovery folder"));
        }
        let files = fs::read_dir(from)?.collect::<io::Result<Vec<_>>>()?;
        for old in files {
            if !old.file_type()?.is_file() {
                continue;
            }
            let name = old.file_name();
            let name = name.to_str().ok_or_else(|| io::Error::other("invalid recovery file"))?;
            let original = name.strip_suffix(".absent").unwrap_or(name);
            let file = original.strip_suffix(".bak").unwrap_or(original);
            let valid = if folder.is_empty() { file == "set.json" } else { file.ends_with(".json") };
            if !valid {
                return Err(io::Error::other("unexpected recovery file"));
            }
            let path = into.join(original);
            if original == name {
                fs::rename(old.path(), path)?;
            } else if path.try_exists()? {
                fs::remove_file(path)?;
            }
        }
        sync_directory(&into);
    }
    finish(dir)
}

pub(super) fn write(
    dir: &Path,
    files: &[(PathBuf, Vec<u8>)],
    dirs: &[&Path],
    allowed: Option<usize>,
    written: &mut usize,
) -> io::Result<bool> {
    if let Err(e) = prepare(dir, files) {
        let _ = fs::remove_dir_all(dir.join(STAGE));
        return Err(e);
    }
    let result = write_all(files, dirs, allowed, written).and_then(|done| {
        if done {
            finish(dir)?;
        }
        Ok(done)
    });
    if result.is_err() {
        recover(dir)?;
    }
    result
}
