// Safari with no toolbar at all in the windows Margin hosts: not a hidden one that a sheet brings down, none
// (decisions/2026-12-19-safari-toolbar-rebuilt-hidden.md; built: decisions/2026-12-20-safari-bare-built.md).
//
// Two parts, both needed:
// - Launch arguments, here: Safari is started with one `-NSToolbar Configuration <identifier>` per toolbar identifier
//   Safari 27.3 gives a browser window, each the person's own saved configuration with `TB Is Shown` = 0. The argument
//   domain wins over Safari's saved value, and nothing is written to Safari's preferences. Their saved items are kept
//   in each value: Safari saves a toolbar's whole configuration when it shows a new window's toolbar, so a value without
//   them would replace their items with Safari's defaults. Reading those configurations (Safari's preferences, in its
//   container) and the profiles' ids (SafariProfiles.swift) takes Full Disk Access: without it, no arguments, and
//   Safari's toolbar stays as before (auto-hidden, brought down by a sheet).
// - A rebuild (SafariAX `rebuildToolbars`, HostEngine's bare sweep): Safari makes a new toolbar for a window only when
//   View › Tab Layout changes. Switched to another layout and back through Accessibility, every window's toolbar is made
//   again from the saved configuration, hidden, and nothing in Safari shows it again.
//
// Only configuration keys, items and the profiles' ids are read; never written, never logged.

import Foundation

nonisolated enum SafariBare {
    // The toolbar identifiers Safari 27.3 gives a browser window (`_toolbarIdentifierForBrowsingMode:profileServerID:`):
    // the default profile's and private browsing's for each Tab Layout (Compact, Separate, Vertical), and each other
    // profile's, its server id after them.
    static let identifiers = [
        "BrowserToolbarIdentifier-v6", "BrowserStandaloneTabBarToolbarIdentifier-v4", "BrowserVerticalTabBarToolbarIdentifier-v2",
        "PrivateBrowsingCompactTabBarBrowserToolbarIdentifier-v3", "PrivateBrowsingBrowserStandaloneTabBarToolbarIdentifier-v3",
        "PrivateBrowsingVerticalTabBarBrowserToolbarIdentifier-v2",
    ]
    static func profileIdentifiers(_ serverId: String) -> [String] {
        ["ProfileCompactTabBarBrowserToolbarIdentifier-v3-\(serverId)", "ProfileStandaloneTabBarBrowserToolbarIdentifier-v3-\(serverId)",
         "ProfileVerticalTabBarBrowserToolbarIdentifier-v2-\(serverId)"]
    }
    static let configurationPrefix = "NSToolbar Configuration "

    // Safari's preferences (its container's; the old place before it): nil when not readable (no Full Disk Access).
    static func savedPreferences() -> [String: Any]? {
        guard !PrivateCalls.inTests else { return nil }
        let home = FileManager.default.homeDirectoryForCurrentUser
        let container = home.appendingPathComponent("Library/Containers/com.apple.Safari/Data/Library/Preferences/com.apple.Safari.plist")
        if let d = NSDictionary(contentsOf: container) as? [String: Any] { return d }
        // (The container's folder there but its file unreadable: no permission. Read from the old place only when Safari
        // has no container at all.)
        if FileManager.default.fileExists(atPath: container.deletingLastPathComponent().path) { return nil }
        return NSDictionary(contentsOf: home.appendingPathComponent("Library/Preferences/com.apple.Safari.plist")) as? [String: Any]
    }

    // The arguments for Safari's launch, from its saved preferences and the server ids of its profiles other than the
    // default one. Each a pair: `-NSToolbar Configuration <identifier>`, then its value as an old-style property list.
    static func arguments(saved: [String: Any], profiles: [String]) -> [String] {
        var ids = identifiers
        for p in profiles where !p.isEmpty && p != SafariProfiles.defaultServerId && p.count <= 64
            && p.allSatisfy({ $0.isLetter || $0.isNumber || $0 == "-" }) {
            ids += profileIdentifiers(p)
        }
        var out: [String] = []
        for id in ids {
            let key = configurationPrefix + id
            var config: [String: Any] = [:]
            for (k, v) in saved[key] as? [String: Any] ?? [:] where plistText(v) != nil { config[k] = v }
            config["TB Is Shown"] = false
            guard let text = plistText(config) else { continue }
            out += ["-" + key, text]
        }
        return out
    }

    // What `arguments` reads, read now: nil and why when it can't be (no Full Disk Access, Safari's files not as
    // expected). Read on the main thread at Safari's launch: a property list and one small database query.
    static func arguments() -> (arguments: [String]?, why: String) {
        guard let saved = savedPreferences() else { return (nil, "Safari's preferences aren't readable (no Full Disk Access)") }
        var profiles: [String] = []
        switch SafariProfiles.read() {
        case .read(let list): profiles = list.map(\.serverId)
        case .noAccess: return (nil, "Safari's profiles aren't readable (no Full Disk Access)")
        case .noSafari: break
        case .busy: return (nil, "Safari's profiles were busy")
        case .failed(let why): return (nil, "Safari's profiles didn't read (\(why))")
        }
        let list = arguments(saved: saved, profiles: profiles)
        return (list, "\(list.count / 2) toolbar configurations, \(profiles.filter { $0 != SafariProfiles.defaultServerId }.count) other profiles")
    }

    // A value as an old-style (OpenStep) property list, as the argument domain reads it: strings quoted, numbers and
    // booleans as their digits (read back as strings, whose `boolValue` and `integerValue` NSToolbar takes), arrays and
    // dictionaries. Nil: a value of another kind (a date, data), left out by the caller.
    static func plistText(_ v: Any) -> String? {
        if let n = v as? NSNumber {
            if CFGetTypeID(n) == CFBooleanGetTypeID() { return n.boolValue ? "1" : "0" }
            return n.stringValue
        }
        if let s = v as? String { return quoted(s) }
        if let list = v as? [Any] {
            var parts: [String] = []
            for x in list { guard let t = plistText(x) else { return nil }; parts.append(t) }
            return "(" + parts.joined(separator: ",") + ")"
        }
        if let d = v as? [String: Any] {
            var parts: [String] = []
            for k in d.keys.sorted() { guard let t = plistText(d[k]!) else { return nil }; parts.append(quoted(k) + "=" + t + ";") }
            return "{" + parts.joined() + "}"
        }
        return nil
    }
    private static func quoted(_ s: String) -> String {
        var out = "\""
        for c in s.unicodeScalars {
            switch c {
            case "\\": out += "\\\\"
            case "\"": out += "\\\""
            case "\n": out += "\\n"
            case "\t": out += "\\t"
            case "\r": out += "\\r"
            default:
                if c.value < 0x20 { out += String(format: "\\%03o", c.value) } else { out.unicodeScalars.append(c) }
            }
        }
        return out + "\""
    }
}
