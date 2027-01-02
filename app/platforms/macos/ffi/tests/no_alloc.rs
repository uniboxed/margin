//! The hot paths allocate nothing (docs/CORE-REFACTOR.md, step 2 "What every part shares"): a host's fields read and
//! written by handle, and the typed rules the engine asks every frame, poll and wait. Counted by a global allocator,
//! on this test's own thread only (its own binary: no other test runs beside it).

use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;

use margin_ffi::*;

struct Counting;

thread_local! {
    static ON: Cell<bool> = const { Cell::new(false) };
    static COUNT: Cell<usize> = const { Cell::new(0) };
}

fn counted() {
    if ON.try_with(Cell::get).unwrap_or(false) {
        let _ = COUNT.try_with(|c| c.set(c.get() + 1));
    }
}

// SAFETY: every call goes to the system allocator as it came; only a count is kept beside.
unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        counted();
        // SAFETY: as GlobalAlloc::alloc's own contract.
        unsafe { System.alloc(layout) }
    }
    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        counted();
        // SAFETY: as GlobalAlloc::alloc_zeroed's own contract.
        unsafe { System.alloc_zeroed(layout) }
    }
    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        counted();
        // SAFETY: as GlobalAlloc::realloc's own contract.
        unsafe { System.realloc(ptr, layout, new_size) }
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        // SAFETY: as GlobalAlloc::dealloc's own contract.
        unsafe { System.dealloc(ptr, layout) }
    }
}

#[global_allocator]
static ALLOC: Counting = Counting;

/// How many allocations `f` made on this thread.
fn allocations(f: impl FnOnce()) -> usize {
    COUNT.with(|c| c.set(0));
    ON.with(|o| o.set(true));
    f();
    ON.with(|o| o.set(false));
    COUNT.with(Cell::get)
}

#[test]
fn the_counter_counts() {
    assert!(allocations(|| drop(std::hint::black_box(vec![1u8; 64]))) >= 1);
}

/// A split of two panes and a card, its page's hits over it (the pointer's world, docs/CORE-REFACTOR.md
/// step 3 part 12).
struct PointerWorld {
    content: MarginRect,
    hits: [MarginRect; 3],
    holes: [MarginRect; 3],
}

fn pointer_world() -> PointerWorld {
    let r = |x: f64, y: f64, width: f64, height: f64| MarginRect { x, y, width, height };
    let (left, right, card) =
        (r(276.0, 41.0, 610.0, 933.0), r(894.0, 41.0, 610.0, 933.0), r(374.0, 106.0, 1032.0, 803.0));
    PointerWorld {
        content: r(0.0, 33.0, 1512.0, 949.0),
        hits: [r(886.0, 8.0, 8.0, 933.0), r(400.0, 100.0, 480.0, 300.0), r(1300.0, 20.0, 40.0, 40.0)],
        holes: [left, right, card],
    }
}

/// A page hosting in full screen with the world's layout and hits, its hosted window shown (Margin's window's page,
/// docs/CORE-REFACTOR.md step 3 part 11).
fn world_page(w: &PointerWorld) -> *mut MarginPage {
    let page = margin_page_new();
    let label = "Getting you started";
    let layout = br#"{"insets":{"left":276,"top":8,"right":8,"bottom":8},"radius":12,"radii":[12,12,12,12],"container":{"width":1512,"height":949},"mode":"fullscreen","pageHosted":true,"fills":["rgb(240, 236, 228)","rgb(240, 236, 228)","rgb(240, 236, 228)","rgb(240, 236, 228)"]}"#;
    let mut settled = MarginSettled::default();
    // SAFETY: a live page, valid buffers.
    unsafe {
        margin_page_configure(page, 0.12, 0.4, label.as_ptr(), label.len(), false, 1, 0);
        margin_page_set_full_screen(page, true);
        margin_page_set_layout(page, layout.as_ptr(), layout.len());
        margin_page_set_hits(page, w.hits.as_ptr(), 3, false);
        margin_page_set_hosting(page, true);
        margin_page_set_hosted(page, true, 41);
        margin_page_settle(page, 0.0, &mut settled);
    }
    assert!(settled.shown, "shown: {settled:?}");
    page
}

