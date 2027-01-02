// Margin on a Desktop of its own, the person's own left as it is: made as Margin opens, right after the one it was opened on,
// and gone as it quits. All of what macOS does for it (DesktopCalls.swift) goes on under a cover of Margin's, so that none of it
// is seen. Whatever doesn't go as it should: Margin opens on the Desktop shown, as without one.
//
// Another window of Margin's has another one, right after the one it was opened on, and the person goes from one to the other as
// between any Desktops. It goes as that window does.
//
// One thing at a time: what's asked meanwhile comes after it. And never longer than `atMost`: then the cover goes, whatever
// macOS is still at, and what comes of it later is only cleared away.

import AppKit

final class OwnDesktop {
    nonisolated static let key = "MarginOwnDesktop" // its uuid: one a crash left is used again
    nonisolated static let moreKey = "MarginOwnDesktops" // ...the others': those are taken away again
    static let off = "MarginNoOwnDesktop" // YES: none, for measuring without
    private static let failed = "MarginOwnDesktopFailed"
    private static let atMost = 3.0, quitAtMost = 4.0, movesAtMost = 4.0
    private let calls: DesktopCalls? = UserDefaults.standard.bool(forKey: OwnDesktop.off) ? nil : DesktopCalls()
    private let queue = DispatchQueue(label: "margin.own-desktop", qos: .userInteractive)
    // Each of Margin's windows has its own, under a number of Margin's (`MarginWindowController.desk`). `at`: the one in use.
    private(set) var all: [Int: UInt64] = [:] { didSet { if all.keys != oldValue.keys { changed() } } }
    private(set) var at = 0
    var id: UInt64 { all[at] ?? 0 } // 0: none
    private var ours: Set<UInt64> { Set(all.values).union(left) }
    private var left: Set<UInt64> = [] // no window's any more, and not to be taken away yet: with the next one
    private var last = 0
    private(set) var home: UInt64 = 0 // the one the person was on last
    var homeNow: UInt64 { its.flatMap { $0.display.home(last: home, beside: id, own: ours) } ?? home } // (gone by now, the one beside Margin's)
    // What Margin holds: its windows there are no sign that the person has that Desktop for their own by now.
    var held: () -> Set<pid_t>
    var near: () -> Void = {} // shown, Mission Control still on its way out: the Dock goes meanwhile, seen by nobody
    var came: () -> Void = {} // there: what Margin holds goes on it too
    var lost: () -> Void = {} // it's gone, by the person or with the last window: what Margin holds is on no Desktop in particular any more
    var changed: () -> Void = {} // there's one more, or one less
    var taken: (Int) -> Void = { _ in } // one of several taken away by the person: its window goes to the one in use
    var windows: () -> [Int: [Int]] = { [:] } // Margin's own windows, by the number of their Desktop
    init(held: @escaping () -> Set<pid_t> = { [] }) { self.held = held }

    private var work: DesktopCalls.Work? // under way
    private var asked = false // the last one came as far as asking for Mission Control (else the person was in it)
    private var hung = false // ...or not that far, since the Dock hung
    private var refused = false // none, for want of the permission
    private(set) var missed = false // ...or it didn't come: again as Margin's icon is clicked
    private var afterAll = false // Margin's window is open already as it's made
    private(set) var heading: UInt64 = 0 // ...then the new one's, till it's shown
    private var entering = false
    private var next: [() -> Void] = [] // asked meanwhile, in that order
    private var quitting = false
    var isAtWork: Bool { work != nil || arriving }
    private func asks(_ body: @escaping () -> Void) { if work == nil, !entering { body() } else { next.append(body) } }
    private func goesOn() {
        while work == nil, !entering, !next.isEmpty { next.removeFirst()() }
    }

    // (Looked for on every display: a monitor that's gone leaves its Desktops to another.)
    private var its: (display: DesktopCalls.Display, on: CGDirectDisplayID)? { id == 0 ? nil : calls?.find { $0.id == id } }
    var there: Bool { its != nil }
    // (Nil too where all displays share their Desktops: it's on none in particular.)
    var display: CGDirectDisplayID? { display(of: at) }
    func display(of n: Int) -> CGDirectDisplayID? {
        guard let space = all[n], !(NSScreen.screens.count > 1 && calls?.displays().count == 1) else { return nil }
        return calls?.find { $0.id == space }?.on
    }
    // One of Margin's is.
    var isShown: Bool { seen() != nil }
    private func seen() -> (display: DesktopCalls.Display, on: CGDirectDisplayID)? {
        let shown = all.isEmpty ? nil : calls?.displays().first { d in all.values.contains(d.current) }
        return shown.flatMap { d in calls?.find { $0.id == d.current } }
    }
    func isShown(_ n: Int) -> Bool { all[n].map { space in calls?.displays().contains { $0.current == space } == true } ?? false }
    var isGone: Bool { id != 0 && work == nil && !quitting && !there } // taken away, and not looked at yet (`spaceChanged`)
    private var filled: [UInt64: Bool] = [:] // (`One.looks`)

    // ---- which of its windows is on which ----

