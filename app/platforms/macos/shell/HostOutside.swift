// The apps that aren't Margin's, opened while Margin's own Desktop is shown: by the Dock, a notification, Spotlight. macOS
// opens a window on the Desktop that's shown, so theirs came up over Margin's page. They go on the person's Desktop instead,
// and macOS goes there with them, as it does from an app's full screen.
//
// The app is told which Desktop its windows are on (`HostSystem.assign`, as Margin's own apps are) before it has one, and
// freed as soon as it's there: nothing is kept to it. One whose windows are on other Desktops already is left to macOS, which
// goes to them. Without the private call: as macOS has it.

import CoreGraphics
import Foundation

extension HostEngine {
    // An app on its way to the person's Desktop. (`asked`: the Desktop it was told.)
    struct Outside { var app: HostApp; var asked: UInt64 = 0; var wasFront = false }
    private static let startsWithin = 20.0, comesWithin = 2.5, every = 0.03

    // One Margin itself sends the person to (a step of its set-up, a card's button: OpensOver.swift): its windows come up here, in
    // front of Margin. Sent to the person's Desktop as any other's, System Settings was opened out of sight behind Margin, and
    // the display went there seconds later (2026-12-31).
    func invites(_ bundle: String) { invited[bundle] = sys.now() + 600 }

    // Opened, not running before. (macOS says so before the app has done anything.)
    func outsideStarts(_ pid: pid_t) { outside(pid, starts: true) }
    // In front, and none of Margin's.
    func outsideFront(_ pid: pid_t) {
        outsideFronted = pid
        outside(pid, starts: false)
        outsiders[pid]?.wasFront = true
    }

    // A window of one over Margin's, seen as the windows are looked at: opened by an app that was in front already.
    func outsideOver(_ w: ServerWindow) {
        guard isFront(w.pid) else { return }
        if outsideSeen.count > 200 { outsideSeen = [] }
        outsideSeen.insert(w.number)
        outside(w.pid, starts: false)
    }

    private func outside(_ pid: pid_t, starts: Bool, tries: Int = 30) {
        guard !quitting, !hidden, pid != own, outsiders[pid] == nil, ownShown != nil else { return }
        guard let app = sys.app(pid: pid) else {
            // (Said to start before the list of apps has it: it was in front by then, and taken for one that ran before, 2026-12-24.)
            if starts, tries > 0 { Task { await sys.sleep(0.01); outside(pid, starts: true, tries: tries - 1) } }
            return
        }
        let bundle = app.bundleId, starts = starts || app.launchedAt.map { Date().timeIntervalSince1970 - $0 < 3 } == true
        guard !DesktopLook.system.contains(bundle), invited[bundle].map({ $0 > sys.now() }) != true, !isMargins(pid, bundle), !(sys.keepsDesktop(bundle: bundle)) else { return }
        guard starts || sys.policy(pid: pid) == .regular else { return }
        outsiders[pid] = Outside(app: HostApp(pid: pid, bundleId: bundle, launchedAt: nil), wasFront: starts && outsideFronted == pid)
        Task { await goesOut(pid, starts: starts) }
    }
    // Margin's Desktop, while it's the one shown.
    private var ownShown: UInt64? {
        guard let space = ownDesktop?(), space != 0, sys.currentSpace(onDisplayOf: space) == space else { return nil }
        return space
    }
    private func isMargins(_ pid: pid_t, _ bundle: String) -> Bool {
        itsApps.contains(pid) || opening.keys.contains(HostTarget.app(bundle).id) || browserStarts[bundle] != nil || bundle == options.safariBundle && (safari != nil || safariStarting != nil)
    }

