// The Dock's own add-tile request (decisions/2026-12-17-dock-tile-admission.md): another app's ordinary window added as
// a tile beside a window of Margin's in a full-screen Space of Margin's, by the Dock's full-screen service
// (com.apple.dock.fullscreen). The Dock tells the window's own app to join that Space as a tile, with no transition:
// no zoom, no Space of the app's own, no Space change. Measured on the real Mac (27.3, 26C62): accepted in 6–9 ms, the
// guest's will/did-enter full screen 9–17 ms later, the screen showing it within two frames.
//
// It's sent over AppKit's own shared connection to that service (`+[NSDockConnection connectionWithServiceName:]`
// returns the one AppKit opened for this app at its first window), with the two requests AppKit itself sends:
// - message 16, can-add: `wid` and the parent Space `spid`; the reply's `add` and `switching`.
// - message 17, add-tile: the same and `left`; the reply's `success` and the new tile's `spid`.
// The Dock refuses a parent with more than one tile, so the parent is always a companion's one-tile Space
// (GroupCalls.companion), never Margin's group itself.
import AppKit
import ObjectiveC
import XPC

// AppKit's own shared connection to the Dock's full-screen service, and its synchronous send. Nil unless both methods
// are there with the signatures checked (27.3: `@24@0:8@16`, `v36@0:8@16B24@?28`).
@MainActor
struct DockConnection {
    private typealias Connect = @convention(c) (AnyClass, Selector, NSString) -> AnyObject?
    private typealias Send = @convention(c) (AnyObject, Selector, xpc_object_t, Bool, @convention(block) (xpc_object_t?) -> Void) -> Void
    nonisolated static let service = "com.apple.dock.fullscreen"
    private let dockClass: AnyClass
    private let connectSelector = NSSelectorFromString("connectionWithServiceName:")
    private let sendSelector = NSSelectorFromString("sendMessage:synchronous:replyHandler:")
    private let connect: Connect
    private let send: Send

    init?() {
        guard let dock = NSClassFromString("NSDockConnection"),
              let connectMethod = class_getClassMethod(dock, connectSelector),
              let connectEncoding = method_getTypeEncoding(connectMethod), String(cString: connectEncoding) == "@24@0:8@16",
              let sendMethod = class_getInstanceMethod(dock, sendSelector),
              let sendEncoding = method_getTypeEncoding(sendMethod), String(cString: sendEncoding) == "v36@0:8@16B24@?28"
        else { return nil }
        dockClass = dock
        connect = unsafeBitCast(method_getImplementation(connectMethod), to: Connect.self)
        send = unsafeBitCast(method_getImplementation(sendMethod), to: Send.self)
    }

    // One request, its reply (nil: no connection, or no reply). Synchronous, on the main thread, as AppKit sends them.
    func request(_ body: xpc_object_t) -> xpc_object_t? {
        guard let connection = connect(dockClass, connectSelector, Self.service as NSString) else { return nil }
        var reply: xpc_object_t?
        send(connection, sendSelector, body, true) { reply = $0 }
        guard let reply, xpc_get_type(reply) == XPC_TYPE_DICTIONARY else { return nil }
        return reply
    }
}

@MainActor
final class DockTiles {
    private let dock: DockConnection

    // Nil unless the connection's methods are there (DockConnection), and never in the tests (`MarginDockTiles` NO: off).
    init?() {
        guard GroupCalls.requested, UserDefaults.standard.object(forKey: "MarginDockTiles") as? Bool != false,
              let dock = DockConnection() else { return nil }
        self.dock = dock
    }

    // One request, its reply (nil: no connection, or no reply).
    private func request(_ message: UInt64, window: Int, parent: UInt64, left: Bool?) -> xpc_object_t? {
        guard window > 0, parent > 0 else { return nil }
        let body = xpc_dictionary_create(nil, nil, 0)
        xpc_dictionary_set_uint64(body, "message", message)
        xpc_dictionary_set_uint64(body, "wid", UInt64(window))
        xpc_dictionary_set_uint64(body, "spid", parent)
        if let left { xpc_dictionary_set_bool(body, "left", left) }
        return dock.request(body)
    }

    // The Dock's word that `window` can join `parent` now (its `add`, and no Space change under way). Nil: unread.
    func canAdd(window: Int, to parent: UInt64) -> Bool? {
        guard let reply = request(16, window: window, parent: parent, left: nil) else { return nil }
        return xpc_dictionary_get_bool(reply, "add") && !xpc_dictionary_get_bool(reply, "switching")
    }

    // `window` asked to join `parent` as its second tile, on its right: the new tile, or nil (refused, or no reply).
    // Its app joins in its own time: the caller reads the tile and the window's Space before going on.
    func add(window: Int, to parent: UInt64) -> UInt64? {
        guard canAdd(window: window, to: parent) == true,
              let reply = request(17, window: window, parent: parent, left: false),
              xpc_dictionary_get_bool(reply, "success") else { return nil }
        let tile = xpc_dictionary_get_uint64(reply, "spid")
        return tile > 0 ? tile : nil
    }
}