/// One host's hole (its window's bounds) or the split's two panes, the window `dx` along: the page area again, the
/// holes placed (a drag's frame). The slot's and region's change bits.
///
/// # Safety
/// `page` a live page from `world_page`.
unsafe fn place_world(page: *mut MarginPage, w: &PointerWorld, several: bool, dx: f64) -> u8 {
    let content = MarginRect { x: w.content.x + dx, ..w.content };
    let one = MarginRect { x: 276.0 + dx, y: 41.0, width: 1228.0, height: 933.0 };
    let display = MarginRect { x: 0.0, y: 0.0, width: 1512.0, height: 982.0 };
    let shown = [
        MarginShown { window: 41, rect: w.holes[0], z: 0, role: 0, focused: false },
        MarginShown { window: 42, rect: w.holes[1], z: 1, role: 1, focused: true },
    ];
    let frames = [MarginFrame { window: 41, rect: w.holes[0] }, MarginFrame { window: 42, rect: w.holes[1] }];
    let (mut rect, mut radius, mut placed) = (MarginRect::default(), 0.0, MarginHolePlaced::default());
    // SAFETY: the caller's contract, valid buffers.
    unsafe {
        margin_page_set_visible(page, shown.as_ptr(), if several { 2 } else { 0 });
        margin_page_set_frames(page, frames.as_ptr(), if several { 2 } else { 0 });
        margin_page_set_hosted_frame(page, &one);
        margin_page_update(page, content, &display, &mut rect, &mut radius);
        margin_page_place_hole(page, content, &mut placed);
    }
    u8::from(placed.slot) | (u8::from(placed.region) << 1)
}

#[test]
fn the_pointer_allocates_nothing() {
    let w = pointer_world();
    let page = world_page(&w);
    // (Rare, before the count: its options, its buttons and wants, its buffers grown by a placing of each kind.)
    // SAFETY: a live page, valid buffers.
    unsafe {
        margin_page_set_pointer_every(page, 1.0 / 30.0);
        margin_page_set_buttons(page, &MarginRect { x: 6.0, y: 7.0, width: 60.0, height: 14.0 }, false);
        for several in [true, false, true, false] {
            place_world(page, &w, several, 0.0);
        }
    }
    let mut out = MarginPointer::default();
    let mut view = MarginSlotView::default();
    let mut region = MarginCatchView::default();
    let mut through = 0;
    let mut ways = [0usize; 4];
    let n = allocations(|| {
        // SAFETY: a live page, valid buffers; the views read before the next placing.
        unsafe {
            for i in 0..400 {
                // (Every pointer event: over the panes, the gap, the hits, the sidebar, out of the window; held and not.)
                let at = MarginPoint { x: 10.0 + f64::from(i) * 3.9, y: 20.0 + f64::from(i % 97) * 10.0 };
                margin_page_pointer(page, at, w.content, i % 7 == 0, f64::from(i) * 0.01, &mut out);
                through += usize::from(out.pass);
                std::hint::black_box(margin_page_ignoring(page));
                std::hint::black_box(margin_page_gets(page, at));
                if i % 50 == 0 {
                    // (The slot changed under a still pointer; a drag's frame: placed again.)
                    std::hint::black_box(margin_page_pointer_again(page, at, w.content));
                    std::hint::black_box(place_world(page, &w, i % 100 == 0, f64::from(i % 3)));
                }
                // (The tap's: the same rules over a slot it holds, here the page's own; a press's way too.)
                if margin_page_slot(page, &mut view) {
                    std::hint::black_box(margin_pass_page_gets(at, &view));
                    let controls = MarginRect { x: 10.0, y: 10.0, width: 60.0, height: 16.0 };
                    let keys = margin_page_keys_stay(page);
                    ways[usize::from(margin_press_way(at, w.content, &view, &controls, i % 2 == 0, keys) & 3)] += 1;
                }
                std::hint::black_box(margin_page_field_keys(page));
                margin_page_catch(page, &mut region);
                let local = MarginPoint { x: at.x - w.content.x, y: at.y - w.content.y };
                std::hint::black_box(margin_pass_catch_contains(&region, local, w.content.width, w.content.height));
            }
        }
    });
    assert_eq!(n, 0, "the pointer's calls allocated {n} times");
    assert!(through > 50 && through < 350, "the pointer through the holes only: {through} of 400");
    // (A press's way over the same slot: some outside, some through the holes, the rest Margin's UI with the keys
    // staying: an app shown, no field. None routed as before.)
    assert!(
        ways[0] > 0 && ways[1] > 50 && ways[2] > 50 && ways[3] == 0,
        "a press's ways (outside, through, Margin's UI, as before): {ways:?}"
    );
    // SAFETY: the live page, freed once.
    unsafe { margin_page_free(page) };
}

