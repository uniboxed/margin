// The real-screen suite (docs/HOSTING-CORE.md, "Behaviour classes and the test framework"; tools/screen-tests/README.md).
// Run by run.sh (npm run test:screen), one part per process:
//   screen-suite --part <name> --margin <Margin.app> --apps <the Chameleon copies' folder> [--real-apps] [--front level|order]
//   screen-suite --dry-run [--real-apps] [--part <name>]   each part's scenarios and steps, touching nothing
//   screen-suite --list-parts [--real-apps]                the parts' names, one a line
//   screen-suite --self-check                              the verdict rules that need no screen (Verdicts.swift)
//   screen-suite --restore                                 puts the Mac back from the state file of a part that was killed
// It runs only if the Mac has been idle for 180 s and isn't locked (the suite's own posts of the part before left out),
// checks for 60 s of idle before each step, and at the first sign of the person it stops and puts everything back.
// Never in CI: it needs the real screen.
import AppKit
setvbuf(stdout, nil, _IONBF, 0)
_ = t0 // (the run's clock starts here)

let args = Array(CommandLine.arguments.dropFirst())
func value(_ flag: String) -> String? { args.firstIndex(of: flag).flatMap { $0 + 1 < args.count ? args[$0 + 1] : nil } }
let dryRun = args.contains("--dry-run"), withReal = args.contains("--real-apps")
let buildDir = value("--build") ?? (URL(fileURLWithPath: CommandLine.arguments[0]).deletingLastPathComponent().path)
statePath = buildDir + "/state.json"
handoffPath = buildDir + "/handoff.json"
builtApps = value("--apps") ?? buildDir + "/apps.noindex" // (a .noindex folder: Spotlight never lists the copies)
let builtMargin = value("--margin") ?? ""
let allParts: [Part]
switch value("--part") {
case "real-native" where withReal:
  allParts = [nativeAppsPart()]
case "app-toolbar":
  allParts = [Part(name: "app-toolbar", scenarios: [behaviourSetup] + ["clipped-strip", "attached-strip"].map { name in
    behaviours.first { $0.name == name }!
  }, realApps: false)]
case "app-input":
  allParts = [Part(name: "app-input", scenarios: [behaviourSetup,
    Scenario(name: "hosted-input", title: "Click the hosted app, frame and sidebar with the app active",
             copies: [plainCopy], steps: [.clicks(plainCopy)], estimate: 45)], realApps: false)]
case "app-relaunch":
  allParts = [
  Part(name: "app-relaunch", scenarios: [behaviourSetup,
    Scenario(name: "resume-hosted", title: "Quit twice with a full-screen test document selected",
             copies: [1], steps: [.relaunch(1)], estimate: 70)], realApps: false)
  ]
default:
  allParts = parts(realApps: withReal, twoDisplays: value("--part") == "app-displays")
}

if args.contains("--list-parts") { for p in allParts { print(p.name) }; exit(0) }
// The verdict rules that need no screen (Verdicts.swift), against lines of real runs: nothing touched.
if args.contains("--self-check") { exit(selfCheck() ? 0 : 1) }

