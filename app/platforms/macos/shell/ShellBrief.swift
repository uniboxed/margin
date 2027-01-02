// Settings › Brief on the Mac (docs/BRIEF.md §5): what a Margin window's page asks of the Brief's AI (the core's
// `brief` route, core/session/ui.rs), with test results sent only to the pages that asked:
//   brief.preview { request, space }  a one-off preview from this window’s own space, on this Mac only
//   brief.digest { request, space }  include this space’s recent history for this run only
//   brief.source { request, space, source }  recheck and open an item in the local Brief
//   brief.ai.open                   what Settings shows (`briefAi` { backends, settings, keys, onDevice })
//   brief.ai.set { tier, backend }  a tier's AI chosen (null: none); one that needs a model's name asks for it first,
//                                   in Margin's own prompt. The same backend again keeps its model and port.
//   brief.ai.ask { tier, what }     Choose the model… or Choose the port…, in Margin's own prompt
//   brief.ai.ask { backend, what: "key" }
//                                   an API key typed in Margin's own prompt (a secure field) and kept in the Keychain:
//                                   a key never passes through a page
//   brief.ai.forget { backend }     its key removed from the Keychain
//   brief.ai.test { tier }          Settings' Test: the tier's AI asked the test question (BriefAI.test)
// A line for a Settings field comes back as `briefAiResult` { key, ok, message }. The log says what was done, never a
// key, a model's name or an answer.

import AppKit

final class BriefSettings {
    let ai: BriefAI
    // The app's own prompt (nil: cancelled). `secure`: typed into a secure field. The tests answer for it.
    var prompt: (_ title: String, _ text: String, _ initial: String, _ placeholder: String, _ secure: Bool, _ then: @escaping (String?) -> Void) -> Void
    // The Keychain (the tests give a stand-in).
    var keys: (has: (String) -> Bool, save: (String, String) -> Bool, remove: (String) -> Bool)
    var onDevice: () -> Bool
    // Something uses the AI chosen for each task, so Settings offers the choice, its test and its keys. Nothing yet: the
    // Brief uses the Mac's own model. Ask makes its own choice.
    var offersProviders = false

    init(ai: BriefAI = BriefAI(), prompt: ((_ title: String, _ text: String, _ initial: String, _ placeholder: String, _ secure: Bool, _ then: @escaping (String?) -> Void) -> Void)? = nil,
         keys: (has: (String) -> Bool, save: (String, String) -> Bool, remove: (String) -> Bool)? = nil, onDevice: (() -> Bool)? = nil) {
        self.ai = ai
        self.prompt = prompt ?? { title, text, initial, placeholder, secure, then in BriefPrompt.ask(title, text, initial, placeholder, secure, then) }
        self.keys = keys ?? (BriefKeys.has, BriefKeys.save, BriefKeys.remove)
        self.onDevice = onDevice ?? {
            #if canImport(FoundationModels)
            if #available(macOS 26.0, *) { return OnDeviceModel.available }
            #endif
            return false
        }
    }

    static let tiers = ["small", "large"]

    var backends: [JSONObject] { ai.call(["type": "backends"])["backends"] as? [JSONObject] ?? [] }
    func backend(_ id: String?) -> JSONObject? { backends.first { $0["id"] as? String == id } }

    // What Settings › Brief shows.
    func state() -> JSONObject {
        var kept: JSONObject = [:]
        for b in backends { if let account = b["key"] as? String { kept[account] = keys.has(account) } }
        return ["type": "briefAi", "backends": backends, "settings": ai.call(["type": "settings"]), "keys": kept, "onDevice": onDevice(), "providers": offersProviders]
    }

    private func result(_ key: String, _ ok: Bool, _ message: String) -> JSONObject {
        ["type": "briefAiResult", "key": key, "ok": ok, "message": String(message.prefix(300))]
    }

    // A second press joins the same request. Editing the tier or its key detaches it, even if the
    // user later switches back to the same provider while the old request is still in flight.
    private final class TestRun {
        var replies: [(JSONObject) -> Void] = []
    }
    private var tests: [String: TestRun] = [:]

