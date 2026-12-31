// Margin.app's shell end to end, with no browser and nothing on screen: the harness the scenarios share (a stand-in
// for the extension's copies, fake-extension.mts in Node; scripted apps and hot keys), then the link's requests ending on
// evidence against a stalled copy (e2e-link.swift), Margin's own window
// (e2e-hosted.swift) and the hosted parts joined (e2e-glue.swift), the engine on the unit checks' stand-in window manager
// (app/platforms/macos/shell/tests/fake-host-world.swift). The app never activates, nothing is made key, no real hot key
// is taken (FakeKeys).
import AppKit
import WebKit

var failures = 0
var passed = 0
// `check` for scenarios that wrap it in a local one of the same name.
func e2eCheck(_ label: String, _ ok: Bool, _ detail: @autoclosure () -> String = "") { check(label, ok, detail()) }
func check(_ label: String, _ ok: Bool, _ detail: @autoclosure () -> String = "") {
  if ok { passed += 1; print("ok   \(label)") } else { failures += 1; print("FAIL \(label)" + (detail().isEmpty ? "" : ": \(detail())")) }
}
let env = ProcessInfo.processInfo.environment
// How much longer the waits for what does come may run: MARGIN_E2E_SLOW (CI's virtual Macs: 3), 1 on a real Mac. Only
// the deadlines of waits that end on evidence grow; what a check asks for doesn't change.
let slow = max(1, Double(env["MARGIN_E2E_SLOW"] ?? "") ?? 1)
// Motion checks, apart from the behaviour checks (TESTING.md, "Motion and behaviour"): a real-time budget (how fast a
// switch is in place) is a fast machine's to judge, never a behaviour's. MARGIN_MOTION=judge (the default with CI unset:
// a person's Mac, npm run gate; CI's nightly run on our Mac) checks it; MARGIN_MOTION=log (the default under CI) only
// prints what failed. The behaviour around it is always a plain `check`.
let motionJudged: Bool = {
  switch env["MARGIN_MOTION"] ?? "" {
  case "judge": return true
  case "log": return false
  case "": return ["", "0", "false"].contains(env["CI"] ?? "")
  case let other: print("MARGIN_MOTION=\(other): judge or log"); exit(2)
  }
}()
func motion(_ label: String, _ ok: Bool, _ detail: @autoclosure () -> String = "") {
  if motionJudged { return check("motion: \(label)", ok, detail()) }
  guard !ok else { passed += 1; print("ok   motion: \(label)"); return }
  let line = "motion (logged, not judged): \(label)" + (detail().isEmpty ? "" : ": \(detail())")
  print(line)
  if let summary = env["GITHUB_STEP_SUMMARY"], let h = FileHandle(forWritingAtPath: summary) {
    h.seekToEndOfFile(); h.write(Data((line + "\n").utf8)); h.closeFile()
  }
}
let browserPid: pid_t = 77_777
let fakeBundle = "test.margin.fake-safari"

// ---- the stand-in extension -------------------------------------------------------------

final class Fake {
  let process = Process()
  let input = Pipe()
  let output = Pipe()
  var events: [JSONObject] = []
  var heard: ((JSONObject) -> Void)? // (each as it comes)
  private var buffer = Data()

  init() {
    process.executableURL = URL(fileURLWithPath: env["MARGIN_NODE"] ?? "/opt/homebrew/bin/node")
    process.arguments = [env["MARGIN_FAKE_EXTENSION"]!]
    process.standardInput = input
    process.standardOutput = output
    process.standardError = FileHandle.standardError
    output.fileHandleForReading.readabilityHandler = { handle in
      let data = handle.availableData
      DispatchQueue.main.async { MainActor.assumeIsolated { Fake.current?.take(data) } }
    }
    Fake.current = self
  }
  nonisolated(unsafe) static weak var current: Fake?

  func start() throws { try process.run() }

