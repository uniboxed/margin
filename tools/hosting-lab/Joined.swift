// Standalone full-screen experiment. The only window asked to join a Space
// is a new NSWindow of this process. The document belongs to a direct child.
import AppKit

private func tiles(_ space: UInt64) -> [UInt64]? {
    let read = fn("SLSSpaceCopyTileSpaces", (@convention(c) (UInt32, UInt64) -> Unmanaged<CFArray>?).self)
    return read(UInt32(cid), space)?.takeRetainedValue() as? [UInt64]
}

private func tileWindow(_ tile: UInt64) -> Int? {
    let read = fn("SLSSpaceCopyValues", (@convention(c) (UInt32, UInt64) -> Unmanaged<CFDictionary>?).self)
    return (read(UInt32(cid), tile)?.takeRetainedValue() as? [String: Any])?["TileWindowID"] as? Int
}

func sole(_ guest: Guest, in space: UInt64, tile expected: UInt64? = nil) -> Bool {
    guard let list = tiles(space), list.count == 1, let tile = list.first else { return false }
    return (expected == nil || expected == tile) && tileWindow(tile) == guest.id && spacesOf(guest.id) == [space]
}

private func reserve(_ space: UInt64, left: CGFloat = 0, right: CGFloat = 0, top: CGFloat = 0, bottom: CGFloat = 0) {
    let set = fn("SLSSpaceSetEdgeReservation",
                 (@convention(c) (UInt32, UInt64, UInt64, Double, Double, Double, Double) -> Void).self)
    set(UInt32(cid), space, 15, left, right, top, bottom)
}

struct NativePair {
    let space: UInt64
    let shell: NSWindow
    let guest: Guest
    let base: UInt64
    let document: UInt64

    func verify() throws {
        try guest.validate()
        try require(tiles(space) == [base, document] && tileWindow(base) == shell.windowNumber &&
                    tileWindow(document) == guest.id && spacesOf(shell.windowNumber) == [space] &&
                    spacesOf(guest.id) == [space], "lost native pair")
    }

    func layout(_ frame: CGRect, first: Bool) throws {
        let screen = mainDisplay()
        try require(screen.contains(frame), "impossible page")
        try verify()
        let spacing = fn("SLSSpaceSetInterTileSpacing", (@convention(c) (UInt32, UInt64, CGSize) -> Void).self)
        reserve(space, right: screen.maxX - frame.maxX, top: frame.minY, bottom: screen.maxY - frame.maxY)
        spacing(UInt32(cid), space, CGSize(width: frame.minX - screen.width, height: 0))
        if first {
            let size = fn("SLSTileSpaceMoveSpacersForSize", (@convention(c) (UInt64, CGSize) -> Void).self)
            size(base, screen.size)
        }
    }

    // AppKit's title bar is a separate window. Only a top-corner hit
    // inside that strip is acceptable. A full-size overlay still fails.
    static func accepts(_ hits: [Int], document: Int, strip: Int?) -> Bool {
        hits.count == 5 && hits.enumerated().allSatisfy { index, id in
            id == document || ((index == 1 || index == 2) && id == strip)
        }
    }

    static func selfCheck() throws {
        try require(accepts([1, 2, 2, 1, 1], document: 1, strip: 2) &&
                    accepts([1, 1, 1, 1, 1], document: 1, strip: nil) &&
                    !accepts([2, 2, 2, 1, 1], document: 1, strip: 2) &&
                    !accepts([1, 2, 3, 1, 1], document: 1, strip: 2) &&
                    !accepts([1, 1, 1, 2, 1], document: 1, strip: 2) &&
                    !accepts([], document: 1, strip: 2), "document input checks")
    }

    func check(_ frame: CGRect) throws {
        try verify()
        try require(guest.frame().map { near($0, frame) } == true,
                    "wanted \(rect(frame)), saw \(guest.frame().map(rect) ?? "unknown")")
        let hits = points(frame).map { hit($0) }
        let strip = onScreen().first {
            $0.pid == guest.pid && $0.layer == 0 && $0.n != guest.id &&
            abs($0.r.minY - frame.minY) <= 1 && abs($0.r.minX - frame.minX) <= 1 &&
            abs($0.r.width - frame.width) <= 1 && (17...80).contains($0.r.height) && spacesOf($0.n) == [space]
        }
        try require(Self.accepts(hits, document: guest.id, strip: strip?.n),
                    "input targets \(hits), document \(guest.id), title bar \(strip?.n ?? 0)")
    }
}

