//! The apps on Windows, read from the shell (the AppsFolder: every app the Start menu lists, packaged or not), sorted
//! as Explorer sorts names, and started by their id. What's listed is margin-core's rule (`apps`), what's hostable
//! `super::apps`'. Windows only.

use std::cmp::Ordering;

use windows::Win32::Foundation::{CloseHandle, HANDLE, PROPERTYKEY};
use windows::Win32::System::Com::{
    CLSCTX_LOCAL_SERVER, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize,
};
use windows::Win32::System::Threading::GetProcessId;
use windows::Win32::UI::Shell::{
    AO_NONE, ApplicationActivationManager, BHID_EnumItems, FOLDERID_AppsFolder, IApplicationActivationManager,
    IEnumShellItems, IShellItem, IShellItem2, KF_FLAG_DEFAULT, SEE_MASK_FLAG_NO_UI, SEE_MASK_NOCLOSEPROCESS,
    SHELLEXECUTEINFOW, SHGetKnownFolderItem, SIGDN, SIGDN_NORMALDISPLAY, SIGDN_PARENTRELATIVEPARSING,
    SetCurrentProcessExplicitAppUserModelID, ShellExecuteExW, StrCmpLogicalW,
};
use windows::core::{GUID, HSTRING, Interface, PCWSTR, PWSTR};

use super::apps::{Item, launch_target, packaged};

/// `PKEY_Link_TargetParsingPath`: what a shortcut starts.
const LINK_TARGET: PROPERTYKEY = PROPERTYKEY { fmtid: GUID::from_u128(0xB9B4B3FC_2B51_4A42_B5D8_324146AFCF25), pid: 2 };

/// A string the shell allocated, read and freed.
fn take(p: PWSTR) -> String {
    // SAFETY: a null-terminated string the shell allocated with the COM allocator; read once, then freed.
    unsafe {
        let s = p.to_string().unwrap_or_default();
        CoTaskMemFree(Some(p.0 as *const _));
        s
    }
}

fn name_of(item: &IShellItem, kind: SIGDN) -> Option<String> {
    // SAFETY: a shell item alive for the call.
    unsafe { item.GetDisplayName(kind) }.ok().map(take)
}

/// Every app the AppsFolder lists, in its order. Run off the UI thread: the shell reads every app's shortcut and package
/// (a few hundred ms); this thread is made the COM multithreaded apartment for the call.
pub fn read() -> Result<Vec<Item>, String> {
    // SAFETY: COM on this thread for this call, undone at its end.
    let inited = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok();
    let out = read_folder();
    if inited {
        // SAFETY: paired with the successful CoInitializeEx above, on this thread.
        unsafe { CoUninitialize() };
    }
    out
}

fn read_folder() -> Result<Vec<Item>, String> {
    // SAFETY (the block): COM calls on objects this thread made, with live arguments.
    unsafe {
        let folder: IShellItem = SHGetKnownFolderItem(&FOLDERID_AppsFolder, KF_FLAG_DEFAULT, None)
            .map_err(|e| format!("no AppsFolder: {e}"))?;
        let list: IEnumShellItems =
            folder.BindToHandler(None, &BHID_EnumItems).map_err(|e| format!("the AppsFolder isn't listed: {e}"))?;
        let mut out = Vec::new();
        loop {
            let mut one = [None];
            let mut got = 0u32;
            if list.Next(&mut one, Some(&mut got)).is_err() || got == 0 {
                break;
            }
            let Some(item) = one[0].take() else { break };
            let (Some(id), Some(name)) =
                (name_of(&item, SIGDN_PARENTRELATIVEPARSING), name_of(&item, SIGDN_NORMALDISPLAY))
            else {
                continue;
            };
            let target = item.cast::<IShellItem2>().ok().and_then(|i| i.GetString(&LINK_TARGET).ok()).map(take);
            out.push(Item { id, name, target: target.filter(|t| !t.is_empty()) });
        }
        Ok(out)
    }
}

/// Two names as Explorer sorts them (`StrCmpLogicalW`: case aside, digits as numbers).
pub fn by_name(a: &str, b: &str) -> Ordering {
    let (a, b) = (HSTRING::from(a), HSTRING::from(b));
    // SAFETY: two null-terminated strings alive for the call.
    unsafe { StrCmpLogicalW(PCWSTR(a.as_ptr()), PCWSTR(b.as_ptr())) }.cmp(&0)
}

/// Started by its id: a packaged app through the activation manager (its process' id), any other through the shell
/// (its process' id when the shell gives one: a desktop app's). None: started, its process not known.
pub fn launch(id: &str) -> Result<Option<u32>, String> {
    let wide = HSTRING::from(id);
    if packaged(id) {
        // SAFETY: COM on the UI thread (made an apartment at launch); a null-terminated id alive for the call.
        let pid = unsafe {
            let manager: IApplicationActivationManager =
                CoCreateInstance(&ApplicationActivationManager, None, CLSCTX_LOCAL_SERVER)
                    .map_err(|e| format!("no activation manager: {e}"))?;
            manager.ActivateApplication(PCWSTR(wide.as_ptr()), PCWSTR::null(), AO_NONE)
        }
        .map_err(|e| format!("{id} didn't start: {e}"))?;
        return Ok(Some(pid));
    }
    let file = HSTRING::from(launch_target(id));
    let mut info = SHELLEXECUTEINFOW {
        cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOCLOSEPROCESS | SEE_MASK_FLAG_NO_UI,
        lpFile: PCWSTR(file.as_ptr()),
        nShow: windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL.0,
        ..Default::default()
    };
    // SAFETY: a filled structure and a null-terminated path alive for the call; the process handle closed once read.
    unsafe {
        ShellExecuteExW(&mut info).map_err(|e| format!("{id} didn't start: {e}"))?;
        if info.hProcess.is_invalid() || info.hProcess == HANDLE::default() {
            return Ok(None);
        }
        let pid = GetProcessId(info.hProcess);
        let _ = CloseHandle(info.hProcess);
        Ok((pid != 0).then_some(pid))
    }
}

/// `--hosted`'s process is Margin's own app (`super::apps::OWN`): its taskbar button and the shell's list name it so.
pub fn own_process() {
    let id = HSTRING::from(super::apps::OWN);
    // SAFETY: a null-terminated id alive for the call; before any window is made.
    if let Err(e) = unsafe { SetCurrentProcessExplicitAppUserModelID(PCWSTR(id.as_ptr())) } {
        crate::log::warn(format!("hosted: Margin's own app id wasn't set: {e}"));
    }
}