    private func resetTests(_ tiers: [String], reply: (JSONObject) -> Void) {
        for tier in tiers {
            tests[tier] = nil
            reply(result("briefAiTest:\(tier)", true, ""))
        }
    }

    private func using(_ backend: String) -> [String] {
        Self.tiers.filter { kept($0)?["backend"] as? String == backend }
    }

    // A tier's choice kept: the state back, and the field's line if it was refused.
    private func set(_ tier: String, _ choice: JSONObject?, reply: (JSONObject) -> Void) {
        let done = ai.call(["type": "set", "tier": tier, "choice": choice ?? NSNull()])
        reply(state())
        if done["ok"] as? Bool != true { reply(result("briefAi:\(tier)", false, done["message"] as? String ?? "Margin couldn’t keep that.")) }
        else {
            resetTests([tier], reply: reply)
            reply(result("briefAi:\(tier)", true, ""))
        }
        Diagnostics.note("brief ai: the \(tier) tier \(done["ok"] as? Bool == true ? "set" : "refused")")
    }

    private func kept(_ tier: String) -> JSONObject? { ai.call(["type": "settings"])[tier] as? JSONObject }

    func perform(_ name: String, _ arg: JSONObject, reply: @escaping (JSONObject) -> Void) {
        let tier = (arg["tier"] as? String).flatMap { Self.tiers.contains($0) ? $0 : nil }
        switch name {
        case "brief.ai.open":
            reply(state())
        case "brief.ai.set":
            guard let tier else { return }
            guard let id = arg["backend"] as? String else { return set(tier, nil, reply: reply) }
            guard let b = backend(id) else { return reply(state()) }
            var choice: JSONObject = ["backend": id]
            if let now = kept(tier), now["backend"] as? String == id { choice = now }
            if b["needsModel"] as? Bool == true, (choice["model"] as? String ?? "").isEmpty {
                // (OpenRouter, a server on this Mac: no model of their own to fall back on.)
                return askModel(tier, b, choice) { [weak self] chosen in
                    guard let self else { return }
                    guard let chosen else { return reply(state()) } // cancelled: as it was
                    set(tier, chosen, reply: reply)
                }
            }
            set(tier, choice, reply: reply)
        case "brief.ai.ask":
            switch arg["what"] as? String {
            case "model":
                guard let tier, let now = kept(tier), let b = backend(now["backend"] as? String) else { return }
                askModel(tier, b, now) { [weak self] chosen in
                    guard let self, let chosen else { return }
                    set(tier, chosen, reply: reply)
                }
            case "port":
                guard let tier, var now = kept(tier), now["backend"] as? String == "local" else { return }
                let port = now["port"] as? Int ?? 11434
                prompt("The server’s port", "The port your Ollama, LM Studio or other server listens on, on this Mac. Margin asks only 127.0.0.1.",
                       String(port), "11434", false) { [weak self] typed in
                    guard let self, let typed else { return }
                    guard let n = Int(typed.trimmingCharacters(in: .whitespaces)), (1...65535).contains(n) else {
                        return reply(result("briefAi:\(tier)", false, "That isn’t a port: a number from 1 to 65535."))
                    }
                    now["port"] = n
                    set(tier, now, reply: reply)
                }
            case "key":
                guard let id = arg["backend"] as? String, let b = backend(id), let account = b["key"] as? String else { return }
                let label = b["label"] as? String ?? id
                prompt("Your \(label) key", "Margin keeps it in your Keychain, on this Mac only, and sends it only to \(label).", "", "Paste the key", true) { [weak self] typed in
                    guard let self, let typed else { return }
                    let ok = keys.save(account, typed)
                    reply(state())
                    if ok { resetTests(using(id), reply: reply) }
                    reply(result("briefAiKey:\(id)", ok, ok ? "Kept in your Keychain." : "Margin couldn’t keep that key: paste it as one line."))
                    Diagnostics.note("brief ai: a key \(ok ? "kept" : "refused")")
                }
            default:
                return
            }
        case "brief.ai.forget":
            guard let id = arg["backend"] as? String, let account = backend(id)?["key"] as? String else { return }
            let removed = keys.remove(account)
            reply(state())
            guard removed else { return reply(result("briefAiKey:\(id)", false, "Margin couldn’t remove that key from your Keychain.")) }
            resetTests(using(id), reply: reply)
            reply(result("briefAiKey:\(id)", true, "Removed from your Keychain."))
            Diagnostics.note("brief ai: a key removed")
        case "brief.ai.test":
            guard let tier else { return }
            if let pending = tests[tier] {
                pending.replies.append(reply)
                return
            }
            let run = TestRun()
            run.replies.append(reply)
            tests[tier] = run
            let choice = kept(tier)
            Task { [weak self] in
                guard let self, tests[tier] === run else { return }
                let r = await ai.test(tier: tier, choice: choice)
                guard tests[tier] === run else { return }
                tests[tier] = nil
                let ok = r["ok"] as? Bool == true
                let seconds = r["seconds"] as? Double ?? 0
                let text = ok ? "It answered correctly in \(String(format: "%.1f", seconds)) s." : r["message"] as? String ?? "It didn’t answer."
                let message = result("briefAiTest:\(tier)", ok, text)
                for send in run.replies { send(message) }
            }
        default:
            return
        }
    }

