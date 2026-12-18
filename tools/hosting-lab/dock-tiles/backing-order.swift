// Experiment 2 host: its own window into full screen (a one-tile Space, as Margin's), then the Dock's CanAddTile (16) and
// AddTile (17) for the guest's window into that Space, through AppKit's own sender on this process's Dock connection.
// Usage: h2 <guestWidFile> <seconds>
import AppKit
import MachO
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
let canAdd = unsafeBitCast(UInt(0x18a75bc14 + slide), to: CanAdd.self)
let addTile = unsafeBitCast(UInt(0x18a75bd10 + slide), to: AddTile.self)
func t(_ s: String) { print(String(format: "%.3f", CACurrentMediaTime()), "host:", s); fflush(stdout) }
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
    // A parked app's window (red) under the guest's tile, then Margin's backing (gray) ordered right below the guest.
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
        typealias Bounds = @convention(c) (UInt32, UInt32, UnsafeMutablePointer<CGRect>) -> Int32
        let gb = unsafeBitCast(dlsym(sky, "SLSGetWindowBounds")!, to: Bounds.self)
        var r = CGRect.zero; _ = gb(cid, UInt32(gw), &r)
        let screenH = NSScreen.screens[0].frame.height
        let f = NSRect(x: r.minX, y: screenH - r.maxY, width: r.width, height: r.height)
        func shotPre() { let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture"); p.arguments = ["-x", "-D1", "e6-pre.png"]; try? p.run(); p.waitUntilExit() }
        func make(_ c: NSColor) -> NSWindow {
            let x = NSPanel(contentRect: f, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
            x.collectionBehavior = [.fullScreenAuxiliary]; x.backgroundColor = c; x.isOpaque = true; x.hasShadow = false
            x.ignoresMouseEvents = true; x.orderFrontRegardless()
            typealias AddW = @convention(c) (UInt32, UInt64, CFArray, Int32) -> Void
            typealias OrderW = @convention(c) (UInt32, UInt32, Int32, UInt32) -> Int32
            let add = unsafeBitCast(dlsym(sky, "SLSSpaceAddWindowsAndRemoveFromSpaces")!, to: AddW.self)
            add(cid, parent, [NSNumber(value: x.windowNumber)] as CFArray, 7)
            let ord = unsafeBitCast(dlsym(sky, "SLSOrderWindow")!, to: OrderW.self)
            let e = ord(cid, UInt32(x.windowNumber), -1, UInt32(gw))
            t("window \(x.windowNumber) put in \(spaces(x.windowNumber)), SLSOrderWindow below guest -> \(e)")
            return x
        }
        var grayNum = 0
        shotPre()
        let red = make(.red)
        t("guest bounds \(r); red \(red.windowNumber) below guest, red in \(spaces(red.windowNumber))")
        func order(_ ids: [Int]) -> String {
            let list = (CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]]) ?? []
            let nums = list.compactMap { ($0[kCGWindowNumber as String] as? NSNumber)?.intValue }
            return ids.map { "\($0)@\(nums.firstIndex(of: $0).map(String.init) ?? "-")" }.joined(separator: " ")
        }
        func shot(_ name: String) { let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture"); p.arguments = ["-x", "-D1", name]; try? p.run(); p.waitUntilExit(); t("shot \(name): front-to-back index guest/red/gray/host " + order([Int(gw), red.windowNumber, grayNum, w.windowNumber])) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
            shot("e6-control.png")
            let gray = make(NSColor(white: 0.5, alpha: 1)); grayNum = gray.windowNumber
            t("gray \(gray.windowNumber) below guest, in \(spaces(gray.windowNumber))")
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
                shot("e6-backing.png")
                // The guest fronts itself at 7.5 s of its life (about 2.5 s from here): shot after it.
                DispatchQueue.main.asyncAfter(deadline: .now() + 3.0) { shot("e6-after-front.png"); _ = unsafeBitCast(dlsym(sky, "SLSOrderWindow")!, to: (@convention(c) (UInt32, UInt32, Int32, UInt32) -> Int32).self)(cid, UInt32(gray.windowNumber), -1, UInt32(gw)); DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { shot("e6-reordered.png") } }
            }
        }
    }
}
DispatchQueue.main.asyncAfter(deadline: .now() + secs - 2.0) { t("host leaves full screen"); if w.styleMask.contains(.fullScreen) { w.toggleFullScreen(nil) } }
DispatchQueue.main.asyncAfter(deadline: .now() + secs) { t("quit"); exit(0) }
app.run()