extension Lab {
    private func join(_ guest: Guest, space: UInt64) throws -> NativePair {
        let w = makeShell()
        w.collectionBehavior = [.fullScreenPrimary, .fullScreenAllowsTiling]
        windows.append(w)
        let can = NSSelectorFromString("_canJoinFullScreenSpace:")
        let join = NSSelectorFromString("_joinTiledFullScreenSpace:usingPosition:")
        guard let query = class_getInstanceMethod(NSWindow.self, can), let action = class_getInstanceMethod(NSWindow.self, join),
              let a = method_getTypeEncoding(query), String(cString: a) == "B24@0:8Q16",
              let b = method_getTypeEncoding(action), String(cString: b) == "B32@0:8Q16Q24" else {
            throw Failure("incompatible full-screen join methods")
        }
        let allowed = unsafeBitCast(method_getImplementation(query), to: (@convention(c) (AnyObject, Selector, UInt64) -> Bool).self)
        let enter = unsafeBitCast(method_getImplementation(action), to: (@convention(c) (AnyObject, Selector, UInt64, UInt64) -> Bool).self)
        try require(allowed(w, can, space), "AppKit declined the join")
        try safe()
        try guest.validate()
        try require(sole(guest, in: space) && !w.isVisible && w.windowNumber > 0 && spacesOf(w.windowNumber).isEmpty,
                    "guest or shell already in use")
        // 2 placed the shell first on 26C62. Verify the result independently.
        try require(enter(w, join, space, 2), "AppKit join refused")
        spin(0.85)
        guard let ids = tiles(space), ids.count == 2 else { throw Failure("no native pair") }
        let result = NativePair(space: space, shell: w, guest: guest, base: ids[0], document: ids[1])
        try result.verify()
        pair = result
        try safe()
        w.ignoresMouseEvents = true
        w.isOpaque = false
        w.backgroundColor = .clear
        return result
    }

    private func focusShell(_ p: NativePair) throws {
        try safe()
        let app = AXUIElementCreateApplication(getpid())
        _ = AXUIElementSetAttributeValue(app, kAXFrontmostAttribute as CFString, kCFBooleanTrue)
        NSApp.activate()
        p.shell.makeKeyAndOrderFront(nil)
        try require(spin(0.5) { NSApp.isActive && p.shell.isKeyWindow }, "shell lost keyboard focus")
        try safe()
    }

    private func switchLocal(_ p: NativePair, page: CGRect) throws {
        let cover = try panel(page, raised: true)
        for i in 1...3 {
            try safe()
            cover.orderFrontRegardless()
            try focusShell(p)
            for delay in [0.025, 0.275] {
                spin(delay)
                try safe()
                try require(NSApp.isActive && p.shell.isKeyWindow && points(page).allSatisfy { hit($0) == cover.windowNumber },
                            "local page lost focus or exposed the document")
            }
            try p.guest.focus()
            cover.orderOut(nil)
            try require(spin(0.5) { hit(CGPoint(x: page.midX, y: page.midY)) == p.guest.id }, "document still covered")
            try keyReceipt(p.guest)
            for delay in [0.025, 0.275] {
                spin(delay)
                try safe()
                try p.check(page)
            }
            print("local page round trip \(i), same Space and tiles, key received")
        }
    }

    private func releaseDocument(_ p: NativePair) throws {
        try safe()
        reserve(p.space)
        let spacing = fn("SLSSpaceSetInterTileSpacing", (@convention(c) (UInt32, UInt64, CGSize) -> Void).self)
        spacing(UInt32(cid), p.space, CGSize(width: 12, height: 0))
        spin(0.2)
        p.shell.ignoresMouseEvents = false
        try focusShell(p)
        try require(AXUIElementSetAttributeValue(p.guest.ax, "AXFullScreen" as CFString, kCFBooleanFalse) == .success,
                    "document exit refused")
        spin(1.2)
        try p.guest.validate()
        try require(tiles(p.space) == [p.base] && tileWindow(p.base) == p.shell.windowNumber &&
                    spacesOf(p.shell.windowNumber) == [p.space] && spacesOf(p.guest.id) == [desktop] &&
                    p.guest.frame().map { near($0, p.guest.original) } == true, "failed to separate the pair")
        print("guest restored, shell \(p.space), current Space \(ScreenState.read()[primary]?.current ?? 0)")
        pair = nil
        nativeGuest = nil
        try safe()
    }

