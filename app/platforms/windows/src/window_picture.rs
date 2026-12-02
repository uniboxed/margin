//! A hosted window's picture for its card in another Margin window (margin-core's `Ports::host_picture`, elsewhere.rs
//! `page_picture`): taken by Windows from the window's own surface (`PrintWindow` with `PW_RENDERFULLCONTENT`: what
//! DWM composes for it, a Chromium window's too, covered by another window or not), cut to its page (what Margin's
//! window shows of it: a browser's toolbar under Margin's window left out), at most `SIDE` on its long side, JPEG at
//! `QUALITY` (the copy's `hostPicture`'s, hosted.ts `PICTURE`), as a data address.
//!
//! On a thread of its own, waited for at most the session's `pictureWait`: a window that doesn't answer (a hung app
//! asked to print itself) gives none, its thread left to end when the app answers, and that window isn't asked again
//! until then. One that never drew anything (every pixel alike) gives none. Nothing of it is kept or logged: the card
//! holds it while it's shown (window.rs). No permission: Windows lets a process read any window of the same desktop
//! (the Mac can't for an app's window without Screen Recording: it has the copy's picture only).

use std::collections::HashSet;
use std::sync::{Mutex, mpsc};
use std::time::Duration;

use base64::Engine as _;
use margin_core::geometry::Rect;

/// The picture's long side at most (the copy's 1600 px wide: hosted.ts `PICTURE.width`).
pub const SIDE: u32 = 1600;
/// Its JPEG quality (the copy's 60).
pub const QUALITY: f64 = 0.6;

/// The windows asked for a picture whose thread hasn't ended (a hung app's): not asked again until it has.
static BUSY: Mutex<Option<HashSet<i64>>> = Mutex::new(None);

/// `window`'s picture cut to `page` (screen pixels), within `wait`; None: none in time, none to take, or blank.
pub fn taken(window: i64, page: Rect, wait: Duration) -> Option<String> {
    within(window, wait, move || picture(window, page))
}

/// `f` on a thread of its own, for `window`, waited for at most `wait`; None past it (the thread left to end on its
/// own, `window` not asked again until it has), or when one for `window` is still running.
pub fn within(window: i64, wait: Duration, f: impl FnOnce() -> Option<String> + Send + 'static) -> Option<String> {
    {
        let mut busy = BUSY.lock().ok()?;
        if !busy.get_or_insert_with(HashSet::new).insert(window) {
            return None;
        }
    }
    let (tx, rx) = mpsc::channel();
    let spawned = std::thread::Builder::new().name("window picture".into()).spawn(move || {
        let out = f();
        if let Ok(mut busy) = BUSY.lock() {
            busy.get_or_insert_with(HashSet::new).remove(&window);
        }
        let _ = tx.send(out);
    });
    if spawned.is_err() {
        if let Ok(mut busy) = BUSY.lock() {
            busy.get_or_insert_with(HashSet::new).remove(&window);
        }
        return None;
    }
    rx.recv_timeout(wait).ok().flatten()
}

/// The part of a window's picture (its window rect's, `outer`) that's its page: its offset and size in that picture,
/// or None when they don't meet.
pub fn cut(outer: Rect, page: Rect) -> Option<(u32, u32, u32, u32)> {
    let left = page.x.max(outer.x);
    let top = page.y.max(outer.y);
    let right = (page.x + page.width).min(outer.x + outer.width);
    let bottom = (page.y + page.height).min(outer.y + outer.height);
    if right - left < 1.0 || bottom - top < 1.0 {
        return None;
    }
    let at = |v: f64| v.round().max(0.0) as u32;
    Some((at(left - outer.x), at(top - outer.y), at(right - left), at(bottom - top)))
}

/// Whether a picture's pixels (32-bit) are all alike, read on a grid of about a thousand: a window that drew nothing.
pub fn blank(pixels: &[u32]) -> bool {
    let Some(first) = pixels.first() else { return true };
    let step = (pixels.len() / 997).max(1);
    pixels.iter().step_by(step).all(|p| (p & 0x00ff_ffff) == (first & 0x00ff_ffff))
}

/// A JPEG's data address.
pub fn data_url(jpeg: &[u8]) -> String {
    format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(jpeg))
}

#[cfg(windows)]
fn picture(window: i64, page: Rect) -> Option<String> {
    let (outer, pixels) = capture(window)?;
    let (x, y, w, h) = cut(outer, page)?;
    let ow = outer.width.round() as usize;
    let mut part = Vec::with_capacity(w as usize * h as usize);
    for row in y as usize..(y + h) as usize {
        let start = row * ow + x as usize;
        part.extend_from_slice(pixels.get(start..start + w as usize)?);
    }
    if blank(&part) {
        return None;
    }
    let bytes: Vec<u8> = part.iter().flat_map(|p| p.to_le_bytes()).collect();
    crate::pictures::jpeg_of(&bytes, (w, h), SIDE, QUALITY).map(|j| data_url(&j))
}

#[cfg(not(windows))]
fn picture(_window: i64, _page: Rect) -> Option<String> {
    None
}

