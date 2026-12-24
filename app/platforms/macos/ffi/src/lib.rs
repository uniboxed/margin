//! margin-core's hosting core (`margin_core::host`) behind a C interface, for shells that aren't Rust: Margin.app's
//! Swift links it as a static library (include/margin_ffi.h, include/module.modulemap: `import MarginCore`).
//!
//! Two kinds of call:
//! - `margin_host_call`: one request, JSON in, its answer JSON out (host/api.rs `Request`), on a core made by
//!   `margin_host_new`. The answer's bytes are the caller's to free with `margin_buffer_free`.
//! - `margin_layout_*`: the layout's typed calls, no JSON and no allocation (the hot path: every frame of a drag).
//!
//! Every function is safe to call with null or bad input (it answers nothing or an error), never unwinds into the
//! caller (a panic aborts, as `panic = "abort"`), and keeps no global state: each core is its own.

mod backgrounds;
mod collation;
mod data;
mod keys;
mod link;
mod page;
mod presentation;
mod profiles;
mod session;
mod session_rules;
mod theme_store;
mod themes;
pub use data::*;
pub use keys::*;
pub use link::*;
pub use page::*;
pub use profiles::*;
pub use session::*;
pub use session_rules::*;
pub use themes::*;

use margin_core::geometry::Rect;
use margin_core::host::api::HostCore;
use margin_core::host::layout::{self, Placement};

/// A rectangle in points, top-left origin.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct MarginRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// A full-screen Space's edges.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct MarginEdges {
    pub left: f64,
    pub right: f64,
    pub top: f64,
    pub bottom: f64,
}

/// Insets, spacing and both leading tile orders in a full-screen group.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct MarginGroupLayout {
    pub reserved: MarginEdges,
    pub spacing: f64,
    pub base_first_x: f64,
    pub guest_first_x: f64,
}

/// Where a hosted window goes (host/layout.rs `Placement`).
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct MarginPlacement {
    pub page: MarginRect,
    pub area: MarginRect,
    pub display: MarginRect,
}

impl From<MarginRect> for Rect {
    fn from(r: MarginRect) -> Self {
        Rect::new(r.x, r.y, r.width, r.height)
    }
}
impl From<Rect> for MarginRect {
    fn from(r: Rect) -> Self {
        MarginRect { x: r.x, y: r.y, width: r.width, height: r.height }
    }
}
impl From<MarginPlacement> for Placement {
    fn from(p: MarginPlacement) -> Self {
        Placement { page: p.page.into(), area: p.area.into(), display: p.display.into() }
    }
}

/// A new hosting core (free it with `margin_host_free`).
#[unsafe(no_mangle)]
pub extern "C" fn margin_host_new() -> *mut HostCore {
    Box::into_raw(Box::new(HostCore::new()))
}

/// # Safety
/// `core` is null or a pointer `margin_host_new` returned, not freed yet.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_host_free(core: *mut HostCore) {
    if !core.is_null() {
        // SAFETY: made by Box::into_raw in margin_host_new and not freed (the caller's contract).
        drop(unsafe { Box::from_raw(core) });
    }
}

/// One request (`len` bytes of UTF-8 JSON) → its answer, `*out_len` bytes of UTF-8 JSON (free with
/// `margin_buffer_free`). Null: a null core or request. Bad JSON is an answer (`{"error": …}`), not a null.
///
/// # Safety
/// `core` is a live core from `margin_host_new`, used by one thread at a time; `request` points at `len` readable
/// bytes; `out_len` is writable.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_host_call(
    core: *mut HostCore,
    request: *const u8,
    len: usize,
    out_len: *mut usize,
) -> *mut u8 {
    if core.is_null() || request.is_null() || out_len.is_null() {
        return std::ptr::null_mut();
    }
    // SAFETY: the caller's contract above.
    let (core, bytes) = unsafe { (&mut *core, std::slice::from_raw_parts(request, len)) };
    let answer = match std::str::from_utf8(bytes) {
        Ok(text) => core.call(text),
        Err(_) => r#"{"error":"bad request: not UTF-8"}"#.to_string(),
    };
    let boxed = answer.into_bytes().into_boxed_slice();
    // SAFETY: out_len is writable (the contract).
    unsafe { *out_len = boxed.len() };
    Box::into_raw(boxed) as *mut u8
}

/// # Safety
/// `ptr` and `len` are an answer `margin_host_call` returned, not freed yet (or a null `ptr`).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_buffer_free(ptr: *mut u8, len: usize) {
    if !ptr.is_null() {
        // SAFETY: a Box<[u8]> of exactly `len` bytes made in margin_host_call.
        drop(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)) });
    }
}