#[test]
fn the_page_allocates_nothing() {
    let w = pointer_world();
    let page = world_page(&w);
    let display = MarginRect { x: 0.0, y: 0.0, width: 1512.0, height: 982.0 };
    // (Its buffers grown by a placing of each kind first: twice each, the slot's two buffers taking turns.)
    // SAFETY: a live page, valid buffers.
    unsafe {
        for several in [true, true, false, false] {
            place_world(page, &w, several, 0.0);
        }
    }
    let mut read = MarginPageRead::default();
    let mut placement = MarginPlacement::default();
    let mut keep = MarginKeepFront::default();
    let mut text = [0u8; 64];
    let mut holes = [MarginRect::default(); 8];
    let mut panes = [MarginPaneHole::default(); 8];
    let mut layout = MarginPageLayout::default();
    let mut shown = 0;
    let n = allocations(|| {
        // SAFETY: a live page, valid buffers.
        unsafe {
            for i in 0..400 {
                // (A drag's frame: the page area again, the holes placed, the placement read; the window's reads.)
                std::hint::black_box(place_world(page, &w, i % 3 == 0, f64::from(i % 3)));
                std::hint::black_box(margin_page_hosted_placement(page, w.content, &display, &mut placement));
                std::hint::black_box(margin_page_idle_placement(page, w.content, &mut placement));
                std::hint::black_box(margin_page_set_following(page, i % 2 == 0));
                margin_page_read(page, &mut read);
                shown += usize::from(read.state == 2);
                std::hint::black_box(margin_page_text(page, 1, text.as_mut_ptr(), text.len()));
                std::hint::black_box(margin_page_holes(page, holes.as_mut_ptr(), holes.len()));
                std::hint::black_box(margin_page_pane_holes(page, panes.as_mut_ptr(), panes.len()));
                std::hint::black_box(margin_page_layout_get(page, &mut layout, text.as_mut_ptr(), text.len()));
                // (In front: kept so at each event.)
                margin_page_keep_front(page, 1, &mut keep);
            }
        }
    });
    assert_eq!(n, 0, "the page's calls allocated {n} times");
    assert!(shown == 400, "shown all along: {shown}");
    // SAFETY: the live page, freed once.
    unsafe { margin_page_free(page) };
}

#[test]
fn a_web_address_and_the_card_rect_allocate_nothing() {
    // (The session's typed rules, step 3 commit 1: an address checked per peek and Quick Tab, the card's default rect.)
    let addresses = [
        "https://docs.example.org/guide?q=1#top",
        "http://[::1]:80/",
        "http://a:xx/",
        "about:blank",
        "http://é.com/x",
        "http://u:p@@a/%zz",
    ];
    let n = allocations(|| {
        let (mut at, mut len) = (0usize, 0usize);
        for s in addresses {
            // SAFETY: the text's bytes, two writable lengths.
            std::hint::black_box(unsafe { margin_web_address(s.as_ptr(), s.len(), &mut at, &mut len) });
        }
        std::hint::black_box(margin_card_default_rect(MarginRect { x: 260.0, y: 41.0, width: 1244.0, height: 933.0 }));
    });
    assert_eq!(n, 0, "a web address and the card rect allocated {n} times");
}

