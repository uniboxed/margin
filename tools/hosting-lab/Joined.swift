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

private func sole(_ guest: Guest, in space: UInt64) -> Bool {
    guard let list = tiles(space), list.count == 1, let tile = list.first else { return false }
    return tileWindow(tile) == guest.id && spacesOf(guest.id) == [space]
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

    func exerciseJoined() throws {
        try require(CGPreflightPostEventAccess(), "need existing permission to post to the test app")
        let g = try launch(count: 1)[0]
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
        if mode == .release { try releaseDocument(p) }
        else { try switchLocal(p, page: page) }
    }

    func restoreNative() -> Bool {
        guard mode.nativePair else { return true }
        // Close our own UI first so AppKit returns the document to a sole
        // tile. Never clear a reservation with a third party in that Space.
        for w in windows.reversed() { w.orderOut(nil); w.close() }
        windows.removeAll()
        guard let g = nativeGuest else { return true }
        spin(2) {
            spacesOf(g.id) == [desktop] || full.map { sole(g, in: $0) && ScreenState.read()[primary]?.owners[$0] == g.pid } == true
        }
        guard display == CGMainDisplayID(), (try? g.validate()) != nil else { return false }
        if spacesOf(g.id) != [desktop] {
            guard let f = full, home.spaces[f] == nil, ScreenState.read()[primary]?.owners[f] == g.pid,
                  sole(g, in: f) else { return false }
            reserve(f)
            _ = AXUIElementSetAttributeValue(g.ax, "AXFullScreen" as CFString, kCFBooleanFalse)
            spin(3) { spacesOf(g.id) == [desktop] && ScreenState.read()[primary]?.spaces == home.spaces }
        }
        spin(0.35)
        return spacesOf(g.id) == [desktop] && g.frame().map { near($0, g.original) } == true
    }
}
