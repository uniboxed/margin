// Margin's own updates in the app, part of the shell's checks (shell/tests/tests.swift): what the core decides carried to
// an engine and back, on a stand-in; what Settings and the notices get; the moment a version is put in place; where
// Margin is and whether it can be replaced; what's put right after it. The rules themselves: margin-core updates/. For
// real, with Sparkle: tools/update-tests/.

import AppKit
import Foundation
import ServiceManagement

private final class FakeEngine: UpdateEngine {
    var says: (UpdateWord) -> Void = { _ in }
    var nightlies = false
    var did: [String] = []
    func look() { did.append("look") }
    func download() { did.append("download") }
    func stop() { did.append("stop") }
    func drop() { did.append("drop") }
    func restart() { did.append("restart") }
}

private final class Kept { var text: String? }

private func updates(_ version: String = "0.2.0", _ kept: Kept = Kept(), fixed: Updates.Fixed = .no, engine: UpdateEngine?) -> Updates {
    var o = Updates.Options()
    (o.version, o.fixed, o.kept, o.keep) = (version, fixed, { kept.text }, { kept.text = $0 })
    (o.now, o.tick, o.quitMost) = ({ 1_800_000_000_000 }, 3600, 3600)
    return Updates(options: o, engine: engine)
}

func updatesTests() {
    let echo = Diagnostics.echo
    Diagnostics.echo = { _ in }
    defer { Diagnostics.echo = echo }
    updatesRun()
    updatesShown()
    updateSwaps()
    updatePlaces()
    updateCares()
}

