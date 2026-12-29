// Margin.app's library (docs/MARGIN-APP.md, phase 1; DECISIONS.md "Margin.app owns the spaces"): the person's spaces, pins, folders and Margin tabs ("items") are the app's, in one data set
// of its own, not each profile's copy's:
//
//   data/app/set.json, data/app/items/<collection>.json   (margin-core's store, flat: one set, no profiles)
//
// Collections: spaces (name, emoji, color, order, browser, profile: the Safari profile its new web items open in),
// pins, folders, tabs (the items: a web page in a browser's profile, or a Mac app by its bundle id: `target`),
// archive, windows (each Margin window's space), imports (the import's marker). Ids are the library's own; what was
// imported is namespaced by its browser and profile (app/shared/library/library.ts nsId), so two profiles' spaces
// never meet.
//
// The library is margin-core's (library/object.rs, through margin-ffi's `margin_library_*`: docs/CORE-REFACTOR.md
// step 4): its rules, its store and its state are the core's, and this is its facade, the same API the app and the tests
// read. Every edit goes through perform(action, payload): the core's rules (the extension's model.ts's, moved; the
// shared vectors keep them one rule) answer with the values that changed; the core times them (now, or just after the
// item's own time), merges them as any change (data/library.rs), stores them and tells the observers here (a callback,
// during the call). What needs a browser or an app (showing an item, opening an address, closing a page) is a request
// for the hosting: recorded (`requests`, the core's last 100), given to the session inside the perform (the session
// made over this library is its sink: margin_session_new), then to the delegate here if there is one (a library with
// no session: the tests'). Nothing here opens, shows or closes anything.

import Foundation
import MarginCore
import Security

// Where an item (or a pin, or an archive entry) opens: a browser's profile, or a Mac app.
enum ItemTarget: Hashable {
    case web(browser: String, profile: String?) // profile nil: the browser's default
    case app(bundleId: String, name: String)
    case margin(page: String) // one of Margin's own pages (library.ts MARGIN_PAGES), drawn in Margin's window: nothing hosted

    // Read with the core's rules (session/target.rs: the default browser, an empty profile, the pages there are), from
    // the shape it writes back.
    init?(json: Any?) {
        guard let o = json as? JSONObject, JSONSerialization.isValidJSONObject(o),
              let t = SessionRules.call(["rule": "target", "target": o])["target"] as? JSONObject else { return nil }
        switch t["kind"] as? String {
        case "web":
            guard let browser = t["browser"] as? String else { return nil }
            self = .web(browser: browser, profile: t["profile"] as? String)
        case "app":
            guard let id = t["bundleId"] as? String, let name = t["name"] as? String else { return nil }
            self = .app(bundleId: id, name: name)
        case "margin":
            guard let page = t["page"] as? String else { return nil }
            self = .margin(page: page)
        default: return nil
        }
    }

    var json: JSONObject {
        switch self {
        case .web(let browser, let profile): return ["kind": "web", "browser": browser, "profile": profile ?? NSNull()]
        case .app(let bundleId, let name): return ["kind": "app", "bundleId": bundleId, "name": name]
        case .margin(let page): return ["kind": "margin", "page": page]
        }
    }
}

// Something an action asks of the hosting: `type` is the action's (activateTab, newTab, closeTab, setSpace, openPin,
// unpin, clearToday, restoreArchive), `body` all it said (library.ts Request).
struct LibraryRequest {
    let type: String
    let body: JSONObject
    var windowId: Int? { int(body["windowId"]) }
    var item: String? { body["item"] as? String }
    var url: String? { body["url"] as? String }
    var spaceId: String? { body["spaceId"] as? String }
    var target: ItemTarget? { ItemTarget(json: body["target"]) }
}

// What a library with no session hands its requests to (a test's recorder): the session is the library's sink in the
// core, given each request inside the perform.
protocol LibraryDelegate: AnyObject {
    func library(_ library: Library, wants request: LibraryRequest)
}

