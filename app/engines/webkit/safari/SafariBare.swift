// Safari with no toolbar at all in the windows Margin hosts: not a hidden one that a sheet brings down, none
// (decisions/2026-12-19-safari-toolbar-rebuilt-hidden.md; built: decisions/2026-12-20-safari-bare-built.md).
//
// Two parts, both needed:
// - Launch arguments, here: Safari is started with one `-NSToolbar Configuration <identifier>` per toolbar identifier
//   Safari 27.3 gives a browser window, each the person's own saved configuration with `TB Is Shown` = 0. The argument
//   domain wins over Safari's saved value. Their saved items are kept
//   in each value: Safari saves a toolbar's whole configuration when it shows a new window's toolbar, so a value without
//   them would replace their items with Safari's defaults. Reading those configurations (Safari's preferences, in its
//   container) and the profiles' ids (SafariProfiles.swift) takes Full Disk Access: without it, no arguments, and
//   Safari's toolbar stays as before (auto-hidden, brought down by a sheet).
// - A rebuild (SafariAX `rebuildToolbars`, HostEngine's bare sweep): Safari makes a new toolbar for a window only when
//   View › Tab Layout changes. Switched to another layout and back through Accessibility, every window's toolbar is made
//   again from the saved configuration, hidden, and nothing in Safari shows it again.
//   (The other layout's isn't hidden, `lent`: an extension's button is pressed there, HostSafari `overToolbar`.)
//
// - Safari writes a pinned window's live toolbar back into the person's own settings at times, hidden (the real Mac
//   2026-12-20: once Margin's site controls read the hidden toolbar by Accessibility, `TB Is Shown` false saved for
//   BrowserToolbarIdentifier-v6, the value the argument gave, its numbers as text). Saved so, a window Safari opens in
//   full screen outside Margin would start with no toolbar. So Margin puts `TB Is Shown` back (`repair`) before every
//   start of Safari it makes, every few seconds while a pinned Safari runs and once it has quit (HostEngine's bare
//   repair), through the preferences daemon, as Safari's own writes go. Only while the pin's marker is there (recorded
//   in Margin's own settings at each pinned start: the identifiers, when, each one's value as the person had it), only
//   those identifiers, only back to that value (and the numbers the argument gave as text, made numbers again): a
//   toolbar the person hid stays hidden. The marker's cleared once a repair with no pinned Safari running settled it.
//
// Only configuration keys, items and the profiles' ids are read; never logged.

import Foundation

