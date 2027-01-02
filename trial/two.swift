// What macOS does with a Desktop taken to another display, and what its own calls do with one.
import Cocoa
setvbuf(stdout, nil, _IONBF, 0)
let sky = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY)!
func sym<T>(_ n: String, _ t: T.Type) -> T { unsafeBitCast(dlsym(sky, n)!, to: t) }
let cid = sym("SLSMainConnectionID", (@convention(c) () -> Int32).self)()
let copy = sym("SLSCopyManagedDisplaySpaces", (@convention(c) (Int32) -> Unmanaged<CFArray>?).self)
let moveSpace = sym("SLSMoveManagedSpaceToDisplayIndex", (@convention(c) (Int32, UInt64, CFString, UInt32) -> Int32).self)
let hi = dlopen("/System/Library/Frameworks/ApplicationServices.framework/Frameworks/HIServices.framework/HIServices", RTLD_LAZY)!
let notify = unsafeBitCast(dlsym(hi, "CoreDockSendNotification")!, to: (@convention(c) (CFString, Int32) -> Int32).self)
struct D { let name: String, id: CGDirectDisplayID, now: UInt64, all: [UInt64] }
func uuid(_ id: CGDirectDisplayID) -> String { CGDisplayCreateUUIDFromDisplayID(id).map { CFUUIDCreateString(nil, $0.takeRetainedValue())! as String } ?? "" }
func ids() -> [CGDirectDisplayID] { var a = [CGDirectDisplayID](repeating: 0, count: 8), n: UInt32 = 0; CGGetActiveDisplayList(8, &a, &n); return Array(a.prefix(Int(n))) }
func ds() -> [D] { (copy(cid)!.takeRetainedValue() as! [[String: Any]]).map { d in let n = d["Display Identifier"] as! String
  return D(name: n, id: ids().first { uuid($0) == n } ?? 0, now: (d["Current Space"] as! [String: Any])["id64"] as! UInt64, all: (d["Spaces"] as! [[String: Any]]).map { $0["id64"] as! UInt64 }) } }