    var readCalendar: () async -> JSONObject = { ["status": "unavailable"] }
    let morning = BriefMorning()
    let activity = BriefActivity()
    private var previewing = Set<Int>()

    // Independent of both provider choices. Only the on-device runner can receive these titles.
    func preview(library: Library, window: Int, space: String, digest: Bool, reply: @escaping (JSONObject) -> Void) {
        guard previewing.insert(window).inserted else { return reply(["mode": "busy"]) }
        let at = library.now()
        let available = onDevice()
        let plan = library.briefPreview(window: window, space: space, at: at, digest: digest, onDevice: available)
        guard let call = plan["call"] as? JSONObject, call["kind"] as? String == "on-device",
              let stamp = plan["stamp"] as? String else {
            previewing.remove(window)
            return reply(plan)
        }
        Task { [weak self] in
            guard let self else { return }
            let answer: JSONObject = available ? await ai.perform(call) : ["kind": "failed", "why": "unavailable"]
            var result = library.briefPreview(window: window, space: space, at: at, digest: digest, onDevice: available, stamp: stamp, answer: answer)
            if available, digest, let write = result["call"] as? JSONObject, write["kind"] as? String == "on-device" {
                let writing = await ai.perform(write)
                result = library.briefPreview(window: window, space: space, at: at, digest: true, onDevice: true, stamp: stamp, answer: answer, writing: writing)
            }
            previewing.remove(window)
            reply(result)
        }
    }

    private func askModel(_ tier: String, _ b: JSONObject, _ choice: JSONObject, then: @escaping (JSONObject?) -> Void) {
        let label = b["label"] as? String ?? ""
        let fallback = b[tier] as? String
        let needs = b["needsModel"] as? Bool == true
        let text = needs ? "The model’s name as \(label) knows it." : fallback.map { "Leave it empty for \($0), the default." } ?? "Leave it empty for \(label)’s own default."
        prompt("The model for \(tier == "small" ? "quick work" : "writing the Brief")", text, choice["model"] as? String ?? "", fallback ?? "", false) { typed in
            guard let typed else { return then(nil) }
            var next = choice
            next["model"] = typed.trimmingCharacters(in: .whitespacesAndNewlines)
            then(next)
        }
    }
}

