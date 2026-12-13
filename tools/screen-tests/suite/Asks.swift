// A close's question revealed (DECISIONS.md "A close's window revealed, never hidden with a question up" and "A close's
// window revealed on the Mac"): Chameleon 3 with `asks` (Switches.swift: "Save changes?" Save / Don't Save / Cancel as a
// sheet, an app-modal alert, or a sheet already up), its row closed from Margin through the dev hook (`ui tab.close`
// with its item, as the row's menu does). Margin must reveal its window in front of Margin's with its app's keys, show
// the next item under it, and never hide, park or press it again; the person's answer (pressed here by Accessibility,
// only on the copy's own question) decides: Save or Don't Save closes it (the copy quits, a single-window app), Cancel
// leaves it where it is. Read from the window server (order, Spaces, on screen), NSWorkspace (the front app), the copy's
// own log (its closes asked, its question shown and answered, its quit asked) and Margin's log lines.
import AppKit

// The close of a copy's row: its window (the one revealed), its item, when, and its closes asked before it.
struct AsksClose { let window: Int; let item: String; let at: Date; let closeAsked: Int }
nonisolated(unsafe) var asksClosed: [Int: AsksClose] = [:]

// ---- Accessibility on a Chameleon copy's own windows only (its question's buttons, its own close button) ----
func isCopyPid(_ pid: pid_t) -> Bool { NSRunningApplication(processIdentifier: pid)?.bundleIdentifier.map { id in copies.contains { $0.id == id } } ?? false }
func axValue(_ e: AXUIElement, _ name: String) -> CFTypeRef? { var v: CFTypeRef?; return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil }
func axCopyWindows(_ pid: pid_t) -> [AXUIElement] {
  guard isCopyPid(pid) else { return [] }
  let a = AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(a, 2)
  return (axValue(a, kAXWindowsAttribute) as? [AXUIElement]) ?? []
}
// A button under `e` (a sheet hangs from its window as a child; an app-modal alert is a window of its own), by its
// Accessibility identifier (Switches.swift `asksButtons`), else its title.
func axButton(in e: AXUIElement, id: String, title: String, depth: Int = 0) -> AXUIElement? {
  if (axValue(e, kAXRoleAttribute) as? String) == (kAXButtonRole as String), (axValue(e, "AXIdentifier") as? String) == id || (axValue(e, kAXTitleAttribute) as? String) == title { return e }
  guard depth < 7, let kids = axValue(e, kAXChildrenAttribute) as? [AXUIElement] else { return nil }
  for k in kids { if let b = axButton(in: k, id: id, title: title, depth: depth + 1) { return b } }
  return nil
}
// Its question's button pressed (AXPress), only in a Chameleon copy's own windows: nothing else is ever pressed.
func pressAsksButton(_ pid: pid_t, _ title: String) -> (ok: Bool, text: String) {
  guard isCopyPid(pid) else { return (false, "pid \(pid) isn't a Chameleon copy's: nothing pressed") }
  guard let id = ChameleonSwitches.asksButtons.first(where: { $0.title == title })?.id else { return (false, "no button \"\(title)\"") }
  let wins = axCopyWindows(pid)
  for w in wins {
    if let b = axButton(in: w, id: id, title: title) {
      let r = AXUIElementPerformAction(b, kAXPressAction as CFString)
      return (r == .success, "\"\(title)\" pressed by Accessibility (\(r == .success ? "taken" : "refused, \(r.rawValue)"))")
    }
  }
  return (false, "no \"\(title)\" button in the \(wins.count) window(s) Accessibility lists of it (it lists the current Space's only)")
}
// Its main window's own close button pressed (AXPress), as Margin's close presses it: only a copy's.
func pressCopyClose(_ pid: pid_t) -> Bool {
  for w in axCopyWindows(pid) where (axValue(w, kAXTitleAttribute) as? String)?.hasSuffix(" main") == true {
    if let b = axValue(w, kAXCloseButtonAttribute), CFGetTypeID(b) == AXUIElementGetTypeID() { return AXUIElementPerformAction(b as! AXUIElement, kAXPressAction as CFString) == .success }
  }
  return false
}

