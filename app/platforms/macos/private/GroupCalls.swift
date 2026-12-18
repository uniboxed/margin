// Private calls for the single full-screen group. Keep the operation table
// optional. A partially resolved table must never change a Space.
import AppKit
import ObjectiveC

struct GroupCalls {
    // Margin's one full-screen route from macOS 27.3 on (decisions/2026-12-17-single-space-default.md), where the
    // window manager refuses the moves the earlier route makes. Earlier versions keep that route until single-Space is
    // checked on them. Every call below must still resolve with its expected signature.
    static let requested: Bool = {
        #if arch(arm64)
        return !PrivateCalls.inTests && HostDestination.requiresProcessPlacement(ProcessInfo.processInfo.operatingSystemVersion)
        #else
        return false
        #endif
    }()

    private typealias Join = @convention(c) (AnyObject, Selector, UInt64, UInt64) -> Bool
    private typealias Restore = @convention(c) (AnyObject, Selector) -> Void
    private typealias Divide = @convention(c) (UInt32, UInt64, UInt64, UInt64, CGPoint, UInt64) -> Void
    private typealias FencedDivide = @convention(c) (UInt32, UInt64, UInt64, UInt64, CGPoint, UInt64, mach_port_t) -> Void
    private typealias CreateFence = @convention(c) (AnyObject, Selector) -> mach_port_t
    private let fencedDivide: FencedDivide?
    private let contextSelector = NSSelectorFromString("_windowLayerContext")
    private let fenceSelector = NSSelectorFromString("createFencePort")
    private typealias Configure = @convention(c) (UInt32, UInt64, CFDictionary) -> Void
    private typealias Create = @convention(c) (UInt32) -> Unmanaged<CFTypeRef>?
    private typealias Move = @convention(c) (CFTypeRef, UInt64, UInt64, UInt64) -> Void
    private typealias Commit = @convention(c) (CFTypeRef, Int32) -> Void
    private let joinSelector = NSSelectorFromString("_joinTiledFullScreenSpace:usingPosition:")
    private let restoreSelector = NSSelectorFromString("_enterFullScreenModeForRestoration")
    private let join: Join
    private let restore: Restore
    private let divide: Divide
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
              let point = resolver.function("SLSSpaceMoveSpacersToPoint", in: .skyLight),
              let values = resolver.function("SLSSpaceSetValues", in: .skyLight),
              let start = resolver.function("SLSTransactionCreate", in: .skyLight),
              let tile = resolver.function("SLSTransactionSpaceTileMoveToSpaceAtIndex", in: .skyLight),
              let finish = resolver.function("SLSTransactionCommit", in: .skyLight) else { return nil }
        join = unsafeBitCast(method_getImplementation(enter), to: Join.self)
        restore = unsafeBitCast(method_getImplementation(background), to: Restore.self)
        connection = unsafeBitCast(cid, to: (@convention(c) () -> UInt32).self)
        divide = unsafeBitCast(point, to: Divide.self)
        fencedDivide = resolver.function("SLSSpaceClientDrivenMoveSpacersToPointFenced", in: .skyLight)
            .map { unsafeBitCast($0, to: FencedDivide.self) }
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

    // On this build an unfenced divider move translates the old surface
    // until the app acknowledges its new size. Use our own drawing context
    // to coordinate the resize. Keep the parent Space as the target: the
    // hosted window still needs its resize notification.
    private func fence(_ shell: Int) -> mach_port_t? {
        guard let window = NSApp.window(withWindowNumber: shell), window.isVisible,
              let layer = class_getInstanceMethod(type(of: window), contextSelector),
              let result = method_getTypeEncoding(layer), String(cString: result) == "@16@0:8",
              let context = window.perform(contextSelector)?.takeUnretainedValue(),
              let cls = object_getClass(context), let method = class_getInstanceMethod(cls, fenceSelector),
              let encoding = method_getTypeEncoding(method), String(cString: encoding) == "I16@0:8" else { return nil }
        let create = unsafeBitCast(method_getImplementation(method), to: CreateFence.self)
        let port = create(context, fenceSelector)
        return port == MACH_PORT_NULL || port == mach_port_t.max ? nil : port
    }

    func position(_ point: CGPoint, space: UInt64, syncing shell: Int?) -> Bool {
        let cid = connection()
        guard cid != 0, space != 0, point.x.isFinite, point.y.isFinite else { return false }
        if let shell, let fencedDivide, let port = fence(shell) {
            defer { mach_port_deallocate(mach_task_self_, port) }
            fencedDivide(cid, space, 1, 0, point, 1, port)
        } else {
            divide(cid, space, 1, 0, point, 1)
        }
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
    func companion(shell: Int, joining source: UInt64?) -> NSWindow? {
        guard let screen = NSApp.window(withWindowNumber: shell)?.screen else { return nil }
        return companion(on: screen, joining: source)
    }

    // The same window on a given display (SpaceSweep.swift: a helper with no window of Margin's).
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