  private func take(_ data: Data) {
    buffer.append(data)
    while let nl = buffer.firstIndex(of: 0x0a) {
      let line = buffer[buffer.startIndex..<nl]
      buffer = Data(buffer[(nl + 1)...])
      if var o = (try? JSONSerialization.jsonObject(with: line)) as? JSONObject {
        if env["MARGIN_APP_VERBOSE"] != nil { print("  fake:", String(decoding: line, as: UTF8.self).prefix(200)) }
        o["_at"] = Date().timeIntervalSince1970 // when it was heard here
        events.append(o)
        heard?(o)
      }
    }
  }

  func tell(_ command: JSONObject) {
    guard var data = jsonText(command) else { return }
    data.append(0x0a)
    input.fileHandleForWriting.write(data)
  }

  // The first event (from `since` on) that matches.
  func first(_ ev: String, since: Int = 0, _ test: (JSONObject) -> Bool = { _ in true }) -> JSONObject? {
    events.dropFirst(since).first { $0["ev"] as? String == ev && test($0) }
  }
  func all(_ ev: String, since: Int = 0, _ test: (JSONObject) -> Bool = { _ in true }) -> [JSONObject] {
    events.dropFirst(since).filter { $0["ev"] as? String == ev && test($0) }
  }

  func stop() { process.terminate() }
}

// `refuse`: each dispatch refused for this reason (as Safari refuses one: "SFErrorDomain 1"), nothing delivered.
final class FakeDispatch: ExtensionDispatch {
  var refuse: String?
  func dispatch(_ name: String, _ info: JSONObject, done: @escaping @MainActor (String?) -> Void) {
    if let refuse { return done(refuse) }
    Fake.current?.tell(["native": ["name": name, "info": info]])
    done(nil)
  }
}

final class ScriptedApps: AppWatch {
  var frontPid: pid_t? = 1
  var onChange: ((String) -> Void)?
  func pids(of bundleId: String) -> Set<pid_t> { bundleId == fakeBundle ? [browserPid] : [] }
  func start() {}
  func stop() {}
  func bringToFront(_ pid: pid_t?) { frontPid = pid; onChange?("app activated") }
}

final class FakeKeys: HotKeyRegistrar {
  var onHit: ((UInt32) -> Void)?
  var onRelease: ((UInt32) -> Void)?
  var held: [UInt32: Combo] = [:]
  func register(_ combo: Combo, id: UInt32) -> Bool { held[id] = combo; return true }
  func unregister(id: UInt32) { held[id] = nil }
  func press(_ text: String) { if let id = held.first(where: { $0.value == Combo.parse(text) })?.key { onHit?(id) } }
}

func until(_ seconds: Double, _ test: () -> Bool) async -> Bool {
  let end = Date().addingTimeInterval(seconds * slow)
  while Date() < end {
    if test() { return true }
    try? await Task.sleep(nanoseconds: 20_000_000)
  }
  return test()
}

// A window of time watched as it is, never scaled by MARGIN_E2E_SLOW: what happens in it is the check (a back-off's asks
// counted against the app's own clock, or nothing at all happening), so a longer one would ask something else.
func watch(_ seconds: Double) async { _ = await until(seconds / slow, { false }) }

func js(_ web: WKWebView, _ code: String) async -> Any? {
  try? await web.callAsyncJavaScript(code, arguments: [:], in: nil, contentWorld: .page)
}

func rect(_ v: Any?) -> CGRect? {
  guard let a = v as? [Any], a.count == 4 else { return nil }
  let n = a.compactMap(num)
  return n.count == 4 ? CGRect(x: n[0], y: n[1], width: n[2], height: n[3]) : nil
}

func waitJS(_ web: WKWebView, _ code: String) async -> Bool {
  for _ in 0..<Int(60 * slow) {
    if await js(web, code) as? Bool == true { return true }
    try? await Task.sleep(nanoseconds: 50_000_000)
  }
  return false
}

func same(_ a: Any?, _ b: Any?) -> Bool {
  guard let a, let b else { return a == nil && b == nil }
  return NSDictionary(dictionary: ["v": a]).isEqual(to: ["v": b])
}

