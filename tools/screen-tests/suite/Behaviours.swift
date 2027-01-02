// The behaviour scenarios' verbs and the design's desired state (docs/HOSTING-CORE.md, principle 3) read from the
// window server: what `Step`s other than check10's do.
import AppKit

extension Runner {
  func run(_ s: Step) {
    log("— \(s.text)")
    switch s {
    case .openMargin: openMargin()
    case .firstHost(let n): firstHost(n)
    case .activateAbove(let n): activateAbove(n)
    case .clicks(let n): clicks(n)
    case .palette(let n): palette(n)
    case .secondHost(let n): secondHost(n)
    case .switchBack(let n): switchBack(n)
    case .sidebarDrags(let n, let o): sidebarDrags(n, o)
    case .frontMechanism: frontMechanism()
    case .spaceSwipes(let h, let o, let t): spaceSwipes(hosted: h, own: o, times: t)
    case .freshHost(let n): freshHost(n)
    case .busyWithExtras(let n): busyWithExtras(n)
    case .relaunch(let n): relaunch(n)
    case .setSwitches(let n, let sw):
      if copyApp(n) != nil { log("  Chameleon \(n) is running: quit first (switches are read at launch)"); quitCopy(n) }
      setSwitches(n, sw)
      try? FileManager.default.removeItem(atPath: copy(n).logPath) // (its log from here: what it says is this scenario's)
    case .prime(let n):
      gate("priming Chameleon \(n)")
      let what = prime(n)
      // (Back to Margin's Space: its windows opened on a Desktop and in Spaces of their own.)
      m.activate()
      if !spin(4, { active(cid) == marginSpace }), let disp = before.display { setCurrent(cid, disp as CFString, marginSpace); spin(1.5) }
      step("prime Chameleon \(n) (restore by AppKit): its windows saved for the next launch", what.contains("and quit") && what.contains("kept") && active(cid) == marginSpace,
           "\(what); its log: \(copyLines(n, "priming done").last.map { String($0.suffix(120)) } ?? "nothing"); the current Space \(active(cid)) (Margin's \(marginSpace))")
    case .host(let t): host(t)
    case .show(let t, let ms): show(t, maxMs: ms)
    case .selectDocument(let from, let to): selectDocument(from: from, to: to)
    case .selectedCopy(let n): selectedCopy(n)
    case .closeParked(let n, let shown): closeParked(n, shown: shown)
    case .trigger(let n): gate("Chameleon \(n)'s extra window"); triggerExtraWindow(n)
    case .wait(let secs, _):
      var left = secs
      while left > 0 { gate("waiting"); let chunk = min(5, left); spin(chunk); left -= chunk; log("  (waited, \(Int(left)) s left)") }
    case .expect(let e): expect(e)
    case .hold(let e, let secs):
      if case .desired(let d) = e { holdDesired(d, seconds: secs) } else { expect(e) }
    case .forget(let t):
      gate("forgetting \(t.text)")
      hook(["forget": "test", "apps": t.id])
      spin(3) { app(t.id) == nil }
      if case .copy(let n) = t, copyApp(n) != nil { log("  \(t.text) still running after its item was removed: quitting it"); quitCopy(n) }
      log("  \(t.text)'s item removed; running \(app(t.id) != nil)")
    case .quitMargin:
      gate("quitting Margin")
      if let m { let quit = quitMarginAndWait(m); log("  Margin quit: \(quit)") }
    case .liveDrag(let n, let dx, let st, let parked): liveDrag(n, dx: dx, steps: st, parked: parked)
    case .liveDragApp(let t, let dx, let st, let parked): liveDrag(t, dx: dx, steps: st, parked: parked)
    case .switchSized(let n): switchSized(n)
    case .listedOnly(let why): listedOnly("mission-control (\(why))")
    case .killCopy(let n, let shown): killCopy(n, shown: shown)
    case .marginQuitTiles(let ns): marginQuitTiles(ns)
    case .killMargin(let ns): killMargin(ns)
    case .memory(let label): memoryLine(label)
    case .tileMin(let t, let e): tileMinStep(t, expect: e)
    case .minDrag(let t, let dx, let st, let ends, let parked): minDrag(t, dx: dx, steps: st, endsAt: ends, parked: parked)
    case .overflow(let t, let s): overflowHeld(t, seconds: s)
    case .settled(let t, let s): settledHeld(t, seconds: s)
    case .splitWith(let main, let adding): splitWith(main, adding: adding)
    case .paneClick(let n, let kind): paneClick(n, kind)
    case .paneClickTimes(let a, let b, let t): paneClickTimes(a, b, times: t)
    case .cutPaneEdge(let n, let o, let w, let s): cutPaneEdge(n, other: o, minWidth: w, seconds: s)
    case .paneRests(let n): paneRests(n)
    case .arrowOpens(let n, let o, let w, let r): arrowOpens(n, other: o, minWidth: w, right: r)
    case .arrowBack(let n, let o, let r): arrowBack(n, other: o, right: r)
    case .rowDrop(let n, let k, let e): rowDrop(n, kind: k, expect: e)
    case .paneFocusKey(let d, let e): paneFocusKey(d, expect: e)
    case .paneMoveKey(let d, let f, let t): paneMoveKey(d, from: f, to: t)
    case .panesActive(let a, let b): panesActive(a, b)
    case .panesActiveFlips(let a, let b, let t): panesActiveFlips(a, b, times: t)
    case .panesActiveHidden(let a, let b, let alone): panesActiveHidden(a, b, alone: alone)
    case .panesActiveQuit(let a, let b): panesActiveQuit(a, b)
    case .panesActiveCrash(let a, let b): panesActiveCrash(a, b)
    case .idleCost(let label, let s): idleCostStep(label, seconds: s)
    case .marginAgain(let n): marginAgain(n)
    case .desktopApp(let n, let back): desktopApp(n, back: back)
    case .windowedPresses(let n): windowedPresses(n)
    case .windowedSplit(let n, let w): windowedSplit(n, windowed: w)
    case .asksSwitches(let n, let mode):
      if copyApp(n) != nil { log("  Chameleon \(n) is running: quit first (switches are read at launch)"); quitCopy(n) }
      setSwitches(n, ["asks": mode])
      // (Its window closed by its close button before its quit, as macOS's default has it: the person's global setting
      // never decides the close's path. Put back with the copy's defaults at the end.)
      sh("/usr/bin/defaults", ["write", copy(n).id, "NSQuitAlwaysKeepsWindows", "-bool", "NO"])
      try? FileManager.default.removeItem(atPath: copy(n).logPath)
    case .asksLaunch(let n): host(.copy(n), launchQuestion: n)
    case .asksQuestionUp(let n): asksQuestionUp(n)
    case .asksClose(let n, let atOnce): asksClose(n, atOnce: atOnce)
    case .asksAnswer(let n, let b, let q): asksAnswer(n, b, quits: q)
    case .asksNeverPressed(let n, let s): asksNeverPressed(n, seconds: s)
    case .asksKept(let n, let among, let s): asksKept(n, among: among, seconds: s)
    case .asksMarginQuit(let n, let others): asksMarginQuit(n, others: others)
    case .asksPutBack(let n): asksPutBack(n)
    case .animations(let label):
      gate("asking the page")
      let line = ask(["say": "animations"], answer: "dev hook: animations:", within: 10)
      log("  ANIMATIONS \(label): \(line.map { String($0.suffix(1400)) } ?? "no answer")")
      let field = ask(["say": "field"], answer: "dev hook: field:", within: 6)
      log("  FIELD \(label): \(field.map { String($0.suffix(300)) } ?? "no answer"); Margin active \(NSRunningApplication.runningApplications(withBundleIdentifier: marginId).first?.isActive ?? false)")
    case .sidebarWidth(let w):
      gate("the sidebar's width")
      hook(["sidebar": "\(w)"])
      let ok = spin(5) { rectIn(front(), "page area").map { abs($0.minX - CGFloat(w)) <= 1 } ?? false }
      step("the sidebar \(w) wide (a known start)", ok, "page area \(rect(rectIn(front(), "page area")))")
    }
  }