func say(_ w: String) { print("\(w): " + ds().map { "display \($0.id) \($0.all) shows \($0.now)" }.joined(separator: " | ")) }
func get(_ e: AXUIElement, _ k: String) -> CFTypeRef? { var v: CFTypeRef?; return AXUIElementCopyAttributeValue(e, k as CFString, &v) == .success ? v : nil }
func kids(_ e: AXUIElement) -> [AXUIElement] { get(e, "AXChildren") as? [AXUIElement] ?? [] }
func named(_ n: String, _ e: AXUIElement) -> AXUIElement? { kids(e).first { get($0, "AXIdentifier") as? String == n } }
func rect(_ e: AXUIElement) -> CGRect { var p = CGPoint.zero, s = CGSize.zero; if let v = get(e, "AXPosition") { AXValueGetValue(v as! AXValue, .cgPoint, &p) }; if let v = get(e, "AXSize") { AXValueGetValue(v as! AXValue, .cgSize, &s) }; return CGRect(origin: p, size: s) }
func row(_ id: CGDirectDisplayID) -> AXUIElement? {
  guard let a = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.WindowManager").first else { return nil }
  return kids(AXUIElementCreateApplication(a.processIdentifier)).filter { get($0, "AXIdentifier") as? String == "mc.display" }.first { (get($0, "AXDisplayID") as? NSNumber)?.uint32Value == id }.flatMap { named("mc.spaces", $0) }
}
func items(_ id: CGDirectDisplayID) -> [AXUIElement] { row(id).flatMap { named("mc.spaces.list", $0) }.map(kids) ?? [] }
func open() { let t = Date(); _ = notify("com.apple.expose.awake" as CFString, 0); while ids().contains(where: { items($0).isEmpty }), Date().timeIntervalSince(t) < 4 { usleep(10000) }; print("  open after \(Int(Date().timeIntervalSince(t) * 1000)) ms: " + ids().map { "\($0): \(items($0).count)" }.joined(separator: ", ")) }
func shut() { if !ids().allSatisfy({ items($0).isEmpty }) { _ = notify("com.apple.expose.awake" as CFString, 0) }; usleep(1_500_000) }
func press(_ id: CGDirectDisplayID, _ space: UInt64) { guard let d = ds().first(where: { $0.id == id }), let i = d.all.firstIndex(of: space), items(id).count > i else { return print("  no button for \(space)") }; print("  press \(space): \(AXUIElementPerformAction(items(id)[i], "AXPress" as CFString).rawValue)"); usleep(1_500_000) }
func mouse(_ t: CGEventType, _ p: CGPoint) { CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: .left)?.post(tap: .cghidEventTap) }
func shot(_ n: String) { let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture"); p.arguments = ["-x", "out/\(n)-1.png", "out/\(n)-2.png"]; try? p.run(); p.waitUntilExit() }
// As a hand does it: the pointer to the row first, which opens to its pictures.
func drag(_ space: UInt64, from: CGDirectDisplayID, to: CGDirectDisplayID, _ name: String) {
  let d = ds().first { $0.id == from }!, i = d.all.firstIndex(of: space)!, b = CGDisplayBounds(from), t = CGDisplayBounds(to)
  mouse(.mouseMoved, CGPoint(x: b.midX, y: b.minY + 200)); usleep(200000)
  for y in stride(from: 200.0, through: 20, by: -20) { mouse(.mouseMoved, CGPoint(x: b.midX, y: b.minY + y)); usleep(15000) }
  usleep(900000)
  guard items(from).count > i, let list = row(from).flatMap({ named("mc.spaces.list", $0) }) else { return print("  no row") }
  let r = rect(items(from)[i]), l = rect(list), middles = r.maxY > l.maxY + 1, at = middles ? r.origin : CGPoint(x: r.midX, y: r.midY)
  print("  row \(l) button \(r)"); shot("\(name)-open")
  mouse(.mouseMoved, at); usleep(150000); mouse(.leftMouseDown, at); usleep(250000)
  let goal = CGPoint(x: t.midX, y: t.minY + 60)
  for k in 1...60 { let f = Double(k) / 60; mouse(.leftMouseDragged, CGPoint(x: at.x + (goal.x - at.x) * f, y: at.y + (goal.y - at.y) * f + 60 * sin(f * .pi))); usleep(16000) }
  usleep(700000); shot("\(name)-held"); mouse(.leftMouseUp, goal); usleep(1_200_000); say("  let go"); shot("\(name)-after")
}
say("start"); print("bounds", ids().map { "\($0) \(CGDisplayBounds($0))" })
let one = ds().first { $0.id == CGMainDisplayID() }!.id, two = ids().first { $0 != one } ?? 0
guard two != 0, ds().count > 1 else { print("no second display with Desktops of its own"); exit(0) }
open()
if let add = row(one).flatMap({ named("mc.spaces.add", $0) }) { print("  add \(AXUIElementPerformAction(add, "AXPress" as CFString).rawValue)"); usleep(600000) }
say("one more"); let home = ds().first { $0.id == one }!.now, mine = ds().first { $0.id == one }!.all.last!
press(one, mine); say("on it")

// A window of its own on it, as Margin has.
let win = Process(); win.executableURL = URL(fileURLWithPath: "./win"); try! win.run(); usleep(2_000_000)
let spacesOf = sym("SLSCopySpacesForWindows", (@convention(c) (Int32, Int32, CFArray) -> Unmanaged<CFArray>?).self)
func its() { for w in (CGWindowListCopyWindowInfo([.excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? [] where w["kCGWindowOwnerPID"] as? pid_t == win.processIdentifier && w["kCGWindowLayer"] as? Int == 0 {
  let n = w["kCGWindowNumber"] as! Int, b = CGRect(dictionaryRepresentation: w["kCGWindowBounds"] as! NSDictionary)!
  print("   its window \(n) at \(b) seen \(w["kCGWindowIsOnscreen"] as? Bool ?? false) on \((spacesOf(cid, 7, [NSNumber(value: n)] as CFArray)?.takeRetainedValue() as? [NSNumber]) ?? [])") } }
func isOpen() -> Bool { ids().contains { !items($0).isEmpty } }
func until(_ most: Double, _ so: () -> Bool) -> Int { let t = Date(); while !so(), Date().timeIntervalSince(t) < most { usleep(3000) }; return Int(Date().timeIntervalSince(t) * 1000) }
func name(_ id: CGDirectDisplayID) -> CFString { ds().first { $0.id == id }!.name as CFString }
func there(_ id: CGDirectDisplayID) -> Bool { ds().first { $0.id == id }!.all.contains(mine) }
func quick(_ id: CGDirectDisplayID, _ space: UInt64) -> Int32 { guard let d = ds().first(where: { $0.id == id }), let i = d.all.firstIndex(of: space), items(id).count == d.all.count else { return -1 }; return AXUIElementPerformAction(items(id)[i], "AXPress" as CFString).rawValue }
say("with a window"); its(); shot("a0")
print("== A: in Mission Control, shown: the call alone, then pressed there")
open(); usleep(700000); var t = Date()
print("  call \(moveSpace(cid, mine, name(two), UInt32(ds().first { $0.id == two }!.all.count)))"); print("  there after \(until(1) { there(two) }) ms"); say("  then"); its()
print("  its button after \(until(1.5) { items(two).count == ds().first { $0.id == two }!.all.count }) ms (\(items(one).count), \(items(two).count))")
print("  press \(quick(two, mine))"); print("  shown after \(until(1.5) { ds().first { $0.id == two }!.now == mine }) ms, closed after \(until(2) { !isOpen() }) ms, all \(Int(Date().timeIntervalSince(t) * 1000)) ms"); usleep(800000)
say("A"); its(); shot("a1")
func back() { if isOpen() { shut() }
  if there(two) { open(); if let h = ds().first(where: { $0.id == two })!.all.first(where: { $0 != mine }) { press(two, h) }; if isOpen() { shut() }; _ = moveSpace(cid, mine, name(one), 1); usleep(400000) }
  open(); press(one, mine); if isOpen() { shut() }; say("  back"); its() }
back()
print("== B: no Mission Control, shown: the call alone, then pressed there")
print("  call \(moveSpace(cid, mine, name(two), 1))"); usleep(500000); say("  then"); its(); shot("b0")
open(); press(two, mine); if isOpen() { shut() }; say("B"); its(); shot("b1")
back()
print("== C: in Mission Control: home, the call, pressed there")
open(); usleep(700000); t = Date(); print("  press \(quick(one, home))"); print("  home after \(until(1.5) { ds().first { $0.id == one }!.now == home }) ms")
print("  call \(moveSpace(cid, mine, name(two), 1)), there after \(until(1) { there(two) }) ms, closed after \(until(2) { !isOpen() }) ms"); its()
_ = notify("com.apple.expose.awake" as CFString, 0); print("  open after \(until(2) { items(two).count == ds().first { $0.id == two }!.all.count }) ms; press \(quick(two, mine))"); print("  shown after \(until(1.5) { ds().first { $0.id == two }!.now == mine }) ms, closed after \(until(2) { !isOpen() }) ms, all \(Int(Date().timeIntervalSince(t) * 1000)) ms"); usleep(800000)
say("C"); its(); shot("c1")
back()
print("== D: dragged while not shown, as a person does, and its window")
open(); press(one, home); if isOpen() { shut() }; open(); drag(mine, from: one, to: two, "d"); shut(); say("D"); its(); open(); press(two, mine); if isOpen() { shut() }; say("  shown"); its(); shot("d1")
win.terminate()