// ---- the plan: exactly what a part does (printed first by every run, and alone by --dry-run) ----
func plan(_ p: Part) {
  let est = p.scenarios.reduce(0) { $0 + $1.estimate }
  print("PART \(p.name) (about \(Int(est / 60)) min \(Int(est) % 60) s; hard limit \(Int(hardLimit / 60)) min)")
  if p.name == "real-native" { print("  Requires Margin closed and no existing items or running instances of the four applications.") }
  print("  Margin: \(builtMargin.isEmpty ? "(--margin not given)" : builtMargin)\(FileManager.default.fileExists(atPath: builtMargin + "/Contents/MacOS") ? "" : " (NOT FOUND: a real run refuses)"); the running Margin quit first, opened again in the background after if it was running")
  print("  Margin's defaults written (each recorded and put back): MarginDevHooks YES, MarginPrepareBrowser NO, MarginResumeLast NO (deleted for a relaunch step), MarginFront (deleted unless --front); \(themeKey) recorded and put back")
  let used = Set(p.scenarios.flatMap(\.copies))
  if !used.isEmpty || !p.realApps {
    print("  test apps: Chameleon copies \(copies.map { "\($0.n)" }.joined(separator: ", ")) copied from \(builtApps) into ~/Applications (\(copies.map { "\($0.name).app" }.joined(separator: ", "))), registered with LaunchServices, removed after with their saved state; their own defaults (test.margin.chameleon.N: Chameleon* switches, ChameleonLog, NSQuitAlwaysKeepsWindows for priming) put back; logs in \(logFolder)")
  }
  if p.realApps {
    let inst = p.personsApps
    print("  THE PERSON'S OWN APPS: \(inst.map { "\($0.name) (\($0.bundle))" }.joined(separator: ", "))\(p.apps == nil && realApps.count > inst.count ? "; skipped (not installed, or Safari not running: a test never launches it, it would restore the person's windows): \(realApps.filter { r in !inst.contains { $0.bundle == r.bundle } }.map(\.name).joined(separator: ", "))" : "")")
    if p.name == "real-native" {
      print("    running state, windows and library items recorded. No app preferences read or written. Apps may save their own window state.")
    } else {
      print("    recorded first: running or not, pid, windows (numbers, bounds, Spaces), saved-state defaults keys (window frames, full screen, restoration: read with `defaults export`), Margin's library items for each")
    }
    print("    touched through Margin's dev hook (host, show); `real-apps-windowed` alone also clicks: HostsMachine's title bar and Calculator's display, three times each; no key is posted; none of their windows or tabs closed by the suite")
    print("    after: apps that weren't running quit politely (never forced); apps that were left running; Margin's items removed only for apps that had none before")
    if p.name != "real-native" { print("    changed saved-state keys written back, read again, differences reported") }
  } else {
    print("  events posted: clicks and plain keys only on its own Chameleon copies and on Margin's own window (checked on the window list first), Escape; ⌃←/⌃→ (Mission Control's move-a-Space keys, only if they're the default and only Desktops are between); ⌃⌥ and ⌃⌥⇧ + arrows (Margin.app's split keys, split-drop), Control, Option, Shift and Fn checked released after each")
    if p.scenarios.contains(where: { $0.steps.contains { if case .asksClose = $0 { return true }; return false } }) {
      print("  close-asks: rows closed through Margin's dev hook only (`ui tab.close`); Accessibility presses ONLY in a Chameleon copy's own windows (its question's Save / Don't Save / Cancel buttons, by their identifiers, and its own close button to put it back); a copy whose question holds its quit is force-quit (the suite's own test app); its own defaults get NSQuitAlwaysKeepsWindows NO (put back with them)")
    }
  }
  let selection = p.name == "app-switching" || p.name == "app-displays" ? ", or a verified Chameleon document on the starting display" : ""
  print("  window-server writes: select Margin's Space or restore the starting Space\(selection)")
  for s in p.scenarios {
    print("  SCENARIO \(s.name): \(s.title)\(s.copies.isEmpty ? "" : " [Chameleon \(s.copies.map(String.init).joined(separator: ", "))]")")
    for (i, st) in s.steps.enumerated() { print("    \(i + 1). \(st.text)") }
  }
  print("  then: everything put back (Margin quit, test apps quit and removed, defaults as they were, Margin reopened --background if it was running, the starting Space current and verified, the pointer back, modifiers checked released), and a summary: PASS/FAIL/SKIP per step and Margin's log lines")
}
let selected = value("--part").map { name in allParts.filter { $0.name == name } } ?? allParts
if dryRun {
  print("DRY RUN: nothing is touched. \(allParts.count) part(s), each its own process under a \(Int(hardLimit / 60))-minute limit; it starts only if the Mac has been idle \(Int(startIdle)) s and isn't locked (now: idle \(Int(hidIdle())) s, \(locked() ? "LOCKED" : "unlocked"), Accessibility \(canPost ? "granted: clicks and keys are real" : "NOT granted: the click and key steps are skipped"))")
  for p in selected { plan(p) }
  exit(0)
}

// ---- --restore: a part killed from outside, put back from its state file ----
if args.contains("--restore") {
  guard let b = loadState() else { print("no state file at \(statePath): nothing to put back"); exit(0) }
  before = b
  restore("--restore, from \(statePath)")
  exit(cleanupFailed ? 7 : 0)
}

// ---- a part ----
guard let part = selected.first, value("--part") != nil else { print("give --part <name> (one of \(allParts.map(\.name).joined(separator: ", "))), --dry-run, --list-parts or --restore"); exit(64) }
plan(part)
// Before AppKit is initialized, screensHaveSeparateSpaces can report
// false even with two independent Space lists. No window or activation.
if part.name == "app-switching" || part.name == "app-displays" || part.name == "real-native" {
  _ = NSApplication.shared
  NSApp.setActivationPolicy(.accessory)
}
if part.name == "app-displays", NSScreen.screens.count != 2 || !NSScreen.screensHaveSeparateSpaces {
  print("REFUSED: app-displays requires two displays with separate Spaces (nothing done)")
  exit(3)
}
guard FileManager.default.fileExists(atPath: builtMargin + "/Contents/MacOS") else { print("ABORT: no Margin.app at '\(builtMargin)' (--margin): nothing done"); exit(64) }
loadHandoff(handoffPath)
guard !locked() else { log("REFUSED: the Mac is locked (nothing done)"); exit(3) }
guard userIdle() >= startIdle else { log("REFUSED: the Mac is in use (idle \(Int(userIdle())) s, \(Int(startIdle)) needed): nothing done"); exit(3) }
guard loadState() == nil else { log("ABORT: a state file from a run that wasn't put back is there (\(statePath)): run `run.sh --restore` first; nothing done"); exit(7) }
if part.name == "real-native" {
  guard currentSelections() != nil, allMargins().isEmpty, nativeApps.allSatisfy({ isInstalled($0.bundle) && app($0.bundle) == nil &&
    libraryItems($0.bundle) == 0 }) else {
    log("REFUSED: real-native needs Margin and its test apps closed, all installed and no existing test app items")
    exit(3)
  }
}
let usesCopies = !part.realApps
if usesCopies {
  guard copies.allSatisfy({ !FileManager.default.fileExists(atPath: $0.installed) && app($0.id) == nil }) else { log("ABORT: a Chameleon copy is installed or running already: nothing done"); exit(7) }
  guard copies.allSatisfy({ FileManager.default.fileExists(atPath: "\(builtApps)/\($0.name).app") }) else { log("ABORT: the Chameleon copies aren't built in \(builtApps) (apps/Chameleon/build.sh): nothing done"); exit(7) }
}
log("idle \(Int(userIdle())) s; this suite \(canPost ? "may" : "may NOT") post events (Accessibility)")
// (The person's apps recorded with their own Margin quit first: an app it hosts quits with it, and isn't theirs to
// record as running.)
let marginBefore = app(marginId)
if part.realApps, let m = marginBefore {
  log("quitting the running Margin before recording the person's apps")
  guard quitMarginAndWait(m, timeout: 20) else { log("ABORT: Margin did not exit. No test apps opened."); exit(7) }
  spin(3)
}
recordBefore(part: part.name, built: builtMargin, realApps: part.realApps ? part.personsApps : [])
startFullScreen = fullScreenSpaces() // (live resize: Mission Control's full-screen Spaces before the run)
if part.realApps, let m = marginBefore { before.marginPath = m.bundleURL?.path; saveState() }
log("before: Margin \(before.marginPath == nil ? "not running" : "running"); Mission Control \(before.mcCount) Spaces; Space \(before.home); defaults " + marginKeys.map { "\($0) '\(before.marginDefaults[$0]?.prefix(20) ?? "")'" }.joined(separator: " "))
for r in before.realApps { log("before: \(describe(r))") }
logStart = Date()
startWatchdog()
if usesCopies { installCopies() }
spin(1)
let runner = Runner()
runner.built = builtMargin
runner.wantFront = value("--front").flatMap { ["level", "order"].contains($0) ? $0 : nil }
runner.members = args.contains("--members") // (MarginTiles NO: the members' route, measured beside the tiles')
for s in part.scenarios {
  currentScenario = s.name
  log("SCENARIO \(s.name): \(s.title)")
  var native = NativeSequence()
  for step in s.steps {
    guard part.name == "real-native" else { runner.run(step); continue }
    guard let st = native.next(step) else { continue }
    let mark = results.count
    runner.run(st)
    if case .host(let target) = st, before.nativeLaunches?[target.id] != nil { native.launched.insert(target.id) }
    if !native.stopped, results.dropFirst(mark).contains(where: { $0.ok != true }) {
      native.stopped = true
      log("Stopping the native sequence after a failed check. Only quit and restoration remain.")
    }
  }
}
restore("done")
if cleanupFailed { exit(7) }
exit(results.contains { $0.ok == false } ? 1 : 0)
