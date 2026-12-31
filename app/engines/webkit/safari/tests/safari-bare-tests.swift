// Safari with no toolbar (SafariBare.swift), part of tests.swift's run: the launch arguments built from a stand-in for
// Safari's saved preferences, never Safari's own: one pair per toolbar identifier Safari 27.3 uses (each other profile's
// too), each its saved configuration with `TB Is Shown` = 0 and its items kept, `{TB Is Shown=0}` where none is saved,
// an odd profile id left out, and the values as old-style property lists the argument domain reads back.
import Foundation

func safariBareTests() {
    let items = ["SidebarToolbarIdentifier", "BackForwardToolbarIdentifier", "InputFieldsToolbarIdentifier", "WebExtension-com.example.ext (ABCDE12345)"]
    let saved: [String: Any] = [
        "NSToolbar Configuration BrowserToolbarIdentifier-v6": [
            "TB Is Shown": true, "TB Display Mode": 2, "TB Size Mode": 1, "TB Item Identifiers": items,
        ] as [String: Any],
        "NSToolbar Configuration BrowserToolbarIdentifier-v5": ["TB Is Shown": true] as [String: Any], // an older version's: not passed
        "NSToolbar Configuration ProfileCompactTabBarBrowserToolbarIdentifier-v3-A1A1A1A1-0000-4000-8000-0000000000A1": [
            "TB Is Shown": true, "TB Saved": Date(),  // a date: left out
        ] as [String: Any],
        "TabBarStyle": 1,
    ]
    let args = SafariBare.arguments(saved: saved, profiles: ["DefaultProfile", "A1A1A1A1-0000-4000-8000-0000000000A1", "bad id; rm"])
    var pairs: [String: String] = [:]
    for i in stride(from: 0, to: args.count - 1, by: 2) { pairs[args[i]] = args[i + 1] }
    check("safari bare: pairs only", args.count % 2 == 0 && pairs.count * 2 == args.count, "\(args.count)")
    check("safari bare: every identifier of 27.3's but the lent layout's, the default profile's and the other profile's, none of private browsing's",
          pairs.count == 4 && !pairs.keys.contains { $0.contains("PrivateBrowsing") } && (SafariBare.identifiers + SafariBare.profileIdentifiers("A1A1A1A1-0000-4000-8000-0000000000A1"))
              .allSatisfy { (pairs["-NSToolbar Configuration " + $0] == nil) == $0.contains("Standalone") },
          "\(pairs.keys.sorted())")
    // (Compact is this person's layout, 1: Separate's toolbar is left as it is, for what opens only from a toolbar. With
    // another one it's Compact's; with none saved every one is hidden.)
    func left(_ style: Int?) -> [String] {
        var its = saved
        its["TabBarStyle"] = style
        let made = SafariBare.arguments(saved: its, profiles: ["A8C3"])
        return (SafariBare.identifiers + SafariBare.profileIdentifiers("A8C3")).filter { !made.contains("-NSToolbar Configuration " + $0) }
    }
    check("safari bare: the layout a rebuild goes by keeps its toolbar, never the person's own", left(1).count == 2 && left(1).allSatisfy { $0.contains("Standalone") }
          && [0, 2].allSatisfy { left($0) == ["BrowserToolbarIdentifier-v6", "ProfileCompactTabBarBrowserToolbarIdentifier-v3-A8C3"] }
          && left(nil).isEmpty, "\(left(1)) \(left(0)) \(left(2)) \(left(nil))")
    // (Which layout is the person's: a menu's mark is Separate's until Safari has looked at it again.)
    let menu = ["Separate", "Compact", "Vertical"]
    func layout(_ noted: NSNumber? = nil, _ saved: NSNumber? = nil, marked: String? = "Separate", _ there: [String] = menu) -> String? { SafariBare.layout(noted: noted, saved: saved, marked: marked, there: there) }
    check("safari bare: the person's layout is the one Safari saved, whatever its menu marks", (0...2).map { layout(nil, NSNumber(value: $0)) } == menu)
    check("safari bare: ...the one noted, while it's switched away", layout(1, 0) == "Compact" && layout(0, 1, marked: "Compact") == "Separate")
    check("safari bare: ...the one marked, with none saved, an unknown one, or one its menu doesn't have",
          layout(marked: "Compact") == "Compact" && layout(nil, 7) == "Separate" && layout(nil, 2, ["Separate", "Compact"]) == "Separate" && layout(marked: nil) == nil)
    check("safari bare: an older version's identifier isn't passed", pairs["-NSToolbar Configuration BrowserToolbarIdentifier-v5"] == nil)
    check("safari bare: a profile id that isn't one is left out", !args.contains { $0.contains("bad id") })

    // (Each value read back as the argument domain reads it: an old-style property list.)
    func read(_ id: String) -> [String: Any]? {
        guard let text = pairs["-NSToolbar Configuration " + id], let data = text.data(using: .utf8) else { return nil }
        return (try? PropertyListSerialization.propertyList(from: data, options: [], format: nil)) as? [String: Any]
    }
    let compact = read("BrowserToolbarIdentifier-v6")
    check("safari bare: the saved configuration hidden", (compact?["TB Is Shown"] as? String) == "0", "\(compact ?? [:])")
    check("safari bare: the person's items kept, in order", (compact?["TB Item Identifiers"] as? [String]) == items, "\(compact?["TB Item Identifiers"] ?? "none")")
    check("safari bare: its other settings kept", (compact?["TB Display Mode"] as? String) == "2" && (compact?["TB Size Mode"] as? String) == "1")
    let none = read("BrowserVerticalTabBarToolbarIdentifier-v2")
    check("safari bare: none saved: hidden alone", none?.count == 1 && (none?["TB Is Shown"] as? String) == "0", "\(none ?? [:])")
    let profile = read("ProfileCompactTabBarBrowserToolbarIdentifier-v3-A1A1A1A1-0000-4000-8000-0000000000A1")
    check("safari bare: a value it can't write (a date) left out, the rest kept", profile?.count == 1 && (profile?["TB Is Shown"] as? String) == "0", "\(profile ?? [:])")

    // (Quotes, backslashes and control characters escaped.)
    let odd = SafariBare.plistText(["a\"b\\c\nd\u{1}"]) ?? ""
    let back = (try? PropertyListSerialization.propertyList(from: Data(odd.utf8), options: [], format: nil)) as? [String]
    check("safari bare: a string's quotes, backslashes and control characters", back == ["a\"b\\c\nd\u{1}"], odd)
    check("safari bare: no saved preferences read under the tests", SafariBare.savedPreferences() == nil)

    // A configuration a pinned Safari saved hidden into the person's settings: put back to the person's value
    // (`repaired(_:to:)`), whether it saved its live toolbar (a boolean) or the argument's own value (text); its numbers
    // back as numbers, the rest kept.
    let live: [String: Any] = ["TB Is Shown": false, "TB Display Mode": 2, "TB Item Identifiers": items]
    let fixedLive = SafariBare.repaired(live, to: true)
    check("safari bare: saved hidden (a boolean), the person's shown: shown again, the rest kept",
          (fixedLive?["TB Is Shown"] as? Bool) == true && (fixedLive?["TB Display Mode"] as? Int) == 2 && (fixedLive?["TB Item Identifiers"] as? [String]) == items,
          "\(fixedLive ?? [:])")
    let fixedText = SafariBare.repaired(["TB Is Shown": "0", "TB Display Mode": "2", "TB Size Mode": "1", "TB Icon Size Mode": "1", "TB Item Identifiers": items], to: true)
    check("safari bare: saved hidden (the argument's text): shown again, its modes numbers again",
          (fixedText?["TB Is Shown"] as? Bool) == true && (fixedText?["TB Display Mode"] as? Int) == 2 && (fixedText?["TB Size Mode"] as? Int) == 1
          && (fixedText?["TB Icon Size Mode"] as? Int) == 1 && (fixedText?["TB Item Identifiers"] as? [String]) == items, "\(fixedText ?? [:])")
    check("safari bare: saved shown, or with no shown value: left alone",
          SafariBare.repaired(["TB Is Shown": true, "TB Display Mode": "2"], to: true) == nil && SafariBare.repaired(["TB Is Shown": "1"], to: true) == nil
          && SafariBare.repaired(["TB Display Mode": 2], to: true) == nil)
    check("safari bare: saved hidden and the person's hidden too: left hidden (nothing to change, a boolean already)",
          SafariBare.repaired(live, to: false) == nil)
    let textHidden = SafariBare.repaired(["TB Is Shown": "0", "TB Display Mode": "2"], to: false)
    check("safari bare: the argument's text where the person's was hidden: hidden, typed again",
          (textHidden?["TB Is Shown"] as? Bool) == false && (textHidden?["TB Display Mode"] as? Int) == 2, "\(textHidden ?? [:])")

    // The pin's marker (decisions/2026-12-20-safari-repair-marker-and-card-cache.md): each identifier's value as the
    // person had it before the pin, and the repair only while it's there, only back to that value.
    let v6 = "BrowserToolbarIdentifier-v6", v4 = "BrowserStandaloneTabBarToolbarIdentifier-v4", vertical = "BrowserVerticalTabBarToolbarIdentifier-v2"
    let pinnedSaved: [String: Any] = [
        "NSToolbar Configuration " + v6: ["TB Is Shown": true, "TB Item Identifiers": items] as [String: Any],
        "NSToolbar Configuration " + v4: ["TB Is Shown": false] as [String: Any], // the person hid it
        "NSToolbar Configuration " + vertical: ["TB Is Shown": "0"] as [String: Any], // the argument's own, saved before any marker
    ]
    let at = Date(timeIntervalSince1970: 1_800_000_000)
    let m = SafariBare.marker(saved: pinnedSaved, ids: [v6, v4, vertical, "PrivateBrowsingCompactTabBarBrowserToolbarIdentifier-v3"], earlier: nil, at: at)
    check("safari bare: the marker holds each pinned identifier's value as the person had it (none saved: shown; the argument's text: shown)",
          m.at == at && m.shown == [v6: true, v4: false, vertical: true, "PrivateBrowsingCompactTabBarBrowserToolbarIdentifier-v3": true], "\(m.shown)")
    let damaged: [String: Any] = ["NSToolbar Configuration " + v6: ["TB Is Shown": false] as [String: Any]]
    let again = SafariBare.marker(saved: damaged, ids: [v6, v4], earlier: SafariBare.Marker(at: at, shown: [v6: true]), at: at.addingTimeInterval(60))
    check("safari bare: an earlier marker's value kept (what's saved now may be the damage)", again.shown == [v6: true, v4: true], "\(again.shown)")
    check("safari bare: the marker read back as written", SafariBare.Marker(m.plist) == m && SafariBare.Marker(nil) == nil && SafariBare.Marker(["at": 1.0]) == nil)

    let suite = testSuite("safari-bare")
    if let defaults = UserDefaults(suiteName: suite) {
        defer { defaults.removePersistentDomain(forName: suite) }
        var prefs: [String: Any] = [
            "NSToolbar Configuration " + v6: ["TB Is Shown": false, "TB Item Identifiers": items] as [String: Any],
            "NSToolbar Configuration " + v4: ["TB Is Shown": false] as [String: Any],
        ]
        var writes = 0
        var writable = true
        let store = SafariBare.Preferences(read: { prefs[$0] }, write: { values in
            guard writable else { return false }
            writes += 1
            for (k, v) in values { prefs[k] = v }
            return true
        })
        check("safari bare: no marker: nothing put back, nothing written",
              SafariBare.repair(ids: nil, final: true, defaults: defaults, preferences: store).isEmpty && writes == 0
              && (prefs["NSToolbar Configuration " + v6] as? [String: Any]).flatMap(SafariBare.shownValue) == false)
        SafariBare.setMarker(SafariBare.Marker(at: at, shown: [v6: true, v4: false]), in: defaults)
        let during = SafariBare.repair(ids: [v6, v4], final: false, defaults: defaults, preferences: store)
        check("safari bare: while Safari runs: put back to the person's values only (the one they hid stays hidden), the marker kept",
              during == [v6] && writes == 1 && (prefs["NSToolbar Configuration " + v6] as? [String: Any]).flatMap(SafariBare.shownValue) == true
              && (prefs["NSToolbar Configuration " + v6] as? [String: Any])?["TB Item Identifiers"] as? [String] == items
              && (prefs["NSToolbar Configuration " + v4] as? [String: Any]).flatMap(SafariBare.shownValue) == false
              && SafariBare.marker(in: defaults) != nil, "\(during) \(prefs)")
        prefs["NSToolbar Configuration " + v6] = ["TB Is Shown": false] as [String: Any]
        writable = false
        let failed = SafariBare.repair(ids: nil, final: true, defaults: defaults, preferences: store)
        check("safari bare: a write that didn't take: nothing said put back, the marker kept", failed.isEmpty && SafariBare.marker(in: defaults) != nil)
        writable = true
        let some = SafariBare.repair(ids: [v4], final: true, defaults: defaults, preferences: store)
        check("safari bare: a final repair of some of the marker's identifiers: the marker kept for the rest",
              some.isEmpty && SafariBare.marker(in: defaults) != nil, "\(some)")
        let last = SafariBare.repair(ids: nil, final: true, defaults: defaults, preferences: store)
        check("safari bare: once Safari's gone: put back and the marker cleared; never again after",
              last == [v6] && SafariBare.marker(in: defaults) == nil
              && SafariBare.repair(ids: nil, final: true, defaults: defaults, preferences: store).isEmpty, "\(last)")
        // (What `arguments` reads: the configurations as the daemon has them, the repair's writes in, over the file's.)
        let file: [String: Any] = ["NSToolbar Configuration " + v6: ["TB Is Shown": false] as [String: Any], "TabBarStyle": 1]
        let now = SafariBare.current(file: file, ids: [v6, vertical], preferences: store)
        check("safari bare: the saved configurations read from the daemon after the repair, the file's where it has none",
              (now["NSToolbar Configuration " + v6] as? [String: Any]).flatMap(SafariBare.shownValue) == true && now["TabBarStyle"] as? Int == 1
              && now["NSToolbar Configuration " + vertical] == nil, "\(now)")
    } else {
        check("safari bare: a defaults suite for the marker's tests", false)
    }
    check("safari bare: the identifiers an argument list pins",
          SafariBare.pinnedIdentifiers(arguments: ["-NSMenuEnableMenuBarAgent", "NO"] + args) == SafariBare.pinnedIdentifiers(profiles: ["A1A1A1A1-0000-4000-8000-0000000000A1"]).filter { !$0.contains("Standalone") }
          && SafariBare.pinnedIdentifiers(arguments: ["-NSToolbar Configuration bad id", "{}"]).isEmpty,
          "\(SafariBare.pinnedIdentifiers(arguments: args))")
    check("safari bare: nothing repaired under the tests", SafariBare.repair(ids: ["BrowserToolbarIdentifier-v6"], final: true).isEmpty
          && SafariBare.repairBeforeLaunch().isEmpty)
}
