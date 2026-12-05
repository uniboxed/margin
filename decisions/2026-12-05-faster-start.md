# Margin's slide starts about 0.7 s sooner: no set-up window at launch, the full-screen ask as the page's script runs (`perf/startup-slide`, 2026-12-05)

Issue #32. Tirth: "let's do that and please work on it properly".

- **Measured first** (a start trace, below; cold launches by `open`, as a click; macOS 27.2, Apple silicon):
  - from the process's start: AppKit's launch done at +653 ms, the page asked to load at +837, drawn at +1610, the
    slide at +1626;
  - about 300 ms of it was the converter storyboard's set-up window. AppKit made it as the app started (its own web view
    from the nib, 172 ms in a sample, thrown away by `viewDidLoad`), ordered it in (138 ms), and Margin ordered it out
    again: every launch, though it's only shown with Option held.
- **What changed:**
  - **The set-up window is made only when it's shown** (with Option). scripts/make-xcode.sh takes the storyboard's
    initial controller away and names the set-up window `MarginSetup`; AppDelegate.swift decides the launch without it
    and makes it by that name in `showSetup`. Each step is checked, and the script fails loudly if the converter's
    storyboard changes.
  - **The first full-screen ask comes as the page's script starts** (its first hello), not once it has drawn. The page's
    remaining work (about 0.45 s) then happens under macOS's slide (about 0.58 s).
  - **The window is shown only once its page is drawn at its full-screen size:** its page ready, then a push numbered
    after the entry (its card's state again: nothing changes) and its page's word that it drew it (page/drawn.rs).
    Until then the full-screen Space's own black.
    - Tried on 2026-11-25 (asked as the window was made, shown as it entered): a white frame for 66–100 ms before the
      page. With the window see-through until the page says it drew at that size: none in any recording.
    - Never left unseen: shown by `showWithin` after it's in, drawn or not, said.
    - A `show` asked meanwhile comes after.
  - **The backdrop follows the window's alpha** (with its panel). It was shown alone as the window entered, a plain grey
    frame for 67 ms before the page: seen in the first recording, then fixed.
  - **The pages' content rules are looked up first** (WebKit keeps them compiled), compiled only when missing, under a
    name with their text's hash. It saved little, since the page's load waited on the main thread more than on the
    compile, but it's never compiled at every launch again.
  - **A start trace** (Diagnostics.swift `StartTrace`): one log line per step of a start by hand, `start +N ms: …` from
    the process's start, until its window is shown. Only Margin.app's own (never a test's), never after.
- **Measured after** (recordings from the same script: `screencapture -v`, every frame read, times from the recording's
  start):
  - **Before** (main 5dcd69ba): the slide at 3283 and 3225 ms; the page on screen at 3817 and 3775 ms; 184–200 ms of
    black between.
  - **After:** the slide at 2542 and 2567 ms, about 0.7 s sooner; the page at 3117 and 3142 ms, about 0.67 s sooner;
    217–250 ms of black. Nothing but black between the slide and the page.
  - **From the log, click to slide:** about 1.87 s before, about 1.14 s after.
  - **Opened while Margin ran in the background** (a click's reopen): asked 0.75 s after the click, nothing but black
    after the slide. **A second window** (⌘N's request): shown 42 ms after it entered.
  - **Stage Manager** (on): its strip compared frame by frame from the click to the slide, in three recordings. Nothing
    of Margin's appeared (2–8 sampled points changed, the video's noise; an icon would change hundreds). The desktop
    had no other windows in these recordings.
- **Tests:** margin-window-tests.swift (`revealStep`: waits for its page, pushes once, shown only once that push is
  drawn); every Swift check passes (2526).
- **Left (issue #32's step 3, a decision for Tirth):** keeping Margin warm in the background with its window made out of
  sight would bring the slide to about 0.1–0.2 s after the click, at a resident cost to measure first. Also left, as
  small parts: the page's own first draw (about 0.75 s, a third of it its web process starting), and AppKit's own start
  before Margin's delegate (about 0.3 s, NSApplication's setup).
