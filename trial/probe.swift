import Cocoa
func get(_ e: AXUIElement, _ k: String) -> CFTypeRef? { var v: CFTypeRef?; return AXUIElementCopyAttributeValue(e, k as CFString, &v) == .success ? v : nil }
func text(_ e: AXUIElement) -> String { for k in ["AXTitle", "AXDescription", "AXValue"] { if let s = get(e, k) as? String, !s.isEmpty { return s } }; return "" }
func place(_ e: AXUIElement) -> CGRect { var p = CGPoint.zero, s = CGSize.zero
  if let v = get(e, "AXPosition") { AXValueGetValue(v as! AXValue, .cgPoint, &p) }; if let v = get(e, "AXSize") { AXValueGetValue(v as! AXValue, .cgSize, &s) }; return CGRect(origin: p, size: s) }

// ---- Safari's settings window alone ----
func ident(_ e: AXUIElement) -> String { get(e, "AXIdentifier") as? String ?? "" }
func kids(_ e: AXUIElement) -> [AXUIElement] { get(e, "AXChildren") as? [AXUIElement] ?? [] }
func safari() -> AXUIElement { AXUIElementCreateApplication(NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.Safari").first!.processIdentifier) }
func settings() -> AXUIElement? { (get(safari(), "AXWindows") as? [AXUIElement] ?? []).first { w in !ident(w).hasPrefix("SafariWindow") && kids(w).contains { get($0, "AXRole") as? String == "AXToolbar" && kids($0).count > 7 } } }
func say(_ e: AXUIElement, _ d: Int = 0) {
  guard d < 20 else { return }
  let r = get(e, "AXRole") as? String ?? "?", v = get(e, "AXValue").map { "\($0)" } ?? "", b = place(e)
  var names: CFArray?; AXUIElementCopyActionNames(e, &names)
  if !["AXScrollBar", "AXValueIndicator"].contains(r) { print(String(repeating: " ", count: d + 1) + "\(r)/\(get(e, "AXSubrole") as? String ?? "-") #\(ident(e)) “\(text(e).prefix(80))” = \(v.prefix(40)) sel=\((get(e, "AXSelected") as? Bool).map { "\($0)" } ?? "-") \(Int(b.minX)),\(Int(b.minY)) \(Int(b.width))x\(Int(b.height)) \((names as? [String] ?? []).joined(separator: ","))") }
  if r == "AXToolbar" { return }
  for c in kids(e) { say(c, d + 1) }
}
func pane(_ n: Int) { let t0 = Date(); while settings() == nil, Date().timeIntervalSince(t0) < 25 { usleep(200000) }
  guard let w = settings(), let bar = kids(w).first(where: { get($0, "AXRole") as? String == "AXToolbar" }) else { return print("no settings window") }
  let b = kids(bar).filter { get($0, "AXRole") as? String == "AXButton" }; print("pane \(n) of \(b.count): \(AXUIElementPerformAction(b[n], "AXPress" as CFString).rawValue)") }
func layouts() -> [String: AXUIElement] {
  var out: [String: AXUIElement] = [:]
  guard let bar = get(safari(), "AXMenuBar") else { return out }
  func go(_ e: AXUIElement, _ d: Int) { guard d < 8 else { return }; let i = ident(e); if i.hasPrefix("TabBarStyle"), i != "TabBarStyle" { out[i] = e }; for c in kids(e) { go(c, d + 1) } }
  go(bar as! AXUIElement, 0); return out
}
func menuTree(_ n: Int) { guard let bar = get(safari(), "AXMenuBar") else { return print("no menu bar") }
  let tops = kids(bar as! AXUIElement); print("menus", tops.map { text($0) }); guard tops.indices.contains(n) else { return }
  func go(_ e: AXUIElement, _ d: Int) { guard d < 8 else { return }; let r = get(e, "AXRole") as? String ?? "?"; if r == "AXMenuItem" { print(String(repeating: " ", count: d) + "“\(text(e))” #\(ident(e)) mark \(get(e, "AXMenuItemMarkChar") as? String ?? "") on \((get(e, "AXEnabled") as? Bool).map { "\($0)" } ?? "-") key \(get(e, "AXMenuItemCmdChar") as? String ?? "")") }; for c in kids(e) { go(c, d + 1) } }
  go(tops[n], 0) }
func marks(_ why: String) { print("marks \(why): " + layouts().map { "\($0.key)=\(get($0.value, "AXMenuItemMarkChar") as? String ?? "")" }.sorted().joined(separator: " ") + " saved \(CFPreferencesCopyAppValue("TabBarStyle" as CFString, "com.apple.Safari" as CFString).map { "\($0)" } ?? "-")") }
func popup(_ id: String, _ want: String) {
  func its() -> AXUIElement? { var n = 0, f: AXUIElement?; if let w = settings() { walk(w, 0, &n) { e, r, _ in if r == "AXPopUpButton", ident(e) == id { f = e } } }; return f }
  guard let p = its() else { return print("\(id): none") }
  print("\(id) = \(get(p, "AXValue") ?? "" as CFString)")
  print(" press \(AXUIElementPerformAction(p, "AXPress" as CFString).rawValue)")
  let t0 = Date()
  while Date().timeIntervalSince(t0) < 2 {
    let items = kids(p).flatMap(kids)
    if let i = items.first(where: { text($0) == want }) { print(" items \(items.map { text($0) })"); print(" choose \(AXUIElementPerformAction(i, "AXPress" as CFString).rawValue) after \(Int(Date().timeIntervalSince(t0) * 1000)) ms"); break }
    usleep(50000)
  }
  usleep(500000); print("\(id) now = \(its().flatMap { get($0, "AXValue") } ?? "" as CFString)")
}
let a = CommandLine.arguments
setvbuf(stdout, nil, _IONBF, 0)
func order(_ says: String, _ n: Int = 14) {
  let front = NSWorkspace.shared.frontmostApplication, bar = NSWorkspace.shared.menuBarOwningApplication
  print("-- \(says): front \(front?.localizedName ?? "?"), menu bar \(bar?.localizedName ?? "?")")
  for w in (CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as! [[String: Any]]).prefix(n) {
    let b = CGRect(dictionaryRepresentation: w["kCGWindowBounds"] as! CFDictionary)!
    print("   \(w["kCGWindowLayer"]!) \(w["kCGWindowOwnerName"] ?? "?") #\(w["kCGWindowNumber"]!) \(Int(b.minX)),\(Int(b.minY)) \(Int(b.width))x\(Int(b.height)) a\(w["kCGWindowAlpha"]!) \(w["kCGWindowName"] ?? "")") }
}
func move(_ p: CGPoint) { CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: p, mouseButton: .left)?.post(tap: .cghidEventTap); usleep(60000) }
func click(_ p: CGPoint) { move(p); for t in [CGEventType.leftMouseDown, .leftMouseUp] { CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: .left)?.post(tap: .cghidEventTap); usleep(60000) } }
func walk(_ e: AXUIElement, _ d: Int, _ seen: inout Int, _ f: (AXUIElement, String, String) -> Void) {
  seen += 1; guard d < 70, seen < 6000 else { return }
  let role = get(e, "AXRole") as? String ?? "?"; f(e, role, text(e)); if role == "AXMenuBar" { return }
  for c in get(e, "AXChildren") as? [AXUIElement] ?? [] { walk(c, d + 1, &seen, f) } }
