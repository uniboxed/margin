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

@MainActor
final class DockTiles {
    private typealias Connect = @convention(c) (AnyClass, Selector, NSString) -> AnyObject?
    private typealias Send = @convention(c) (AnyObject, Selector, xpc_object_t, Bool, @convention(block) (xpc_object_t?) -> Void) -> Void
    nonisolated static let service = "com.apple.dock.fullscreen"
    private let dockClass: AnyClass
    private let connectSelector = NSSelectorFromString("connectionWithServiceName:")
    private let sendSelector = NSSelectorFromString("sendMessage:synchronous:replyHandler:")
    private let connect: Connect
    private let send: Send

    // Nil unless both methods are there with the signatures checked (27.3: `@24@0:8@16`, `v36@0:8@16B24@?28`), and
    // never in the tests (`MarginDockTiles` NO: off).
    init?() {
        guard GroupCalls.requested, UserDefaults.standard.object(forKey: "MarginDockTiles") as? Bool != false,
              let dock = NSClassFromString("NSDockConnection"),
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
    private func request(_ message: UInt64, window: Int, parent: UInt64, left: Bool?) -> xpc_object_t? {
        guard window > 0, parent > 0, let connection = connect(dockClass, connectSelector, Self.service as NSString) else { return nil }
        let body = xpc_dictionary_create(nil, nil, 0)
        xpc_dictionary_set_uint64(body, "message", message)
        xpc_dictionary_set_uint64(body, "wid", UInt64(window))
        xpc_dictionary_set_uint64(body, "spid", parent)
        if let left { xpc_dictionary_set_bool(body, "left", left) }
        var reply: xpc_object_t?
        send(connection, sendSelector, body, true) { reply = $0 }
        guard let reply, xpc_get_type(reply) == XPC_TYPE_DICTIONARY else { return nil }
        return reply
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