    // Margin's own process kept on its one Desktop, or, with several, each window on its own.
    private func keeps() {
        gathered = false
        calls?.keep(on: all.count == 1 ? id : 0)
        homes()
    }
    // Hidden, macOS brings all of Margin's windows out again on the Desktop shown: till then they're all kept on the one in use,
    // where Margin comes back, and each goes to its own as that's there.
    private var gathered = false
    func gathers() {
        guard all.count > 1, !quitting, id != 0 else { return }
        gathered = true
        calls?.keep(on: id)
    }
    func spreads() { if gathered { keeps() } }
    func homes() {
        guard let calls, all.count > 1, !gathered, !quitting else { return }
        for (n, its) in windows() { if let space = all[n] { calls.put(its, on: space) } }
    }
    func places(_ windows: [Int]) { if let calls, all.count > 1, !gathered, !quitting, id != 0 { calls.put(windows, on: id) } }
    // The window in use is on that one (two displays, each with one of Margin's shown, or it's on its way there).
    func uses(_ n: Int) {
        guard n != at, all[n] != nil else { return }
        at = n
    }

    // ---- kept for the next start, should this run end without them gone ----

    private var uuids: [UInt64: String] = [:]
    private nonisolated static func kept() -> [String] {
        ([UserDefaults.standard.string(forKey: key) ?? ""] + (UserDefaults.standard.stringArray(forKey: moreKey) ?? [])).filter { !$0.isEmpty }
    }
    private nonisolated static func keep(_ all: [String]) {
        if let first = all.first { UserDefaults.standard.set(first, forKey: key) } else { UserDefaults.standard.removeObject(forKey: key) }
        if all.count > 1 { UserDefaults.standard.set(Array(all.dropFirst()), forKey: moreKey) } else { UserDefaults.standard.removeObject(forKey: moreKey) }
    }
    private nonisolated static func remembers(_ uuid: String) { if !uuid.isEmpty, !kept().contains(uuid) { keep(kept() + [uuid]) } }
    private nonisolated static func forgets(_ uuid: String?) { keep(kept().filter { $0 != uuid }) }
    private func isOver(_ space: UInt64) {
        Self.forgets(uuids.removeValue(forKey: space) ?? nil)
        for (n, its) in all where its == space { all[n] = nil }
        left.remove(space)
    }

    // ---- Margin opens ----