final class Runner: NSObject, NSApplicationDelegate {
  // Exercise AppKit's real wait for hosted cleanup. Decline the final exit so the suite can continue.
  var quitShell: Shell?
  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    guard let shell = quitShell else { return .terminateNow }
    shell.stop {
      self.quitShell = nil
      sender.reply(toApplicationShouldTerminate: false)
    }
    return .terminateLater
  }

  func applicationDidFinishLaunching(_ notification: Notification) {
    if env["MARGIN_APP_VERBOSE"] != nil { Diagnostics.echo = { print("  app:", $0) } }
    Task { @MainActor in
      if env["MARGIN_E2E_ONLY"] == "split" {
        await glueSplitScenario()
        print(failures == 0 ? "all \(passed) split view checks passed" : "\(failures) split view checks failed")
        exit(failures == 0 ? 0 : 1)
      }
      if env["MARGIN_E2E_ONLY"] == "glue" {
        await glueScenario()
        await glueResumeScenario()
        await gluePrivateScenario()
        await glueSplitScenario() // e2e-split.swift
        print(failures == 0 ? "all \(passed) hosting checks passed" : "\(failures) hosting checks failed")
        exit(failures == 0 ? 0 : 1)
      }
      if env["MARGIN_E2E_ONLY"] == "private" {
        await gluePrivateScenario()
        print(failures == 0 ? "all \(passed) private window checks passed" : "\(failures) private window checks failed")
        exit(failures == 0 ? 0 : 1)
      }
      if env["MARGIN_E2E_ONLY"] == "desks" {
        await desksScenario()
        await windowsBackScenario()
        print(failures == 0 ? "all \(passed) Desktop checks passed" : "\(failures) Desktop checks failed")
        exit(failures == 0 ? 0 : 1)
      }
      if env["MARGIN_E2E_ONLY"] == "link" {
        await linkScenario()
        print(failures == 0 ? "all \(passed) link checks passed" : "\(failures) link checks failed")
        exit(failures == 0 ? 0 : 1)
      }
      if env["MARGIN_E2E_ONLY"] == "resilience" {
        await resilienceScenario()
        print(failures == 0 ? "all \(passed) resilience checks passed" : "\(failures) resilience checks failed")
        exit(failures == 0 ? 0 : 1)
      }
      if env["MARGIN_E2E_ONLY"] == "themes" {
        await themesScenario()
        print(failures == 0 ? "all \(passed) theme checks passed" : "\(failures) theme checks failed")
        exit(failures == 0 ? 0 : 1)
      }
      if env["MARGIN_E2E_ONLY"] == "brief" {
        await briefScenario()
        exit(failures == 0 ? 0 : 1)
      }
      if env["MARGIN_E2E_ONLY"] == "store" {
        await storeScenario()
        print(failures == 0 ? "all \(passed) theme store checks passed" : "\(failures) theme store checks failed")
        exit(failures == 0 ? 0 : 1)
      }
      if env["MARGIN_E2E_ONLY"] == "hosted" {
        await hostedScenario()
        print(failures == 0 ? "all \(passed) Margin window checks passed" : "\(failures) Margin window checks failed")
        exit(failures == 0 ? 0 : 1)
      }
      await linkScenario() // e2e-link.swift
      await hostedScenario() // e2e-hosted.swift
      await glueScenario() // e2e-glue.swift
      await glueResumeScenario()
      await gluePrivateScenario()
      await desksScenario() // e2e-desks.swift
      await windowsBackScenario()
      await glueSplitScenario() // e2e-split.swift
      await resilienceScenario() // e2e-resilience.swift
      await themesScenario() // e2e-themes.swift
      await storeScenario() // e2e-store.swift
      await briefScenario() // e2e-brief.swift
      print(failures == 0 ? "all \(passed) end-to-end checks passed" : "\(failures) of \(passed + failures) end-to-end checks failed")
      exit(failures == 0 ? 0 : 1)
    }
  }
}

@main enum E2E {
  static func main() {
    let app = NSApplication.shared
    app.setActivationPolicy(.accessory)
    let runner = Runner()
    app.delegate = runner
    Timer.scheduledTimer(withTimeInterval: 180 * slow, repeats: false) { _ in print("FAIL timed out"); exit(1) }
    withExtendedLifetime(runner) { app.run() }
  }
}