struct LibraryOutcome {
    let ok: Bool
    let result: Any? // the action's answer (library.ts), NSNull for none
    let error: String?
    let changed: Set<String> // the collections it changed
    let requests: [LibraryRequest]
}

// JSON's true (a number 1 isn't): the rules' `ok`.
private func isTrue(_ v: Any?) -> Bool {
    guard let n = v as? NSNumber, CFGetTypeID(n) == CFBooleanGetTypeID() else { return false }
    return n.boolValue
}

final class Library {
    static let collections = ["spaces", "pins", "favorites", "airTraffic", "splits", "folders", "tabs", "archive", "windows", "imports"]
    // The set's key in its store (the store is flat: the key names no folder).
    static let key = DataProfile(browser: "app", profile: "library")
    static let requestsKept = 100

    // margin-core's library object: its flat store (written in the background), its rules, its state.
    private let core: LibraryCore
    // A library with no session's (the tests'): given each request after the perform.
    weak var delegate: LibraryDelegate?
    // The session's (HostedSession): after a perform of Swift's own that asked something of the hosting, what its
    // requests left in the session answered (they reached it inside the perform).
    var onRequests: (() -> Void)?
    // The time an action and its changes take (ms), asked by the core during a perform.
    var now: () -> Double = { (Date().timeIntervalSince1970 * 1000).rounded() }
    // Random letters for the ids an action makes (a test gives its own), asked by the core during a perform.
    var randomIds: () -> [String] = { (0..<4).map { _ in Library.randomLetters() } }
    private var observers: [Int: (Set<String>) -> Void] = [:]
    private var nextObserver = 0

    // data/app under the lasting data's root (DataSets.appRoot, or a test's folder).
    static func folder(in dataRoot: URL) -> URL { dataRoot.appendingPathComponent("app", isDirectory: true) }

    // margin-core's library object, for the session made over it (SessionCore: it lives as long as this library).
    var corePointer: OpaquePointer? { core.pointer }

    // The library in `root` (its flat store's folder), written in the background (false: at once, the unit tests).
    init(root: URL, background: Bool = true) {
        core = LibraryCore(root: root, background: background)
        core.owner = self
    }

    // The library in `dataRoot`/app.
    static func open(dataRoot: URL, background: Bool = true) -> Library {
        Library(root: folder(in: dataRoot), background: background)
    }

    // Everything changed so far on disk now: what's saved within two seconds of another save is written with it, later
    // (margin-core data/store.rs `gathering`). Margin quits, or the Mac sleeps.
    func flush() { core.flush() }

    // ---- reading (each one call of the core's: the start's lines, the tests; never per frame) ----

    // A collection's live values: { id: value }.
    func liveValues(_ collection: String) -> JSONObject { core.call(["type": "values", "collection": collection])["values"] as? JSONObject ?? [:] }

    // Every collection's live values: { collection: { id: value } }.
    var values: JSONObject { core.call(["type": "values"])["values"] as? JSONObject ?? [:] }

    var isImported: Bool { core.call(["type": "imported"])["imported"] as? Bool == true }

    // What the UI draws (library.ts snapshot): its stored values' shape (app/shared/ui/host-app.ts, shared/stored.ts
    // fromStorage), the items as kept tabs with their targets, and `library: { v, imported }`.
    func snapshot() -> JSONObject { core.call(["type": "snapshot"])["snapshot"] as? JSONObject ?? [:] }

    // Read-only. Only the core resolves the model's numbers to real items.
    func briefPreview(window: Int, space: String, at: Double, digest: Bool, onDevice: Bool, stamp: String = "", answer: JSONObject? = nil, writing: JSONObject? = nil) -> JSONObject {
        var request: JSONObject = ["type": digest ? "brief.digest" : "brief.preview", "window": window, "space": space,
                                   "at": at, "stamp": stamp, "onDevice": onDevice, "write": digest]
        if let writing { request["writing"] = writing }
        if let answer { request["answer"] = answer }
        return core.call(request)
    }