    // Don't let a successful final snapshot hide a trip through the desktop.
    // A short-lived extra Space is permitted only on display 1, during separation.
    private func observe(_ seconds: Double, in space: UInt64, until done: (ScreenState) throws -> Bool) throws {
        var failure: Error?
        let finished = spin(seconds) {
            do {
                let row = try checkedDisplay()
                try require(row.current == space && row.spaces[space] == 4, "shell Space lost focus")
                return try done(row)
            } catch { failure = error; return true }
        }
        if let failure { throw failure }
        try require(finished, "native transition timed out")
    }

    private func separate(_ p: NativePair) throws {
        let action = NSSelectorFromString("_maximizeTileToFillScreen")
        guard let method = class_getInstanceMethod(NSWindow.self, action),
              let signature = method_getTypeEncoding(method), String(cString: signature) == "v16@0:8" else {
            throw Failure("incompatible full-screen separation method")
        }
        let expand = unsafeBitCast(method_getImplementation(method), to: (@convention(c) (AnyObject, Selector) -> Void).self)
        try focusShell(p)
        try p.verify()
        try safe()
        try require(parked == nil && full == p.space && home.spaces[p.space] == nil, "unexpected presentation")
        let g = p.guest, start = now()
        expand(p.shell, action)
        var detached: UInt64?
        func shellAlone(_ row: ScreenState) -> Bool {
            row.owners[p.space] == getpid() && tiles(p.space) == [p.base] && tileWindow(p.base) == p.shell.windowNumber &&
                spacesOf(p.shell.windowNumber) == [p.space] && NSApp.isActive && p.shell.isKeyWindow
        }
        try observe(2.5, in: p.space) { row in
            let extra = row.spaces.keys.filter { $0 != p.space && home.spaces[$0] == nil }
            try require(extra.count <= 1 && home.spaces.allSatisfy { row.spaces[$0.key] == $0.value },
                        "unexpected Space during separation")
            guard let space = extra.first, shellAlone(row), sole(g, in: space),
                  row.matches(try home.adding(space, owner: g.pid), desktop: desktop, added: p.space) else { return false }
            detached = space
            return true
        }
        guard let other = detached else { throw Failure("missing detached Space") }
        try g.validate()
        let row = try checkedDisplay(), expected = try home.adding(other, owner: g.pid)
        try require(row.matches(expected, desktop: desktop, added: p.space) && shellAlone(row) && sole(g, in: other),
                    "cannot confirm both single tiles")
        reserve(p.space)
        let spacing = fn("SLSSpaceSetInterTileSpacing", (@convention(c) (UInt32, UInt64, CGSize) -> Void).self)
        spacing(UInt32(cid), p.space, CGSize(width: 12, height: 0))
        p.shell.ignoresMouseEvents = false
        try require(AXUIElementSetAttributeValue(g.ax, "AXFullScreen" as CFString, kCFBooleanFalse) == .success,
                    "background exit refused")
        var restored: Double?
        try observe(2.5, in: p.space) { row in
            try require(shellAlone(row) && row.spaces.keys.allSatisfy { $0 == p.space || expected.spaces[$0] != nil },
                        "shell changed during return")
            guard row.matches(home, desktop: desktop, added: p.space), spacesOf(g.id) == [desktop],
                  g.frame().map({ near($0, g.original) }) == true else {
                try require(restored == nil, "return did not hold")
                return false
            }
            if restored == nil { restored = now() }
            return now() - (restored ?? now()) >= 0.35
        }
        try g.validate()
        pair = nil
        nativeGuest = nil
        try safe()
        print("document returned in \(Int(((restored ?? now()) - start) * 1000)) ms, shell stayed key and full screen")
    }

