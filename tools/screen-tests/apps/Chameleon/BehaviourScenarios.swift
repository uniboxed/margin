// The behaviour scenarios (docs/HOSTING-CORE.md, "Behaviour classes and the test framework"), defined once, as data:
// each one's name, the Chameleon switches it sets, its steps in a world-neutral form and the outcome the design wants.
// Read by both worlds, so they can't drift:
//   - the real-screen suite (tools/screen-tests/suite/Scenarios.swift `behaviours`) turns each step into its own `Step`s
//     (Chameleon copies hosted through Margin's dev hook, the window server read);
//   - the stand-in tests (app/platforms/macos/shell/tests/host-behaviour-tests.swift) play the same steps through
//     BehaviourWorld over FakeHostWorld and the host engine, off screen.
// Adding a scenario here gives it to both. One the stand-in can't play says so (`standIn: .screenOnly(<why>)`): never a
// silent skip. The desired state's rule (`BehaviourRule.judge`) is shared too, over the facts each world reads; what
// only one world reads is said there.
// Pure Foundation + CoreGraphics (like Switches.swift, beside which it's compiled: into the screen suite by run.sh, into
// the app's unit checks by tools/app-tests/run.sh). Nothing here touches a window.
import Foundation
import CoreGraphics

// ---- the outcome the design wants for the shown copy (docs/HOSTING-CORE.md, principle 3) ----
// `framed`: the app can't fill the page (a fixed size, a window-mode app): its main window inside the page area is
// enough. `auxiliary`: small windows of its own (the person's: a settings window, an extra window) allowed beside it.
// `settles`: a read within `seconds` of the copy's last line saying `line` (its own change: a window replaced) isn't
// counted: the design leaves the moment between an app's change and its adoption to the app ("never fight the app").
struct BehaviourSettle: Equatable { var line: String; var seconds: Double }
struct BehaviourOutcome: Equatable {
  var framed = false
  var auxiliary = false
  var settles: BehaviourSettle? = nil
}

// ---- a scenario's steps, world-neutral ----
enum BehaviourStep: Equatable {
  case setSwitches                 // the copy's switches set (read at its launch)
  case prime                       // its restored windows saved by a run of its own (AppKit's state restoration)
  case host                        // Margin hosts it (a first open), its show waited for
  case switchesRead                // it read its switches (its launch line names them, `ChameleonSwitches.on`)
  case restored(Int)               // primed: it restored exactly that many windows, nothing an earlier run left
  case expectDocument              // after the startup window closes, a full page with no switch
  case expectDesired               // the desired state (`BehaviourRule.judge`)
  case showPlain                   // a switch to the plain copy (`plainCopy`): this one parked
  case wait(Double, String)        // that long, for that reason
  case expectRunning               // still running, still Margin's
  case showAgain(maxMs: Int?)      // a switch back to it (an item already prepared), in that time or less if given
  case askExtraWindow              // its extra window asked of it (its notification, the menu)
  case holdDesired(seconds: Double) // the desired state at every read for that long, the same all along
  case expectItemClosed            // its window closed by itself and no other came: Margin closed its item
  case forget                      // its item removed from Margin's library, its app quit if it still runs
}
// How a scenario ends: the desired state held, or its item closed (and still so after `recheck` s).
enum BehaviourEnd: Equatable { case holds(seconds: Double), itemClosed(recheck: Double) }
// Whether the stand-in world plays it; `screenOnly`: why not (said by the stand-in tests, never skipped silently).
enum BehaviourStandIn: Equatable { case plays, screenOnly(String) }

struct BehaviourScenario {
  let name: String
  let title: String
  let switches: [String: String]
  var copy = 3
  var prime = false
  var outcome = BehaviourOutcome()
  var then: [BehaviourStep] = []
  var end: BehaviourEnd = .holds(seconds: behaviourHold)
  var standIn: BehaviourStandIn = .plays