    // Resolve the source again before opening it. Only the native library chooses a destination.
    func openBriefSource(window: Int, space: String, id: String) -> Bool {
        let source = core.call(["type": "brief.source", "window": window, "space": space, "at": now(), "source": id])
        if let tab = source["tabId"] as? String {
            return perform("activateTab", ["windowId": window, "tabId": tab]).ok
        }
        guard let url = source["url"] as? String, let title = source["title"] as? String else { return false }
        return perform("newTab", ["windowId": window, "spaceId": space, "url": url, "title": title]).ok
    }

    // The actions perform() takes.
    var actions: [String] { core.call(["type": "actions"])["actions"] as? [String] ?? [] }

    // The requests made, oldest first, the last requestsKept of them.
    var requests: [LibraryRequest] { Self.requests(core.call(["type": "requests"])["requests"]) }

    // The spaces in their order.
    func spaces() -> [(id: String, value: JSONObject)] {
        sortedValues("spaces") { (num($0.value["order"]) ?? 0, $0.id) < (num($1.value["order"]) ?? 0, $1.id) }
    }

    // The items (of a space, or all), newest first (highest `order`).
    func items(space: String? = nil) -> [(id: String, value: JSONObject)] {
        sortedValues("tabs") { (num($0.value["order"]) ?? 0, $1.id) > (num($1.value["order"]) ?? 0, $0.id) }
            .filter { space == nil || $0.value["spaceId"] as? String == space }
    }

    private func item(_ collection: String, _ id: String) -> JSONObject? {
        core.call(["type": "item", "collection": collection, "id": id])["value"] as? JSONObject
    }

    func chatItem(_ id: String) -> JSONObject? { item("tabs", id) }
    func address(ofItem id: String) -> String? { item("tabs", id)?["url"] as? String }
    func target(ofItem id: String) -> ItemTarget? { ItemTarget(json: item("tabs", id)?["target"]) }
    func spaceName(_ id: String) -> String? { (item("spaces", id)?["name"] as? String).flatMap { $0.isEmpty ? nil : $0 } }
    func space(ofItem id: String) -> String? { item("tabs", id)?["spaceId"] as? String }

    // A split (docs/PEEK-SPLIT.md §4): its panes (items, in its order: those still there) and its axis; nil: none, or
    // fewer than two panes left.
    struct Split: Equatable { let id: String; let panes: [String]; let vertical: Bool }
    func split(_ id: String) -> Split? { split(id, liveValues("splits")[id], items: liveValues("tabs")) }
    func split(ofItem item: String) -> Split? {
        let all = liveValues("splits"), items = liveValues("tabs")
        for id in all.keys.sorted() where ((all[id] as? JSONObject)?["panes"] as? [Any])?.contains(where: { $0 as? String == item }) == true {
            if let s = split(id, all[id], items: items), s.panes.contains(item) { return s }
        }
        return nil
    }
    private func split(_ id: String, _ value: Any?, items: JSONObject) -> Split? {
        guard let g = value as? JSONObject else { return nil }
        let panes = (g["panes"] as? [Any] ?? []).compactMap { $0 as? String }.filter { items[$0] != nil }
        return panes.count >= 2 ? Split(id: id, panes: panes, vertical: g["axis"] as? String == "vertical") : nil
    }

    // The space a Margin window shows (nil: none chosen yet).
    func space(ofWindow windowId: Int) -> String? { item("windows", String(windowId))?["spaceId"] as? String }

    // The theme of the space a Margin window shows (its own space's, else the first's: a window with none of its own
    // shows the first), nil: none of its own (the profile's). Typed, a draw's (the core's `space_theme`).
    func spaceTheme(window: Int) -> String? { core.spaceTheme(window: window) }

    // The theme `id` is drawn with: the built-in one it was made of, for a theme made here; any other is itself (the
    // core's `base_of`).
    func themeBase(_ id: String) -> String { core.themeBase(id) }