    private func enter(_ g: Guest) throws -> UInt64 {
        try g.focus()
        try safe()
        try g.validate()
        nativeGuest = g
        try require(spacesOf(g.id) == [desktop] && AXUIElementSetAttributeValue(g.ax, "AXFullScreen" as CFString, kCFBooleanTrue) == .success,
                    "guest full screen refused")
        spin(3) {
            guard let row = ScreenState.read()[primary], row.spaces[row.current] == 4, home.spaces[row.current] == nil,
                  row.owners[row.current] == g.pid, sole(g, in: row.current) else { return false }
            full = row.current
            return true
        }
        guard let space = full else { throw Failure("no new exclusive guest Space") }
        spin(0.7)
        try safe()
        try g.validate()
        try require(sole(g, in: space), "guest no longer exclusive")
        return space
    }

    // A separate, occupied Space is a control for warm switching. This
    // experiment doesn't count it as a single-Space solution.
    private func prepareSecond(_ g: Guest) throws {
        let space = try enter(g)
        guard let tile = tiles(space)?.first, sole(g, in: space, tile: tile) else { throw Failure("no second tile") }
        parked = (g, space, tile)
        full = nil
        nativeGuest = nil
        setCurrent(cid, primary as CFString, desktop)
        spin(0.6)
        try safe()
    }

    private func exchange(_ p: NativePair, page: CGRect) throws -> NativePair {
        let create = fn("SLSTransactionCreate", (@convention(c) (UInt32) -> Unmanaged<CFTypeRef>?).self)
        let move = fn("SLSTransactionSpaceTileMoveToSpaceAtIndex",
                      (@convention(c) (CFTypeRef, UInt64, UInt64, UInt64) -> Void).self)
        let commit = fn("SLSTransactionCommit", (@convention(c) (CFTypeRef, Int32) -> Void).self)
        guard let other = parked, let tx = create(UInt32(cid))?.takeRetainedValue() else { throw Failure("no exchange") }
        let g = other.guest
        try safe()
        try p.verify()
        try require(other.space != p.space && p.guest.pid != g.pid && p.guest.id != g.id &&
                    p.document != other.tile && p.base != other.tile, "reused identity")
        let start = now()
        move(tx, p.document, other.space, 1)
        move(tx, other.tile, p.space, 1)
        commit(tx, 0)
        let next = NativePair(space: p.space, shell: p.shell, guest: g, base: p.base, document: other.tile)
        let expected = try home.adding(other.space, owner: p.guest.pid)
        try observe(1, in: p.space) { row in
            try require(row.spaces.count == expected.spaces.count + 1 && row.spaces[other.space] == 4,
                        "Space set changed during exchange")
            return row.matches(expected, desktop: desktop, added: p.space, owner: nil) &&
                sole(p.guest, in: other.space, tile: p.document) && tiles(p.space) == [p.base, other.tile] &&
                spacesOf(g.id) == [p.space]
        }
        parked = (p.guest, other.space, p.document)
        nativeGuest = g
        pair = next
        try safe()
        try next.layout(page, first: true)
        try observe(1, in: p.space) { _ in
            g.frame().map { near($0, page) } == true
        }
        try safe()
        try g.focus()
        var first: Double?
        var stable: Double?
        var interrupted = false
        var obstruction: Int?
        let point = CGPoint(x: page.midX, y: page.midY)
        // Test-only observation window. A correct initial hit can still be
        // intercepted by another window a few frames later. Keep its time
        // separate from the time spent checking stability.
        try observe(1.4, in: p.space) { _ in
            let center = hit(point)
            if center != g.id {
                if stable != nil { interrupted = true }
                stable = nil
                if obstruction != center {
                    let w = onScreen().first { $0.n == center }
                    let owner = w?.pid == g.pid ? "incoming" : (w?.pid == p.guest.pid ? "outgoing" : "other")
                    print("obstruction at \(Int((now() - start) * 1000)) ms, \(owner), layer \(w?.layer ?? -1), \(w.map { rect($0.r) } ?? "unlisted")")
                    obstruction = center
                }
                return false
            }
            if let stable { return now() - stable >= 0.10 }
            stable = now()
            if first == nil {
                try next.check(page)
                try keyReceipt(g)
                first = now()
            }
            return false
        }
        try safe()
        try next.check(page)
        guard let first, let stable else { throw Failure("no input measurement") }
        try observe(0.6, in: p.space) { _ in
            try require(hit(point) == g.id, "lost input after settling")
            return now() - stable >= 0.35
        }
        try safe()
        try next.check(page)
        try keyReceipt(g)
        print("switched to \(g.pid), first key \(Int((first - start) * 1000)) ms, stable center from \(Int((stable - start) * 1000)) ms, interrupted \(interrupted)")
        try require(!interrupted, "center intercepted after first valid input")
        return next
    }