    private func goesOut(_ pid: pid_t, starts: Bool) async {
        let t0 = sys.now(), until = t0 + (starts ? Self.startsWithin : Self.comesWithin)
        let byPerson = starts || clickedOutside()
        var to: UInt64 = 0, told = -10.0, since: Double?, asked = false
        defer { outsiders[pid] = nil }
        while sys.now() < until, !quitting, sys.processRuns(pid: pid), let app = sys.app(pid: pid), !isMargins(pid, app.bundleId) {
            // (A helper with no Dock icon: nobody opened that.)
            if starts, sys.policy(pid: pid) == .accessory { break }
            guard let own = ownShown ?? ownDesktop?(), own != 0 else { break }
            let its = (sys.serverWindows(pid: pid) ?? []).filter { $0.isWindow && sys.orderedIn(window: $0.number) == true }
                .map { (window: $0, on: Set(sys.spaces(window: $0.number) ?? [])) }.filter { !$0.on.isEmpty }
            let here = its.contains { $0.on == [own] }, others = its.filter { !$0.on.contains(where: isOwn) }
            // (On every Desktop, by the person's choice.)
            if its.contains(where: { $0.on.count > 1 }) { break }
            if to == 0 {
                guard ownShown != nil else { break }
                // Where its other windows are, all on one Desktop; none: the one the person was on.
                let there = Set(others.flatMap(\.on)), one = there.first ?? homeDesktop?() ?? 0
                guard there.count < 2, one != 0, !isOwn(one), sys.spaceExists(one) != false, sys.spaceType(one) == ManagedSpace.desktopType else { break }
                if !here, !there.isEmpty {
                    if !byPerson { break }
                    to = one // (there already: only to go to)
                } else if !here, !starts, sys.onScreenWindows()?.contains(where: { $0.pid == pid && $0.alpha > 0 }) == true {
                    break // (a panel of its is up here, no window)
                } else if sys.assign(app, to: one) { // (not known to macOS at once as it starts)
                    (to, told) = (one, sys.now())
                    outsiders[pid]?.app = app
                    outsiders[pid]?.asked = one
                }
            } else if starts, sys.now() - told > 0.1, since == nil {
                _ = sys.assign(app, to: to)
                told = sys.now()
            }
            if to != 0, !here, let first = others.min(by: { $0.window.order < $1.window.order })?.window {
                if since == nil { since = sys.now(); note("\(app.bundleId): another app's window, on the person's Desktop \(ms(t0)) ms after it was opened") }
                // (One opened in the background isn't gone to. Another app having quit a while before, macOS makes Margin the front
                // one again a moment after this one: gone to all the same, unless the person has clicked something since.)
                guard ownShown != nil, let since, isFront(pid) || byPerson && outsiders[pid]?.wasFront == true && sys.clicked(within: sys.now() - t0 - 0.05) == nil else { break }
                // macOS goes there by itself, or once it's said again (one that was minimized, with Stage Manager on).
                if !asked, !starts || sys.now() - since > 0.1 { asked = true; _ = sys.becomesFront(pid: pid, window: first.number) }
                // (On its way there its window is on the screen at once, sliding in with its Desktop.)
                let goes = sys.onScreenWindows()?.contains { $0.number == first.number } ?? false
                if sys.now() - since > (goes ? 0.8 : 0.4) { note("\(app.bundleId): macOS didn't go to it"); goesHomeWith?(); break }
            }
            await sys.sleep(Self.every)
        }
        guard let o = outsiders[pid], o.asked != 0 else { return }
        // (Its windows stay where they are; the next one opens wherever the person is then.)
        await sys.sleep(0.5)
        if !isMargins(pid, o.app.bundleId) { _ = sys.assign(o.app, to: 0) }
    }
    // A click on a Dock icon or a notification until just now: that's what brought the app in front, not another one's end.
    private func clickedOutside() -> Bool {
        guard let at = sys.clicked(within: 1), let screen = sys.screens().first(where: { $0.all.contains(at) })?.all else { return false }
        let side = CFPreferencesCopyAppValue("orientation" as CFString, "com.apple.dock" as CFString) as? String
        if (side == "left" ? at.x - screen.minX : side == "right" ? screen.maxX - at.x : screen.maxY - at.y) < 150 { return true }
        // (Its window is as large as the display while a notification is up.)
        let notes = Set(sys.running(bundleId: "com.apple.notificationcenterui").map(\.pid))
        return at.x > screen.maxX - 420 && !notes.isEmpty && sys.onScreenWindows()?.contains { notes.contains($0.pid) && $0.alpha > 0 && $0.bounds.contains(at) } == true
    }
    // Margin quits: none is kept to a Desktop.
    func freesOutsiders() { for o in outsiders.values where o.asked != 0 { _ = sys.assign(o.app, to: 0) } }
}