    // The appearance of the space a Margin window shows (M2.9 step 3: its background's light or dark, the space found
    // as its theme is), nil: the system's (no background, or one that follows the system). The core's `space_appearance`.
    func spaceAppearance(window: Int) -> SpaceAppearance? { core.spaceAppearance(window: window) }

    private func sortedValues(_ collection: String, by order: ((id: String, value: JSONObject), (id: String, value: JSONObject)) -> Bool) -> [(id: String, value: JSONObject)] {
        liveValues(collection).compactMap { id, v -> (id: String, value: JSONObject)? in (v as? JSONObject).map { (id, $0) } }.sorted(by: order)
    }

    private static func requests(_ raw: Any?) -> [LibraryRequest] {
        (raw as? [Any] ?? []).compactMap { raw -> LibraryRequest? in
            guard let o = raw as? JSONObject, let type = o["type"] as? String else { return nil }
            return LibraryRequest(type: type, body: o)
        }
    }

    // ---- watching ----

    // Called with the collections that changed, after each change (an action's, the import's): during the core's call,
    // free to read the library again. Its token, for stop.
    @discardableResult func observe(_ f: @escaping (Set<String>) -> Void) -> Int {
        nextObserver += 1
        observers[nextObserver] = f
        return nextObserver
    }

    func stopObserving(_ token: Int) { observers[token] = nil }

    // The core's `changed`: every observer, in the order they came.
    fileprivate func changed(_ collections: Set<String>) {
        for f in observers.sorted(by: { $0.key < $1.key }).map(\.value) { f(collections) }
    }

    // ---- editing ----

    // One of the UI's actions (or the hosting's: library.ts ACTIONS), with its payload as the UI sends it.
    @discardableResult func perform(_ action: String, _ payload: JSONObject = [:]) -> LibraryOutcome {
        guard JSONSerialization.isValidJSONObject(payload) else {
            Diagnostics.warn("library: \(action) failed: perform: arguments aren't JSON")
            return LibraryOutcome(ok: false, result: nil, error: "perform: arguments aren't JSON", changed: [], requests: [])
        }
        let out = core.call(["type": "perform", "action": action, "payload": payload], refusals: true)
        guard isTrue(out["ok"]) else {
            return LibraryOutcome(ok: false, result: nil, error: out["error"] as? String ?? "refused", changed: [], requests: [])
        }
        let asked = Self.requests(out["requests"])
        let outcome = LibraryOutcome(ok: true, result: out["result"], error: nil, changed: Set(out["changed"] as? [String] ?? []), requests: asked)
        guard !asked.isEmpty else { return outcome }
        for request in asked { delegate?.library(self, wants: request) }
        onRequests?()
        return outcome
    }

    // ---- the import (decided by Tirth, 2026-11-15) ----

    // Once: every profile's data set the app keeps (`profiles`: the shell's store) into the library, each browser's
    // spaces in the person's order (data/<browser>/browser.json, read only: the slots rule), a forgotten profile's too
    // (after the others: its data was never deleted); the core's (library/import.rs `sources`, `import_once`). Its marker
    // (`imports.done`) goes in the same save as what it brought, and set.json is written last, so a crash before then
    // runs it again, which gives the same ids. Nothing in the profiles' files is written. False if it had run already.
    @discardableResult func importOnce(from profiles: DataSets) -> Bool {
        core.importOnce(profiles.corePointer)
    }

    // The themes people added that Margin has, by id: said as its windows are made and at each change of them. A space that
    // names another is drawn in the next one down, and that one is its theme to the rules (margin-core `Library::set_themes`).
    func setThemes(_ ids: [String]) { _ = core.call(["type": "themes", "ids": ids]) }

    // ---- Margin's own settings and site icons (the core's session/app_settings.rs: kept in the library's set) ----

    // The settings a window draws: the set's, each theme's under `themes`, `extra` laid over them (never kept).
    func settings(extra: JSONObject = [:]) -> JSONObject {
        core.call(["type": "settings.drawn", "extra": extra])["settings"] as? JSONObject ?? [:]
    }

