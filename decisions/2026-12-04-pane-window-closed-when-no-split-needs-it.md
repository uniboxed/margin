# A Safari pane window no split needs is closed at once, not 15 minutes later (`fix/close-pane-when-split-gone`, 2026-12-04)

Asked for on 2026-12-04: close a split's pane window as soon as the split is gone; keep the 15-minute wait for a
split that was only switched away from.

- **Before:** a profile's pane windows (`#pane1`…`#pane3`, shared by every split of that profile) were given back only
  15 minutes after they left every layout (`pane_idle`), whether the split still existed or had been closed or broken
  up.
- **The rule** (margin-core session/events.rs `sweep_pane_windows`, both platforms'): a pane window in no layout shown
  is given back
  - at once if no split of the library needs it (`panes_needed`: a split with k Safari pages of a profile needs that
    profile's `#pane1`…`#pane(k-1)`, at most three, as layouts.rs lays it out whichever page is shown first);
  - else after 15 minutes unused, as before.
- **When it's checked:** at the shell's poll, as before, and soon after any change that can leave one needed by nothing
  (`pane_check_soon`, once however many come): a window's layout changed (`Field::Layouts`), or the library's `splits`
  or `tabs` changed. For the latter the library tells its sink the collections an edit changed, after its observers
  and before its requests (library/object.rs `RequestSink::changed`, called from `commit`). Both triggers are needed:
  a split broken up while it's shown changes the library before its layout, and it's still in use until the layout
  goes. With no pane window there, nothing is queued, so a library edit leaves the session idle as before (CI's
  margin-ffi test `the_library_object_through_the_ffi_called_back_into` caught the first version queuing a check on
  every page edit).
- **Never too eager:** each page counts for every profile it could be laid out in:
  - its own profile, read as a layout reads it (`resolve`);
  - the default profile too, when Margin can't open its own (where it would open instead);
  - for a page with no profile of its own (the linked copies decide, and a copy's relink changes that), the default
    profile and each profile Margin has a Safari window of.

  A window still in a layout is never touched, and the close re-checks that in the queue, as before.
- **Tests** (failing first: without the at-once branch, the two session tests fail):
  - session/events_tests.rs:
    - a split broken up while shown keeps its windows until its layout goes; then the pane no split needs closes at
      once and the one another split needs is timed;
    - the last split gone, its pane closes at once;
    - what a split needs (per profile, Safari pages only, at most three, an unopenable profile counted for the default
      one too, the most of several splits);
    - a change to anything but splits or pages checks nothing.
  - The 15-minute test now keeps a split that needs its pane.
  - library/object_tests.rs: the sink told what changed, in order; nothing when nothing changed.
  - app/platforms/macos/shell/tests/split-tests.swift: ⌘W ending a split closes its pane window at once.