/// A full-screen group's layout. No output on refusal.
///
/// # Safety
/// `p` readable, `out` writable (either null returns false).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_layout_group(
    p: *const MarginPlacement,
    guests: u32,
    base: f64,
    out: *mut MarginGroupLayout,
) -> bool {
    if p.is_null() || out.is_null() {
        return false;
    }
    // SAFETY: the contract above.
    let p: Placement = unsafe { *p }.into();
    let Some(g) = layout::group(&p, guests, base) else { return false };
    let e = g.reserved;
    // SAFETY: out writable.
    unsafe {
        *out = MarginGroupLayout {
            reserved: MarginEdges { left: e.left, right: e.right, top: e.top, bottom: e.bottom },
            spacing: g.spacing,
            base_first_x: g.base_first_x,
            guest_first_x: g.guest_first_x,
        };
    }
    true
}

/// Whether a running app (launched at `now`) is the launch known (`then`): host/exits.rs `same_launch`; NaN on
/// either side: not known (the same).
#[unsafe(no_mangle)]
pub extern "C" fn margin_exits_same_launch(then: f64, now: f64) -> bool {
    let known = |t: f64| (!t.is_nan()).then_some(t);
    margin_core::host::exits::same_launch(known(then), known(now))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_same_launch() {
        assert!(margin_exits_same_launch(1000.0, 1001.99) && !margin_exits_same_launch(1000.0, 1002.0));
        assert!(margin_exits_same_launch(f64::NAN, 1000.0) && margin_exits_same_launch(1000.0, f64::NAN));
    }

    fn call(core: *mut HostCore, request: &str) -> String {
        let mut len = 0usize;
        // SAFETY: a live core, a valid buffer, a writable len.
        let ptr = unsafe { margin_host_call(core, request.as_ptr(), request.len(), &mut len) };
        assert!(!ptr.is_null());
        // SAFETY: the answer's bytes, freed right after.
        let text = unsafe { String::from_utf8(std::slice::from_raw_parts(ptr, len).to_vec()).unwrap() };
        unsafe { margin_buffer_free(ptr, len) };
        text
    }

    #[test]
    fn a_core_answers_and_frees() {
        let core = margin_host_new();
        let answer = call(core, r#"{"type":"constants"}"#);
        assert!(answer.starts_with(r#"{"waits":{"#), "{answer}");
        assert!(call(core, "not json").contains("error"));
        assert!(call(core, "").contains("error"));
        let mut len = 0usize;
        // Null inputs: a null answer, nothing read.
        unsafe {
            assert!(margin_host_call(std::ptr::null_mut(), b"{}".as_ptr(), 2, &mut len).is_null());
            assert!(margin_host_call(core, std::ptr::null(), 0, &mut len).is_null());
            margin_buffer_free(std::ptr::null_mut(), 0);
            margin_host_free(core);
            margin_host_free(std::ptr::null_mut());
        }
    }

    #[test]
    fn not_utf8_is_an_error_answer() {
        let core = margin_host_new();
        let bytes = [0xff_u8, 0xfe];
        let mut len = 0usize;
        unsafe {
            let ptr = margin_host_call(core, bytes.as_ptr(), bytes.len(), &mut len);
            let text = String::from_utf8(std::slice::from_raw_parts(ptr, len).to_vec()).unwrap();
            assert!(text.contains("not UTF-8"));
            margin_buffer_free(ptr, len);
            margin_host_free(core);
        }
    }

    #[test]
    fn a_groups_layout() {
        let p = MarginPlacement {
            page: MarginRect { x: 248.0, y: 41.0, width: 1256.0, height: 933.0 },
            area: MarginRect { x: 0.0, y: 33.0, width: 1512.0, height: 949.0 },
            display: MarginRect { x: 0.0, y: 0.0, width: 1512.0, height: 982.0 },
        };
        let mut g = MarginGroupLayout::default();
        unsafe {
            assert!(margin_layout_group(&p, 5, 48.0, &mut g));
            let saved = g;
            assert_eq!(g.reserved, MarginEdges { left: 248.0, right: 200.0, top: 8.0, bottom: 8.0 });
            assert_eq!((g.spacing, g.base_first_x, g.guest_first_x), (-48.0, 296.0, 1504.0));
            assert!(!margin_layout_group(&p, 0, 48.0, &mut g));
            assert!(!margin_layout_group(std::ptr::null(), 5, 48.0, &mut g));
            assert!(!margin_layout_group(&p, 5, 48.0, std::ptr::null_mut()));
            assert_eq!(saved, g);
        }
    }
}