  // The host ids Margin logs a target's lines under: `app:<bundle>`; a browser hosted as its own window, Safari's
  // `safari:<profile>` (real-apps, 2026-11-17: Safari's lines were `safari:p646`, never `app:com.apple.Safari`).
  func hostIds(_ t: Target) -> [String] { t.id == "com.apple.Safari" ? ["app:\(t.id)", "safari:"] : ["app:\(t.id)"] }
  func lines(_ mark: LogMark, _ ids: [String], _ what: String) -> [String] { mine(mark.lines(), ids).filter { $0.contains(what) } }
  func mine(_ all: [String], _ ids: [String]) -> [String] { all.filter { l in ids.contains { l.contains("host: \($0)") } } }
  // How long Margin's word is waited for: a first open of Safari is a cold launch, its copies' links and a profile's
  // wake (4–35 s on 2026-11-17, the link slowed by another Margin build's extension handler): Margin's own verdict
  // (shown, or failed) is waited for, and this is only a bound for a Margin that says nothing.
  func within(_ t: Target) -> Double { t.id == "com.apple.Safari" ? 90 : 30 } // (90: the real-apps part stays under its 10-minute limit with both Safari steps at their bound)
  // Hosts through the dev hook, waits for Margin's word that it's shown (full screen or window mode). A failure line
  // ends the wait only when no shown line follows within 3 s (a fallback says it's shown right after its failure line:
  // "full screen failed … backed out, shown in window mode", 2026-11-17). Margin's log read once a look.
  func host(_ t: Target, launchQuestion: Int? = nil) {
    gate("hosting \(t.text)")
    let mark = LogMark()
    let ids = hostIds(t)
    let safari = t.id == "com.apple.Safari"
    if safari { environment() }
    let native = before.part == "real-native"
    let requested = Date()
    if native {
      guard app(t.id) == nil, libraryItems(t.id) == 0 else {
        step("host \(t.text)", false, "already opened outside this run")
        return
      }
      before.nativeRequests?.insert(t.id)
      saveState()
    }
    hook(["app": t.id])
    if let n = launchQuestion { checkLaunchQuestion(n, since: mark.at) }
    var shown: String?, failed: String?, failedAt: Date?, seen: [String] = []
    var blockedByPrompt = false
    let bound = within(t)
    func recordLaunch() {
      guard native, before.nativeLaunches?[t.id] == nil, let running = app(t.id),
            let launch = NativeLaunch(running), launch.started >= requested else { return }
      before.nativeLaunches?[t.id] = launch
      saveState()
    }
    spin(bound) {
      recordLaunch()
      seen = mark.lines()
      let said = mine(seen, ids)
      shown = said.first { $0.contains(" shown in") } ?? laidOut(seen, ids)
      if before.part == "real-native", let prompt = said.first(where: { $0.contains("startup question") }) {
        blockedByPrompt = true
        failed = prompt
        return true
      }
      if failed == nil, let f = said.first(where: { $0.contains("failed") || $0.contains("couldn't") }) { failed = f; failedAt = Date() }
      return shown != nil || (failedAt.map { Date().timeIntervalSince($0) > 3 } ?? false)
    }
    spin(1.0)
    recordLaunch()
    if native && before.nativeLaunches?[t.id] == nil {
      step("verify \(t.text) launch", false, "no new launch identity recorded")
    }
    seen = mark.lines()
    shown = shown ?? mine(seen, ids).first { $0.contains(" shown in") } ?? laidOut(seen, ids)
    // (Margin's other words about it too: a Safari's are its link's and the session's, `hosted:`, not only `host:`.)
    let about = seen.filter { l in mine([l], ids).count == 1 || (safari && (l.contains("hosted: ") || l.contains("] hello: safari:") || l.contains("link down (safari:"))) }
    let story = safari ? safariStory(seen, from: mark.at) : nil
    step("host \(t.text): Margin says it's shown", shown != nil && !blockedByPrompt,
         (shown.map { String($0.suffix(160)) } ?? "no shown line in \(Int(bound)) s; Margin said: \(about.suffix(5).map { String($0.suffix(150)) })") + (story.map { "; \($0.text)" } ?? ""))
    if let failed { log("  Margin said: \(failed.suffix(200))") }
    if safari { refusals(since: mark.at) }
  }
  // A switch to an item already prepared: Margin's "switched in N ms" (a window-mode one's too). One whose first open
  // failed is a first open now (Safari's, 2026-11-17 20:47: 21 s), waited for as long as a host, and said so.
  func show(_ t: Target, maxMs: Int?) {
    gate("showing \(t.text)")
    let mark = LogMark()
    let ids = hostIds(t)
    let safari = t.id == "com.apple.Safari"
    if before.part == "real-native", let maxMs {
      guard timeNativeSwitch(t, limit: maxMs) else { return }
    } else {
      hook(["app": t.id])
    }
    var line: String?, opening = false
    let bound = safari ? within(t) : 10
    spin(bound) {
      let all = mark.lines()
      let said = mine(all, ids)
      line = said.first { $0.contains(" switched in") } ?? said.first { $0.contains(" shown in") } ?? laidOut(all, ids)
      if !opening, said.contains(where: { $0.contains(" opened (pid") }) { opening = true }
      return line != nil || (said.contains { $0.contains("failed") } && line == nil && !opening)
    }
    spin(0.5)
    let ms = match(line, #"(?:switched|shown|focused \S+) in (\d+) ms"#).flatMap { Int($0[0]) }
    let switched = line?.contains("switched in") == true || line?.contains("host: layout: ") == true
    let what = line.map { String($0.suffix(160)) + (switched ? "" : opening ? " (a first open: its first one had failed)" : "") } ?? "no switch line in \(Int(bound)) s"
    if let maxMs { step("show \(t.text) again: a switch in \(maxMs) ms or less", switched && (ms ?? 9999) <= maxMs, what) }
    else { log("  \(what)") }
    if safari, !switched { refusals(since: mark.at) }
  }
  // The test environment, said before a Safari step: other Margin builds whose extension Safari also has (the person's
  // installed Margin beside the build under test). The definitive Safari check is a run against the installed build.
  func environment() {
    let others = otherBuilds(sh("/usr/bin/pluginkit", ["-mDAvvv", "-i", "com.unibox.margin.Extension"], timeout: 15), built: built)
    guard !others.isEmpty else { return log("  environment: only the build under test has Margin's extension registered") }
    log("  ENVIRONMENT: another Margin build's extension is registered with Safari too (\(others.joined(separator: ", "))): Safari runs one build's extension handler at a time and refuses the other's native messages meanwhile (\"Other version in use\"), so a profile's copy may link late; the definitive Safari check is against the installed build")
  }
  // Safari's own log: native messages it refused since `at` (another build's handler in use).
  func refusals(since at: Date) {
    let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd HH:mm:ss"
    let out = sh("/usr/bin/log", ["show", "--start", f.string(from: at.addingTimeInterval(-1)), "--style", "compact", "--predicate", "process == \"Safari\" AND eventMessage CONTAINS[c] \"sendNativeMessage(). Other version in use\""], timeout: 30)
    let n = out.split(separator: "\n").filter { $0.contains("Other version in use") }.count
    if n > 0 { log("  Safari refused Margin's native messages \(n) time(s) in this step (\"Other version in use\": another Margin build's extension handler): the environment, not Margin") }
  }

  func expect(_ e: Expect) {
    switch e {
    case .desired(let d):
      guard var (page, f) = pageNow() else { return step("desired: \(d.target.text)", false, "no page area from Margin") }
      // (Margin still correcting, its page card loading: not a verdict yet; read again once it's done, 10 s at most.)
      var waited = 0.0
      while correcting(word(f, "page")), waited < 10 {
        spin(0.5); waited += 0.5
        guard let again = pageNow() else { break }
        (page, f) = again
      }
      var s = evaluate(d, page: page)
      // (Its app's own change caught mid-correction (ordersOut-after: its window ordered out 3 s after it was first on
      // screen, read at that moment, the reconciler's bring-forward already under way, 2026-11-18 01:24): read again once
      // Margin's correction for it is over, 5 s at most, said. Never when Margin says no correction.)
      var corrected: String?
      if !s.ok {
        let mark = LogMark(at: Date().addingTimeInterval(-3))
        let ids = hostIds(d.target)
        let until = Date().addingTimeInterval(5)
        while Date() < until, !s.ok {
          guard let c = mine(mark.lines(), ids).last(where: { $0.contains(" → ") && !$0.contains("→ wait") }) else { break }
          corrected = String(c.suffix(140))
          spin(0.5)
          if let again = pageNow() { (page, f) = again }
          s = evaluate(d, page: page)
        }
      }
      step("desired: \(d.text)", s.ok, s.why + (waited > 0 ? " (read after Margin's correction under way, \(waited) s)" : "") + (corrected.map { " (read again after Margin's correction: \($0))" } ?? ""))
      if before.part == "real-native", s.ok {
        step("selection retained the group and owns the page", verifiedGroup(d.target, page: page),
             "\(d.target.text), \(admittedWindows.count) original app windows")
      }
      if !s.ok, let a = app(d.target.id) { log("   DIAG \(diag(a.processIdentifier, marginWindow?.n))") }
      if !s.ok, case .copy(let n) = d.target { copyTail(n) }
    case .running(let t, let on):
      let a = app(t.id)
      let alive = a.map { kill($0.processIdentifier, 0) == 0 } ?? false
      step("\(t.text) \(on ? "still running" : "not running")", (a != nil && alive) == on, a.map { "pid \($0.processIdentifier), policy \($0.activationPolicy.rawValue)" } ?? "NSWorkspace lists none")
    case .said(let n, let w):
      spin(3) { copySaid(n, w) > 0 }
      step("Chameleon \(n) says \"\(w)\"", copySaid(n, w) > 0, copyLines(n, w).last.map { String($0.suffix(200)) } ?? "never")
    case .itemClosed(let n):
      let id = copy(n).id
      let f = front()
      let page = word(f, "page") ?? "?"
      let closedLine = said("host: app:\(id): its window closed").last
      let pid = app(id)?.processIdentifier
      let user = userSpaces()
      let onUser = pid.map { p in windowsOf(p).filter { $0.layer == 0 && $0.on && $0.r.width >= 200 && $0.r.height >= 150 && !$0.spaces.filter(user.contains).isEmpty } } ?? []
      // (A reopen asked of it after it closed its window: Margin's, which it mustn't do any more.)
      func at(_ line: String?) -> Double? { line.flatMap { match($0, #"CHAMELEON (\d+\.\d+)"#) }.flatMap { Double($0[0]) } }
      let closedAt = at(copyLines(n, "closing its own window").last)
      let reopened = copyLines(n, "reopen asked").filter { l in closedAt.map { (at(l) ?? 0) > $0 } ?? false }
      step("Chameleon \(n)'s item closed", closedLine != nil && page == "empty" && onUser.isEmpty && reopened.isEmpty,
           "Margin said \(closedLine.map { "\"\(String($0.suffix(90)))\"" } ?? "nothing of its window closed"); the page card \(page); on screen in a user Space: \(onUser.map { "#\($0.n) \(rect($0.r))" }); reopens asked after its close: \(reopened.count); its app \(pid.map { "still running (pid \($0))" } ?? "not running")")
      if !(closedLine != nil && page == "empty" && onUser.isEmpty && reopened.isEmpty) { copyTail(n) }
    case .givenBack(let ids):
      spin(20) { ids.allSatisfy { id in before.realApps.first { $0.bundle == id }?.wasRunning == true || app(id) == nil } }
      let user = userSpaces()
      for id in ids {
        guard let r = before.realApps.first(where: { $0.bundle == id }) else { continue }
        let a = app(id)
        if !r.wasRunning { step("given back: \(r.name) (Margin started it) quit with Margin", a == nil, a.map { "still running, pid \($0.processIdentifier), policy \($0.activationPolicy.rawValue)" } ?? "quit") }
        else {
          let normal = a.map { windowsOf($0.processIdentifier).filter { $0.layer == 0 && $0.r.width >= 200 && $0.r.height >= 150 && !$0.spaces.filter(user.contains).isEmpty } } ?? []
          step("given back: \(r.name) (the person's, running before) still running with a normal window and a Dock icon", a != nil && a!.activationPolicy == .regular && !normal.isEmpty,
               a.map { "pid \($0.processIdentifier)\(r.pid == $0.processIdentifier ? " (the same)" : " (ANOTHER)"), policy \($0.activationPolicy.rawValue), windows in a user Space: \(normal.map { "#\($0.n) \(rect($0.r)) \($0.spaces)" })" } ?? "NOT running")
        }
      }
    }
  }

  // Save the exact row while it is selected. Looking up a parked item by
  // showing it again would turn the background close into a foreground one.
  private func selectedCopy(_ n: Int) {
    let label = "Chameleon \(n) selected with the same process, tab and key window"
    gate(label)
    guard let a = copyApp(n), a.bundleURL?.resolvingSymlinksInPath().path == URL(fileURLWithPath: copy(n).installed).resolvingSymlinksInPath().path else {
      return step(label, false, "the original test application isn't registered")
    }
    guard let (page, f) = pageNow(), word(f, "page") == "shown", f?.contains("last app:\(copy(n).id)") == true else {
      return step(label, false, "Margin didn't report the requested app on its page")
    }
    guard let w = documentWindow, win(w)?.pid == a.processIdentifier else {
      return step(label, false, "Margin's hosted window doesn't belong to the requested app")
    }
    guard let item = shownItem(layoutLine()), item != "none", Int(item) == nil else {
      return step(label, false, "Margin didn't report the selected library item")
    }
    guard NSWorkspace.shared.frontmostApplication?.processIdentifier == a.processIdentifier else {
      return step(label, false, "the selected app isn't frontmost")
    }
    let state = copyState(n)
    let result = evaluate(Desired(target: .copy(n)), page: page)
    let original = switchCopies[n]
    let same = original.map { !$0.app.isTerminated && $0.app.processIdentifier == a.processIdentifier &&
      $0.item == item && $0.window == w && $0.space == documentSpace } ?? true
    let ok = result.ok && same && state?.active == true && state?.key == w
    step(label, ok, "\(result.why), same \(same), \(stateText(state))")
    if ok && original == nil { switchCopies[n] = (a, item, w, documentSpace) }
  }

  // Only Margin gets to close this copy. Regular harness cleanup can quit a
  // leftover process, so the verdict must be recorded before any cleanup.
  private func closeParked(_ n: Int, shown: Int) {
    let label = "close parked Chameleon \(n) while \(shown) keeps focus"
    gate(label)
    guard let target = switchCopies[n], let selected = switchCopies[shown], target.item != selected.item,
          shownItem(layoutLine()) == selected.item, !target.app.isTerminated, !selected.app.isTerminated,
          copyApp(n)?.processIdentifier == target.app.processIdentifier,
          NSWorkspace.shared.frontmostApplication?.processIdentifier == selected.app.processIdentifier,
          active(cid) == (selected.space ?? marginSpace) else {
      return step(label, false, "unverified background tab or selection")
    }
    let resigns = copySaid(shown, "resignedKey \(selected.window)")
    let pid = target.app.processIdentifier
    let said = ask(["ui": "tab.close", "arg": target.item], answer: "dev hook: ui tab.close:")
    let gone = spin(10) {
      guard copyApp(n) == nil, kill(pid, 0) == -1, errno == ESRCH else { return false }
      guard let space = target.space else { return true }
      let current = fullScreenSpaces()
      return current.contains(self.marginSpace) && !current.contains(space)
    }
    let survivors = switchCopies.allSatisfy { i, held in
      i == n || (!held.app.isTerminated && copyApp(i)?.processIdentifier == held.app.processIdentifier)
    }
    let kept = copySaid(shown, "resignedKey \(selected.window)") == resigns &&
      NSWorkspace.shared.frontmostApplication?.processIdentifier == selected.app.processIdentifier &&
      active(cid) == (selected.space ?? marginSpace)
    step(label, said?.contains("dispatched: true") == true && gone && survivors && kept,
         "quit \(gone), survivors \(survivors), focus \(kept), \(said.map { String($0.suffix(80)) } ?? "no answer")")
    if gone { switchCopies[n] = nil }
  }

  func occupiedSpace(pid: pid_t, document: Int) -> UInt64? {
    let spaces = spacesOf(document)
    guard spaces.count == 1, let space = spaces.first, space != marginSpace,
          displaySpaces(containing: marginSpace).contains(where: { $0.id == space && $0.type == 4 && $0.pid == Int(pid) }),
          !startFullScreen.contains(space), tilesOf(marginSpace).count == 1 else { return nil }
    let tiles = tilesOf(space)
    guard tiles.count == 1, (tileValues(tiles[0])["TileWindowID"] as? NSNumber)?.intValue == document else { return nil }
    return space
  }

  // Exercise the same system notification as a swipe. No overview, global
  // key or synthetic click. Both ends must be this part's own Chameleons.
  private func selectDocument(from: Int, to: Int) {
    let label = "follow Chameleon \(to) from Chameleon \(from) without a second switch"
    gate(label)
    let line = front()
    guard let current = documentSpace else {
      guard word(line, "page") == "shown",
            let document = documentWindow, spacesOf(document) == [marginSpace] else {
        return step(label, false, "could not verify the shared-Space host")
      }
      return skip(label, "the shared-Space host is in use")
    }
    func stillOnDisplay(_ display: String) -> Bool {
      let screens = NSScreen.screens
      let frames: [(String, CGRect)] = screens.compactMap { screen in
        guard let id = (screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value,
              let uuid = CGDisplayCreateUUIDFromDisplayID(id)?.takeRetainedValue() else { return nil }
        return (CFUUIDCreateString(nil, uuid)! as String, CGDisplayBounds(id))
      }
      guard frames.count == screens.count, let activeDisplay = dispIdent(cid)?.takeRetainedValue() else { return false }
      return selectionDisplayMatches(start: display, active: activeDisplay as String, window: marginWindow.r,
                                     screens: frames, separate: NSScreen.screensHaveSeparateSpaces)
    }
    guard let source = copyApp(from), let target = copyApp(to), let document = documentWindow,
          let display = before.display, stillOnDisplay(display), active(cid) == current, word(line, "page") == "shown",
          occupiedSpace(pid: source.processIdentifier, document: document) == current else {
      return step(label, false, "unverified starting document or display")
    }
    let destinations = windowsOf(target.processIdentifier).filter { $0.layer == 0 }.compactMap { w in
      occupiedSpace(pid: target.processIdentifier, document: w.n).map { ($0, w.n) }
    }
    guard destinations.count == 1, let (space, number) = destinations.first, space != current else {
      return step(label, false, "expected one separate occupied test Space")
    }
    gate(label)
    guard !source.isTerminated, !target.isTerminated, stillOnDisplay(display), active(cid) == current,
          occupiedSpace(pid: source.processIdentifier, document: document) == current,
          occupiedSpace(pid: target.processIdentifier, document: number) == space else {
      return step(label, false, "the test destination changed")
    }
    setCurrent(cid, display as CFString, space)
    let arrived = spin(3) { active(cid) == space && NSWorkspace.shared.frontmostApplication?.processIdentifier == target.processIdentifier }
    spin(0.5)
    guard arrived, let (page, f) = pageNow(), documentSpace == space, documentWindow == number,
          word(f, "page") == "shown", f?.contains("last app:\(copy(to).id)") == true,
          active(cid) == space, NSWorkspace.shared.frontmostApplication?.processIdentifier == target.processIdentifier else {
      return step(label, false, "selection, focus or active Space disagrees")
    }
    let result = evaluate(Desired(target: .copy(to)), page: page)
    step(label, result.ok, result.why)
  }

  // Margin's page area and its front line now.
  func pageNow() -> (CGRect, String?)? { let f = front(); return rectIn(f, "page area").map { ($0, f) } }
  // The desired state, once: (ok, what's wrong or what's there, a signature of the state for the hold's stability).
  // The rule is the one both worlds judge by (apps/Chameleon/BehaviourScenarios.swift `BehaviourRule.judge`), over the
  // window server's facts; Margin's panel in front of it (the window server's order) is this world's own read.
  func evaluate(_ d: Desired, page: CGRect) -> (ok: Bool, why: String, sig: String) {
    guard let a = app(d.target.id) else { return (false, "\(d.target.text) isn't running", "gone") }
    let pid = a.processIdentifier
    let list = onScreen()
    let all = windowsOf(pid, minSide: d.attachedStrip ? 30 : 40).filter { $0.layer == 0 }
    let user = userSpaces()
    // (A window its app closed and the window server still lists, off screen: gone, as Margin's model takes it by
    // Accessibility's destroyed. A copy says which it closed.)
    let closed: Set<Int> = { if case .copy(let n) = d.target { return closedWindows(copyLog(n).split(separator: "\n").map(String.init)) }; return [] }()
    let minimized: Set<Int> = { if case .copy(let n) = d.target { return minimizedWindows(copyLog(n).split(separator: "\n").map(String.init)) }; return [] }()
    let preexisting = Set(before.realApps.first { $0.bundle == d.target.id }?.windows.map(\.n) ?? [])
    // A panel on a document must be visible above the exact live window,
    // each in the same single-tile Space with Margin's base left alone.
    if let space = documentSpace {
      guard let panel = win(panelN), panel.pid == m.processIdentifier, panel.alpha > 0,
            spacesOf(panel.n) == [space], space != marginSpace, spacesOf(marginWindow.n) == [marginSpace],
            let document = documentWindow, all.contains(where: { $0.n == document && $0.on && $0.alpha > 0 }),
            occupiedSpace(pid: pid, document: document) == space, active(cid) == space else {
        return (false, "panel, document, owner or active Space disagrees", "unverified document")
      }
    }
    let expectedSpace = documentSpace ?? marginSpace
    var facts = BehaviourFacts(running: true, page: page, marginSpace: expectedSpace, stripWidth: marginWindow.r.width, windows: all.map { w in
      BehaviourWindow(n: w.n, frame: w.r, onScreen: w.on, visible: w.alpha > 0, spaces: w.spaces, inUserSpace: !w.spaces.filter(user.contains).isEmpty,
                      gone: !w.on && closed.contains(w.n), preexisting: preexisting.contains(w.n), minimized: !w.on && minimized.contains(w.n))
    })
    var auxiliary: Set<Int> = []
    if d.auxiliary {
      // (A copy's auxiliary window, and an extra window it opened on demand: the person's, kept beside the main one.)
      if case .copy(let n) = d.target { auxiliary = Set(copyWindows(n, "auxiliary window") + copyLines(n, "extra window ").compactMap { match($0, #"extra window (\d+) opened"#).flatMap { Int($0[0]) } }) }
      else { auxiliary = Set(BehaviourRule.mainKind(facts).filter { $0.frame.width * $0.frame.height < 0.3 * page.width * page.height }.map(\.n)) }
      for i in facts.windows.indices { facts.windows[i].kept = auxiliary.contains(facts.windows[i].n) }
    }
    // Check the exact child the copy created. A missing, parked or displaced
    // child fails this scenario even if the main window stayed put.
    if d.attachedStrip || d.clippedStrip, case .copy(let n) = d.target {
      let wanted = d.clippedStrip ? ChameleonSwitches.titleFrame(page, flipped: true, clipped: false)
          : ChameleonSwitches.attachedFrame(page, flipped: true)
      let child = copyWindows(n, "attached strip window").last
      guard let child,
            let i = facts.windows.firstIndex(where: { $0.n == child }),
            facts.windows[i].onScreen, facts.windows[i].visible, facts.windows[i].spaces == [expectedSpace],
            BehaviourRule.near(facts.windows[i].frame, wanted)
      else {
        let actual = all.first(where: { $0.n == child }).map { "\(rect($0.r)), on \($0.on), spaces \($0.spaces)" } ?? "missing"
        return (false, "attached toolbar row \(child ?? 0) \(actual), wanted \(rect(wanted))", "attached row missing")
      }
      facts.windows[i].ownToolbar = true
    }
    let j = BehaviourRule.judge(facts, BehaviourOutcome(framed: d.framed, auxiliary: d.auxiliary))
    var problems: [String] = []
    if j.mains.count != 1 { problems.append("\(j.mains.count) main windows \(d.framed ? "inside" : "at") the page area \(rect(page)) in Space \(expectedSpace)") }
    if documentSpace != nil, j.main?.n != documentWindow { problems.append("the page shows a different document") }
    let main = j.main
    if before.part == "real-native" {
      // A process can own a larger, off-screen window. Pin only the
      // verified document at the page, then keep it across every read.
      guard let launch = NativeLaunch(a), before.nativeLaunches?[d.target.id] == launch else {
        return (false, "the launch identity changed", "replaced process")
      }
      if problems.isEmpty, let main {
        if let original = admittedWindows[d.target.id], original != main.n {
          problems.append("document changed from #\(original) to #\(main.n)")
        } else {
          admittedWindows[d.target.id] = main.n
        }
      }
    }
    let panelIndex = (panelN.flatMap { p in list.firstIndex { $0.n == p } }) ?? (big(m.processIdentifier).flatMap { b in list.firstIndex { $0.n == b.n } })
    if let main, let pi = panelIndex, let wi = list.firstIndex(where: { $0.n == main.n }), wi < pi { problems.append("its window #\(main.n) in front of Margin's panel") }
    if panelIndex == nil { problems.append("Margin's panel not on screen") }
    // (Which Space, said: Margin's Space has a new number every part, and "in [9202]" read as another Space, 2026-11-17.)
    func spacesText(_ sp: [UInt64]) -> String { "\(sp)\(sp == [marginSpace] ? " (Margin's)" : "")" }
    if !j.leftovers.isEmpty { problems.append("leftover(s) in user Spaces: \(j.leftovers.map { "#\($0.n) \(rect($0.frame)) \($0.onScreen ? "on screen " : "off screen ")in \(spacesText($0.spaces))" })") }
    // (The main window's own full-screen toolbar window is the app's, not a strip (`BehaviourRule.toolbarOf`): seen as a
    // strip once the page area was wider than 0.8 of the display: 1244 pt beside a 260 pt sidebar, the run of 23:31.)
    if !j.strips.isEmpty { problems.append("strip(s) on screen: \(j.strips.map { "#\($0.n) \(rect($0.frame))" })") }
    let sidebar = CGRect(x: marginWindow.r.minX, y: page.minY, width: max(0, page.minX - marginWindow.r.minX), height: page.height)
    if let pi = panelIndex {
      let covering = list.enumerated().filter { i, w in w.pid == pid && i < pi && w.alpha > 0 && w.r.intersection(sidebar).width > 8 && w.r.intersection(sidebar).height > 8 }.map(\.element)
      if !covering.isEmpty { problems.append("over the sidebar in front of Margin's panel: \(covering.map { "#\($0.n) \(rect($0.r)) layer \($0.layer)" })") }
    }
    let there = "main \(main.map { "#\($0.n) \(rect($0.frame)) in \($0.spaces)" } ?? "none"); \(all.count) window(s) of layer 0, \(auxiliary.count) auxiliary"
    let sig = "\(main.map { rect($0.frame) } ?? "none") \(main?.spaces ?? []) leftovers \(j.leftovers.count) strips \(j.strips.count)"
    return (problems.isEmpty, problems.isEmpty ? there : problems.joined(separator: "; ") + " (\(there))", sig)
  }
  // The desired state read every 0.5 s for `seconds`: every read in it, and the same state all along (no flicker, no
  // jump between Spaces, nothing vanishing).
  func holdDesired(_ d: Desired, seconds: Double) {
    guard var (page, f) = pageNow() else { return step("holds \(Int(seconds)) s: \(d.text)", false, "no page area from Margin") }
    let pageState = word(f, "page") ?? "?"
    var reads = 0, good = 0, changes = 0
    var firstMiss: String?, lastSig: String?
    let start = Date()
    var nextGate = Date()
    while Date().timeIntervalSince(start) < seconds {
      if Date() >= nextGate { gate("holding \(d.target.text)"); nextGate = Date().addingTimeInterval(10) }
      // (The moment right after the app's own change that the design leaves to it: a read within `settles` of the
      // copy's last such line isn't counted, its state neither.)
      if let (what, within) = d.settles, case .copy(let n) = d.target, let at = copyLines(n, what).last.flatMap({ match($0, #"CHAMELEON (\d+\.\d+)"#) }).flatMap({ Double($0[0]) }),
         Date().timeIntervalSince1970 - at < within { spin(0.5); continue }
      let s = evaluate(d, page: page)
      reads += 1
      if s.ok { good += 1 } else if firstMiss == nil { firstMiss = String(format: "at %.1f s: ", Date().timeIntervalSince(start)) + s.why }
      if let l = lastSig, l != s.sig { changes += 1 }
      lastSig = s.sig
      spin(0.5)
      if reads % 20 == 0 { log("  (\(good) of \(reads) reads in the desired state)") }
    }
    let end = pageNow()
    if let e = end { page = e.0; f = e.1 }
    let pageAfter = word(f, "page") ?? "?"
    // (The page card as it was, or settled: "loading" at the start is a correction of Margin's already under way as the
    // hold began, restore-code's placing again after its app re-laid its window out, 2026-11-17 19:03: every read in
    // the desired state, the card loading → shown. Shown → anything else is a change.)
    let pageOk = pageAfter == pageState || (pageState == "loading" && pageAfter == "shown")
    step("holds \(Int(seconds)) s: \(d.text)", good == reads && changes == 0 && pageOk,
         "\(good) of \(reads) reads in it, \(changes) change(s) of state; the page card \(pageState) → \(pageAfter)\(pageAfter != pageState && pageOk ? " (settled: a correction under way as the hold began)" : "")\(firstMiss.map { "; first miss \($0)" } ?? "")")
    if good != reads, let a = app(d.target.id) { log("   DIAG \(diag(a.processIdentifier, marginWindow?.n))") }
    if good != reads, case .copy(let n) = d.target { copyTail(n) }
  }
  // The Dock's changes of Space while `body` runs, looked for every few milliseconds.
  func staying(_ body: () -> Void) -> Bool {
    var left = false
    let watch = Timer(timeInterval: 0.01, repeats: true) { _ in if active(cid) != self.marginSpace { left = true } }
    RunLoop.current.add(watch, forMode: .common)
    body(); spin(0.8)
    watch.invalidate()
    return !left && active(cid) == marginSpace
  }
  func dragged(from p: CGPoint, by d: CGFloat) {
    post { CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: p, mouseButton: .left) }; spin(0.05)
    post { CGEvent(mouseEventSource: nil, mouseType: .leftMouseDown, mouseCursorPosition: p, mouseButton: .left) }
    for i in 1...10 { spin(0.02); let to = CGPoint(x: p.x + d * CGFloat(i) / 10, y: p.y + d / 2 * CGFloat(i) / 10); post { CGEvent(mouseEventSource: nil, mouseType: .leftMouseDragged, mouseCursorPosition: to, mouseButton: .left) } }
    spin(0.02); post { CGEvent(mouseEventSource: nil, mouseType: .leftMouseUp, mouseCursorPosition: CGPoint(x: p.x + d, y: p.y + d / 2), mouseButton: .left) }
  }
  func windowedPresses(_ n: Int) {
    gate("pressing in Chameleon \(n)")
    guard let a = copyApp(n), let w = windowsOf(a.processIdentifier, minSide: 150).first(where: { $0.on && $0.layer == 0 }) else { return skip("presses in Chameleon \(n)", "no window of it on screen") }
    let grid = CGPoint(x: w.r.midX + w.r.width / 4, y: w.r.maxY - 40), title = CGPoint(x: w.r.midX, y: w.r.minY + 12)
    guard marginThenApp(under(grid), m.processIdentifier, a.processIdentifier) else { return skip("presses in Chameleon \(n)", "another window is there") }
    _ = setAXFrontmost(m.processIdentifier); spin(0.6)
    func now() -> CGRect? { windowsOf(a.processIdentifier, minSide: 150).first { $0.n == w.n }?.r }
    let clicks = copySaid(n, "click at"), releases = copySaid(n, "release at"), drags = copySaid(n, "drag at")
    let stayed = staying { click(grid); spin(0.5); click(grid); spin(0.3); dragged(from: grid, by: -40) }
    step("a click with Margin active, another, a drag in Chameleon \(n): each reached it, Margin's Space the current one throughout, its window where it was",
         stayed && copySaid(n, "click at") - clicks == 3 && copySaid(n, "release at") - releases == 3 && copySaid(n, "drag at") > drags && now() == w.r,
         "stayed \(stayed); clicks \(clicks) → \(copySaid(n, "click at")), releases \(releases) → \(copySaid(n, "release at")), drags \(drags) → \(copySaid(n, "drag at")); its window \(rect(w.r)) → \(now().map(rect) ?? "gone")")
    let kept = staying { dragged(from: title, by: 120) }
    step("Chameleon \(n)'s title bar dragged 120 pt: its window doesn't move, Margin's Space the current one", kept && now() == w.r, "stayed \(kept); its window \(rect(w.r)) → \(now().map(rect) ?? "gone")")
  }
  // (The person's own apps, `clicks` false: pressed only in the middle of their title bars, which does nothing.)
  func windowedSplit(_ n: Target, windowed k: Target) {
    gate("a split with a windowed app")
    var items: [String: String] = [:]
    for t in [k, n] { show(t, maxMs: nil); if let id = shownItem(layoutLine()) { items[t.id] = id } }
    guard let add = items[k.id], let own = items[n.id], add != own else { return step("a windowed split: each one's item known", false, "\(items)") }
    _ = ask(["ui": "split.add", "arg": add], answer: "dev hook: ui split.add:")
    _ = spin(15) { layoutLine().map { $0.contains(", split ") && $0.contains("pane ") } ?? false }
    spin(1.5)
    guard let a = app(n.id), let b = app(k.id) else { return skip("a windowed split", "one of the two isn't running") }
    func main(_ x: NSRunningApplication) -> AnyWin? { windowsOf(x.processIdentifier, minSide: 150).filter { $0.on && $0.layer == 0 && $0.r.height > 150 }.max { $0.r.width * $0.r.height < $1.r.width * $1.r.height } }
    let over = main(a).flatMap { a in main(b).map { a.r.intersection($0.r) } } ?? .null
    step("\(n.text) beside windowed \(k.text): still a tile of Margin's Space, \(k.text) on its Desktop, both on screen, neither over the other",
         main(a)?.spaces == [marginSpace] && main(b).map { !$0.spaces.contains(marginSpace) } == true && active(cid) == marginSpace && (over.isNull || over.width < 1),
         "\(n.text): \(main(a).map { "\(rect($0.r)) in \($0.spaces)" } ?? "none"); \(k.text): \(main(b).map { "\(rect($0.r)) in \($0.spaces)" } ?? "none")")
    if let wa = main(a), let wb = main(b) {
      var copies = false
      if case .copy = n, case .copy = k { copies = true }
      let pa = copies ? CGPoint(x: wa.r.midX, y: wa.r.maxY - 60) : CGPoint(x: wa.r.midX, y: wa.r.minY + 12)
      let pb = copies ? CGPoint(x: wb.r.midX + wb.r.width / 4, y: wb.r.maxY - 40) : CGPoint(x: wb.r.midX, y: wb.r.minY + 80)
      func said(_ t: Target) -> Int { if case .copy(let c) = t { return copySaid(c, "click at") }; return 0 }
      let ca = said(n), cb = said(k)
      var fronts: [String] = [], worst: CGFloat = 0
      // (Calculator's own display, where a click does nothing: its title bar has its history's button, which makes it wider.)
      let stayed = staying { for _ in 0..<3 { for (p, x) in [(pa, a), (pb, b)] { click(p); spin(copies ? 0.4 : 1)
        if let l = main(a)?.r, let r = main(b)?.r { let o = l.intersection(r); if !o.isNull { worst = max(worst, o.width) } }
        fronts.append(NSWorkspace.shared.frontmostApplication?.processIdentifier == x.processIdentifier ? "its own" : NSWorkspace.shared.frontmostApplication?.localizedName ?? "none") } } }
      step("six clicks back and forth between them: each app in front as it's clicked, Margin's Space the current one throughout, neither over the other, \(k.text)'s window where it was",
           stayed && !fronts.contains { $0 != "its own" } && main(b)?.r == wb.r && worst < 2 && (!copies || (said(n) - ca >= 2 && said(k) - cb == 3)),
           "stayed \(stayed); in front \(fronts); at most \(Int(worst)) pt of one over the other; clicks \(ca) → \(said(n)), \(cb) → \(said(k)); \(k.text)'s window \(rect(wb.r)) → \(main(b).map { rect($0.r) } ?? "none")")
    }
    _ = ask(["ui": "split.breakOut", "arg": own], answer: "dev hook: ui split.breakOut:")
    _ = spin(6) { layoutLine().map { !$0.contains(", split ") } ?? false }
    spin(1)
  }
  // Margin opened again while it's in front (its Dock icon; `open`): Margin is the active app then, the copy shown without
  // its keys, and a windowed one's backing, which waits for them, not under it: the Desktop seen wherever its window isn't.
  func marginAgain(_ n: Int) {
    gate("Margin opened again over Chameleon \(n)")
    guard let a = copyApp(n), let w = windowsOf(a.processIdentifier, minSide: 150).filter({ $0.on && $0.layer == 0 }).max(by: { $0.r.width * $0.r.height < $1.r.width * $1.r.height }) else {
      return step("Margin opened again over Chameleon \(n)", false, "its window isn't on screen")
    }
    let framed = !w.spaces.contains(marginSpace)
    let idle = userIdle(), begun = Date()
    func front() -> pid_t? { NSWorkspace.shared.frontmostApplication?.processIdentifier }
    func backed() -> Bool {
      let list = onScreen()
      guard let at = list.firstIndex(where: { $0.n == w.n }), at + 1 < list.count else { return false }
      let b = list[at + 1]
      return b.pid == m.processIdentifier && b.alpha == 1 && b.r == list[at].r
    }
    sh("/usr/bin/open", [built])
    var took = false
    let back = spin(6) { if front() == m.processIdentifier { took = true }; return took && front() == a.processIdentifier && (!framed || backed()) }
    let ms = Int(Date().timeIntervalSince(begun) * 1000)
    spin(1)
    marginPosted(since: begun, idle: idle)
    step("Margin opened again over Chameleon \(n): it has the keys again\(framed ? ", its backing right under it" : ""), Margin's Space still the current one",
         (back || !took) && front() == a.processIdentifier && (!framed || backed()) && active(cid) == marginSpace,
         "Margin the active app \(took), given back \(back) after \(ms) ms; in front now \(front() == a.processIdentifier ? "the copy" : front() == m.processIdentifier ? "Margin" : "another app"); windowed \(framed), backed \(backed()); the Space \(active(cid)) (Margin's \(marginSpace))")
  }
  // An app of the Desktop, not Margin's, brought to the front with Margin's Space current: the person sees it (never
  // left with the keys behind Margin), then Margin again with what it showed.
  func desktopApp(_ n: Int, back: Int) {
    gate("Chameleon \(n) on the Desktop")
    // (Its own launch can take the front already: Margin's change of Space then counts as Margin's too.)
    let idle = userIdle(), begun = Date()
    if copyApp(n) == nil { sh("/usr/bin/open", ["-g", copy(n).installed]) }
    guard spin(10, { copyApp(n).flatMap { placedWindow($0.processIdentifier) } != nil }), let own = copyApp(n) else {
      return step("Chameleon \(n) opened on the Desktop", false, "it didn't start or show a window")
    }
    spin(1)
    if active(cid) != marginSpace { m.activate(); spin(3) { active(cid) == marginSpace }; spin(1) }
    let drawn = placedWindow(own.processIdentifier)?.on == true
    let t0 = Date(), asked = setAXFrontmost(own.processIdentifier)
    let left = spin(3) { active(cid) != marginSpace }
    let ms = Int(Date().timeIntervalSince(t0) * 1000)
    spin(0.6)
    marginPosted(since: begun, idle: idle) // (its last event can come after the change)
    let w = placedWindow(own.processIdentifier)
    let stack = w.map { under(CGPoint(x: $0.r.midX, y: $0.r.midY)) } ?? []
    let seen = w != nil && stack.first?.n == w?.n
    let ours = onScreen().filter { $0.pid == m.processIdentifier && $0.alpha > 0 && $0.r.width > 200 }
    step("Chameleon \(n), on the Desktop, brought to the front from Margin: its Desktop shown, its window in front, no window of Margin's there",
         asked && left && seen && ours.isEmpty && w?.spaces.contains(active(cid)) == true,
         "its Desktop \(drawn ? "drawn beneath Margin's Space" : "not drawn") before; Space \(marginSpace) → \(active(cid)) in \(ms) ms; its window \(w.map { "#\($0.n) on screen \($0.on) in \($0.spaces)" } ?? "none") seen \(seen) (there: \(stack.prefix(4).map { "#\($0.n) \($0.owner) layer \($0.layer)" })); Margin's windows \(ours.map(\.n)); front app its own \(NSWorkspace.shared.frontmostApplication?.processIdentifier == own.processIdentifier)")
    gate("back to Margin")
    // (NSRunningApplication's activation is refused to this suite, which isn't the active app.)
    let t1 = Date(), back1 = setAXFrontmost(m.processIdentifier), here = spin(4) { active(cid) == marginSpace }
    let shown = spin(3) { copyApp(back).map { windowsOf($0.processIdentifier, minSide: 150).contains { $0.on && $0.layer == 0 } } ?? false }
    step("back to Margin: its Space, Chameleon \(back) in the page", here && shown, "asked \(back1), its Space \(here), the window on screen \(shown) after \(Int(Date().timeIntervalSince(t1) * 1000)) ms")
    quitCopy(n)
    spin(1.5)
  }
  // A copy's own log's last lines, after a miss: what it did (its windows' events), for the triage.
  func copyTail(_ n: Int) {
    for line in copyLog(n).split(separator: "\n").suffix(14) { log("   CHAMELEON \(n): \(line.suffix(200))") }
  }
}
