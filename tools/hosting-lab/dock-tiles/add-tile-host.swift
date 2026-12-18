// Experiment 2 host: its own window into full screen (a one-tile Space, as Margin's), then the Dock's CanAddTile (16) and
// AddTile (17) for the guest's window into that Space, through AppKit's own sender on this process's Dock connection.
// Usage: h2 <guestWidFile> <seconds>
import AppKit
import MachO
func t(_ s: String) { print(String(format: "%.3f", CACurrentMediaTime()), "host:", s); fflush(stdout) }
let widFile = CommandLine.arguments[1], secs = Double(CommandLine.arguments[2])!
typealias MainCID = @convention(c) () -> UInt32
typealias CopySpaces = @convention(c) (UInt32, Int32, CFArray) -> Unmanaged<CFArray>?
typealias CopyManaged = @convention(c) (UInt32) -> Unmanaged<CFArray>?
let sky = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_NOW)
let mainCID = unsafeBitCast(dlsym(sky, "SLSMainConnectionID")!, to: MainCID.self)
let copySpaces = unsafeBitCast(dlsym(sky, "SLSCopySpacesForWindows")!, to: CopySpaces.self)
let copyManaged = unsafeBitCast(dlsym(sky, "SLSCopyManagedDisplaySpaces")!, to: CopyManaged.self)
let cid = mainCID()
func spaces(_ wid: Int) -> [UInt64] { (copySpaces(cid, 7, [NSNumber(value: wid)] as CFArray)?.takeRetainedValue() as? [NSNumber])?.map(\.uint64Value) ?? [] }
func current() -> UInt64 {
    let d = (copyManaged(cid)?.takeRetainedValue() as? [[String: Any]])?.first
    return ((d?["Current Space"] as? [String: Any])?["id64"] as? NSNumber)?.uint64Value ?? 0
}
func tiles(_ space: UInt64) -> String {
    for d in (copyManaged(cid)?.takeRetainedValue() as? [[String: Any]]) ?? [] {
        for s in (d["Spaces"] as? [[String: Any]]) ?? [] where (s["id64"] as? NSNumber)?.uint64Value == space {
            let tm = s["TileLayoutManager"] as? [String: Any]
            let ts = (tm?["TileSpaces"] as? [[String: Any]])?.map { "\(($0["id64"] as? NSNumber)?.uint64Value ?? 0):\(($0["appName"] as? String) ?? "?")" } ?? []
            return "type \(s["type"] ?? "?") tiles \(ts)"
        }
    }
    return "not listed"
}
// AppKit's local senders: unslid addresses from this build (26C62) plus AppKit's slide.
var slide = 0
for i in 0..<_dyld_image_count() where String(cString: _dyld_get_image_name(i)).hasSuffix("/AppKit") { slide = _dyld_get_image_vmaddr_slide(i) }
typealias CanAdd = @convention(c) (UInt64, UInt64, Bool, @convention(block) (Bool, Bool) -> Void) -> Void
typealias AddTile = @convention(c) (UInt64, UInt64, Bool, Bool, @convention(block) (Bool, UInt64) -> Void) -> Void
// The same requests built here and sent over AppKit's own shared Dock connection, found by name (no addresses).
import XPC
typealias Connect = @convention(c) (AnyClass, Selector, NSString) -> AnyObject?
typealias Send = @convention(c) (AnyObject, Selector, xpc_object_t, Bool, @convention(block) (xpc_object_t?) -> Void) -> Void
let dockClass: AnyClass = NSClassFromString("NSDockConnection")!
let connectSel = NSSelectorFromString("connectionWithServiceName:"), sendSel = NSSelectorFromString("sendMessage:synchronous:replyHandler:")
let connect = unsafeBitCast(method_getImplementation(class_getClassMethod(dockClass, connectSel)!), to: Connect.self)
let send = unsafeBitCast(method_getImplementation(class_getInstanceMethod(dockClass, sendSel)!), to: Send.self)
func dock(_ message: UInt64, _ wid: UInt64, _ spid: UInt64, left: Bool?) -> xpc_object_t? {
    guard let conn = connect(dockClass, connectSel, "com.apple.dock.fullscreen") else { t("no connection"); return nil }
    let d = xpc_dictionary_create(nil, nil, 0)
    xpc_dictionary_set_uint64(d, "message", message); xpc_dictionary_set_uint64(d, "wid", wid); xpc_dictionary_set_uint64(d, "spid", spid)
    if let left { xpc_dictionary_set_bool(d, "left", left) }
    var reply: xpc_object_t?
    send(conn, sendSel, d, true) { reply = $0 }
    return reply
}
let canAdd: (UInt64, UInt64, Bool, (Bool, Bool) -> Void) -> Void = { sp, w, _, done in
    let r = dock(16, w, sp, left: nil); done(r.map { xpc_dictionary_get_bool($0, "add") } ?? false, r.map { xpc_dictionary_get_bool($0, "switching") } ?? false) }
let addTile: (UInt64, UInt64, Bool, Bool, (Bool, UInt64) -> Void) -> Void = { sp, w, _, left, done in
    let r = dock(17, w, sp, left: left); done(r.map { xpc_dictionary_get_bool($0, "success") } ?? false, r.map { xpc_dictionary_get_uint64($0, "spid") } ?? 0) }
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let w = NSWindow(contentRect: NSRect(x: 100, y: 100, width: 900, height: 600), styleMask: [.titled, .closable, .resizable, .miniaturizable], backing: .buffered, defer: false)
w.collectionBehavior = [.fullScreenPrimary]
w.backgroundColor = NSColor(red: 0.2, green: 0.3, blue: 1, alpha: 1); w.title = "Experiment host 2"
w.makeKeyAndOrderFront(nil); app.activate(ignoringOtherApps: true)
t("AppKit slide \(String(slide, radix: 16))")
DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { t("host full screen ask"); w.toggleFullScreen(nil) }
DispatchQueue.main.asyncAfter(deadline: .now() + 3.5) {
    guard let s = try? String(contentsOfFile: widFile, encoding: .utf8), let gw = UInt64(s) else { t("no guest window"); return }
    let parent = spaces(w.windowNumber).first ?? 0
    t("host in full screen \(w.styleMask.contains(.fullScreen)), host Space \(parent) [\(tiles(parent))], current \(current()), guest \(gw) in \(spaces(Int(gw)))")
    canAdd(parent, gw, true) { add, switching in t("CanAddTile: add \(add) switching \(switching)") }
    let t0 = CACurrentMediaTime()
    addTile(parent, gw, true, false) { ok, sub in t("AddTile reply: success \(ok) tile Space \(sub) in \(Int((CACurrentMediaTime() - t0) * 1000)) ms") }
    var k = 0
    Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { tm in
        k += 1
        if k % 4 == 1 || k <= 6 { t("+\(Int((CACurrentMediaTime() - t0) * 1000)) ms: guest in \(spaces(Int(gw))), current \(current()), parent [\(tiles(parent))]") }
        if k >= 50 { tm.invalidate() }
    }
}
DispatchQueue.main.asyncAfter(deadline: .now() + secs - 2.0) { t("host leaves full screen"); if w.styleMask.contains(.fullScreen) { w.toggleFullScreen(nil) } }
DispatchQueue.main.asyncAfter(deadline: .now() + secs) { t("quit"); exit(0) }
app.run()
