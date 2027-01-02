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
let margin = NSRunningApplication.runningApplications(withBundleIdentifier: "com.unibox.margin").first!.processIdentifier
let spacesOf = sym("SLSCopySpacesForWindows", (@convention(c) (Int32, Int32, CFArray) -> Unmanaged<CFArray>?).self)
func windows(_ why: String) { print("  -- \(why)"); for w in (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? [] {
  let who = w["kCGWindowOwnerName"] as? String ?? "", b = CGRect(dictionaryRepresentation: w["kCGWindowBounds"] as! NSDictionary)!, n = w["kCGWindowNumber"] as! Int
  guard ["Margin", "Safari"].contains(who), b.width > 200 else { continue }
  print("     \(w["kCGWindowLayer"] ?? "") \(who) #\(n) \(b) a\(w["kCGWindowAlpha"] ?? "") on \((spacesOf(cid, 7, [NSNumber(value: n)] as CFArray)?.takeRetainedValue() as? [NSNumber]) ?? [])") } }
func isOpen() -> Bool { ids().contains { !items($0).isEmpty } }
// The Desktop Margin's big window is on.
func its() -> UInt64? { for w in (CGWindowListCopyWindowInfo([.excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? [] where w["kCGWindowOwnerPID"] as? pid_t == margin {
  let b = CGRect(dictionaryRepresentation: w["kCGWindowBounds"] as! NSDictionary)!; guard b.width > 900, b.height > 600, w["kCGWindowLayer"] as? Int == 0 else { continue }
  if let s = (spacesOf(cid, 7, [NSNumber(value: w["kCGWindowNumber"] as! Int)] as CFArray)?.takeRetainedValue() as? [NSNumber])?.first { return s.uint64Value } }
  return nil }
func on(_ s: UInt64) -> CGDirectDisplayID { ds().first { $0.all.contains(s) }?.id ?? 0 }
say("start"); print("bounds", ids().map { "\($0) \(CGDisplayBounds($0))" })
guard ids().count > 1, ds().count > 1 else { print("no second display with Desktops of its own"); exit(0) }
guard let mine = its() else { print("no Desktop of Margin's"); windows("all"); exit(0) }
print("Margin's Desktop \(mine) on display \(on(mine))"); windows("before")
func goes(_ name: String, from: CGDirectDisplayID, to: CGDirectDisplayID) {
  print("== \(name): from \(from) to \(to)"); open(); usleep(900000)
  drag(mine, from: from, to: to, name); let t = Date()
  while on(mine) != to || isOpen(), Date().timeIntervalSince(t) < 6 { usleep(20000) }
  print("  on display \(on(mine)) (\(on(mine) == to ? "RIGHT" : "WRONG")), Mission Control \(isOpen() ? "still open" : "closed"), \(Int(Date().timeIntervalSince(t) * 1000)) ms after the look")
  usleep(1_500_000); say("  then"); windows("after"); print("  shown there: \(ds().first { $0.id == to }?.now == mine)"); shot("\(name)-settled"); if isOpen() { shut() }
}
let home = on(mine), other = ids().first { $0 != home }!
goes("there", from: home, to: other); goes("back", from: other, to: home); goes("again", from: home, to: other)