    // On its way to its own Desktop: what Margin orders in waits for it (`whenThere`), its page loads meanwhile. Until Mission
    // Control is gone too: ordered in under that, the page counted as covered and wasn't drawn for a second and more.
    private(set) var arriving = false
    private var waiting: [() -> Void] = []
    func whenThere(_ body: @escaping () -> Void) {
        guard !quitting else { return }
        if arriving { waiting.append(body) } else { body() }
    }
    private func arrived() {
        StartTrace.mark(id == 0 ? "no Desktop of its own: on the one shown" : "its own Desktop there")
        (arriving, entering, afterAll) = (false, false, false)
        let all = waiting
        waiting = []
        for f in all { f() }
        goesOn()
    }
    // Margin's window opened without one, the permission not given yet, and it is by now. True: on its way.
    func entersAfterAll(setUp: Bool = false) -> Bool {
        guard id == 0, setUp || refused || missed, DesktopCalls.allowed, !isAtWork, !quitting else { return false }
        afterAll = true
        enter()
        return true
    }
    // What's open already goes on the new Desktop before that's shown. (It was on an app's full screen, Margin opened over that
    // while the Dock hung: shown first, macOS went back there after Margin's own windows, 2026-12-24.) Waited for a moment, on
    // the queue that asks.
    private nonisolated func sends(to space: UInt64) {
        let sent = DispatchSemaphore(value: 0)
        DispatchQueue.main.async { MainActor.assumeIsolated {
            if !self.quitting { self.heading = space; self.came(); self.calls?.keep(on: space) }
            sent.signal()
        } }
        _ = sent.wait(timeout: .now() + 0.3)
        usleep(50_000)
    }
    // Under the cover, which stays (`uncover`). None to be had: the one shown. (`ahead`: before there's a window to go on it, at a
    // start, Shell `asksDesktop`; the first window's own ask is that one then.)
    private var isAhead = false
    func enter(ahead: Bool = false) {
        guard !quitting else { return }
        if isAhead { isAhead = false; return }
        isAhead = ahead
        StartTrace.mark("its own Desktop asked for")
        arriving = true
        asks { [self] in entering = true; enters() }
    }
    private func enters(waited: Double = 0, sure: Bool = false) {
        guard !quitting else { return arrived() }
        // (The screen locked: nobody sees anything of it. Once they're back.)
        if Self.locked, waited < 600 { return DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [self] in enters(waited: waited + 0.5) } }
        // (Kept while no window was open, `holdAway`: that one, wherever the person is.)
        let screen = display ?? (NSScreen.main?.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value ?? CGMainDisplayID()
        guard let calls, let d = calls.display(screen) else { return arrived() }
        if let (why, reason) = whyNot(calls, d) { Diagnostics.note("own Desktop: none: \(why)"); lacks = reason; return arrived() }
        lacks = nil
        // (What the last run left, or this one, `holdAway`: the first of them is Margin's again, any other goes.)
        var old: [(id: UInt64, display: DesktopCalls.Display, on: CGDirectDisplayID)] = []
        for uuid in Self.kept() {
            guard let its = calls.find({ $0.isDesktop && $0.uuid == uuid }), let space = its.display.spaces.first(where: { $0.uuid == uuid })?.id else { Self.forgets(uuid); continue }
            if calls.isUsed(space, but: held()) {
                Diagnostics.note("own Desktop: the one left is the person's by now")
                Self.forgets(uuid)
            } else {
                uuids[space] = uuid
                old.append((space, its.display, its.on))
            }
        }
        let left = old.first, own = left?.id ?? 0, here = left?.on == screen, t0 = DesktopCalls.now, n = at
        self.left = Set(old.dropFirst().map(\.id))
        home = d.home(last: d.current, beside: d.current, own: ours.union([own])) ?? 0
        // (For the first swipe back to it: `beside`.)
        if d.current != own, d.desktops.contains(where: { $0.id == d.current }) { filled[d.current] = DesktopCalls.isUsedNow(on: screen, but: held()) }
        if here, own == d.current {
            // (Margin quit and opened again at once: macOS can still be on its way off it, and says so a moment later.)
            guard sure else { return DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { [self] in enters(waited: waited, sure: true) } }
            Diagnostics.note("own Desktop: the one left, shown already")
            all[n] = own
            came()
            keeps()
            return arrived()
        }
        func goes() {
            guard let left, !here else { return arrive(own == 0 ? .make : .show(own), n, after: home, on: screen, since: t0, again: true) }
            // (On another display: away with it first, under the same cover.)
            go(.remove(own, home: left.display.home(last: 0, beside: own, own: ours.union([own])) ?? 0), on: left.on, over: { [self] in
                quitting || work != nil ? arrived() : arrive(.make, n, after: home, on: screen, since: t0, again: true)
            })
        }
        guard !d.desktops.contains(where: { $0.id == d.current }) else { return goes() }
        // (Opened over an app's full screen. From there macOS goes to a Desktop by itself as Margin becomes the active app, and
        // takes no ask for Mission Control meanwhile. Under the cover, and only then.)
        cover()
        func look() {
            let now = calls.display(screen), there = now?.desktops.contains { $0.id == now?.current } == true, been = DesktopCalls.now - t0
            guard there || been > 0.8 || quitting else { return DispatchQueue.main.asyncAfter(deadline: .now() + 0.01) { look() } }
            Diagnostics.note("own Desktop: opened over an app's full screen: \(there ? "a Desktop shown" : "still there") after \(Int(been * 1000)) ms")
            quitting ? arrived() : goes()
        }
        look()
    }
    // Another window opens: one more, right after the one in use, under the cover as at a start (`whenThere`). Its number: `all` has
    // it once it's there. Nil: none to be had (`noMore`).
    private(set) var noMore: Reason?
    func more() -> Int? {
        guard !quitting, let calls, calls.sends, let its else { return nil }
        noMore = nil
        if let (why, reason) = whyNot(calls, its.display) { Diagnostics.note("own Desktop: no other: \(why)"); noMore = reason; return nil }
        last = max(last, at, all.keys.max() ?? 0) + 1
        let n = last
        arriving = true
        asks { [self] in
            entering = true
            guard !quitting, let its = self.its else { return arrived() }
            calls.keep(on: 0) // (what's open stays where it is, and the new window goes on the new one)
            arrive(.make, n, after: id, on: its.on, since: DesktopCalls.now, again: true)
        }
        return n
    }
    // (Not done as macOS was going to another Space itself just then, an app's full screen left: once more.)
    private func arrive(_ goal: DesktopCalls.Goal, _ n: Int, after: UInt64, on screen: CGDirectDisplayID, since t0: Double, again: Bool) {
        let first = all.keys.allSatisfy { $0 == n }
        go(goal, on: screen, within: Self.atMost - (DesktopCalls.now - t0), reached: { [self] got in
            all[n] = got
            guard got != nil else { return }
            at = n
            if !quitting { near() }
        }, over: { [self] in
            let there = all[n] != nil
            if !there, again, !hung, !quitting, work == nil, DesktopCalls.now - t0 < Self.atMost - 1 { return arrive(goal, n, after: after, on: screen, since: t0, again: false) }
            if first {
                missed = !there
                if !there, heading != 0, !quitting { heading = 0; lost(); calls?.keep(on: 0) }
                if !quitting, asked { Self.tried(there) }
            }
            heading = 0
            if let own = all[n], !quitting {
                calls?.put(own, after: after, on: screen)
                if first { came() }
            }
            if !all.isEmpty, !quitting { keeps() } // (hidden and shown again, its windows came up on the Desktop shown then, and what it holds on this one)
            arrived()
        })
    }
    private static var locked: Bool {
        (CGSessionCopyCurrentDictionary() as? [String: Any])?["CGSSessionScreenIsLocked"] as? Bool == true
    }
    private func whyNot(_ calls: DesktopCalls, _ d: DesktopCalls.Display) -> (String, Reason?)? {
        if (CGSessionCopyCurrentDictionary() as? [String: Any])?[kCGSessionOnConsoleKey as String] as? Bool == false { return ("another person's screen", nil) }
        // (All displays would go to it, with nothing on the others.)
        if NSScreen.screens.count > 1, calls.displays().count == 1 { return ("the displays share their Desktops", .shared) }
        if d.desktops.count >= 16 { return ("\(d.desktops.count) Desktops already", .full) } // (as many as macOS has room for)
        refused = !DesktopCalls.allowed
        if refused { return ("Mission Control isn't among the apps Margin may use", .permission) }
        return Self.givenUp ? ("not to be had twice in a row: not tried again today", nil) : nil
    }
    // Why there's none, where the person can change that: said in Margin's window (extension/shared/notices.ts `desktop-…`),
    // each once, and again only after Margin has had one meanwhile.
    enum Reason: String { case permission, shared, full }
    private var lacks: Reason?
    static let saidKey = "MarginOwnDesktopSaid"
    func toSay(_ defaults: UserDefaults = .standard) -> Reason? { Self.toSay(lacks, had: id != 0, defaults) }
    static func toSay(_ why: Reason?, had: Bool, _ defaults: UserDefaults) -> Reason? {
        if had { defaults.removeObject(forKey: saidKey) }
        let said = defaults.stringArray(forKey: saidKey) ?? []
        guard !had, let why, !said.contains(why.rawValue) else { return nil }
        defaults.set(said + [why.rawValue], forKey: saidKey)
        return why
    }
    // Two openings in a row without one, a second or two of plain colour each time: not tried again for a day, unless macOS or
    // Margin is another by then.
    private static var here: String { ProcessInfo.processInfo.operatingSystemVersionString + ", " + (Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "") }
    private static var givenUp: Bool {
        guard let was = UserDefaults.standard.dictionary(forKey: failed), was["here"] as? String == here, let times = was["times"] as? Int, let at = was["at"] as? Double else { return false }
        return times >= 2 && (0...86_400).contains(Date().timeIntervalSince1970 - at)
    }
    private static func tried(_ had: Bool) {
        guard !had else { return UserDefaults.standard.removeObject(forKey: failed) }
        let was = UserDefaults.standard.dictionary(forKey: failed), times = was?["here"] as? String == here ? was?["times"] as? Int ?? 0 : 0
        UserDefaults.standard.set(["here": here, "times": times + 1, "at": Date().timeIntervalSince1970] as [String: Any], forKey: failed)
    }