    // The same as each draw's text (`"settings":…`, `"favicons":…`, which the core splices into the library's state).
    func settingsTail(extra: JSONObject = [:]) -> String {
        core.call(["type": "settings.tail", "extra": extra])["tail"] as? String ?? #""settings":{}"#
    }
    func iconsTail() -> String { core.call(["type": "icons.tail"])["tail"] as? String ?? #""favicons":{}"# }

    // A settings request of the UI's (`updateSettings`, `updateThemeSettings`), kept: true when something changed.
    @discardableResult func performSetting(_ kind: String, _ payload: JSONObject) -> Bool {
        core.call(["type": "settings.perform", "kind": kind, "payload": payload, "at": now()])["changed"] as? Bool == true
    }

    // As Margin opens, once what can be changed of a theme is known (Shell.swift `handFacts`): each theme's list of changes
    // and its settings brought into line (the core's library/changes.rs `start`). What's written is told as any edit is.
    @discardableResult func startChanges() -> Bool { core.call(["type": "settings.start"])["changed"] as? Bool == true }

    var settingsSeeded: Bool { core.call(["type": "settings.seeded"])["seeded"] as? Bool == true }

    // Once: the settings a window drew before the library's set had them (the picked profile's set, `ui` and
    // `uiThemes` over them: what was changed in Margin's window, the app's defaults) and every set's site icons, into
    // the set; never over a setting it already had. False: it ran already, or the picked set can't be read now.
    @discardableResult func seedSettings(from profiles: DataSets, picked: DataProfile?, ui: JSONObject, uiThemes: JSONObject) -> Bool {
        var request: JSONObject = ["ui": ui, "uiThemes": uiThemes, "at": now()]
        if let picked { request["picked"] = ["browser": picked.browser, "profile": picked.profile] } else { request["picked"] = NSNull() }
        return core.seedSettings(profiles.corePointer, request)
    }

    // ---- ids ----

    static func randomLetters(_ count: Int = 10) -> String {
        let letters = Array("abcdefghijklmnopqrstuvwxyz0123456789")
        var bytes = [UInt8](repeating: 0, count: count)
        _ = SecRandomCopyBytes(kSecRandomDefault, count, &bytes)
        return String(bytes.map { letters[Int($0) % letters.count] })
    }

    // (The core's callbacks, during its calls on the main thread: the env, the clock, the observers.)
    fileprivate func env(_ out: OpaquePointer?) -> Double {
        let at = now()
        for id in randomIds() { KeysCore.bytes(id) { p, n in margin_library_env_id(out, p, n) } }
        return at
    }
}

// margin-core's library object (margin-ffi's `margin_library_*`): its store writes on a thread of its own and wakes the
// main thread, which drains what's written (a failed save said in the log); its env, clock and observers are the
// owner's, called during a call.
final class LibraryCore {
    private var core: OpaquePointer?
    private let box = Box()
    private final class Box { weak var library: LibraryCore?; weak var owner: Library? }
    weak var owner: Library? {
        get { box.owner }
        set { box.owner = newValue }
    }

    init(root: URL, background: Bool) {
        box.library = self
        let ctx = Unmanaged.passUnretained(box).toOpaque()
        core = KeysCore.bytes(root.path) { p, n in
            margin_library_new(p, n, background, ctx, { ctx in
                guard let ctx else { return }
                let box = Unmanaged<Box>.fromOpaque(ctx).retain()
                DispatchQueue.main.async { MainActor.assumeIsolated { box.takeRetainedValue().library?.written() } }
            }, { ctx, out in
                guard let ctx else { return 0 }
                return MainActor.assumeIsolated {
                    let box = Unmanaged<Box>.fromOpaque(ctx).takeUnretainedValue()
                    guard let owner = box.owner else {
                        for _ in 0..<4 { KeysCore.bytes(Library.randomLetters()) { p, n in margin_library_env_id(out, p, n) } }
                        return (Date().timeIntervalSince1970 * 1000).rounded()
                    }
                    return owner.env(out)
                }
            }, { ctx in
                guard let ctx else { return 0 }
                return MainActor.assumeIsolated { Unmanaged<Box>.fromOpaque(ctx).takeUnretainedValue().owner?.now() ?? (Date().timeIntervalSince1970 * 1000).rounded() }
            }, { ctx, names, len in
                guard let ctx, let names else { return }
                let changed = Set((try? JSONSerialization.jsonObject(with: Data(bytes: names, count: len))) as? [String] ?? [])
                MainActor.assumeIsolated { Unmanaged<Box>.fromOpaque(ctx).takeUnretainedValue().owner?.changed(changed) }
            })
        }
    }

