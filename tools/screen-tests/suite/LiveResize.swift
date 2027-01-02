// Live resize (docs/HOSTING-CORE.md "Live resize: tiles in Margin's Space"): a drag of the sidebar's edge followed live
// by the hosted window shown (Margin's dev hook `drag`: the page's own handle, pointer events as WebKit hands a
// person's drag, one move a display frame; no event is posted to the system), the parked ones sized after it, a switch
// after it, Mission Control, a hosted app killed, Margin's quit and Margin killed. Reads only (the window server's model
// bounds, Spaces, tiles; `ps` for CPU time and memory), numbers only.
import AppKit

let modelBounds = fn("SLSGetWindowBounds", (@convention(c) (Int32, UInt32, UnsafeMutablePointer<CGRect>) -> Int32).self)
let copyTiles = fn("SLSSpaceCopyTileSpaces", (@convention(c) (Int32, UInt64) -> Unmanaged<CFArray>?).self)
func bounds(_ n: Int) -> CGRect? { var r = CGRect.zero; return modelBounds(cid, UInt32(n), &r) == 0 ? r : nil }
func tilesOf(_ space: UInt64) -> [UInt64] { (copyTiles(cid, space)?.takeRetainedValue() as? [NSNumber])?.map(\.uint64Value) ?? [] }
nonisolated(unsafe) var startFullScreen: Set<UInt64> = []
func fullScreenSpaces() -> Set<UInt64> { Set(mc().filter { $0.contains("/t4/") }.compactMap { UInt64($0.split(separator: "/")[0]) }) }
func pidOf(_ name: String) -> pid_t? { sh("/usr/bin/pgrep", ["-x", name], timeout: 5).split(separator: "\n").first.flatMap { pid_t($0) } }
// CPU time (ms) and resident memory (KB) of processes, by `ps` (WindowServer's too: no permission needed for these).
func usage(_ pids: [pid_t]) -> [pid_t: (cpu: Double, rss: Int)] {
  var out: [pid_t: (Double, Int)] = [:]
  for line in sh("/bin/ps", ["-o", "pid=,time=,rss=", "-p", pids.map(String.init).joined(separator: ",")], timeout: 10).split(separator: "\n") {
    let f = line.split(separator: " ", omittingEmptySubsequences: true)
    guard f.count == 3, let pid = pid_t(f[0]), let rss = Int(f[2]) else { continue }
    let parts = f[1].split(separator: ":").map { Double($0) ?? 0 }
    out[pid] = (parts.reversed().enumerated().reduce(0) { $0 + $1.element * pow(60, Double($1.offset)) } * 1000, rss)
  }
  return out
}

// A process's own counts by the kernel (proc_pid_rusage): CPU time (ns), idle wakeups (the ones that woke a sleeping
// core: a timer's cost), interrupt wakeups, its memory footprint (bytes).
func rusage(_ pid: pid_t) -> (cpuNs: Double, idle: UInt64, interrupt: UInt64, footprint: UInt64)? {
  var ru = rusage_info_v4()
  let ok = withUnsafeMutablePointer(to: &ru) { p in p.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) { proc_pid_rusage(pid, RUSAGE_INFO_V4, $0) } }
  guard ok == 0 else { return nil }
  var tb = mach_timebase_info_data_t(); _ = mach_timebase_info(&tb)
  return (Double(ru.ri_user_time + ru.ri_system_time) * Double(tb.numer) / Double(tb.denom), ru.ri_pkg_idle_wkups, ru.ri_interrupt_wkups, ru.ri_phys_footprint)
}

func ownsPage(_ selected: Int, page: CGRect, hit: (CGPoint) -> Int) -> Bool {
  guard selected > 0, page.width > 40, page.height > 40 else { return false }
  let inset = page.insetBy(dx: 20, dy: 20)
  let points = [CGPoint(x: page.midX, y: page.midY), inset.origin,
                CGPoint(x: inset.maxX, y: inset.minY), CGPoint(x: inset.minX, y: inset.maxY),
                CGPoint(x: inset.maxX, y: inset.maxY)]
  return points.allSatisfy { hit($0) == selected }
}

