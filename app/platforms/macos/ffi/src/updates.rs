//! Margin's own updates (margin-core updates/) for the Mac's app: one object, its main thread's
//! (app/platforms/macos/updates/Updates.swift).

use crate::data::{answer, text};
use margin_core::updates::{Event, Fixed, Updates, Version};
use serde_json::{Map, Value};

pub struct MarginUpdates(Updates);

/// `version`: the running app's. `fixed`: why this copy can't be updated: 0 it can, 1 built on this Mac, 2 where it is
/// (a disk image). `kept`: the JSON the last answer's `kept` was. Null: the version isn't one Margin gives out.
///
/// # Safety
/// Two readable buffers of their lengths (or null: nothing).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_updates_new(
    version: *const u8,
    len: usize,
    fixed: u8,
    kept: *const u8,
    kept_len: usize,
) -> *mut MarginUpdates {
    let Some(version) = text(version, len).and_then(Version::read) else { return std::ptr::null_mut() };
    let fixed = match fixed {
        0 => None,
        2 => Some(Fixed::Place),
        _ => Some(Fixed::Own),
    };
    let kept =
        text(kept, kept_len).and_then(|t| serde_json::from_str::<Map<String, Value>>(t).ok()).unwrap_or_default();
    Box::into_raw(Box::new(MarginUpdates(Updates::new(version, fixed, &kept))))
}

/// # Safety
/// One returned above, once.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_updates_free(ptr: *mut MarginUpdates) {
    if !ptr.is_null() {
        // SAFETY: made above.
        drop(unsafe { Box::from_raw(ptr) });
    }
}

/// One event (JSON; none or not one: only read) → `{ do, view, kept }`, freed with margin_buffer_free.
///
/// # Safety
/// A live object, exclusively; a readable event; a writable length.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_updates_happened(
    ptr: *mut MarginUpdates,
    event: *const u8,
    len: usize,
    now: f64,
    out_len: *mut usize,
) -> *mut u8 {
    // SAFETY: the contract above.
    let Some(updates) = (unsafe { ptr.as_mut() }) else { return std::ptr::null_mut() };
    let event =
        text(event, len).and_then(|t| serde_json::from_str::<Map<String, Value>>(t).ok()).and_then(|o| Event::read(&o));
    answer(&margin_core::updates::answer(&mut updates.0, event, now), out_len)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn an_app_makes_one_and_tells_it_what_happened() {
        let make = |version: &str, fixed: u8, kept: &str| unsafe {
            margin_updates_new(version.as_ptr(), version.len(), fixed, kept.as_ptr(), kept.len())
        };
        assert!(make("1.0", 0, "").is_null() && make("dev", 0, "{}").is_null());
        let u = make("0.2.0", 0, r#"{"ran":"0.2.0","channel":"nightly"}"#);
        let say = |event: Value| {
            let (event, mut len) = (event.to_string(), 0);
            let out = unsafe { margin_updates_happened(u, event.as_ptr(), event.len(), 1.0, &mut len) };
            let v: Value = serde_json::from_slice(unsafe { std::slice::from_raw_parts(out, len) }).unwrap();
            unsafe { crate::margin_buffer_free(out, len) };
            v
        };
        assert_eq!(say(json!(null))["view"]["channel"], "nightly");
        assert_eq!(say(json!({ "is": "asked" }))["do"], json!(["look"]));
        assert_eq!(say(json!({ "is": "found", "version": "0.2.0.3" }))["do"], json!(["download"]));
        unsafe { margin_updates_free(u) };
        unsafe { margin_updates_free(std::ptr::null_mut()) };
        assert!(unsafe { margin_updates_happened(std::ptr::null_mut(), std::ptr::null(), 0, 0.0, &mut 0) }.is_null());
    }
}
