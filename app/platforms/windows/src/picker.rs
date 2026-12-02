//! Windows' file picker (the common item dialog, `IFileOpenDialog`), run on a thread of its own so the UI thread never
//! waits on it: what the person chose to import (a theme), in both modes. Never a path from a page: only what the
//! person picked here. A space's picture too (`PICTURE`).

use std::path::{Path, PathBuf};

use windows::Win32::Foundation::HWND;
use windows::Win32::System::Com::{
    CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE, CoCreateInstance, CoInitializeEx,
    CoTaskMemFree, CoUninitialize,
};
use windows::Win32::UI::Shell::Common::COMDLG_FILTERSPEC;
use windows::Win32::UI::Shell::{
    FOS_FILEMUSTEXIST, FOS_FORCEFILESYSTEM, FileOpenDialog, IFileOpenDialog, SIGDN_FILESYSPATH,
};
use windows::core::{HSTRING, PCWSTR};

/// What a picker shows: its title, its button, its filters (a name and its patterns, `;`-separated); and the
/// variable that answers it in a test, no dialog shown.
pub struct Pick<'a> {
    pub title: &'a str,
    pub ok: &'a str,
    pub filters: &'a [(&'a str, &'a str)],
    pub test_var: &'a str,
}

/// The theme importer's picker: a `.margintheme` file, or a theme folder's `theme.json` (Windows' dialog picks files
/// or folders, not both: `chosen_theme_path` turns the manifest into its folder).
pub const THEME: Pick<'static> = Pick {
    title: "Import Theme",
    ok: "Import",
    filters: &[("Margin themes", "*.margintheme;theme.json"), ("All files", "*.*")],
    test_var: TEST_PICK_VAR,
};

/// A space's background picture: what WIC reads of the kinds Margin keeps (pictures.rs: JPEG, PNG, HEIC, WebP, TIFF).
pub const PICTURE: Pick<'static> = Pick {
    title: "Choose a Picture",
    ok: "Choose",
    filters: &[("Pictures", "*.jpg;*.jpeg;*.png;*.heic;*.heif;*.webp;*.tif;*.tiff"), ("All files", "*.*")],
    test_var: TEST_PICK_PICTURE_VAR,
};

/// The dialog, on the calling thread (its own apartment, undone after): the file chosen, owned by `owner` (one of
/// Margin's windows, or none). `None`: cancelled, or no dialog.
pub fn pick(owner: isize, what: &Pick) -> Option<PathBuf> {
    // (The end-to-end checks' answer for the dialog, a test override Margin says in its log at start: no dialog shown.)
    if let Some(p) = test_pick_of(what.test_var) {
        return Some(p);
    }
    // SAFETY: this thread's own apartment, for the dialog's COM objects; undone below.
    let hr = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) };
    let inited = hr.is_ok();
    let names: Vec<(HSTRING, HSTRING)> =
        what.filters.iter().map(|(n, s)| (HSTRING::from(*n), HSTRING::from(*s))).collect();
    let specs: Vec<COMDLG_FILTERSPEC> = names
        .iter()
        .map(|(n, s)| COMDLG_FILTERSPEC { pszName: PCWSTR(n.as_ptr()), pszSpec: PCWSTR(s.as_ptr()) })
        .collect();
    // SAFETY (the block): COM calls on a dialog made on this thread; the filter strings live in `names` until it's done;
    // the owner is one of Margin's windows or none (a window gone makes Show fail, taken as no choice).
    let path = unsafe {
        let dialog: Option<IFileOpenDialog> = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER).ok();
        dialog.and_then(|d| {
            let _ = d.SetFileTypes(&specs);
            let _ = d.SetTitle(&HSTRING::from(what.title));
            let _ = d.SetOkButtonLabel(&HSTRING::from(what.ok));
            let opts = d.GetOptions().unwrap_or_default();
            let _ = d.SetOptions(opts | FOS_FORCEFILESYSTEM | FOS_FILEMUSTEXIST);
            let owner = (owner != 0).then_some(HWND(owner as *mut _));
            d.Show(owner).ok()?;
            let item = d.GetResult().ok()?;
            let name = item.GetDisplayName(SIGDN_FILESYSPATH).ok()?;
            let text = name.to_string().ok();
            CoTaskMemFree(Some(name.0 as *const _));
            text.map(PathBuf::from)
        })
    };
    if inited {
        // SAFETY: pairs the CoInitializeEx above, on the same thread, after every COM object here is gone.
        unsafe { CoUninitialize() };
    }
    path
}

/// What the person chose in the picker, as the theme reader takes it: a theme folder's `theme.json` stands for its
/// folder (Windows' dialog picks files or folders, not both).
pub fn chosen_theme_path(path: &Path) -> PathBuf {
    let is_manifest = path.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.eq_ignore_ascii_case("theme.json"));
    match path.parent() {
        Some(parent) if is_manifest => parent.to_path_buf(),
        _ => path.to_path_buf(),
    }
}

/// The variable that answers every picker with its path, no dialog shown: a test override (the end-to-end checks',
/// app/platforms/windows/e2e/), never set for a person; Margin says it in its log once at start when it is.
pub const TEST_PICK_VAR: &str = "MARGIN_TEST_PICK";
/// The same for the picture picker (`PICTURE`).
pub const TEST_PICK_PICTURE_VAR: &str = "MARGIN_TEST_PICK_PICTURE";

/// The path `MARGIN_TEST_PICK` names (absolute), if set.
pub fn test_pick() -> Option<PathBuf> {
    test_pick_of(TEST_PICK_VAR)
}

/// The path a picker's test variable names (absolute), if set.
pub fn test_pick_of(var: &str) -> Option<PathBuf> {
    std::env::var_os(var).map(PathBuf::from).filter(|p| p.is_absolute())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_theme_json_stands_for_its_folder() {
        assert_eq!(chosen_theme_path(Path::new("/t/mine/theme.json")), PathBuf::from("/t/mine"));
        assert_eq!(chosen_theme_path(Path::new("/t/mine/Theme.JSON")), PathBuf::from("/t/mine"));
        assert_eq!(chosen_theme_path(Path::new("/t/a.margintheme")), PathBuf::from("/t/a.margintheme"));
    }
}
