// The Brief's AI on the Mac (BriefAI.swift over margin-core's brief::ai), with no AI asked: Settings' Test through a
// stand-in that answers as Codex did by hand on 2026-12-11; the runner's processes (stdin given and closed, what's
// printed read whole, the exit, a time limit kept, a program that never reads its stdin, only the two CLIs looked
// for); a key that isn't there stopping a request before it's sent; the on-device model's schema made from Margin's.

import AppKit
#if canImport(FoundationModels)
import FoundationModels
#endif

func briefAITests() {
    let fm = FileManager.default
    let tmp = fm.temporaryDirectory.appendingPathComponent("margin-brief-ai-tests-\(UUID().uuidString)", isDirectory: true)
    defer { try? fm.removeItem(at: tmp) }
    func wait<T>(_ work: @escaping () async -> T) -> T? {
        var out: T?
        Task { out = await work() }
        let end = Date().addingTimeInterval(20)
        while out == nil, Date() < end { RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
        return out
    }

    do {
        let a = BriefActivity()
        func list(_ key: String, _ space: String = "home") -> [JSONObject] {
            a.snapshot(space: space)[key] as? [JSONObject] ?? []
        }
        func show(_ n: Int, _ at: Double) {
            a.record(space: "home", bundle: "test.\(n)", name: "Example \(n)", at: at)
        }
        show(1, 1)
        check("app recap: off by default", list("apps").isEmpty)
        a.change("enable", space: "home")
        show(1, 1)
        show(2, 2)
        show(1, 3)
        check("app recap: most recently shown first, one entry per app, only in its space",
              list("apps").count == 2 && list("apps").first?["at"] as? Double == 3 && list("apps", "work").isEmpty)
        for i in 3...150 { show(i, Double(i)) }
        check("app recap: only the most recent eight displayed", list("apps").count == 8)
        a.save(space: "work", title: "Other", text: "Private", at: 1)
        for i in 1...12 { a.save(space: "home", title: "Document", text: "Sentence \(i)", at: Double(i)) }
        a.save(space: "home", title: "Document", text: "Sentence 12", at: 13)
        a.save(space: "home", title: "Document", text: String(repeating: "a", count: 401), at: 14)
        a.change("disable", space: "home")
        show(1, 15)
        check("app recap: disabling clears only app records, saved summaries bounded and deduplicated",
              list("apps").isEmpty && list("summaries").count == 8 && list("summaries").first?["at"] as? Double == 13
              && list("summaries")[1]["text"] as? String == "Sentence 11")
        a.change("clear", space: "home")
        check("app recap: clear only this space", list("summaries").isEmpty && list("summaries", "work").count == 1)
        a.forgetMissingSpaces(["home"])
        check("app recap: forgotten with its space", list("summaries", "work").isEmpty)
        a.change("enable", space: "home")
        show(1, 1)
        a.stop()
        check("app recap: quit clears activity and consent", list("apps").isEmpty && a.snapshot(space: "home")["enabled"] as? Bool == false)
    }

    do {
        let file = tmp.appendingPathComponent("memory/activity.json")
        var now = 1_800_000_000_000.0
        let week = 7.0 * 86400 * 1000
        func open() -> BriefActivity {
            let a = BriefActivity()
            a.start(file: file, spaces: ["home", "work"], now: { now })
            return a
        }
        func contents() -> String { (try? String(contentsOf: file, encoding: .utf8)) ?? "" }
        let a = open()
        a.change("enable", space: "work")
        a.record(space: "work", bundle: "test.editor", name: "Editor", at: now)
        a.save(space: "work", title: "Sample", text: "A reviewed sentence", at: now)
        a.save(space: "home", title: "Private", text: "Session only", at: now)
        check("memory: no file by default", !FileManager.default.fileExists(atPath: file.path))
        a.change("remember", space: "work")
        a.stop()
        check("memory: archive only contains enrolled spaces", contents().contains("A reviewed sentence") &&
              contents().contains("test.editor") && !contents().contains("Session only"))
        let b = open()
        let work = b.snapshot(space: "work")
        check("memory: opt-ins and reviewed data survive restart only here", work["enabled"] as? Bool == true &&
              work["remembered"] as? Bool == true && (work["summaries"] as? [JSONObject])?.count == 1 &&
              (work["apps"] as? [JSONObject])?.count == 1 && b.snapshot(space: "home")["remembered"] as? Bool == false)
        b.change("disable", space: "work")
        check("memory: stopping app activity removes the disk records immediately", !contents().contains("test.editor"))
        now += week
        check("memory: at seven days even a running session drops expired rows",
              (b.snapshot(space: "work")["summaries"] as? [JSONObject])?.isEmpty == true && !contents().contains("reviewed"))
        b.save(space: "work", title: "Example", text: "Clear this", at: now)
        b.change("clear", space: "work")
        check("memory: clearing summaries removes them on disk", !contents().contains("Clear this"))
        b.save(space: "work", title: "Example", text: "Newer", at: now)
        b.stop()
        now += week + 1
        let c = open()
        check("memory: expiry also runs on launch", !contents().contains("Newer"))
        c.change("remember", space: "home")
        c.save(space: "home", title: "Other", text: "Removed space", at: now)
        c.forgetMissingSpaces(["work"])
        check("memory: deleting a space purges its records", !contents().contains("Removed space"))
        c.save(space: "work", title: "Sample", text: "Still here", at: now)
        c.change("forget", space: "work")
        check("memory: switching back to session-only removes the file and retains the visible summary",
              !FileManager.default.fileExists(atPath: file.path) && (c.snapshot(space: "work")["summaries"] as? [JSONObject])?.count == 1)
        c.stop()
        let blocked = tmp.appendingPathComponent("memory-blocked")
        try? Data().write(to: blocked)
        let e = BriefActivity()
        e.start(file: blocked.appendingPathComponent("activity.json"), spaces: ["work"])
        e.change("remember", space: "work")
        check("memory: a failed write is visible", e.snapshot(space: "work")["storageError"] as? Bool == true)
        try? FileManager.default.removeItem(at: blocked)
        e.change("retry", space: "work")
        check("memory: retrying after a storage failure keeps the chosen setting",
              e.snapshot(space: "work")["storageError"] as? Bool == false && e.snapshot(space: "work")["remembered"] as? Bool == true)
        e.stop()
        try? Data("broken".utf8).write(to: file)
        let d = open()
        d.change("remember", space: "work")
        check("memory: unreadable archives do not restore consent or silently overwrite the original",
              d.snapshot(space: "work")["storageError"] as? Bool == true && d.snapshot(space: "work")["enabled"] as? Bool == false &&
              contents() == "broken")
        d.stop()
    }

    // Opening a local Brief source in an isolated library. No session or browser is connected.
    do {
        let library = Library.open(dataRoot: tmp.appendingPathComponent("local"), background: false)
        let made = library.perform("createSpace", ["windowId": 1, "name": "Reading"])
        let space = (made.result as? JSONObject)?["spaceId"] as? String ?? ""
        let url = "https://example.test/reading"
        library.perform("historyVisit", ["space": space, "url": url, "title": "Reading list", "load": true])
        func firstSource() -> String {
            let result = library.briefPreview(window: 1, space: space, at: library.now(), digest: true, onDevice: false)
            let group = (result["groups"] as? [JSONObject])?.first
            return (group?["tabs"] as? [JSONObject])?.first?["id"] as? String ?? ""
        }
        let source = firstSource()
        check("brief: a closed source opens the original history page in this space",
              !source.isEmpty && library.openBriefSource(window: 1, space: space, id: source)
              && library.items(space: space).first?.value["url"] as? String == url)
        let kept = firstSource()
        check("brief: an open page is activated without creating a second tab",
              kept != source && library.openBriefSource(window: 1, space: space, id: kept)
              && library.items(space: space).count == 1)
    }

    // Settings' Test, the core reading what a stand-in Codex gave.
    var asked: [JSONObject] = []
    var duringTest: (() -> Void)?
    let codex: (JSONObject) async -> JSONObject = { c in
        asked.append(c)
        duringTest?()
        return ["kind": "cli", "exit": 0, "stdout": "", "stderr": Data("user\nthe material\n".utf8).base64EncodedString(),
                "output": Data(#"{"ok":true,"word":"ready"}"#.utf8).base64EncodedString()]
    }
    let ai = BriefAI(root: tmp, perform: codex)
    let none = wait { await ai.test(tier: "small", choice: nil) }
    check("brief ai: nothing chosen: Test says so, nothing run", none?["trouble"] as? String == "not-set-up" && asked.isEmpty, "\(none ?? [:])")
    let ok = wait { await ai.test(tier: "small", choice: ["backend": "codex"]) }
    check("brief ai: Test of Codex: its answer read and checked", (ok?["value"] as? JSONObject)?["word"] as? String == "ready" && ok?["seconds"] is Double, "\(ok ?? [:])")
    check("…run as the core made it: codex exec, its schema a file", asked.first?["program"] as? String == "codex"
          && ((asked.first?["files"] as? [JSONObject])?.first?["name"] as? String) == "schema.json", "\(asked)")
    let set = ai.call(["type": "set", "tier": "large", "choice": ["backend": "anthropic"]])
    check("brief ai: a tier's choice kept, never a key", (set["settings"] as? JSONObject)?["large"] as? JSONObject != nil
          && fm.fileExists(atPath: tmp.appendingPathComponent("brief/ai.json").path))

    // A write failure must reach Settings instead of reporting a choice that disappears after relaunch.
    let blocked = tmp.appendingPathComponent("blocked")
    try? Data().write(to: blocked)
    let badStore = BriefAI(root: blocked, perform: codex)
    let failedSave = badStore.call(["type": "set", "tier": "small", "choice": ["backend": "on-device"]])
    check("brief ai: choice refused when the settings file cannot be written", failedSave["ok"] as? Bool == false
          && failedSave["message"] is String && badStore.call(["type": "settings"])["small"] is NSNull)

    // A key that isn't there: nothing sent.
    let made = ai.call(["type": "test.call", "tier": "large", "choice": ["backend": "anthropic"]])["call"] as? JSONObject ?? [:]
    var noKey = made
    noKey["key"] = "margin-tests-no-such-account"
    let sent = wait { await BriefRunner.perform(noKey) }
    check("brief ai: no key kept: not sent, said so", sent?["why"] as? String == "no-key", "\(sent ?? [:])")

    // The runner's processes.
    let sh = URL(fileURLWithPath: "/bin/sh")
    let run = wait { await BriefRunner.runProcess(sh, args: ["-c", "tr a-z A-Z; echo oops >&2; exit 3"], stdin: Data("hello".utf8), dir: tmp.deletingLastPathComponent(), env: [:], timeout: 10) }
    check("brief ai: a run's stdin given, its output, errors and exit read", run.map { String(decoding: $0.out, as: UTF8.self) == "HELLO" && String(decoding: $0.err, as: UTF8.self) == "oops\n" && $0.exit == 3 && !$0.timedOut } == true,
          "\(run.map { "\($0.exit) \(String(decoding: $0.out, as: UTF8.self))" } ?? "none")")
    let big = Data(repeating: 65, count: 2 * 1024 * 1024)
    let deaf = wait { await BriefRunner.runProcess(URL(fileURLWithPath: "/usr/bin/true"), args: [], stdin: big, dir: tmp.deletingLastPathComponent(), env: [:], timeout: 10) }
    check("brief ai: a program that never reads its stdin: Margin carries on", deaf?.exit == 0 && deaf?.launched == true)
    let loud = wait { await BriefRunner.runProcess(sh, args: ["-c", "head -c 3000000 /dev/zero"], stdin: Data(), dir: tmp.deletingLastPathComponent(), env: [:], timeout: 10) }
    check("brief ai: more than a pipe holds, read whole", loud?.out.count == 3_000_000, "\(loud?.out.count ?? -1)")
    let start = Date()
    let slow = wait { await BriefRunner.runProcess(URL(fileURLWithPath: "/bin/sleep"), args: ["30"], stdin: Data(), dir: tmp.deletingLastPathComponent(), env: [:], timeout: 0.5) }
    check("brief ai: a run past its time limit stopped", slow?.timedOut == true && Date().timeIntervalSince(start) < 8)
    check("brief ai: only the two CLIs are looked for", BriefRunner.find("sh") == nil && BriefRunner.find("../codex") == nil)
    let missing = wait { await BriefRunner.perform(["kind": "cli", "program": "nope", "args": []]) }
    check("brief ai: a tool that isn't there: said so", missing?["why"] as? String == "not-installed")

    // Settings › Brief (ShellBrief.swift): the app's prompts and the Keychain stood in.
    var answers: [String?] = []
    var prompts: [(title: String, secure: Bool)] = []
    var kept: [String: String] = [:]
    var replies: [JSONObject] = []
    let settings = BriefSettings(ai: BriefAI(root: tmp.appendingPathComponent("settings"), perform: codex),
                                 prompt: { title, _, _, _, secure, then in prompts.append((title, secure)); then(answers.isEmpty ? nil : answers.removeFirst()) },
                                 keys: ({ kept[$0] != nil }, { kept[$0] = $1; return true }, { kept[$0] = nil; return true }), onDevice: { false })
    let ask = { (name: String, arg: JSONObject) in settings.perform(name, arg) { replies.append($0) } }
    func last(_ type: String) -> JSONObject? { replies.last { $0["type"] as? String == type } }
    func tier(_ t: String) -> JSONObject? { (last("briefAi")?["settings"] as? JSONObject)?[t] as? JSONObject }
    ask("brief.ai.open", [:])
    check("brief settings: what Settings shows: every backend, nothing chosen", (last("briefAi")?["backends"] as? [JSONObject])?.count == 8 && tier("small") == nil && last("briefAi")?["onDevice"] as? Bool == false)
    ask("brief.ai.set", ["tier": "small", "backend": "openrouter"])
    check("brief settings: one that needs a model asks for it; cancelled, nothing chosen", prompts.count == 1 && !prompts[0].secure && tier("small") == nil)
    answers = ["anthropic/claude-haiku-5-5"]
    ask("brief.ai.set", ["tier": "small", "backend": "openrouter"])
    check("…named, kept", tier("small")?["model"] as? String == "anthropic/claude-haiku-5-5", "\(tier("small") ?? [:])")
    answers = ["not a model!"]
    ask("brief.ai.ask", ["tier": "small", "what": "model"])
    check("brief settings: a model's name that isn't one: refused, said on its line, the old one kept",
          last("briefAiResult")?["ok"] as? Bool == false && tier("small")?["model"] as? String == "anthropic/claude-haiku-5-5", "\(replies.suffix(2))")
    ask("brief.ai.set", ["tier": "small", "backend": "openrouter"])
    check("brief settings: the same backend again keeps its model, nothing asked", tier("small")?["model"] as? String == "anthropic/claude-haiku-5-5" && prompts.count == 3)
    answers = ["  sk-or-test-not-a-real-key  "]
    ask("brief.ai.ask", ["backend": "openrouter", "what": "key"])
    check("brief settings: a key typed in a secure prompt, kept, never in what goes back to the page",
          prompts.last?.secure == true && kept["openrouter"] != nil && (last("briefAi")?["keys"] as? JSONObject)?["openrouter"] as? Bool == true
          && !replies.contains { (jsonString($0) ?? "").contains("sk-or-test") }, "\(kept)")
    let remove = settings.keys.remove
    settings.keys.remove = { _ in false }
    ask("brief.ai.forget", ["backend": "openrouter"])
    check("brief settings: a refused key removal is reported", last("briefAiResult")?["ok"] as? Bool == false && kept["openrouter"] != nil)
    settings.keys.remove = remove
    ask("brief.ai.forget", ["backend": "openrouter"])
    check("brief settings: a key removed", kept["openrouter"] == nil && (last("briefAi")?["keys"] as? JSONObject)?["openrouter"] as? Bool == false)
    answers = ["qwen3:32b"]
    ask("brief.ai.set", ["tier": "large", "backend": "local"])
    check("brief settings: a server on this Mac: its model asked for, its port the usual one", tier("large")?["model"] as? String == "qwen3:32b" && tier("large")?["port"] == nil, "\(tier("large") ?? [:])")
    answers = ["70000"]
    ask("brief.ai.ask", ["tier": "large", "what": "port"])
    check("brief settings: a port that isn't one: refused", last("briefAiResult")?["ok"] as? Bool == false && tier("large")?["port"] == nil, "\(tier("large") ?? [:])")
    answers = ["1234"]
    ask("brief.ai.ask", ["tier": "large", "what": "port"])
    check("…one that is: kept", tier("large")?["port"] as? Int == 1234, "\(tier("large") ?? [:])")
    ask("brief.ai.set", ["tier": "large", "backend": NSNull()])
    check("brief settings: chosen no more", tier("large") == nil)
    ask("brief.ai.set", ["tier": "small", "backend": "codex"])
    let before = replies.count
    ask("brief.ai.test", ["tier": "small"])
    let end = Date().addingTimeInterval(10)
    while replies.count == before, Date() < end { RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
    check("brief settings: Test's answer on its line", last("briefAiResult")?["key"] as? String == "briefAiTest:small" && last("briefAiResult")?["ok"] as? Bool == true, "\(replies.suffix(1))")
    ask("brief.ai.ask", ["backend": "codex", "what": "key"])
    ask("brief.ai.set", ["tier": "huge", "backend": "codex"])
    check("brief settings: a key for one that takes none, a tier that isn't one: nothing", prompts.allSatisfy { !$0.title.contains("Codex") } && replies.count == before + 1)

    // The same test pressed twice makes one model call. An edit during that call invalidates both
    // replies, even if the person switches back to the same provider.
    let count = asked.count
    var late: [JSONObject] = []
    duringTest = {
        ask("brief.ai.set", ["tier": "small", "backend": "on-device"])
        ask("brief.ai.set", ["tier": "small", "backend": "codex"])
    }
    for _ in 0..<2 { settings.perform("brief.ai.test", ["tier": "small"]) { late.append($0) } }
    let deadline = Date().addingTimeInterval(5)
    while asked.count == count, Date() < deadline { RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
    duringTest = nil
    check("brief settings: one call and no stale result after switching away and back", asked.count == count + 1 && late.isEmpty)
    ask("brief.ai.set", ["tier": "small", "backend": "openai"])
    ask("brief.ai.set", ["tier": "large", "backend": "openai"])
    answers = ["example"]
    let startKey = replies.count
    ask("brief.ai.ask", ["backend": "openai", "what": "key"])
    let cleared = replies.dropFirst(startKey).filter { $0["message"] as? String == "" }.compactMap { $0["key"] as? String }
    check("brief settings: changing a shared key clears both test results", cleared == ["briefAiTest:small", "briefAiTest:large"])

    // By hand only (MARGIN_BRIEF_AI_LIVE=codex,claude-code,on-device): Settings' Test against the real backends named,
    // through the real runner. Never in CI: it asks the person's own AI.
    let live = (ProcessInfo.processInfo.environment["MARGIN_BRIEF_AI_LIVE"] ?? "").split(separator: ",").map(String.init)
    if !live.isEmpty {
        let real = BriefAI(root: tmp.appendingPathComponent("live"))
        for backend in live {
            var got: JSONObject?
            Task { got = await real.test(tier: "small", choice: ["backend": backend]) }
            let end = Date().addingTimeInterval(240)
            while got == nil, Date() < end { RunLoop.main.run(until: Date().addingTimeInterval(0.05)) }
            print("brief ai live: \(backend): \(got.map { "\($0)" } ?? "no answer in 240 s")")
            check("brief ai live: \(backend) answered in its schema", (got?["value"] as? JSONObject)?["word"] as? String == "ready", "\(got ?? [:])")
        }
    }

    // The on-device model's schema, made from the test's (no model asked).
    #if canImport(FoundationModels)
    if #available(macOS 26.0, *) {
        let schema: JSONObject = ["type": "object", "required": ["ok", "word", "kind", "list", "note"], "additionalProperties": false,
                                  "properties": ["ok": ["type": "boolean"], "word": ["type": "string"], "kind": ["type": "string", "enum": ["a", "b"]],
                                                 "list": ["type": "array", "items": ["type": "object", "required": ["n"], "additionalProperties": false, "properties": ["n": ["type": "number"]]]],
                                                 "note": ["type": ["string", "null"]]]]
        let made = OnDeviceModel.dynamic(schema, name: "answer")
        let built = made.flatMap { try? GenerationSchema(root: $0.schema, dependencies: []) }
        check("brief ai: Margin's schema made the on-device model's", built != nil)
        check("…a type it doesn't know: none made", OnDeviceModel.dynamic(["type": "object", "required": ["x"], "properties": ["x": ["type": "date"]]], name: "a") == nil)
    }
    #endif
}