nonisolated enum SafariBare {
    // The toolbar identifiers Safari 27.3 gives a browser window:
    // the default profile's for each Tab Layout (Compact, Separate, Vertical), and each other profile's, its server id after
    // them. (Private browsing's three, `PrivateBrowsingCompactTabBar…-v3`, `…StandaloneTabBar…-v3` and `…VerticalTabBar…-v2`,
    // aren't among them: a private window is shown whole, its address field and its tabs are its own, HostPrivate.swift.)
    static let identifiers = [
        "BrowserToolbarIdentifier-v6", "BrowserStandaloneTabBarToolbarIdentifier-v4", "BrowserVerticalTabBarToolbarIdentifier-v2",
    ]
    // A Safari of Margin's starts with no private window and with none of the last run's, whatever the person chose for their
    // own: nobody asked Margin for those.
    static let startsPlain = ["-OpenPrivateWindowWhenNotRestoringSessionAtLaunch", "NO", "-AlwaysRestoreSessionAtLaunch", "NO"]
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
        var out: [String] = []
        for id in pinnedIdentifiers(profiles: profiles) where !lent(id, saved) {
            let key = configurationPrefix + id
            var config: [String: Any] = [:]
            for (k, v) in saved[key] as? [String: Any] ?? [:] where plistText(v) != nil { config[k] = v }
            config["TB Is Shown"] = false
            guard let text = plistText(config) else { continue }
            out += ["-" + key, text]
        }
        return out
    }

    // The one Tab Layout whose toolbar is left as the person has it: the one a rebuild switches to and back from (Separate
    // for a person's Compact, else Compact: SafariAX `layoutAway`). Never what Safari's windows have but for a moment, when
    // something that's only on Safari's toolbar is opened (HostSafari `overToolbar`). The person's own layout is in Safari's
    // `TabBarStyle` (1: Compact, 27.3). With none saved it isn't known, and every layout's is hidden: the first rebuild has
    // Safari save it, so it's known at the next start.
    static func lent(_ id: String, _ saved: [String: Any]) -> Bool {
        guard let style = saved[layoutKeys[0]] as? NSNumber else { return false }
        return id.contains(style.intValue == 1 ? "StandaloneTabBar" : "CompactTabBar") || style.intValue != 1 && id == identifiers[0]
    }

    // The identifiers pinned for these profiles (the default profile's, then each other one's).
    static func pinnedIdentifiers(profiles: [String]) -> [String] {
        var ids = identifiers
        for p in profiles where !p.isEmpty && p != SafariProfiles.defaultServerId && p.count <= 64
            && p.allSatisfy({ $0.isLetter || $0.isNumber || $0 == "-" }) {
            ids += profileIdentifiers(p)
        }
        return ids
    }
    // The identifiers an argument list pins (`arguments`' pairs; a running Safari's own, HostEngine).
    static func pinnedIdentifiers(arguments: [String]) -> [String] {
        let flag = "-" + configurationPrefix
        return arguments.filter { $0.hasPrefix(flag) }.map { String($0.dropFirst(flag.count)) }
            .filter { !$0.isEmpty && $0.count <= 160 && $0.allSatisfy({ $0.isLetter || $0.isNumber || $0 == "-" }) }
    }

    // `TB Is Shown` as saved: a boolean (Safari's own writes), or text (the argument's own value, `plistText`), nil: none.
    static func shownValue(_ config: [String: Any]?) -> Bool? {
        switch config?["TB Is Shown"] {
        case let n as NSNumber: return n.boolValue
        case let t as String: return (t as NSString).boolValue
        default: return nil
        }
    }

    // ---- The pin's marker (decisions/2026-12-20-safari-repair-marker-and-card-cache.md) ----
    // Recorded in Margin's own settings each time Margin starts Safari pinned (`arguments()`): the identifiers pinned,
    // when, and each one's `TB Is Shown` as the person had it before the pin. Only while it's there is anything put back
    // (`repair`), and only to the value it holds: a toolbar the person hid themselves stays hidden. Cleared by a repair
    // that read and settled every identifier it holds with no pinned Safari running (after it quit, before a launch).
    // Two more of Safari's settings that a run of Margin's can change, with them: the frame Safari gives its first window
    // (`frameKey`: with the Dock and the menu bar away that window is another size, and Safari saves it; "": none was), and
    // the Tab Layout, only while it's switched away for a rebuild (`noteLayout`): Margin or Safari ending right then would
    // leave the person's Safari with the other one.
    struct Marker: Equatable {
        var at: Date
        var shown: [String: Bool]
        var frame: String?
        var seen: [String]? // the ones Safari had saved at the last looks while it ran (`repair`)
        var layout: [String: NSNumber]?

        init(at: Date, shown: [String: Bool], frame: String? = nil, layout: [String: NSNumber]? = nil) {
            (self.at, self.shown, self.frame, self.layout) = (at, shown, frame, layout)
        }
        init?(_ plist: Any?) {
            guard let d = plist as? [String: Any], let at = d["at"] as? Double, let ids = d["shown"] as? [String: Any] else { return nil }
            var shown: [String: Bool] = [:]
            for (id, v) in ids { if let n = v as? NSNumber { shown[id] = n.boolValue } }
            guard !shown.isEmpty else { return nil }
            self.at = Date(timeIntervalSince1970: at)
            self.shown = shown
            frame = d["frame"] as? String
            seen = d["seen"] as? [String]
            layout = d["layout"] as? [String: NSNumber]
        }
        var plist: [String: Any] {
            var out: [String: Any] = ["at": at.timeIntervalSince1970, "shown": shown]
            if let frame { out["frame"] = frame }
            if let seen { out["seen"] = seen }
            if let layout { out["layout"] = layout }
            return out
        }
    }
    static let frameKey = "NSWindow Frame BrowserWindowFrame"
    static let layoutKeys = ["TabBarStyle", "ShowStandaloneTabBar"]
    // The person's Tab Layout, by its menu item's name after `TabBarStyle`: the one noted while it's switched away, else the
    // one Safari saved (at once, from its menu and its Settings), else the one its menu marks. The mark comes last: it's
    // Separate's in a Safari that has just started, until Safari looks at its menu again (2026-12-31: a person's Compact
    // taken for Separate, the toolbars left in and Safari left on the other layout). `there`: the menu's own items.
    static let layoutNames = ["Separate", "Compact", "Vertical"] // (by the number saved, 27.3)
    static func layout(noted: NSNumber?, saved: NSNumber?, marked: String?, there: [String]) -> String? {
        for n in [noted, saved] { if let n, layoutNames.indices.contains(n.intValue), there.contains(layoutNames[n.intValue]) { return layoutNames[n.intValue] } }
        return marked
    }
    static func layout(marked: String?, there: [String]) -> String? {
        guard !PrivateCalls.inTests else { return marked }
        return layout(noted: marker(in: record)?.layout?[layoutKeys[0]], saved: daemon().read(layoutKeys[0]) as? NSNumber, marked: marked, there: there)
    }
    // Around the two presses of a rebuild (SafariAX `rebuildToolbars`), off the main thread: the person's Tab Layout noted
    // in the marker, and out of it again once it's back.
    static func noteLayout() {
        guard !PrivateCalls.inTests, var m = marker(in: record), m.layout == nil else { return }
        let read = daemon().read
        m.layout = layoutKeys.reduce(into: [:]) { $0[$1] = read($1) as? NSNumber }
        setMarker(m, in: record)
    }
    static func layoutIsBack() {
        guard !PrivateCalls.inTests, var m = marker(in: record), m.layout != nil else { return }
        m.layout = nil
        setMarker(m, in: record)
    }
    static let markerKey = "MarginSafariBarePin"
    nonisolated(unsafe) static let record = UserDefaults.standard
    static func marker(in defaults: UserDefaults) -> Marker? { Marker(defaults.object(forKey: markerKey)) }
    static func setMarker(_ m: Marker?, in defaults: UserDefaults) {
        if let m { defaults.set(m.plist, forKey: markerKey) } else { defaults.removeObject(forKey: markerKey) }
    }
    // The marker for a pin of `ids` from Safari's saved configurations (`saved`): each one's `TB Is Shown` as saved, shown
    // when none is saved (Safari's default). An identifier an earlier marker still holds (its repair not done) keeps that
    // value: what's saved now may be the damage. A value saved as text is the argument's own (Safari writes a boolean),
    // saved by a pinned Safari before any marker: the person's was shown.
    static func marker(saved: [String: Any], ids: [String], earlier: Marker?, at: Date) -> Marker {
        var shown: [String: Bool] = [:]
        for id in ids {
            if let was = earlier?.shown[id] { shown[id] = was; continue }
            let config = saved[configurationPrefix + id] as? [String: Any]
            shown[id] = config?["TB Is Shown"] is String ? true : shownValue(config) ?? true
        }
        return Marker(at: at, shown: shown, frame: earlier?.frame ?? saved[frameKey] as? String ?? "", layout: earlier?.layout)
    }

    // A saved configuration as it should be again (`repair`): nil when nothing's to change. Only one saved hidden is
    // changed: `TB Is Shown` back to `shown` (the person's, the marker's); the modes the argument gave as text
    // (`plistText`) numbers again; everything else as saved. One saved shown is left alone (whoever showed it).
    static let modeKeys = ["TB Display Mode", "TB Icon Size Mode", "TB Size Mode"]
    static func repaired(_ config: [String: Any], to shown: Bool) -> [String: Any]? {
        guard shownValue(config) == false else { return nil }
        var out = config
        var changed = !(config["TB Is Shown"] is NSNumber) || shown
        out["TB Is Shown"] = shown
        for k in modeKeys { if let t = out[k] as? String, let n = Int(t) { out[k] = n; changed = true } }
        return changed ? out : nil
    }

    // Safari's preferences as `repair` reads and writes them: the preferences daemon's, or a test's.
    struct Preferences {
        var read: (String) -> Any?
        var write: ([String: [String: Any]]) -> Bool // set each and synchronize: whether it was
        var put: ([String: Any?]) -> Bool = { _ in true } // the same for settings of any kind (nil: taken away)
    }
    // Safari's preferences domain as the preferences daemon knows it (its container's; the old one with no container).
    private static func domain() -> CFString {
        let home = FileManager.default.homeDirectoryForCurrentUser
        let container = home.appendingPathComponent("Library/Containers/com.apple.Safari/Data/Library/Preferences")
        return FileManager.default.fileExists(atPath: container.path)
            ? container.appendingPathComponent("com.apple.Safari").path as CFString : "com.apple.Safari" as CFString
    }
    // Safari's settings as they are now, one by one; nil where macOS doesn't let Margin read them.
    static func saved() -> ((String) -> Any?)? { savedPreferences() == nil ? nil : daemon().read }
    private static func daemon() -> Preferences {
        let domain = domain()
        _ = CFPreferencesAppSynchronize(domain)
        return Preferences(
            read: { CFPreferencesCopyAppValue($0 as CFString, domain) },
            write: { values in
                for (k, v) in values { CFPreferencesSetAppValue(k as CFString, v as CFDictionary, domain) }
                return CFPreferencesAppSynchronize(domain)
            },
            put: { values in
                for (k, v) in values { CFPreferencesSetAppValue(k as CFString, v as CFPropertyList?, domain) }
                return CFPreferencesAppSynchronize(domain)
            })
    }

    // Each identifier the marker holds (of `ids`, when given) whose configuration Safari saved hidden, put back to the
    // marker's value (`repaired`): the ones put back. `final` (no pinned Safari runs: it quit, or one's about to be
    // started): the marker cleared once every identifier it holds was read and settled. Nothing without a marker. Never
    // under tests; off the main thread but at a launch (calls to the preferences daemon).
    // `left`: a record found at a start, of a run that ended without its last repair. The person may have used their own
    // Safari since: the frame goes back only over one that run was seen with.
    static func repair(ids: [String]?, final: Bool, left: Bool = false) -> [String] {
        guard !PrivateCalls.inTests else { return [] }
        guard marker(in: record) != nil else { return [] }
        return repair(ids: ids, final: final, left: left, defaults: record, preferences: daemon())
    }
    static func repair(ids: [String]?, final: Bool, left: Bool = false, defaults: UserDefaults, preferences: Preferences) -> [String] {
        guard var m = marker(in: defaults) else { return [] }
        let frame = preferences.read(frameKey) as? String ?? ""
        if !final, m.frame != nil, m.seen?.contains(frame) != true { m.seen = (m.seen ?? []).suffix(15) + [frame]; setMarker(m, in: defaults) }
        let wanted = ids.map(Set.init)
        var fixed: [String: [String: Any]] = [:]
        var settled = true
        for (id, shown) in m.shown.sorted(by: { $0.key < $1.key }) {
            guard wanted?.contains(id) ?? true else { settled = false; continue }
            let key = configurationPrefix + id
            guard let config = preferences.read(key) as? [String: Any], let put = repaired(config, to: shown) else { continue }
            fixed[key] = put
        }
        if !fixed.isEmpty, !preferences.write(fixed) { return [] }
        // (The window's frame and the Tab Layout only with no Safari running: it writes its own as it quits.)
        if final {
            var others: [String: Any?] = [:]
            if let was = m.frame, was != frame, !left || m.seen?.contains(frame) ?? true { others[frameKey] = .some(was.isEmpty ? nil : was) }
            for k in layoutKeys { if let was = m.layout, preferences.read(k) as? NSNumber != was[k] { others[k] = .some(was[k]) } }
            if !others.isEmpty, !preferences.put(others) { return [] }
        }
        if final, settled { setMarker(nil, in: defaults) }
        return fixed.keys.map { String($0.dropFirst(configurationPrefix.count)) }.sorted()
    }

    // Before every start of Safari Margin makes, pinned or not (`MarginSafariBare` off too): what a pinned Safari saved
    // hidden before (the marker's) put back, the marker cleared. On the main thread at Safari's launch; nothing to do
    // (one read of Margin's own settings) with no marker.
    static func repairBeforeLaunch() -> [String] { repair(ids: nil, final: true, left: true) }

    // What `arguments` reads, read now: nil and why when it can't be (no Full Disk Access, Safari's files not as
    // expected). Read on the main thread at Safari's launch, after `repairBeforeLaunch`: a property list (whether Safari's
    // preferences can be read at all), one small database query and calls to the preferences daemon (the pinned
    // configurations as Safari has them now, the repair's writes in). The marker recorded for the pin.
    static func arguments() -> (arguments: [String]?, why: String) {
        guard let file = savedPreferences() else { return (nil, "Safari's preferences aren't readable (no Full Disk Access)") }
        var profiles: [String] = []
        switch SafariProfiles.read() {
        case .read(let list): profiles = list.map(\.serverId)
        case .noAccess: return (nil, "Safari's profiles aren't readable (no Full Disk Access)")
        case .noSafari: break
        case .busy: return (nil, "Safari's profiles were busy")
        case .failed(let why): return (nil, "Safari's profiles didn't read (\(why))")
        }
        let ids = pinnedIdentifiers(profiles: profiles)
        let saved = current(file: file, ids: ids, preferences: daemon())
        let list = arguments(saved: saved, profiles: profiles)
        if !list.isEmpty { setMarker(marker(saved: saved, ids: ids.filter { !lent($0, saved) }, earlier: marker(in: record), at: Date()), in: record) }
        return (list, "\(list.count / 2) toolbar configurations, \(profiles.filter { $0 != SafariProfiles.defaultServerId }.count) other profiles")
    }
    // Safari's saved preferences with each pinned configuration as the preferences daemon has it (what a repair just
    // wrote, the file read before it not): the file's where the daemon has none.
    static func current(file: [String: Any], ids: [String], preferences: Preferences) -> [String: Any] {
        var out = file
        for id in ids {
            let key = configurationPrefix + id
            if let v = preferences.read(key) as? [String: Any] { out[key] = v }
        }
        for k in [frameKey, layoutKeys[0]] { if let v = preferences.read(k) { out[k] = v } }
        return out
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