private func updatesRun() {
    let engine = FakeEngine(), kept = Kept(), u = updates("0.2.0", kept, engine: engine)
    var said: [String] = [], changes = 0, news = 0
    u.onSay = { said.append("\($0) \($1)") }
    u.onChange = { changes += 1 }
    u.onUpdated = { news += 1 }
    u.start()
    check("updates: a first start here says so, and doesn't look at once", news == 1 && engine.did.isEmpty && u.state == "idle" && kept.text?.contains(#""ran":"0.2.0""#) == true, "\(kept.text ?? "nothing kept")")
    u.look()
    check("updates: asked: the engine looks", engine.did == ["look"] && u.state == "looking")
    engine.says(.found("0.2.1", password: false))
    engine.says(.progress(40))
    check("updates: a newer one comes in by itself", engine.did == ["look", "download"] && u.state == "coming" && u.view["part"] as? Int == 40 && u.next == "0.2.1", "\(engine.did)")
    let before = changes
    engine.says(.progress(40))
    check("updates: nothing new: nobody's told", changes == before)
    engine.says(.unpacking)
    engine.says(.staged("0.2.1"))
    engine.says(.staged("0.2.1"))
    check("updates: ready, said once", u.isReady && said == ["update-ready 0.2.1"], "\(said)")
    u.restart()
    u.restart()
    check("updates: Restart to Update, once", engine.did.last == "restart" && engine.did.filter { $0 == "restart" }.count == 1 && u.restarting)
    u.stop()

    let again = updates("0.2.1", kept, engine: FakeEngine())
    var from: String?
    again.onUpdated = { from = again.view["from"] as? String }
    again.start()
    check("updates: the new one's first start knows the one before", from == "0.2.0")
    again.setChannel("nightly")
    check("updates: the channel, kept, the engine told", (again.view["channel"] as? String) == "nightly" && kept.text?.contains("nightly") == true)
    again.stop()

    let odd = FakeEngine(), o = updates("0.2.0", engine: odd)
    o.look()
    odd.says(.found("not a version", password: false))
    check("updates: a feed that names no version ends the look", o.state == "failed" && odd.did == ["look", "stop"], "\(odd.did)")
    o.look()
    odd.says(.needsNewerMac)
    check("updates: a newer one this Mac is too old for", o.state == "system")
    o.look()
    odd.says(.failed("space"))
    check("updates: why it failed, by its name", o.state == "failed" && o.view["why"] as? String == "space")

    let own = updates("0.2.0", fixed: .own, engine: nil), none = updates("0.2.0", engine: nil)
    own.start()
    own.look()
    let met = FakeEngine(), m = updates("0.2.0", Kept(), engine: met)
    func behind() -> [String] { (m.view["behind"] as? [JSONObject] ?? []).compactMap { $0["name"] as? String } }
    m.met("chrome")
    m.met("chrome", needs: "0.2.0")
    check("updates: an extension this Margin is new enough for: nothing", met.did.isEmpty && behind().isEmpty)
    m.met("chrome", needs: "0.3.0")
    m.met("chrome", needs: "0.3.0")
    m.met("firefox", newer: true)
    check("updates: one that needs a newer Margin: looked for once, and said where updates are", met.did == ["look"] && behind() == ["Chrome", "Firefox"], "\(met.did) \(m.view)")
    check("updates: a copy of one's own never looks", own.state == "own" && none.state == "own" && own.view["version"] as? String == "0.2.0")
    own.stop()
    check("updates: which copy is which", ShellUpdates.fixed(["SUFeedURL": "x"], place: true) == .own && ShellUpdates.fixed(nil, place: true) == .own
          && ShellUpdates.fixed(["SUFeedURL": "x", "SUPublicEDKey": "y"], place: true) == .no && ShellUpdates.fixed(["SUFeedURL": "x", "SUPublicEDKey": "y"], place: false) == .place)
}

private func updatesShown() {
    let name = "margin-updates-tests-\(ProcessInfo.processInfo.processIdentifier)", defaults = UserDefaults(suiteName: name)!
    defer { defaults.removePersistentDomain(forName: name) }
    var options = ShellUpdates.Options()
    (options.defaults, options.heals, options.password) = (defaults, false, { true })
    let engine = FakeEngine(), u = updates(engine: engine), shown = ShellUpdates(nil, u, options)
    u.look()
    engine.says(.found("0.2.1", password: true))
    check("updates: one that takes a password is there to be asked for", shown.view["state"] as? String == "there" && shown.view["password"] as? Bool == true && engine.did == ["look", "stop"], "\(shown.view)")
    shown.perform("fetch")
    engine.says(.progress(47))
    check("updates: a download's part in tens", shown.view["part"] as? Int == 40 && shown.view["password"] == nil)
    engine.says(.staged("0.2.1"))
    shown.perform("hide")
    check("updates: the card put away, the version still ready", shown.view["hidden"] as? Bool == true && u.isReady)
    var opened: [String] = []
    shown.opens = { opened.append($0.absoluteString) }
    shown.perform("notes")
    shown.perform("news")
    check("updates: the card's notes are the coming version's, Settings' this one's", opened == ["https://margin.style/changelog/#v0-2-1", "https://margin.style/changelog/#v0-2-0"], "\(opened)")
    shown.perform("restart")
    check("updates: the button restarts", u.restarting && engine.did.last == "restart")
    check("updates: where a nightly's notes are, and where to get a version by hand",
          ShellUpdates.notes("0.2.1.4")?.absoluteString == "https://github.com/uniboxed/margin/releases/tag/nightly"
          && ShellUpdates.page(["state": "failed", "channel": "nightly"])?.absoluteString == "https://github.com/uniboxed/margin/releases/tag/nightly"
          && ShellUpdates.page(["state": "failed", "channel": "stable"])?.absoluteString == "https://github.com/uniboxed/margin/releases/latest")
}

private func updateSwaps() {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("margin-swap-\(UUID().uuidString)"), note = folder.appendingPathComponent("swapping")
    defer { try? FileManager.default.removeItem(at: folder) }
    check("swap: no note, nothing to wait for", !UpdateSwap.isDue(version: "0.2.0", at: note))
    UpdateSwap.leave(version: "0.2.0", at: note)
    check("swap: the same version started right after it quit for a new one", UpdateSwap.isDue(version: "0.2.0", at: note))
    check("swap: ...not the new one, and the note is gone", !UpdateSwap.isDue(version: "0.2.1", at: note) && !FileManager.default.fileExists(atPath: note.path))
    UpdateSwap.leave(version: "0.2.0", at: note)
    check("swap: ...nor much later", !UpdateSwap.isDue(version: "0.2.0", at: note, now: Date().addingTimeInterval(UpdateSwap.fresh + 5)) && !FileManager.default.fileExists(atPath: note.path))
    var steps = 0
    func waits(replacedAt: Int, overAt: Int) -> Bool {
        steps = 0
        return UpdateSwap.waits(replaced: { steps >= replacedAt }, atWork: { steps < overAt }, sleep: { _ in steps += 1 })
    }
    check("swap: waits for the new one", waits(replacedAt: 7, overAt: 9) && steps == 7)
    check("swap: ...no updater at work: goes on at once", !waits(replacedAt: 99, overAt: 0) && steps == 0)
    check("swap: ...it's over without one: goes on", !waits(replacedAt: 99, overAt: 5) && steps == 5)
    check("swap: ...never for longer than it may", !waits(replacedAt: .max, overAt: .max) && steps <= Int(UpdateSwap.most / 0.05) + 1, "\(steps)")
    let app = "/Applications/Margin.app", tool = "Sparkle.framework/Versions/B/Autoupdate"
    check("swap: the updater runs from inside the app it replaces", UpdateSwap.isUpdater("\(app)/Contents/Frameworks/\(tool)", of: app, bundle: "com.unibox.margin"))
    check("swap: ...and from the caches once they changed places", UpdateSwap.isUpdater("/Users/a/Library/Caches/com.unibox.margin/org.sparkle-project.Sparkle/Installation/x/y/Margin.app/Contents/Frameworks/\(tool)", of: app, bundle: "com.unibox.margin"))
    check("swap: ...not another app's, nor another program", !UpdateSwap.isUpdater("/Applications/Other.app/Contents/Frameworks/\(tool)", of: app, bundle: "com.unibox.margin") && !UpdateSwap.isUpdater("\(app)/Contents/MacOS/Margin", of: app, bundle: "com.unibox.margin"))
    check("swap: no updater of Margin's runs in the tests", !UpdateSwap.updaterRuns(for: "com.unibox.margin.nobody"))
}

private func updatePlaces() {
    let files = FileManager.default, root = files.temporaryDirectory.appendingPathComponent("margin-place-\(UUID().uuidString)")
    defer { try? files.removeItem(at: root) }
    func app(_ at: String, _ id: String, _ version: String) -> URL {
        let url = root.appendingPathComponent(at)
        try? files.createDirectory(at: url.appendingPathComponent("Contents"), withIntermediateDirectories: true)
        try? PropertyListSerialization.data(fromPropertyList: ["CFBundleIdentifier": id, "CFBundleVersion": version, "CFBundlePackageType": "APPL"], format: .xml, options: 0).write(to: url.appendingPathComponent("Contents/Info.plist"))
        return url
    }
    func version(_ url: URL) -> String? { NSDictionary(contentsOf: url.appendingPathComponent("Contents/Info.plist"))?["CFBundleVersion"] as? String }
    let from = app("Downloads/Margin.app", "a.margin", "2"), to = root.appendingPathComponent("Applications")
    check("place: a hidden copy macOS runs a download from can't be replaced", !UpdatePlace.canBeReplaced(URL(fileURLWithPath: "/private/var/folders/x/AppTranslocation/y/d/Margin.app")) && UpdatePlace.canBeReplaced(from))
    check("place: one's own folder takes no password, macOS's own does", !UpdatePlace.takesPassword(from) && UpdatePlace.takesPassword(URL(fileURLWithPath: "/System/Applications/Notes.app")))
    let quarantine = Data("0083;00000000;Browser;".utf8)
    _ = quarantine.withUnsafeBytes { setxattr(from.path, "com.apple.quarantine", $0.baseAddress, quarantine.count, 0, 0) }
    let moved = try? UpdatePlace.move(from, to: to, running: { _ in false })
    check("place: moved: a whole copy there, the one here left", moved.map(version) == "2" && version(from) == "2" && (try? files.contentsOfDirectory(atPath: to.path)) == ["Margin.app"])
    check("place: ...which macOS doesn't ask about again", moved.map { getxattr($0.path, "com.apple.quarantine", nil, 0, 0, 0) } == -1)
    func fails(_ running: Bool) -> String {
        do { _ = try UpdatePlace.move(from, to: to, running: { _ in running }); return "moved" } catch UpdatePlace.MoveFailure.taken { return "taken" } catch { return "failed" }
    }
    check("place: one open there is left alone", fails(true) == "taken")
    try? files.removeItem(at: to.appendingPathComponent("Margin.app"))
    _ = app("Applications/Margin.app", "somebody.else", "9")
    check("place: another app by that name too", fails(false) == "taken" && version(to.appendingPathComponent("Margin.app")) == "9")
    try? files.setAttributes([.posixPermissions: 0o500], ofItemAtPath: to.path)
    check("place: a folder that can't be written to: nothing there is changed", ["failed", "taken"].contains(fails(false)) && version(to.appendingPathComponent("Margin.app")) == "9")
    try? files.setAttributes([.posixPermissions: 0o700], ofItemAtPath: to.path)
}

private func updateCares() {
    let runs = "gui/501/com.unibox.margin.helper = {\n\tactive count = 1\n\tstate = running\n\tlast exit code = 78: EX_CONFIG\n}"
    let lost = "gui/501/com.unibox.margin.helper = {\n\tactive count = 0\n\tstate = spawn scheduled\n\truns = 13120\n\tlast exit code = 78: EX_CONFIG\n}"
    let still = "gui/501/com.unibox.margin.helper = {\n\tstate = not running\n\tlast exit code = 0\n}"
    check("care: margin-helper runs, is off, stands still, or macOS can't find it any more",
          UpdateCare.helperState(runs) == .runs && UpdateCare.helperState(nil) == .none && UpdateCare.helperState(still) == .still && UpdateCare.helperState(lost) == .lost)
    check("care: a helper macOS lost is added again, also one it knows nothing of any more; never one the person turned off",
          [.enabled, .notRegistered, .notFound].allSatisfy(UpdateCare.mayAddAgain) && !UpdateCare.mayAddAgain(.requiresApproval))
    let line = "     com.unibox.margin.Extension(0.2.1)\t3CC96202-5DEA-4D26-AE48-381734C2A019\t2026-12-31 09:45:06 +0000\t/Applications/Margin.app/Contents/PlugIns/Margin Extension.appex\n (1 plug-in)"
    let app = URL(fileURLWithPath: "/Applications/Margin.app")
    check("care: Safari's extension listed as this version, from here",
          UpdateCare.isListed(line, app: app, version: "0.2.1") && !UpdateCare.isListed(line, app: app, version: "0.2.0")
          && !UpdateCare.isListed(line, app: URL(fileURLWithPath: "/Users/a/Applications/Margin.app"), version: "0.2.1") && !UpdateCare.isListed("", app: app, version: "0.2.1"))
}
