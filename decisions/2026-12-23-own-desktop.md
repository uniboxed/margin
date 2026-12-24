# Margin opens on a Desktop of its own, and every app and page in it is an ordinary window (`feat/arcadia-library`, 2026-12-23)

Tirth, 2026-12-22 and 23: "why don't we use windowed mode for both then?", "can't we add another desktop to screen when we
open margin adn show margin on top and how windowed apps inside tab content view?", and, after trying it as an app of its
own, "please keep working on improving, fixing and merging this to margin's branch". It should look like full screen, work
with any setting (Stage Manager stays on, the Dock isn't set to hide), and be built on public functions, private ones only
as polish. The Accessibility permission stays: nothing found replaces it for every app.

Supersedes the full-screen hosting: `2026-12-21-windowed-apps.md`, `2026-12-21-windowed-apps-beneath.md`,
`2026-12-21-windowed-panel-placement.md`, `2026-12-21-windowed-app-returns.md`, `2026-12-21-windowed-splits-and-colors.md`,
`2026-12-22-parked-tiles-aside-first.md`, `2026-12-22-split-app-reopened-as-a-tile.md`,
`2026-12-22-windowed-apps-stay-put.md`, and every earlier decision about tiles, full-screen Spaces, their asks, the freeze
and the parked Space. `docs/WINDOWED-HOSTING.md` says how it is now.

## Why

An app was shown by asking it into full screen, taking its tile into Margin's Space and freezing the screen meanwhile.
Each step was a private call with a way to fail: an ask refused, an app that can't be a tile at all (HostsMachine,
Calculator), a slide to the person's Desktop, a tile left behind by a quit. An app's window placed over the page on the same
Desktop has none of them, and it's one way for every app.

## How it looks and works

- **The windows.** Margin's base lies at the ordinary level over the display's whole full-screen area. An app's window
  lies right over it, placed by Accessibility, 4 pt larger than the page on each side (`HostEngine.crop`). Margin's panel is
  one level up, with a hole where the page is, so the window's edge, its shadow and its corners are under Margin's own UI.
  What isn't shown stays where it is, under the base. A switch raises one window; nothing moves, nothing is resized.
- **Half of a change is never seen.** One app for another is one step. For a split, and for an app smaller than the page, the
  screen is held still from the pick until every window is in front and Margin's page has drawn its part: 0.1 to 0.2 s, never
  past half a second (the freeze from before, now only for this). Filmed without it, the split's line lay over the page
  before for 130 ms, one of its pages came a frame late, and a piece of a map stood in the Calculator's place for 50 ms.
- **No window goes above y = 34** on this Mac, the menu bar's height: macOS puts it back. So a page's own title bar is in
  view when Margin's toolbar is off, and is painted over (`2026-12-23-buttons-and-corners-covered.md`).
- **The top of the display** is Margin's ground carried on upward, beside the camera and over the menu bar (`DesktopLook`,
  a window at the menu bar's level). With the pointer at the edge the menu bar comes down, the focused app's own menus in
  it, over a plain strip in the ground's colour.
- **The Dock** is out of the way while Margin's window is on the Desktop shown: its own hiding is switched on
  (`CoreDockSetAutoHideEnabled`) and given back at the next Space, as Margin hides, and as it quits. A second, tiny process
  of Margin's gives it back if Margin ends without its quit (`DockKeeper`).
- **Its own Desktop** (`OwnDesktop`, `DesktopCalls`). macOS has no call that makes one an app may use, so Margin presses
  Mission Control's own + through Accessibility, under a cover of its own: made and shown 0.12 to 0.6 s after the ask, over
  0.4 to 1 s after. It's made as Margin's first window opens, right after the Desktop the person was on, and removed as the
  last one closes and as Margin quits; the person's own Desktop is as they left it. If anything of it fails, or takes more
  than 3 s, Margin opens on the Desktop shown. `defaults write com.unibox.margin MarginNoOwnDesktop -bool YES`: never one.
