// A stand-in for Margin.app, made of the app's own update code (app/platforms/macos/updates/, Sparkle too) and nothing
// that hosts or draws: what run.mts updates for real, from a feed on this Mac, to see a version put in place of another.
// Its folder (MarginTestFolder in its Info.plist) is where it says what it does (`log`, a line each) and is told what to
// do (`cmd-…`, a file each). Its bundle ids are its own (com.unibox.margin.updatetest.…): it never touches Margin or its files.

import AppKit
import Darwin
import ServiceManagement

let folder = URL(fileURLWithPath: Bundle.main.object(forInfoDictionaryKey: "MarginTestFolder") as! String, isDirectory: true)
let here = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as! String

func write(_ what: String, _ more: [String: Any] = [:]) {
    var line: [String: Any] = ["what": what, "version": here, "pid": ProcessInfo.processInfo.processIdentifier, "at": Bundle.main.bundlePath]
    line.merge(more) { $1 }
    let data = (try! JSONSerialization.data(withJSONObject: line, options: [.sortedKeys])) + Data("\n".utf8)
    let log = open(folder.appendingPathComponent("log").path, O_WRONLY | O_APPEND | O_CREAT, 0o600)
    data.withUnsafeBytes { _ = Darwin.write(log, $0.baseAddress, data.count) }
    close(log)
}

final class App: NSObject, NSApplicationDelegate {
    var updates: Updates!
    var bundle: BundleWatch!
    var shown: ShellUpdates!

    func applicationDidFinishLaunching(_ notification: Notification) {
        write("started", ["arguments": Array(CommandLine.arguments.dropFirst())])
        Diagnostics.echo = { write("note", ["line": $0]) }
        bundle = BundleWatch(quit: { write("replaced"); NSApp.terminate(nil) })
        var its = Updates.Options()
        its.tick = 0.1
        its.quitMost = 20
        // (Its first look is 20 s after a start: here at once, by a clock that goes 100 times as fast.)
        let began = Date().timeIntervalSince1970 * 1000
        its.now = { began + (Date().timeIntervalSince1970 * 1000 - began) * 100 }
        its.fixed = ShellUpdates.fixed(place: UpdatePlace.canBeReplaced())
        var engine: UpdateEngine?
        if its.fixed == .no { engine = SparkleEngine() }
        updates = Updates(options: its, engine: engine)
        var options = ShellUpdates.Options()
        options.heals = false
        options.move = { try UpdatePlace.move(to: folder.appendingPathComponent("Applications")) }
        shown = ShellUpdates(nil, updates, options)
        shown.startsMoved = { app in write("moved", ["to": app.path]); NSApp.terminate(nil) }
        let change = updates.onChange, say = updates.onSay, updated = updates.onUpdated
        updates.onChange = { [weak self] in change(); self?.tell() }
        updates.onSay = { write("say", ["kind": $0, "next": $1]); say($0, $1) }
        updates.onUpdated = { [weak self] in write("updated", ["from": self?.updates.view["from"] ?? NSNull()]); updated() }
        tell()
        updates.start()
        Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.reads() } }
    }

    func tell() { write("view", ["view": shown.view]) }

    func reads() {
        let all = (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []
        for name in all.filter({ $0.hasPrefix("cmd-") && !$0.hasSuffix("~") }).sorted() {
            let file = folder.appendingPathComponent(name)
            guard let said = try? String(contentsOf: file, encoding: .utf8) else { continue }
            try? FileManager.default.removeItem(at: file)
            let words = said.split(separator: " ").map(String.init)
            switch words[0] {
            case "quit": NSApp.terminate(nil)
            case "nightly", "stable": updates.setChannel(words[0])
            case "byItself": updates.setByItself(words[1] == "on")
            case "view": tell()
            // margin-helper beside it, under a label of its own: added, taken away, asked about, and looked after as each start of
            // Margin does.
            case "helper": helper(words[1])
            case "care": DispatchQueue.global().async { UpdateCare.keepsHelper(updated: words.last == "updated"); Task { @MainActor in write("cared") } }
            default: shown.perform(words[0])
            }
        }
    }

    func helper(_ what: String) {
        let agent = SMAppService.agent(plistName: "\(UpdateCare.helper).plist")
        Task {
            do { if what == "on" { try agent.register() } else if what == "off" { try await agent.unregister() } } catch { write("helper", ["error": "\(error)"]) }
            write("helper", ["status": agent.status.rawValue])
        }
    }

    // As Margin's: what it holds is given back first, which takes as long as MarginTestQuit says; then its note is left. Taken for gone
    // while it ran (UpdateSwap `asked`), it starts the new one itself.
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        let restarts = updates.restarting, asked = !restarts && UpdateSwap.asked(NSAppleEventManager.shared().currentAppleEvent)
        write("quits", ["restarting": restarts, "under": updates.takenForGone || asked])
        let takes = Bundle.main.object(forInfoDictionaryKey: "MarginTestQuit") as? Double ?? 0.1
        DispatchQueue.main.asyncAfter(deadline: .now() + takes) { [self] in
            let under = asked || updates.takenForGone
            if restarts || under || updates.isReady { UpdateSwap.leave(version: here, at: note) }
            Task {
                if under {
                    await UpdateSwap.settled(bundle.started)
                    let open = NSWorkspace.OpenConfiguration()
                    (open.createsNewApplicationInstance, open.activates) = (true, false)
                    do { _ = try await NSWorkspace.shared.openApplication(at: Bundle.main.bundleURL, configuration: open) } catch { write("lost", ["error": "\(error)"]) }
                }
                write("gone", ["under": under])
                NSApp.reply(toApplicationShouldTerminate: true)
            }
        }
        return .terminateLater
    }
}

let note = folder.appendingPathComponent("swapping")
if UpdateSwap.isDue(version: here, at: note) { write("waits") }
UpdateSwap.standsBack(note: note)
let app = App()
NSApplication.shared.setActivationPolicy(.accessory)
NSApplication.shared.delegate = app
NSApplication.shared.run()
