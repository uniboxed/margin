// The profiles' lasting data sets (docs/DATA.md), one per browser profile, as the copies kept them in Margin.app's data
// folder until their sync with Margin.app went (2026-12-02: the library owns spaces and items; each copy's own set is
// imported from the copy once, margin-core session/copy_set.rs). Read only, through margin-ffi's data object over
// margin-core's store (app/shared/core/src/data/store.rs): the library's first import and the settings' seed read them;
// nothing writes them (a test's `put` aside).

import Foundation
import MarginCore

struct DataProfile: Hashable, Comparable, CustomStringConvertible {
    let browser: String
    let profile: String
    var key: String { "\(browser):\(profile)" }
    var description: String { key }
    static func < (a: DataProfile, b: DataProfile) -> Bool { a.key < b.key }
}

extension LinkMessage.Hello {
    var dataProfile: DataProfile { DataProfile(browser: browser, profile: profile) }
}

// A name as the store writes it on disk (the core's rule: a–z, 0–9, _ and - as they are, the rest %XX).
enum DataNames {
    static func fileName(_ name: String) -> String {
        KeysCore.bytes(name) { p, n in KeysCore.answer { margin_data_file_name(p, n, $0) } } as? String ?? name
    }
}

final class DataSets {
    // ~/Library/Application Support/Margin/data
    static var appRoot: URL {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Library/Application Support")
        return support.appendingPathComponent("Margin/data", isDirectory: true)
    }

    let root: URL
    private var core: OpaquePointer?
    // The core's data object, for the library's import and the settings' seed (they read its sets).
    var corePointer: OpaquePointer? { core }

    init(root: URL) {
        self.root = root
        core = KeysCore.bytes(root.path) { p, n in margin_data_new(p, n) }
    }

    deinit { margin_data_free(core) }

    // One request to the core, its answer (an error answer said once).
    @discardableResult private func call(_ request: JSONObject) -> JSONObject {
        let answer = KeysCore.bytes(KeysCore.json(request)) { p, n in KeysCore.answer { margin_data_call(core, p, n, $0) } } as? JSONObject ?? [:]
        if let error = answer["error"] as? String { Diagnostics.warn("data: \(error)") }
        return answer
    }

    func profiles(browser: String? = nil) -> [DataProfile] {
        var request: JSONObject = ["type": "profiles"]
        if let browser { request["browser"] = browser }
        return (call(request)["profiles"] as? [JSONObject] ?? []).map { DataProfile(browser: $0["browser"] as? String ?? "", profile: $0["profile"] as? String ?? "") }
    }

    // The profile's set (`{ collection: { id: item } }`), nil if it has none.
    func set(of p: DataProfile) -> JSONObject? { call(["type": "set", "browser": p.browser, "profile": p.profile])["set"] as? JSONObject }

    // A collection's live values: `{ id: value }`.
    func values(_ collection: String, of p: DataProfile) -> JSONObject {
        call(["type": "values", "collection": collection, "browser": p.browser, "profile": p.profile])["values"] as? JSONObject ?? [:]
    }

    // A test's: a profile's set written as a copy's first set was (`items`: `{ collection: { id: { updatedAt, value } } }`).
    func put(_ p: DataProfile, items: JSONObject) {
        call(["type": "put", "browser": p.browser, "profile": p.profile, "set": ["format": 1, "items": items]])
    }

    // A test's fixed clock (ms) for the store.
    func testClock(_ ms: Double) { call(["type": "configure", "now": ms]) }
}