// Check the observed input owner. A matching frame alone cannot prove
// that the background application is behind the selected document.
func groupFit(space: UInt64, page: CGRect, selected: Int, parked: [Int], expected: Int,
              members: (Int) -> [UInt64], frame: (Int) -> CGRect?, hit: (CGPoint) -> Int) -> Bool {
  let all = parked + [selected]
  guard space != 0, selected > 0, expected == parked.count, Set(all).count == all.count,
        all.allSatisfy({ number in
          number > 0 && members(number) == [space] && frame(number).map { near($0, page, 1) } == true
        }) else { return false }
  return ownsPage(selected, page: page, hit: hit)
}

// Keep system occlusion separate from the stack of hosted windows.
// Only look through Notification Center on its system layer. Require an
// actual hit below it and report that this was an indirect observation.
private var obstructed = false

func hostedHit(_ location: CGPoint, expected: Int, panel: Int) -> Int {
  func below(_ window: Int) -> Int { NSWindow.windowNumber(at: location, belowWindowWithWindowNumber: window) }
  let first = below(0)
  let n = first == panel ? below(panel) : first
  guard n > 0, n != expected else { return n }
  guard let rows = CGWindowListCopyWindowInfo(.optionIncludingWindow, UInt32(n)) as? [[String: Any]],
        rows.count == 1, let pid = rows[0][kCGWindowOwnerPID as String] as? Int32,
        let level = rows[0][kCGWindowLayer as String] as? Int, level > 0,
        NSRunningApplication(processIdentifier: pid)?.bundleIdentifier == "com.apple.notificationcenterui" else { return n }
  if !obstructed {
    obstructed = true
    log("  Notification Center covers a probe. Reporting the window underneath it.")
  }
  let next = below(n)
  return next == panel ? below(panel) : next
}

// A native toolbar is a separate window. Accept it only when
// WindowServer associates it with this document, the owner matches,
// and the hit is inside its visible top strip. Never accept a sheet,
// an arbitrary window of the same app or a different app's toolbar.
func documentHit(_ number: Int, panel: Int, owner: pid_t, space: UInt64, page: CGRect, point: CGPoint, top: CGFloat) -> Int {
  let hit = hostedHit(CGPoint(x: point.x, y: top - point.y), expected: number, panel: panel)
  guard hit != number, hit > 0, point.y - page.minY <= 150,
        let symbol = dlsym(sky, "SLSCopyAssociatedWindows") else { return hit }
  typealias Associated = @convention(c) (Int32, UInt32) -> Unmanaged<CFArray>?
  let associated = unsafeBitCast(symbol, to: Associated.self)
  guard let list = associated(cid, UInt32(number))?.takeRetainedValue() as? [Int],
        list.contains(number), list.contains(hit),
        let info = CGWindowListCopyWindowInfo(.optionIncludingWindow, UInt32(hit)) as? [[String: Any]],
        info.count == 1, info[0][kCGWindowOwnerPID as String] as? Int32 == owner,
        info[0][kCGWindowIsOnscreen as String] as? Bool == true,
        let alpha = info[0][kCGWindowAlpha as String] as? Double, alpha > 0,
        spacesOf(hit) == [space], let frame = bounds(hit), frame.contains(point),
        frame.height <= 150, abs(frame.minY - page.minY) <= 1,
        abs(frame.minX - page.minX) <= 1, abs(frame.width - page.width) <= 1 else { return hit }
  return number
}

extension Runner {
  // The panel covers the whole display while the cursor is over its
  // controls. Only use this window as a reference for a verified page
  // opening, never for a loader, another Margin window or an alert.
  private func pagePanel(_ line: String?, page: CGRect) -> Int? {
    guard let line, line.contains("page shown,"), let hole = rectIn(line, "hole"), near(hole, page, 1),
          let panel = win(panelN), panel.n > 0, panel.pid == m.processIdentifier,
          panel.r.contains(page), spacesOf(panel.n) == [marginSpace] else { return nil }
    return panel.n
  }