func every(_ name: String, _ f: @escaping (AXUIElement, String, String) -> Void) {
  for r in NSWorkspace.shared.runningApplications where r.localizedName == name || r.bundleIdentifier == name {
    let app = AXUIElementCreateApplication(r.processIdentifier); AXUIElementSetAttributeValue(app, "AXEnhancedUserInterface" as CFString, true as CFTypeRef)
    var n = 0; for w in get(app, "AXWindows") as? [AXUIElement] ?? [] { walk(w, 0, &n, f) } } }
switch a[1] {
case "words": every(a[2]) { e, r, t in if !t.isEmpty { print("  \(r): \(t.prefix(150)) \(r == "AXButton" ? "\(place(e))" : "")") } }
case "click": var b: AXUIElement?; every(a[2]) { e, r, t in if ["AXButton", "AXLink", "AXRadioButton"].contains(r), t.hasPrefix(a[3]), b == nil { b = e } }
  guard let b else { print("click \(a[3]): no such button"); exit(1) }
  let r = place(b); print("click \(a[3]) at \(Int(r.midX)),\(Int(r.midY))"); click(CGPoint(x: r.midX, y: r.midY))
case "tree": every(a[2]) { e, r, t in
    let id = get(e, "AXIdentifier") as? String ?? "", v = get(e, "AXValue").map { "\($0)".replacingOccurrences(of: "\n", with: " ") } ?? "", b = place(e)
    guard !["AXScrollBar", "AXValueIndicator"].contains(r), !(t.isEmpty && id.isEmpty && ["AXGroup", "AXUnknown", "AXCell"].contains(r)) else { return }
    print("  \(r)\(id.isEmpty ? "" : " #\(id)") “\(t.prefix(110))”\(v.isEmpty || v == t ? "" : " = \(v.prefix(60))") \(Int(b.minX)),\(Int(b.minY)) \(Int(b.width))x\(Int(b.height))") }
case "press": var b: AXUIElement?, c: AXUIElement?; every(a[2]) { e, r, t in guard r == a[3] else { return }
    if c == nil, t == a[4] || get(e, "AXIdentifier") as? String == a[4] { c = e }; if b == nil, t.hasPrefix(a[4]) { b = e } }
  b = c ?? b
  guard let b else { print("press \(a[3]) \(a[4]): none"); exit(1) }
  print("press \(a[3]) \(a[4]): \(AXUIElementPerformAction(b, "AXPress" as CFString).rawValue)")
case "mouse": var b: AXUIElement?; every(a[2]) { e, r, t in if b == nil, r == a[3], t.hasPrefix(a[4]) || get(e, "AXIdentifier") as? String == a[4] { b = e } }
  guard let b else { print("mouse \(a[3]) \(a[4]): none"); exit(1) }
  let r = place(b); print("mouse \(a[3]) \(a[4]) at \(Int(r.midX)),\(Int(r.midY))"); click(CGPoint(x: r.midX, y: r.midY))
case "popups": every(a[2]) { e, r, t in guard r == "AXPopUpButton" else { return }
    print("  popup #\(get(e, "AXIdentifier") as? String ?? "") = \(get(e, "AXValue").map { "\($0)" } ?? "")")
    if a.count > 3 { AXUIElementPerformAction(e, "AXPress" as CFString); usleep(400000); var n = 0; walk(e, 0, &n) { m, mr, mt in if mr == "AXMenuItem" { print("     item “\(mt)” #\(get(m, "AXIdentifier") as? String ?? "") mark \(get(m, "AXMenuItemMarkChar") as? String ?? "")") } }; usleep(100000)
      for d in [true, false] { CGEvent(keyboardEventSource: nil, virtualKey: 53, keyDown: d)?.post(tap: .cghidEventTap) }; usleep(300000) } }
case "key": for d in [true, false] { let e = CGEvent(keyboardEventSource: nil, virtualKey: CGKeyCode(Int(a[2])!), keyDown: d); if a.count > 3 { e?.flags = .maskCommand }; e?.post(tap: .cghidEventTap); usleep(30000) }
case "at": click(CGPoint(x: Double(a[2])!, y: Double(a[3])!))
case "point": move(CGPoint(x: Double(a[2])!, y: Double(a[3])!)); move(CGPoint(x: Double(a[2])! + 2, y: Double(a[3])!))
case "order": order(a.count > 2 ? a[2] : "")
case "settings": if let w = settings() { say(w) } else { print("no settings window") }
case "closesettings": if let w = settings(), let b = get(w, "AXCloseButton") { print("closed \(AXUIElementPerformAction(b as! AXUIElement, "AXPress" as CFString).rawValue)") }
case "menuof": // menuof <app> <menu index> <item prefix> [press]
  let app = AXUIElementCreateApplication(NSRunningApplication.runningApplications(withBundleIdentifier: a[2]).first!.processIdentifier)
  if let bar = get(app, "AXMenuBar") { let tops = kids(bar as! AXUIElement); for i in kids(tops[Int(a[3])!]).flatMap(kids) where text(i).hasPrefix(a[4]) { print("menu item “\(text(i))”", a.count > 5 ? "\(AXUIElementPerformAction(i, "AXPress" as CFString).rawValue)" : "") } }
case "menu": menuTree(Int(a[2])!)
case "pane": pane(Int(a[2])!)
case "marks": marks(a[2])
case "layout": print("layout \(a[2]): \(layouts()["TabBarStyle" + a[2]].map { AXUIElementPerformAction($0, "AXPress" as CFString).rawValue } ?? -1)")
case "choose": popup(a[2], a[3])
case "drag": // drag x1 y1 x2 y2
  let p = CGPoint(x: Double(a[2])!, y: Double(a[3])!), q = CGPoint(x: Double(a[4])!, y: Double(a[5])!); move(p)
  CGEvent(mouseEventSource: nil, mouseType: .leftMouseDown, mouseCursorPosition: p, mouseButton: .left)?.post(tap: .cghidEventTap); usleep(150000)
  for i in 1...30 { let t = Double(i) / 30; CGEvent(mouseEventSource: nil, mouseType: .leftMouseDragged, mouseCursorPosition: CGPoint(x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t), mouseButton: .left)?.post(tap: .cghidEventTap); usleep(20000) }
  usleep(150000); CGEvent(mouseEventSource: nil, mouseType: .leftMouseUp, mouseCursorPosition: q, mouseButton: .left)?.post(tap: .cghidEventTap); usleep(60000); print("dragged")
case "hot": // hot <code> cmd|ctrl
  for d in [true, false] { let e = CGEvent(keyboardEventSource: CGEventSource(stateID: .hidSystemState), virtualKey: CGKeyCode(Int(a[2])!), keyDown: d); e?.flags = a[3] == "ctrl" ? [.maskControl, .maskSecondaryFn, .maskNumericPad] : .maskCommand; e?.post(tap: .cghidEventTap); usleep(40000) }
case "type": for ch in a[2] { for d in [true, false] { let e = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: d); var u = Array(String(ch).utf16); e?.keyboardSetUnicodeString(stringLength: u.count, unicodeString: &u); e?.flags = []; e?.post(tap: .cghidEventTap); usleep(15000) } }
case "pixel": // pixel <x> <y> ...: the colours there
  let shot = "/tmp/pixel.png"; let t = Process(); t.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture"); t.arguments = ["-x", shot]; try! t.run(); t.waitUntilExit()
  let rep = NSBitmapImageRep(data: try! Data(contentsOf: URL(fileURLWithPath: shot)))!, k = Double(rep.pixelsWide) / NSScreen.screens[0].frame.width
  var i = 2; while i + 1 < a.count { let x = Double(a[i])!, y = Double(a[i + 1])!; let c = rep.colorAt(x: Int(x * k), y: Int(y * k))!; print("   at \(a[i]),\(a[i + 1]): \(Int(c.redComponent * 255)),\(Int(c.greenComponent * 255)),\(Int(c.blueComponent * 255))"); i += 2 }
case "notify": DistributedNotificationCenter.default().postNotificationName(.init(a[2]), object: nil, userInfo: nil, deliverImmediately: true); usleep(300000)
case "screens": for s in NSScreen.screens { print("screen \(s.frame) visible \(s.visibleFrame) safe \(s.safeAreaInsets.top) bar \(NSStatusBar.system.thickness) menu \(NSApplication.shared.mainMenu?.menuBarHeight ?? -1)") }
case "pick": // pick <app> <popup label> <item>: one of a page's own list of choices
  var b: AXUIElement?; every(a[2]) { e, r, t in if b == nil, r == "AXPopUpButton" || r == "AXComboBox", [t, get(e, "AXTitle") as? String ?? "", get(e, "AXDescription") as? String ?? ""].contains(where: { $0.hasPrefix(a[3]) }) { b = e } }
  if b == nil { every(a[2]) { e, r, t in if b == nil, r == "AXPopUpButton" { b = e } } }
  guard let b else { print("pick \(a[3]): none"); exit(1) }
  print("pick \(a[3]): is \(get(b, "AXValue").map { "\($0)" } ?? "-")"); let r = place(b); click(CGPoint(x: r.midX, y: r.midY)); usleep(700000)
  for ch in a[4] { for d in [true, false] { let e = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: d); var u = Array(String(ch).utf16); e?.keyboardSetUnicodeString(stringLength: u.count, unicodeString: &u); e?.flags = []; e?.post(tap: .cghidEventTap); usleep(15000) } }
  usleep(400000); for d in [true, false] { CGEvent(keyboardEventSource: nil, virtualKey: 36, keyDown: d)?.post(tap: .cghidEventTap); usleep(30000) }; usleep(700000)
  print("pick \(a[3]): now \(get(b, "AXValue").map { "\($0)" } ?? "-")")
default: break }