/// The window's whole picture (its window rect, screen pixels) as PrintWindow draws it: top-down 32-bit pixels.
#[cfg(windows)]
fn capture(window: i64) -> Option<(Rect, Vec<u32>)> {
    use windows::Win32::Foundation::{HWND, RECT};
    use windows::Win32::Graphics::Gdi::{
        BI_RGB, BITMAPINFO, BITMAPINFOHEADER, CreateCompatibleBitmap, CreateCompatibleDC, DIB_RGB_COLORS, DeleteDC,
        DeleteObject, GetDC, GetDIBits, ReleaseDC, SelectObject,
    };
    use windows::Win32::Storage::Xps::{PRINT_WINDOW_FLAGS, PrintWindow};
    use windows::Win32::UI::WindowsAndMessaging::{GetWindowRect, IsWindow};
    /// PrintWindow's `PW_RENDERFULLCONTENT` (Windows 8.1 on): DWM's composed content, a DirectComposition window's too.
    const PW_RENDERFULLCONTENT: u32 = 2;
    let hwnd = HWND(window as *mut core::ffi::c_void);
    let mut r = RECT::default();
    // SAFETY: another process's window by its handle, which may be gone (each call then fails and says so); the DCs
    // and the bitmap made here are let go here, on every path.
    unsafe {
        if !IsWindow(Some(hwnd)).as_bool() || GetWindowRect(hwnd, &mut r).is_err() {
            return None;
        }
        let (w, h) = (r.right - r.left, r.bottom - r.top);
        if w <= 0 || h <= 0 || w > 16_384 || h > 16_384 {
            return None;
        }
        let screen = GetDC(None);
        let dc = CreateCompatibleDC(Some(screen));
        let bitmap = CreateCompatibleBitmap(screen, w, h);
        let old = SelectObject(dc, bitmap.into());
        let printed = PrintWindow(hwnd, dc, PRINT_WINDOW_FLAGS(PW_RENDERFULLCONTENT)).as_bool();
        SelectObject(dc, old);
        let mut info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut pixels = vec![0u32; w as usize * h as usize];
        let read = printed
            && GetDIBits(dc, bitmap, 0, h as u32, Some(pixels.as_mut_ptr().cast()), &mut info, DIB_RGB_COLORS) == h;
        let _ = DeleteObject(bitmap.into());
        let _ = DeleteDC(dc);
        ReleaseDC(None, screen);
        let outer = Rect::new(f64::from(r.left), f64::from(r.top), f64::from(w), f64::from(h));
        read.then_some((outer, pixels))
    }
}

#[cfg(not(windows))]
fn capture(_window: i64) -> Option<(Rect, Vec<u32>)> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    #[test]
    fn its_page_cut_from_its_window() {
        let outer = Rect::new(100.0, 50.0, 1000.0, 800.0);
        // (A browser's: its toolbar above the page, under Margin's window; its invisible borders around.)
        assert_eq!(cut(outer, Rect::new(107.0, 140.0, 986.0, 703.0)), Some((7, 90, 986, 703)));
        // (A window at its minimum, larger than its pane: the pane's part.)
        assert_eq!(
            cut(Rect::new(0.0, 0.0, 2000.0, 1000.0), Rect::new(500.0, 100.0, 400.0, 300.0)),
            Some((500, 100, 400, 300))
        );
        // (Past its window's edge: what's of the window.)
        assert_eq!(cut(outer, Rect::new(900.0, 700.0, 400.0, 400.0)), Some((800, 650, 200, 150)));
        assert_eq!(cut(outer, Rect::new(2000.0, 0.0, 10.0, 10.0)), None);
    }

    #[test]
    fn a_window_that_drew_nothing_is_blank() {
        assert!(blank(&[0xff00_0000; 5000]));
        assert!(blank(&[0x0000_0000, 0xff00_0000].repeat(10)), "its unused byte aside");
        let mut drawn = vec![0xffff_ffffu32; 5000];
        drawn[2500] = 0x0012_3456;
        drawn[0] = 0x0000_0001;
        assert!(!blank(&drawn));
        assert!(blank(&[]));
    }

    #[test]
    fn a_picture_not_taken_in_time_is_none_and_its_window_left_alone_until_it_ends() {
        let t = Instant::now();
        let (tx, rx) = mpsc::channel::<()>();
        let slow = within(-7, Duration::from_millis(50), move || {
            let _ = rx.recv();
            Some("late".into())
        });
        assert_eq!(slow, None);
        assert!(t.elapsed() < Duration::from_millis(500), "waited no longer than asked");
        assert_eq!(within(-7, Duration::from_millis(50), || Some("again".into())), None, "still stuck: not asked");
        assert_eq!(within(-8, Duration::from_millis(500), || Some("another".into())).as_deref(), Some("another"));
        tx.send(()).unwrap();
        let again = (0..100).find_map(|_| {
            std::thread::sleep(Duration::from_millis(10));
            within(-7, Duration::from_millis(500), || Some("again".into()))
        });
        assert_eq!(again.as_deref(), Some("again"), "its thread over: asked again");
    }

    #[test]
    fn a_jpegs_data_address() {
        assert_eq!(data_url(&[0xff, 0xd8, 0xff]), "data:image/jpeg;base64,/9j/");
    }

    #[cfg(windows)]
    #[test]
    fn a_gone_window_gives_none() {
        assert_eq!(taken(0x7fff_fff0, Rect::new(0.0, 0.0, 100.0, 100.0), Duration::from_millis(500)), None);
    }

    #[cfg(windows)]
    #[test]
    fn a_window_pictured_cut_to_its_page_as_a_jpeg() {
        let pixels: Vec<u8> = (0..64u32 * 48).flat_map(|i| [(i % 251) as u8, (i % 7) as u8 * 30, 200, 0]).collect();
        let jpeg = crate::pictures::jpeg_of(&pixels, (64, 48), SIDE, QUALITY).expect("WIC's JPEG");
        assert_eq!(&jpeg[..3], &[0xff, 0xd8, 0xff]);
        assert_eq!(
            margin_core::data::backgrounds::size_of(margin_core::data::backgrounds::Kind::Jpeg, &jpeg),
            Some((64, 48))
        );
        assert_eq!(crate::pictures::jpeg_of(&pixels[4..], (64, 48), SIDE, QUALITY), None, "not its size: none");
    }
}