#[test]
fn the_wakers_look_allocates_nothing() {
    // (The session's `link_wanted`, step 3 commit 5: the Safari waker reads it every 0.05 s while a profile links.)
    // SAFETY: a session over no library, with no ports; freed once.
    let s = unsafe {
        margin_session_new(std::ptr::null_mut(), std::ptr::null(), 0, std::ptr::null_mut(), None, None, None)
    };
    let set = br#"{"type":"state","set":{"showing":{"put":[["safari:s-default","t1"],["app:com.a","t2"]]},"requested":{"put":[[1,"t1"],[2,"t1"]]},"preparingProfile":{"put":[["s-prep"]]}}}"#;
    let mut len = 0;
    // SAFETY: the live session, the input's bytes; its answer freed.
    unsafe {
        margin_buffer_free(margin_session_input(s, set.as_ptr(), set.len(), std::ptr::null_mut(), &mut len), len)
    };
    let mut wanted = 0;
    let n = allocations(|| {
        for p in ["s-default", "s-prep", "s-other", "app:com.a"] {
            // SAFETY: the live session, the profile's bytes.
            wanted += usize::from(unsafe { margin_session_link_wanted(s, p.as_ptr(), p.len()) });
        }
    });
    assert_eq!(n, 0, "the waker's look allocated {n} times");
    // (The facade's typed read of a field that changed in a show: its rows to a sink, the texts lent.)
    extern "C" fn count(ctx: *mut std::ffi::c_void, _: *const MarginRow) {
        // SAFETY: ctx is the test's counter.
        unsafe { *(ctx as *mut usize) += 1 };
    }
    let mut rows = 0usize;
    let n = allocations(|| {
        use margin_core::session::Field as F;
        for f in [F::Requested, F::Showing, F::Shown] {
            // SAFETY: the live session, the counter as ctx.
            unsafe { margin_session_rows(s, f as u32, &mut rows as *mut usize as *mut std::ffi::c_void, Some(count)) };
        }
    });
    assert_eq!((n, rows), (0, 4), "a field's typed rows allocated {n} times");
    assert_eq!(wanted, 3, "t1 the only one asked for; the preparation's: something is; none shown: wanted");
    // SAFETY: from margin_session_new, freed once.
    unsafe { margin_session_free(s) };
}

#[test]
fn a_polls_drawn_look_with_nothing_changed_allocates_nothing() {
    // (Shell.tellDrawn at every poll, for each link: what the copy was told, kept per connection; nothing sent.)
    let config = br#"{"version":"t"}"#;
    // SAFETY: the config's bytes; no ctx, no write callback.
    let link = unsafe { margin_link_new(config.as_ptr(), config.len(), std::ptr::null_mut(), None) };
    let (hosted, windows) = ([90_i64, 92], [89_i64, 90, 91, 92]);
    let epoch = "e1";
    let mut len = 0;
    let look = |len: &mut usize| {
        // SAFETY: the live link; the texts and lists as their lengths say.
        unsafe {
            margin_link_drawn(
                link,
                7,
                epoch.as_ptr(),
                epoch.len(),
                hosted.as_ptr(),
                hosted.len(),
                windows.as_ptr(),
                windows.len(),
                1.0,
                1_800_000_000.0,
                len,
            )
        }
    };
    let first = look(&mut len);
    assert!(!first.is_null(), "the first look tells each window");
    // SAFETY: the answer's buffer, freed once.
    unsafe { margin_buffer_free(first, len) };
    let n = allocations(|| {
        for _ in 0..3 {
            assert!(look(&mut len).is_null(), "nothing changed: nothing sent");
        }
    });
    assert_eq!(n, 0, "a poll's drawn look allocated {n} times");
    // SAFETY: from margin_link_new, freed once.
    unsafe { margin_link_free(link) };
}

// ---- a drag's frame (step 3 commit 6): the layout report read into the page, the page area, the session's follow ----