    deinit { margin_library_free(core) }

    var pointer: OpaquePointer? { core }

    // One request → its answer, its log said. `refusals`: a perform's, whose `error` is the action's refusal (said by
    // the caller, if at all), not the call's.
    func call(_ request: JSONObject, refusals: Bool = false) -> JSONObject {
        let answer = KeysCore.bytes(KeysCore.json(request)) { p, n in KeysCore.answer { margin_library_call(core, p, n, $0) } } as? JSONObject ?? [:]
        if !refusals, let error = answer["error"] as? String { Diagnostics.warn("library: \(error)") }
        say(answer["log"])
        return answer
    }

    func importOnce(_ data: OpaquePointer?) -> Bool {
        let answer = KeysCore.answer { margin_library_import(core, data, $0) } as? JSONObject ?? [:]
        if let error = answer["error"] as? String { Diagnostics.warn("library: \(error)") }
        say(answer["log"])
        return answer["imported"] as? Bool == true
    }

    func seedSettings(_ data: OpaquePointer?, _ request: JSONObject) -> Bool {
        let answer = KeysCore.bytes(KeysCore.json(request)) { p, n in KeysCore.answer { margin_library_seed_settings(core, data, p, n, $0) } } as? JSONObject ?? [:]
        if let error = answer["error"] as? String { Diagnostics.warn("library: \(error)") }
        say(answer["log"])
        return answer["seeded"] as? Bool == true
    }

    private func say(_ log: Any?) {
        for line in log as? [JSONObject] ?? [] {
            guard let text = line["text"] as? String else { continue }
            if line["warn"] as? Bool == true { Diagnostics.warn(text) } else { Diagnostics.note(text) }
        }
    }

    func written() { _ = call(["type": "written"]) }
    func flush() { _ = call(["type": "flush"]) }

    func spaceTheme(window: Int) -> String? {
        var buf = [UInt8](repeating: 0, count: 64)
        let len = buf.withUnsafeMutableBufferPointer { margin_library_space_theme(core, Int64(window), $0.baseAddress, $0.count) }
        guard len >= 0, len <= buf.count else { return nil } // (a theme's id is at most 41 bytes)
        return String(decoding: buf.prefix(len), as: UTF8.self)
    }

    func themeBase(_ id: String) -> String {
        guard id.hasPrefix("made-") else { return id } // (asked for with each state: no other can have one)
        var buf = [UInt8](repeating: 0, count: 64)
        let len = KeysCore.bytes(id) { p, n in buf.withUnsafeMutableBufferPointer { margin_library_theme_base(core, p, n, $0.baseAddress, $0.count) } }
        guard len >= 0, len <= buf.count else { return id }
        return String(decoding: buf.prefix(len), as: UTF8.self)
    }

    func spaceAppearance(window: Int) -> SpaceAppearance? {
        switch margin_library_space_appearance(core, Int64(window)) {
        case 1: return .light
        case 2: return .dark
        default: return nil
        }
    }
}

// A space's own light or dark (its background's: M2.9 step 3); a space without one follows the system. What a view
// draws in for it is AppKit's (MarginWindowController).
enum SpaceAppearance: Equatable {
    case light, dark
}
