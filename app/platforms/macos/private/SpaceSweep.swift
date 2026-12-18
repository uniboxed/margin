// Leftover full-screen Spaces on 27.3 (decisions/2026-12-17-orphan-fullscreen-space.md): listed by Mission Control
// with no owner and no live window. WindowManager rejects another process's bridged destroy and the window server
// ignores a direct one. The window manager removes a Space when the process that owns it exits (measured 2026-12-17:
// two such Spaces gone the moment the process holding them exited).
//
// So a short-lived copy of Margin's own executable (`flag`, AppDelegate.main, before AppKit's launch) takes each one
// over and exits: a transparent full-screen window of its own (GroupCalls' companion), a second one joined to it, that
// second window's tile moved into the leftover, both windows closed. Its own Space goes with the first window; the
// leftover, now its process's, goes as it exits. A crash or a kill does the same.
//
// Only a Space that is still listed, full screen, owned by nobody, not the one shown on its display, and holding no
// window of a running app is touched, read twice at least `settle` apart and once more just before the move. A Space
// another app is entering full screen into gets its owner within milliseconds; one Margin holds is never unowned.
//
// A leftover that still holds a closed window's placeholder tile can't be removed (decisions/2026-12-18-placeholder-
// tiles.md): taken over, it stays listed. But a placeholder can be moved out of it into a Space of the mover's own
// (measured 2026-12-18: two leftovers emptied that way, then swept). So two or more of those on one display are
// gathered first (`gather`): a companion of the helper's own makes a Space, every placeholder tile is moved into it,
// and the emptied leftovers are taken over as the empty ones are. The companion's own tile goes as the helper exits, and
// that one Space is left holding only the placeholders: one leftover in Mission Control, however many there were.
import AppKit

enum SpaceSweep {
    static let flag = "--sweep-full-screen-spaces"
    static let limit = 8 // Spaces per run
    static let tileLimit = 16 // placeholder tiles gathered per run
    static let settle: TimeInterval = 1 // between the first read and the move
    static let stepWait: TimeInterval = 4 // each window or tile change
    static let watchdog: TimeInterval = 25 // the helper's own limit
    static let runWait: TimeInterval = 30 // Margin's wait for the helper (then a SIGTERM)

    // One full-screen Space as the managed displays list it.
    struct Row: Equatable {
        let id: UInt64
        let display: String
        let current: UInt64 // the Space shown on its display
        let owned: Bool // a pid is listed for it
        let tiles: [UInt64]
        let windows: [Int] // each tile's window (TileWindowID; 0: none said)
    }

    nonisolated static func rows(_ raw: [[String: Any]]) -> [Row] {
        var out: [Row] = []
        for d in raw {
            let display = d["Display Identifier"] as? String ?? ""
            let current = ((d["Current Space"] as? [String: Any])?["id64"] as? NSNumber)?.uint64Value ?? 0
            for s in (d["Spaces"] as? [[String: Any]]) ?? [] {
                guard (s["type"] as? NSNumber)?.intValue == ManagedSpace.fullScreenType,
                      let id = (s["id64"] as? NSNumber)?.uint64Value else { continue }
                let tiles = ((s["TileLayoutManager"] as? [String: Any])?["TileSpaces"] as? [[String: Any]]) ?? []
                out.append(Row(id: id, display: display, current: current, owned: s["pid"] != nil,
                               tiles: tiles.compactMap { ($0["id64"] as? NSNumber)?.uint64Value },
                               windows: tiles.map { ($0["TileWindowID"] as? NSNumber)?.intValue ?? 0 }))
            }
        }
        return out
    }

    // A leftover the helper may take over. `live`: a window a running app owns.
    static func leftover(_ row: Row?, live: (Int) -> Bool) -> Bool {
        guard let row, !row.display.isEmpty, !row.owned, row.current != row.id else { return false }
        return !row.windows.contains { $0 > 0 && live($0) }
    }

    // ---- Margin's side ----

    static func arguments(_ spaces: [UInt64]) -> [String] { [flag] + spaces.prefix(limit).map(String.init) }

    // ---- the helper ----

    // AppDelegate.main: the helper's run, then its exit; nothing else of Margin starts.
    static func runIfAsked() {
        let args = CommandLine.arguments
        guard args.count >= 2, args[1] == flag else { return }
        let ids = args.dropFirst(2).compactMap { UInt64($0) }.prefix(limit)
        DispatchQueue.global().asyncAfter(deadline: .now() + watchdog) { exit(3) }
        exit(run(Array(ids)) ? 0 : 1)
    }

    private static func run(_ ids: [UInt64]) -> Bool {
        guard !PrivateCalls.inTests, !ids.isEmpty else { return false }
        let resolver = RealPrivateResolver()
        let availability = PrivateCalls.evaluate(resolver)
        guard availability.spaces, let calls = GroupCalls(resolver) else {
            Diagnostics.note("space sweep: unavailable on this system")
            return false
        }
        let sky = SkyLight(resolver: resolver, availability: availability)
        _ = NSApplication.shared
        NSApp.setActivationPolicy(.accessory)
        func read() -> [Row] { sky.managedDisplaySpaces().map(rows) ?? [] }
        func row(_ id: UInt64) -> Row? { read().first { $0.id == id } }
        let started = Date()
        // (Its gathering companions stay open until it exits: their tiles go with it.)
        let gatherers = gather(ids, calls: calls, row: row, read: read, since: started)
        defer { withExtendedLifetime(gatherers) {} }
        var taken: [UInt64] = [], held: [UInt64] = []
        for id in ids {
            guard let r = row(id), leftover(r, live: live) else { continue }
            // (Still holding a placeholder: one alone on its display, or one the gathering didn't empty. Left listed.)
            guard r.tiles.isEmpty else { held.append(id); continue }
            if take(id, calls: calls, row: row, read: read, since: started) { taken.append(id) }
        }
        Diagnostics.note("space sweep: \(taken.count) of \(ids.count) taken over (\(taken.map(String.init).joined(separator: ", ")))\(held.isEmpty ? "" : ", \(held.map(String.init).joined(separator: ", ")) still holding placeholders"), exiting")
        return taken.count + held.count == ids.count
    }