#[path = "drag/world.rs"]
mod drag;

#[test]
fn a_drags_frame_allocates_nothing() {
    let w = drag::world();
    // (Where the window's page draws the card: the session's card is in place there.)
    let card = MarginRect { x: 400.0, y: 100.0, width: 600.0, height: 500.0 };
    let reports: Vec<String> = (0..40).map(drag::report).collect();
    // (The page's two layouts' buffers grown first, the session's first frames.)
    // SAFETY: the world's live objects.
    unsafe {
        for r in &reports[..4] {
            drag::frame(&w, r.as_bytes(), Some(&card));
        }
    }
    let mut followed = 0;
    let n = allocations(|| {
        for (i, r) in reports.iter().cycle().take(400).enumerate() {
            // SAFETY: the world's live objects.
            followed += usize::from(unsafe { drag::frame(&w, r.as_bytes(), (i % 2 == 0).then_some(&card)) } == 1);
        }
    });
    assert_eq!(n, 0, "a drag's frame allocated {n} times");
    assert_eq!((followed, w.counter.0), (400, 404), "every frame followed");
    // (The page's report read without serde's Value: alone, nothing either.)
    let page = margin_page_new();
    // (Its first two reports grow its two layouts' buffers.)
    for r in &reports[..2] {
        // SAFETY: a live page, the report's bytes.
        unsafe { margin_page_set_layout(page, r.as_ptr(), r.len()) };
    }
    let n = allocations(|| {
        for r in reports.iter().cycle().take(200) {
            // SAFETY: as above.
            unsafe { margin_page_set_layout(page, r.as_ptr(), r.len()) };
        }
    });
    assert_eq!(n, 0, "the report's parse allocated {n} times once grown");
    // SAFETY: the live page, freed once.
    unsafe { margin_page_free(page) };
}

#[test]
fn the_start_screens_read_and_the_preparations_look_allocate_nothing() {
    // (Step 3 commit 8: the start screen read per key press and menu check, and whether an edit woke it; the Safari
    // waker's look for the launch's preparation, every 0.05 s while it links. The engine's `shown` asked through the
    // typed port: nothing shown.)
    extern "C" fn typed(_: *mut std::ffi::c_void, _: u32, _: *const MarginPortArgs, _: *mut MarginPortOut) -> i64 {
        0
    }
    // SAFETY: a session over no library, with the typed port only; freed once.
    let s = unsafe {
        margin_session_new(std::ptr::null_mut(), std::ptr::null(), 0, std::ptr::null_mut(), None, None, Some(typed))
    };
    let (up, wanted) = (std::cell::Cell::new(0), std::cell::Cell::new(0));
    let look = || {
        for _ in 0..10 {
            // SAFETY: the live session.
            up.set(up.get() + usize::from(unsafe { margin_session_start_screen(s) }));
            // SAFETY: as above.
            wanted.set(wanted.get() + usize::from(unsafe { margin_session_prepare_wanted(s) }));
            // (The facade's check after an edit of `requested`: whether it woke the start screen held up.)
            // SAFETY: as above.
            up.set(up.get() + usize::from(unsafe { margin_session_ready(s) }));
        }
    };
    let n = allocations(look);
    assert_eq!(
        (n, up.get(), wanted.get()),
        (0, 0, 10),
        "the start screen's read and the preparation's look allocated {n} times"
    );
    wanted.set(0);
    let set = br#"{"type":"state","set":{"requested":{"put":[[1,"t1"]]}}}"#;
    let mut len = 0;
    // SAFETY: the live session, the input's bytes; its answer freed.
    unsafe {
        margin_buffer_free(margin_session_input(s, set.as_ptr(), set.len(), std::ptr::null_mut(), &mut len), len)
    };
    let n = allocations(look);
    assert_eq!((n, wanted.get()), (0, 0), "something asked for: not wanted ({n} allocations)");
    // SAFETY: from margin_session_new, freed once.
    unsafe { margin_session_free(s) };
}