  // Time the actual handoff. The host's switch log can precede activation,
  // and reading the log itself can take longer than the whole deadline.
  func timeNativeSwitch(_ t: Target, limit: Int) -> Bool {
    guard let launch = before.nativeLaunches?[t.id], let process = app(t.id),
          NativeLaunch(process) == launch, let number = admittedWindows[t.id],
          let (page, line) = pageNow(), let panel = pagePanel(line, page: page),
          let frame = bounds(number), near(frame, page, 1),
          spacesOf(number) == [marginSpace], active(cid) == marginSpace,
          !process.isActive else {
      step("switch to \(t.text)", false, "expected the original, inactive window in Margin's group")
      return false
    }
    let top = mainDisplay().height
    let clock = ProcessInfo.processInfo
    let start = clock.systemUptime
    hook(["app": t.id])
    // Continue observing late arrivals to separate a missed deadline
    // from a wrong target. The original deadline still decides the result.
    let end = start + max(0.45, Double(limit) / 1000)
    obstructed = false
    var centerAt: Double?, activeAt: Double?
    repeat {
      if activeAt == nil && process.isActive { activeAt = (clock.systemUptime - start) * 1000 }
      if centerAt == nil && hostedHit(CGPoint(x: page.midX, y: top - page.midY), expected: number, panel: panel) == number {
        centerAt = (clock.systemUptime - start) * 1000
      }
      if process.isActive, ownsPage(number, page: page, hit: { point in
        documentHit(number, panel: panel, owner: launch.pid, space: marginSpace, page: page, point: point, top: top)
      }), active(cid) == marginSpace, process.isActive, NativeLaunch(process) == launch {
        let elapsed = clock.systemUptime - start
        let ok = !obstructed && elapsed <= Double(limit) / 1000
        log(String(format: "  active %.2f ms, center %.2f ms", activeAt ?? -1, centerAt ?? -1))
        let scope = !obstructed ? "input ready" : "hosted stack ready beneath system overlay"
        step("\(scope) for \(t.text) within \(limit) ms", ok, String(format: "%.2f ms", elapsed * 1000))
        return ok
      }
      RunLoop.current.run(until: Date().addingTimeInterval(0.002))
    } while !process.isTerminated && clock.systemUptime < end
    log(String(format: "  active %.2f ms, center %.2f ms", activeAt ?? -1, centerAt ?? -1))
    var hits: [Int] = []
    _ = ownsPage(number, page: page) { point in
      let n = NSWindow.windowNumber(at: CGPoint(x: point.x, y: top - point.y), belowWindowWithWindowNumber: 0)
      let observed = documentHit(number, panel: panel, owner: launch.pid, space: marginSpace, page: page, point: point, top: top)
      hits.append(observed == number ? number : n)
      return number
    }
    for n in Set(hits) where n > 0 && n != number {
      let row = (CGWindowListCopyWindowInfo(.optionIncludingWindow, UInt32(n)) as? [[String: Any]])?.first
      let pid = row?[kCGWindowOwnerPID as String] as? Int32 ?? 0
      let owner = NSRunningApplication(processIdentifier: pid)?.bundleIdentifier ?? "unknown"
      log("  hit \(n) owned by \(owner), bounds \(String(describing: bounds(n)))")
    }
    step("input ready for \(t.text) within \(limit) ms", false,
         "active \(process.isActive), Space \(active(cid)), expected window \(number), hits after deadline \(hits)")
    return false
  }

  // Use launch and window identities captured before the first switch.
  // No keys or clicks are sent to a real application.
  func verifiedGroup(_ selected: Target, page: CGRect) -> Bool {
    guard let panel = pagePanel(front(), page: page),
          let window = admittedWindows[selected.id], let launch = before.nativeLaunches?[selected.id],
          admittedWindows.count == nativeApps.count, active(cid) == marginSpace,
          NSWorkspace.shared.frontmostApplication?.processIdentifier == launch.pid,
          nativeApps.allSatisfy({ a in
            guard let process = app(a.bundle), let live = NativeLaunch(process),
                  before.nativeLaunches?[a.bundle] == live, let original = admittedWindows[a.bundle] else { return false }
            return windowsOf(live.pid).contains { $0.n == original && $0.layer == 0 }
          }) else { return false }
    let background = nativeApps.compactMap { $0.bundle == selected.id ? nil : admittedWindows[$0.bundle] }
    let top = mainDisplay().height
    obstructed = false
    return groupFit(space: marginSpace, page: page, selected: window, parked: background, expected: nativeApps.count - 1,
                    members: spacesOf, frame: { bounds($0) }, hit: { point in
      documentHit(window, panel: panel, owner: launch.pid, space: marginSpace, page: page, point: point, top: top)
    }) && !obstructed
  }