    // Leftovers holding placeholder tiles, two or more on a display: every tile moved into one Space of a companion of
    // the helper's own (`tileLimit` at most). The companions, to keep open until the helper exits.
    private static func gather(_ ids: [UInt64], calls: GroupCalls, row: (UInt64) -> Row?, read: () -> [Row], since: Date) -> [NSWindow] {
        let held = ids.compactMap(row).filter { leftover($0, live: live) && !$0.tiles.isEmpty }
        var companions: [NSWindow] = []
        var moved = 0
        for (display, rows) in Dictionary(grouping: held, by: \.display).sorted(by: { $0.key < $1.key }) where rows.count >= 2 {
            guard moved < tileLimit, let screen = screen(display), let first = calls.companion(on: screen, joining: nil) else { continue }
            companions.append(first)
            var own: Row?
            guard wait(stepWait, { own = read().first { $0.windows == [first.windowNumber] }; return own != nil }), let g = own else {
                Diagnostics.note("space sweep: no Space of its own on display \(display) to gather into")
                continue
            }
            // (Read again, at least `settle` after the first read, before the first move.)
            let left = settle - Date().timeIntervalSince(since)
            if left > 0 { RunLoop.main.run(until: Date().addingTimeInterval(left)) }
            var from: [UInt64] = []
            var here = 0
            gathering: for r in rows.sorted(by: { $0.id < $1.id }) {
                for tile in r.tiles {
                    guard moved < tileLimit else { break gathering }
                    guard leftover(row(r.id), live: live), row(r.id)?.tiles.contains(tile) == true,
                          let now = row(g.id), now.windows.first == first.windowNumber else { continue gathering }
                    let n = now.tiles.count
                    guard calls.capacity(n + 1, space: g.id), calls.gather(tile, into: g.id, at: n),
                          wait(stepWait, { row(g.id)?.tiles.contains(tile) == true && row(r.id)?.tiles.contains(tile) == false }) else {
                        Diagnostics.note("space sweep: tile \(tile) of \(r.id) not moved into \(g.id)")
                        break gathering
                    }
                    moved += 1
                    here += 1
                    if from.last != r.id { from.append(r.id) }
                }
            }
            Diagnostics.note("space sweep: \(here) placeholder tile\(here == 1 ? "" : "s") of \(from.map(String.init).joined(separator: ", ")) gathered into \(g.id)")
        }
        return companions
    }

    // A window a running app owns (the window server's own placeholder, or no owner: none).
    nonisolated private static func live(_ window: Int) -> Bool {
        guard let info = CGWindowListCopyWindowInfo([.optionIncludingWindow], CGWindowID(window)) as? [[String: Any]],
              let d = info.first(where: { ($0[kCGWindowNumber as String] as? NSNumber)?.intValue == window }),
              let pid = (d[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value else { return false }
        return NSRunningApplication(processIdentifier: pid).map { !$0.isTerminated } ?? false
    }

    private static func screen(_ display: String) -> NSScreen? {
        NSScreen.screens.first { s in
            guard let n = s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber,
                  let uuid = CGDisplayCreateUUIDFromDisplayID(n.uint32Value)?.takeRetainedValue() else { return false }
            return (CFUUIDCreateString(nil, uuid) as String?)?.caseInsensitiveCompare(display) == .orderedSame
        }
    }

    private static func wait(_ seconds: TimeInterval, _ done: () -> Bool) -> Bool {
        let end = Date().addingTimeInterval(seconds)
        while Date() < end {
            if done() { return true }
            RunLoop.main.run(until: Date().addingTimeInterval(0.04))
        }
        return done()
    }

    // `id` taken over: true once a tile of this process's is in it. Both windows are closed either way: the first
    // one's Space goes with it; the leftover goes when this process exits.
    private static func take(_ id: UInt64, calls: GroupCalls, row: (UInt64) -> Row?, read: () -> [Row], since: Date) -> Bool {
        guard let target = row(id), let screen = screen(target.display),
              let first = calls.companion(on: screen, joining: nil) else { return false }
        var second: NSWindow?
        defer {
            second?.close()
            first.close()
            let mine = Set([first.windowNumber] + [second?.windowNumber].compactMap { $0 })
            _ = wait(stepWait) { !read().contains { $0.id != id && !mine.isDisjoint(with: $0.windows) } }
        }
        var own: Row?
        guard wait(stepWait, { own = read().first { $0.windows == [first.windowNumber] }; return own != nil }),
              let base = own, let joined = calls.companion(on: screen, joining: base.id) else { return false }
        second = joined
        var tile: UInt64?
        guard wait(stepWait, {
            guard let r = row(base.id), r.tiles.count == 2, let i = r.windows.firstIndex(of: joined.windowNumber) else { return false }
            tile = r.tiles[i]
            return true
        }), let moving = tile else { return false }
        // (Read again, at least `settle` after the first read, right before the move.)
        let left = settle - Date().timeIntervalSince(since)
        if left > 0 { RunLoop.main.run(until: Date().addingTimeInterval(left)) }
        guard leftover(row(id), live: live), calls.detach(moving, to: id) else { return false }
        return wait(stepWait) { row(id)?.tiles.contains(moving) == true && row(base.id)?.tiles.contains(moving) == false }
    }
}
