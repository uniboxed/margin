// The browsers whose pages Margin hosts on the Mac: the core's one table (app/engines/browsers), read once. The Mac's
// app asks a row what its browser does, never which one it is; what only one engine's browsers need (how they're started,
// their files, their toolbars) is in that engine's folder (app/engines/<engine>/mac). Adding one: docs/EXTENDING.md.

import CoreGraphics
import Foundation

nonisolated struct Browser: Sendable, Equatable {
    let id: String // its name in the library, the settings and the link (`chrome`)
    let name: String // as Margin says it
    let engine: String // webkit, chromium, gecko
    let tabbed: Bool // its web items are tabs of one window per profile; else each has a window of its own
    let connector: Bool // its copies reach the app through margin-connector, not the app's own extension handler
    let bundles: [String] // the everyday edition's bundle id, then the others'
    let app: String // the app's whole name
    let data: String? // its data's folder, under ~/Library/Application Support
    let hosts: String? // the folder it looks for Margin's host file under (most: its data's)
    let settingsPage: String?
    let developerMode: String?
    let store: String? // what to press in the Chrome Web Store, if it takes Margin from there
    let extensions: String? // its own page for its extensions
    let privateKey: String? // its New Private Window's key in its own menu, with ⇧⌘ (nil: it has none)
    let privateStarts: Bool // ...and started once more it opens one at an address
    var bundle: String { bundles[0] }

    init?(_ o: JSONObject) {
        guard let id = o["id"] as? String, let name = o["name"] as? String, let engine = o["engine"] as? String,
              let bundles = o["bundles"] as? [String], !bundles.isEmpty else { return nil }
        (self.id, self.name, self.engine, self.bundles) = (id, name, engine, bundles)
        tabbed = o["tabbed"] as? Bool == true
        connector = o["connector"] as? Bool == true
        app = o["app"] as? String ?? name
        data = o["data"] as? String
        hosts = o["hosts"] as? String
        settingsPage = o["settingsPage"] as? String
        developerMode = o["developerMode"] as? String
        store = o["store"] as? String
        extensions = o["extensions"] as? String
        let own = o["private"] as? JSONObject
        privateKey = own?["key"] as? String
        privateStarts = own?["starts"] as? Bool == true
    }
}

nonisolated enum Browsers {
    static let all: [Browser] = (SessionRules.constants["browsers"] as? [JSONObject] ?? []).compactMap(Browser.init)
    // Every edition of each: an app that is a browser Margin works in.
    static let bundles = Set(all.flatMap(\.bundles))
    static func named(_ id: String) -> Browser? { all.first { $0.id == id } }
    static func of(engine: String) -> [Browser] { all.filter { $0.engine == engine } }
}