  var parsed: ChameleonSwitches { ChameleonSwitches.parse(switches) }
  // Every step, in order: its switches set (primed if asked), hosted, its switches read (and its restored windows
  // counted, primed), the desired state, the scenario's own steps, then its end; its item removed last.
  var steps: [BehaviourStep] {
    var s: [BehaviourStep] = [.setSwitches]
    if prime { s.append(.prime) }
    s += [.host, .switchesRead]
    if prime, let r = parsed.restore { s.append(.restored(r.count)) }
    if parsed.strip == .clipped { s.append(.wait(3, "the toolbar is attached and laid out")) }
    s.append(.expectDesired)
    s += then
    switch end {
    case .holds(let secs): s += [.holdDesired(seconds: secs), .forget]
    case .itemClosed(let recheck): s += [.expectItemClosed, .wait(recheck, "nothing reopened meanwhile"), .expectItemClosed, .forget]
    }
    return s
  }
}

// The copy hosted plain first in every behaviour part (the item a park shows instead); a scenario's own copy is 3
// unless it says otherwise (`copy`). How long a scenario's desired state is held by default.
let plainCopy = 1
let behaviourHold = 30.0
// A copy's bundle id (tools/screen-tests/apps/Chameleon/build.sh's copies).
func chameleonBundle(_ n: Int) -> String { "test.margin.chameleon.\(n)" }

// The steps of a parked copy brought back: the plain copy shown (this one parked 15 s), still running, a switch back.
let parkAndBack: [BehaviourStep] = [.showPlain, .wait(15, "parked: its windows in no user Space"), .expectRunning, .showAgain(maxMs: 99)]

