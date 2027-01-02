// Checks of Margin.app's shell logic (app/platforms/macos/shell/), with no browser, no window
// on screen and no link: the link's messages as margin-core reads and writes them, mapped for the app
// (LinkMessage.swift; the rules themselves, the WebSocket, the chunks and the session are the core's tests:
// app/shared/core/src/protocol.rs, websocket.rs, chunks.rs, link.rs, socket.rs, link_hub.rs; a copy's state is the
// core's too: mirror.rs, link_hub.rs), what the core says a state message did (LinkMessage.State), pass-through decisions
// (PassThrough.swift), layout reports (PageLayout), shortcuts and their gating
// (Shortcuts.swift, against a stand-in for Carbon), the coordinate flips, and
// the profiles' sets as read (data-tests.swift, over margin-core's store); then each part's own suite (the host, Margin's window, the library, ...).
// tools/app-tests/run.sh
// builds and runs them (and the end-to-end check, e2e.swift).
import AppKit
import Carbon
import Foundation
import WebKit

let testAppRoot = URL(fileURLWithPath: ProcessInfo.processInfo.environment["MARGIN_APP_ROOT"] ?? "../../dist/app")
var failures = 0
var passed = 0
func check(_ label: String, _ ok: Bool, _ detail: @autoclosure () -> String = "") {
  if ok { passed += 1 } else { failures += 1; print("FAIL \(label)" + (detail().isEmpty ? "" : ": \(detail())")) }
}
// Motion checks, apart from the behaviour checks (TESTING.md, "Motion and behaviour"): a real-time cost (µs a step on
// the stand-in) is a fast machine's to judge, never a behaviour's. MARGIN_MOTION=judge (the default with CI unset: a
// person's Mac, npm run gate; CI's nightly run on our Mac) checks it; MARGIN_MOTION=log (the default under CI) only
// prints what failed (a keeper step measured 35 µs on a virtual Mac usually, 79 µs once, against a 50 µs limit:
// 2026-12-03). The behaviour around it is always a plain `check`.
let motionJudged = motionMode(ProcessInfo.processInfo.environment) == "judge"
func motionMode(_ env: [String: String]) -> String {
  switch env["MARGIN_MOTION"] ?? "" {
  case "judge": return "judge"
  case "log": return "log"
  case "": return ["", "0", "false"].contains(env["CI"] ?? "") ? "judge" : "log"
  case let other: print("MARGIN_MOTION=\(other): judge or log"); exit(2)
  }
}
func motion(_ label: String, _ ok: Bool, _ detail: @autoclosure () -> String = "") {
  if motionJudged { check("motion: \(label)", ok, detail()); return }
  guard !ok else { passed += 1; return }
  let line = "motion (logged, not judged): \(label)" + (detail().isEmpty ? "" : ": \(detail())")
  print(line)
  if let summary = ProcessInfo.processInfo.environment["GITHUB_STEP_SUMMARY"], let h = FileHandle(forWritingAtPath: summary) {
    h.seekToEndOfFile(); h.write(Data((line + "\n").utf8)); h.closeFile()
  }
}
func object(_ text: String?) -> JSONObject? {
  text.flatMap { $0.data(using: .utf8) }.flatMap { try? JSONSerialization.jsonObject(with: $0) as? JSONObject }
}
func object(_ data: Data?) -> JSONObject? { data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? JSONObject } }
func same(_ a: Any?, _ b: Any?) -> Bool {
  guard let a, let b else { return a == nil && b == nil }
  return NSDictionary(dictionary: ["v": a]).isEqual(to: ["v": b])
}
let hello = LinkMessage.Hello(epoch: "e1", profile: "P1", browser: "safari", ext: "2.0", owner: true, instanceId: "i", origin: "o", since: 5, pid: nil)

final class FakeRegistrar: HotKeyRegistrar {
  var onHit: ((UInt32) -> Void)?
  var onRelease: ((UInt32) -> Void)?
  var held: [UInt32: Combo] = [:]
  var taken: Set<Combo> = [] // another app's
  var registrations = 0
  func register(_ combo: Combo, id: UInt32) -> Bool {
    registrations += 1
    guard !taken.contains(combo) else { return false }
    held[id] = combo
    return true
  }
  func unregister(id: UInt32) { held[id] = nil }
}

@main enum Tests {
  static func main() {
    let started = Date()
    // (Step 4's baselines, a process each: MARGIN_LIBRARY_BASELINE=<items>, library-vectors-tests.swift.)
    if let n = ProcessInfo.processInfo.environment["MARGIN_LIBRARY_BASELINE"].flatMap({ Int($0) }) { libraryBaseline(items: n); exit(failures == 0 ? 0 : 1) }
    bringFileTests()
    updatesTests() // app/platforms/macos/updates/tests/updates-tests.swift: Margin's own updates
    errorReportsTests() // error-reports-tests.swift: where in Margin something went wrong, sent if the person says so
    linkMessages()
    appMessages()
    stateMessages()
    linkUp()
    layouts()
    frameRate()
    systemAppearance()
    sharedPageProcess()
    pagesJIT()
    spaceAppearanceTests() // space-appearance-tests.swift: a space's light or dark, its web view's appearance
    pipPanelTests() // pip-panel-tests.swift: picture in picture's floating panel and its page
    backgroundStoreTests() // background-store-tests.swift: spaces' pictures made, kept, found, pruned and served
    pointerKindTests() // pointer-kind-tests.swift: which device a gesture comes from (Edit Theme Color's ticks)
    passThrough()
    shortcuts()
    pushedNotes()
    screenAway()
    geometry()
    dataSets() // data-tests.swift (the files themselves: margin-core's tests)
    libraryTests() // library-tests.swift: the app's own spaces, margin-core's library object
    libraryVectorsTests() // library-vectors-tests.swift: the Mac's outcome of a decided change (the cut through an emoji)
    profilesTests()
    safariProfilesTests() // safari-profiles-tests.swift
    extensionIconTests() // extension-icon-tests.swift: a Safari extension's icon from its app
    safariBareTests() // safari-bare-tests.swift: Safari's launch arguments for no toolbar
    geckoSetupTests() // app/engines/gecko/mac/tests/gecko-setup-tests.swift: ...and of Firefox's
    chromiumSetupTests() // app/engines/chromium/mac/tests/chromium-setup-tests.swift: Settings › Browser's reads of Chrome's and Edge's files
    oneMargin()
    quitBeat()
    reopenNote()
    idleQuit()
    privateCallsTests() // private-calls-tests.swift
    quickBarTests() // quick-bar-tests.swift: the quick window's bar: its follower's math, one look's step, its pushes
    hostTests() // host-tests.swift: the host's private calls' check, its marker, ids and window choice, Safari's runs
    desksEngineTests() // desks-engine-tests.swift: several of Margin's windows, each on a Desktop of its own
    windowedEngineTests() // windowed-engine-tests.swift: the windowed engine on a stand-in window manager (fake-host-world.swift)
    engineAppsTests() // engine-apps-tests.swift: the engine with other apps as they are: slow, stuck, asking, quitting, the person's own, other Desktops; Margin's quit and a crash
    engineBrowsersTests() // engine-browsers-tests.swift: the engine with Safari's, Chrome's and Edge's windows: made ahead, popups, questions, links' small windows, a browser gone
    pageLiftTests() // page-lift-tests.swift: a page's title bar out of its page: what its app is told, in which order; the engine with it, and where it doesn't work
    privateWindowTests() // private-window-tests.swift: a browser's private window: asked for, known, closed, never a normal one in its place; one nobody asked for; the keys in it; a private window of Margin's own, its pages, what its page may ask
    outsideAppsTests() // outside-apps-tests.swift: other apps opened while Margin's own Desktop is shown
    engineViewsTests() // engine-views-tests.swift: what a person sees of splits, a card, drags, other apps in front, hiding, attached windows, Stage Manager
    hostedTests() // hosted-tests.swift: the library, the host engine and the Safari copies joined 
    marginWindowTests() // margin-window-tests.swift: Margin's own window
    appCornerTests() // app-corner-tests.swift: a windowed app's round corners filled in its page's (every radius from 0 to 28)
    themeCoverTests() // theme-cover-tests.swift: the old theme's picture over the page while a switch draws another
    sessionRulesTests() // session-rules-tests.swift: the session's rules step 3 moves into the core, pinned against the Swift
    launchTests() // launch-tests.swift: Margin's start with what it showed last
    rowsTests() // rows-tests.swift: rows picked fast, closed and what's shown next, an app that quits by itself, the launcher
    linkAnswersTests() // link-answers-tests.swift: a link from another app and Margin's answers
    devHooksTests() // devhooks-tests.swift (DEV-HOOK: removed with the hook)
    themeTests() // theme-tests.swift
    storeClientTests() // store-client-tests.swift: the theme store's client, a stand-in transport
    briefAITests() // brief-ai-tests.swift: the Brief's AI: Settings' Test through a stand-in, the runner's processes, the on-device schema
    askProcessTests()
    askRunnerTests()
    appsTests() // apps-tests.swift: installed apps for the palette, fake bundles in a temporary folder
    mediaTests() // media-tests.swift: the Library's Media, the pictures and videos of the folders read
    downloadsTests() // downloads-tests.swift: a download as each browser writes it, the downloads folder read and watched
    safariDispatchTests() // safari-dispatch-tests.swift: the Safari a first message waits for, as the last Margin's marker says
    relayTests() // relay-tests.swift: Chrome's and Edge's relay, the real helper
    behaviourWorldTests() // behaviour-world.swift: Chameleon's switches and their stand-ins (tools/screen-tests)
    hostBehaviourTests() // host-behaviour-tests.swift: every behaviour class (the real-screen suite's own scenarios) hosted by the engine
    multiHostTests() // multi-host-tests.swift: several items in view: a card's and a pane's ids, who has the pointer, the ground's cut-outs
    multiHostSessionTests() // multi-host-session-tests.swift: a Margin window's layout of library items, each web item's window in its role
    peekSessionTests() // peek-session-tests.swift: the preview card and Quick Tab, the session's side (docs/PEEK-SPLIT.md §2, §3)
    peekSplitTests() // peek-split-tests.swift: the preview card over a split, both kept (docs/PEEK-SPLIT.md §2, §4)
    splitTests() // split-tests.swift: Split View as a person has it: made, left and picked again, its keys, divider, a pane that fails or ends (docs/PEEK-SPLIT.md §4)
    splitFirstOpenTests() // split-first-open-tests.swift: a split's first open, neither app running: drawn at once with a loader in each half, each let through once its own window is there (2026-12-01)
    paneFrontingTests() // pane-fronting-tests.swift: a page put beside the one that's shown, its window made ahead or not there yet (2026-11-21)
    loopGuardTests() // loop-guard-tests.swift: the engine never fights an app without end; nothing left to do with nothing hosted
    stayPutTests() // stay-put-tests.swift: a windowed app stays where Margin put it, whatever is pulled at in it
    windowedTests() // windowed-tests.swift: what the windowed design works out without a screen
    paneClickTests() // pane-click-tests.swift: the first click in another pane goes through (the tap's decision, its hold, the engine's bookkeeping)
    paneHoverTests() // pane-hover-tests.swift: the pane the pointer comes into has the keys, with no click
    dockEdgeTests() // dock-edge-tests.swift: the pointer held off the Dock's edge on Margin's Desktop
    panesActiveTests() // panes-active-tests.swift: the record that gives a window the keys, its launch check, the front app's calls
    print(failures == 0 ? "all \(passed) checks passed" : "\(failures) of \(passed + failures) checks failed", String(format: "(%.2f s)", Date().timeIntervalSince(started)))
    exit(failures == 0 ? 0 : 1)
  }

