// The suite's verdict rules that need no screen: pure functions over what it read (Margin's log lines, a copy's own log,
// pluginkit's list), checked by `screen-suite --self-check` against the lines of the real-screen run of 2026-11-17 20:20.
import Foundation

// A display can have the right total count even when an earlier Space
// disappeared and a test left a different, ownerless one in its place.
func newOwnerlessSpaces(since initial: Set<UInt64>, now: [String]) -> [UInt64] {
  now.compactMap { entry -> UInt64? in
    guard entry.hasSuffix("/t4/pid-") || entry.hasSuffix("/t4/pid0"),
          let field = entry.split(separator: "/").first, let id = UInt64(field),
          id > 0, !initial.contains(id) else { return nil }
    return id
  }.sorted()
}

// The menu bar and Margin can be on either display. Require a unique
// match for the starting display and the entire test window on it.
func selectionDisplayMatches(start: String, active: String?, window: CGRect,
                             screens: [(String, CGRect)], separate: Bool) -> Bool {
  guard !start.isEmpty, start == active, !window.isEmpty,
        screens.count == 1 || separate else { return false }
  let matches = screens.filter { $0.0 == start || $0.1.intersects(window) }
  return matches.count == 1 && matches[0].0 == start && matches[0].1.contains(window)
}

// A Chameleon copy's windows it closed itself ("closed 76030 kind twin"): a closed NSWindow its app keeps stays listed by
// the window server at its last frame, in Margin's Space, off screen, for good (replacesWindow-every, 20:34: 76009,
// 76012, … each counted as a leftover after its app replaced it, though Margin had adopted the new one in ~180 ms).
// Never a leftover, never a main window.
func closedWindows(_ copyLog: [String]) -> Set<Int> {
  Set(copyLog.compactMap { match($0, #" closed (\d+) kind "#).flatMap { Int($0[0]) } })
}

// A Chameleon copy's windows minimized into the Dock now, by its own log ("didMiniaturize 76031", then
// "didDeminiaturize 76031" once it's back): Margin minimizes a hosted app's leftovers on macOS 27; the window server still
// lists one in its Space, off screen (decisions/2026-12-18-route27-windows.md). Never a leftover.
func minimizedWindows(_ copyLog: [String]) -> Set<Int> {
  var now: Set<Int> = []
  for line in copyLog {
    if let m = match(line, #" didMiniaturize (\d+)"#), let n = Int(m[0]) { now.insert(n) }
    if let m = match(line, #" didDeminiaturize (\d+)"#), let n = Int(m[0]) { now.remove(n) }
  }
  return now
}

// Whether a read of the desired state is taken while Margin is still correcting (its page card `loading`: an open or a
// placing again under way, under its freeze): not a verdict yet (restore-code, 20:27:47: read while Margin placed the
// member again after its app re-laid it out; AppKit's full-screen transition window, 1512×982, was in the member's new
// full-screen Space, made current for 2 ms under the freeze, so it was listed in front of Margin's panel). The hold has
// the same rule ("loading → shown" settles).
func correcting(_ pageWord: String?) -> Bool { pageWord == "loading" }

// Margin's word for an item it shows within a split of the person's library, open already: the split's line, none of the
// item's own (real-apps-windowed, 2026-12-22 10:47: HostsMachine had come in with Calculator, a step before it was asked,
// and its "shown in" was waited for in vain). Both are asked of that line: the item shown in its place, and the item the
// focused one. `ids`: `app:<bundle>` whole, or a browser's own prefix (`safari:`).
func laidOut(_ lines: [String], _ ids: [String]) -> String? {
  func names(_ said: String, _ after: String) -> Bool {
    guard said.hasPrefix(after) else { return false }
    let name = said.dropFirst(after.count).prefix { $0 != " " }
    return ids.contains { $0.hasSuffix(":") ? name.hasPrefix($0) : name == $0 }
  }
  return lines.first { l in
    guard let at = l.range(of: "host: layout: ") else { return false }
    let said = l[at.upperBound...].components(separatedBy: ", ")
    return said.contains { names($0, "") && ($0.hasSuffix(" main shown") || $0.hasSuffix(" pane shown")) }
      && said.contains { names($0, "focused ") }
  }
}

// The other Margin builds whose extension is registered beside the one under test (`pluginkit -mDAvvv -i
// com.unibox.margin.Extension`): Safari runs one build's extension handler at a time and refuses the other's native
// messages meanwhile ("Other version in use"), so a profile's copy can't ask for its link for seconds at a time.
func otherBuilds(_ pluginkit: String, built: String) -> [String] {
  let paths = pluginkit.split(separator: "\n").compactMap { line -> String? in
    guard let m = match(String(line), #"^\s*Path = (.*)/Contents/PlugIns/[^/]+\.appex\s*$"#) else { return nil }
    return m[0]
  }
  let mine = (built as NSString).standardizingPath
  return Array(Set(paths.filter { ($0 as NSString).standardizingPath != mine })).sorted()
}

// What a Safari first open took, from Margin's own lines since the ask (each line's own time, `stamp`): its copies
// linked, the item's profile's copy linked (and the presses of Safari's menu it took), its window, shown. Seconds after
// `from`. Nil parts: not said.
struct SafariStory {
  var firstHello: Double?, profileLinked: Double?, presses = 0, opened: Double?, shown: Double?, failed: String?
  var text: String {
    func s(_ v: Double?) -> String { v.map { String(format: "+%.1f s", $0) } ?? "never" }
    return "Safari's first copy linked \(s(firstHello)); the item's profile linked \(s(profileLinked))\(presses > 0 ? " (\(presses) press\(presses == 1 ? "" : "es") of Safari's menu)" : ""); its window \(s(opened)); shown \(s(shown))\(failed.map { "; FAILED: \($0)" } ?? "")"
  }
}
func safariStory(_ lines: [String], from: Date) -> SafariStory {
  var story = SafariStory()
  func at(_ l: String) -> Double? { stamp(l).map { $0.timeIntervalSince(from) } }
  for l in lines {
    guard let t = at(l), t >= -0.05 else { continue }
    if story.firstHello == nil, l.contains("] hello: safari:") { story.firstHello = t }
    if l.contains("hosted: a Safari profile with no window: one opened from Safari's menu") { story.presses += 1 }
    if story.profileLinked == nil, l.contains("hosted: a Safari profile linked in") { story.profileLinked = t }
    if story.opened == nil, l.contains("host: safari:"), l.contains(" opened (pid") { story.opened = t }
    if story.shown == nil, l.contains("host: safari:"), l.contains(" shown in") { story.shown = t }
    if story.failed == nil, l.contains("host: safari:"), l.contains(" failed") { story.failed = String(l.suffix(120)) }
  }
  return story
}

// ---- --self-check ----
func selfCheck() -> Bool {
  var failures = 0
  func expect(_ name: String, _ ok: Bool, _ detail: @autoclosure () -> String = "") {
    print("\(ok ? "ok  " : "FAIL") \(name)\(ok ? "" : ": \(detail())")")
    if !ok { failures += 1 }
  }
  let page = CGRect(x: -1140, y: 40, width: 1132, height: 852)
  func fit(_ hidden: [Int] = [2, 3], member: [UInt64] = [7], offset: CGFloat = 0, leak: Bool = false) -> Bool {
    groupFit(space: 7, page: page, selected: 1, parked: hidden, expected: 2,
             members: { $0 == 3 ? member : [7] },
             frame: { $0 == 3 ? page.offsetBy(dx: offset, dy: 0) : page },
             hit: { leak && $0.x > page.midX && $0.y < page.midY ? 3 : 1 })
  }
  expect("shared group: exact foreground and two parked windows on the other display", fit())
  expect("shared group: reject missing or repeated guests and unexpected Spaces",
         !fit([2]) && !fit([1, 3]) && !fit([3, 3]) && !fit(member: []) && !fit(member: [7, 9]) && !fit(member: [8]))
  expect("shared group: reject a stale background frame or one exposed corner", !fit(offset: 8) && !fit(leak: true))
  let run = nativeAppsPart().scenarios[0]
  var native = NativeSequence()
  let ids = nativeApps.map(\.bundle)
  native.launched = Set(ids)
  expect("native run: every step when all launches succeeded",
         run.steps.compactMap(native.next) == run.steps && !ids.contains("com.apple.Safari"))
  native.stopped = true
  native.launched = Set(ids.prefix(2))
  expect("native run: quit and check only observed launches after failure",
         run.steps.compactMap(native.next) == [.quitMargin, .expect(.givenBack(Array(ids.prefix(2))))])
  native.launched = []
  expect("native run: no successful releases claimed when no app ran",
         run.steps.compactMap(native.next) == [.quitMargin])
  expect("behaviours: verify the original plain tab before quitting a copy between scenarios",
         behaviourSetup.steps.last == .selectedCopy(plainCopy) && !behaviours.isEmpty && behaviours.allSatisfy { scenario in
           guard let n = scenario.copies.first, n != plainCopy else { return false }
           return scenario.steps.suffix(3).elementsEqual([.show(.copy(plainCopy), maxMs: nil), .selectedCopy(plainCopy), .forget(.copy(n))])
         })
  expect("launch question: the last app still exits before Margin",
         asksLaunch.steps.suffix(2).elementsEqual([.forget(.copy(3)), .marginQuitTiles([3])]))
  expect("restore: a new empty full-screen Space stops the next part even if the count did not change",
         newOwnerlessSpaces(since: [1, 2, 3, 4], now: ["1/t0/pid-", "2/t4/pid-", "5/t4/pid-", "6/t4/pid0"]) == [5, 6])
  expect("restore: leave pre-existing Spaces, desktops and newly occupied Spaces alone",
         newOwnerlessSpaces(since: [2], now: ["2/t4/pid-", "3/t0/pid-", "4/t4/pid5"]).isEmpty)
  let first = CGRect(x: 0, y: 0, width: 2560, height: 1440)
  let other = CGRect(x: 265, y: -1080, width: 1920, height: 1080)
  let displays = [("first", first), ("second", other)]
  func matches(_ rect: CGRect, _ active: String?, separate: Bool = true) -> Bool {
    selectionDisplayMatches(start: "second", active: active, window: rect, screens: displays, separate: separate)
  }
  expect("selection follows the original display above the primary", matches(other, "second"))
  expect("selection refuses a different display, overlap, linked displays or a changed active display",
         !matches(first, "second") && !matches(other.offsetBy(dx: 0, dy: 1), "second") &&
         !matches(other, "second", separate: false) && !matches(other, "first") && !matches(other, nil))
  // A drag past a window's minimum (2026-11-18 10:31, Arcadia's sidebar 160-500 in steps of 10, Chameleon 3's minimum
  // 1100): the edge stops at the floor (the sidebar 404, the page area 1100) and lets go at the step under it (400: 1104).
  let a = arcadia
  expect("drag: past the floor: stops there, lets go at the step under it", letGo(a, start: 240, dx: 240, page: 1264, floor: 1100) == (stop: 404, end: 400), "\(letGo(a, start: 240, dx: 240, page: 1264, floor: 1100))")
  expect("drag: from the step under the floor, wider: as dragged, snapped", letGo(a, start: 400, dx: -144, page: 1104, floor: 1100) == (stop: 256, end: 260))
  expect("drag: under the floor already: no wider", letGo(a, start: 500, dx: 50, page: 1004, floor: 1100) == (stop: 500, end: 500))
  expect("drag: no floor: the theme's own bounds", letGo(a, start: 260, dx: 300, page: 1244, floor: nil) == (stop: 500, end: 500) && letGo(a, start: 260, dx: -200, page: 1244, floor: nil) == (stop: 160, end: 160))
  expect("drag: above the floor: as dragged", letGo(a, start: 340, dx: 50, page: 1164, floor: 1100) == (stop: 390, end: 390))
  // replacesWindow-every (20:34): its own log's lines for the windows it closed.
  let chameleon = [
    "CHAMELEON 1794965687.987 pid 43997 replaced 76030 by 76033 (the old one at 350,73 1154x869)",
    "CHAMELEON 1794965687.987 pid 43997 closed 76030 kind twin",
    "CHAMELEON 1794965683.990 pid 43997 closed 76027 kind main",
    "CHAMELEON 1794965687.957 pid 43997 window made 76033 kind main frame 350,73 1154x869 subrole AXDialog",
  ]
  expect("closed windows: the ones its app closed, not the one it made", closedWindows(chameleon) == [76030, 76027], "\(closedWindows(chameleon))")
  let miniaturized = [
    "CHAMELEON 1794965690.100 pid 43997 didMiniaturize 76031",
    "CHAMELEON 1794965690.200 pid 43997 didMiniaturize 76034",
    "CHAMELEON 1794965691.300 pid 43997 didDeminiaturize 76034",
  ]
  expect("minimized windows: the ones still in the Dock, not one brought back", minimizedWindows(miniaturized) == [76031], "\(minimizedWindows(miniaturized))")
  expect("a read while Margin's page card is loading isn't a verdict", correcting("loading") && !correcting("shown") && !correcting(nil))
  // HostsMachine asked while its split with Calculator was the one shown (real-apps-windowed, 2026-12-22 10:47).
  let split = [
    "2026-12-22 10:47:09.103 Df Margin[71627:2f7c3e] [com.unibox.margin:shell] host: app:local.hostsmachine.app shown in full screen 483 ms (into Margin's Space 481, place 0; under the freeze); its app in front 31 ms after",
    "2026-12-22 10:47:23.040 Df Margin[71627:2f7c3e] [com.unibox.margin:shell] dev hook: host app local.hostsmachine.app (asked by pid 71587)",
    "2026-12-22 10:47:23.086 Df Margin[71627:2f7c3e] [com.unibox.margin:shell] host: layout: app:local.hostsmachine.app main shown, app:com.apple.calculator pane shown, focused app:local.hostsmachine.app in 46 ms",
  ]
  expect("an item of a split already open: shown by the split's line, the focused one only",
         laidOut(split, ["app:local.hostsmachine.app"]) == split[2] && laidOut(split, ["app:com.apple.calculator"]) == nil)
  expect("an item of a split: not one whose name starts the same, nor one that failed",
         laidOut(split, ["app:local.hostsmachine"]) == nil
         && laidOut([split[2].replacingOccurrences(of: "main shown", with: "main failed")], ["app:local.hostsmachine.app"]) == nil)
  expect("an item of a split: a browser's by its profile's prefix",
         laidOut([split[2].replacingOccurrences(of: "app:local.hostsmachine.app", with: "safari:p646")], ["app:com.apple.Safari", "safari:"]) != nil)
  // pluginkit with the build under test and the installed Margin (20:44, both registered).
  let pk = """
       com.unibox.margin.Extension(0.1.1)
  \t            Path = /private/tmp/w-core/xcode/build/Build/Products/Release/Margin.app/Contents/PlugIns/Margin Extension.appex
       com.unibox.margin.Extension(0.1.1)
  \t            Path = /Users/someone/Applications/Margin.app/Contents/PlugIns/Margin Extension.appex
   (2 plug-ins)
  """
  let others = otherBuilds(pk, built: "/private/tmp/w-core/xcode/build/Build/Products/Release/Margin.app")
  expect("other builds: the installed Margin beside the build under test", others == ["/Users/someone/Applications/Margin.app"], "\(others)")
  expect("other builds: none when only the build under test is registered", otherBuilds(pk.components(separatedBy: "\n").prefix(2).joined(separator: "\n"), built: "/private/tmp/w-core/xcode/build/Build/Products/Release/Margin.app").isEmpty)
  // Safari's second open of 20:47 (Margin's own lines).
  let lines = [
    "2026-11-17 20:47:19.168 Df Margin[48356:adca24] [com.unibox.margin:shell] dev hook: host app com.apple.Safari (asked by pid 48312)",
    "2026-11-17 20:47:23.201 Df Margin[48356:adca24] [com.unibox.margin:shell] hello: safari:s-default, Margin 0.1.1",
    "2026-11-17 20:47:23.247 Df Margin[48356:adca24] [com.unibox.margin:shell] hosted: a Safari profile with no window: one opened from Safari's menu so its copy links (press 1)",
    "2026-11-17 20:47:38.523 Df Margin[48356:adca24] [com.unibox.margin:shell] hello: safari:s-f236459b-…, Margin 0.1.1",
    "2026-11-17 20:47:38.530 Df Margin[48356:adca24] [com.unibox.margin:shell] hosted: a Safari profile linked in 15.3 s (1 press of Safari's menu)",
    "2026-11-17 20:47:39.073 Df Margin[48356:adca24] [com.unibox.margin:shell] host: safari:p646 opened (pid 51887, window 76317, the copy's 465): launch 46 (no Dock icon), window 19844 (by the window server)",
    "2026-11-17 20:47:40.185 Df Margin[48356:adca24] [com.unibox.margin:shell] host: safari:p646 shown in 1028 ms (full screen, at the page area)",
  ]
  let from = stamp(lines[0])!
  let story = safariStory(lines, from: from)
  expect("Safari's story: each part from the ask", story.firstHello.map { abs($0 - 4.03) < 0.01 } == true && story.presses == 1 && story.profileLinked.map { abs($0 - 19.36) < 0.01 } == true
         && story.opened.map { abs($0 - 19.9) < 0.01 } == true && story.shown.map { abs($0 - 21.02) < 0.01 } == true && story.failed == nil, story.text)
  let failedStory = safariStory(lines.prefix(3) + ["2026-11-17 20:47:55.999 Df Margin[48356:adca24] [com.unibox.margin:shell] host: safari:p646: window failed: Safari's extension didn't link"], from: from)
  expect("Safari's story: a failure said", failedStory.failed != nil && failedStory.shown == nil, failedStory.text)
  print(failures == 0 ? "self-check: all passed" : "self-check: \(failures) failed")
  return failures == 0
}

// The theme's sidebar (ui/behaviors/resize.ts): its bounds and step. Arcadia's (themes/arcadia/theme.json): 160-500 in
// steps of 10; its page area's left inset is its sidebar's width.
struct SidebarSpec { let lo: Double; let hi: Double; let step: Double }
let arcadia = SidebarSpec(lo: 160, hi: 500, step: 10)
// Where a drag of the sidebar's edge by `dx` from `start` stops (its last live width) and lets go (snapped to the step,
// never past the widest the page area's floor allows: resize.ts `widest`), the page area `page` wide at the press.
func letGo(_ s: SidebarSpec, start: Double, dx: Double, page: Double, floor: Double?) -> (stop: Double, end: Double) {
  let widest = floor.map { start + max(0, page - $0) } ?? .infinity
  let clamp = { (w: Double) in min(s.hi, max(s.lo, w)) }
  let stop = min(clamp(start + dx), widest)
  let snap = clamp((stop / s.step).rounded() * s.step)
  return (stop, min(snap, max(stop, widest)))
}
