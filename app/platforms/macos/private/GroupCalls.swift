// Private calls for the leftover Spaces' sweep (SpaceSweep.swift). Keep the operation table
// optional. A partially resolved table must never change a Space.
import AppKit
import ObjectiveC

struct GroupCalls {
    // From macOS 27.0 on (decisions/2026-12-18-hosting-needs-macos-27.md). Every call below must still resolve with its expected signature.
    static let requested: Bool = {
        #if arch(arm64)
        return !PrivateCalls.inTests && HostDestination.hostsAppsHere
        #else
        return false
        #endif
    }()

    private typealias Join = @convention(c) (AnyObject, Selector, UInt64, UInt64) -> Bool
    private typealias Restore = @convention(c) (AnyObject, Selector) -> Void
    private typealias Configure = @convention(c) (UInt32, UInt64, CFDictionary) -> Void
    private typealias Create = @convention(c) (UInt32) -> Unmanaged<CFTypeRef>?
    private typealias Move = @convention(c) (CFTypeRef, UInt64, UInt64, UInt64) -> Void
    private typealias Commit = @convention(c) (CFTypeRef, Int32) -> Void
    private let joinSelector = NSSelectorFromString("_joinTiledFullScreenSpace:usingPosition:")
    private let restoreSelector = NSSelectorFromString("_enterFullScreenModeForRestoration")
    private let join: Join
    private let restore: Restore
    private let configure: Configure
    private let create: Create
    private let move: Move
    private let commit: Commit
    private let connection: @convention(c) () -> UInt32

    init?(_ resolver: PrivateResolver) {
        guard Self.requested,
              let enter = class_getInstanceMethod(NSWindow.self, joinSelector),
              let encoding = method_getTypeEncoding(enter), String(cString: encoding) == "B32@0:8Q16Q24",
              let background = class_getInstanceMethod(NSWindow.self, restoreSelector),
              let code = method_getTypeEncoding(background), String(cString: code) == "v16@0:8",
              let cid = resolver.function("SLSMainConnectionID", in: .skyLight),
              let values = resolver.function("SLSSpaceSetValues", in: .skyLight),
              let start = resolver.function("SLSTransactionCreate", in: .skyLight),
              let tile = resolver.function("SLSTransactionSpaceTileMoveToSpaceAtIndex", in: .skyLight),
              let finish = resolver.function("SLSTransactionCommit", in: .skyLight) else { return nil }
        join = unsafeBitCast(method_getImplementation(enter), to: Join.self)
        restore = unsafeBitCast(method_getImplementation(background), to: Restore.self)
        connection = unsafeBitCast(cid, to: (@convention(c) () -> UInt32).self)
        configure = unsafeBitCast(values, to: Configure.self)
        create = unsafeBitCast(start, to: Create.self)
        move = unsafeBitCast(tile, to: Move.self)
        commit = unsafeBitCast(finish, to: Commit.self)
    }

    func capacity(_ count: Int, space: UInt64) -> Bool {
        let cid = connection()
        guard cid != 0, space != 0, count >= 2, Int32(exactly: count) != nil else { return false }
        configure(cid, space, ["Max Tile Config": ["Width": count, "Height": 1]] as CFDictionary)
        return true
    }

    func detach(_ tile: UInt64, to spare: UInt64) -> Bool {
        let cid = connection()
        guard cid != 0, tile != 0, spare != 0, tile != spare,
              let batch = create(cid)?.takeRetainedValue() else { return false }
        move(batch, tile, spare, 1)
        commit(batch, 0)
        return true
    }

    // A tile (a leftover's placeholder: SpaceSweep.swift) moved into `space`, one of this process's own, at `index`
    // (its layout's end). Its limit raised first (`capacity`).
    func gather(_ tile: UInt64, into space: UInt64, at index: Int) -> Bool {
        let cid = connection()
        guard cid != 0, tile != 0, space != 0, tile != space, index >= 1,
              let batch = create(cid)?.takeRetainedValue() else { return false }
        move(batch, tile, space, UInt64(index))
        commit(batch, 0)
        return true
    }

    // Keep one of our own windows in the incoming Space until the move
    // is confirmed. AppKit can then retire the Space by closing that window.
    // (On a given display: the sweep's helper has no window of Margin's.)
    func companion(on screen: NSScreen, joining source: UInt64?) -> NSWindow? {
        let rect = CGRect(x: screen.frame.minX + 65, y: screen.frame.minY + 65, width: 590, height: 490)
        let w = NSWindow(contentRect: rect, styleMask: [.titled, .resizable, .closable, .fullSizeContentView],
                         backing: .buffered, defer: false)
        w.isReleasedWhenClosed = false
        w.isRestorable = false
        w.collectionBehavior = [.fullScreenPrimary, .fullScreenAllowsTiling]
        w.tabbingMode = .disallowed
        w.isOpaque = false
        w.backgroundColor = .clear
        w.ignoresMouseEvents = true
        w.setFrameOrigin(rect.origin)
        guard w.screen == screen else { w.close(); return nil }
        if let source {
            guard join(w, joinSelector, source, 2) else { w.close(); return nil }
        } else {
            restore(w, restoreSelector)
        }
        return w
    }
}
