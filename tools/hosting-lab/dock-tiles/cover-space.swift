// Experiment 1 cover: a full-screen panel in its own private Space at an absolute level, with a live spinner.
// Usage: cover <level> <seconds>
import AppKit
import QuartzCore
typealias MainCID = @convention(c) () -> UInt32
typealias SpaceCreate = @convention(c) (UInt32, Int32, CFDictionary?) -> UInt64
typealias SpaceDestroy = @convention(c) (UInt32, UInt64) -> Void
typealias SetAbsLevel = @convention(c) (UInt32, UInt64, Int32) -> Int32
typealias ShowHide = @convention(c) (UInt32, CFArray) -> Int32
typealias AddWindows = @convention(c) (UInt32, UInt64, CFArray, Int32) -> Void
let h = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_NOW)
func fn<T>(_ n: String, _ t: T.Type) -> T? { dlsym(h, n).map { unsafeBitCast($0, to: t) } }
let mainCID = fn("SLSMainConnectionID", MainCID.self)!
let spaceCreate = fn("SLSSpaceCreate", SpaceCreate.self)!
let spaceDestroy = fn("SLSSpaceDestroy", SpaceDestroy.self)!
let setAbs = fn("SLSSpaceSetAbsoluteLevel", SetAbsLevel.self)
let show = fn("SLSShowSpaces", ShowHide.self)
let hide = fn("SLSHideSpaces", ShowHide.self)
let addWindows = fn("SLSSpaceAddWindowsAndRemoveFromSpaces", AddWindows.self)
let level = Int32(CommandLine.arguments[1])!, seconds = Double(CommandLine.arguments[2])!
print("syms abs \(setAbs != nil) show \(show != nil) hide \(hide != nil) add \(addWindows != nil)")
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let frame = NSScreen.screens[0].frame
let p = NSPanel(contentRect: frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
p.level = .normal
p.collectionBehavior = [.canJoinAllSpaces, .stationary, .fullScreenAuxiliary, .ignoresCycle]
p.isOpaque = true; p.backgroundColor = NSColor(red: 1, green: 0, blue: 1, alpha: 1); p.hasShadow = false
p.ignoresMouseEvents = true
let v = NSView(frame: NSRect(origin: .zero, size: frame.size)); v.wantsLayer = true
let bar = CALayer(); bar.backgroundColor = NSColor.white.cgColor
bar.bounds = CGRect(x: 0, y: 0, width: 400, height: 40); bar.position = CGPoint(x: frame.width / 2, y: frame.height / 2)
v.layer?.addSublayer(bar)
let spin = CABasicAnimation(keyPath: "transform.rotation.z"); spin.fromValue = 0; spin.toValue = 2 * Double.pi
spin.duration = 1.0; spin.repeatCount = .infinity; bar.add(spin, forKey: "spin")
// A main-thread driven marker (as WebKit's page needs the main thread): a bar moving across the bottom, 60 Hz.
let tick = CALayer(); tick.backgroundColor = NSColor.yellow.cgColor; tick.frame = CGRect(x: 0, y: 40, width: 60, height: 60)
v.layer?.addSublayer(tick)
p.contentView = v
p.orderFrontRegardless()
let cid = mainCID()
var space: UInt64 = 0
DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
    space = spaceCreate(cid, 1, nil)
    let e = setAbs?(cid, space, level) ?? -1
    addWindows?(cid, space, [NSNumber(value: p.windowNumber)] as CFArray, 7)
    let s = show?(cid, [NSNumber(value: space)] as CFArray) ?? -1
    print(String(format: "%.3f", CACurrentMediaTime()), "space \(space) setAbs(\(level)) -> \(e) show -> \(s) window \(p.windowNumber)")
}
var n = 0
Timer.scheduledTimer(withTimeInterval: 1.0 / 60, repeats: true) { _ in
    n += 1
    CATransaction.begin(); CATransaction.setDisableActions(true)
    tick.frame.origin.x = CGFloat((n * 12) % Int(frame.width - 60))
    CATransaction.commit()
}
DispatchQueue.main.asyncAfter(deadline: .now() + seconds) {
    if space != 0 { _ = hide?(cid, [NSNumber(value: space)] as CFArray); spaceDestroy(cid, space) }
    print(String(format: "%.3f", CACurrentMediaTime()), "cover done")
    exit(0)
}
app.run()