- **Everything of Margin's stays on it.** Margin and each app it holds are told to keep to that Desktop
  (`SLSProcessAssignToSpace`), said again over an app's first seconds, since one that has only just started doesn't always
  hear it. The panel is `.managed`, always its Desktop's own: windows above the ordinary level otherwise go along with
  whatever Desktop is gone to while their app is the active one, and Margin's sidebar followed the person home. The
  strips over the menu bar are so only while another Desktop is shown or a small window is open, since Mission Control
  shows managed ones as windows of their own. Where one is found on the wrong Desktop all the same, Margin's assignment is
  lifted and set again, which brings all of them home at once.
- **Stage Manager** keeps one app with a Dock icon on its stage. An app that isn't shown is hidden, and comes in by being
  made the front one and shown in one step, which gives it its place at once. Two of them side by side are put on every
  stage as long as they're seen (`StageStay`). So is the one shown while another app's window lies over Margin (a file
  opened from it): Stage Manager took it off for that window, the page was plain behind it, and as Margin came back the app
  flew in from the strip. It's hidden, put on every stage and shown again as it begins to go, which takes 70 ms.
- **Mission Control** calls that Desktop "Margin" (`2026-12-23-desktop-named-margin.md`) and shows Margin as one window,
  its sidebar with it.
- **Hidden, closed, quit.** ⌘H, Hide in any menu and another app's Hide Others take all of Margin with what it holds, and
  the person's Desktop is shown. Closing the last window removes the Desktop (not while a link's small window is open: its
  Safari is Margin's too, so the Desktop stays, empty, until Margin opens again or quits). Quitting shows the person's Desktop first,
  then gives back or quits each app as before.
- **Links from other apps**: `docs/LINK-ROUTING.md` "With a Desktop of Margin's own".

## With public functions only

`defaults write com.unibox.margin MarginPublicOnly -bool YES` uses no private function at all: for measuring what each one
is for, and as what's left if one goes. Then: no Desktop of its own, the Dock is hidden through System Events (it needs
Automation, which macOS refuses to the signed Margin.app without asking, for want of an entitlement: there the Dock stays), no
two apps with a Dock icon side by side while Stage Manager is on, an app's buttons under a smudge instead of its own colours,
the menu bar over the wallpaper. Everything else works. What's private is listed in `docs/PRIVATE-APIS.md`.

## Measured (this Mac, 27.3, a 1710 × 1107 display at 60 Hz)

Twelve switches between pages, apps and a split: 127 ms in the median, 225 ms at worst (a split of two apps), and no frame
with the wrong picture in it. Margin's window shown 0.85 to 0.93 s after its process starts, 0.76 to 0.87 s when reopened from
the Dock; opened a second time beside a running one (an update), it's in the old one's place after 2.8 s. ⌘H: gone in 0.27 to
0.35 s. Quit: the person's Desktop back after 1.1 s. At rest 0.2 to 0.5% of a CPU.

## The code, and how it was checked

The full-screen engine, its model of windows and Spaces, the private calls for tiles, the parked Space and the Dock's swipes
are gone: about 20,000 lines of Swift, with 7,800 in their place. Their tests went with them. The engine asks everything of
macOS through one protocol (`HostSystem`), and the new tests run it on a stand-in for macOS written for them
(`shell/tests/fake-host-world.swift`: apps, windows, Desktops, Stage Manager, a slow or hung app). Written to break it, they
found some 35 faults, all put right: an app that ends or restarts itself, a window gone from a hidden app, a pick given up
half way, a quit while something opens, two pages of one app in a split. On the screen every step was filmed and each frame
looked at.

One was only found there: an app Margin holds, picked with ⌘-Tab, came in front and wasn't shown. macOS brings its count of
"seconds since the last key or click" up to date only once a second, and tells of ⌘ let go after the app it picked is in
front. `InputTimes` hears the mouse button and ⌘ itself.

## Known, and left

- Its Desktop stands beside the first one, so the numbers of those after it move up by one while Margin is open.
- An app shown with Stage Manager on, two with a Dock icon side by side: they pop in at the end of a swipe back.
- A second display hasn't been tried, only a simulated one.
- The Mac App Store wouldn't take it, as before.
