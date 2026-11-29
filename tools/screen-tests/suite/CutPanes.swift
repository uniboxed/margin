// A cut pane (docs/PEEK-SPLIT.md §4b; Margin's HostEngine `isCut`): a split of two Chameleon copies, the one
// at the page area's end with a minimum wider than its pane. Its window at that minimum from its pane's start, the rest
// past the display's edge (macOS keeps a full-screen tile there), held (never taken out of its tile); the pointer
// resting on it opens nothing; a real click on its arrow (Margin's, on the edge it's cut at) opens it to fit its app, the
// other pane just narrower (docs/FLEX-SPLIT.md step 1), held; a click on it again puts the split back; the same for the
// other pane by its arrow on its left edge; Margin's idle cost with a cut pane up.
import AppKit

extension Runner {
  // The rect of copy `n`'s pane, as Margin's layout says it (`main <item> at x,y w×h` or `pane <item> at …`).
  func paneRect(_ n: Int) -> CGRect? {
    guard let item = paneItems[n], let line = layoutLine(),
          let m = match(line, "(?:main|pane) " + NSRegularExpression.escapedPattern(for: item) + #" at (-?\d+),(-?\d+) (\d+)×(\d+)"#),
          let x = Double(m[0]), let y = Double(m[1]), let w = Double(m[2]), let h = Double(m[3]) else { return nil }
    return CGRect(x: x, y: y, width: w, height: h)
  }

  // Whether Margin last told its page copy `n`'s pane is cut (`cut panes {…}`: each cut pane's window); nil: none said.
  func cutSaid(_ n: Int, since mark: LogMark? = nil) -> Bool? {
    guard let item = paneItems[n] else { return nil }
    let lines = mark.map { $0.since("cut panes ") } ?? said("cut panes ")
    guard let last = lines.last, let r = last.range(of: "cut panes ") else { return nil }
    let json = String(last[r.upperBound...])
    guard json != "none", let d = json.data(using: .utf8), let o = try? JSONSerialization.jsonObject(with: d) as? [String: [String: Any]] else { return false }
    return o[item] != nil
  }

  // Whether copy `a`'s window is behind copy `b`'s on screen (the window server's order); nil: one isn't on screen.
  func behind(_ a: Int, _ b: Int) -> Bool? {
    guard let pa = copyApp(a)?.processIdentifier, let pb = copyApp(b)?.processIdentifier else { return nil }
    let list = onScreen()
    let big = { (pid: pid_t) in list.firstIndex { $0.pid == pid && $0.layer == 0 && $0.r.width > 300 && $0.r.height > 300 } }
    guard let ia = big(pa), let ib = big(pb) else { return nil }
    return ia > ib
  }

  // Copy `n`'s window at its minimum (`minWidth`) from its pane's start, the rest past the display's edge, in Margin's
  // Space only, on screen, told to the page as cut; held `seconds` (a read every 0.5 s): never moved, never out of
  // Margin's Space, nothing of it over copy `other`'s pane.
  func cutPaneEdge(_ n: Int, other: Int, minWidth: CGFloat, seconds: Double) {
    let title = "cut pane: Chameleon \(n)'s window at its minimum (\(Int(minWidth))) from its pane's start, the rest past the display's edge, held \(Int(seconds)) s (never out of its tile), told to the page as cut"
    gate("the cut pane at the display's edge")
    guard let pid = copyApp(n)?.processIdentifier, let pane = paneRect(n), let otherPane = paneRect(other) else { return step(title, false, "the panes aren't known (\(layoutLine().map { String($0.suffix(220)) } ?? "no layout"))") }
    let screen = mainDisplay()
    guard pane.maxX >= screen.maxX - 24 else { return skip(title, "Chameleon \(n)'s pane \(rect(pane)) isn't at the display's edge (\(rect(screen)))") }
    guard pane.width < minWidth - 1 else { return skip(title, "its pane \(rect(pane)) isn't narrower than its minimum \(Int(minWidth)) (a wide display: nothing to cut)") }
    let mark = LogMark()
    var first: (n: Int, r: CGRect, on: Bool, spaces: [UInt64])?
    var moved: [String] = []
    var reads = 0
    let until = Date().addingTimeInterval(seconds)
    repeat {
      let w = placedWindow(pid, minWidth: 300, minHeight: 300)
      reads += 1
      if first == nil { first = w }
      if let w, let f = first, (w.n != f.n || abs(w.r.minX - f.r.minX) > 1 || abs(w.r.width - f.r.width) > 1 || w.spaces != f.spaces || !w.on) {
        moved.append("\(String(format: "%.1f", until.timeIntervalSinceNow)) s left: #\(w.n) \(rect(w.r)) on \(w.on) spaces \(w.spaces)")
      }
      if w == nil { moved.append("its window gone from the list") }
      spin(0.5)
    } while Date() < until && moved.count < 5
    guard let w = first else { return step(title, false, "no window of Chameleon \(n) (\(allOf(pid)))") }
    let atStart = abs(w.r.minX - pane.minX) <= 1 && w.r.width >= minWidth - 0.5
    let pastEdge = w.r.maxX > screen.maxX + 1
    let inMargin = w.on && w.spaces == [marginSpace]
    let overOther = w.r.intersection(otherPane.insetBy(dx: 2, dy: 2)).isNull == false
    let told = cutSaid(n)
    let ejected = mark.since("app:\(copy(n).id)").filter { $0.contains("out of full screen") || $0.contains("strayed") || $0.contains("its own full-screen Space") }
    step(title, atStart && pastEdge && inMargin && !overOther && moved.isEmpty && told == true && ejected.isEmpty,
         "its pane \(rect(pane)), its window #\(w.n) \(rect(w.r)) (past the display's \(Int(screen.maxX)) by \(Int(w.r.maxX - screen.maxX))), on screen \(w.on), Spaces \(w.spaces) (Margin's \(marginSpace)); over Chameleon \(other)'s pane \(overOther); \(reads) reads, changes \(moved.isEmpty ? "none" : moved.joined(separator: "; ")); told cut \(told.map { "\($0)" } ?? "not said"); Margin: \(ejected.map { String($0.suffix(140)) })")
  }

  // Where copy `n`'s pane's arrow is (Margin's `<m-pane-open>`, render.ts: 22 wide, 6 in from the edge, in the middle
  // along it): on its right edge at the page area's end, else on its left (`layout::cut`'s rule).
  func arrowPoint(_ n: Int, right: Bool) -> CGPoint? {
    guard let pane = paneRect(n) else { return nil }
    return CGPoint(x: right ? pane.maxX - 17 : pane.minX + 17, y: pane.midY)
  }

  // The pointer resting in copy `n`'s cut pane (its hole: the copy's) for 2 s, from Margin's sidebar as a hand comes:
  // nothing opens by itself (docs/FLEX-SPLIT.md step 1, Tirth 2026-11-28).
  func paneRests(_ n: Int) {
    let title = "split rests: the pointer resting in Chameleon \(n)'s cut pane opens nothing by itself"
    guard canPost else { return skip(title, "this suite can't post events (give the terminal Accessibility to run them)") }
    gate("the pointer resting in a cut pane")
    guard let pane = paneRect(n) else { return step(title, false, "the panes aren't known") }
    post { CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: CGPoint(x: 100, y: pane.midY + 120), mouseButton: .left) }
    spin(0.3)
    let mark = LogMark()
    post { CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: CGPoint(x: pane.midX, y: pane.midY + 120), mouseButton: .left) }
    let opened = spin(2) { mark.since("opened to fit its app").last != nil }
    let same = paneRect(n).map { abs($0.width - pane.width) <= 1 } ?? false
    step(title, !opened && same, "its pane \(rect(pane)) → \(paneRect(n).map(rect) ?? "?"); opened said: \(opened)")
  }

  // A real click on copy `n`'s arrow (`right`: its right edge): it opens to its app's minimum (`minWidth`), its window at
  // its pane (no longer cut); copy `other`'s pane just narrower (none folded), its window at its own minimum; both in
  // Margin's Space; held 2.5 s (the pointer left on the arrow).
  func arrowOpens(_ n: Int, other: Int, minWidth: CGFloat, right: Bool) {
    let title = "split opens: a click on Chameleon \(n)'s arrow (its \(right ? "right" : "left") edge) opens it to its app's minimum (\(Int(minWidth))), Chameleon \(other)'s just narrower, held"
    guard canPost else { return skip(title, "this suite can't post events (give the terminal Accessibility to run them)") }
    gate("a pane's arrow pressed")
    guard let item = paneItems[n], let pid = copyApp(n)?.processIdentifier, let opid = copyApp(other)?.processIdentifier, let pane = paneRect(n), let at = arrowPoint(n, right: right) else { return step(title, false, "the panes aren't known (\(layoutLine().map { String($0.suffix(220)) } ?? "no layout"))") }
    let mark = LogMark()
    click(at)
    var opened: String?
    spin(4) { opened = mark.since("split: \(item) opened to fit its app").last; return opened != nil }
    var now = paneRect(n)
    spin(3) { now = paneRect(n); return now.map { $0.width >= minWidth - 2 } ?? false }
    spin(0.6)
    now = paneRect(n)
    let narrower = paneRect(other)
    let w = placedWindow(pid, minWidth: 300, minHeight: 300), ow = placedWindow(opid, minWidth: 300, minHeight: 300)
    let shot = "\(buildDir)/logs/split-arrow-\(n)-\(Int(Date().timeIntervalSince1970)).png"
    if let f = narrower, let p = now { let r = f.union(p); sh("/usr/sbin/screencapture", ["-x", "-R", "\(Int(r.minX)),\(Int(r.minY)),\(Int(r.width)),\(Int(r.height))", shot]) }
    let fits = now.map { abs($0.width - minWidth) <= 2 } ?? false
    let atPane = now.flatMap { p in w.map { abs($0.r.minX - p.minX) <= 1 && abs($0.r.width - p.width) <= 1 } } ?? false
    let otherOK = narrower.map { $0.width >= 219 && $0.width < pane.width + 1 } ?? false
    let otherMin = ow.map { $0.r.width >= 699 } ?? false
    let spaces = (w?.spaces ?? []) == [marginSpace] && (ow?.spaces ?? []) == [marginSpace]
    let folded = mark.since("folded panes blurred").last
    let back = spin(2.5) { mark.since("split: back at its sizes").last != nil }
    let still = paneRect(n).map { abs($0.width - minWidth) <= 2 } ?? false
    step(title, opened != nil && fits && atPane && otherOK && otherMin && folded == nil && spaces && !back && still,
         "held 2.5 s: \(!back && still) (\(paneRect(n).map(rect) ?? "?")); Margin's page: \(opened.map { String($0.suffix(120)) } ?? "no opening said"); its pane \(rect(pane)) → \(now.map(rect) ?? "?"), its window \(w.map { rect($0.r) } ?? "?") (at its pane \(atPane)); Chameleon \(other)'s pane \(narrower.map(rect) ?? "?"), its window \(ow.map { rect($0.r) } ?? "?"); folded said \(folded != nil); Spaces \(w?.spaces ?? []) / \(ow?.spaces ?? []) (Margin's \(marginSpace)); picture \(shot)")
  }

  // A real click on copy `n`'s arrow again (opened: pointing back, on the same edge): the split back at its sizes.
  func arrowBack(_ n: Int, other: Int, right: Bool) {
    let title = "split back: a click on Chameleon \(n)'s arrow again puts the split back at its sizes (Chameleon \(n)'s and \(other)'s panes even)"
    guard canPost else { return skip(title, "this suite can't post events (give the terminal Accessibility to run them)") }
    gate("the split back at its sizes")
    guard let at = arrowPoint(n, right: right) else { return step(title, false, "the panes aren't known") }
    let mark = LogMark()
    click(at)
    var back: String?
    spin(4) { back = mark.since("split: back at its sizes").last; return back != nil }
    var pa = paneRect(n), pb = paneRect(other)
    spin(3) { pa = paneRect(n); pb = paneRect(other); return pa.flatMap { x in pb.map { abs(x.width - $0.width) <= 4 } } ?? false }
    let even = pa.flatMap { x in pb.map { abs(x.width - $0.width) <= 4 } } ?? false
    step(title, back != nil && even, "Margin's page: \(back.map { String($0.suffix(120)) } ?? "nothing said"); the panes \(pa.map(rect) ?? "?") and \(pb.map(rect) ?? "?")")
  }
}
