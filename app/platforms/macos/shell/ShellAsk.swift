// The one conversation behind Ask in all of Margin's windows. The core decides what may be
// done. Each step goes back through the window that asked, just like a press on its page.
import AppKit
import MarginCore
import NaturalLanguage
import Network

extension Shell {
    func askMachine() -> ShellAsk {
        if let asking { return asking }
        let made = ShellAsk(self)
        asking = made
        return made
    }

    func askSettingsChanged() {
        let on = smartEnabled("smartAsk")
        marginWindows?.showAsk(on)
        if !on { asking?.stop("off"); asking = nil }
    }

    func askIsPrivate(_ id: Int) -> Bool {
        guard let hosted, let item = hosted.shown[id], let row = hosted.open[item] else { return false }
        return host?.hosts[row.host]?.isPrivate == true
    }

    func askFromPage(_ event: JSONObject, window: Int?) -> JSONObject {
        guard smartEnabled("smartAsk"), let window, !stopped, !askIsPrivate(window), event["private"] as? Bool != true,
              let controller = marginWindows?.controllers.first(where: { $0.id == window && !$0.isClosed }),
              let page = event["page"] as? String else {
            return ["ok": false, "code": "refused", "error": "Ask is off."]
        }
        return askMachine().page(page, event, from: controller)
    }
}

final class ShellAsk {
    private weak var shell: Shell?
    private let runner = AskRunner()
    private var machine: OpaquePointer?
    private var sleep: NSObjectProtocol?
    private var online: NWPathMonitor?
    private var window = 0
    private var watching = Set<Int>()
    private var queue: [(Int, [JSONObject])] = []
    private var sending = false
    private var changes: [JSONObject] = []
    private var finished = false
    private var language: String?
    private var apps: [[String: String]] = []
    private var scan: Int?
    private var acting = false
    private static let accounts = ["anthropic": "Anthropic", "openai": "OpenAI", "google": "Google", "openrouter": "OpenRouter"]