  // idle-cost: nothing done for `seconds` (no hook, no event of the suite's); Margin's CPU, wakeups and footprint
  // over it, said. The budget (docs/ARCHITECTURE-PLAN.md): under 0.5% CPU.
  func idleCostStep(_ label: String, seconds: Double) {
    guard let m = personsMargin() ?? allMargins().first else { return skip("idle-cost (\(label))", "Margin isn't running") }
    let pid = m.processIdentifier
    gate("idle cost")
    guard let a = rusage(pid) else { return skip("idle-cost (\(label))", "its counts didn't read") }
    let t0 = Date()
    while Date().timeIntervalSince(t0) < seconds { gate("idle cost"); spin(1) }
    guard let b = rusage(pid) else { return skip("idle-cost (\(label))", "its counts didn't read") }
    let span = Date().timeIntervalSince(t0)
    let cpu = (b.cpuNs - a.cpuNs) / 1e6
    let pct = cpu / (span * 1000) * 100
    let wakes = Double(b.idle - a.idle) / span, irq = Double(b.interrupt - a.interrupt) / span
    let mb = Double(b.footprint) / 1_048_576
    log("  IDLE \(label): \(String(format: "%.0f", cpu)) ms CPU in \(String(format: "%.0f", span)) s (\(String(format: "%.2f", pct))%), \(String(format: "%.1f", wakes)) idle wakeups/s, \(String(format: "%.1f", irq)) interrupt wakeups/s, footprint \(String(format: "%.0f", mb)) MB")
    step("idle-cost (\(label)): Margin under 0.5% CPU with nothing happening for \(Int(seconds)) s", pct < 0.5,
         "\(String(format: "%.0f", cpu)) ms CPU (\(String(format: "%.2f", pct))%), \(String(format: "%.1f", wakes)) idle wakeups/s, footprint \(String(format: "%.0f", mb)) MB")
  }

  // The processes a measure reads: Margin, WindowServer, and the copies running.
  func measured() -> [(String, pid_t)] {
    var list: [(String, pid_t)] = []
    if let m { list.append(("Margin", m.processIdentifier)) }
    if let ws = pidOf("WindowServer") { list.append(("WindowServer", ws)) }
    for c in copies { if let a = app(c.id) { list.append(("Chameleon \(c.n)", a.processIdentifier)) } }
    return list
  }
  func memoryLine(_ label: String) {
    let list = measured()
    let u = usage(list.map(\.1))
    log("  MEMORY \(label): " + list.map { "\($0.0) \(u[$0.1].map { "\($0.rss / 1024) MB" } ?? "?")" }.joined(separator: ", "))
  }

  // Mission Control lists Margin's Space only, beside the Spaces there were before the run.
  func listedOnly(_ name: String) {
    let now = fullScreenSpaces()
    let extra = now.subtracting(startFullScreen).subtracting([marginSpace])
    let tiles = tilesOf(marginSpace)
    step("\(name): Mission Control lists Margin's Space only (no hosted app's own Space)", extra.isEmpty && now.contains(marginSpace),
         "full-screen Spaces now \(now.sorted()) (before the run \(startFullScreen.sorted()), Margin's \(marginSpace)); Margin's Space's tiles \(tiles)")
  }

