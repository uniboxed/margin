//! A hosted window's caption buttons (its minimize, maximize and close), read from what the window answers
//! `WM_NCHITTEST` (docs/windows/HOST-CAPTION-RESEARCH.md): Windows' own snap and drag rely on those answers, so every
//! app gives them, those that draw their own caption too (Chromium, UWP, Windows 11's Notepad; File Explorer's caption is
//! a child window, so each point is asked of the deepest child window there). The style (`WS_CAPTION`) says nothing:
//! every app tested has it. Read once when a window is hosted and when its DPI changes, never on a switch; margin-core's
//! page takes the rect out of the hole (`Page::set_hosted_buttons`).

use crate::screens::PxRect;

/// `WM_NCHITTEST`'s answers that are a caption's: the caption, the system menu, the buttons, the top edges.
const CAPTION: [u32; 8] = [2, 3, 8, 9, 20, 12, 13, 14];
/// The buttons: minimize, maximize, close.
const BUTTONS: [u32; 3] = [8, 9, 20];
/// How far down a caption is looked for (physical pixels; a 124 px band at 300 % is the tallest seen).
const DEEPEST: i32 = 480;
/// The scan's steps (physical pixels): down, and along the band (a caption button is 46 px wide even at 100 %); each edge
/// found then to the pixel.
const STEP: i32 = 4;
const ALONG: i32 = 16;

/// The buttons' rect (physical pixels, on the screen) of a window whose visible frame is `frame`, from `hit` (what the
/// window answers at a screen point): the caption band found down the frame's middle, the buttons along that band's
/// middle row from the right edge, their bottom down the buttons' middle. None: no caption, or no buttons in it.
pub fn buttons(frame: PxRect, hit: impl Fn(i32, i32) -> u32) -> Option<PxRect> {
    if frame.width() <= 0 || frame.height() <= 0 {
        return None;
    }
    let mid = frame.left + frame.width() / 2;
    let (mut seen, mut band) = (false, 0);
    let deepest = DEEPEST.min(frame.height());
    let mut dy = 0;
    while dy < deepest {
        if CAPTION.contains(&hit(mid, frame.top + dy)) {
            seen = true;
        } else if seen {
            band = dy;
            break;
        }
        dy += STEP;
    }
    if band == 0 {
        return None;
    }
    // The buttons along the band's middle row, wherever they are (the right for most apps; the left for a right-to-left
    // one): from the leftmost of their answers to the rightmost (a disabled one between answers as the caption:
    // Character Map's maximize), the edges then found to the pixel.
    let row = frame.top + band / 2;
    let is_button = |x: i32, y: i32| BUTTONS.contains(&hit(x, y));
    let mut run: Option<(i32, i32)> = None; // (left, right), both inside
    let mut x = frame.right - 1;
    while x >= frame.left {
        if is_button(x, row) {
            run = Some((x, run.map_or(x, |r| r.1)));
        }
        x -= ALONG;
    }
    let (mut left, mut right) = run?;
    while left > frame.left && is_button(left - 1, row) {
        left -= 1;
    }
    while right + 1 < frame.right && is_button(right + 1, row) {
        right += 1;
    }
    // Their bottom down each end of them (the middle may be a disabled one, answering as the caption), the lower.
    let down = |probe: i32| -> Option<i32> {
        let mut last = None;
        let mut dy = 0;
        while dy < band + STEP * 2 {
            let code = hit(probe, frame.top + dy);
            if BUTTONS.contains(&code) || code == 12 {
                last = Some(dy);
            } else if last.is_some() {
                break;
            }
            dy += STEP;
        }
        let mut bottom = frame.top + last? + 1;
        while bottom < frame.bottom && is_button(probe, bottom) {
            bottom += 1;
        }
        Some(bottom)
    };
    let bottom = down(left + STEP).max(down(right - STEP))?;
    Some(PxRect::new(left, frame.top, right + 1, bottom))
}

/// The buttons as read, held to their window's frame: they move with it, and stay at its right edge (its left, for a
/// right-to-left app's) when it's resized. Read once; the frame given each time it's read.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Anchored {
    /// From the frame's right edge (else its left).
    from_right: bool,
    /// The buttons' near edge's distance from that frame edge, their width, their top below the frame's top, height.
    inset: i32,
    width: i32,
    top: i32,
    height: i32,
}

impl Anchored {
    pub fn new(frame: PxRect, buttons: PxRect) -> Anchored {
        let from_right = buttons.left + buttons.width() / 2 >= frame.left + frame.width() / 2;
        let inset = if from_right { frame.right - buttons.right } else { buttons.left - frame.left };
        Anchored { from_right, inset, width: buttons.width(), top: buttons.top - frame.top, height: buttons.height() }
    }

    /// Where they are for the window's frame now.
    pub fn at(&self, frame: PxRect) -> PxRect {
        let left = if self.from_right { frame.right - self.inset - self.width } else { frame.left + self.inset };
        PxRect::new(left, frame.top + self.top, left + self.width, frame.top + self.top + self.height)
    }
}

