// Apps that aren't Margin's, opened while its own Desktop is shown (HostOutside.swift), on the stand-in's world
// (fake-host-world.swift): on the person's Desktop, and the display goes there with them.

import AppKit

private let theirs = FakeHostWorld.desktop, here = FakeHostWorld.marginSpace, other = "test.Other"

@MainActor func outsideAppsTests() {
    // One Margin opens for the person (OpensOver): in front, or on their way elsewhere, or asked for once more.
    do {
        let own: pid_t = 1, its: pid_t = 7, was: pid_t = 5
        func next(_ front: pid_t?, _ pid: pid_t? = its) -> OpensOver.Next { OpensOver.next(front: front, its: pid, own: own, was: was) }
        check("opened for the person: in front: done", next(its) == .there)
        check("opened for the person: Margin, or the app from before, in front still: asked again", next(own) == .ask && next(was) == .ask && next(nil) == .ask)
        check("opened for the person: not started yet: asked again", next(own, nil) == .ask)
        check("opened for the person: they went to another app: left there", next(9) == .elsewhere && next(9, nil) == .elsewhere)
        check("opened for the person: the step's alone if it didn't run, or was hidden", OpensOver.isGuest([]) && OpensOver.isGuest([true]) && OpensOver.isGuest([true, true]))
        check("opened for the person: theirs, with a window of it in view before", !OpensOver.isGuest([false]) && !OpensOver.isGuest([true, false]))
    }
    // Margin allowed on every website in Safari, as each profile's copy says it.
    do {
        let mine = SafariProfiles.defaultMargin
        check("every website: the profile pages open in says so for itself", Shell.allSites([mine: false, "work": true], in: nil) == false && Shell.allSites([mine: false, "work": true], in: "work"))
        check("every website: that one not heard yet: another's yes will do", Shell.allSites(["work": true], in: nil) && !Shell.allSites([:], in: nil) && !Shell.allSites(["work": false], in: "home"))
    }
    // Safari's own settings that suit Margin, as Safari has them saved.
    do {
        let id = marginExtensionIdentifier + " (TEAM)", tabs = SafariSetup.pages[0], windows = SafariSetup.pages[1]
        func has(_ wish: SafariSetup.Wish, _ saved: [String: Any]) -> Bool { SafariSetup.has(wish, saved: { saved[$0] }) }
        check("safari's settings: Compact only where it's the one saved", has(.compact, ["TabBarStyle": 1]) && !has(.compact, ["TabBarStyle": 0]) && !has(.compact, ["TabBarStyle": 2]) && !has(.compact, [:]))
        check("safari's settings: Compact as Safari 27.0 has it saved, its newer word first", has(.compact, ["ShowStandaloneTabBar": false]) && !has(.compact, ["ShowStandaloneTabBar": true])
            && !has(.compact, ["TabBarStyle": 2, "ShowStandaloneTabBar": false]) && has(.compact, ["TabBarStyle": 1, "ShowStandaloneTabBar": true]))
        check("safari's settings: Margin for new windows and for new tabs, both", has(.newTabs, [tabs: ["DefaultProfile": id], windows: ["DefaultProfile": id]])
            && !has(.newTabs, [tabs: ["DefaultProfile": id]]) && !has(.newTabs, [tabs: ["DefaultProfile": id], windows: ["DefaultProfile": "other"]]) && !has(.newTabs, [:]))
    }
    // The card beside an app's window: at its right, else its left, else over it, never off the display.
    do {
        let size = NSSize(width: 280, height: 200), screen = NSRect(x: 0, y: 0, width: 1400, height: 900)
        func at(_ x: CGFloat, _ width: CGFloat, top: CGFloat = 800) -> NSPoint { StepCard.place(size, beside: NSRect(x: x, y: top - 500, width: width, height: 500), in: screen) }
        check("the card: beside the window, its top level with it", at(100, 700) == NSPoint(x: 812, y: 600) && at(600, 700) == NSPoint(x: 308, y: 600))
        check("the card: no room beside it: over its right edge", at(100, 1200) == NSPoint(x: 1108, y: 600))
        check("the card: never below the display", at(100, 700, top: 120).y == 0 && at(100, 700, top: 990).y == 700)
        check("the card: an app that starts slowly is waited for, one that never comes isn't", StepCard.givenUp(160, begun: 100, last: nil) == nil && StepCard.givenUp(221, begun: 100, last: nil) != nil)
        check("the card: a moment without a window isn't the end, its window closed is", StepCard.givenUp(104, begun: 1, last: 100) == nil && StepCard.givenUp(106, begun: 1, last: 100) != nil)
        check("the card: Safari's steps, only the ones that are left", StepCard.Words.extensions(on: false).lines.count == 3 && StepCard.Words.extensions(on: true).lines.count == 2)
    }
    func rig(_ set: (HostRig) -> Void = { _ in }) -> HostRig {
        let r = HostRig()
        (r.world.goesAlong, r.world.sendsOutside) = (true, true)
        r.open("Notes")
        r.pass(1)
        set(r)
        return r
    }
    func spaces(_ r: HostRig, _ pid: pid_t) -> [[UInt64]] { r.world.windows(of: pid).compactMap { r.world.wins[$0]?.spaces } }
    // The Dock icon of one that doesn't run.
    do {
        let r = rig(), pid = r.world.personOpens(other)
        r.pass(0.3)
        check("outside: an app opened from Margin's Desktop has its window on the person's", spaces(r, pid) == [[theirs]], "\(spaces(r, pid)) \(r.world.calls.suffix(6))")
        r.pass(1)
        check("outside: ...and the display goes there with it", r.world.current == theirs && r.world.front == pid && r.margin.wentHome == 0, "\(r.world.current) \(String(describing: r.world.front))")
        r.pass(1)
        check("outside: ...kept to no Desktop after", r.world.assigned[pid] == nil && r.engine.outsiders.isEmpty, "\(r.world.assigned)")
        check("outside: ...what Margin holds stays where it is", spaces(r, r.pid("Notes")) == [[here]], "\(spaces(r, r.pid("Notes")))")
    }
    // Said to start before the list of apps has it, and in front by then, the front taken back at once.
    do {
        let r = rig(), pid = r.world.personOpens(other, listed: 0.12)
        r.world.after(0.125) { r.world.comesFront(FakeHostWorld.own, windows: false) }
        r.pass(2)
        check("outside: one the list of apps has late: there all the same", spaces(r, pid) == [[theirs]] && r.world.current == theirs, "\(spaces(r, pid)) \(r.world.current)")
    }
    // One that's slow: told again and again until its window is there.
    do {
        let r = rig(), pid = r.world.personOpens(other, takes: 8)
        r.pass(10)
        check("outside: one that takes 8 s to open its window: on the person's Desktop too", spaces(r, pid) == [[theirs]] && r.world.current == theirs, "\(spaces(r, pid)) \(r.world.current)")
    }
    // Opened in the background (`open -g`, one that starts by itself).
    do {
        let r = rig(), pid = r.world.personOpens(other, front: false)
        r.pass(2)
        check("outside: one opened in the background: on the person's Desktop, Margin's still shown", spaces(r, pid) == [[theirs]] && r.world.current == here, "\(spaces(r, pid)) \(r.world.current)")
        r.shows("outside: ...and what was shown", "Notes")
    }
    // Margin made the front one again by macOS a moment after: gone to all the same. Not once the person has clicked in Margin.
    for clicks in [false, true] {
        let r = rig(), pid = r.world.personOpens(other, takes: 0.4)
        r.world.after(0.25) { if clicks { r.world.personClicks(r.window("Notes")) } else { r.world.comesFront(FakeHostWorld.own, windows: false) } }
        r.pass(2)
        check("outside: \(clicks ? "the person back in Margin meanwhile: left there" : "the front taken back by macOS as it starts: the display goes to it all the same")",
              spaces(r, pid) == [[theirs]] && r.world.current == (clicks ? here : theirs), "\(spaces(r, pid)) \(r.world.current)")
    }
    // One that runs with no window: a new one as its icon is clicked.
    do {
        let r = rig(), pid = r.world.start(other, windows: 0)
        r.world.comesFront(pid)
        r.world.after(0.3) { r.world.newWindow(of: pid) }
        r.pass(2)
        check("outside: a running app's new window: on the person's Desktop, the display there", spaces(r, pid) == [[theirs]] && r.world.current == theirs, "\(spaces(r, pid)) \(r.world.current)")
    }
    // One Margin itself sends the person to (System Settings, from its set-up): here, in front of Margin, not seconds later on the
    // person's Desktop; also as it's gone back to. Any other goes there still.
    do {
        let r = rig(), w = r.world
        r.engine.invites(other)
        let pid = w.personOpens(other)
        r.pass(2)
        check("outside: one Margin sent the person to: on Margin's Desktop, in front", spaces(r, pid) == [[here]] && w.current == here && w.front == pid, "\(spaces(r, pid)) \(w.current)")
        w.personTabs(to: FakeHostWorld.own)
        r.pass(1)
        w.personTabs(to: pid)
        r.pass(2)
        check("outside: ...gone back to: there still", spaces(r, pid) == [[here]] && w.current == here, "\(spaces(r, pid)) \(w.current)")
    }
    // Its windows all on another Desktop of the person's: the new one with them.
    do {
        let r = rig { $0.world.spaceTypes[77] = 0 }, pid = r.world.start(other, in: 77)
        r.world.comesFront(pid)
        r.world.newWindow(of: pid, in: here)
        r.pass(2)
        check("outside: a new window of one with windows on another Desktop: there with them", spaces(r, pid) == [[77], [77]], "\(spaces(r, pid))")
    }
    // On two others: none of them is moved.
    do {
        let r = rig { $0.world.spaceTypes[77] = 0 }, pid = r.world.start(other, in: 77)
        r.world.newWindow(of: pid, in: theirs)
        r.world.comesFront(pid)
        r.world.newWindow(of: pid, in: here)
        r.pass(2)
        check("outside: one with windows on two Desktops: none moved", Set(spaces(r, pid)) == [[77], [theirs], [here]], "\(spaces(r, pid))")
    }
    // Only in front as another app quit: the display stays. By a click on its Dock icon: there.
    for clicks in [false, true] {
        let r = rig(), pid = r.world.start(other)
        if clicks { (r.world.pointerAt, r.world.clickedAt) = (CGPoint(x: 700, y: FakeHostWorld.screen.maxY - 40), r.world.clock) }
        r.world.comesFront(pid, windows: false)
        r.pass(1.5)
        check("outside: one with its window on the person's Desktop in front \(clicks ? "by its Dock icon: the display goes there" : "by itself: the display stays")", (r.world.current == theirs) == clicks && !r.world.calls.contains("assign \(pid) \(theirs)"), "\(r.world.current) \(r.world.calls.suffix(5))")
    }
    // macOS doesn't go there: asked for.
    do {
        let r = rig { $0.world.goesAlong = false }, pid = r.world.personOpens(other)
        r.pass(2)
        check("outside: macOS doesn't go to it by itself: Mission Control does", r.margin.wentHome == 1 && r.world.current == theirs && spaces(r, pid) == [[theirs]], "\(r.margin.wentHome) \(r.world.current)")
    }
    // A window it opens while it's in front already.
    do {
        let r = rig(), pid = r.world.start(other, windows: 0, front: true)
        r.pass(4)
        r.world.newWindow(of: pid, in: here)
        r.pass(2)
        check("outside: the front app's next window over Margin: on the person's Desktop", spaces(r, pid) == [[theirs]] && r.world.current == theirs, "\(spaces(r, pid)) \(r.world.current)")
    }
    // Left to macOS: one the person gave a Desktop, the system's own, a helper with no Dock icon, and all while another Desktop
    // is shown or Margin has none of its own.
    do {
        let r = rig { $0.world.keepers = [other] }, pid = r.world.personOpens(other)
        r.pass(1)
        check("outside: one the person gave a Desktop is left to macOS", !r.world.calls.contains { $0.hasPrefix("assign \(pid) ") }, "\(r.world.calls.suffix(4))")
        let system = r.world.personOpens("com.apple.dock"), helper = r.world.start("test.Helper", policy: .accessory, in: here)
        r.world.comesFront(helper)
        r.pass(1)
        check("outside: ...and the system's own and a helper", !r.world.calls.contains { $0.hasPrefix("assign \(system) ") || $0.hasPrefix("assign \(helper) ") }, "\(r.world.calls.suffix(4))")
        r.world.personSwipes(to: theirs)
        let away = r.world.personOpens("test.Away")
        r.pass(1)
        check("outside: ...and any while the person is on another Desktop", !r.world.calls.contains { $0.hasPrefix("assign \(away) ") }, "\(r.world.calls.suffix(4))")
    }
    // One Margin opens is Margin's.
    do {
        let r = rig()
        r.open("TextEdit")
        r.pass(1)
        r.shows("outside: one opened in Margin stays in Margin", "TextEdit")
        check("outside: ...on its Desktop", spaces(r, r.pid("TextEdit")) == [[here]] && r.engine.outsiders.isEmpty, "\(spaces(r, r.pid("TextEdit")))")
    }
    // Margin quits meanwhile: nothing kept to a Desktop.
    do {
        let r = rig(), pid = r.world.personOpens(other, takes: 5)
        r.pass(0.5)
        check("outside: an app on its way is told the person's Desktop", r.world.assigned[pid] == theirs, "\(r.world.assigned)")
        r.quit()
        check("outside: ...and freed as Margin quits", r.world.assigned[pid] == nil && r.world.processRuns(pid: pid), "\(r.world.assigned)")
    }
}
