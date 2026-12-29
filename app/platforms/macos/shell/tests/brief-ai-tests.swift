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

    // Ask uses only the chosen excerpt, its label and the last two exchanges.
    do {
        var here = true
        var reads = 0
        var calls: [JSONObject] = []
        let source = ChatSource(window: 1, space: "private-space", item: "t-private", pid: 9, number: 42,
                                profile: "safari", title: "Orchard notes", address: "https://example.test/private")
        let chat = SmartChat(source: source, available: true, current: { here }, read: { _ in reads += 1; return String(repeating: "x", count: 2048) },
            run: { call in
                calls.append(call)
                return ["kind": "on-device", "text": #"{"answer":"Apples."}"#]
            })
        func settled() -> Bool {
            let limit = Date().addingTimeInterval(3)
            while chat.busy && Date() < limit { RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
            return !chat.busy
        }
        // Its panel in the look of the space's theme, and in the new one as that changes: the conversation stays.
        do {
            let shade = Dictionary(uniqueKeysWithValues: OwnLook.needed.map { ($0, "#808080" as Any) })
            func look(_ mode: String, _ r: Int) -> OwnLook? { OwnLook(["theme": "t", "mode": mode, "r": r, "light": shade, "dark": shade] as JSONObject) }
            let parent = NSWindow(contentRect: NSRect(x: -30000, y: -30000, width: 900, height: 700), styleMask: .borderless, backing: .buffered, defer: true)
            let panel = SmartChatPanel(chat, beside: parent, look: look("light", 4))
            let first = (panel.appearance?.name, panel.contentView?.layer?.cornerRadius)
            chat.draft = "half a question"
            panel.wear(look("dark", 9))
            check("Ask in the look of the space's theme, and in its new one while it's open, what was typed kept",
                  first.0 == .aqua && first.1 == 4 && panel.appearance?.name == .darkAqua && panel.contentView?.layer?.cornerRadius == 9 && panel.worn.look?.dark == true && chat.draft == "half a question")
            panel.wear(nil)
            check("Ask with no theme's look: the system's", panel.appearance == nil && panel.contentView?.layer?.cornerRadius == 16 && panel.worn.look == nil)
            // A page's title changes all the time (a mail's count, a timer): only the heading. Another page ends it.
            var renamed = source
            renamed.title = "(3) Orchard notes"
            panel.checkSource(now: renamed)
            check("Ask: the page's new title is the heading, the conversation and what was typed kept", chat.title == "(3) Orchard notes" && chat.draft == "half a question")
            panel.checkSource(now: source)
            func ends(_ now: ChatSource?) -> Bool {
                let other = SmartChat(source: source, available: true, current: { true }, read: { _ in nil }, run: { _ in [:] })
                let its = SmartChatPanel(other, beside: parent)
                var gone = false
                its.dismissed = { gone = true }
                other.draft = "half"
                its.checkSource(now: now)
                if !gone { its.close() ; return false }
                return other.draft.isEmpty
            }
            let elsewhere = ChatSource(window: 1, space: "private-space", item: "t-private", pid: 9, number: 42, profile: "safari", title: "Orchard notes", address: "https://example.test/other")
            let another = ChatSource(window: 1, space: "private-space", item: "t-other", pid: 9, number: 42, profile: "safari", title: "Orchard notes", address: "https://example.test/private")
            check("Ask: ...and ends as the page goes elsewhere, another one is shown, or none", ends(elsewhere) && ends(another) && ends(nil) && !ends(renamed))
            parent.close()
        }
        chat.draft = " "
        chat.send()
        check("chat: no read or model request on open or whitespace", !chat.busy && calls.isEmpty && chat.attachment.isEmpty)
        chat.attach(excerpt: true)
        check("chat: a limited preview before sending", settled() && chat.attachment.count == 1800 && calls.isEmpty)
        chat.draft = "Which fruit?"
        chat.send()
        chat.send()
        check("chat: one answer for a double press", settled() && calls.count == 1 && chat.turns.first?.answer == "Apples.")
        let prompt = calls.first?["prompt"] as? String ?? ""
        check("chat: on-device with no URL, item, space or profile", calls.first?["kind"] as? String == "on-device"
              && prompt.contains("Orchard notes") && !prompt.contains("private") && !prompt.contains("example.test") && !prompt.contains("safari"))
        chat.draft = "What colour?"
        chat.send()
        check("chat: a follow-up carries its prior exchange", settled() && (calls.last?["prompt"] as? String)?.contains("Apples.") == true)
        var saved: [String] = []
        chat.save = { saved.append($0) }
        if let id = chat.turns.last?.id { chat.saveSummary(id) }
        chat.draft = "Keep my draft"
        chat.send(summary: true)
        check("brief summary: attachment only, no prior exchange or pending draft, no implicit save",
              settled() && chat.turns.last?.summary == true && saved.isEmpty && chat.draft == "Keep my draft"
              && !(calls.last?["prompt"] as? String ?? "").contains("Apples.") && !(calls.last?["prompt"] as? String ?? "").contains("Keep my draft"))
        if let id = chat.turns.last?.id { chat.saveSummary(id); chat.saveSummary(id) }
        check("brief summary: only a reviewed summary can be added once", saved == ["Apples."])
        chat.detach()
        chat.send(summary: true)
        check("brief summary: no excerpt, no request", !chat.busy)
        check("chat: detaching drops the passage and history", chat.attachment.isEmpty && chat.turns.isEmpty)
        chat.draft = "Late answer"
        chat.send()
        here = false
        check("chat: a changed tab drops an answer", settled() && chat.turns.isEmpty && chat.draft.isEmpty)
        here = true
        let before = calls.count
        chat.attach(excerpt: true)
        chat.stop()
        chat.draft = "Cancelled"
        chat.send()
        chat.stop()
        RunLoop.main.run(until: Date().addingTimeInterval(0.02))
        check("chat: stopping before a queued request runs skips the read and the model", reads == 1 && calls.count == before)
        check("chat: stopping restores the question and ignores a late answer", chat.draft == "Cancelled" && chat.turns.isEmpty && !chat.busy)
        chat.clear()
        check("chat: clear discards the draft", chat.draft.isEmpty)
        var records = "App shown · Editor\nSummary saved · Orchard schedule"
        chat.brief = { records }
        chat.attachBrief()
        check("chat: attaching activity needs no app read or model call",
              chat.usingBrief && chat.attachment == records && calls.count == before && reads == 1)
        chat.send(summary: true)
        check("chat: a space recap cannot be saved as a summary of the active tab", !chat.busy)
        chat.draft = "Which app?"
        chat.send()
        check("chat: a space question sends only the reviewed evidence, without the current title",
              settled() && (calls.last?["prompt"] as? String ?? "").contains("Orchard schedule")
              && !(calls.last?["prompt"] as? String ?? "").contains("Orchard notes"))
        records = ""
        chat.draft = "What else?"
        chat.send()
        check("chat: changed activity invalidates earlier answers before a follow-up",
              settled() && !chat.usingBrief && chat.attachment.isEmpty && chat.turns.isEmpty && calls.count == before + 1
              && chat.draft == "What else?")
        chat.attachBrief()
        check("chat: no records leaves nothing attached", !chat.usingBrief && !chat.notice.isEmpty)
        chat.draft = "A pasted passage"
        chat.useDraft()
        check("summary: explicit paste fallback, no app read", chat.draft.isEmpty && chat.attachment == "A pasted passage" && reads == 1)
        chat.send(summary: true)
        let completed = settled()
        here = false
        if let id = chat.turns.last?.id { chat.saveSummary(id) }
        check("summary: can't save after changing the source", completed && saved == ["Apples."])
        let editor = SmartChat(source: source, available: true, current: { true }, read: { _ in nil }, run: { _ in [:] })
        editor.draft = "An earlier attachment"
        editor.useDraft()
        editor.attach(excerpt: true)
        let limit = Date().addingTimeInterval(2)
        while editor.busy && Date() < limit { RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
        check("summary: unsupported reads leave no earlier passage for a later request", editor.attachment.isEmpty && !editor.notice.isEmpty)
    }

    do {
        typealias Change = ChatComparison.Change
        check("compare: formatting differences alone are ignored", Change("First  second", "First\nsecond ") == nil)
        check("compare: additions and removals include the empty side",
              Change("", "New line")?.before == "" && Change("Removed", "")?.after == "")
        let long = String(repeating: "花", count: 1400)
        let delta = Change(long + "火", long + "束")
        check("compare: the differing end of a long word stays in the preview",
              delta?.shortened == true && delta?.before.hasSuffix("火") == true && delta?.after.hasSuffix("束") == true)
        var current = true
        let source = ChatSource(window: 1, space: "work", item: "t-a", pid: 3, number: 5, profile: nil,
                                title: "Editor", address: "app://example", appBundle: "example")
        var calls: [JSONObject] = []
        var reads = 0
        var saves: [String] = []
        let chat = SmartChat(source: source, available: true, current: { current }, read: { _ in nil }, run: { call in
            calls.append(call)
            return ["kind": "on-device", "text": #"{"answer":"The launch moved to Friday."}"#]
        })
        chat.save = { saves.append($0) }
        let intro = "Unrelated material followed by more than eight unchanged words about the orchard. "
        var sample: ChatSample? = ChatSample(text: intro + "Launch Thursday.", identity: "private-id")
        chat.sample = { _, _ in reads += 1; return sample }
        func done() -> Bool {
            let end = Date().addingTimeInterval(3)
            while chat.busy && Date() < end { RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
            return !chat.busy
        }
        chat.recheck()
        chat.compare(.page)
        check("compare: no implicit read or page capture from a native app", reads == 0 && !chat.busy)
        chat.compare(.editor)
        check("compare: starting a comparison never asks the model", done() && reads == 1 && chat.comparison != nil && calls.isEmpty)
        chat.recheck()
        chat.recheck()
        check("compare: one read at a time, no changes yet", done() && reads == 2 && chat.comparison?.change == nil)
        chat.send(summary: true)
        check("compare: no model run for unchanged material", !chat.busy && calls.isEmpty)
        sample = ChatSample(text: intro + "Launch Friday.", identity: "private-id")
        chat.recheck()
        check("compare: the preview shows earlier and current text before a model call",
              done() && chat.comparison?.change?.before.contains("Thursday") == true
              && chat.comparison?.change?.after.contains("Friday") == true && calls.isEmpty)
        chat.draft = "Private draft"
        chat.send(summary: true)
        let ready = done()
        let prompt = calls.first?["prompt"] as? String ?? ""
        check("compare: only the preview, label and request go to the on-device model",
              ready && calls.count == 1 && calls.first?["kind"] as? String == "on-device" && prompt.contains("Thursday")
              && prompt.contains("Friday") && !prompt.contains("Unrelated") && !prompt.contains("private-id")
              && !prompt.contains("Private draft") && saves.isEmpty)
        if let id = chat.turns.last?.id { chat.saveSummary(id) }
        check("compare: only the reviewed sentence reaches Brief", saves == ["The launch moved to Friday."])
        chat.resetComparison()
        check("compare: resetting takes the latest text and drops history",
              chat.comparison?.original.text == sample?.text && chat.comparison?.change == nil && chat.turns.isEmpty)
        chat.draftChanges = true
        sample = ChatSample(text: intro + "Launch Monday.", identity: "private-id")
        chat.recheck()
        check("compare: a changed excerpt can draft automatically, but never saves, sends the user draft or clears it",
              done() && calls.count == 2 && chat.turns.last?.summary == true && saves.count == 1 && chat.draft == "Private draft"
              && !(calls.last?["prompt"] as? String ?? "").contains("Private draft"))
        chat.recheck()
        check("compare: an unchanged excerpt does not rerun the model", done() && calls.count == 2)
        sample = ChatSample(text: "Other document", identity: "different")
        chat.recheck()
        check("compare: a changed editor discards both samples", done() && chat.comparison == nil && chat.attachment.isEmpty)
        chat.compare(.editor)
        chat.detach()
        RunLoop.main.run(until: Date().addingTimeInterval(0.02))
        check("compare: a queued read cannot restart after Stop", chat.comparison == nil && reads == 6 && !chat.draftChanges)
        chat.compare(.editor)
        current = false
        check("compare: leaving the item cancels capture and clears the draft", done() && chat.comparison == nil && chat.draft.isEmpty)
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