/// Whether a hosted window's caption is read again, on evidence that it answers now (it took a placement): its last
/// read found no buttons and fewer than `cap` reads were made (the hosting's `Options::caption_reads`). A window just
/// started answers nothing yet (Character Map, started by the check: no buttons read 52 ms in, 438 px once up).
pub fn read_again(reads: u8, cap: u8, had: Option<&Anchored>) -> bool {
    had.is_none() && reads < cap
}

#[cfg(windows)]
pub use win::{frame, read};

#[cfg(windows)]
mod win {
    use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT, WPARAM};
    use windows::Win32::Graphics::Dwm::{
        DWMWA_CAPTION_BUTTON_BOUNDS, DWMWA_EXTENDED_FRAME_BOUNDS, DwmGetWindowAttribute,
    };
    use windows::Win32::Graphics::Gdi::{ClientToScreen, ScreenToClient};
    use windows::Win32::UI::WindowsAndMessaging::{
        CWP_SKIPINVISIBLE, CWP_SKIPTRANSPARENT, ChildWindowFromPointEx, GetWindowRect, SMTO_ABORTIFHUNG,
        SendMessageTimeoutW, WM_NCHITTEST,
    };

    use crate::screens::PxRect;

    /// How long one point's answer is waited for (a hung app answers nothing in that time: no caption read).
    const ANSWER_MS: u32 = 100;

    /// What the deepest child window at a screen point answers `WM_NCHITTEST` (0: no answer in `ANSWER_MS`).
    fn hit(top: HWND, x: i32, y: i32) -> u32 {
        // SAFETY: reads, and a message sent with a timeout; a stale handle answers nothing.
        unsafe {
            let mut w = top;
            for _ in 0..16 {
                let mut p = POINT { x, y };
                let _ = ScreenToClient(w, &mut p);
                let c = ChildWindowFromPointEx(w, p, CWP_SKIPINVISIBLE | CWP_SKIPTRANSPARENT);
                if c.is_invalid() || c == w {
                    break;
                }
                w = c;
            }
            let mut out = 0usize;
            let at = LPARAM(((y as u32 as isize) << 16) | (x as u16 as isize));
            let _ = SendMessageTimeoutW(w, WM_NCHITTEST, WPARAM(0), at, SMTO_ABORTIFHUNG, ANSWER_MS, Some(&mut out));
            out as u32
        }
    }

    /// A window's visible frame on the screen (physical pixels), read now.
    pub fn frame(window: i64) -> Option<PxRect> {
        let top = HWND(window as isize as *mut core::ffi::c_void);
        let mut r = RECT::default();
        // SAFETY: a read of a window's visible frame.
        unsafe {
            DwmGetWindowAttribute(
                top,
                DWMWA_EXTENDED_FRAME_BOUNDS,
                &mut r as *mut RECT as *mut core::ffi::c_void,
                size_of::<RECT>() as u32,
            )
        }
        .ok()?;
        Some(PxRect::new(r.left, r.top, r.right, r.bottom)).filter(|f| f.width() > 0 && f.height() > 0)
    }

    /// A window's caption buttons, read now (`super::buttons`), held to its frame. A caption Windows draws (the client
    /// starts below the buttons) has its buttons drawn wider than they answer (Windows 11's, on Character Map: 438 px
    /// drawn, 322 answering): where DWM draws them (`DWMWA_CAPTION_BUTTON_BOUNDS`) counts too. An app drawing its own
    /// caption has DWM's buttons hidden: only its answers count.
    pub fn read(window: i64) -> Option<super::Anchored> {
        let top = HWND(window as isize as *mut core::ffi::c_void);
        let f = frame(window)?;
        let mut b = super::buttons(f, |x, y| hit(top, x, y))?;
        let mut origin = POINT::default();
        let (mut drawn, mut outer) = (RECT::default(), RECT::default());
        // SAFETY: reads of a window's client origin, its window rect and DWM's caption buttons (window coordinates).
        let windows_draws = unsafe {
            let _ = ClientToScreen(top, &mut origin);
            origin.y >= b.bottom - 1
                && GetWindowRect(top, &mut outer).is_ok()
                && DwmGetWindowAttribute(
                    top,
                    DWMWA_CAPTION_BUTTON_BOUNDS,
                    &mut drawn as *mut RECT as *mut core::ffi::c_void,
                    size_of::<RECT>() as u32,
                )
                .is_ok()
        };
        if windows_draws && drawn.right > drawn.left && drawn.bottom > drawn.top {
            let d = PxRect::new(
                outer.left + drawn.left,
                outer.top + drawn.top,
                outer.left + drawn.right,
                outer.top + drawn.bottom,
            );
            b = PxRect::new(
                b.left.min(d.left),
                b.top.min(d.top).max(f.top),
                b.right.max(d.right).min(f.right),
                b.bottom.max(d.bottom),
            );
        }
        Some(super::Anchored::new(f, b))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_caption_not_read_is_read_again_on_evidence_up_to_the_cap() {
        let had = Some(Anchored::new(PxRect::new(0, 0, 900, 600), PxRect::new(760, 0, 900, 40)));
        // (A window just started answers nothing yet: read again once it takes a placement, up to the cap.)
        assert!(read_again(1, 3, None));
        assert!(read_again(2, 3, None));
        assert!(!read_again(3, 3, None), "the cap: the hole left whole");
        // (Read: never again on this evidence; the scale's change reads it again on its own.)
        assert!(!read_again(1, 3, had.as_ref()));
        // (No reads allowed: none.)
        assert!(!read_again(0, 0, None));
    }

    /// A window as the PC answered (physical pixels at 300 %, its frame (1000, 500)-(4000, 2000)): its caption band's
    /// height, its buttons from `buttons.0` to `buttons.1` down to `buttons_bottom` (frame-relative), and content
    /// (tabs) answering HTCLIENT inside the band left of `tabs_right`.
    fn window(band: i32, buttons: (i32, i32), buttons_bottom: i32, tabs_right: i32) -> impl Fn(i32, i32) -> u32 {
        move |x, y| {
            let (x, y) = (x - 1000, y - 500);
            let third = ((buttons.1 - buttons.0) / 3).max(1);
            if !(0..1500).contains(&y) || !(0..3000).contains(&x) {
                0
            } else if y < 6 {
                12
            } else if x >= buttons.0 && x < buttons.1 && y < buttons_bottom {
                if x < buttons.0 + third {
                    8
                } else if x < buttons.0 + 2 * third {
                    9
                } else {
                    20
                }
            } else if y < band && x >= tabs_right {
                2
            } else {
                1
            }
        }
    }

    #[test]
    fn a_windows_caption_buttons_from_what_it_answers_to_the_pixel() {
        let frame = PxRect::new(1000, 500, 4000, 2000);
        // Paint (Windows draws its caption): an 86 px band, the buttons at the right down to 84.
        assert_eq!(buttons(frame, window(86, (2584, 3000), 84, 0)), Some(PxRect::new(3584, 500, 4000, 584)));
        // Notepad: tabs in the band's left part (HTCLIENT), the buttons only down to 87 of its 122.
        assert_eq!(buttons(frame, window(122, (2582, 3000), 87, 900)), Some(PxRect::new(3582, 500, 4000, 587)));
        // A right-to-left app: the buttons at the band's left.
        assert_eq!(buttons(frame, window(86, (0, 417), 84, 0)), Some(PxRect::new(1000, 500, 1417, 584)));
        // Character Map: its maximize disabled, answering as the caption between minimize and close: all of them.
        let gap = move |x: i32, y: i32| {
            let code = window(86, (2584, 3000), 84, 0)(x, y);
            if code == 9 { 2 } else { code }
        };
        assert_eq!(buttons(frame, gap), Some(PxRect::new(3584, 500, 4000, 584)));
        // Something after the buttons (they don't reach the frame's right edge).
        assert_eq!(buttons(frame, window(98, (2400, 2817), 98, 0)), Some(PxRect::new(3400, 500, 3817, 598)));
    }

    #[test]
    fn the_buttons_move_and_stay_at_their_edge_with_the_window() {
        let found = PxRect::new(1000, 500, 4000, 2000);
        let paint = Anchored::new(found, PxRect::new(3584, 500, 4000, 584));
        // Placed at the page area, narrower: still at its right edge.
        assert_eq!(paint.at(PxRect::new(840, 144, 3810, 1986)), PxRect::new(3394, 144, 3810, 228));
        // A right-to-left app's at its left edge.
        let rtl = Anchored::new(found, PxRect::new(1000, 500, 1417, 584));
        assert_eq!(rtl.at(PxRect::new(840, 144, 3810, 1986)), PxRect::new(840, 144, 1257, 228));
        // Something after them: their distance from the right edge kept.
        let mid = Anchored::new(found, PxRect::new(3400, 500, 3817, 598));
        assert_eq!(mid.at(PxRect::new(0, 0, 2000, 900)), PxRect::new(1400, 0, 1817, 98));
    }

    #[test]
    fn no_caption_or_no_buttons_reads_none() {
        let frame = PxRect::new(1000, 500, 4000, 2000);
        assert_eq!(buttons(frame, |_, _| 1), None, "all client: no caption (a full screen window)");
        assert_eq!(buttons(frame, window(86, (3000, 3000), 84, 0)), None, "a caption with no buttons");
        assert_eq!(buttons(PxRect::new(0, 0, 0, 0), |_, _| 2), None, "no frame read");
        assert_eq!(buttons(frame, |_, _| 0), None, "a hung app: no answers");
    }
}