// ---- the scenarios: one per behaviour class (docs/HOSTING-CORE.md's table), Chameleon 3 with that switch ----
let behaviourScenarios: [BehaviourScenario] = [
  BehaviourScenario(name: "restore-display", title: "restore a document from display 2 into Margin on display 1",
                    switches: ["otherDisplay": "YES"], end: .holds(seconds: 4)),
  BehaviourScenario(name: "switch-fullscreen", title: "a resizable document fills the page through two switches away and back",
                    switches: ["minSize": "380x300"],
                    then: [.showPlain, .expectRunning, .showAgain(maxMs: nil), .expectDesired,
                           .showPlain, .expectRunning, .showAgain(maxMs: nil), .expectDesired]),
  BehaviourScenario(name: "restore-normal", title: "restores 2 normal windows (AppKit's state restoration, primed)", switches: ["restore": "2:normal"], prime: true),
  BehaviourScenario(name: "restore-fullscreen", title: "restores its window in full screen, in a Space the Dock made as it launched (Maps)", switches: ["restore": "1:fullscreen"], prime: true),
  BehaviourScenario(name: "restore-both", title: "restores 3 windows, one in full screen (Safari's 15:19)", switches: ["restore": "3:both"], prime: true),
  BehaviourScenario(name: "restore-code", title: "makes 2 windows and asks both into full screen as it launches", switches: ["restore": "2:fullscreen:code"]),
  // (Its window closed as the person's ⌘W would close it: its item closes, its window never reopened (Tirth, 2026-11-17).)
  BehaviourScenario(name: "windowless", title: "closes its own window 8 s after it's shown and runs on with none (Maps); its item closes", switches: ["windowless": "close:8"],
                    then: [.wait(10, "its window closed by itself")], end: .itemClosed(recheck: 10)),
  BehaviourScenario(name: "autoTerminate-attempt", title: "parked, attempts termination after 5 s and runs on (UIKit's, Maps)", switches: ["autoTerminate": "attempt:5"], then: parkAndBack),
  BehaviourScenario(name: "autoTerminate-system", title: "AppKit's automatic termination on, parked", switches: ["autoTerminate": "system"], then: parkAndBack),
  BehaviourScenario(name: "dialogMain", title: "its main window is an AXDialog (the Phone's)", switches: ["dialogMain": "YES"]),
  BehaviourScenario(name: "createOnActivation", title: "creates its first window only after activation", switches: ["ordersOut": "createOnActivation"]),
  BehaviourScenario(name: "ordersOut-untilActive", title: "never orders its window in until it's activated (the Phone's)", switches: ["ordersOut": "untilActive"]),
  BehaviourScenario(name: "ordersOut-after", title: "orders its shown window out 3 s after it's first on screen", switches: ["ordersOut": "after:3"]),
  // (Each new window adopted as a window in the page area, the design's way for a replacement (fast, no full-screen
  // change): AppKit keeps a window's top below the menu bar's band, so inside the page area, not at it.)
  BehaviourScenario(name: "replacesWindow-every", title: "closes and remakes its main window at the same frame every 4 s (Messages)", switches: ["replacesWindow": "every:4"],
                    outcome: BehaviourOutcome(framed: true, settles: BehaviourSettle(line: "replaced ", seconds: 1.0))),
  BehaviourScenario(name: "replacesWindow-chooser", title: "a fixed chooser hands off to a resizable document",
                    switches: ["replacesWindow": "chooser", "fixedSize": "480x632", "noFullScreen": "YES", "windowless": "YES"],
                    outcome: BehaviourOutcome(framed: true), then: [.wait(8, "the chooser opens a document"), .expectDocument]),
  BehaviourScenario(name: "replacesWindow-startup", title: "a full-screen startup window hands off to a new main window",
                    switches: ["replacesWindow": "chooser", "windowless": "YES"],
                    then: [.wait(8, "the startup window is replaced"), .expectDocument]),
  BehaviourScenario(name: "replacesWindow-twin", title: "keeps a twin window at its main window's frame (Messages)", switches: ["replacesWindow": "twin"]),
  BehaviourScenario(name: "axBusy", title: "Accessibility busy (-25200) for 2.5 s as its window first shows (Mail)", switches: ["axBusy": "2.5"]),
  BehaviourScenario(name: "strip", title: "a full-width toolbar strip of its own while in full screen, left after an exit (Mail)", switches: ["strip": "linger"]),
  BehaviourScenario(name: "clipped-strip", title: "a toolbar that starts above its tile must align after one layout",
                    switches: ["strip": "clipped"]),
  BehaviourScenario(name: "attached-strip", title: "a second toolbar row attached below the full-screen title bar (Music)", switches: ["strip": "attached"]),
  BehaviourScenario(name: "auxiliary-settings", title: "a settings window beside its main one (Mail)", switches: ["auxiliary": "settings"], outcome: BehaviourOutcome(auxiliary: true)),
  BehaviourScenario(name: "dialogMain-settings", title: "a hosted AXDialog opens a separate settings window", switches: ["dialogMain": "YES", "auxiliary": "settings,at:3"], outcome: BehaviourOutcome(auxiliary: true)),
  BehaviourScenario(name: "auxiliary-sidebar", title: "a window of its own over Margin's sidebar 3 s after launch (Mail)", switches: ["auxiliary": "sidebar,at:3"], outcome: BehaviourOutcome(auxiliary: true)),
  // (Inside the page area, as the real window-mode apps are: AppKit keeps a resizable window to the screen's visible
  // frame, the menu bar's and the Dock's bands out (1154×869 asked 1154×933, 2026-11-17 19:15), and Margin centres it.)
  BehaviourScenario(name: "noFullScreen", title: "can't go full screen (Calculator, Phone)", switches: ["noFullScreen": "YES"], outcome: BehaviourOutcome(framed: true)),
  BehaviourScenario(name: "fixedSize", title: "a fixed-size window that can't go full screen (Calculator)", switches: ["fixedSize": "400x300", "noFullScreen": "YES"], outcome: BehaviourOutcome(framed: true)),
  // (The extra window is the person's, asked of the app: kept beside the main one, never over the sidebar in front.)
  BehaviourScenario(name: "extraWindow", title: "opens another window on demand, like Safari's profile wake", switches: ["extraWindow": "menu"], outcome: BehaviourOutcome(auxiliary: true),
                    then: [.askExtraWindow, .wait(3, "its extra window made")]),
  // Margin remembers the Dock policy by bundle and version. Keep each launch policy on a separate copy.
  BehaviourScenario(name: "launchFullScreen", title: "decides whether full screen is available when the process starts",
                    switches: ["implicitFullScreen": "launch"], copy: 4),
  BehaviourScenario(name: "implicitFullScreen", title: "goes full screen only with its Dock icon (Music, Reminders, App Store): given it, shown full screen", switches: ["implicitFullScreen": "YES"], copy: 2),
]