    // ---- Margin goes ----

    // Its own gone, the one before it shown. (`covered`: nothing under the cover is seen now. What's left of Margin there
    // would go along to the one before.)
    func leave(covered: @escaping () -> Void = {}, then: @escaping () -> Void = {}) {
        guard !quitting else { return covered() }
        asks { [self] in leaves(within: Self.atMost, covered: covered, then: then) }
    }
    // Margin quits: that before anything else, and what's under way called off. Without it, if it takes too long: the next start
    // uses that Desktop again.
    func quits(covered: @escaping () -> Void = {}, then: @escaping () -> Void) {
        guard !quitting else { return }
        quitting = true
        (next, waiting) = ([], [])
        var over = false
        let ends = { guard !over else { return }; over = true; then() }
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.quitAtMost) { ends() }
        let t0 = DesktopCalls.now
        work?.callOff()
        asks { [self] in leaves(within: Self.quitAtMost - 0.5 - (DesktopCalls.now - t0), covered: covered, then: ends) }
    }
    // All of Margin's, one display after the other. (Its only one by now: macOS keeps that.)
    private func leaves(within seconds: Double, covered: @escaping () -> Void, then: @escaping () -> Void) {
        calls?.keep(on: 0)
        let t0 = DesktopCalls.now
        var done: Set<CGDirectDisplayID> = [], hides = covered
        func ends() {
            if all.isEmpty, !quitting { lost() }
            uncover()
            DispatchQueue.main.asyncAfter(deadline: .now() + (done.isEmpty ? 0 : Self.fade)) { then() }
        }
        func goes() {
            for space in ours where calls?.find({ $0.id == space }) == nil { isOver(space) }
            let first = id != 0 && !done.contains(its?.on ?? 0) ? id : nil
            guard done.isEmpty || seconds - (DesktopCalls.now - t0) > 1, work == nil || done.isEmpty,
                  let its = (first.map { [$0] } ?? Array(ours)).lazy.compactMap({ n in self.calls?.find { $0.id == n } }).first(where: { !done.contains($0.on) }) else { hides(); return ends() }
            let d = its.display, shown = d.current, mine = d.desktops.map(\.id).filter { ours.contains($0) }, spare = d.desktops.count > mine.count
            // (The one shown last: macOS may want the display elsewhere first.)
            var going = mine.filter { $0 != shown }
            if mine.contains(shown), spare { going.append(shown) } else if !spare, !mine.contains(shown), !going.isEmpty { going.removeFirst() }
            done.insert(its.on)
            guard let own = going.popLast() else { hides(); hides = {}; return goes() }
            let back = d.home(last: home, beside: own, own: ours) ?? 0, seen = shown == own, now = hides
            hides = {}
            go(.remove(own, home: back), on: its.on, within: seconds - (DesktopCalls.now - t0), also: going, covered: now, reached: { [self] gone in
                if gone != nil { isOver(own) }
            }, over: { [self] in
                // (Which Desktop is shown then macOS picks itself: the one beside it, not always the one the person was on.)
                let left = seconds - (DesktopCalls.now - t0)
                guard seen, back != 0, work == nil, left > 1, calls?.display(its.on)?.current != back else { return goes() }
                go(.show(back), on: its.on, within: left, over: goes)
            })
        }
        goes()
    }
    // One of several, its window closed: under the cover, `next`'s shown then. (`covered`: nothing under it is seen now, the window goes.)
    func leave(_ n: Int, next: Int, covered: @escaping () -> Void = {}, then: @escaping () -> Void = {}) {
        guard !quitting else { return covered() }
        asks { [self] in
            guard let calls, let own = all[n], all[next] != nil, next != n else { covered(); uncover(); return then() }
            let its = calls.find { $0.id == own }, seen = its?.display.current == own, t0 = DesktopCalls.now
            let back = its.flatMap { d in all[next].flatMap { d.display.has($0) ? $0 : nil } ?? d.display.home(last: home, beside: own, own: ours) } ?? 0
            func ends() {
                // (Not to be taken away just now: with the next one that is.)
                if all[n] != nil { left.insert(own); all[n] = nil }
                if at == n { at = next }
                keeps()
                uncover()
                then()
            }
            guard let its, its.display.desktops.count > 1 else { covered(); return ends() }
            go(.remove(own, home: back), on: its.on, within: Self.atMost, covered: covered, reached: { [self] gone in
                if gone != nil { isOver(own); if at == n { at = next } }
            }, over: { [self] in
                let left = Self.atMost - (DesktopCalls.now - t0)
                guard seen, !quitting, back != 0, work == nil, left > 1, calls.display(its.on)?.current != back else { return ends() }
                go(.show(back), on: its.on, within: left, over: ends)
            })
        }
    }

    // ---- shown, hidden, another Space ----

    static var goesToWindows: Bool { CFPreferencesCopyValue("AppleSpacesSwitchOnActivate" as CFString, kCFPreferencesAnyApplication, kCFPreferencesCurrentUser, kCFPreferencesAnyHost) as? Bool ?? true }
    // Margin shown again: macOS goes to its Desktop by itself, as for any app whose windows are on another one, however long that
    // takes a busy Mac. Where the person has that off, or it didn't come to it: asked for. `over`: whether it's there or not.
    func comesUp(_ still: @escaping () -> Bool, over: @escaping () -> Void = {}) {
        guard !all.isEmpty, !quitting else { return over() }
        // (Hidden just before, and on its way to the person's Desktop: not there any more, and looked at again after.)
        if let homeward, homeward === work { homeward.callOff(); return asks { [self] in comesUp(still, over: over) } }
        guard !isShown(at) else { return over() }
        let goes = Self.goesToWindows
        DispatchQueue.main.asyncAfter(deadline: .now() + (goes ? 1.5 : 0.05)) { [self] in
            if !still() || isShown(at) || !show(own: true, over: over) { over() }
        }
    }
    // Margin hidden: the person's Desktop. Or its own.
    // (True: on its way, `covered` as nothing under the cover is seen any more.)
    // `ready`: neither Margin nor what it holds is the front app any more. (Mission Control gives the front app back as it goes:
    // one just being hidden came back with it, and the display along to an empty Desktop of Margin's, 2026-12-23.)
    // `wanted`: still, once it's its turn.
    @discardableResult
    func show(own: Bool, wanted: @escaping () -> Bool = { true }, ready: @escaping () -> Bool = { true }, covered: @escaping () -> Void = {}, over: @escaping () -> Void = {}) -> Bool {
        guard !quitting, there else { return false }
        guard isAtWork else { return shows(own, again: true, wanted, ready, covered, over) }
        asks { [self] in if !wanted() || !shows(own, again: true, wanted, ready, covered, over) { covered(); over() } }
        return true
    }
    private var homeward: DesktopCalls.Work? // the last trip to the person's Desktop
    private func shows(_ own: Bool, again: Bool, _ wanted: @escaping () -> Bool, _ ready: @escaping () -> Bool, _ covered: @escaping () -> Void, _ over: @escaping () -> Void) -> Bool {
        // (The person's: from whichever of Margin's is shown.)
        guard let its = own ? its : seen() ?? its, case let now = its.display.current, own ? now != id : all.values.contains(now),
              let to = own ? id : its.display.home(last: home, beside: now, own: ours) else { return false }
        go(.show(to), on: its.on, wanted: wanted, ready: ready, covered: covered, over: { [self] in
            uncover()
            over()
            if !own, again, wanted(), isShown { goesHome(wanted, ready, till: DesktopCalls.now + 5) }
        })
        if !own { homeward = work }
        return true
    }
    // (An app that hung as it was hidden stayed the front one, and took the display back with it: once more when it isn't.)
    private func goesHome(_ wanted: @escaping () -> Bool, _ ready: @escaping () -> Bool, till: Double) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [self] in
            guard !quitting, wanted(), isShown, DesktopCalls.now < till else { return }
            if ready(), !isAtWork { _ = shows(false, again: false, wanted, ready, {}, {}) } else { goesHome(wanted, ready, till: till) }
        }
    }
    // Windows of Margin's that are on another one: all back on it. (Said once more alone, macOS changes nothing.)
    func takesBack() -> Bool {
        guard id != 0, work == nil, !quitting, let calls else { return false }
        guard all.count == 1 else { homes(); return true }
        calls.keep(on: 0)
        calls.keep(on: id)
        return true
    }
    // Another Space is shown. One of the person's: the one to go back to. And taken away in Mission Control, Margin's windows are
    // where macOS put them, and it goes on there as without one of its own, till it's opened again.
    // (`still`: Mission Control is open, nothing of Margin's turns meanwhile.)
    func spaceChanged(still: Bool = false) {
        guard !all.isEmpty, work == nil, !quitting, let calls, case let displays = calls.displays(), !displays.isEmpty else { return }
        // (Another of Margin's: that one is in use now.)
        func shown(_ space: UInt64) -> Bool { displays.contains { $0.current == space } }
        if !still, !shown(id), let n = all.first(where: { shown($0.value) })?.key { uses(n) }
        if !still, gathered, shown(id) { keeps() }
        if let d = displays.first(where: { $0.has(id) }), !ours.contains(d.current), d.desktops.contains(where: { $0.id == d.current }) { home = d.current }
        let gone = all.filter { its in !displays.contains { $0.has(its.value) } }
        guard !gone.isEmpty else { return homes() }
        // (A monitor that goes takes a moment to leave its Desktops to another.)
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [self] in
            guard work == nil, !quitting, !calls.displays().isEmpty else { return }
            for (n, space) in gone.sorted(by: { $0.key < $1.key }) where all[n] == space && calls.find({ $0.id == space }) == nil {
                isOver(space)
                guard let other = all.keys.contains(at) ? at : all.first(where: { isShown($0.key) })?.key ?? all.keys.max() else {
                    Diagnostics.note("own Desktop: taken away: on without")
                    calls.keep(on: 0)
                    lost()
                    return
                }
                Diagnostics.note("own Desktop: one of several taken away: its window on Margin's other one")
                at = other
                taken(n)
                keeps()
            }
        }
    }

    // Taken to another display by the person in Mission Control (DesktopName `grabs`): it goes there, and is shown there. Under
    // the cover, which stays till Margin's window fills that one (`uncover`). Nothing to be done: `over` isn't called.
    func moves(_ n: Int, to screen: CGDirectDisplayID, over: @escaping () -> Void) {
        asks { [self] in
            guard !quitting, let calls, let space = all[n], let from = calls.find({ $0.id == space })?.display, from.spaces.count > 1,
                  let to = calls.display(screen), to.name != from.name else { return }
            let back = to.home(last: to.current, beside: to.current, own: ours)
            go(.send(space), on: screen, within: Self.movesAtMost, reached: { [self] got in
                if got != nil, !quitting { near() }
            }, over: { [self] in
                if calls.display(screen)?.has(space) == true {
                    at = n
                    if let back { home = back }
                }
                over()
            })
        }
    }

    private func go(_ goal: DesktopCalls.Goal, on display: CGDirectDisplayID, within seconds: Double = atMost, also: [UInt64] = [], wanted: @escaping () -> Bool = { true }, ready: @escaping () -> Bool = { true },
                    covered: @escaping () -> Void = {}, reached: @escaping (UInt64?) -> Void = { _ in }, over: @escaping () -> Void) {
        guard let calls else { covered(); return over() }
        let its = DesktopCalls.Work(seconds), t0 = DesktopCalls.now, ahead = afterAll, others = also + left.filter { !also.contains($0) }
        (work, holds) = (its, true)
        cover()
        var ended = false
        func ends() {
            guard !ended else { return }
            (ended, holds) = (true, false)
            over()
        }
        func tells(_ got: UInt64?) {
            Diagnostics.note("own Desktop: \(goal): \(got.map { "Space \($0)" } ?? "not done") after \(Int((DesktopCalls.now - t0) * 1000)) ms")
            if !ended { reached(got) }
        }
        func finished() {
            let took = DesktopCalls.now - t0
            if its.said.count > 1 || took > 1.5 { Diagnostics.note("own Desktop: \(its.said.joined(separator: ", ")), over \(Int(took * 1000)) ms") }
            if work === its { work = nil }
            (asked, hung) = (its.wasAsked, its.hung)
            ends()
            goesOn()
        }
        // (Two frames more: it's on the screen whole then. As long with nothing in front that shouldn't be, for half a second at most.)
        func ask(_ seen: Int) {
            guard seen >= 3 || its.isOver || DesktopCalls.now - t0 > Self.fade + 0.5 else {
                return DispatchQueue.main.asyncAfter(deadline: .now() + 0.01) { ask(ready() ? seen + 1 : 0) }
            }
            if !wanted() { its.callOff() }
            queue.async {
                calls.ask(goal, on: display, its, also: others, gone: { space in
                    DispatchQueue.main.async { MainActor.assumeIsolated { self.isOver(space) } }
                }, made: { space in
                    Self.remembers(space.uuid)
                    DispatchQueue.main.async { MainActor.assumeIsolated { self.uuids[space.id] = space.uuid } }
                    if ahead { self.sends(to: space.id) }
                }) { got in
                    DispatchQueue.main.async { MainActor.assumeIsolated { tells(got) } }
                }
                DispatchQueue.main.async { MainActor.assumeIsolated { finished() } }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + max(0, whole - t0)) { covered(); ask(0) }
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds + 0.3) {
            guard !ended else { return }
            its.callOff()
            self.asked = its.wasAsked
            Diagnostics.warn("own Desktop: \(goal): not over within \(Int(seconds * 1000)) ms: on without")
            ends()
        }
    }

    // ---- the cover ----

    static let ground = "MarginGround" // the colour Margin's window had last (`DesktopLook.Band`)
    private static let fade = 0.1
    private static var level: NSWindow.Level { NSWindow.Level(rawValue: Int(CGShieldingWindowLevel())) }
    private var covers: [NSPanel] = []
    private var whole = 0.0 // it lets nothing through from then on
    private var holds = false // Mission Control would be seen without it
    // Something of Margin's goes on its own Desktop: covered first. True: as soon as `fade` is over.
    func covers(_ then: @escaping () -> Void) -> Bool {
        guard !quitting, isShown else { return false }
        cover()
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.fade) { then() }
        return true
    }
    // `pictures`: of Margin's own windows, each where it is (AppKit's coordinates).
    func cover(at once: Bool = false, _ pictures: [(image: CGImage, frame: CGRect)] = []) {
        saidAt = DesktopCalls.now
        guard covers.isEmpty else { return }
        whole = DesktopCalls.now + (once ? 0 : Self.fade)
        let c = (UserDefaults.standard.array(forKey: Self.ground) as? [Double]).flatMap { $0.count == 3 ? $0 : nil } ?? [0.12, 0.12, 0.13]
        for s in NSScreen.screens {
            let p = NSPanel(contentRect: s.frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
            p.level = Self.level
            p.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenAuxiliary]
            (p.isOpaque, p.hasShadow, p.backgroundColor, p.animationBehavior) = (false, false, .clear, .none)
            (p.isReleasedWhenClosed, p.hidesOnDeactivate, p.canHide) = (false, false, false) // (there while Margin hides under it)
            // (A hair see-through, seen by nobody: what lies under an opaque one counts as covered, and WebKit draws no page there.)
            p.alphaValue = 0.99
            let view = ScreenCoverView(frame: NSRect(origin: .zero, size: s.frame.size)) // (takes the presses: none for Mission Control)
            view.wantsLayer = true
            view.layer?.backgroundColor = CGColor(srgbRed: c[0], green: c[1], blue: c[2], alpha: 1)
            // (Black over Margin's window, as there: DesktopLook `Band`.)
            let strip = CALayer(), top = DesktopLook.top(of: s)
            strip.frame = CGRect(x: 0, y: s.frame.height - top, width: s.frame.width, height: top)
            strip.backgroundColor = .black
            view.layer?.addSublayer(strip)
            for p in pictures where p.frame.intersects(s.frame) {
                let its = CALayer()
                (its.frame, its.contents, its.contentsGravity) = (p.frame.offsetBy(dx: -s.frame.minX, dy: -s.frame.minY), p.image, .resize)
                view.layer?.addSublayer(its)
            }
            p.contentView = view
            p.setFrame(s.frame, display: true)
            if !once { fade(view, to: 1) }
            p.orderFrontRegardless()
            covers.append(p)
        }
        CATransaction.flush()
        if let first = covers.first { endsUnsaid(first) }
    }
    // (Whatever becomes of it: nobody is left with it. 10 s after it was last asked for.)
    private var saidAt = 0.0
    private func endsUnsaid(_ first: NSPanel) {
        DispatchQueue.main.asyncAfter(deadline: .now() + max(0.1, saidAt + 10 - DesktopCalls.now)) { [weak self] in
            guard let self, covers.first === first else { return }
            guard DesktopCalls.now - saidAt >= 9.99 else { return endsUnsaid(first) }
            Diagnostics.warn("own Desktop: its cover still up after 10 s: away")
            holds = false
            uncover()
        }
    }
    // Margin's picture over the screen, still while macOS slides under it (HostEngine `veil`), but for the places `through`
    // (top left), where what's under it is seen and pressed. (Menus opened from there come over it: below them, and below the Dock,
    // for as long.) `pressed`: a press on the picture.
    func veil(_ pictures: () -> [(image: CGImage, frame: CGRect)], through: [CGRect], pressed: @escaping (NSEvent) -> Void) {
        guard !quitting else { return }
        cover(at: true, covers.isEmpty ? pictures() : [])
        let level = through.isEmpty ? Self.level : NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.dockWindow)) - 1)
        for p in covers {
            guard let view = p.contentView as? ScreenCoverView else { continue }
            view.pressed = through.isEmpty ? nil : pressed
            view.cut(through.map { ScreenGeometry.appKitRect($0).offsetBy(dx: -p.frame.minX, dy: -p.frame.minY) })
            if p.level != level { p.level = level }
        }
    }
    // (Not as the window's own alpha: at a quit AppKit runs its loop in a mode where no animation of its own ends.)
    private func fade(_ view: NSView, to: Float) {
        let a = CABasicAnimation(keyPath: "opacity")
        (a.fromValue, a.toValue, a.duration, a.timingFunction) = (1 - to, to, Self.fade, CAMediaTimingFunction(name: .easeInEaseOut))
        view.layer?.opacity = to
        view.layer?.add(a, forKey: "fade")
    }
    // Away once Mission Control is.
    func uncover() {
        guard !covers.isEmpty else { return }
        guard !holds else { return DispatchQueue.main.asyncAfter(deadline: .now() + 0.01) { [weak self] in self?.uncover() } }
        let gone = covers
        covers = []
        for p in gone { p.ignoresMouseEvents = true; if let v = p.contentView { fade(v, to: 0) } }
        CATransaction.flush()
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.fade + 0.02) { for p in gone { p.orderOut(nil) } }
    }
}

