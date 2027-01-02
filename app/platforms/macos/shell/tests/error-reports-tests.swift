// Margin's error reports (ErrorReports.swift, docs/ERROR-REPORTS.md), part of the shell's checks (tests.swift): only a place in
// Margin's own code is ever kept or sent, nothing before the person said so, asked once in each version and only where it
// can be seen, and thrown away when they don't want it. The server's side: tests/error-reports.test.ts.

import AppKit
import Foundation

private final class ErrorsRig {
    static let address = URL(string: "https://errors.test/")!
    let defaults: UserDefaults, suite = "margin-error-reports-\(UUID().uuidString)", crashes: URL
    var now = Date(timeIntervalSince1970: 1_800_000_000), said: ErrorReports.Sent = .taken
    var sent: [String] = []
    init() {
        defaults = UserDefaults(suiteName: suite)!
        crashes = FileManager.default.temporaryDirectory.appendingPathComponent(suite, isDirectory: true)
        try? FileManager.default.createDirectory(at: crashes, withIntermediateDirectories: true)
    }
    func reports(margin: String = "0.2.2") -> ErrorReports {
        var o = ErrorReports.Options()
        (o.margin, o.macos, o.defaults, o.crashes, o.bundle) = (margin, "27.3.1", defaults, crashes, "com.unibox.margin")
        (o.first, o.every, o.again) = (3600, 3600, 0.02)
        o.now = { [unowned self] in now }
        o.sends = { [unowned self] url, body in
            sent.append(url == Self.address ? String(decoding: body, as: UTF8.self) : "elsewhere")
            return said
        }
        return ErrorReports(Self.address, o)
    }
    func until(_ seconds: Double = 3, _ ok: () -> Bool) -> Bool {
        let limit = Date().addingTimeInterval(seconds)
        while !ok(), Date() < limit { RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
        return ok()
    }
    func rests(_ seconds: Double = 0.15) { RunLoop.main.run(until: Date().addingTimeInterval(seconds)) }
    func crash(_ name: String, _ text: String, at: Date) {
        let file = crashes.appendingPathComponent(name)
        try? text.write(to: file, atomically: true, encoding: .utf8)
        try? FileManager.default.setAttributes([.modificationDate: at], ofItemAtPath: file.path)
    }
    func ends() {
        defaults.removePersistentDomain(forName: suite)
        try? FileManager.default.removeItem(at: crashes)
    }
}

// (As macOS writes one: a line about it, then all of it. Another app's frames, names, paths and the person's own words are in it.)
private func crashText(bundle: String = "com.unibox.margin", type: String = "309", version: String = "0.2.1", thread: String = "\"faultingThread\":1,") -> String {
    """
    {"app_name":"Margin","timestamp":"2027-01-05 16:10:37.00 -0500","app_version":"\(version)","bundleID":"\(bundle)","bug_type":"\(type)","incident_id":"11111111-2222-3333-4444-555555555555"}
    {"userID":501,"procPath":"/Users/somebody/Applications/Margin.app/Contents/MacOS/Margin","crashReporterKey":"AAAA-BBBB",\(thread)
    "threads":[{"frames":[{"imageOffset":7,"imageIndex":1}]},{"frames":[{"imageOffset":228184,"symbol":"_dispatch_assert_queue_fail","imageIndex":0},{"imageOffset":2344464,"symbol":"AXPaneFocus.attr(_:_:)","imageIndex":1},{"imageOffset":5,"imageIndex":9},{"imageOffset":1988320,"imageIndex":1}]}],
    "usedImages":[{"name":"libdispatch.dylib"},{"name":"Margin","path":"/Users/somebody/Applications/Margin.app"}],
    "asi":{"libsystem":["https://example.com/private"]}}
    """
}

func errorReportsTests() {
    let echo = Diagnostics.echo, onWarn = Diagnostics.onWarn
    Diagnostics.echo = { _ in }
    defer { (Diagnostics.echo, Diagnostics.onWarn) = (echo, onWarn) }
    errorPlaces()
    errorCrashes()
    errorsAsked()
    errorsSent()
    errorsInMargin()
}

private func errorPlaces() {
    func fits(_ kind: MarginError.Kind, _ at: String...) -> Bool { MarginError(kind, at, margin: "0.2.2") != nil }
    check("errors: a place in Margin's code", fits(.warn, "HostEngine.swift:2121") && fits(.warn, "Shell+Ask.swift:7") && fits(.card, "silent") && fits(.script, "overlay.js:12:345") && fits(.crash, "Margin+2344464", "Margin+1"))
    let others: [(MarginError.Kind, String)] = [(.warn, "couldn't open https://example.com"), (.warn, "/Users/somebody/A.swift:1"), (.warn, "A.swift:1\n"), (.warn, "x\nA.swift:1"), (.warn, "A.swift:0"), (.warn, "A.swift"), (.warn, ""),
                                                (.card, "quit"), (.card, "accessibility"), (.card, "Notes"), (.script, "https://example.com/a.js:1:1"), (.crash, "Safari+12"), (.crash, "Margin+0")]
    let taken = others.filter { fits($0.0, $0.1) }
    check("errors: nothing else is one", taken.isEmpty && !fits(.warn, "A.swift:1", "B.swift:2") && MarginError(.warn, [], margin: "0.2.2") == nil && MarginError(.warn, ["A.swift:1"], margin: "dev") == nil
        && MarginError(.crash, Array(repeating: "Margin+1", count: MarginError.most + 1), margin: "0.2.2") == nil, "\(taken)")
    check("errors: sent nowhere by a copy built here, or to a place that's no https one", ErrorReports.address([:]) == nil && ErrorReports.address(["MarginErrors": ""]) == nil && ErrorReports.address(["MarginErrors": "http://errors.test/"]) == nil
        && ErrorReports.address(["MarginErrors": "https://errors.test/"]) == ErrorsRig.address && ErrorReports.address() == nil)
    check("errors: macOS's version, never its build", [ErrorReports.macos(.init(majorVersion: 27, minorVersion: 3, patchVersion: 1)), ErrorReports.macos(.init(majorVersion: 27, minorVersion: 4, patchVersion: 0))] == ["27.3.1", "27.4"]
        && MarginError.fits(ErrorReports.macos(), MarginError.system), ErrorReports.macos())
}

private func errorCrashes() {
    let read = { ErrorReports.crash($0, bundle: "com.unibox.margin") }
    check("errors: a crash is how far into Margin's own file it was, and the version it was", read(crashText()) == MarginError(.crash, ["Margin+2344464", "Margin+1988320"], margin: "0.2.1"), "\(String(describing: read(crashText())))")
    check("errors: an exception's own places first", read(crashText(thread: "\"faultingThread\":1,\"lastExceptionBacktrace\":[{\"imageOffset\":42,\"imageIndex\":1}],"))?.at == ["Margin+42"])
    check("errors: a report of another app, of a hang, with no place of Margin's, or broken off", read(crashText(bundle: "com.example.other")) == nil && read(crashText(type: "298")) == nil
        && read(crashText(thread: "\"faultingThread\":7,")) == nil && read(crashText(version: "dev")) == nil && read(String(crashText().prefix(400))) == nil && read("") == nil && read("{}\n[]") == nil)
    let r = ErrorsRig(), first = r.reports()
    defer { r.ends() }
    r.crash("Margin-2027-01-01-100000.ips", crashText(), at: r.now.addingTimeInterval(-3600))
    first.start()
    r.rests()
    check("errors: a crash from before the first start with them isn't one of theirs", first.waiting.isEmpty)
    first.stop()
    r.crash("Margin-2027-01-05-161037.ips", crashText(), at: r.now.addingTimeInterval(60))
    r.crash("Other-2027-01-05-161037.ips", crashText(version: "9.9.9"), at: r.now.addingTimeInterval(60))
    r.now += 120
    let second = r.reports()
    second.start()
    check("errors: one since the last start is", r.until { second.waiting.count == 1 } && second.waiting.keys.first?.kind == .crash, "\(second.waiting)")
    second.stop()
    r.now += 120
    let third = r.reports()
    third.start()
    r.rests()
    check("errors: and is counted once", third.waiting.isEmpty || third.waiting.values.allSatisfy { $0 == 1 }, "\(third.waiting)")
    // Written only once Margin runs again: read with its next look, which asks then.
    var asked = 0
    third.asks = { asked += 1; return true }
    r.crash("Margin-2027-01-05-171500.ips", crashText(thread: "\"faultingThread\":0,"), at: r.now.addingTimeInterval(20))
    r.now += ErrorReports.asksAfter + 60
    third.checks()
    check("errors: one written after Margin started again: read as it looks the next time, and asked about", r.until { asked == 1 } && third.waiting.keys.contains { $0.at == ["Margin+7"] }, "\(third.waiting) \(asked)")
    let times = third.waiting
    r.now += 60
    third.checks()
    r.rests()
    check("errors: ...and counted once", third.waiting == times && asked == 1, "\(third.waiting)")
    third.stop()
    let none = r.reports()
    none.answers(false)
    r.crash("Margin-2027-01-06-100000.ips", crashText(), at: r.now.addingTimeInterval(60))
    r.now += 120
    none.start()
    r.rests()
    none.stop()
    none.answers(true)
    r.now += 120
    let after = r.reports()
    after.start()
    r.rests()
    check("errors: nor one from while the person wanted none sent, once they do", none.waiting.isEmpty && after.waiting.isEmpty && r.sent.isEmpty, "\(after.waiting)")
    after.stop()
}

private func errorsAsked() {
    let r = ErrorsRig(), e = r.reports()
    defer { r.ends() }
    var asked = 0, sees = false
    e.asks = { asked += sees ? 1 : 0; return sees }
    e.start()
    e.look()
    check("errors: nothing went wrong, nothing is asked", asked == 0)
    var o = Updates.Options()
    (o.version, o.fixed, o.kept, o.keep) = ("0.2.0", .own, { nil }, { _ in })
    ShellUpdates(nil, Updates(options: o, engine: nil)).perform("https://example.com/private") // (which logs that it can't)
    let warned = e.waiting.keys.first?.at.first ?? ""
    check("errors: a warning is the line it came from, none of its words", e.waiting.count == 1 && warned.range(of: #"^ShellUpdates\.swift:\d+$"#, options: .regularExpression) != nil, "\(e.waiting)")
    e.happened(.warn, "HostEngine.swift:2121")
    e.happened(.warn, "HostEngine.swift:2121")
    e.card("")
    e.card("quit")
    sees = true
    e.look()
    r.rests()
    check("errors: not asked on the first day", asked == 0 && r.sent.isEmpty && e.waiting.count == 3, "\(e.waiting)")
    r.now += ErrorReports.asksAfter + 1
    sees = false
    e.look()
    e.look()
    r.rests()
    check("errors: the question waits till it can be seen", asked == 0 && r.sent.isEmpty)
    sees = true
    check("errors: then it's asked, once", r.until { asked == 1 } && { e.look(); r.rests(); return asked == 1 }(), "\(asked)")
    check("errors: and nothing is sent before the answer", r.sent.isEmpty && e.answer == nil)
    check("errors: what waits is kept for the next start", r.until { r.defaults.array(forKey: ErrorReports.waitingKey)?.count == 3 })
    e.stop()
    let again = r.reports(), next = r.reports(margin: "0.2.3")
    for its in [again, next] { its.asks = { asked += 1; return true } }
    again.start()
    again.look()
    r.rests()
    check("errors: the next start has them, and asks nothing again", again.waiting.values.sorted() == [1, 1, 2] && asked == 1, "\(again.waiting)")
    again.stop()
    next.start()
    next.look()
    check("errors: a new version asks once more", r.until { asked == 2 })
    var drawn = 0
    next.onAnswer = { drawn += 1 }
    next.answers(false)
    r.rests()
    check("errors: Don't Send throws them away", next.waiting.isEmpty && r.sent.isEmpty && next.answer == false && drawn == 1 && r.defaults.object(forKey: ErrorReports.waitingKey) == nil)
    next.happened(.warn, "HostEngine.swift:2121")
    next.look()
    r.rests()
    check("errors: and nothing is kept, asked or sent from then on", next.waiting.isEmpty && asked == 2 && r.sent.isEmpty)
    next.stop()

    // Warnings alone, which nobody saw anything of: no question. Full of them, there's room for what somebody did see.
    let other = ErrorsRig(), quiet = other.reports()
    defer { other.ends() }
    var said = 0
    quiet.asks = { said += 1; return true }
    quiet.start()
    for line in 1...30 { quiet.happened(.warn, "HostEngine.swift:\(line)") }
    other.now += ErrorReports.asksAfter + 1
    quiet.look()
    other.rests()
    check("errors: warnings alone: no question", said == 0 && quiet.waiting.count == 20, "\(said), \(quiet.waiting.count)")
    quiet.card("start")
    check("errors: ...a card among them: it has a warning's place", quiet.waiting.count == 20 && quiet.waiting.keys.contains { $0.kind == .card }, "\(quiet.waiting.count)")
    quiet.look()
    check("errors: ...and the question comes", other.until { said == 1 })
    quiet.stop()
}

private func errorsSent() {
    let r = ErrorsRig(), e = r.reports()
    defer { r.ends() }
    e.start()
    e.happened(.warn, "HostEngine.swift:2121")
    e.happened(.warn, "HostEngine.swift:2121")
    e.card("silent")
    e.answers(true)
    let body = #"{"errors":[{"at":["HostEngine.swift:2121"],"kind":"warn","margin":"0.2.2","times":2},{"at":["silent"],"kind":"card","margin":"0.2.2","times":1}],"macos":"27.3.1"}"#
    check("errors: Send sends the places, the two versions, and nothing else", r.until { r.sent == [body] && e.waiting.isEmpty }, "\(r.sent)")
    e.look()
    r.rests()
    check("errors: once", r.sent.count == 1 && r.defaults.object(forKey: ErrorReports.waitingKey) == nil)
    r.said = .later
    e.happened(.warn, "HostEngine.swift:2121")
    e.look()
    check("errors: kept for later when it can't be sent", r.until { r.sent.count == 2 } && { r.rests(0.05); return e.waiting.count == 1 }())
    r.said = .refused
    e.look()
    check("errors: thrown away when the server won't have it", r.until { r.sent.count == 3 && e.waiting.isEmpty })
    for i in 1...40 { e.happened(.warn, "HostEngine.swift:\(i)") }
    for _ in 0..<1200 { e.happened(.warn, "HostEngine.swift:1") }
    check("errors: no more than a few places wait, each counted so far", e.waiting.count == 20 && e.waiting.values.max() == 999, "\(e.waiting.count)")
    e.stop()
    check("errors: a test sends nothing, whatever it has", { var said: ErrorReports.Sent?; Task { said = await ErrorReports.post(ErrorsRig.address, Data()) }; return r.until { said != nil } && said == .later }())
}

// In Margin: the switch in Settings is there only where they're sent, and kept with them, never in the library's settings.
private func errorsInMargin() {
    let r = ErrorsRig(), library = Library.open(dataRoot: tempFolder("error-reports"), background: false), e = r.reports()
    defer { r.ends() }
    let source = DataSetWindowSource(data: DataSets(root: tempFolder("error-reports-profile")), library: library, pick: { nil })
    check("errors: no switch in a Margin that sends none", source.drawnSettings["errorReports"] == nil)
    source.errors = e
    check("errors: off until the person says so", source.drawnSettings["errorReports"] as? Bool == false && e.answer == nil)
    source.perform("updateSettings", ["patch": ["errorReports": true]])
    check("errors: turned on in Settings", source.drawnSettings["errorReports"] as? Bool == true && e.answer == true && library.settings()["errorReports"] == nil)
    source.perform("updateSettings", ["patch": ["errorReports": false]])
    check("errors: and off", source.drawnSettings["errorReports"] as? Bool == false && e.answer == false)
}
