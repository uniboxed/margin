// The Safari a Margin's first message to the extension must wait for (ExtensionLink.swift `SafariDispatch.quitting`):
// the one the last Margin asked to quit, or the one this launch's recovery will quit, part of tests.swift's run.
import Foundation

extension Tests {
  static func safariDispatchTests() {
    func app(_ pid: Int32, _ bundle: String = safariIdentifier, at: Double? = 1000, asked: Bool? = nil) -> HostMarker.App {
      HostMarker.App(pid: pid, bundleId: bundle, launchedAt: at, quitAsked: asked)
    }
    func marker(_ writer: Int32, _ apps: [HostMarker.App]) -> HostMarker {
      var m = HostMarker(pid: writer, marginSpace: nil)
      m.apps = apps
      return m
    }
    let safari: [(pid: pid_t, launchedAt: Double?)] = [(pid: 50, launchedAt: 1000.5)]
    check("dispatch: a gone Margin's Safari, asked to quit: waited for",
          SafariDispatch.quitting(marker(7, [app(50, asked: true)]), ownPid: 9, writerRuns: false, running: safari) == 50)
    check("dispatch: a gone Margin's Safari, not asked (its quit cut short): the recovery quits it, so waited for too",
          SafariDispatch.quitting(marker(7, [app(50)]), ownPid: 9, writerRuns: false, running: safari) == 50)
    check("dispatch: this Margin's own Safari, not asked: never waited for",
          SafariDispatch.quitting(marker(9, [app(50)]), ownPid: 9, writerRuns: false, running: safari) == nil)
    check("dispatch: this Margin's own Safari, asked as it quits: waited for",
          SafariDispatch.quitting(marker(9, [app(50, asked: true)]), ownPid: 9, writerRuns: false, running: safari) == 50)
    check("dispatch: another Margin's, still running: its Safari is its own",
          SafariDispatch.quitting(marker(7, [app(50, asked: true)]), ownPid: 9, writerRuns: true, running: safari) == nil)
    check("dispatch: a Safari started since (its pid used again, another launch): not the marker's",
          SafariDispatch.quitting(marker(7, [app(50)]), ownPid: 9, writerRuns: false, running: [(pid: 50, launchedAt: 1300)]) == nil)
    check("dispatch: no launch time in the record, or none read: not taken for it",
          SafariDispatch.quitting(marker(7, [app(50, at: nil)]), ownPid: 9, writerRuns: false, running: safari) == nil
          && SafariDispatch.quitting(marker(7, [app(50)]), ownPid: 9, writerRuns: false, running: [(pid: 50, launchedAt: nil)]) == nil)
    check("dispatch: another app of the marker: not Safari",
          SafariDispatch.quitting(marker(7, [app(50, "com.apple.Notes")]), ownPid: 9, writerRuns: false, running: safari) == nil)
  }
}