// ---- the desired state's rule, over what a world reads ----
// One window of the hosted app as a world reads it (the suite: the window server's layer-0 windows of its process; the
// stand-in: FakeHostWorld's windows of the app).
struct BehaviourWindow: Equatable {
  var n: Int
  var frame: CGRect
  var onScreen: Bool
  var visible = true           // drawn (the window server's alpha above 0); a strip must be to count
  var spaces: [UInt64]
  var inUserSpace: Bool        // in a Space of the person's (see the differences below for how each world reads it)
  var gone = false             // closed by its app, still listed off screen a while: no longer a window of it
  var kept = false             // the person's beside the main one (an auxiliary, an extra window): read only if `auxiliary`
  var preexisting = false      // there before the run (a real app's, the person's): never a leftover
  var minimized = false        // minimized into the Dock (out of every Space's view; the window server still lists it in
                               // its Space, off screen): never a leftover (Margin minimizes them on macOS 27)
  // Whether it's a full-screen window's own toolbar window (the app's, not a strip): known to the world (the stand-in),
  // or nil: read from its place against the main window (the suite: at its width, at its top edge, in its Spaces).
  var ownToolbar: Bool? = nil
}
struct BehaviourFacts {
  var running: Bool
  var page: CGRect             // Margin's page area
  var marginSpace: UInt64
  var stripWidth: CGFloat      // what a strip is measured against (0.8 of it at least): Margin's window, or the display
  var windows: [BehaviourWindow]
}
struct BehaviourJudgement {
  var running: Bool
  var mains: [BehaviourWindow]        // main windows at (or inside, framed) the page area, on screen, in Margin's Space only
  var leftovers: [BehaviourWindow]    // other main-kind windows of it in a user Space
  var strips: [BehaviourWindow]       // strips of it on screen
  var auxiliary: [BehaviourWindow]    // the person's windows beside it, allowed (`auxiliary` only)
  var main: BehaviourWindow? { mains.first }
  var ok: Bool { running && mains.count == 1 && leftovers.isEmpty && strips.isEmpty }
}
enum BehaviourRule {
  static let mainSide: CGFloat = 200        // a main-kind window: 200×200 at least, not a strip
  static let stripHeight: CGFloat = 120     // a strip: 120 tall at most…
  static let stripShare: CGFloat = 0.8      // …and 0.8 of the measured width at least
  static let tolerance: CGFloat = 2         // at the page area: each of x, y, width and height within 2 points
  static func near(_ a: CGRect, _ b: CGRect, within: CGFloat = tolerance) -> Bool {
    abs(a.minX - b.minX) <= within && abs(a.minY - b.minY) <= within && abs(a.width - b.width) <= within && abs(a.height - b.height) <= within
  }
  static func isStrip(_ r: CGRect, width: CGFloat) -> Bool { r.height <= stripHeight && r.width >= stripShare * width }
  static func atPage(_ r: CGRect, _ page: CGRect, framed: Bool) -> Bool { framed ? page.insetBy(dx: -tolerance, dy: -tolerance).contains(r) : near(r, page) }
  // A full-screen window's own toolbar window read from its place: in the main window's Spaces, at its x and width, its
  // top edge at the main one's top (inside it, Chameleon's 52 pt band; or resting just above it).
  static func toolbarOf(_ w: BehaviourWindow, _ main: BehaviourWindow?) -> Bool {
    guard let main, w.spaces == main.spaces else { return false }
    return abs(w.frame.minX - main.frame.minX) <= 2 && abs(w.frame.width - main.frame.width) <= 2 && w.frame.minY <= main.frame.minY + 2 && w.frame.maxY >= main.frame.minY - 2
  }