// ---- a copy's own word ----
// Its question up now (shown more times than answered).
func questionUp(_ n: Int) -> Bool { copySaid(n, "asks: question shown") > copySaid(n, "asks: answered ") }
// Its lines saying `what` since `t` (by their own times).
func copyLinesSince(_ n: Int, _ what: String, _ t: Date) -> [String] { copyLines(n, what).filter { (copyStamp($0) ?? 0) >= t.timeIntervalSince1970 - 0.05 } }
// A quit asked of it since `t`: AppKit's terminate ask (its `terminate asked` line, or `asks: quit asked`).
func quitAskedSince(_ n: Int, _ t: Date) -> [String] { copyLinesSince(n, "terminate asked", t) + copyLinesSince(n, "asks: quit asked", t) }
// Its question's windows on screen (a sheet, an alert): its own windows other than its main one, narrower than it (its
// full-screen toolbar is as wide as it), on screen.
func questionWindows(_ pid: pid_t, main: Int) -> [Win] {
  let mainWidth = onScreen().first { $0.n == main }?.r.width ?? 99999
  return onScreen().filter { $0.pid == pid && $0.n != main && $0.alpha > 0 && $0.r.width < mainWidth * 0.8 && $0.r.height >= 60 }
}

extension Runner {
  // The first document must follow the person's answer within the same selection. Only
  // operate on the disposable copy's own alert, after observing it untouched past reopen.
  func checkLaunchQuestion(_ n: Int, since start: Date) {
    let label = "launch question in Chameleon \(n)"
    guard canPost, spin(5, { questionUp(n) }), let a = copyApp(n) else {
      return step(label, false, "no accessible question")
    }
    let pid = a.processIdentifier
    // Deliberately leave it unanswered beyond the ordinary 12-second first-window wait.
    for _ in 0..<5 { spin(3); gate(label) }
    let page = rectIn(front(), "page area")
    let q = questionWindows(pid, main: 0)
    let aligned = q.contains { w in
      page?.contains(w.r) == true && spacesOf(w.n) == [marginSpace] && revealedNow(n, w.n).ok
    }
    let untouched = questionUp(n) && copySaid(n, "reopen asked") == 0 && quitAskedSince(n, start).isEmpty
    step(label, aligned && untouched,
         "untouched \(untouched), page \(rect(page)), windows \(windowsOf(pid).map { "#\($0.n) \(rect($0.r)) layer \($0.layer) alpha \($0.alpha) spaces \($0.spaces) on \($0.on)" }), front \(NSWorkspace.shared.frontmostApplication?.processIdentifier == pid)")
    guard questionUp(n), copyApp(n)?.processIdentifier == pid else { return }
    gate("answering \(label)")
    let press = pressAsksButton(pid, "Cancel")
    let answered = press.ok && spin(3) { copySaid(n, "asks: answered Cancel (launch)") == 1 }
    step("the same copy continues after Cancel", answered && copyApp(n)?.processIdentifier == pid, press.text)
  }

  // The copy shown in Margin's page area now (its window on screen in Margin's Space at the page area), but `n`.
  func shownCopy(except n: Int) -> (n: Int, window: Int)? {
    guard let page = rectIn(front(), "page area") else { return nil }
    for c in copies where c.n != n {
      if let a = app(c.id), let w = placedWindow(a.processIdentifier, minWidth: 300, minHeight: 300), w.on, w.spaces == [marginSpace], near(w.r, page, 2) { return (c.n, w.n) }
    }
    return nil
  }

  // Copy `n`'s revealed window `w` now: on screen, in Margin's Space (never parked), in front of Margin's panel and
  // window and of every hosted copy's window, its app the front one.
  func revealedNow(_ n: Int, _ w: Int) -> (ok: Bool, text: String) {
    guard let a = copyApp(n) else { return (false, "Chameleon \(n) isn't running") }
    if panelN == nil || baseN == nil { _ = front() } // (Margin's two windows' numbers, read once: every read here is the window server's)
    let list = onScreen()
    let wi = list.firstIndex { $0.n == w }
    let pi = panelN.flatMap { p in list.firstIndex { $0.n == p } }
    let bi = baseN.flatMap { b in list.firstIndex { $0.n == b } }
    let over = list.enumerated().filter { i, x in wi.map { i < $0 } == true && x.pid != a.processIdentifier && x.pid != m.processIdentifier && copies.contains { app($0.id)?.processIdentifier == x.pid } && x.r.width >= 300 && x.r.height >= 300 && x.layer == 0 }.map(\.element)
    let spaces = spacesOf(w)
    let frontApp = NSWorkspace.shared.frontmostApplication
    let keys = frontApp?.processIdentifier == a.processIdentifier
    let ok = wi != nil && pi != nil && wi! < pi! && (bi == nil || wi! < bi!) && over.isEmpty && spaces == [marginSpace] && keys
    return (ok, "its window #\(w) \(wi.map { "at \($0)" } ?? "NOT on screen") of \(list.count), Margin's panel \(panelN.map(String.init) ?? "?") at \(pi.map(String.init) ?? "-"), its window \(baseN.map(String.init) ?? "?") at \(bi.map(String.init) ?? "-"); hosted copies' windows over it \(over.map { "#\($0.n)" }); its Spaces \(spaces) (Margin's \(marginSpace)); the front app \(frontApp?.bundleIdentifier ?? "?")")
  }

  // Its row closed from Margin (dev hook `ui tab.close` with its item, as the row's menu): Margin reveals its window in
  // front of Margin's with its keys (`atOnce`: its question up already, revealed at once and never pressed; else pressed
  // once, its question then up, and revealed after that press), the next item shown under it, its row gone.
  func asksClose(_ n: Int, atOnce: Bool) {
    let hid = "app:\(copy(n).id)"
    gate("closing Chameleon \(n)'s row")
    guard let a = copyApp(n), let w = placedWindow(a.processIdentifier, minWidth: 300, minHeight: 300) else { return step("close-asks: Chameleon \(n)'s row closed from Margin", false, "Chameleon \(n) isn't running or has no window") }
    let layout = layoutLine()
    guard let item = shownItem(layout), item != "none" else { return step("close-asks: Chameleon \(n)'s row closed from Margin", false, "Margin's layout shows no item: \(layout.map { String($0.suffix(160)) } ?? "no answer")") }
    let up = questionUp(n)
    guard up == atOnce else { return step("close-asks: Chameleon \(n)'s row closed from Margin", false, atOnce ? "its question isn't up before the close (asks now)" : "a question is up before the close") }
    let asked = copySaid(n, "asks: close asked"), shown = copySaid(n, "asks: question shown")
    let mark = LogMark(), at = Date()
    asksClosed[n] = AsksClose(window: w.n, item: item, at: at, closeAsked: asked)
    let said = ask(["ui": "tab.close", "arg": item], answer: "dev hook: ui tab.close:")
    var reveal: String?
    spin(12) { reveal = mark.since("host: \(hid): ").first { $0.contains("revealed in front of Margin's") || $0.contains("couldn't be revealed") || $0.contains("not revealed") }; return reveal != nil }
    spin(1.0) // (its raise after the next item's show, if that came after)
    let way = atOnce ? "its app is asking something as its row closes" : "still open after its press"
    let revealed = reveal?.contains("revealed in front of Margin's with its keys") == true && reveal?.contains(way) == true
    let ms = reveal.flatMap(stamp).map { Int($0.timeIntervalSince(at) * 1000) }
    let presses = copySaid(n, "asks: close asked") - asked, questions = copySaid(n, "asks: question shown") - shown
    step("close-asks: Chameleon \(n)'s row closed from Margin (\(atOnce ? "its question already up: revealed at once, never pressed" : "its close pressed once, its question then up: revealed after that press")): Margin says it revealed its window",
         revealed && (atOnce ? presses == 0 && questions == 0 : presses == 1 && questions == 1),
         "Margin \(ms.map { "\($0) ms" } ?? "?") after the close: \(reveal.map { "\"\(String($0.suffix(170)))\"" } ?? "no reveal line in 12 s (\(mark.since("host: \(hid)").suffix(3).map { String($0.suffix(130)) }))"); the dev hook: \(said.map { String($0.suffix(70)) } ?? "no answer"); its close asked \(presses) time(s), its question shown \(questions) time(s) since (its own log)")
    let r = revealedNow(n, w.n)
    let q = questionWindows(a.processIdentifier, main: w.n)
    step("close-asks: Chameleon \(n)'s window in front of Margin's window (the window server's order) and of every hosted window, in Margin's Space, its question on screen with it, its app the front one",
         r.ok && !q.isEmpty, r.text + "; its question's window(s) on screen \(q.map { "#\($0.n) \(rect($0.r)) layer \($0.layer)" })")
    if !r.ok { log("   DIAG \(diag(a.processIdentifier, marginWindow.n))"); copyTail(n) }
    let f = front()
    let next = shownCopy(except: n)
    let shownNow = shownItem(layoutLine())
    let list = onScreen()
    let under = next.map { x in (list.firstIndex { $0.n == x.window } ?? -1) > (list.firstIndex { $0.n == w.n } ?? Int.max) } ?? false
    step("close-asks: the next item shown under it (another copy's window at the page area in Margin's Space, behind the revealed window; the page card shown)",
         next != nil && under && shownNow != item && word(f, "page") == "shown",
         "shown now \(next.map { "Chameleon \($0.n) (#\($0.window))" } ?? "no copy at the page area"), under the revealed window \(under); Margin's shown item \(shownNow ?? "none") (closed: \(item)); the page card \(word(f, "page") ?? "?")")
    let row = ask(["say": "row", "arg": item], answer: "dev hook: row:")
    step("close-asks: its row gone from Margin's sidebar", row?.contains("row: none") == true, row.map { String($0.suffix(90)) } ?? "no answer")
  }

  // Its own question up by itself (asks now): said in its log and its window on screen.
  func asksQuestionUp(_ n: Int) {
    gate("Chameleon \(n)'s question")
    let up = spin(20) { questionUp(n) }
    spin(0.5)
    let w = copyApp(n).flatMap { placedWindow($0.processIdentifier, minWidth: 300, minHeight: 300) }
    let q = copyApp(n).flatMap { a in w.map { questionWindows(a.processIdentifier, main: $0.n) } } ?? []
    step("close-asks: Chameleon \(n)'s question already up by itself (asks now), its sheet on screen, before Margin's close", up && !q.isEmpty,
         "\(copyLines(n, "asks: question shown").last.map { String($0.suffix(120)) } ?? "never shown"); on screen \(q.map { "#\($0.n) \(rect($0.r))" })")
  }

  // A button of its question pressed (Accessibility, its own window): Save or Don't Save closes its window and its app
  // quits (`quits`); Cancel leaves the window where it is, in front, its app never asked to quit, and Margin leaves it
  // to the person.
  func asksAnswer(_ n: Int, _ title: String, quits: Bool) {
    let hid = "app:\(copy(n).id)"
    let name = "close-asks: \"\(title)\" pressed in Chameleon \(n)'s question: " + (quits ? "its window closed and its app quit" : "its window left where it is, in front with its keys, its app never asked to quit, Margin leaving it to the person")
    guard canPost else { return skip(name, "this suite can't use Accessibility (give the terminal Accessibility to run it)") }
    gate("answering Chameleon \(n)'s question")
    guard let st = asksClosed[n], let a = copyApp(n) else { return step(name, false, "Chameleon \(n) isn't running or its row wasn't closed") }
    let pid = a.processIdentifier
    guard questionUp(n) else { return step(name, false, "its question isn't up") }
    let before = copySaid(n, "asks: answered \(title) (")
    let pressed = pressAsksButton(pid, title)
    let got = spin(3) { copySaid(n, "asks: answered \(title) (") > before }
    let presses = copySaid(n, "asks: close asked") - st.closeAsked
    if quits {
      let gone = spin(10) { copyApp(n) == nil && kill(pid, 0) != 0 }
      spin(1.0)
      let closed = copySaid(n, "closed \(st.window) kind main") > 0
      let margin = LogMark(at: st.at).lines().filter { $0.contains("host: \(hid)") }
      let again = margin.filter { $0.contains(" shown in") || $0.contains(" switched in") || $0.contains(" opened (pid") }
      step(name, pressed.ok && got && closed && gone && again.isEmpty,
           "\(pressed.text); its log: \(copyLines(n, "asks: answered").last.map { String($0.suffix(60)) } ?? "no answer"), its window closed \(closed), its app \(gone ? "quit" : "STILL RUNNING"); its close asked \(presses) time(s) in all since Margin's close; Margin hosted it again \(again.count) time(s); Margin: \(margin.suffix(4).map { String($0.suffix(150)) })")
    } else {
      spin(1.0)
      let left = spin(8) { !LogMark(at: st.at).since("host: \(hid): its revealed window left to the person").isEmpty }
      let r = revealedNow(n, st.window)
      let open = windowsOf(pid).contains { $0.n == st.window }
      let q = questionWindows(pid, main: st.window)
      let asked = quitAskedSince(n, st.at)
      step(name, pressed.ok && got && open && q.isEmpty && r.ok && left && asked.isEmpty && copyApp(n) != nil,
           "\(pressed.text); its log: \(copyLines(n, "asks: answered").last.map { String($0.suffix(60)) } ?? "no answer"); its window open \(open), its question's windows on screen \(q.map { "#\($0.n)" }); \(r.text); Margin left it to the person \(left); quit asked of it \(asked.count) time(s)")
    }
  }

  // Left alone past Margin's wait for the person's answer (`quit`, 6 s): never pressed, its question still up, in front
  // with its keys, its app never asked to quit; Margin leaves it to the person.
  func asksNeverPressed(_ n: Int, seconds: Double) {
    let hid = "app:\(copy(n).id)"
    let name = "close-asks: Chameleon \(n)'s question left unanswered \(Int(seconds)) s: never pressed, still up, in front with its keys, its app never asked to quit, Margin leaving it to the person"
    guard let st = asksClosed[n] else { return step(name, false, "its row wasn't closed") }
    var left = seconds
    while left > 0 { gate("leaving Chameleon \(n)'s question alone"); let c = min(5, left); spin(c); left -= c }
    let presses = copySaid(n, "asks: close asked") - st.closeAsked
    let lefts = LogMark(at: st.at).since("host: \(hid): its revealed window left to the person")
    let r = revealedNow(n, st.window)
    let asked = quitAskedSince(n, st.at)
    step(name, presses == 0 && questionUp(n) && r.ok && asked.isEmpty && !lefts.isEmpty,
         "its close asked \(presses) time(s) since Margin's close; its question up \(questionUp(n)); \(r.text); quit asked of it \(asked.count) time(s); Margin: \(lefts.last.map { String($0.suffix(130)) } ?? "never said it left it to the person")")
  }

  // Switches after: each other copy shown (a switch, the one not shown first): the revealed window raised over it again
  // within 3 s (a show's activation raises the item it shows), then in front, in Margin's Space, with its keys, every
  // read for `seconds`; its row never back, its app never hosted again.
  func asksKept(_ n: Int, among: [Int], seconds: Double) {
    let hid = "app:\(copy(n).id)"
    guard let st = asksClosed[n] else { return step("close-asks: kept after switches", false, "its row wasn't closed") }
    let current = shownCopy(except: n)?.n
    for k in among.filter({ $0 != current }) + among.filter({ $0 == current }) {
      gate("a switch to Chameleon \(k)")
      let mark = LogMark()
      show(.copy(k), maxMs: nil)
      let t = Date()
      let settled = spin(3) { revealedNow(n, st.window).ok }
      let after = Date().timeIntervalSince(t)
      var reads = 0, good = 0
      var miss: String?
      let end = Date().addingTimeInterval(seconds)
      while Date() < end {
        let r = revealedNow(n, st.window)
        reads += 1
        if r.ok { good += 1 } else if miss == nil { miss = r.text }
        spin(0.5)
      }
      let under = shownCopy(except: n)
      let list = onScreen()
      let below = under.map { x in (list.firstIndex { $0.n == x.window } ?? -1) > (list.firstIndex { $0.n == st.window } ?? Int.max) } ?? false
      let raised = mark.since("host: \(hid): its revealed window \(st.window) was behind a hosted window: raised again").count
      step("close-asks: after a switch to Chameleon \(k), Chameleon \(n)'s revealed window still in front (raised again within 3 s), never parked or hidden, in Margin's Space with its keys, for \(Int(seconds)) s; Chameleon \(k) shown under it",
           settled && good == reads && under?.n == k && below,
           "in front again \(settled ? String(format: "after %.1f s", after) : "NOT within 3 s"); \(good) of \(reads) reads in front\(miss.map { "; first miss: \($0)" } ?? ""); shown under it \(under.map { "Chameleon \($0.n)" } ?? "none") (\(below)); Margin raised it again \(raised) time(s)")
    }
    let row = ask(["say": "row", "arg": st.item], answer: "dev hook: row:")
    let again = LogMark(at: st.at).lines().filter { $0.contains("host: \(hid)") && ($0.contains(" shown in") || $0.contains(" switched in") || $0.contains(" opened (pid")) }
    step("close-asks: its row never came back, its app never hosted again", row?.contains("row: none") == true && again.isEmpty,
         "its row: \(row.map { String($0.suffix(60)) } ?? "no answer"); Margin hosted it again \(again.count) time(s)\(again.last.map { ": \(String($0.suffix(120)))" } ?? "")")
  }

  // Margin quits with the revealed window up: it's left alone (still running, its window open with its question up,
  // never asked to quit); the other copies quit with Margin. Where its window is after, said.
  func asksMarginQuit(_ n: Int, others: [Int]) {
    let hid = "app:\(copy(n).id)"
    let name = "close-asks: Margin quits with Chameleon \(n)'s revealed window up: it's left alone (still running, its window open, its question up, never asked to quit), the copies Margin hosts quit with it"
    gate("quitting Margin with a revealed window up")
    guard let st = asksClosed[n], let a = copyApp(n) else { return step(name, false, "Chameleon \(n) isn't running or its row wasn't closed") }
    let pid = a.processIdentifier
    let mark = LogMark(), t = Date()
    let quit = quitMarginAndWait(m)
    spin(8) { others.allSatisfy { copyApp($0) == nil } }
    spin(2.0)
    let alive = copyApp(n)?.processIdentifier == pid && kill(pid, 0) == 0
    let win = windowsOf(pid).first { $0.n == st.window }
    let asked = quitAskedSince(n, t)
    let runningOthers = others.filter { copyApp($0) != nil }
    let margin = mark.lines().filter { $0.contains("host: \(hid)") || $0.contains("host: quit:") }
    step(name, quit && alive && win != nil && questionUp(n) && asked.isEmpty && runningOthers.isEmpty,
         "Margin quit \(quit); Chameleon \(n) \(alive ? "still running (the same pid)" : "NOT running"), its window \(win.map { "#\($0.n) \(rect($0.r)) onscreen \($0.on) spaces \($0.spaces)" } ?? "GONE"), its question up \(questionUp(n)), quit asked of it \(asked.count) time(s); the others still running \(runningOthers); full-screen Spaces now beside the run's first ones \(fullScreenSpaces().subtracting(startFullScreen).sorted()) (Margin's was \(marginSpace)); Margin: \(margin.suffix(4).map { String($0.suffix(150)) })")
  }

  // Put back: its question answered Don't Save by Accessibility (its own close pressed first if none is up), else the
  // copy quit (forced if its question holds the quit); then no full-screen Space left but the run's first ones (and
  // Margin's, while it runs).
  func asksPutBack(_ n: Int) {
    gate("putting Chameleon \(n) back")
    var how = "already quit"
    if let a = copyApp(n) {
      let pid = a.processIdentifier
      how = ""
      if canPost {
        if !questionUp(n) { how += "its close pressed \(pressCopyClose(pid)); "; spin(3) { questionUp(n) } }
        if questionUp(n) { how += pressAsksButton(pid, "Don't Save").text; spin(10) { copyApp(n) == nil } }
      }
      if copyApp(n) != nil { quitCopy(n); how += "; quit by the suite (forced if its question held it)" }
    }
    let marginRuns = m != nil && !m.isTerminated
    let others = { fullScreenSpaces().subtracting(startFullScreen).subtracting(marginRuns ? [self.marginSpace] : []) }
    spin(5) { others().isEmpty }
    step("close-asks: put back: Chameleon \(n) quit, no full-screen Space left but the run's first ones\(marginRuns ? " and Margin's" : "")", copyApp(n) == nil && others().isEmpty,
         "\(how); full-screen Spaces left \(others().sorted())")
  }
}
