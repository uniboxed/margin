// Safari's window put past the screen's edge while a new tab of its comes: does it go, how long does Safari take to answer, and does it go a moment later?
import AppKit
enum PrivateCalls { static let inTests = false }
func get(_ e: AXUIElement, _ k: String) -> CFTypeRef? { var v: CFTypeRef?; return AXUIElementCopyAttributeValue(e, k as CFString, &v) == .success ? v : nil }
func rect(_ e: AXUIElement) -> CGRect? { guard let a = get(e, "AXPosition"), let b = get(e, "AXSize") else { return nil }; var p = CGPoint.zero, s = CGSize.zero; AXValueGetValue(a as! AXValue, .cgPoint, &p); AXValueGetValue(b as! AXValue, .cgSize, &s); return CGRect(origin: p, size: s) }
func now() -> Double { ProcessInfo.processInfo.systemUptime }
func windows(_ pid: pid_t) -> [(Int, CGRect)] { ((CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]]) ?? []).filter { $0["kCGWindowOwnerPID"] as? pid_t == pid && $0["kCGWindowLayer"] as? Int == 0 }.map { ($0["kCGWindowNumber"] as! Int, CGRect(dictionaryRepresentation: $0["kCGWindowBounds"] as! NSDictionary)!) }.filter { $0.1.height > 200 } }
func bounds(_ n: Int) -> CGRect? { ((CGWindowListCopyWindowInfo([.optionIncludingWindow], CGWindowID(n)) as? [[String: Any]])?.first?["kCGWindowBounds"] as? NSDictionary).flatMap { CGRect(dictionaryRepresentation: $0) } }
func opens(_ url: String) { let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/bin/open"); p.arguments = ["-a", "Safari", url]; try! p.run(); p.waitUntilExit() }
setvbuf(stdout, nil, _IONBF, 0)
opens("https://example.com"); sleep(6)
let app = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.Safari").first!, pid = app.processIdentifier, ax = AXUIElementCreateApplication(pid)
AXUIElementSetMessagingTimeout(ax, 1.5)
let patient = CommandLine.arguments.contains("patient")
// (patient: time Safari takes to answer isn't counted.)
final class Box: @unchecked Sendable { var longest = 0.0, calls = 0, blocked = 0.0, pulls = 0 }
let box = Box()
let lifts = PageLifts(clock: { now() - (patient ? box.blocked : 0) })
lifts.bounds = { bounds($0) }
func timed<T>(_ f: () -> T) -> T { let t = now(), r = f(), d = now() - t; box.calls += 1; box.longest = max(box.longest, d); if d > 0.02 { box.blocked += d - 0.005 }; return r }
func win() -> (AXUIElement, Int)? { guard let w = (get(ax, "AXWindows") as? [AXUIElement])?.first(where: { (rect($0)?.height ?? 0) > 200 }), let f = rect(w), let n = windows(pid).min(by: { abs($0.1.minX - f.minX) + abs($0.1.minY - f.minY) < abs($1.1.minX - f.minX) + abs($1.1.minY - f.minY) })?.0 else { return nil }; return (w, n) }
func head(_ w: AXUIElement) -> CGFloat { // the page's top in its window
  func find(_ e: AXUIElement, _ d: Int) -> CGRect? { if d > 12 { return nil }; if get(e, "AXRole") as? String == "AXWebArea" { return rect(e) }; for c in get(e, "AXChildren") as? [AXUIElement] ?? [] { if let r = find(c, d + 1) { return r } }; return nil }
  guard let f = rect(w), let p = find(w, 0) else { return -1 }; return p.minY - f.minY }
func put(_ w: AXUIElement, _ n: Int, _ f: CGRect) -> (ok: Bool, ms: Int, longest: Int, calls: Int) {
  (box.longest, box.calls, box.blocked) = (0, 0, 0); let t = now()
  func set(_ k: String, _ v: AXValue?) { timed { _ = AXUIElementSetAttributeValue(w, k as CFString, v!) } }
  var p = f.origin, s = f.size; let pv = AXValueCreate(.cgPoint, &p), sv = AXValueCreate(.cgSize, &s)
  let hand = PageLift.Hand(puts: { f, size in var p = f.origin, s = f.size; set("AXPosition", AXValueCreate(.cgPoint, &p)); if size { set("AXSize", AXValueCreate(.cgSize, &s)) } }, says: { timed { rect(w) } })
  lifts.puts(PageLift(pid: pid, window: n)!, at: f, hand) { set("AXPosition", pv); set("AXSize", sv); set("AXPosition", pv) }
  let t1 = now(); while now() - t1 < 0.15, abs((bounds(n)?.minY ?? 99) - f.minY) > 1 { usleep(4000) }
  return (abs((bounds(n)?.minY ?? 99) - f.minY) <= 1, Int((now() - t) * 1000), Int(box.longest * 1000), box.calls) }
guard let (w, n) = win() else { print("no window"); exit(1) }
print("Safari \(pid) window \(n) at \(rect(w) ?? .zero), its page \(head(w)) down; patient \(patient)")
func line(_ y: CGFloat) { lifts.down(n); var p = CGPoint(x: 259, y: y); AXUIElementSetAttributeValue(w, "AXPosition" as CFString, AXValueCreate(.cgPoint, &p)!); usleep(300000) }
let low = CGRect(x: 259, y: -45, width: 758, height: 806), high = CGRect(x: 259, y: -83, width: 758, height: 844)
var first = 0, later = 0
let pages = ["https://www.google.com/search?q=weather+tomorrow", "https://www.iana.org", "https://www.wikipedia.org", "https://www.apple.com", "https://developer.mozilla.org"]
for i in 0..<12 {
  let a = put(w, n, low); usleep(500000)
  let t = now(); DispatchQueue.global().async { opens(pages[i % pages.count]) }
  usleep(useconds_t([150, 300, 450, 600][i % 4] * 1000))
  let b = put(w, n, high), at = bounds(n) ?? .zero, came = Int((now() - t) * 1000)
  var s = "\(i): up \(a.ok) \(a.ms) ms (longest answer \(a.longest)); with a new tab: \(b.ok) \(b.ms) ms (longest \(b.longest), \(b.calls) calls) at \(Int(at.minY)) \(Int(at.height)), \(came) ms after"
  if b.ok { first += 1; usleep(700000); let now = bounds(n) ?? .zero; s += "; 0.7 s on at \(Int(now.minY)) \(Int(now.height))"; if abs(now.minY - high.minY) > 1 { s += " FELL" } }
  else { for wait in [1.0, 4.0] { usleep(useconds_t(wait * 1e6)); let c = put(w, n, high); s += "; again after \(Int(wait)) s: \(c.ok) \(c.ms) ms (longest \(c.longest))"; if c.ok { later += 1; break } } }
  sleep(1); s += "; page \(Int(head(w))) down"; print(s)
  for d in [true, false] { let e = CGEvent(keyboardEventSource: nil, virtualKey: 13, keyDown: d); e?.flags = .maskCommand; e?.postToPid(pid) }; sleep(1); line(31)
}
print("went up at once \(first) of 12, a moment later \(later) of \(12 - first)")
