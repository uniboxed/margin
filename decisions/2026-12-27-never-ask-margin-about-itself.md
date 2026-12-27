# Accessibility is never asked about Margin itself off the main thread (`feat/arcadia-details`, 2026-12-27)

Margin ended by itself at 16:10 on Tirth's Mac ("it just quit unexpectedly ... that should never happen").

**Why.** Before it gives a pane the keys, Margin asks who has them (2026-12-27-focus-follows-the-pointer.md). It asked the system for the
app in front, from a thread of its own. When that app is Margin, macOS answers inside Margin, on the asking thread. A web view's first such
answer of a run also updates its window's title bar, which macOS 27.3 allows on the main thread only: it ends the app there and then. It
takes that first question with a field of Margin's holding the keys, so no test had met it.

**Decided:**

- **`axApp` is the one way to an app's element** (`app/platforms/macos/shell/PublicOnly.swift`). Off the main thread, asked for Margin's own process, it gives an
  element that answers nothing.
- **The system as a whole is never asked** (`AXUIElementCreateSystemWide`): its answer may be Margin.
- **Whether Margin has the keys is read from AppKit**, on the main thread, before the question goes to the other thread.
- **Another app's panel with the keys** (Spotlight) is told by asking it: the app underneath still says it's in front.
- `tests/own-accessibility.test.ts` holds the first two for all of `app/`.

**Checked:** a small app of its own with a web view ended the old way four times of four, in the same functions as Margin's crash report. The new
way got through all seven kinds of layout change. In the trial app: 14 rounds with the palette, the sidebar and the pointer, then Spotlight and a
menu open (neither loses its keys).

**What happened next, left as it is for now:** the extension's helper started Margin again, and that Margin quit the apps the ended one had
opened (`HostEngine.recover`). See follow-ups.md.
