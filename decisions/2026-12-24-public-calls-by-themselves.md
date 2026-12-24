# Hosting goes over to public calls by itself where macOS drops a private one (`feat/arcadia-library`, 2026-12-24)

Tirth, 2026-12-24: "yes, do both properly without breaking anything please", to: remove the four private functions nothing
used, and "make Margin switch to the public stand-ins by itself if macOS ever drops one of the 7 it needs for hosting".
Before, the stand-ins came only with `MarginPublicOnly`: one of the seven gone, and Margin hosted nothing.

**Now** Margin looks once as it starts (`StandIns`, `shell/PublicOnly.swift`, about a millisecond). What hosting needs is in
four parts, each let go alone: the Spaces' reads, a window's place, starting an app with no Dock icon, and an
Accessibility element's window number. A part whose function is missing, or that answers nothing, gets its public stand-in;
the others stay the system's own. A made-up Space is never mixed with a real one: all of the Spaces' reads go together. No
private function is linked any more (`_AXUIElementGetWindow` was, so a macOS without it wouldn't have started Margin).

34 private functions are left: 7 hosting uses, each with a stand-in, and 27 that only make it nicer.
`docs/PRIVATE-APIS.md` "If macOS drops one" has what each costs.

**Tried on the screen** (macOS 27.3, Stage Manager on; the Trial build, `defaults write … MarginWithout -array <names>`):
three apps and a Safari page opened, switched to and fro 12 times, two apps split, taken apart, quit. In every run all of
it was hosted, and nothing was left running after the quit.

| Gone | A switch, middle / longest | Seen |
|---|---|---|
| none | 79 / 99 ms | - |
| the window number | 70 / 147 ms | nothing |
| a window's place | 74 / 117 ms | nothing |
| a Space's type | 59 / 120 ms | nothing |
| the Spaces' reads (either one) | 79 / 125 ms | no Desktop of Margin's own |
| the connection | 57 / 114 ms | no Desktop of Margin's own |
| starting an app with no Dock icon | 117 / 191 ms | the apps' Dock icons |
| all seven | 144 / 391 ms | both of the above, and with Stage Manager on only one app of a split is seen |
| all 34 (`MarginPublicOnly`) | 200 / 409 ms | as all seven, and the Dock stays, so the windows are a little shorter |

One run each: a longest of 120 or 147 ms says nothing by itself.

**Two faults of Safari's found by it, fixed for everyone:**

- **A Safari page never came where Safari has a Dock icon and Stage Manager is on** ("Hide apps from the Dock" off did it
  too). Stage Manager put the new window in its strip, drawn small, and Margin looked for one at least 200 points wide. Now
  it's on every stage while it's made, as an app's window is, and its own size is asked, not the one it's drawn at.
- **Safari stayed in its quit for good, with no window left,** when it was asked to quit while a page was still being made.
  Now that page is seen to its end first, for 2 s at most.
