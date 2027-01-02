// Another app Margin sends the person to: a browser's extensions, a page of System Settings. It comes in front of Margin and
// stays where they are, whichever of the two is macOS's active app as the button is pressed (Margin's page takes a press without
// becoming that), and whether that app runs already or not. macOS lets an app pass on its own turn only, so Margin takes it
// first; an app asked before it could take its turn is asked again until it's in front. With a third app the active one macOS
// refuses both (System Settings came up behind Safari's settings, a new person's first minutes, 2026-12-31): by the window
// server then.
//
// One that had no window to be seen before Margin opened it is the step's alone: it goes out of sight again once the step is done.

import AppKit

enum OpensOver {
    // Its windows come up on Margin's Desktop for a while, not on the person's (HostOutside.swift `invites`).
    static var invites: (String) -> Void = { _ in }
    static var fronts: (pid_t) -> Bool = { _ in false } // that app the front one with its windows, by the window server
    static var there: () -> Void = {} // it's in front: Margin's own windows go under it (macOS says nothing of one that already was)
    private static var asking = 0
    private static var guests: [String: pid_t] = [:] // opened by Margin alone, by bundle
    private static let most = 8.0

    static func app(_ bundle: String, pid: pid_t? = nil, here: Bool = true, _ opens: @escaping () async -> Void = {}) { Task { await comes(bundle, pid: pid, here: here, opens) } }
    // A file of the person's, or an address, in the app it opens in; files shown in Finder. Those are where their apps are:
    // Margin takes them there (HostOutside.swift).
    static func open(_ url: URL) {
        guard let app = NSWorkspace.shared.urlForApplication(toOpen: url), let bundle = Bundle(url: app)?.bundleIdentifier, bundle != Bundle.main.bundleIdentifier else {
            NSWorkspace.shared.open(url)
            return
        }
        self.app(bundle, here: false) { NSWorkspace.shared.open(url) }
    }
    static func reveal(_ url: URL) { app("com.apple.finder", here: false) { NSWorkspace.shared.activateFileViewerSelecting([url]) } }

    // `pid`: that one of them, where Margin runs one of its own too.
    static func comes(_ bundle: String, pid: pid_t? = nil, here: Bool = true, _ opens: () async -> Void) async {
        guard !PrivateCalls.inTests else { return }
        asking += 1
        let mine = asking, was = NSWorkspace.shared.frontmostApplication?.processIdentifier
        let guest = here && isGuest(NSRunningApplication.runningApplications(withBundleIdentifier: bundle).filter { !$0.isTerminated }.map(\.isHidden))
        if here { invites(bundle) }
        if !NSApp.isActive { NSApp.activate() }
        NSApp.yieldActivation(toApplicationWithBundleIdentifier: bundle)
        await opens()
        let t0 = ProcessInfo.processInfo.systemUptime
        var asked = -1.0
        while mine == asking, case let now = ProcessInfo.processInfo.systemUptime, now - t0 < most {
            let its = NSRunningApplication.runningApplications(withBundleIdentifier: bundle).first { !$0.isTerminated && (pid == nil || $0.processIdentifier == pid) }
            if guest, let its { guests[bundle] = its.processIdentifier }
            switch next(front: NSWorkspace.shared.frontmostApplication?.processIdentifier, its: its?.processIdentifier, own: ProcessInfo.processInfo.processIdentifier, was: was) {
            case .there: return there()
            case .elsewhere: return Diagnostics.note("\(bundle): the person went on to another app before it was in front")
            case .ask:
                guard let its, now - asked > 0.5 else { break }
                let again = asked >= 0
                asked = now
                if its.isHidden { its.unhide() }
                if !again || !fronts(its.processIdentifier) { its.activate(from: .current) }
            }
            try? await Task.sleep(nanoseconds: 100_000_000)
        }
        if mine == asking { Diagnostics.warn("\(bundle): not in front \(Int(most)) s after it was opened") }
    }

    // Its step is done: hidden, if it's Margin's alone. Safari, started for its Extensions, comes with a window of its own, and
    // both stayed behind Margin's for the rest of the first steps, System Settings after them (a new person's Mac, 2027-01-02).
    // Nothing in it is closed, and Margin brings it back for the next step, or for a page.
    static func leaves(_ bundle: String) {
        guard let pid = guests.removeValue(forKey: bundle), let its = NSRunningApplication(processIdentifier: pid),
              its.bundleIdentifier == bundle, !its.isTerminated, !its.isHidden else { return }
        Diagnostics.note("\(bundle): its step is done: out of sight\(its.hide() ? "" : " (refused)")")
    }
    // None of it ran, or every one was hidden: the person had nothing of it in view.
    nonisolated static func isGuest(_ hidden: [Bool]) -> Bool { hidden.allSatisfy { $0 } }

    enum Next { case there, elsewhere, ask }
    // `was`: the app in front as the button was pressed. Anything else but Margin and the one asked for is the person's own doing.
    nonisolated static func next(front: pid_t?, its: pid_t?, own: pid_t, was: pid_t?) -> Next {
        if let its, front == its { return .there }
        return front == nil || front == own || front == was ? .ask : .elsewhere
    }
}