// Margin's own prompt for a line of text: over Margin's window when it's in front, else on its own.
enum BriefPrompt {
    static func ask(_ title: String, _ text: String, _ initial: String, _ placeholder: String, _ secure: Bool, _ then: @escaping (String?) -> Void) {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = text
        alert.addButton(withTitle: secure ? "Save Key" : "Save")
        alert.addButton(withTitle: "Cancel")
        let field: NSTextField = secure ? NSSecureTextField(frame: NSRect(x: 0, y: 0, width: 320, height: 24)) : NSTextField(frame: NSRect(x: 0, y: 0, width: 320, height: 24))
        field.stringValue = initial
        field.placeholderString = placeholder
        alert.accessoryView = field
        alert.window.initialFirstResponder = field
        NSApp.activate()
        let done = { (r: NSApplication.ModalResponse) in then(r == .alertFirstButtonReturn ? field.stringValue : nil) }
        if let window = NSApp.keyWindow ?? NSApp.mainWindow { alert.beginSheetModal(for: window, completionHandler: done) }
        else { done(alert.runModal()) }
    }
}

extension Shell {
    // The on/off switches the person sets in Settings › Smart Intelligence (app/shared/ui/brief-settings.ts, the same
    // keys): a missing key is on, so a feature keeps working until it's turned off. The master, `smartIntelligence`, off
    // switches every feature off here, whatever the per-feature keys say. Read from the kept settings each time, so a
    // change takes effect at once and in every window. Morning updates write the local Brief: off with it.
    func smartEnabled(_ feature: String? = nil) -> Bool {
        let s = library.settings()
        if s["smartIntelligence"] as? Bool == false { return false }
        guard let feature else { return true }
        if feature == "smartMorning", s["smartLocal"] as? Bool == false { return false }
        return s[feature] as? Bool != false
    }

    // Margin's settings changed (Settings' own writes: the library's observers aren't told of them): a conversation goes
    // with Ask, and the morning's timer follows its switch.
    func smartSettingsChanged() {
        askSettingsChanged()
        briefSettings.morning.settingsChanged(self)
    }

    // Settings are shared. Keep other windows in sync on edits, including clearing the affected Test
    // lines. A provider's answer or error goes only to the window that pressed Test.
    func briefAsked(_ name: String, _ payload: JSONObject, window: Int?) {
        guard smartEnabled() else { return } // Smart Intelligence off: nothing responds, including provider setup.
        if ["brief.open", "brief.page", "brief.activity", "brief.morning", "brief.calendar"].contains(name) {
            guard let window, let controller = marginWindows?.controllers.first(where: { $0.id == window }) else { return }
            return briefPageAsked(name, payload, controller)
        }
        if name == "brief.preview" || name == "brief.digest" || name == "brief.source" {
            guard smartEnabled("smartLocal") else { return } // Local Brief off: no preview, digest or source open.
            guard let window, let controller = marginWindows?.controllers.first(where: { $0.id == window }),
                  let request = payload["request"] as? Int, let space = payload["space"] as? String else { return }
            if name == "brief.source" {
                guard let id = payload["source"] as? String else { return }
                if !library.openBriefSource(window: window, space: space, id: id),
                   let json = jsonString(["type": "briefSourceFailed", "request": request, "space": space]) {
                    controller.push(json)
                }
                return
            }
            briefSettings.preview(library: library, window: window, space: space, digest: name == "brief.digest") { [weak controller] result in
                let message: JSONObject = ["type": "briefPreview", "request": request, "space": space,
                                           "mode": result["mode"] ?? "error", "groups": result["groups"] ?? []]
                if let json = jsonString(message) { controller?.push(json) }
            }
            return
        }
        let controller = window.flatMap { id in marginWindows?.controllers.first { $0.id == id } } ?? marginWindows?.front
        briefSettings.perform(name, payload) { [weak self, weak controller] m in
            guard let json = jsonString(m) else { return }
            let edit = name != "brief.ai.open" && name != "brief.ai.test"
            let shared = m["type"] as? String == "briefAi" || m["message"] as? String == ""
            if edit && shared {
                self?.marginWindows?.tell(json)
            } else {
                controller?.push(json)
            }
        }
    }
}