// The Dock's exit of a leftover full-screen Space (decisions/2026-12-18-leftover-space-exit.md): a Space nobody owns
// any more, holding only placeholder tiles of closed windows (decisions/2026-12-18-placeholder-tiles.md), which no
// other call removes and which outlives its owner until logout. The Dock's own exit (AppKit's
// `_NSFullScreenDockConnectionSendExitForSpace`, Mission Control's exit button) takes it away:
// - message 2, exit: `wid` (the placeholder's window), `spid` (the leftover), `subspid` (the placeholder's tile),
//   `exitForClose` true, `oldtransition` false, `gotospace` (a Space's name, `SLSSpaceCopyName`: where the Dock goes
//   after). The reply's `success`, and the transition's `duration` (0.5 s).
// The Dock refuses it unless the leftover is its display's current Space ("not the current space"), so it's made
// current first, as the window server shows a Space: shown (`SLSShowSpaces`), made current
// (`SLSManagedDisplaySetCurrentSpace`), the one before hidden (`SLSHideSpaces`). Made current alone, a jumble of
// several Spaces' windows was drawn. Measured on the real Mac (27.3, 26C62): accepted 0.15–0.3 s after it's current,
// the Dock back on `gotospace` 0.53 s later and the leftover gone 0.1 s after that; its content is seen meanwhile, so
// it's only ever sent under Margin's screen cover (HostEngine `exitLeftovers`). A placeholder alone can't be taken out
// of a live Space this way (success, nothing changes): only a whole ownerless Space goes.
@MainActor
final class DockExit {
    private typealias MainConnectionID = @convention(c) () -> UInt32
    private typealias ShowHide = @convention(c) (UInt32, CFArray) -> Int32
    private typealias SetCurrent = @convention(c) (UInt32, CFString, UInt64) -> Void
    private typealias CopyName = @convention(c) (UInt32, UInt64) -> Unmanaged<CFString>?
    private let dock: DockConnection
    private let connection: MainConnectionID
    private let show: ShowHide
    private let hide: ShowHide
    private let setCurrent: SetCurrent
    private let copyName: CopyName

    // Nil off the single Space's route (and so in the tests), off by `MarginLeftoverExit` NO, or with any call missing.
    init?(_ resolver: PrivateResolver) {
        guard GroupCalls.requested, UserDefaults.standard.object(forKey: "MarginLeftoverExit") as? Bool != false,
              let dock = DockConnection(),
              let cid = resolver.function("SLSMainConnectionID", in: .skyLight),
              let show = resolver.function("SLSShowSpaces", in: .skyLight),
              let hide = resolver.function("SLSHideSpaces", in: .skyLight),
              let current = resolver.function("SLSManagedDisplaySetCurrentSpace", in: .skyLight),
              let name = resolver.function("SLSSpaceCopyName", in: .skyLight) else { return nil }
        self.dock = dock
        connection = unsafeBitCast(cid, to: MainConnectionID.self)
        self.show = unsafeBitCast(show, to: ShowHide.self)
        self.hide = unsafeBitCast(hide, to: ShowHide.self)
        setCurrent = unsafeBitCast(current, to: SetCurrent.self)
        copyName = unsafeBitCast(name, to: CopyName.self)
    }

    // `space` made `display`'s current Space in `previous`'s place: shown, made current, `previous` hidden. The caller
    // reads the display's current Space after.
    func makeCurrent(_ space: UInt64, hiding previous: UInt64, display: String) -> Bool {
        let cid = connection()
        guard cid != 0, space > 0, previous > 0, space != previous, !display.isEmpty else { return false }
        _ = show(cid, [NSNumber(value: space)] as CFArray)
        setCurrent(cid, display as CFString, space)
        _ = hide(cid, [NSNumber(value: previous)] as CFArray)
        return true
    }

    // The Dock asked to take `space` out of full screen as its placeholder `window` (in `tile`) closes, and to go to
    // `goto` after: its `success` (nil: no name for `goto`, no connection, or no reply). Refused unless `space` is current.
    func exit(_ space: UInt64, tile: UInt64, window: Int, goto: UInt64) -> Bool? {
        let cid = connection()
        guard cid != 0, space > 0, tile > 0, window > 0, goto > 0,
              let name = copyName(cid, goto)?.takeRetainedValue() as String?, !name.isEmpty else { return nil }
        let body = xpc_dictionary_create(nil, nil, 0)
        xpc_dictionary_set_uint64(body, "message", 2)
        xpc_dictionary_set_uint64(body, "wid", UInt64(window))
        xpc_dictionary_set_uint64(body, "spid", space)
        xpc_dictionary_set_uint64(body, "subspid", tile)
        xpc_dictionary_set_bool(body, "exitForClose", true)
        xpc_dictionary_set_bool(body, "oldtransition", false)
        name.withCString { xpc_dictionary_set_string(body, "gotospace", $0) }
        guard let reply = dock.request(body) else { return nil }
        return xpc_dictionary_get_bool(reply, "success")
    }
}