    private func releaseParked(_ p: NativePair) throws {
        guard let other = parked else { throw Failure("missing background guest") }
        try safe()
        let g = other.guest
        try require(AXUIElementSetAttributeValue(g.ax, "AXFullScreen" as CFString, kCFBooleanFalse) == .success,
                    "background document exit refused")
        try observe(2.5, in: p.space) { row in
            row.matches(home, desktop: desktop, added: p.space, owner: nil) && spacesOf(g.id) == [desktop] &&
                g.frame().map { near($0, g.original) } == true
        }
        try g.validate()
        parked = nil
        try safe()
    }

    func exerciseJoined() throws {
        try require(CGPreflightPostEventAccess(), "need existing permission to post to the test app")
        let g = try launch(count: 1)[0]
        if mode == .exchange { try prepareSecond(launch(count: 1)[0]) }
        let space = try enter(g)
        reserve(space, left: 260, right: 8, top: 42, bottom: 8)
        spin(0.35)
        try safe()
        try keyReceipt(g)
        let p = try join(g, space: space)
        let screen = mainDisplay()
        let page = CGRect(x: 260, y: 42, width: screen.width - 268, height: screen.height - 50)
        for (i, offsets) in [(260, 42), (8, 42), (260, 8), (8, 8), (260, 42)].enumerated() {
            try safe()
            let top = CGFloat(offsets.1)
            let frame = CGRect(x: CGFloat(offsets.0), y: top, width: page.width, height: screen.height - top - 8)
            try p.layout(frame, first: i == 0)
            spin(0.22)
            try safe()
            try g.focus()
            spin(0.32)
            try safe()
            try p.check(frame)
            try keyReceipt(g)
            print("joined \(rect(frame)), document and title bar hits verified, key received")
        }
        switch mode {
        case .release: try releaseDocument(p)
        case .separate: try separate(p)
        case .exchange:
            var current = p
            for _ in 0..<20 { current = try exchange(current, page: page) }
            try releaseParked(current)
            try separate(current)
        default: try switchLocal(p, page: page)
        }
    }

    func restoreNative() -> Bool {
        guard mode.nativePair else { return true }
        // Close our own UI first so AppKit returns the document to a sole
        // tile. Never clear a reservation with a third party in that Space.
        for w in windows.reversed() { w.orderOut(nil); w.close() }
        windows.removeAll()
        // The transaction may have completed after a timeout. Locate each
        // child again without assuming which of the new Spaces it owns.
        var ok = true
        for g in [parked?.guest, nativeGuest].compactMap({ $0 }) {
            guard restoreChild(g) else { ok = false; continue }
        }
        return ok
    }

    private func restoreChild(_ g: Guest) -> Bool {
        func owned() -> UInt64? {
            guard let f = spacesOf(g.id).first, home.spaces[f] == nil, ScreenState.read()[primary]?.owners[f] == g.pid,
                  sole(g, in: f) else { return nil }
            return f
        }
        spin(2) { spacesOf(g.id) == [desktop] || owned() != nil }
        guard display == CGMainDisplayID(), (try? g.validate()) != nil else { return false }
        if spacesOf(g.id) != [desktop] {
            guard let f = owned() else { return false }
            reserve(f)
            _ = AXUIElementSetAttributeValue(g.ax, "AXFullScreen" as CFString, kCFBooleanFalse)
            spin(3) { spacesOf(g.id) == [desktop] && ScreenState.read()[primary]?.spaces[f] == nil }
        }
        spin(0.35)
        return spacesOf(g.id) == [desktop] && g.frame().map { near($0, g.original) } == true
    }
}
