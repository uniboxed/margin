// The Safari a Margin's first message to the extension must wait for (ExtensionLink.swift `SafariDispatch.quitting`):
// the one the last Margin asked to quit, or the one this launch's recovery will quit, part of tests.swift's run.
import Foundation

extension Tests {
  static func safariDispatchTests() {
    func app(_ pid: Int32, _ bundle: String = safariIdentifier, at: Double? = 1000, asked: Bool? = nil) -> HostMarker.App {
      HostMarker.App(pid: pid, bundleId: bundle, launchedAt: at, quitAsked: asked)
    }
    func marker(_ writer: Int32, _ apps: [HostMarker.App]) -> HostMarker {
      var m = HostMarker(pid: writer)
      m.apps = apps
      return m
    }
    let safari: [(pid: pid_t, launchedAt: Double?)] = [(pid: 50, launchedAt: 1000.5)]
    check("dispatch: a gone Margin's Safari, asked to quit: waited for",
          SafariDispatch.quitting(marker(7, [app(50, asked: true)]), ownPid: 9, writerRuns: false, running: safari) == 50)
    check("dispatch: a gone Margin's Safari, not asked (it ended without its quit): the recovery takes it back, so never waited for",
          SafariDispatch.quitting(marker(7, [app(50)]), ownPid: 9, writerRuns: false, running: safari) == nil)
    var again = marker(7, [app(50)])
    again.backAt = 5000
    check("dispatch: ...one that ended soon after it had taken it back itself: the recovery quits it, so waited for",
          SafariDispatch.quitting(again, ownPid: 9, writerRuns: false, now: Date(timeIntervalSince1970: 5030), running: safari) == 50
          && SafariDispatch.quitting(again, ownPid: 9, writerRuns: false, now: Date(timeIntervalSince1970: 9000), running: safari) == nil)
    check("dispatch: this Margin's own Safari, not asked: never waited for",
          SafariDispatch.quitting(marker(9, [app(50)]), ownPid: 9, writerRuns: false, running: safari) == nil)
    check("dispatch: this Margin's own Safari, asked as it quits: waited for",
          SafariDispatch.quitting(marker(9, [app(50, asked: true)]), ownPid: 9, writerRuns: false, running: safari) == 50)
    check("dispatch: another Margin's, still running: its Safari is its own",
          SafariDispatch.quitting(marker(7, [app(50, asked: true)]), ownPid: 9, writerRuns: true, running: safari) == nil)
    check("dispatch: a Safari started since (its pid used again, another launch): not the marker's",
          SafariDispatch.quitting(marker(7, [app(50, asked: true)]), ownPid: 9, writerRuns: false, running: [(pid: 50, launchedAt: 1300)]) == nil)
    check("dispatch: no launch time in the record, or none read: not taken for it",
          SafariDispatch.quitting(marker(7, [app(50, at: nil, asked: true)]), ownPid: 9, writerRuns: false, running: safari) == nil
          && SafariDispatch.quitting(marker(7, [app(50, asked: true)]), ownPid: 9, writerRuns: false, running: [(pid: 50, launchedAt: nil)]) == nil)
    check("dispatch: another app of the marker: not Safari",
          SafariDispatch.quitting(marker(7, [app(50, "com.apple.Notes", asked: true)]), ownPid: 9, writerRuns: false, running: safari) == nil)
    // Whether a Safari still runs is its process's word, not NSWorkspace's list, which lags an exit (the real Mac
    // 2026-12-20 16:15:07.820: a message sent to a Safari gone 59 ms before started a new one).
    let child = Process()
    child.executableURL = URL(fileURLWithPath: "/usr/bin/true")
    let ran = (try? child.run()) != nil
    if ran { child.waitUntilExit() }
    check("dispatch: a process that exited (reaped): not running; this one: running; no pid: not running",
          ran && !processLives(child.processIdentifier) && processLives(getpid()) && !processLives(0))
  }
}