  // The design's desired state for the shown app: exactly one main window at the page area (inside it, framed), on
  // screen, in Margin's Space only; no other main-kind window of it in a user Space (but the person's, auxiliary; a
  // minimized one is in the Dock, in no Space's view); no strip of it on screen. What each world adds (Margin's panel in front, Mission Control, …) is its own: see below.
  // The app's main-kind windows: big enough, not a strip, not gone.
  static func mainKind(_ f: BehaviourFacts) -> [BehaviourWindow] {
    f.windows.filter { $0.frame.width >= mainSide && $0.frame.height >= mainSide && !isStrip($0.frame, width: f.stripWidth) && !$0.gone }
  }
  static func judge(_ f: BehaviourFacts, _ o: BehaviourOutcome) -> BehaviourJudgement {
    guard f.running else { return BehaviourJudgement(running: false, mains: [], leftovers: [], strips: [], auxiliary: []) }
    let kept = o.auxiliary ? f.windows.filter(\.kept) : []
    let keptN = Set(kept.map(\.n))
    let kind = mainKind(f)
    // (A window macOS keeps on its Desktop, that Desktop drawn beneath Margin's Space: on screen there, inside the page
    // (decisions/2026-12-21-windowed-apps-beneath.md).)
    let mains = kind.filter { w in !keptN.contains(w.n) && w.onScreen && (w.spaces == [f.marginSpace] || (o.framed && w.inUserSpace && w.spaces.count == 1)) && atPage(w.frame, f.page, framed: o.framed) }
    let main = mains.first
    let leftovers = kind.filter { w in w.n != main?.n && !w.preexisting && !keptN.contains(w.n) && w.inUserSpace && !w.minimized }
    let strips = f.windows.filter { w in w.onScreen && w.visible && isStrip(w.frame, width: f.stripWidth) && !(w.ownToolbar ?? toolbarOf(w, main)) }
    return BehaviourJudgement(running: true, mains: mains, leftovers: leftovers, strips: strips, auxiliary: kept)
  }
}
// What the two worlds still read differently (each its own, on purpose; kept explicit here so a change to one is a
// change seen):
//   - user Spaces: the suite's are the Spaces Mission Control lists as the person's; the stand-in counts any window not
//     parked in a private Space, Margin's Space too (stricter: a second window left in Margin's Space is a leftover).
//   - a strip's width: the suite measures against Margin's window, the stand-in against the display (its page is wider
//     than 0.8 of the display, so its own toolbar windows are known to the world, `ownToolbar`, not read from place).
//   - in front of Margin: the suite reads the window server's order (the main window in front of Margin's panel, the
//     panel on screen, any window of the app over the sidebar in front of it); the stand-in has no order, it reads what
//     the engine let in front (`others`: only a kept window, and never over the sidebar), Mission Control listing
//     Margin's Space only, and the screen not frozen.
//   - a hold: the suite also wants the same state all along (no change of window, Space or strips between reads) and the
//     page card as it was (or settled loading → shown); the stand-in wants every read in the desired state.
//   - running: the suite asks NSWorkspace; the stand-in its process (an app that attempted termination runs on).
//   - `settles`: the suite skips reads within its `seconds` of the copy's line; the stand-in, polled exactly, allows two
//     polls only (host-behaviour-tests.swift `standInSettle`), tighter.
//   - an app's own change mid-hold (ordersOut-after's order-out): the stand-in reads in the very poll of the change,
//     before the engine can answer, and leaves that one read out (host-behaviour-tests.swift `samePollChange`); the
//     suite's reads, 0.5 s apart, land on it only by chance (its expect reads again once Margin's correction is over).
//   - framed: some window-mode scenarios want the main window only inside the page area (AppKit keeps it under the menu
//     bar's band on screen); the stand-in has no band and also asks them at it (host-behaviour-tests.swift `atPageInStandIn`).
