// Experiment 2 host: its own window into full screen (a one-tile Space, as Margin's), then the Dock's CanAddTile (16) and
// AddTile (17) for the guest's window into that Space, through AppKit's own sender on this process's Dock connection.
// Usage: h2 <guestWidFile> <seconds>
import AppKit
import MachO
let widFile = CommandLine.arguments[1], widFileB = CommandLine.arguments[2], secs = Double(CommandLine.arguments[3])!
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
    guard let s = try? String(contentsOfFile: widFile, encoding: .utf8), let ga = UInt64(s),
          let sb = try? String(contentsOfFile: widFileB, encoding: .utf8), let gb = UInt64(sb) else { t("no guest windows"); return }
    let parent = spaces(w.windowNumber).first ?? 0
    t("host Space \(parent) [\(tiles(parent))], current \(current())")
    addTile(parent, ga, true, false) { ok, sub in t("A: AddTile success \(ok) tile \(sub)") }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
        t("after A: parent [\(tiles(parent))], current \(current())")
        canAdd(parent, gb, true) { add, sw in t("B into the two-tile parent: CanAddTile add \(add) switching \(sw)") }
        // A companion of the host's own, restored into full screen: a new one-tile Space, not made current.
        let c = NSWindow(contentRect: NSRect(x: 65, y: 65, width: 590, height: 490), styleMask: [.titled, .resizable, .closable, .fullSizeContentView], backing: .buffered, defer: false)
        c.isReleasedWhenClosed = false; c.isRestorable = false; c.collectionBehavior = [.fullScreenPrimary, .fullScreenAllowsTiling]
        c.tabbingMode = .disallowed; c.isOpaque = false; c.backgroundColor = .clear; c.ignoresMouseEvents = true
        let t1 = CACurrentMediaTime()
        c.perform(NSSelectorFromString("_enterFullScreenModeForRestoration"))
        var tries = 0
        Timer.scheduledTimer(withTimeInterval: 0.02, repeats: true) { tm in
            tries += 1
            let cs = spaces(c.windowNumber).first ?? 0
            guard cs != 0 && cs != 1 && cs != parent || tries > 100 else { return }
            tm.invalidate()
            t("companion Space \(cs) [\(tiles(cs))] after \(Int((CACurrentMediaTime() - t1) * 1000)) ms, current \(current())")
            canAdd(cs, gb, true) { add, sw in t("B into the companion's Space: CanAddTile add \(add) switching \(sw)") }
            let t2 = CACurrentMediaTime()
            addTile(cs, gb, true, false) { ok, sub in
                t("B: AddTile success \(ok) tile \(sub) in \(Int((CACurrentMediaTime() - t2) * 1000)) ms, current \(current())")
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
                    t("B before the move: in \(spaces(Int(gb))), companion [\(tiles(cs))], current \(current())")
                    typealias Configure = @convention(c) (UInt32, UInt64, CFDictionary) -> Void
                    typealias Transfer = @convention(c) (UInt32, UInt64, UInt64, UInt64) -> Void
                    unsafeBitCast(dlsym(sky, "SLSSpaceSetValues")!, to: Configure.self)(cid, parent, ["Max Tile Config": ["Width": 3, "Height": 1]] as CFDictionary)
                    let t3 = CACurrentMediaTime()
                    unsafeBitCast(dlsym(sky, "SLSSpaceTileMoveToSpaceAtIndex")!, to: Transfer.self)(cid, sub, parent, 2)
                    var k = 0
                    Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { tm2 in
                        k += 1
                        if k <= 4 || k % 5 == 0 { t("+\(Int((CACurrentMediaTime() - t3) * 1000)) ms after the move: B in \(spaces(Int(gb))), parent [\(tiles(parent))], current \(current())") }
                        if k == 12 { c.close(); t("companion closed") }
                        if k >= 30 { tm2.invalidate(); t("end: parent [\(tiles(parent))], current \(current()), companion Space listed: \(tiles(cs))") }
                    }
                }
            }
        }
    }
}
DispatchQueue.main.asyncAfter(deadline: .now() + secs - 2.0) { t("host leaves full screen"); if w.styleMask.contains(.fullScreen) { w.toggleFullScreen(nil) } }
DispatchQueue.main.asyncAfter(deadline: .now() + secs) { t("quit"); exit(0) }
app.run()