  // Copy n shown; the sidebar's edge dragged by `dx` points over `steps` display frames (the dev hook); its window's
  // model bounds sampled every millisecond meanwhile. Then the parked copies sampled until each is at the new page area.
  func liveDrag(_ n: Int, dx: Int, steps: Int, parked: [Int]) { liveDrag(.copy(n), dx: dx, steps: steps, parked: parked.map { .copy($0) }) }
  func liveDrag(_ t: Target, dx: Int, steps: Int, parked: [Target]) {
    func document(_ target: Target) -> (n: Int, r: CGRect)? {
      guard let process = app(target.id) else { return nil }
      if before.part == "real-native" {
        guard let launch = NativeLaunch(process), before.nativeLaunches?[target.id] == launch,
              let number = admittedWindows[target.id], let frame = bounds(number) else { return nil }
        return (number, frame)
      }
      return placedWindow(process.processIdentifier, minWidth: 200, minHeight: 200).map { ($0.n, $0.r) }
    }
    guard let w = document(t), let pageBefore = rectIn(front(), "page area") else {
      return skip("drag-live (\(t.text))", "no hosted window or no page area")
    }
    if before.part == "real-native", !verifiedGroup(t, page: pageBefore) {
      return step("drag-live (\(t.text))", false, "group or input owner changed before the drag")
    }
    gate("the live drag")
    let mark = LogMark()
    let list = measured()
    let u0 = usage(list.map(\.1))
    let t0 = Date()
    _ = mark
    // (The parked ones that fill the page area: full-screen tiles, sized in the background. A window-mode one parked keeps
    // its frame and is placed as it's next shown (Accessibility can't reach it out of sight): not counted here, said.)
    let parkedAll = parked.compactMap { k in document(k).map { (k.text, $0.n, $0.r) } }
    let windows = parkedAll.filter { near($0.2, pageBefore, 1) }.map { ($0.0, $0.1) }
    let windowed = parkedAll.filter { !near($0.2, pageBefore, 1) }.map(\.0)
    if !windowed.isEmpty { log("  parked in window mode (placed when shown, not sized in the background): \(windowed.joined(separator: ", "))") }
    // (The page area the drag ends on: its left edge moved by dx, its right edge where it was.)
    let pageExpected = CGRect(x: pageBefore.minX + CGFloat(dx), y: pageBefore.minY, width: pageBefore.width - CGFloat(dx), height: pageBefore.height)
    // (Where a window belongs in a page area: at it, or (window mode) inside it, centred within a point or two when it's
    // smaller: a fixed size, or a resizable one at its own limits.)
    func placedIn(_ b: CGRect, _ p: CGRect) -> Bool {
      if near(b, p, 1) { return true }
      guard p.insetBy(dx: -1, dy: -1).contains(b) else { return false }
      return abs(b.midX - p.midX) <= 2 || abs(b.minX - p.minX) <= 1
    }
    let fills = near(w.r, pageBefore, 1)
    hook(["drag": "\(dx),\(steps)"])
    // (Read every millisecond, nothing else meanwhile (a read of Margin's log takes up to a second): the shown window's
    // model bounds until they've held still 400 ms past the drag's own length, the parked ones' with them; then until
    // each parked one has the shown one's last bounds, 3 s at most.)
    var samples: [(t: Double, r: CGRect)] = []
    var parkedSeen: [String: CGRect] = [:]
    var parkedAt: [String: Double] = [:]
    let dragLength = Double(steps) / 120
    var settledAt: Double?
    while true {
      let now = Date().timeIntervalSince(t0)
      if let r = bounds(w.n), samples.last?.r != r { samples.append((now, r)) }
      let last = samples.last
      if settledAt == nil, now > dragLength + 0.4, let last, now - last.t >= 0.4 { settledAt = last.t }
      // (Each parked one where it belongs in the page area the drag ends on: a full-screen one at it, a window-mode one
      // inside it, centred when it's a fixed size; never compared with the one shown, which may be smaller.)
      for (k, num) in windows where parkedAt[k] == nil {
        guard let b = bounds(num) else { continue }
        parkedSeen[k] = b
        if before.part == "real-native" {
          if near(b, pageExpected, 1) { parkedAt[k] = now }
        } else if settledAt != nil || now > dragLength, placedIn(b, pageExpected),
                  !placedIn(b, pageBefore) || near(pageExpected, pageBefore, 1) {
          parkedAt[k] = now
        }
      }
      if let s = settledAt, parkedAt.count == windows.count || now - s > 3 { break }
      if now > dragLength + 8 { break }
      usleep(1000)
    }
    let pageAfter = rectIn(front(), "page area")
    spin(0.6)
    let u1 = usage(list.map(\.1))
    let all = mark.lines()
    let liveLine = all.last { $0.contains("host: live resize:") && $0.contains("page area changes") }
    let refits = all.filter { $0.contains("placed again in") || $0.contains(": page loading") }.count
    let distinct = Set(samples.map { Int($0.r.minX) }).count
    let final = bounds(w.n)
    let followed = match(liveLine, #"followed (\d+) \(median ([0-9.-]+) ms, p95 ([0-9.-]+) ms\), (\d+) not followed"#)
    let sent = match(liveLine, #"(\d+) sent"#).flatMap { Int($0[0]) } ?? 0
    let p95 = followed.flatMap { Double($0[2]) } ?? 999
    // (Within 25 ms at the 95th percentile: three display frames at 120 Hz. Each write waits for its window to be there
    // (one in flight), so this is the app's own redraw at the new size: Chameleon at 1244×933 takes 10-15 ms a resize, its
    // own log's `didResize` lines, 2026-11-17 23:52; the kit's simpler panes 7-8 ms.)
    let cpu = list.map { name, pid in "\(name) \(Int((u1[pid]?.cpu ?? 0) - (u0[pid]?.cpu ?? 0))) ms" }.joined(separator: ", ")
    // The opt-in shared group uses the same deadline as a test app.
    // (A person's app takes what it takes, as the min-drag part holds it (MinSize.swift): Weather 49-56 ms a resize on
    // the real Mac, 2026-11-18, every build; so for it the window only has to follow (more than one width seen on the
    // way, Margin's writes coalesced while one is in flight) and end where it belongs. Chameleon: each step, 25 ms.)
    var strict = before.part == "real-native"
    if case .copy = t { strict = true }
    let pace = strict ? sent >= steps / 3 && (followed.flatMap { Int($0[0]) } ?? 0) >= sent * 9 / 10 && p95 <= 25 && distinct >= steps / 3 : sent >= 1 && distinct >= 2
    step("drag-live (\(t.text), \(dx > 0 ? "+" : "")\(dx) pt over \(steps) frames): the shown window follows \(strict ? "each step (Margin's word: each change followed, 95% within 25 ms)" : "at its own pace (more than one width on the way)"), never placed again or behind the loader, at the drag's last page area",
         liveLine != nil && pace && refits == 0
           && final != nil && pageAfter != nil && (fills ? near(final!, pageAfter!, 1) : placedIn(final!, pageAfter!)) && !near(pageAfter!, pageBefore, 1),
         "Margin: \(liveLine.map { String($0.suffix(220)) } ?? "no live-resize line"); the suite: \(samples.count) bounds seen, \(distinct) widths of its left edge, page area \(rect(pageBefore)) → \(rect(pageAfter)), the window \(rect(final)); placed again or loading \(refits)×; CPU over the drag and 3 s after: \(cpu)")
    if before.part == "real-native" {
      let fits = pageAfter.map { verifiedGroup(t, page: $0) } ?? false
      let since = settledAt.map { end in parkedAt.values.allSatisfy { $0 <= end + 1 } } ?? false
      step("shared group fits after release and only the foreground app receives page input",
           fits && since && parkedAt.count == parked.count,
           "verified \(parkedAt.count) of \(parked.count) parked frames, group and hit targets \(fits)")
    } else if !windows.isEmpty {
      // (From the shown window's last change, the drag's end as the window server has it.)
      let release = settledAt ?? samples.last?.t ?? 0
      let after = parkedAt.mapValues { ($0 - release) * 1000 }
      let slowest = after.values.max() ?? 9999
      step("background-sized: every parked window (\(parked.map(\.text).joined(separator: ", "))) at the new page area within 1 s of the release, out of sight",
           parkedAt.count == windows.count && slowest <= 1000 && windows.allSatisfy { spacesOf($0.1).isEmpty },
           windows.map { k, num in "\(k) #\(num) \(after[k].map { "at it \(Int($0)) ms after the shown one's last change" } ?? "NOT at it (\(rect(parkedSeen[k])))"), Spaces \(spacesOf(num))" }.joined(separator: "; "))
    }
  }

  // A switch to copy n (parked, sized in the background): its first frame on screen at the page area, in 99 ms or less,
  // and every frame of it for 300 ms after at the page area, Margin's window its screen's whole width all along (a tile
  // change lays the first two tiles of Margin's Space out again as a split's thirds or halves: seen 2026-11-17 23:31:42,
  // Chameleon 1 at 489 wide for 120 ms after its switch).
  func switchSized(_ n: Int) {
    guard let pane = copyApp(n), let w = placedWindow(pane.processIdentifier, minWidth: 200, minHeight: 200), let page = rectIn(front(), "page area") else {
      return skip("switch-after-resize (Chameleon \(n))", "not hosted, or no page area")
    }
    gate("the switch")
    let mark = LogMark()
    let whole = marginWindow.r.width
    let t0 = Date()
    hook(["app": copy(n).id])
    var first: (t: Double, r: CGRect)?
    var wrong: [(Double, CGRect)] = []
    var narrow: [(Double, CGRect)] = []
    var backAt: [Double: Double] = [:] // (a wrong size's time → when it was at the page area again)
    while Date().timeIntervalSince(t0) < 3 {
      let now = Date().timeIntervalSince(t0) * 1000
      let on = ((CGWindowListCopyWindowInfo(.optionIncludingWindow, CGWindowID(w.n)) as? [[String: Any]])?.first?[kCGWindowIsOnscreen as String] as? Bool) == true
      if on, let r = bounds(w.n) {
        if first == nil { first = (now, r) }
        if !near(r, page, 1), wrong.last.map({ !near($0.1, r, 0.5) }) ?? true { wrong.append((now, r)) }
        if near(r, page, 1), let w0 = wrong.last, backAt[w0.0] == nil { backAt[w0.0] = now }
      }
      if let b = bounds(marginWindow.n), b.width < whole - 2, narrow.last.map({ !near($0.1, b, 0.5) }) ?? true { narrow.append((now, b)) }
      if let f = first, now - f.t > 300 { break }
      usleep(500)
    }
    spin(1.0)
    let line = mark.since(" switched in").last { $0.contains("app:\(copy(n).id)") }
    let ms = match(line, #"switched in (\d+) ms"#).flatMap { Int($0[0]) }
    // (Under the freeze (Margin's line says so: the first switch after a tile change, watched for its tiles laid out
    // again) the screen holds its last picture: model bounds that were wrong only until the switch was over aren't seen.
    // This suite reads bounds, never pixels.)
    let frozen = line?.contains("under the freeze") == true
    let over = Double((ms ?? 0) + 30)
    let seenWrong = frozen ? wrong.filter { w in (backAt[w.0] ?? 9999) > over } : wrong
    let seenNarrow = frozen ? narrow.filter { $0.0 > over } : narrow
    step("switch (Chameleon \(n)): its first frame on screen at the page area and every frame for 300 ms after, Margin's window whole all along (a moment under the freeze aside), a switch in 99 ms or less, nothing placed again",
         first.map { near($0.r, page, 1) } == true && seenWrong.isEmpty && seenNarrow.isEmpty && (ms ?? 9999) <= 99 && mark.since("placed again in").isEmpty,
         "first on screen \(first.map { "\(Int($0.t)) ms after the ask, at \(rect($0.r))" } ?? "never in 3 s"); the page area \(rect(page)); at another size \(wrong.map { "\(Int($0.0)) ms: \(rect($0.1))\(backAt[$0.0].map { " (back \(Int($0 - wrong.first!.0)) ms later)" } ?? "")" }); Margin's window narrower \(narrow.map { "\(Int($0.0)) ms: \(rect($0.1))" }); Margin: \(line.map { String($0.suffix(140)) } ?? "no switch line")")
  }

  // Copy n killed (SIGKILL) while hosted (parked): its placeholder tile gone from Margin's Space within 2 s, Margin's
  // window its display's whole width again, copy `shown` still at the page area, nothing listed but Margin's Space.
  func killCopy(_ n: Int, shown: Int) {
    guard let pane = copyApp(n), let shownPane = copyApp(shown), let page = rectIn(front(), "page area") else { return skip("hosted-app-crash (Chameleon \(n))", "not running") }
    gate("killing Chameleon \(n)")
    let mark = LogMark()
    let tilesBefore = tilesOf(marginSpace)
    kill(pane.processIdentifier, SIGKILL)
    var narrowSeen = false
    let t0 = Date()
    let whole = marginWindow.r.width
    let ok = spin(3) {
      if let b = bounds(self.marginWindow.n), b.width < whole - 2 { narrowSeen = true }
      return pane.isTerminated && tilesOf(self.marginSpace).count == tilesBefore.count - 1 && (bounds(self.marginWindow.n).map { $0.width >= whole - 1 } ?? false)
    }
    let took = Date().timeIntervalSince(t0) * 1000
    spin(1.0)
    let sw = placedWindow(shownPane.processIdentifier, minWidth: 200, minHeight: 200)
    step("hosted-app-crash (Chameleon \(n) killed): its tile out of Margin's Space (a placeholder destroyed), Margin's window whole again, Chameleon \(shown) still at the page area in Margin's Space",
         ok && sw.map { near($0.r, page, 1) && $0.spaces == [marginSpace] && $0.on } == true,
         "Margin's Space's tiles \(tilesBefore) → \(tilesOf(marginSpace)) in \(Int(took)) ms; Margin's window \(rect(bounds(marginWindow.n)))\(narrowSeen ? " (a split's half for a moment)" : ""); Chameleon \(shown) \(sw.map { "#\($0.n) \(rect($0.r)) onscreen \($0.on) spaces \($0.spaces)" } ?? "none"); Margin: \(mark.lines().filter { $0.contains("tile") }.suffix(3).map { String($0.suffix(130)) })")
  }

  // Margin quits with tiles in its Space: every copy it started quit, nothing of them on screen in a user Space, no
  // full-screen Space left but the ones before the run.
  func marginQuitTiles(_ ns: [Int]) {
    gate("quitting Margin with tiles in its Space")
    let pids = ns.compactMap { copyApp($0)?.processIdentifier }
    let mark = LogMark()
    let quit = quitMarginAndWait(m)
    spin(8) { ns.allSatisfy { copyApp($0) == nil } }
    spin(1.5)
    let left = fullScreenSpaces().subtracting(startFullScreen)
    let user = userSpaces()
    let onUser = pids.flatMap { p in windowsOf(p).filter { $0.on && !$0.spaces.filter(user.contains).isEmpty } }
    step("margin-quit with tiles: Margin quit, every copy it hosted given back and quit, no full-screen Space left but the run's first ones, nothing on screen of them",
         quit && ns.allSatisfy { copyApp($0) == nil } && left.isEmpty && onUser.isEmpty,
         "Margin quit \(quit); copies running \(ns.filter { copyApp($0) != nil }); full-screen Spaces left \(left.sorted()); Margin: \(mark.lines().last { $0.contains("host: quit:") }.map { String($0.suffix(160)) } ?? "no quit line")")
  }

  // Margin killed (SIGKILL) with tiles in its Space: what's seen meanwhile (its Space with no owner, the first two tiles
  // a split), then Margin opened again: its recovery gives everything back (the copies quit, their windows out of full
  // screen first), Margin's old Space destroyed, nothing listed but the run's first Spaces and Margin's new one.
  func killMargin(_ ns: [Int]) {
    gate("killing Margin")
    let old = marginSpace
    // (The one hosting: the owner of Margin's full-screen window, never another instance of the same bundle id.)
    let oldPid = marginWindow.pid
    guard oldPid == m.processIdentifier else { return step("margin-crash recovery", false, "Margin's window's owner \(oldPid) isn't the Margin the suite opened (\(m.processIdentifier)): nothing killed") }
    let pids = ns.compactMap { copyApp($0)?.processIdentifier }
    kill(oldPid, SIGKILL)
    spin(10) { kill(oldPid, 0) != 0 }
    spin(2.0)
    let split = pids.compactMap { p in placedWindow(p, minWidth: 200, minHeight: 200).map { "#\($0.n) \(rect($0.r)) onscreen \($0.on) spaces \($0.spaces)" } }
    log("  Margin killed: its old Space \(old) \(fullScreenSpaces().contains(old) ? "still listed" : "gone"), its tiles \(tilesOf(old)); the copies' windows: \(split)")
    let mark = LogMark()
    openMargin()
    spin(15) { !mark.since("a marker from a Margin that didn't quit cleanly").isEmpty }
    spin(8) { ns.allSatisfy { copyApp($0) == nil } }
    spin(2)
    let line = mark.since("a marker from a Margin that didn't quit cleanly").last
    let left = fullScreenSpaces().subtracting(startFullScreen).subtracting([marginSpace])
    step("margin-crash recovery (Margin killed, opened again): the copies given back and quit, Margin's old Space and the hosted tiles destroyed, nothing listed but Margin's new Space",
         line != nil && ns.allSatisfy { copyApp($0) == nil } && left.isEmpty && !fullScreenSpaces().contains(old),
         "Margin: \(line.map { String($0.suffix(260)) } ?? "no recovery line"); copies running \(ns.filter { copyApp($0) != nil }); full-screen Spaces left \(left.sorted()) (Margin's new one \(marginSpace), its old one \(old) \(fullScreenSpaces().contains(old) ? "STILL LISTED" : "gone"))")
  }
}
