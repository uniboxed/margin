# A pinned tab taken below the pinned area, or into a split, is unpinned

**Date:** 2026-12-20

Tirth: a pinned tab moved to the section under the pinned area (today's tabs) comes out of the pinned area, and so does one put in a split; a folder it leaves empty stays.

- **Dropped below the pinned area.** The tabs' drop (`m-drop="tabs"`) was only the tab rows' own element, so a pin let go on the line between the two sections or in the room under the last tab glided back, still pinned. Now everything in the sidebar's list below the pinned area that isn't another drop is the tabs' drop (`ui/behaviors/drag.ts` `below`), as Arc's whole lower part is: a pin let go there is unpinned, a tab goes to the nearest row. It's the same for every theme (the list is `m-scroll="tabs"`). Test: `tests/theme/unpin-below.test.ts`.
- **Put in a split.** A split made with, or a pane added that is, a tab bound to a pin (a tab dropped beside a pinned tab shown, a pinned tab added to a split, a selection split) now removes that pin as `unpin` does: its item stays, unbound, in the split, and the hosting is told `unpin` before `showSplit` (`library/actions.rs` `unpin_panes`). A split restored or shown again changes nothing. Every pane of the split it makes or grows is checked, so a split from before this rule loses a pinned pane's pin the next time a pane is added to it.
- **The vectors.** Seven generated sequences split a pinned tab; their steps were updated by hand with the core's new answers (README: a rule changed on purpose). That is 18 perform steps and 5 snapshot steps: the pin is gone and its tab unbound, and later steps on that pin are refused with "no such pin".