  static func linkMessages() {
    if case .hello(let h)? = LinkMessage.decode(#"{"k":"hello","v":2,"epoch":"e1","profile":"P-1","browser":"safari","origin":"safari-web-extension://A","since":1761800000000,"ext":"2.0","owner":true,"instanceId":"i"}"#) {
      check("hello", h.epoch == "e1" && h.profile == "P-1" && h.browser == "safari" && h.key == "safari:P-1" && h.origin == "safari-web-extension://A" && h.since == 1761800000000 && h.ext == "2.0" && h.owner && h.instanceId == "i" && h.pid == nil)
    } else { check("hello decodes", false) }
    if case .hello(let h)? = LinkMessage.decode(#"{"k":"hello","v":2,"epoch":"e1","profile":"p","browser":"chrome","pid":4321}"#) { check("hello: not the owner unless it says so; a pid", !h.owner && h.pid == 4321) } else { check("bare hello decodes", false) }
    func letIn(_ said: String) -> Bool?? { if case .hello(let h)? = LinkMessage.decode(#"{"k":"hello","v":2,"epoch":"e1","profile":"p","browser":"chrome""# + said + "}") { h.privateAccess } else { nil } }
    check("hello: whether it's let into its browser's private windows, or not said", letIn(#","privateAccess":true"#) == .some(true) && letIn(#","privateAccess":false"#) == .some(false) && letIn("") == .some(nil))
    check("hello of version 1 (the native panel's): not one", LinkMessage.decode(#"{"k":"hello","v":1,"epoch":"e1","owner":true,"profile":"p","browser":"safari"}"#) == nil)
    check("hello with no profile: not one", LinkMessage.decode(#"{"k":"hello","v":2,"epoch":"e1","browser":"safari"}"#) == nil)
    check("hello with a profile that isn't a plain id: not one", LinkMessage.decode(#"{"k":"hello","v":2,"epoch":"e1","browser":"safari","profile":"a/b"}"#) == nil)
    check("hello from a browser not known: not one", LinkMessage.decode(#"{"k":"hello","v":2,"epoch":"e1","browser":"lynx","profile":"p"}"#) == nil)
    check("not JSON", LinkMessage.decode("{k:") == nil)
    check("no kind", LinkMessage.decode(#"{"epoch":"e"}"#) == nil)
    check("a snapshot needs its epoch", LinkMessage.decode(#"{"k":"snapshot","seq":1,"state":{}}"#) == nil)
    check("a seq that isn't a whole number: not one", LinkMessage.decode(#"{"k":"windows","epoch":"e","seq":1.5,"list":[]}"#) == nil)
    // (A snapshot, a delta and a window list are applied by the core as it reads them: stateMessages; the reads here.)
    let snapshot = LinkMessage.read(#"{"k":"snapshot","epoch":"e","seq":1,"state":{"spaces":[{"id":"a"}]},"windows":[{"windowId":3,"focused":true}]}"#)
    check("snapshot", snapshot?["epoch"] as? String == "e" && int(snapshot?["seq"]) == 1 && same((snapshot?["state"] as? JSONObject)?["spaces"], [["id": "a"]])
          && ((snapshot?["windows"] as? [JSONObject])?.first?["windowId"] as? Int) == 3)
    let delta = LinkMessage.read(#"{"k":"delta","epoch":"e","seq":2,"changes":{"pins":{"newValue":[]},"folders":{}},"favicons":{"set":{"https://a.example":{"icon":"data:x"}},"del":["https://b.example"]}}"#)
    let changes = delta?["changes"] as? JSONObject
    check("delta: a key's new value, a key removed (no newValue)", int(delta?["seq"]) == 2 && same((changes?["pins"] as? JSONObject)?["newValue"], [Any]())
          && (changes?["folders"] as? JSONObject)?["newValue"] == nil)
    let favicons = delta?["favicons"] as? JSONObject
    check("delta: site icons as a diff", favicons?["del"] as? [String] == ["https://b.example"] && same((favicons?["set"] as? JSONObject)?["https://a.example"], ["icon": "data:x"]))
    let windows = LinkMessage.read(#"{"k":"windows","epoch":"e","seq":3,"list":[{"windowId":1},{"windowId":2}]}"#)
    check("windows", int(windows?["seq"]) == 3 && (windows?["list"] as? [Any])?.count == 2)
    if case .push(_, let windowId, let msg)? = LinkMessage.decode(#"{"k":"push","epoch":"e","windowId":4,"msg":{"type":"switching","tabId":5}}"#) {
      check("push for a window", windowId == 4 && msg["type"] as? String == "switching")
    } else { check("push decodes", false) }
    // (A theme's pieces are put together by the core, per link, and come whole: link_hub.rs, chunks.rs.)
    check("a chunk past its parts: not one", LinkMessage.decode(#"{"k":"theme","epoch":"e","id":"a","transfer":"\#(String(repeating: "a", count: 64))","part":3,"parts":3,"size":1,"data":""}"#) == nil)
    if case .hello(let h)? = LinkMessage.decode(#"{"k":"hello","v":2,"epoch":"e1","profile":"p","browser":"safari","owner":1}"#) { check("hello: owner 1 is true, as Swift read it", h.owner) } else { check("hello with owner 1 decodes", false) }
    if case .push(_, let windowId, let msg)? = LinkMessage.decode(#"{"k":"push","epoch":"e","msg":{"type":"parkedActivity","why":"hover"}}"#) {
      check("a malformed parkedActivity: a plain push, as it came", windowId == nil && msg["why"] as? String == "hover")
    } else { check("a malformed parkedActivity decodes", false) }
    if case .reply(let id, let body)? = LinkMessage.decode(#"{"k":"reply","id":7,"ok":false,"error":"x","stale":true}"#) {
      check("reply: its id, the answer without k and id", id == 7 && body["ok"] as? Bool == false && body["stale"] as? Bool == true && body["k"] == nil && body["id"] == nil)
    } else { check("reply decodes", false) }
    if case .tock? = LinkMessage.decode(#"{"k":"tock","at":1}"#) { check("tock", true) } else { check("tock decodes", false) }
    // The link's words shared with the core's and the copy's tests (tests/fixtures/link-protocol.json), as the core reads
    // them for this side (an ack and a numbered tock are the core's link's own: never passed on as anything to act on).
    if let path = ProcessInfo.processInfo.environment["MARGIN_LINK_VECTORS"], let data = FileManager.default.contents(atPath: path),
       let vectors = (try? JSONSerialization.jsonObject(with: data)) as? JSONObject, let copy = vectors["copy"] as? [JSONObject], !copy.isEmpty {
      for c in copy {
        let read = (c["text"] as? JSONObject).flatMap { jsonString($0) }.flatMap { LinkMessage.read($0) }
        check("link vector: \(c["about"] as? String ?? "?")", same(read, c["reads"] is NSNull ? nil : c["reads"]), "\(String(describing: read))")
      }
    } else { check("the link vectors read (MARGIN_LINK_VECTORS)", false) }
    if case .tock? = LinkMessage.decode(#"{"k":"tock","at":1,"seq":3}"#) { check("a numbered tock: a tock", true) } else { check("a numbered tock decodes", false) }
    if case .bye(let why)? = LinkMessage.decode(#"{"k":"bye","why":"turned off"}"#) { check("bye", why == "turned off") } else { check("bye decodes", false) }
    if case .other(let k)? = LinkMessage.decode(#"{"k":"later"}"#) { check("a kind not known: other", k == "later") } else { check("unknown kind decodes", false) }
    if case .keys(let epoch, let bindings)? = LinkMessage.decode(#"{"k":"keys","epoch":"e","bindings":{"next-tab":["Alt+Meta+ArrowDown","Ctrl+Meta+ArrowDown",3],"palette":["Meta+KeyT"],"odd":"x"}}"#) {
      check("keys: each command's combinations (strings only)", epoch == "e" && bindings["next-tab"] == ["Alt+Meta+ArrowDown", "Ctrl+Meta+ArrowDown"] && bindings["palette"] == ["Meta+KeyT"] && bindings["odd"] == nil)
    } else { check("keys decodes", false) }
    check("keys need their epoch", LinkMessage.decode(#"{"k":"keys","bindings":{}}"#) == nil)
  }

  static func appMessages() {
    // (The link's own, welcome, tick, req and bye, and the theme's pieces: the core's tests.)
    let drawn = object(AppMessage.drawn(epoch: "e", windowId: 7, on: false).encode())
    check("drawn: the window and whether it's drawn", drawn?["k"] as? String == "drawn" && drawn?["epoch"] as? String == "e" && drawn?["windowId"] as? Int == 7 && drawn?["on"] as? Bool == false
          && (drawn?["at"] as? Double ?? 0) > 1.7e12)
    check("resync", object(AppMessage.resync(epoch: "e").encode())?["epoch"] as? String == "e")
    let big = String(repeating: "x", count: LinkProtocol.maxAppMessage)
    check("nothing over 1 MB goes from the app", AppMessage.resync(epoch: big).encode() == nil)
    let almost = String(repeating: "x", count: LinkProtocol.maxAppMessage - 200)
    check("just under 1 MB goes", AppMessage.resync(epoch: almost).encode() != nil)
  }

  // What the core says a state message did (link_hub.rs StateApplied, as ffi/link.rs writes it), read for the app; the
  // mirror's rules themselves (epochs, numbers, gaps, icons, values) are the core's tests: mirror.rs, link_hub.rs.
  static func stateMessages() {
    let applied = LinkMessage.State(core: ["do": "state", "kind": "delta", "epoch": "e1", "seq": 2, "outcome": "applied", "keys": ["openTabs", "spaces"], "hasState": true, "resyncing": false])
    check("state: a delta applied, its keys", applied?.kind == .delta && applied?.outcome == .applied && applied?.seq == 2 && applied?.keys == ["openTabs", "spaces"]
          && applied?.windows == nil && applied?.hasState == true && applied?.resyncing == false)
    let gap = LinkMessage.State(core: ["kind": "windows", "epoch": "e1", "seq": 5, "outcome": "gap", "expected": 4, "got": 5, "keys": [], "hasState": true, "resyncing": true])
    check("state: a gap, what was next and what came", gap?.outcome == .gap(expected: 4, got: 5) && gap?.resyncing == true)
    check("state: not a kind known: none", LinkMessage.State(core: ["kind": "later", "outcome": "applied"]) == nil)
    let m = StateMirror { key in key == "spaces" ? Data(#"[{"id":"a"}]"#.utf8) : key == "n" ? Data("3".utf8) : nil }
    check("mirror: nothing before the core says so", !m.hasState && !m.isResyncing && m.windows.isEmpty)
    m.applied(LinkMessage.State(core: ["kind": "snapshot", "epoch": "e1", "seq": 1, "outcome": "applied", "keys": ["spaces"], "windows": [["windowId": 1]], "hasState": true, "resyncing": false])!)
    check("mirror: a snapshot: its state and windows", m.hasState && !m.isResyncing && m.windows.count == 1)
    m.applied(gap!)
    check("mirror: a gap: resyncing, the windows as they were", m.isResyncing && m.windows.count == 1)
    check("mirror: values read from the core's text (a fragment too)", same(m.value("spaces"), [["id": "a"]]) && int(m.value("n")) == 3 && m.value("none") == nil)
  }

  static func linkUp() {
    // A copy's hello naming a browser process no connector named: trusted, logged once at link up.
    let chrome = { (pid: Int?) in LinkMessage.Hello(epoch: "c1", profile: "p-b", browser: "chrome", ext: nil, owner: true, instanceId: nil, origin: nil, since: nil, pid: pid) }
    check("link up: a process no connector named is logged, in margin-core's words",
          Shell.unheardPid("chrome:p-b", chrome(777), heard: { $0 == 42 }) == "chrome:p-b: its hello says browser process 777, which no connector has named: trusted, as on the Mac")
    check("link up: a process a connector named, none said, or Safari's: nothing", Shell.unheardPid("chrome:p-b", chrome(42), heard: { $0 == 42 }) == nil
          && Shell.unheardPid("chrome:p-b", chrome(nil), heard: { _ in false }) == nil && Shell.unheardPid("safari:P1", hello, heard: { _ in false }) == nil)
  }

  static func layouts() {
    let g: JSONObject = ["insets": ["left": 260.3, "top": 8, "right": 8, "bottom": 8.26], "radius": 6.25, "radii": [6.25, 6.25, 6.25, 6.25], "container": ["width": 1280, "height": 800], "mode": "fullscreen", "outer": [:]]
    guard let l = PageLayout(geometry: g) else { return check("a layout report", false) }
    check("a layout report", l.left == 260.3 && l.bottom == 8.26 && l.width == 1280 && l.radius == 6.25 && l.mode == "fullscreen")
    var hostedGeometry = g
    hostedGeometry["pageHosted"] = true
    check("a layout report: measured hosting (pageHosted), or not (the launcher's)", !l.hosted && PageLayout(geometry: hostedGeometry)?.hosted == true)
    check("not a report: no insets", PageLayout(geometry: ["container": ["width": 1, "height": 1]]) == nil)
    check("not a report: no size", PageLayout(geometry: ["insets": ["left": 0, "top": 0, "right": 0, "bottom": 0], "container": ["width": 0, "height": 10]]) == nil)
    check("not a report: a number that's a boolean", PageLayout(geometry: ["insets": ["left": true, "top": 0, "right": 0, "bottom": 0], "container": ["width": 10, "height": 10]]) == nil)
  }

  static func passThrough() {
    check("a remade drag keeps its target with an empty button mask until release",
          PointerWatch.held(.leftMouseDragged, buttons: 0) && PointerWatch.held(.rightMouseDragged, buttons: 0)
          && PointerWatch.held(.otherMouseDragged, buttons: 0) && !PointerWatch.held(.leftMouseUp, buttons: 0)
          && PointerWatch.held(.leftMouseUp, buttons: 2) && !PointerWatch.held(.mouseMoved, buttons: 0))
    let frame = CGRect(x: 100, y: 50, width: 1280, height: 800)
    let layout = PageLayout(left: 260, top: 8, right: 8, bottom: 8, radius: 10, radii: [10, 10, 10, 10], width: 1280, height: 800, mode: "fullscreen")
    let slot = PassThrough.slot(in: frame, layout: layout)
    check("the slot from the insets, in screen points", slot.rect == CGRect(x: 360, y: 58, width: 1012, height: 784), "\(slot.rect)")
    check("over the page: the page's", PassThrough.pageGets(CGPoint(x: 800, y: 400), slot))
    check("over the sidebar: Margin's", !PassThrough.pageGets(CGPoint(x: 200, y: 400), slot))
    check("on the frame above the page: Margin's", !PassThrough.pageGets(CGPoint(x: 800, y: 54), slot))
    check("just inside the slot's corner: Margin's (rounded)", !PassThrough.pageGets(CGPoint(x: 361, y: 59), slot))
    check("inside the rounding: the page's", PassThrough.pageGets(CGPoint(x: 364, y: 62), slot))
    check("along an edge, past the corner: the page's", PassThrough.pageGets(CGPoint(x: 361, y: 400), slot))
    check("no slot reported: Margin's everywhere", !PassThrough.pageGets(CGPoint(x: 800, y: 400), nil))
    let palette = PassThrough.slot(in: frame, layout: layout, hits: [CGRect(x: 400, y: 100, width: 480, height: 300)])
    check("over the palette (drawn over the page): Margin's", !PassThrough.pageGets(CGPoint(x: 600, y: 200), palette))
    check("beside the palette: the page's", PassThrough.pageGets(CGPoint(x: 1200, y: 600), palette))
    var all = slot
    all.captureAll = true
    check("too much over the page to list: Margin's everywhere", !PassThrough.pageGets(CGPoint(x: 800, y: 400), all))
    // What the overlay's fill and its catcher take whatever the pointer-following says (CatchRegion): exactly what isn't the page's.
    let region = CatchRegion.of(frame: frame, slot: slot)
    let local = { (p: CGPoint) in CGPoint(x: p.x - frame.minX, y: p.y - frame.minY) }
    let probes = [CGPoint(x: 800, y: 400), CGPoint(x: 200, y: 400), CGPoint(x: 800, y: 54), CGPoint(x: 361, y: 59), CGPoint(x: 364, y: 62), CGPoint(x: 361, y: 400), CGPoint(x: 1300, y: 845)]
    check("caught: the sidebar and the frame, never the page (the same as the pointer-following's answer)", !region.all
          && probes.allSatisfy { region.contains(local($0), in: frame.size) == !PassThrough.pageGets($0, slot) }
          && region.contains(local(CGPoint(x: 200, y: 400)), in: frame.size) && !region.contains(local(CGPoint(x: 800, y: 400)), in: frame.size), "\(region)")
    let paletteRegion = CatchRegion.of(frame: frame, slot: palette)
    check("caught: the palette drawn over the page too", paletteRegion.contains(local(CGPoint(x: 600, y: 200)), in: frame.size) && !paletteRegion.contains(local(CGPoint(x: 1200, y: 600)), in: frame.size))
    check("caught: everything before the page says where the slot is, or when it asks for the whole window", CatchRegion.of(frame: frame, slot: nil).all && CatchRegion.of(frame: frame, slot: all).all)
    check("caught: nothing outside the overlay", !region.contains(CGPoint(x: -1, y: 10), in: frame.size))
    // Drawn: each point once at alpha 0.01, where boxes overlap (a box over the page within another, partly over the
    // frame) as where one is (2026-11-20: laid over each other, a space swipe's boxes made a grey band over the page).
    let view = CatchView(frame: CGRect(x: 0, y: 0, width: 200, height: 100))
    view.region = CatchRegion(all: false, hole: CGRect(x: 50, y: 0, width: 150, height: 100), radius: 0,
                              hits: [CGRect(x: 40, y: 10, width: 60, height: 60), CGRect(x: 45, y: 20, width: 40, height: 20), CGRect(x: 60, y: 30, width: 80, height: 30)])
    // (Its own shape layer's path, never a bitmap of Margin's: perf/catch-layer.)
    view.display()
    let shape = view.layer as? CAShapeLayer
    let filled = { (x: CGFloat, y: CGFloat) -> Bool in
      guard let shape, let path = shape.path else { return false }
      let p = shape.isGeometryFlipped ? CGPoint(x: x, y: y) : CGPoint(x: x, y: view.bounds.height - y)
      return path.contains(p, using: shape.fillRule == .evenOdd ? .evenOdd : .winding)
    }
    check("caught, drawn: a shape layer with no bitmap (\(type(of: view.layer)), contents \(view.layer?.contents == nil ? "none" : "a bitmap"))", shape != nil && shape?.contents == nil)
    check("caught, drawn: the frame filled at alpha 0.01, once (one fill, nothing laid over)", filled(20, 50) && abs((shape?.fillColor?.alpha ?? 0) - 0.01) < 0.0001 && (shape?.sublayers ?? []).isEmpty)
    check("caught, drawn: one box over the page, two, three, and over the frame: filled", [(90, 15), (70, 35), (65, 35), (47, 25), (120, 45)].allSatisfy { filled(CGFloat($0.0), CGFloat($0.1)) })
    check("caught, drawn: the page left clear", !filled(170, 80) && !filled(120, 80))
    view.region = CatchRegion(all: false, hole: CGRect(x: 50, y: 10, width: 140, height: 80), radius: 12)
    check("caught, drawn: a rounded hole's corner caught, its inside clear", filled(52, 12) && !filled(60, 20) && !filled(120, 50) && filled(20, 50))
    view.region = CatchRegion(all: false, hole: CGRect(x: 50, y: 0, width: 150, height: 100), holes: [CGRect(x: 50, y: 0, width: 70, height: 100), CGRect(x: 125, y: 0, width: 75, height: 100)])
    check("caught, drawn: several holes cut out, the gap between them caught", !filled(80, 50) && !filled(160, 50) && filled(122, 50))
    view.region = CatchRegion(all: true, hole: nil)
    check("caught, drawn: all of it", filled(120, 80) && filled(1, 1))
    view.setFrameSize(NSSize(width: 400, height: 100))
    check("caught, drawn: its path follows its size", filled(350, 50))
  }

  // The tests' list of what was pushed keeps a large push's head only (2026-12-06, the memory pass: 27 whole states of
  // 168 kB each, 4.9 MB of Margin's own memory, were kept for the tests): a small one whole, as the tests read it.
  static func pushedNotes() {
    let toast = #"{"type":"toast","text":"Not enough room"}"#
    check("pushed: a small push kept whole", MarginWindowController.pushedNote(toast) == toast)
    let state = #"{"seq":"712","type":"state","state":{"spaces":["# + String(repeating: #"{"id":"s","name":"a space"},"#, count: 6000) + "{}]}}"
    let note = MarginWindowController.pushedNote(state)
    check("pushed: a large push kept as its head, its type and size said (\(note.utf8.count) bytes of \(state.utf8.count))",
          note.utf8.count <= 400 && note.contains(#""type":"state""#) && note.contains("\(state.utf8.count) bytes"), note)
    check("pushed: a push at the limit kept whole", MarginWindowController.pushedNote(String(repeating: "a", count: 4096)).count == 4096)
  }

  // Locked, or the displays asleep: the shell's regular look comes seldom (Shell `nextLook`), and at once again after.
  static func screenAway() {
    var away = ScreenAway()
    var locked = true, dark = true
    let still = (locked: { locked }, dark: { dark })
    check("screen: seen until it's said to be locked or asleep", !away.isAway(at: 0, still: still))
    away.heard("screen locked", at: 10)
    away.heard("screen sleep", at: 11)
    away.heard("screen wake", at: 20)
    check("screen: awake again but still locked: away", away.isAway(at: 100, still: still))
    away.heard("app activated", at: 101)
    check("screen: another app's coming in front says nothing of it", away.isAway(at: 101, still: still))
    away.heard("screen unlocked", at: 102)
    check("screen: unlocked: seen", !away.isAway(at: 102, still: still))
    away.heard("screen sleep", at: 200)
    dark = false
    check("screen: asleep is taken as said for a moment", away.isAway(at: 203, still: still))
    check("screen: its waking never said: asked of macOS, and seen", !away.isAway(at: 206, still: still) && !away.isAway(at: 207, still: still))
    away.heard("screen locked", at: 300)
    locked = false
    check("screen: its unlocking never said: the same", away.isAway(at: 303, still: still) && !away.isAway(at: 306, still: still))
    check("screen: nobody there: a look every 30 s, not at 1.5; seen: as it was; nothing hosted or linked: none either way",
          Shell.nextLook(1.5, unseen: true) == 30 && Shell.nextLook(1.5, unseen: false) == 1.5 && Shell.nextLook(nil, unseen: true) == nil && Shell.nextLook(60, unseen: true) == 60)
  }

  static func shortcuts() {
    check("⌃⌘↓", Combo.parse("Ctrl+Meta+ArrowDown") == Combo(keyCode: 125, modifiers: UInt32(0x1000 | 0x0100)))
    check("⌘T", Combo.parse("Meta+KeyT")?.keyCode == 17)
    check("no modifier: not one", Combo.parse("KeyT") == nil && Combo.parse("Shift+KeyT") == nil)
    check("a key not known: not one", Combo.parse("Meta+Banana") == nil)
    check("a modifier twice: not one", Combo.parse("Meta+Meta+KeyT") == nil)
    check("its name", Combo.parse("Ctrl+Meta+ArrowRight")?.description == "⌃⌘ArrowRight")
    let defaultCount = AppCommand.allCases.count
    check("default keys cover every command (⌘N a new Margin window, docs/BROWSER-WINDOWS.md §5)", ShortcutSet.bindings.count == defaultCount && ShortcutSet.bindings[Combo.parse("Meta+KeyN")!] == .newWindow && Set(ShortcutSet.bindings.values) == Set(AppCommand.allCases))
    let fromCopy = ShortcutSet.bindings(from: ["next-tab": ["Alt+Meta+ArrowDown", "Ctrl+Meta+ArrowDown"], "toggle-sidebar": ["Alt+KeyK"], "palette": [], "prev-space": ["Banana"]])
    check("the copy's keys: both of a command's combinations", fromCopy[Combo.parse("Alt+Meta+ArrowDown")!] == .nextTab && fromCopy[Combo.parse("Ctrl+Meta+ArrowDown")!] == .nextTab)
    check("the copy's keys: the sidebar's own", fromCopy[Combo.parse("Alt+KeyK")!] == .toggleSidebar && fromCopy[Combo.parse("Alt+KeyS")!] == nil)
    check("the copy's keys: the palette is always ⌘T", fromCopy[Combo.parse("Meta+KeyT")!] == .palette)
    check("the copy's keys: a command not named keeps its default", fromCopy[Combo.parse("Alt+Meta+ArrowUp")!] == .prevTab)
    check("the copy's keys: a combination that isn't one: none for it", !fromCopy.values.contains(.prevSpace))
    check("the copy's keys: one combination, one command", ShortcutSet.bindings(from: ["next-tab": ["Meta+KeyT"]])[Combo.parse("Meta+KeyT")!] == .nextTab)
    let ownKeys = ShortcutSet.bindings(from: ["toggle-pin": [], "item-1": ["Alt+Meta+Digit1"], "space-2": []])
    check("the copy's keys: one of Margin.app's own turned off ([]) has none", !ownKeys.values.contains(.togglePin) && ownKeys[Combo.parse("Meta+KeyD")!] == nil && !ownKeys.values.contains(.space2))
    check("the copy's keys: a numbered one moved", ownKeys[Combo.parse("Alt+Meta+Digit1")!] == .item1 && ownKeys[Combo.parse("Meta+Digit1")!] == nil && ownKeys[Combo.parse("Meta+Digit2")!] == .item2)
    // Which keys are held: a hosted native app keeps ⌘L, ⌘D and ⌘1–9; a browser (Safari's window,
    // Chrome's or Edge's, any channel) gives Margin the browser ones; a number with nothing behind it isn't held.
    let browsers: Set<String> = ["com.apple.Safari", "com.google.Chrome", "com.microsoft.edgemac"]
    check("a browser host: Safari's window, Chrome, Chrome Beta, Edge", ShortcutSet.hostIsBrowser(target: .safariWindow(nil), safariWindow: nil, bundles: browsers)
          && ShortcutSet.hostIsBrowser(target: .app("com.google.Chrome"), safariWindow: nil, bundles: browsers)
          && ShortcutSet.hostIsBrowser(target: .app("com.google.Chrome.beta"), safariWindow: nil, bundles: browsers)
          && ShortcutSet.hostIsBrowser(target: .app("com.microsoft.edgemac"), safariWindow: nil, bundles: browsers))
    check("not a browser host: Notes, Terminal", !ShortcutSet.hostIsBrowser(target: .app("com.apple.Notes"), safariWindow: nil, bundles: browsers)
          && !ShortcutSet.hostIsBrowser(target: .app("com.apple.Terminal"), safariWindow: nil, bundles: browsers))
    let allKeys = ShortcutSet.bindings
    let heldNative = ShortcutSet.held(allKeys, marginInFront: false, browser: false, spaces: 3, items: 5)
    check("a native app in front: its ⌘L, ⌘D and ⌘1 stay its own", heldNative[Combo.parse("Meta+KeyL")!] == nil && heldNative[Combo.parse("Meta+KeyD")!] == nil
          && heldNative[Combo.parse("Meta+Digit1")!] == nil)
    check("a native app in front: the sidebar's key brings it out over it", heldNative[Combo.parse("Alt+KeyS")!] == .toggleSidebar)
    check("a native app in front: Margin's space keys and Add Split still Margin's (up to its spaces)", heldNative[Combo.parse("Ctrl+Digit3")!] == .space3 && heldNative[Combo.parse("Ctrl+Digit4")!] == nil
          && heldNative[Combo.parse("Ctrl+Shift+Equal")!] == .addSplit && heldNative[Combo.parse("Alt+Meta+KeyN")!] == .littleArc)
    let heldChrome = ShortcutSet.held(allKeys, marginInFront: false, browser: true, spaces: 3, items: 5)
    check("a browser in front: ⌘D, ⌘L and ⌘1–5 Margin's, ⌘6–9 the browser's", heldChrome[Combo.parse("Meta+KeyD")!] == .togglePin && heldChrome[Combo.parse("Meta+KeyL")!] == .focusAddress
          && heldChrome[Combo.parse("Meta+Digit5")!] == .item5 && heldChrome[Combo.parse("Meta+Digit6")!] == nil)
    check("a browser in front: the sidebar's key is Margin's", heldChrome[Combo.parse("Alt+KeyS")!] == .toggleSidebar)
    let heldOwn = ShortcutSet.held(allKeys, marginInFront: true, browser: false, spaces: nil, items: nil)
    check("Margin in front, counts not said yet: every key held", heldOwn.count == allKeys.count)
    check("Margin in front, no rows: no ⌘digit held", ShortcutSet.held(allKeys, marginInFront: true, browser: false, spaces: 1, items: 0).values.allSatisfy { $0.itemNumber == nil && ($0.spaceNumber ?? 1) <= 1 })
    check("keys Settings can record: punctuation and F keys", Combo.parse("Alt+Comma") != nil && Combo.parse("Ctrl+F5") != nil && Combo.parse("Meta+Backquote") != nil)
    // The core's Mac key codes against Carbon's own constants, every key Margin's keys can be (the table the Swift
    // side kept before the rules moved to margin-core).
    let carbonCodes: [String: Int] = [
        "ArrowDown": kVK_DownArrow, "ArrowUp": kVK_UpArrow, "ArrowLeft": kVK_LeftArrow, "ArrowRight": kVK_RightArrow,
        "KeyA": kVK_ANSI_A, "KeyB": kVK_ANSI_B, "KeyC": kVK_ANSI_C, "KeyD": kVK_ANSI_D, "KeyE": kVK_ANSI_E, "KeyF": kVK_ANSI_F,
        "KeyG": kVK_ANSI_G, "KeyH": kVK_ANSI_H, "KeyI": kVK_ANSI_I, "KeyJ": kVK_ANSI_J, "KeyK": kVK_ANSI_K, "KeyL": kVK_ANSI_L,
        "KeyM": kVK_ANSI_M, "KeyN": kVK_ANSI_N, "KeyO": kVK_ANSI_O, "KeyP": kVK_ANSI_P, "KeyQ": kVK_ANSI_Q, "KeyR": kVK_ANSI_R,
        "KeyS": kVK_ANSI_S, "KeyT": kVK_ANSI_T, "KeyU": kVK_ANSI_U, "KeyV": kVK_ANSI_V, "KeyW": kVK_ANSI_W, "KeyX": kVK_ANSI_X,
        "KeyY": kVK_ANSI_Y, "KeyZ": kVK_ANSI_Z, "Space": kVK_Space, "F19": kVK_F19,
        "Digit0": kVK_ANSI_0, "Digit1": kVK_ANSI_1, "Digit2": kVK_ANSI_2, "Digit3": kVK_ANSI_3, "Digit4": kVK_ANSI_4,
        "Digit5": kVK_ANSI_5, "Digit6": kVK_ANSI_6, "Digit7": kVK_ANSI_7, "Digit8": kVK_ANSI_8, "Digit9": kVK_ANSI_9,
        "Enter": kVK_Return, "Backquote": kVK_ANSI_Grave, "Minus": kVK_ANSI_Minus, "Equal": kVK_ANSI_Equal,
        "BracketLeft": kVK_ANSI_LeftBracket, "BracketRight": kVK_ANSI_RightBracket, "Backslash": kVK_ANSI_Backslash,
        "Semicolon": kVK_ANSI_Semicolon, "Quote": kVK_ANSI_Quote, "Comma": kVK_ANSI_Comma, "Period": kVK_ANSI_Period, "Slash": kVK_ANSI_Slash,
        "F1": kVK_F1, "F2": kVK_F2, "F3": kVK_F3, "F4": kVK_F4, "F5": kVK_F5, "F6": kVK_F6,
        "F7": kVK_F7, "F8": kVK_F8, "F9": kVK_F9, "F10": kVK_F10, "F11": kVK_F11, "F12": kVK_F12,
    ]
    let wrongCodes = carbonCodes.filter { Combo.parse("Meta+\($0.key)")?.keyCode != UInt32($0.value) }.map(\.key).sorted()
    check("margin-core's Mac key codes are Carbon's, all 66 keys", carbonCodes.count == 66 && wrongCodes.isEmpty, "\(wrongCodes)")
    check("margin-core's modifier bits are Carbon's", Combo.parse("Ctrl+Alt+Shift+Meta+KeyA")?.modifiers == UInt32(cmdKey | controlKey | optionKey | shiftKey)
          && Combo.parse("Ctrl+KeyA")?.modifiers == UInt32(controlKey) && Combo.parse("Alt+KeyA")?.modifiers == UInt32(optionKey))
    // Hosting: Margin itself, or an app it hosts with a Margin window on the current Space.
    check("hosted gate: Margin in front with a window", ShortcutSet.hostedActive(frontPid: 1, ownPid: 1, hostedPids: [], marginWindowOpen: true, marginOnCurrentSpace: false))
    check("hosted gate: a hosted app in front, Margin's window on the current Space", ShortcutSet.hostedActive(frontPid: 20, ownPid: 1, hostedPids: [20, 21], marginWindowOpen: true, marginOnCurrentSpace: true))
    check("hosted gate: a hosted app in front, Margin's window on another Space: let go", !ShortcutSet.hostedActive(frontPid: 20, ownPid: 1, hostedPids: [20], marginWindowOpen: true, marginOnCurrentSpace: false))
    check("hosted gate: an app Margin doesn't host: let go", !ShortcutSet.hostedActive(frontPid: 30, ownPid: 1, hostedPids: [20], marginWindowOpen: true, marginOnCurrentSpace: true))
    check("hosted gate: no Margin window open, or no app in front: let go", !ShortcutSet.hostedActive(frontPid: 1, ownPid: 1, hostedPids: [], marginWindowOpen: false, marginOnCurrentSpace: true)
          && !ShortcutSet.hostedActive(frontPid: nil, ownPid: 1, hostedPids: [20], marginWindowOpen: true, marginOnCurrentSpace: true))
    let fake = FakeRegistrar()
    let keys = AppShortcuts(registrar: fake)
    var ran: [AppCommand] = []
    keys.onCommand = { command, _ in ran.append(command) }
    check("not held at first", fake.held.isEmpty && !keys.isActive)
    keys.set(active: true)
    check("held while active", fake.held.count == defaultCount && keys.isActive)
    keys.set(active: true)
    check("not registered twice", fake.registrations == defaultCount)
    let nextTab = fake.held.first { $0.value == Combo.parse("Alt+Meta+ArrowDown") }!.key
    fake.onHit?(nextTab)
    check("a key: its command", ran == [.nextTab])
    keys.set(active: false)
    check("let go", fake.held.isEmpty && !keys.isActive)
    fake.onHit?(nextTab)
    check("a stray hit after letting go: nothing", ran == [.nextTab])
    fake.taken = [Combo.parse("Meta+KeyT")!]
    keys.set(active: true)
    check("one another app holds: the rest still Margin's", fake.held.count == defaultCount - 1 && keys.unavailable == [Combo.parse("Meta+KeyT")!])
    fake.taken = []
    keys.rebind(fromCopy)
    check("new keys while held: the new ones held at once", keys.isActive && Set(fake.held.values) == Set(fromCopy.keys) && fake.held.count == fromCopy.count)
    let toggle = fake.held.first { $0.value == Combo.parse("Alt+KeyK") }!.key
    ran = []
    fake.onHit?(toggle)
    check("a new key: its command", ran == [.toggleSidebar])
    let before = fake.registrations
    keys.rebind(fromCopy)
    check("the same keys again: nothing registered again", fake.registrations == before)
    keys.set(active: false)
    check("let go after a rebind: none held", fake.held.isEmpty)

    func reloadEvent(_ characters: String, _ modifiers: NSEvent.ModifierFlags, type: NSEvent.EventType = .keyDown) -> NSEvent {
        NSEvent.keyEvent(with: type, location: .zero, modifierFlags: modifiers, timestamp: 0, windowNumber: 0,
                        context: nil, characters: characters, charactersIgnoringModifiers: characters, isARepeat: false, keyCode: 15)!
    }
    check("focused layout reload: plain ⌘R, including Caps Lock", OverlayWebView.isBrowserReload(reloadEvent("r", .command))
          && OverlayWebView.isBrowserReload(reloadEvent("R", [.command, .capsLock])))
    check("focused layout reload: typing and other modifier combinations stay untouched",
          !OverlayWebView.isBrowserReload(reloadEvent("r", []))
          && !OverlayWebView.isBrowserReload(reloadEvent("r", [.command, .shift]))
          && !OverlayWebView.isBrowserReload(reloadEvent("r", [.command, .option]))
          && !OverlayWebView.isBrowserReload(reloadEvent("r", [.command, .control]))
          && !OverlayWebView.isBrowserReload(reloadEvent("l", .command))
          && !OverlayWebView.isBrowserReload(reloadEvent("r", .command, type: .keyUp)))
    // The engine's own menu over Margin's pages (Reload over the sidebar's empty part, 2026-12-28): an editing one only.
    func pageMenu(_ ids: [String?]) -> NSMenu {
        let menu = NSMenu()
        for id in ids { let item = NSMenuItem(title: id ?? "-", action: nil, keyEquivalent: ""); item.identifier = id.map { NSUserInterfaceItemIdentifier($0) }; menu.addItem(item) }
        return menu
    }
    check("the engine's menu: none over an empty place or a link, a field's and selected words' kept",
          !OverlayWebView.keepsMenu(pageMenu(["WKMenuItemIdentifierReload"]))
          && !OverlayWebView.keepsMenu(pageMenu(["WKMenuItemIdentifierOpenLink", "WKMenuItemIdentifierCopyLink", nil, "WKMenuItemIdentifierShareMenu"]))
          && OverlayWebView.keepsMenu(pageMenu(["WKMenuItemIdentifierPaste"])) && OverlayWebView.keepsMenu(pageMenu(["WKMenuItemIdentifierLookUp", nil, "WKMenuItemIdentifierCopy"]))
          && OverlayWebView.keepsMenu(pageMenu([nil, nil])))
    check("quit prompt: Return or Enter quits, Escape cancels, ⌘Q again quits, other keys nothing",
          QuitPrompt.choice(keyCode: 36, command: false) == .quit && QuitPrompt.choice(keyCode: 76, command: false) == .quit
          && QuitPrompt.choice(keyCode: 53, command: false) == .cancel && QuitPrompt.choice(keyCode: 12, command: true) == .quit
          && QuitPrompt.choice(keyCode: 12, command: false) == nil && QuitPrompt.choice(keyCode: 0, command: false) == nil)
    // When ⌘Q is Margin's first: it asks before quitting, isn't quitting, and Margin or an app it hosts is in front.
    func guards(asks: Bool = true, quitting: Bool = false, front: pid_t? = 20, hosted: Set<pid_t> = [20, 21], open: Bool = true, here: Bool = true) -> Bool {
        ShortcutSet.guardsQuit(asks: asks, quitting: quitting, frontPid: front, ownPid: 1, hostedPids: hosted, marginWindowOpen: open, marginOnCurrentSpace: here)
    }
    check("quit guard: held with an app Margin hosts in front (Margin's window on the current Space), and with Margin itself in front", guards() && guards(front: 1, hosted: []) && guards(front: 1, here: false))
    check("quit guard: an app Margin doesn't host in front: never held (⌘Q is that app's)", !guards(front: 30) && !guards(front: nil))
    check("quit guard: a hosted app's process in front on another Space (the person's own window of it): never held", !guards(here: false))
    check("quit guard: no Margin window open: never held", !guards(open: false) && !guards(front: 1, open: false))
    check("quit guard: asking off (after Always quit): still held with a hosted app in front (it quits Margin, never the hosted app alone), let go with Margin itself in front (its own Quit) and for an app Margin doesn't host",
          guards(asks: false) && !guards(asks: false, front: 1) && !guards(asks: false, front: 30) && !guards(asks: false, here: false))
    check("quit guard: Margin already quitting: let go", !guards(quitting: true))
    // What the prompt says: numbers and Margin's own words.
    check("quit prompt: what quitting closes, in numbers: tabs and apps", QuitSummary(tabs: 3, apps: 2, kept: 0).note
          == "Margin will close 3 open tabs and quit 2 apps it opened. Your tabs stay in their spaces, but unsaved work may be lost.", QuitSummary(tabs: 3, apps: 2, kept: 0).note)
    check("quit prompt: one of each, singular", QuitSummary(tabs: 1, apps: 1, kept: 0).note == "Margin will close 1 open tab and quit 1 app it opened. Your tabs stay in their spaces, but unsaved work may be lost."
          && QuitSummary(tabs: 1, apps: 0, kept: 0).note == "Margin will close 1 open tab. It stays in its space, but unsaved work may be lost."
          && QuitSummary(tabs: 0, apps: 1, kept: 0).note == "Margin will quit 1 app it opened. Unsaved work may be lost.")
    check("quit prompt: tabs only, apps only", QuitSummary(tabs: 4, apps: 0, kept: 0).note == "Margin will close 4 open tabs. They stay in their spaces, but unsaved work may be lost."
          && QuitSummary(tabs: 0, apps: 3, kept: 0).note == "Margin will quit 3 apps it opened. Unsaved work may be lost.")
    check("quit prompt: apps the person opened themselves stay open, said so", QuitSummary(tabs: 0, apps: 1, kept: 1).note == "Margin will quit 1 app it opened. Unsaved work may be lost. 1 app you opened yourself stays open."
          && QuitSummary(tabs: 0, apps: 0, kept: 2).note == "Nothing Margin opened is running. 2 apps you opened yourself stay open.")
    check("quit prompt: nothing hosted", QuitSummary().note == "Nothing Margin opened is running.")
    do {
        let prompt = QuitPrompt(note: QuitSummary(tabs: 3, apps: 2, kept: 1).note, harness: true)
        let view = prompt.view
        check("quit prompt: it asks about Margin, with what it closes below; three buttons", view?.title.stringValue == "Are you sure you want to quit Margin?"
              && view?.note.stringValue == QuitSummary(tabs: 3, apps: 2, kept: 1).note && view?.buttons.map(\.title) == ["Always quit", "Cancel", "Quit"])
        let short = QuitPrompt(note: "Nothing Margin opened is running.", harness: true)
        check("quit prompt: as tall as its note's lines need (a long one wraps, nothing cut off)", prompt.frame.height > short.frame.height && short.frame.height == 236
              && (view?.note.frame.height ?? 0) >= 30 && prompt.frame.width == QuitPrompt.width, "\(prompt.frame.size) \(short.frame.size) note \(String(describing: view?.note.frame))")
        check("quit prompt: above a hosted window and Margin's own window in front of it (its raised level), in a full-screen Space, joining the current Space, never in the window cycle",
              prompt.level == .modalPanel && prompt.level.rawValue > FrontMechanism.raised.rawValue && prompt.level.rawValue > NSWindow.Level.normal.rawValue
              && prompt.collectionBehavior.contains(.fullScreenAuxiliary) && prompt.collectionBehavior.contains(.moveToActiveSpace) && prompt.collectionBehavior.contains(.ignoresCycle)
              && !prompt.collectionBehavior.contains(.fullScreenPrimary) && prompt.styleMask.contains(.nonactivatingPanel) && prompt.canBecomeKey && !prompt.canBecomeMain)
        let files = NSOpenPanel()
        files.overMargin()
        let about = NSWindow(contentRect: NSRect(x: -20000, y: -20000, width: 200, height: 100), styleMask: [.titled], backing: .buffered, defer: true)
        about.isReleasedWhenClosed = false
        about.overMargin()
        check("the About window: above Margin's own too", about.level == files.level && about.collectionBehavior == files.collectionBehavior)
        check("file panel: above Margin's own window in front of a hosted one, on the Space shown (behind it, it opened unseen)",
              files.level.rawValue > FrontMechanism.raised.rawValue && files.collectionBehavior.isSuperset(of: [.fullScreenAuxiliary, .moveToActiveSpace]), "\(files.level.rawValue)")
        // (Margin's full-screen window: the display, top left 0,33.)
        let over = QuitPrompt.frame(over: CGRect(x: 0, y: 33, width: 1512, height: 949), size: CGSize(width: 460, height: 236))
        check("quit prompt: centred on Margin's window, a little above the middle", over == CGRect(x: 526, y: 350, width: 460, height: 236), "\(over)")
        // Light and dark: nothing forces an appearance; its colours are the appearance's it's drawn in.
        func white(_ c: NSColor, dark: Bool) -> CGFloat { QuitPromptStyle.resolved(c, dark: dark).usingColorSpace(.deviceGray)?.whiteComponent ?? -1 }
        check("quit prompt: follows light and dark: a light card with dark text in light, a dark card with light text in dark; no appearance forced",
              prompt.appearance == nil && view?.appearance == nil && white(QuitPromptStyle.card, dark: false) > 0.9 && white(QuitPromptStyle.card, dark: true) < 0.2
              && white(view?.title.textColor ?? .clear, dark: false) < 0.3 && white(view?.title.textColor ?? .clear, dark: true) > 0.7
              && white(view?.note.textColor ?? .clear, dark: false) < 0.5 && white(view?.note.textColor ?? .clear, dark: true) > 0.5,
              "card \(white(QuitPromptStyle.card, dark: false)) / \(white(QuitPromptStyle.card, dark: true)), title \(white(view?.title.textColor ?? .clear, dark: false)) / \(white(view?.title.textColor ?? .clear, dark: true))")
        var chose: [QuitChoice] = []
        prompt.onChoice = { chose.append($0) }
        prompt.show(over: CGRect(x: 0, y: 33, width: 1512, height: 949))
        check("quit prompt: a test's is up without being ordered in or taking the keys", prompt.isUp && !prompt.isVisible && !prompt.isKeyWindow)
        view?.buttons.first { $0.title == "Cancel" }?.press()
        view?.buttons.first { $0.title == "Quit" }?.press()
        check("quit prompt: one choice, once; then it's down", chose == [.cancel] && !prompt.isUp, "\(chose)")
        // Its keys taken by something else (another app's window, a Space swiped to): taken down as `left`, so nothing is
        // given back (2026-11-25: the hand-back brought Margin's Space back over the one swiped to).
        let other = QuitPrompt(note: "n", harness: true)
        var left: [QuitChoice] = []
        other.onChoice = { left.append($0) }
        other.show(over: CGRect(x: 0, y: 33, width: 1512, height: 949))
        other.resignKey()
        check("quit prompt: its keys taken by something else: `left` (cancelled, nothing given back), once", left == [.left] && !other.isUp, "\(left)")
    }
    // In a theme's look (OwnLook.swift): its colours, title bar, corners; the same words and buttons; nil: Margin's own.
    do {
        let shade: JSONObject = ["paper": "#c0c0c0", "ink": "#000000", "muted": "#303030", "line": "#808080", "surface": "#ffffff", "key": "#000080", "onKey": "#ffffff", "button": "#c0c0c0", "onButton": "#000000",
                                 "main": "#c0c0c0", "onMain": "#000000", "rim": "#000000", "buttonRim": "#000000", "bar": ["#000080", "#1084d0"], "onBar": "#ffffff", "hi": "#ffffff", "lo": "#808080"]
        var night = shade
        night["paper"] = "#333336"
        night["ink"] = "#ececee"
        let said: JSONObject = ["theme": "gray", "mode": NSNull(), "r": 0, "buttonR": 0, "rim": 1, "buttonRim": 0, "font": ["No Such Type", "Tahoma", "system-ui"], "light": shade, "dark": night]
        let look = OwnLook(said)
        check("a theme's look: read as its page said it; one colour that isn't one, or none: no look at all",
              look != nil && look?.hasBar == true && look?.stands == true && OwnLook(nil) == nil && OwnLook(["theme": "gray"]) == nil
              && OwnLook(said.merging(["light": shade.merging(["ink": "red"]) { $1 }]) { $1 }) == nil)
        check("a theme's look: its colours light and dark; its type the first of its families there is, else the system's",
              look.map { QuitPromptStyle.resolved($0["paper"], dark: true).redComponent < 0.3 && QuitPromptStyle.resolved($0["paper"], dark: false).redComponent > 0.7 } == true
              && look?.font(13).familyName == "Tahoma" && OwnLook(said.merging(["font": ["No Such Type"]]) { $1 })?.font(13) == NSFont.systemFont(ofSize: 13))
        // (Ubuntu's two files of its font, the one with the accented letters alone listed first; Go's regular and bold.)
        do {
            let themes = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../../../shared/ui/themes").standardized, had = OwnFonts.package
            defer { OwnFonts.package = had }
            func pack(_ theme: String, _ fonts: [(String, String, String)]) -> String? {
                let files = Dictionary(uniqueKeysWithValues: fonts.map { f in (f.1, (try? Data(contentsOf: themes.appendingPathComponent("\(theme)/\(f.1)")))?.base64EncodedString() ?? "") })
                return jsonString(["files": files, "manifest": jsonString(["fonts": fonts.map { ["family": $0.0, "file": $0.1, "weight": $0.2] }]) ?? ""] as JSONObject)
            }
            OwnFonts.package = { $0 == "t-ubuntu" ? pack("ubuntu", [("Ubuntu Sans", "fonts/ubuntu-sans-latin-ext.woff2", "100 800"), ("Ubuntu Sans", "fonts/ubuntu-sans-latin.woff2", "100 800")])
                : $0 == "t-aqua" ? pack("aqua", [("Go", "fonts/go-bold.woff2", "700"), ("Go", "fonts/go-regular.woff2", "400")]) : nil }
            func face(_ theme: String, _ family: String, _ weight: NSFont.Weight = .regular) -> (NSFont?, plain: Bool) {
                let font = OwnFonts.font(theme, family, 13, weight)
                var glyphs = [CGGlyph](repeating: 0, count: 3)
                return (font, font.map { CTFontGetGlyphsForCharacters($0, Array("Quit".utf16.prefix(3)), &glyphs, 3) } == true)
            }
            let ubuntu = face("t-ubuntu", "Ubuntu Sans"), thin = face("t-aqua", "Go"), bold = face("t-aqua", "Go", .bold)
            check("a theme's own font: the file with the plain letters in it, the nearest weight; none of that name, or of no theme's: none",
                  ubuntu.plain && thin.plain && bold.plain && thin.0?.fontName != bold.0?.fontName && bold.0?.fontName.contains("Bold") == true
                  && OwnFonts.font("t-ubuntu", "Go", 13, .regular) == nil && OwnFonts.font("t-none", "Go", 13, .regular) == nil,
                  "\(ubuntu.0?.fontName ?? "-") \(thin.0?.fontName ?? "-") \(bold.0?.fontName ?? "-")")
        }
        let plain = QuitPrompt(note: "n", harness: true), prompt = QuitPrompt(note: "n", look: look, harness: true)
        // (A colour that is light or dark as it's drawn is like no other to AppKit, its twin neither: as each is drawn.)
        func alike(_ a: NSColor?, _ b: NSColor?) -> Bool { a != nil && b != nil && [false, true].allSatisfy { QuitPromptStyle.resolved(a!, dark: $0) == QuitPromptStyle.resolved(b!, dark: $0) } }
        check("quit prompt in a theme's look: its colours, taller by its title bar; the same words and buttons, the appearance the theme's when it has one",
              prompt.view?.title.stringValue == plain.view?.title.stringValue && prompt.view?.buttons.map(\.title) == plain.view?.buttons.map(\.title) && prompt.appearance == nil
              && alike(prompt.view?.title.textColor, look?["ink"]) && !alike(prompt.view?.title.textColor, plain.view?.title.textColor) && prompt.frame.height > plain.frame.height && QuitPrompt(note: "n", look: OwnLook(said.merging(["mode": "dark"]) { $1 }), harness: true).appearance?.name == .darkAqua,
              "\(prompt.frame.size) \(plain.frame.size)")
        // To look at it: MARGIN_LOOKS a file of looks (a list, as `ownLook` says them), each drawn to MARGIN_LOOKS_TO/<theme>-<light or dark>.png.
        let asked = ProcessInfo.processInfo.environment
        if let from = asked["MARGIN_LOOKS"], let to = asked["MARGIN_LOOKS_TO"], let data = FileManager.default.contents(atPath: from), let looks = try? JSONSerialization.jsonObject(with: data) as? [JSONObject] {
            if let packages = asked["MARGIN_LOOKS_PACKAGES"] { OwnFonts.package = { try? String(contentsOfFile: "\(packages)/theme.\($0).json", encoding: .utf8) } }
            let rows = ["TextEdit", "Calculator", "Music"].enumerated().map { QuitAppRow(app: HostApp(pid: pid_t(50 + $0), bundleId: "b\($0)", launchedAt: 1), name: $1, byMargin: $0 < 2, checked: $0 < 2) }
            for one in looks { for dark in [false, true] {
                let p = QuitPrompt(note: "Margin will close 2 open tabs. They stay in their spaces.", tabs: 2, apps: rows, look: OwnLook(one.merging(["mode": dark ? "dark" : "light"]) { $1 }), harness: true)
                guard let v = p.view, let map = v.bitmapImageRepForCachingDisplay(in: v.bounds) else { continue }
                v.cacheDisplay(in: v.bounds, to: map)
                try? map.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: "\(to)/\(one["theme"] as? String ?? "own")-\(dark ? "dark" : "light").png"))
            } }
        }
    }
    // The apps listed (2026-12-18): a box each, Margin's checked unless the setting keeps them, the person's unchecked.
    do {
        let mine = HostEngine.QuitApp(app: HostApp(pid: 41, bundleId: "com.apple.TextEdit", launchedAt: 1), byMargin: true)
        let calc = HostEngine.QuitApp(app: HostApp(pid: 42, bundleId: "com.apple.calculator", launchedAt: 2), byMargin: true)
        let theirs = HostEngine.QuitApp(app: HostApp(pid: 43, bundleId: "com.apple.Music", launchedAt: 3), byMargin: false)
        let rows = [QuitAppRow(mine, name: "TextEdit", setting: "quit"), QuitAppRow(calc, name: "Calculator", setting: "quit"), QuitAppRow(theirs, name: "Music", setting: "quit")]
        check("quit prompt list: Margin's apps start checked, the person's unchecked; Keep open starts Margin's unchecked too",
              rows.map(\.checked) == [true, true, false]
              && QuitAppRow(mine, name: "", setting: "keep").checked == false && QuitAppRow(theirs, name: "", setting: "keep").checked == false
              && QuitAppRow(mine, name: "", setting: "unknown").checked == true)
        check("quit prompt list: the words above it count the tabs only; under it, what happens to the unchecked and the checked",
              QuitAppRow.words(tabs: 2, rows: rows) == ("Margin will close 2 open tabs. They stay in their spaces.", "Unchecked apps stay open on your desktop. Unsaved work in the others may be lost.")
              && QuitAppRow.words(tabs: 0, rows: Array(rows.prefix(2))) == ("", "Unsaved work in the checked apps may be lost."), "\(QuitAppRow.words(tabs: 2, rows: rows))")
        let prompt = QuitPrompt(note: QuitAppRow.words(tabs: 2, rows: rows).note, tabs: 2, apps: rows, harness: true)
        let view = prompt.view
        check("quit prompt list: a box per app, the header's box mixed, the footer's words, its own height",
              view?.checks.map(\.state) == [.on, .on, .off] && view?.all?.state == .mixed && view?.all?.title == "Quit with Margin"
              && view?.footer?.stringValue == "Unchecked apps stay open on your desktop. Unsaved work in the others may be lost."
              && prompt.frame.height > 236 && view?.list?.hasVerticalScroller == false && view?.buttons.map(\.title) == ["Always quit", "Cancel", "Quit"],
              "\(String(describing: view?.checks.map(\.state))) \(prompt.frame.size)")
        view?.turn(2)
        check("quit prompt list: a box turned: the app checked, the header's box all, the footer's words follow",
              prompt.apps.map(\.checked) == [true, true, true] && view?.all?.state == .on && view?.footer?.stringValue == "Unsaved work in the checked apps may be lost.")
        view?.all?.press()
        check("quit prompt list: the header's box with all checked: none", prompt.apps.map(\.checked) == [false, false, false] && view?.all?.state == .off
              && view?.checks.allSatisfy { $0.state == .off } == true && view?.footer?.stringValue == "Unchecked apps stay open on your desktop.")
        view?.all?.press()
        check("quit prompt list: and again: all", prompt.apps.allSatisfy(\.checked) && view?.all?.state == .on)
        view?.checks[0].press()
        let plan = QuitPlan(rows: prompt.apps)
        check("quit prompt list: the plan: Margin's unchecked kept open, the person's checked quit (by its launch)",
              plan.keeping == [41] && plan.alsoQuitting == [theirs.app] && QuitPlan(rows: rows).keeping.isEmpty && QuitPlan(rows: rows).alsoQuitting.isEmpty, "\(plan)")
        check("quit prompt list: a quit that doesn't ask: the setting's (Keep open keeps every one Margin opened; the person's never quit)",
              QuitPlan.unasked([mine, calc, theirs], setting: "keep").keeping == [41, 42] && QuitPlan.unasked([mine, calc, theirs], setting: "keep").alsoQuitting.isEmpty
              && QuitPlan.unasked([mine, calc, theirs], setting: "quit") == QuitPlan())
        var all = rows; all[2].checked = true
        var none = rows; none[0].checked = false; none[1].checked = false; none[2].checked = true
        var some = rows; some[0].checked = false
        check("quit prompt list: Always quit leaves the setting as Margin's apps' boxes say: all quit, none keep, some of each unchanged (the person's never counted)",
              QuitAppRow.remembered(all) == "quit" && QuitAppRow.remembered(none) == "keep" && QuitAppRow.remembered(some) == nil && QuitAppRow.remembered([QuitAppRow(theirs, name: "", setting: "quit")]) == nil)
        let many = (0..<9).map { QuitAppRow(app: HostApp(pid: pid_t(100 + $0), bundleId: "b\($0)", launchedAt: 1), name: "App \($0)", byMargin: true, checked: true) }
        let long = QuitPrompt(note: "", tabs: 0, apps: many, harness: true)
        check("quit prompt list: past six apps it scrolls, the card no taller than six rows'", long.view?.list?.hasVerticalScroller == true
              && long.frame.height < prompt.frame.height + 4 * QuitPromptView.rowHeight && long.view?.note.isHidden == true && long.view?.checks.count == 9, "\(long.frame.size) \(prompt.frame.size)")
        var picked: [QuitChoice] = []
        prompt.onChoice = { picked.append($0) }
        prompt.show(over: CGRect(x: 0, y: 33, width: 1512, height: 949))
        view?.buttons.first { $0.title == "Quit" }?.press()
        check("quit prompt list: Quit with the boxes as they are; the boxes still read after", picked == [.quit] && prompt.apps.map(\.checked) == [false, true, true])
    }
    var quits: [Bool] = []
    keys.onQuit = { quits.append($0) }
    keys.setQuitGuard(active: true)
    let q = fake.held.first { $0.value == Combo.parse("Meta+KeyQ") }?.key, oq = fake.held.first { $0.value == Combo.parse("Alt+Meta+KeyQ") }?.key
    check("quit guard: ⌘Q and ⌥⌘Q held, apart from Margin's keys (none held now)", q != nil && oq != nil && fake.held.count == 2 && !keys.isActive)
    if let q, let oq { fake.onHit?(q); fake.onHit?(oq) }
    check("quit guard: each press says which of the two it was", quits == [false, true], "\(quits)")
    keys.set(active: true)
    keys.set(active: false)
    check("quit guard: Margin's keys coming and going leave it held", fake.held.count == 2 && keys.guardsQuit)
    keys.setQuitGuard(active: false)
    if let q { fake.onHit?(q) }
    check("quit guard: let go, ⌘Q is the front app's again", fake.held.isEmpty && quits.count == 2)

    // A hosted app's own keys that would undo its hosting (⌘W, ⇧⌘W, ⌥⌘W, ⌘M, ⌘H, ⌥⌘H, ⌃⌘F): Margin's only while an app
    // it hosts is in front, never while Margin itself is (its own menu has them) or another app is.
    func appKeys(quitting: Bool = false, front: pid_t? = 20, hosted: Set<pid_t> = [20, 21], persons: pid_t? = nil, open: Bool = true, here: Bool = true) -> Bool {
        ShortcutSet.guardsAppKeys(quitting: quitting, frontPid: front, ownPid: 1, hostedPids: hosted, personsPid: persons, marginWindowOpen: open, marginOnCurrentSpace: here)
    }
    check("app keys: held with an app Margin hosts in front, Margin's window on the current Space", appKeys() && appKeys(front: 21))
    check("app keys: never with Margin itself in front (its menu's Close Tab, Close Window, Minimize, Hide), another app in front, no Margin window, another Space, or quitting",
          !appKeys(front: 1) && !appKeys(front: 30) && !appKeys(front: nil) && !appKeys(open: false) && !appKeys(here: false) && !appKeys(quitting: true))
    check("app keys: Safari's own in the one brought up for the person, and Margin's still in another app it hosts", !appKeys(persons: 20) && appKeys(front: 21, persons: 20))
    check("app keys: the seven combinations, each a key with ⌘", AppShortcuts.appKeyCombos.map(\.combo) == ["Meta+KeyW", "Shift+Meta+KeyW", "Alt+Meta+KeyW", "Meta+KeyM", "Meta+KeyH", "Alt+Meta+KeyH", "Ctrl+Meta+KeyF"].compactMap(Combo.parse)
          && AppShortcuts.appKeyCombos.allSatisfy { $0.combo.modifiers & Combo.parse("Meta+KeyA")!.modifiers != 0 })
    var appKeyHits: [AppKey] = []
    keys.onAppKey = { appKeyHits.append($0) }
    keys.setAppKeyGuard(active: true)
    let w = fake.held.first { $0.value == Combo.parse("Meta+KeyW") }?.key, m = fake.held.first { $0.value == Combo.parse("Meta+KeyM") }?.key
    check("app keys: all seven held, apart from Margin's keys and the quit guard", fake.held.count == AppShortcuts.appKeyCombos.count && w != nil && m != nil && !keys.isActive && !keys.guardsQuit)
    if let w, let m { fake.onHit?(w); fake.onHit?(m) }
    check("app keys: each press says which key it was", appKeyHits == [.closeTab, .minimize], "\(appKeyHits)")
    keys.setQuitGuard(active: true)
    keys.set(active: true)
    keys.set(active: false)
    keys.setQuitGuard(active: false)
    check("app keys: Margin's keys and the quit guard coming and going leave them held", fake.held.count == AppShortcuts.appKeyCombos.count && keys.guardsAppKeys)
    keys.setAppKeyGuard(active: false)
    if let w { fake.onHit?(w) }
    check("app keys: let go, they're the front app's again", fake.held.isEmpty && appKeyHits.count == 2)

    // By the letter typed, not the key's place (KeyboardLetters.swift): macOS's own layouts, read and never turned on.
    func letters(_ id: String) -> [String: Int]? {
        let all = TISCreateInputSourceList([kTISPropertyInputSourceID as String: "com.apple.keylayout.\(id)"] as CFDictionary, true)?.takeRetainedValue() as? [TISInputSource] ?? []
        return all.first.flatMap(KeyboardLetters.layout).map { KeyboardLetters.places([$0]) }
    }
    if let us = letters("US"), let french = letters("French"), let dvorak = letters("Dvorak"), let german = letters("German"), let both = letters("DVORAK-QWERTYCMD") {
        func at(_ l: [String: Int]) -> [Int?] { ["KeyW", "KeyQ", "KeyM", "KeyH", "KeyF", "KeyO"].map { l[$0] } }
        let usual: [Int?] = [kVK_ANSI_W, kVK_ANSI_Q, kVK_ANSI_M, kVK_ANSI_H, kVK_ANSI_F, kVK_ANSI_O]
        check("letters: a US and a German keyboard's where they were", at(us) == usual && at(german) == usual, "\(us) \(german)")
        check("letters: a French one's W, Q and M", at(french) == [kVK_ANSI_Z, kVK_ANSI_A, kVK_ANSI_Semicolon, kVK_ANSI_H, kVK_ANSI_F, kVK_ANSI_O], "\(french)")
        check("letters: Dvorak's, and none moved on the one that is QWERTY with ⌘ held", at(dvorak) == [kVK_ANSI_Comma, kVK_ANSI_X, kVK_ANSI_M, kVK_ANSI_J, kVK_ANSI_Y, kVK_ANSI_S] && at(both) == usual, "\(dvorak) \(both)")
        keys.setAppKeyGuard(active: true)
        keys.setQuitGuard(active: true)
        keys.setLetters(french)
        let its = Set(fake.held.values)
        check("letters: on a French keyboard the guards hold its ⌘W and ⌘Q, and its ⌘Z, ⌘A and ⌘, are the app's",
              [kVK_ANSI_Z, kVK_ANSI_A, kVK_ANSI_Semicolon].allSatisfy { its.contains(Combo(keyCode: UInt32($0), modifiers: UInt32(cmdKey))) }
              && ![kVK_ANSI_W, kVK_ANSI_Q, kVK_ANSI_M].contains { its.contains(Combo(keyCode: UInt32($0), modifiers: UInt32(cmdKey))) }, "\(its)")
        if let z = fake.held.first(where: { $0.value == Combo.parse("Meta+KeyZ") })?.key { fake.onHit?(z) }
        check("letters: ...pressed there: Close Tab", appKeyHits.last == .closeTab && appKeyHits.count == 3)
        keys.setLetters([:])
        check("letters: another layout: back at once", fake.held.values.contains(Combo.parse("Meta+KeyW")!) && !fake.held.values.contains(Combo.parse("Meta+KeyZ")!))
        keys.setAppKeyGuard(active: false)
        keys.setQuitGuard(active: false)
        appKeyHits.removeLast()
        check("letters: the quit prompt's ⌘Q too", QuitPrompt.choice(keyCode: UInt16(kVK_ANSI_A), command: true, q: UInt16(french["KeyQ"] ?? 99)) == .quit
              && QuitPrompt.choice(keyCode: 12, command: true, q: UInt16(french["KeyQ"] ?? 99)) == nil)
    } else { check("letters: macOS's own layouts are there to read", false) }
    // A key that types a letter of the keyboard's own language is left to it over a page: ⌥S is Polish's ś, on a US one it's ß.
    func leavesSidebarKey(_ id: String) -> Bool? {
        let all = TISCreateInputSourceList([kTISPropertyInputSourceID as String: "com.apple.keylayout.\(id)"] as CFDictionary, true)?.takeRetainedValue() as? [TISInputSource] ?? []
        return all.first.flatMap(KeyboardLetters.Own.init).map { own in own.types(Combo.parse("Alt+KeyS")!) }
    }
    let typing = ["PolishPro", "Turkish-QWERTY", "Latvian"].map(leavesSidebarKey), notTyping = ["US", "German", "French", "Russian", "Dvorak"].map(leavesSidebarKey)
    check("letters: ⌥S is a letter on Polish, Turkish and Latvian keyboards, none of theirs on US, German, French, Russian and Dvorak ones", typing == [true, true, true] && notTyping == [false, false, false, false, false], "\(typing) \(notTyping)")
    if let polish = (TISCreateInputSourceList([kTISPropertyInputSourceID as String: "com.apple.keylayout.PolishPro"] as CFDictionary, true)?.takeRetainedValue() as? [TISInputSource])?.first.flatMap(KeyboardLetters.Own.init) {
        let kept = ShortcutSet.bindings.filter { !polish.types($0.key) }
        check("letters: on a Polish one ⌥S is the only key of Margin's left to it", Set(ShortcutSet.bindings.keys).subtracting(kept.keys) == [Combo.parse("Alt+KeyS")!], "\(ShortcutSet.bindings.count - kept.count)")
    }

    // A held key repeats at the Mac's repeat (a test clock), until let go.
    var waits: [(TimeInterval, () -> Void)] = []
    var mods = true
    var rep = KeyRepeat()
    rep.delay = { 0.4 }
    rep.interval = { 0.05 }
    rep.after = { seconds, run in
      var live = true
      waits.append((seconds, { if live { run() } }))
      return { live = false }
    }
    rep.now = { 0 } // (a test's clock: each repeat runs at its due time, the waits say the gaps)
    rep.modifiers = { mods ? 0x1B00 : 0 }
    let fake2 = FakeRegistrar()
    let held = AppShortcuts(registrar: fake2, keyRepeat: rep)
    var ran2: [AppCommand] = []
    var repeats2: [Bool] = []
    held.onCommand = { command, isRepeat in ran2.append(command); repeats2.append(isRepeat) }
    held.set(active: true)
    let down = fake2.held.first { $0.value == Combo.parse("Alt+Meta+ArrowDown") }!.key
    func runNext() { if !waits.isEmpty { waits.removeFirst().1() } }
    fake2.onHit?(down)
    check("held: once at the press", ran2 == [.nextTab] && waits.first?.0 == 0.4)
    runNext(); runNext(); runNext()
    check("held: again after the delay, then at the rate", ran2.count == 4 && abs((waits.first?.0 ?? 0) - 0.05) < 1e-9, "\(ran2.count) \(waits.map(\.0))")
    check("held: the press is a press, the rest repeats", repeats2 == [false, true, true, true])
    fake2.onRelease?(down)
    runNext()
    check("let go: no more", ran2.count == 4)
    fake2.onHit?(down)
    mods = false
    runNext()
    check("the release missed, the modifiers up: it stops", ran2.count == 5 && waits.isEmpty)
    mods = true
    let palette = fake2.held.first { $0.value == Combo.parse("Meta+KeyT") }!.key
    ran2 = []
    fake2.onHit?(palette)
    check("the palette key doesn't repeat", ran2 == [.palette] && waits.isEmpty)
    fake2.onHit?(down)
    held.set(active: false)
    runNext()
    check("keys let go (another app in front): the repeat stops", ran2 == [.palette, .nextTab])
    keys.rebind(ShortcutSet.bindings)
    check("new keys while let go: none held", fake.held.isEmpty && !keys.isActive)

    // A held ⌃⌘→ repeats too (Margin's window takes each as the next space: overlay.ts).
    waits = []
    mods = true
    let reg = FakeRegistrar()
    let spaceKeys = AppShortcuts(registrar: reg, keyRepeat: rep)
    var spaceRepeats = 0
    spaceKeys.onCommand = { command, isRepeat in if command == .nextSpace, isRepeat { spaceRepeats += 1 } }
    spaceKeys.set(active: true)
    let right = reg.held.first { $0.value == Combo.parse("Alt+Meta+ArrowRight") }!.key
    reg.onHit?(right)
    for _ in 0..<8 { runNext() }
    reg.onRelease?(right)
    spaceKeys.set(active: false)
    check("held next space: it repeats", spaceRepeats == 8)
    // Carbon itself, with a key no one uses (held for a moment, never pressed).
    let carbon = CarbonHotKeys()
    let odd = Combo.parse("Ctrl+Alt+Shift+Meta+F19")!
    check("Carbon: a key registered and let go", carbon.register(odd, id: 99))
    carbon.unregister(id: 99)
    check("Carbon: again after letting go", carbon.register(odd, id: 99))
    carbon.unregister(id: 99)
  }

  static func geometry() {
    check("window server to AppKit: flipped on the main display", ScreenGeometry.appKitRect(CGRect(x: 10, y: 20, width: 300, height: 200), mainHeight: 1000) == CGRect(x: 10, y: 780, width: 300, height: 200))
    check("and back", ScreenGeometry.appKitRect(CGRect(x: 10, y: 780, width: 300, height: 200), mainHeight: 1000) == CGRect(x: 10, y: 20, width: 300, height: 200))
    check("off screen stays off screen", ScreenGeometry.appKitRect(CGRect(x: -20000, y: -20000, width: 1280, height: 800), mainHeight: 982).minY == 982 + 20000 - 800)
    check("a pointer flipped", ScreenGeometry.topLeftPoint(CGPoint(x: 5, y: 990), mainHeight: 1000) == CGPoint(x: 5, y: 10))
  }

  // When Margin.app quits by itself (IdleQuit.swift, AppDelegate.swift's 30 s check): never once the person opened
  // it or while anything is hosted; started in the background and never opened, after 60 s with nothing to do.
  static func idleQuit() {
    let idle = IdleQuit.State(startedInBackground: true, shown: false, hosting: false, linked: false)
    let t0 = Date(timeIntervalSince1970: 1_000_000)
    check("idle quit: started in the background, never opened, nothing hosted, no copy, no browser: idle", IdleQuit.idle(idle, browserOpen: false))
    var s = idle; s.startedInBackground = false
    check("idle quit: opened by the person: never", !IdleQuit.idle(s, browserOpen: false) && IdleQuit.check(s, browserOpen: false, since: t0, now: t0 + 3600) == (nil, false))
    s = idle; s.shown = true
    check("idle quit: a window of Margin's shown since (even closed again): never", !IdleQuit.idle(s, browserOpen: false) && !IdleQuit.check(s, browserOpen: false, since: t0, now: t0 + 86_400).quit)
    s = idle; s.hosting = true
    check("idle quit: something hosted: never", !IdleQuit.idle(s, browserOpen: false) && !IdleQuit.check(s, browserOpen: false, since: t0, now: t0 + 86_400).quit)
    s = idle; s.linked = true
    check("idle quit: a copy linked: not idle", !IdleQuit.idle(s, browserOpen: false))
    check("idle quit: a browser open: not idle", !IdleQuit.idle(idle, browserOpen: true))
    var looks = 0
    func browser() -> Bool { looks += 1; return false }
    for key in [\IdleQuit.State.shown, \.hosting, \.linked] {
        s = idle; s[keyPath: key] = true
        _ = IdleQuit.check(s, browserOpen: browser(), since: t0, now: t0 + 60)
    }
    _ = IdleQuit.check(idle, browserOpen: browser(), since: t0, now: t0 + 60)
    check("idle quit: the list of running apps read only when it decides the answer", looks == 1)
    let first = IdleQuit.check(idle, browserOpen: false, since: nil, now: t0)
    check("idle quit: first seen idle: counted from now, no quit yet", first.since == t0 && !first.quit)
    check("idle quit: 30 s idle: not yet", IdleQuit.check(idle, browserOpen: false, since: t0, now: t0 + 30) == (t0, false))
    check("idle quit: 60 s idle: quits", IdleQuit.check(idle, browserOpen: false, since: t0, now: t0 + 60) == (t0, true) && IdleQuit.after == 60)
    // A browser opened in between: the count starts again.
    let broken = IdleQuit.check(idle, browserOpen: true, since: t0, now: t0 + 45)
    let again = IdleQuit.check(idle, browserOpen: false, since: broken.since, now: t0 + 75)
    check("idle quit: a break (a browser opened for a moment) starts the minute again", broken.since == nil && again.since == t0 + 75 && !again.quit
          && IdleQuit.check(idle, browserOpen: false, since: again.since, now: t0 + 135).quit)
  }

  // One Margin.app at a time (BundleWatch.swift, AppDelegate.swift): a new instance ends the others of its bundle.
  static func oneMargin() {
    let here = "/Users/t/Applications/Margin.app"
    let running = [BundleWatch.Running(pid: 10, bundlePath: here), BundleWatch.Running(pid: 11, bundlePath: here + "/"),
                   BundleWatch.Running(pid: 12, bundlePath: here + ".old"), BundleWatch.Running(pid: 13, bundlePath: "/Users/t/Projects/margin/xcode/build/Build/Products/Release/Margin.app"),
                   BundleWatch.Running(pid: 14, bundlePath: nil), BundleWatch.Running(pid: 15, bundlePath: "/Users/t/Library/Developer/Xcode/DerivedData/Margin-x/Build/Products/Debug/Margin.app")]
    check("one Margin.app: the others of this bundle (and one an update moved aside) end, never this one", BundleWatch.othersToEnd(running, me: 10, bundlePath: here) == [11, 12])
    check("never a build folder's or Xcode's copy, nor one whose bundle isn't known", !BundleWatch.othersToEnd(running, me: 99, bundlePath: here).contains { [13, 14, 15].contains($0) })
    check("alone: nothing to end", BundleWatch.othersToEnd([BundleWatch.Running(pid: 10, bundlePath: here)], me: 10, bundlePath: here).isEmpty)
    // The registered copies that go: build folders', the Trash's, gone ones; never this one or another real install.
    let me = URL(fileURLWithPath: "/Users/u/Applications/Margin.app")
    let registered = [me, URL(fileURLWithPath: "/Users/u/Projects/margin/xcode/build/Build/Products/Release/Margin.app"),
                      URL(fileURLWithPath: "/Users/u/Library/Developer/Xcode/DerivedData/Margin-x/Build/Products/Debug/Margin.app"),
                      URL(fileURLWithPath: "/Users/u/.Trash/Margin.app"), URL(fileURLWithPath: "/private/tmp/t/Margin.app"),
                      URL(fileURLWithPath: "/Applications/Margin.app"), URL(fileURLWithPath: "/Users/u/Old/Margin.app"),
                      URL(fileURLWithPath: "/Users/u/Projects/margin/xcode/build/Build/Products/Release/Margin.app")]
    let gone: Set<String> = ["/Users/u/Old/Margin.app"]
    let strays = BundleWatch.strays(registered, me: me, exists: { !gone.contains($0.path) }).map(\.path)
    check("registration: a build folder's, DerivedData's, the Trash's, a temporary folder's and a gone copy are strays, once each",
          strays == ["/Users/u/Projects/margin/xcode/build/Build/Products/Release/Margin.app",
                     "/Users/u/Library/Developer/Xcode/DerivedData/Margin-x/Build/Products/Debug/Margin.app",
                     "/Users/u/.Trash/Margin.app", "/private/tmp/t/Margin.app", "/Users/u/Old/Margin.app"], "\(strays)")
    check("registration: never this copy, nor another install in an Applications folder", !strays.contains(me.path) && !strays.contains("/Applications/Margin.app"))
    check("registration: a normal launch leaves the installed extension alone",
          !Registration.needsRepair([me, URL(fileURLWithPath: "/Applications/Margin.app")], me: me, strays: [], force: false))
    check("registration: a missing app, duplicate build or repeated dispatch refusal still repairs the record",
          Registration.needsRepair([], me: me, strays: [], force: false) &&
          Registration.needsRepair(registered, me: me, strays: [registered[1]], force: false) &&
          Registration.needsRepair([me], me: me, strays: [], force: true))
    // The executable's identity, read from a real file (in a temporary folder) as scripts/safari.sh swaps the bundle.
    let fm = FileManager.default
    let dir = fm.temporaryDirectory.appendingPathComponent("margin-bundle-\(UUID().uuidString)", isDirectory: true)
    defer { try? fm.removeItem(at: dir) }
    try? fm.createDirectory(at: dir.appendingPathComponent("Margin.app/Contents/MacOS"), withIntermediateDirectories: true)
    let exe = dir.appendingPathComponent("Margin.app/Contents/MacOS/Margin")
    try? Data("old build".utf8).write(to: exe)
    let first = FileIdentity.of(exe)
    check("an executable's identity: read, and the same when nothing changed", first != nil && FileIdentity.of(exe) == first)
    try? fm.createDirectory(at: dir.appendingPathComponent("Margin.app.new/Contents/MacOS"), withIntermediateDirectories: true)
    try? Data("new build".utf8).write(to: dir.appendingPathComponent("Margin.app.new/Contents/MacOS/Margin"))
    try? fm.moveItem(at: dir.appendingPathComponent("Margin.app"), to: dir.appendingPathComponent("Margin.app.old"))
    check("mid-swap (the bundle moved aside): can't be read", FileIdentity.of(exe) == nil)
    try? fm.moveItem(at: dir.appendingPathComponent("Margin.app.new"), to: dir.appendingPathComponent("Margin.app"))
    check("the new bundle in its place: another file at the same path", FileIdentity.of(exe) != nil && FileIdentity.of(exe) != first)
    var quit = 0
    let watch = BundleWatch(read: { FileIdentity.of(exe) }, quit: { quit += 1 })
    try? fm.removeItem(at: dir.appendingPathComponent("Margin.app.old"))
    check("its own build in place: no quit", !watch.check("test") && quit == 0)
  }
}

// Margin's quit beat (QuitBeat.swift): written at once when a quit starts, again every 0.5 s, removed when it's done
// (scripts/app-swap.sh waits past its 5 s while it's fresh).
@MainActor func quitBeat() {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("margin-quit-beat-\(ProcessInfo.processInfo.processIdentifier)")
    let url = dir.appendingPathComponent("Margin").appendingPathComponent(QuitBeat.fileName)
    defer { try? FileManager.default.removeItem(at: dir) }
    let beat = QuitBeat.start(url: url)
    let first = (try? FileManager.default.attributesOfItem(atPath: url.path)[.modificationDate]) as? Date
    check("quit beat: written at once, its folder made", first != nil)
    RunLoop.main.run(until: Date().addingTimeInterval(QuitBeat.every * 2.5))
    let later = (try? FileManager.default.attributesOfItem(atPath: url.path)[.modificationDate]) as? Date
    check("quit beat: written again while the quit goes on", later != nil && first != nil && later! > first!, "\(String(describing: first)) \(String(describing: later))")
    // (A Margin opened meanwhile waits for that one's end while it's fresh, AppDelegate `waitForOthers`.)
    check("quit beat: fresh while it goes on, stale 2 s after its last", later.map { QuitBeat.isFresh(url: url, now: $0.addingTimeInterval(1.5)) && !QuitBeat.isFresh(url: url, now: $0.addingTimeInterval(2.5)) } == true)
    beat.stop()
    check("quit beat: removed once the quit is done", !FileManager.default.fileExists(atPath: url.path) && !QuitBeat.isFresh(url: url))
    check("quit beat: Application Support/Margin/quitting, as the installer reads it",
          QuitBeat.defaultURL.path.hasSuffix("Library/Application Support/Margin/quitting"), QuitBeat.defaultURL.path)
}

// The overlay's frame rate (issue #14): WebKit's 60 fps feature turned off where it exists, and the probe's script
// posts to the page's bridge. The feature is WebKit's own (private): if a macOS drops it, `uncap` says so and the
// overlay keeps WebKit's rate, which this lets through.
@MainActor func frameRate() {
    let preferences = WKPreferences()
    let said = OverlayFrameRate.uncap(preferences)
    check("frame rate: the 60 fps feature off, or a reason it's kept", said.hasPrefix("the display's rate") || said.hasPrefix("kept near 60 fps"), said)
    if ProcessInfo.processInfo.operatingSystemVersion.majorVersion >= 26 {
        check("frame rate: on macOS 26 and later, WebKit has the feature and it turns off", said.hasPrefix("the display's rate"), said)
    }
    check("frame rate: the probe posts its numbers as an overlay log", OverlayFrameRate.probe.contains("op: 'log'") && OverlayFrameRate.probe.contains("frame probe"))
}

// A theme's system materials (Liquid Glass): WebKit's system appearance turned on for one web view and off again,
// kept off by the defaults key, and each outcome said. The switch is WebKit's own (private): if a macOS drops it,
// `set` says so, nothing changes, and the theme draws its plain fills, which this lets through.
@MainActor func systemAppearance() {
    let view = WKWebView(frame: .zero)
    let on = OverlaySystemAppearance.set(true, for: view)
    check("system appearance: on, or a reason it stays off", on == "on" || on.hasPrefix("off: "), on)
    if ProcessInfo.processInfo.operatingSystemVersion.majorVersion >= 26 {
        check("system appearance: on macOS 26 and later, WebKit has the switch and it turns on", on == "on", on)
        let read = view.value(forKey: "_useSystemAppearance") as? Bool
        check("system appearance: the web view reads it back", read == true, "\(String(describing: read))")
        let other = WKWebView(frame: .zero)
        check("system appearance: one web view's, not every web view's", other.value(forKey: "_useSystemAppearance") as? Bool == false)
    }
    let off = OverlaySystemAppearance.set(false, for: view)
    check("system appearance: off again for a theme that doesn't ask", off == "off" || off.hasPrefix("off: WebKit has no"), off)
    let kept = OverlaySystemAppearance.set(true, for: view, allowed: false)
    check("system appearance: MarginSystemAppearance NO keeps it off", kept.hasPrefix("off: "), kept)
    if on == "on" { check("system appearance: and says the defaults key did", kept == "off: MarginSystemAppearance is NO", kept) }
}

// Every Margin window's page in one web content process (OverlaySharedProcess): a second web view goes in the first's
// process, made from a copy of the one configuration (the same bridge, data store, process pool, preferences and scheme);
// a web view let go of (`forget`) is never related to; MarginSharedPageProcess NO makes a process each. The switch is
// WebKit's own (private): if a macOS drops it, each web view gets its own process, which this lets through.
@MainActor func sharedPageProcess() {
    let site = FileManager.default.temporaryDirectory.appendingPathComponent("margin-shared-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: site) }
    try? FileManager.default.createDirectory(at: site, withIntermediateDirectories: true)
    try? Data("<!doctype html><title>t</title>".utf8).write(to: site.appendingPathComponent("t.html"))
    func pid(_ view: WKWebView) -> Int32 { (view.value(forKey: "_webProcessIdentifier") as? NSNumber)?.int32Value ?? 0 }
    // Loaded from Margin's scheme (its handler on the copy too), and the page's process.
    func load(_ view: WKWebView) -> Bool {
        view.load(URLRequest(url: URL(string: "margin-app://app/t.html")!))
        var loaded = false
        let until = Date().addingTimeInterval(10)
        while !loaded, Date() < until {
            view.evaluateJavaScript("document.readyState === 'complete' && document.title === 't'") { v, _ in loaded = (v as? Bool) == true }
            RunLoop.main.run(until: Date().addingTimeInterval(0.05))
        }
        return loaded && pid(view) != 0
    }

    let (none, first) = OverlaySharedProcess.configuration(WKWebViewConfiguration(), relatedTo: nil)
    check("shared process: the first page, nothing to relate it to: its own", none == nil && first.hasPrefix("the first page"), first)

    let pages = OverlayPages(root: site, sharesProcess: true)
    let a = pages.makeWebView(size: NSSize(width: 100, height: 100))
    let b = pages.makeWebView(size: NSSize(width: 100, height: 100))
    let (copy, said) = OverlaySharedProcess.configuration(pages.configuration, relatedTo: a)
    check("shared process: related, or a reason it isn't", said == "shared: one process for Margin's windows" || said.hasPrefix("own process: "), said)
    if ProcessInfo.processInfo.operatingSystemVersion.majorVersion >= 26 {
        check("shared process: on macOS 26 and later, WebKit has the switch and the page is related", copy != nil && said.hasPrefix("shared"), said)
    }
    if let copy {
        check("shared process: a copy of the one configuration, the same bridge, data store, process pool and preferences",
              copy !== pages.configuration && copy.userContentController === pages.configuration.userContentController
                && copy.websiteDataStore === pages.configuration.websiteDataStore
                && (copy.value(forKey: "processPool") as AnyObject?) === (pages.configuration.value(forKey: "processPool") as AnyObject?)
                && copy.preferences === pages.configuration.preferences && copy.urlSchemeHandler(forURLScheme: OverlaySchemeHandler.scheme) != nil)
    }
    let loadedA = load(a), loadedB = load(b)
    check("shared process: both pages load from Margin's scheme", loadedA && loadedB)
    if copy != nil { check("shared process: both in one process", pid(a) == pid(b) && pid(a) != 0, "\(pid(a)) \(pid(b))") }
    // The first one let go of (its window closed): the next in the second's process.
    pages.forget(a)
    let c = pages.makeWebView(size: NSSize(width: 100, height: 100))
    if copy != nil { check("shared process: one let go of, the next with the one left", load(c) && pid(c) == pid(b), "\(pid(c)) \(pid(b))") }
    pages.forget(b)
    pages.forget(c)
    let d = pages.makeWebView(size: NSSize(width: 100, height: 100))
    check("shared process: every one let go of: the next its own", load(d) && pid(d) != pid(b), "\(pid(d)) \(pid(b))")

    let apart = OverlayPages(root: site, sharesProcess: false)
    let e = apart.makeWebView(size: NSSize(width: 100, height: 100))
    let f = apart.makeWebView(size: NSSize(width: 100, height: 100))
    check("shared process: MarginSharedPageProcess NO: a process each", load(e) && load(f) && pid(e) != pid(f), "\(pid(e)) \(pid(f))")
}

// Margin's pages without the JavaScript JIT (OverlayJIT; Settings › Tabs "Use less memory", on unless turned off): the
// choice from the setting and a failure kept for this macOS; the pool's switch where WebKit has it (macOS 26 and later
// must), every window's page in it, loading and running its script, the windows still in one process; and the pages'
// stops counted toward going back to the JIT only with it off, soon after a load, once per stop. The switch is WebKit's
// own (private): where a macOS drops it, `off` says so, nothing changes, which this lets through ("unavailable").
@MainActor func pagesJIT() {
    let b = "Version 27.2 (Build 27C5)"
    check("pages' JIT: the setting unset: off (less memory)", OverlayJIT.want([:], failedOn: nil, build: b) == .off)
    check("pages' JIT: turned on again in Settings: on", OverlayJIT.want([OverlayJIT.setting: false], failedOn: nil, build: b) == .on)
    check("pages' JIT: failed on this macOS: on, said so", OverlayJIT.want([:], failedOn: b, build: b) == .failed)
    check("pages' JIT: failed on another macOS: tried again", OverlayJIT.want([OverlayJIT.setting: true], failedOn: "Version 27.1 (Build 27B5)", build: b) == .off)
    check("pages' JIT: turned on in Settings, a failure kept: on, the person's", OverlayJIT.want([OverlayJIT.setting: false], failedOn: b, build: b) == .on)

    let site = FileManager.default.temporaryDirectory.appendingPathComponent("margin-jit-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: site) }
    try? FileManager.default.createDirectory(at: site, withIntermediateDirectories: true)
    // (Its script a file of its own: the page's policy runs no inline script.)
    try? Data("<!doctype html><title>t</title><script src=\"t.js\"></script>".utf8).write(to: site.appendingPathComponent("t.html"))
    try? Data("let n = 0; for (let i = 0; i < 200000; i++) n += i % 7; document.title = 't' + n;".utf8).write(to: site.appendingPathComponent("t.js"))
    func pid(_ view: WKWebView) -> Int32 { (view.value(forKey: "_webProcessIdentifier") as? NSNumber)?.int32Value ?? 0 }
    func ran(_ view: WKWebView) -> Bool {
        view.load(URLRequest(url: URL(string: "margin-app://app/t.html")!))
        var done = false
        let until = Date().addingTimeInterval(10)
        while !done, Date() < until {
            view.evaluateJavaScript("document.title === 't599994'") { v, _ in done = (v as? Bool) == true }
            RunLoop.main.run(until: Date().addingTimeInterval(0.05))
        }
        return done && pid(view) != 0
    }
    func jitOf(_ pages: OverlayPages) -> Bool? {
        ((pages.configuration.value(forKey: "processPool") as AnyObject?)?.value(forKey: "_configuration") as? NSObject)?.value(forKey: "JITEnabled") as? Bool
    }

    let plain = OverlayPages(root: site, sharesProcess: true)
    check("pages' JIT: the default (a test's pages): on, WebKit's", plain.jit == "on" && jitOf(plain) != false, "\(plain.jit) \(String(describing: jitOf(plain)))")
    let failedPages = OverlayPages(root: site, sharesProcess: true, jit: .failed)
    check("pages' JIT: failed on this macOS: on, and said so", failedPages.jit == "failed" && jitOf(failedPages) != false, failedPages.jit)

    let pages = OverlayPages(root: site, sharesProcess: true, jit: .off)
    check("pages' JIT: off, or unavailable where WebKit has no switch", pages.jit == "off" || pages.jit == "unavailable", pages.jit)
    if ProcessInfo.processInfo.operatingSystemVersion.majorVersion >= 26 {
        check("pages' JIT: on macOS 26 and later, WebKit has the switch and the pool's JIT is off", pages.jit == "off" && jitOf(pages) == false, "\(pages.jit) \(String(describing: jitOf(pages)))")
    }
    let a = pages.makeWebView(size: NSSize(width: 100, height: 100))
    let c = pages.makeWebView(size: NSSize(width: 100, height: 100))
    check("pages' JIT: every window's page made in its pool", (a.configuration.value(forKey: "processPool") as AnyObject?) === (pages.configuration.value(forKey: "processPool") as AnyObject?)
          && (c.configuration.value(forKey: "processPool") as AnyObject?) === (pages.configuration.value(forKey: "processPool") as AnyObject?))
    let ranA = ran(a), ranC = ran(c)
    check("pages' JIT: its pages load from Margin's scheme and run their script", ranA && ranC)
    check("pages' JIT: the windows still in one process", pid(a) == pid(c) && pid(a) != 0, "\(pid(a)) \(pid(c))")
    pages.forget(a)
    pages.forget(c)

    // The stops: counted only with the JIT off, soon after a load; one stop of every window's page counts once.
    var kept: [String] = []
    pages.markFailed = { kept.append($0) }
    if pages.jit == "off" {
        pages.pageStopped(at: 100, sinceLoad: 5)
        pages.pageStopped(at: 100.5, sinceLoad: 5) // (another window's page, the same stop)
        check("pages' JIT: one stop (every window's page with it): not yet a failure", kept.isEmpty && !pages.failed)
        pages.pageStopped(at: 400, sinceLoad: 600) // (long after its load: not the JIT's)
        check("pages' JIT: a stop long after a load: not counted", kept.isEmpty && !pages.failed)
        pages.pageStopped(at: 500, sinceLoad: 3)
        check("pages' JIT: a second stop soon after a load: kept as failed on this macOS", kept == [OverlayJIT.build] && pages.failed, "\(kept)")
        pages.pageStopped(at: 600, sinceLoad: 3)
        check("pages' JIT: kept once", kept.count == 1)
    }
    var keptOn: [String] = []
    plain.markFailed = { keptOn.append($0) }
    for t in [10.0, 20, 30, 40] { plain.pageStopped(at: t, sinceLoad: 1) }
    check("pages' JIT: with it on, stops never count", keptOn.isEmpty && !plain.failed)
}

// The note an update's quit leaves with Margin's window open (ReopenNote.swift): the next start opens its window.
@MainActor func reopenNote() {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("margin-reopen-\(ProcessInfo.processInfo.processIdentifier)")
    let url = dir.appendingPathComponent("Margin").appendingPathComponent(ReopenNote.fileName)
    defer { try? FileManager.default.removeItem(at: dir) }
    check("reopen note: none, nothing to reopen", ReopenNote.take(url: url) == nil)
    ReopenNote.leave(url: url)
    check("reopen note: left, its folder made", FileManager.default.fileExists(atPath: url.path))
    check("reopen note: taken fresh, the window reopened", ReopenNote.take(url: url) == .init())
    check("reopen note: read once (removed)", !FileManager.default.fileExists(atPath: url.path) && ReopenNote.take(url: url) == nil)
    ReopenNote.leave(url: url)
    check("reopen note: one older than \(Int(ReopenNote.fresh)) s is stale (no window), and removed",
          ReopenNote.take(url: url, now: Date().addingTimeInterval(ReopenNote.fresh + 5)) == nil && !FileManager.default.fileExists(atPath: url.path))
    // Asked for while it still quits: its Dock icon, then links from other apps, each kept for the one that starts after it.
    var ending = Ending(note: url)
    check("ending: asked to quit: once, whatever asks again; nothing left, and not started again", ending.asked(update: false, window: true) && ending.on
          && !ending.asked(update: false, window: true) && !ending.startsAgain(told: false) && ReopenNote.take(url: url) == nil)
    ending.wants()
    ending.wants(["https://a.test/one"])
    ending.wants(["https://b.test/two?x=1"])
    ending.wants()
    let mode = (try? FileManager.default.attributesOfItem(atPath: url.path))?[.posixPermissions] as? Int
    check("reopen note: the links that came while it quit, in their order, its owner's alone to read", mode == 0o600 && ReopenNote.take(url: url)?.links == ["https://a.test/one", "https://b.test/two?x=1"], "\(mode ?? 0)")
    check("reopen note: ...opened once", ReopenNote.take(url: url) == nil)
    check("ending: asked for meanwhile: started again, its links there however long it took", ending.startsAgain(told: false) && ReopenNote.take(url: url)?.links == ["https://a.test/one", "https://b.test/two?x=1"])
    check("ending: ...not by itself when an installer or a newer Margin starts the next one", !ending.startsAgain(told: true) && ReopenNote.take(url: url)?.links.count == 2)
    ending.wants()
    check("ending: another build in its place meanwhile: still started again", !ending.asked(update: true, window: true) && ending.startsAgain(told: false))
    check("ending: ...a quit asked for after that: it stays gone, its note too", !ending.asked(update: false, window: true) && !ending.startsAgain(told: false) && ReopenNote.take(url: url) == nil)
    var put = Ending(note: url)
    check("ending: a build in its place that nothing else starts: started by this one, unless it's told not to",
          put.asked(update: true, window: true) && put.startsAgain(told: false, itself: true) && !put.startsAgain(told: true, itself: true) && ReopenNote.take(url: url) == .init())
    var updated = Ending(note: url), closed = Ending(note: url)
    check("ending: for another build, Margin's window open: left for that one, which starts by itself", updated.asked(update: true, window: true, spaces: ["b", "a"]) && ReopenNote.take(url: url) == .init(spaces: ["b", "a"]) && !updated.startsAgain(told: true))
    check("ending: ...each of its windows, however long it took", ReopenNote.take(url: url) == .init(spaces: ["b", "a"]))
    updated.wants(["https://a.test/one"])
    check("ending: ...a link meanwhile beside them", ReopenNote.take(url: url) == .init(links: ["https://a.test/one"], spaces: ["b", "a"]))
    check("ending: ...with no window open: nothing", closed.asked(update: true, window: false) && ReopenNote.take(url: url) == nil)
    ReopenNote.leave(.init(links: ["https://a.test/one"]), url: url)
    check("reopen note: ...and never much later", ReopenNote.take(url: url, now: Date().addingTimeInterval(ReopenNote.fresh + 5)) == nil)
    for (older, links) in [(Data(), []), (Data(#"["https://a.test/one"]"#.utf8), ["https://a.test/one"]), (Data("what".utf8), [])] {
        try? older.write(to: url)
        check("reopen note: an older Margin's: \(links.count) link(s)", ReopenNote.take(url: url) == .init(links: links))
    }
    check("reopen note: Application Support/Margin/reopen", ReopenNote.defaultURL.path.hasSuffix("Application Support/Margin/reopen"))
}