// One of them as Mission Control has it, for the name it has there (DesktopName).
extension OwnDesktop {
    struct One {
        let own: OwnDesktop, n: Int
        private var id: UInt64 { own.all[n] ?? 0 }
        private var its: (display: DesktopCalls.Display, on: CGDirectDisplayID)? { let id = id; return id == 0 ? nil : own.calls?.find { $0.id == id } }
        var isAtWork: Bool { own.isAtWork }
        var there: Bool { its != nil }
        var display: CGDirectDisplayID? { own.display(of: n) }
        var isShown: Bool { its.map { $0.display.current == id } ?? false }
        // What its row is made of: with the same ones and the same one shown, a name is where it was.
        var row: [UInt64] { its.map { $0.display.spaces.map(\.id) + [$0.display.current] } ?? [] }
        // ...in short, for the next time Margin runs, when they have other numbers: a Desktop, a full-screen app, and Margin's.
        var kinds: String { its.map { $0.display.spaces.map { $0.id == id ? "M" : $0.isDesktop ? "D" : "F" }.joined() } ?? "" }
        // The Space shown is a full-screen app's: whether there's a window of another app's on every other Desktop there. (For a queue
        // of its own: each window is asked for.) Nil: it's a Desktop.
        func besideFull() -> (@Sendable () -> Bool)? {
            guard let calls = own.calls, let d = its?.display, d.spaces.contains(where: { $0.id == d.current && !$0.isDesktop }) else { return nil }
            let mine = own.ours, (others, ours) = (d.desktops.map(\.id).filter { !mine.contains($0) }, own.held())
            return { others.allSatisfy { calls.isUsed($0, but: ours, awake: true) } }
        }
        // Every other Desktop there with a window of another app's to be seen on it, as it was last shown, and still there (for a queue
        // too): with a window of Margin's on all of them macOS doesn't take Margin for the app in front on an empty one. (One that's
        // minimised is said to be on its Desktop as the others are: so it's looked at while it's shown.) Nil: not all of them, or not known.
        func looks() {
            guard own.calls != nil, let its, case let d = its.display, !own.ours.contains(d.current), d.spaces.contains(where: { $0.id == d.current && $0.isDesktop }) else { return }
            own.filled[d.current] = DesktopCalls.isUsedNow(on: its.on, but: own.held())
        }
        func beside() -> (@Sendable () -> Bool)? {
            let mine = own.ours, filled = own.filled
            guard let calls = own.calls, let d = its?.display, case let others = d.desktops.map(\.id).filter({ !mine.contains($0) }), others.allSatisfy({ filled[$0] == true }) else { return nil }
            let ours = own.held()
            return { others.allSatisfy { calls.isUsed($0, but: ours, awake: true) } }
        }
        // Where Mission Control has its number. Nil: it has none.
        func plate() -> DesktopCalls.PlateReader? { own.calls.flatMap { calls in its.map { DesktopCalls.PlateReader(calls, id, $0.on) } } }
    }
}

