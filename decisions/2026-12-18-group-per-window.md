# Each Margin window hosts apps in a group of its own, and an app moves between windows (`feat/arcadia-library`, 2026-12-18)

Follows `decisions/2026-12-17-single-space-default.md` and `decisions/2026-12-18-activation-space-reclaim.md`.

## What happened

Tirth saw the Dock come up as apps opened, on the real Mac at 16:18 on 2026-12-18. The log showed the cause.

- **The second window.** At 16:18:21 a ⌘N opened a second Margin window in its own full-screen Space. That window asked
  for the item shown, Antigravity.
- **Only one group.** The engine kept a single group, the first window's. Every check of a member compared the group's
  window with the window asking now (`memberIntact` and `verifiedPair` used `marginWindow`). So Antigravity, a member
  of the first window's group, read as "not intact" and couldn't leave the group ("not taken out of the single Space:
  … member intact false").
- **A broken group.** Its tile was then taken out of the first window's Space halfway, with its window in no Space. From
  then on, that group never verified again.
- **One app at a time.** Each time the person came back to the first window's Space, macOS made the next parked app
  the front one. That was iBooks, HostsMachine, Freeform, then Music. Margin showed it as "opened by the person", and
  the show failed ("its window didn't come into Margin's Space"). The app's tile left the Space and its window landed
  on Desktop 1. That made Desktop 1 current, with the Dock showing for 1–2 s each time and no cover up.

**The opens themselves weren't the cause.** During a covered open the Desktop can also become current under Margin's
cover (Music's activation at 16:16:16), and the Dock comes up there. The cover holds it out of sight.

That was measured on the real Mac. A red panel in Margin's cover Space was put up at level 100, and a regular app
ordered a window on Desktop 1 so the Dock switched there and slid in. Every frame captured stayed red, through the
slide. Tirth watched the same test and saw only red.

## Decision

- **One group per Margin window.** The groups are keyed by each window's full-screen Space (`groups`). Every check of
  a member reads its own group and its own window (`groups[d.space]`, `d.shell`). This holds whichever window is asking.
  - The checks that need the window asking now still check it: the layout, a warm switch, the admission's `current()`,
    and `groupAlreadyFront`.
  - A warm switch only happens within the asking window's own group.
- **One window hosts at a time.** This is as before: the others show their item's card. A member parks where it is,
  under its own window's page.
- **An app asked for by another window moves there.**
  - It leaves its group the usual way (`returnDirect`, its spare, its window back on its Desktop).
  - It is taken into the asking window's group from that Desktop (`departedTo`), by the Dock's add-tile or a
    companion's pair.
  - It never counts as a warm switch: the same page area on the same display reads as placed already. So its move runs
    under the freeze, then the admission's cover.
- **An app lent by Open in Margin moves the same way.** Margin itself took it out of the first group, so it is lent
  again from its Desktop. It never ends up in window mode, which can't reach a full-screen Space on 27.3.
- **Groups settle and retire one by one.** Each group is settled and retired on its own. One group not verified never
  holds the others. Each empty group is retired at the quit.
- **At Margin's quit, per group.** Each group's members are moved out at once, and its last member leaves as that
  group's final pair.
- **⌘N stays Margin's.** It is still Margin's "new window" while a hosted app is in front. Tirth meant it so.

## Tests

The tests use a second Margin window in a full-screen Space of its own (the stand-in plays a Margin window's Space
other than the first). Each one runs with both the companion's pair and the Dock's add-tile.

- **An app Margin started:**
  - Shown in the second window, it leaves the first window's group, whose other member stays there.
  - It joins the second window's group, placed.
  - Back in the first window, that window's own member is shown, and the moved app is taken back.
  - The second window's Space is left as it was.
- **Margin's quit with a member in each group:** both are given back, and each Space is left holding only its window.
- **An app lent by Open in Margin:**
  - It moves to the second window's group and back, a tile in each.
  - At Margin's quit it's given back to its Desktop and never asked to quit.

## Not changed

- **A member whose tile is gone with its window in no Space** stays a member, as before. This means its group fails
  every check until it's read again.
  - The case came only from this bug.
  - Forgetting it on that read alone could drop a member that is mid-transition.