    init(_ shell: Shell) {
        self.shell = shell
        let root = Library.folder(in: shell.data.root)
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        let system = ProcessInfo.processInfo.operatingSystemVersionString
        var about: JSONObject = ["root": root.path, "home": NSHomeDirectory(), "user": NSUserName(),
                                 "now": shell.library.now(), "version": version, "versions": "Margin \(version), macOS \(system)"]
        if shell.options.harness {
            about["folders"] = [String]()
            about["home"] = root.path
            runner.readKey = { _ in nil }
            runner.askMac = { _ in ["why": "off"] }
        }
        machine = KeysCore.bytes(KeysCore.json(about)) { margin_chat_new($0, $1) }
        runner.tell = { [weak self] in self?.take([$0]) }
        sleep = NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.willSleepNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.stop("sleep") }
        }
    }

    deinit {
        if let sleep { NSWorkspace.shared.notificationCenter.removeObserver(sleep) }
        margin_chat_free(machine)
    }

    func stop(_ why: String) {
        take([[why: true]])
        runner.stop()
        online?.cancel()
        online = nil
        if why != "sleep" {
            finished = true
            shell?.asking = nil
        }
    }

    func closed(_ id: Int) {
        watching.remove(id)
        if window == id { take([["page": "ask.stop"]]); window = 0 }
    }

    private func checkNetwork() {
        online?.cancel()
        let path = NWPathMonitor()
        online = path
        path.pathUpdateHandler = { [weak self, weak path] status in
            DispatchQueue.main.async {
                guard let self, let path, self.online === path else { return }
                path.cancel()
                self.online = nil
                self.take([["online": status.status != .unsatisfied]])
            }
        }
        path.start(queue: .main)
    }

    func page(_ page: String, _ event: JSONObject, from controller: MarginWindowController) -> JSONObject {
        guard let shell, machine != nil, !finished else { return ["ok": false, "error": "Ask isn’t available."] }
        let id = controller.id
        watching.insert(id)
        if window == 0 || ["ask.new", "ask.send", "ask.pick"].contains(page) { window = id }
        let ai = event["ai"] as? String ?? ""
        let step = event["step"] as? String ?? ""
        var events: [JSONObject] = []
        if page == "ask.open" || page == "ai.list" || page == "ask.send" {
            if !shell.options.harness {
                checkNetwork()
                if let path = Connector.url?.path { events.append(["server": [path]]) }
            }
            events.append(["mac": shell.options.harness ? "cannot" : AskRunner.mac])
            events.append(["keys": Self.accounts.keys.filter(shell.briefSettings.keys.has)])
        }
        if page == "ask.send" {
            language = (event["text"] as? String).flatMap { NLLanguageRecognizer.dominantLanguage(for: $0) }
                .flatMap { Locale(identifier: "en").localizedString(forLanguageCode: $0.rawValue) }
        }
        if page == "ai.setup" {
            if step == "system", ai == "mac", !shell.options.harness { SystemSettings.intelligence.open() }
            if step == "key", let name = Self.accounts[ai] {
                shell.briefSettings.prompt("Add Your \(name) Key", "Margin keeps it in the Keychain on this Mac.", "", "Paste your key", true) { [weak self, weak shell] value in
                    guard let self, let shell, !finished, let value else { return }
                    if shell.briefSettings.keys.save(ai, value) {
                        take([["keys": Self.accounts.keys.filter(shell.briefSettings.keys.has)]], in: id)
                    } else {
                        controller.push(#"{"type":"toast","text":"The key couldn’t be saved."}"#)
                    }
                }
            }
        }
        if page == "ai.stop", Self.accounts[ai] != nil {
            _ = shell.briefSettings.keys.remove(ai)
            events.append(["keys": Self.accounts.keys.filter(shell.briefSettings.keys.has)])
        }
        events.append(event)
        let result = take(events, in: id)
        return ["ok": true, "result": result ?? NSNull()]
    }

    // Remember presses between answers. No work for the machine while Ask is at rest.
    func changed(_ name: String) {
        if !acting, changes.count < 8 { changes.append(["changed": name]) }
    }

    private func lists(_ shell: Shell, now: Double) -> JSONObject {
        let today = Calendar.current.startOfDay(for: Date(timeIntervalSince1970: now / 1000)).timeIntervalSince1970 * 1000
        var lists: JSONObject = ["today": today]
        if let catalog = shell.appCatalog {
            if scan != catalog.scans {
                scan = catalog.scans
                let rows = shell.appsJSON.flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) as? [JSONObject] }
                apps = (rows ?? []).compactMap {
                    guard let id = $0["bundleId"] as? String, let name = $0["name"] as? String else { return nil }
                    return ["id": id, "name": name]
                }
            }
            lists["apps"] = apps
        }
        lists["downloads"] = shell.marginWindows?.downloads.askRows
        return lists
    }

    // A step can answer synchronously. Finish the current batch first, so the next step sees the
    // result of the last one and a whole paragraph's pushes come out in revision order.
    @discardableResult func take(_ events: [JSONObject], in target: Int? = nil) -> Any? {
        guard !finished, let shell, let session = shell.hosted, let machine else { return nil }
        queue.append((target ?? window, changes + events))
        changes.removeAll()
        guard !sending else { return nil }
        sending = true
        defer { sending = false }
        var result: Any?
        while !queue.isEmpty {
            let (id, events) = queue.removeFirst()
            let here = shell.marginWindows?.controllers.first { $0.id == id && !$0.isClosed && !shell.askIsPrivate(id) }
            let worn = here?.askTheme ?? shell.library.spaceTheme(window: id) ?? shell.hostedSettings?.chosenTheme ?? "arcadia"
            let now = shell.library.now()
            var call: JSONObject = ["type": "take", "events": events, "window": id, "now": now, "worn": worn]
            if events.contains(where: { $0["page"] != nil }) { call["lists"] = lists(shell, now: now) }
            call["language"] = language
            let answer = KeysCore.bytes(KeysCore.json(call)) { p, n in
                KeysCore.answer { margin_chat_window(machine, session.core.pointer, p, n, $0) }
            } as? JSONObject
            for out in answer?["out"] as? [JSONObject] ?? [] {
                if finished { queue.removeAll(); break }
                if let push = out["page"] as? JSONObject, let json = jsonString(push) {
                    switch push["type"] as? String {
                    case "ask", "ai":
                        for c in shell.marginWindows?.controllers ?? [] where watching.contains(c.id) && !shell.askIsPrivate(c.id) {
                            c.push(json, kept: false, kind: "ask")
                        }
                    case "ask.sent": result = push["text"]; here?.push(json, kept: false, kind: "ask")
                    default: here?.push(json, kept: false, kind: "ask")
                    }
                } else if let key = out["do"] as? String, let name = out["type"] as? String {
                    perform(key, name, out["payload"] as? JSONObject ?? [:], from: here)
                } else if let address = out["open"] as? String, let url = URL(string: address),
                          url.scheme == "https", url.host != nil, !shell.options.harness {
                    if here?.ask("newTab", ["url": address])?["ok"] as? Bool != true { NSWorkspace.shared.open(url) }
                } else if shell.options.harness, let id = out["start"] as? Int {
                    take([["ended": id, "code": -1]])
                } else if shell.options.harness, out["findLocal"] != nil {
                    take([["local": 0]])
                } else if shell.options.harness, let id = out["http"] as? Int {
                    take([["http": id, "failed": "network"]])
                } else {
                    runner.take(out)
                }
            }
        }
        return result
    }

    private func perform(_ key: String, _ name: String, _ payload: JSONObject, from here: MarginWindowController?) {
        func done(_ answer: JSONObject?) {
            var event: JSONObject = ["did": key, "ok": answer?["ok"] as? Bool == true]
            event["result"] = answer?["result"]
            event["why"] = answer?["error"]
            take([event])
        }
        guard let shell, let here else { return done(nil) }
        acting = true
        defer { acting = false }
        switch name {
        case "page.read":
            guard let item = payload["tabId"] as? String, let session = shell.hosted,
                  session.hostingWindow == here.id, session.shown[here.id] == item,
                  let open = session.open[item], let profile = open.profile, shell.host?.hosts[open.host]?.phase == .shown, shell.host?.hosts[open.host]?.isPrivate == false,
                  let page = shell.library.chatItem(item) else { return done(nil) }
            Task {
                let read = await session.links.request(profile: profile, "hostChatText", ["itemId": item, "page": true])
                guard !finished, !here.isClosed, session.hostingWindow == here.id, session.shown[here.id] == item,
                      session.open[item]?.profile == profile, shell.host?.hosts[open.host]?.phase == .shown, shell.host?.hosts[open.host]?.isPrivate == false,
                      shell.library.chatItem(item)?["url"] as? String == page["url"] as? String,
                      let text = read.result?["text"] as? String, !text.isEmpty else { return done(nil) }
                done(["ok": true, "result": ["title": page["title"] as? String ?? "", "text": text]])
            }
            return
        case "newWindow":
            guard let made = shell.marginWindows?.openNew(from: here) else { return done(nil) }
            if let url = payload["url"] as? String { return done(made.ask("newTab", ["url": url])) }
        case "window.close": here.closeByPerson()
        case "window.minimize": here.minimize()
        case "window.fullscreen": if !here.isFullScreen { here.toggleFullScreen() }
        default: return done(here.ask(name, payload))
        }
        done(["ok": true, "result": true])
    }
}