// The display Margin's window belongs on: the one its own Desktop is on. With none, its own by that one's uuid just after the
// displays changed, else the one it lies on. (AppKit says which one that is by where the window lies, and macOS doesn't move one
// that can't be moved then: with another made the main one, or the arrangement changed, another display could lie there, and Margin
// went over to it. Else by where it lies, so that it can be dragged to another one in Mission Control.) One that's gone for now, its
// cable pulled or the lid closed, stays its own: back there once that one is. It stayed where it had gone meanwhile.
nonisolated struct OwnDisplay: Equatable {
    struct One: Equatable { let id: String, frame: CGRect }
    private(set) var id: String?
    private var arranged: [CGRect] = [] // the displays as it was last put there
    init() {}
    func pick(_ all: [One], desktop: String?, lies: Int?) -> Int? {
        func at(_ id: String?) -> Int? { id.flatMap { i in all.firstIndex { $0.id == i } } }
        return at(desktop) ?? (all.map(\.frame) != arranged ? at(id) : nil) ?? lies
    }
    mutating func takes(_ one: One, of all: [One]) {
        if id == nil || all.contains(where: { $0.id == id }) { id = one.id }
        arranged = all.map(\.frame)
    }
    static func uuid(_ n: CGDirectDisplayID) -> String? {
        CGDisplayCreateUUIDFromDisplayID(n).flatMap { CFUUIDCreateString(nil, $0.takeRetainedValue()) as String? }
    }
}
extension OwnDisplay.One {
    @MainActor init(of s: NSScreen) {
        let n = (s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value
        self.init(id: n.flatMap(OwnDisplay.uuid) ?? "\(n ?? 0)", frame: s.frame)
    }
}
