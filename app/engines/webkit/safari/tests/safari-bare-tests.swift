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
        "NSToolbar Configuration ProfileCompactTabBarBrowserToolbarIdentifier-v3-A8C3B0E9-7380-47F2-B49C-8AEF2960A155": [
            "TB Is Shown": true, "TB Saved": Date(),  // a date: left out
        ] as [String: Any],
        "TabBarStyle": 1,
    ]
    let args = SafariBare.arguments(saved: saved, profiles: ["DefaultProfile", "A8C3B0E9-7380-47F2-B49C-8AEF2960A155", "bad id; rm"])
    var pairs: [String: String] = [:]
    for i in stride(from: 0, to: args.count - 1, by: 2) { pairs[args[i]] = args[i + 1] }
    check("safari bare: pairs only", args.count % 2 == 0 && pairs.count * 2 == args.count, "\(args.count)")
    check("safari bare: every identifier of 27.3's, the default profile's and private browsing's, and the other profile's three",
          pairs.count == 9 && SafariBare.identifiers.allSatisfy { pairs["-NSToolbar Configuration " + $0] != nil }
              && SafariBare.profileIdentifiers("A8C3B0E9-7380-47F2-B49C-8AEF2960A155").allSatisfy { pairs["-NSToolbar Configuration " + $0] != nil },
          "\(pairs.keys.sorted())")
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
    let none = read("BrowserStandaloneTabBarToolbarIdentifier-v4")
    check("safari bare: none saved: hidden alone", none?.count == 1 && (none?["TB Is Shown"] as? String) == "0", "\(none ?? [:])")
    let profile = read("ProfileCompactTabBarBrowserToolbarIdentifier-v3-A8C3B0E9-7380-47F2-B49C-8AEF2960A155")
    check("safari bare: a value it can't write (a date) left out, the rest kept", profile?.count == 1 && (profile?["TB Is Shown"] as? String) == "0", "\(profile ?? [:])")

    // (Quotes, backslashes and control characters escaped.)
    let odd = SafariBare.plistText(["a\"b\\c\nd\u{1}"]) ?? ""
    let back = (try? PropertyListSerialization.propertyList(from: Data(odd.utf8), options: [], format: nil)) as? [String]
    check("safari bare: a string's quotes, backslashes and control characters", back == ["a\"b\\c\nd\u{1}"], odd)
    check("safari bare: no saved preferences read under the tests", SafariBare.savedPreferences() == nil)

    // A configuration a pinned Safari saved hidden into the person's settings: put back shown (`repaired`), whether it
    // saved its live toolbar (a boolean) or the argument's own value (text); its numbers back as numbers, the rest kept.
    let live: [String: Any] = ["TB Is Shown": false, "TB Display Mode": 2, "TB Item Identifiers": items]
    let fixedLive = SafariBare.repaired(live)
    check("safari bare: saved hidden (a boolean): shown again, the rest kept",
          (fixedLive?["TB Is Shown"] as? Bool) == true && (fixedLive?["TB Display Mode"] as? Int) == 2 && (fixedLive?["TB Item Identifiers"] as? [String]) == items,
          "\(fixedLive ?? [:])")
    let fixedText = SafariBare.repaired(["TB Is Shown": "0", "TB Display Mode": "2", "TB Size Mode": "1", "TB Icon Size Mode": "1", "TB Item Identifiers": items])
    check("safari bare: saved hidden (the argument's text): shown again, its modes numbers again",
          (fixedText?["TB Is Shown"] as? Bool) == true && (fixedText?["TB Display Mode"] as? Int) == 2 && (fixedText?["TB Size Mode"] as? Int) == 1
          && (fixedText?["TB Icon Size Mode"] as? Int) == 1 && (fixedText?["TB Item Identifiers"] as? [String]) == items, "\(fixedText ?? [:])")
    check("safari bare: saved shown, or with no shown value: left alone",
          SafariBare.repaired(["TB Is Shown": true, "TB Display Mode": "2"]) == nil && SafariBare.repaired(["TB Is Shown": "1"]) == nil
          && SafariBare.repaired(["TB Display Mode": 2]) == nil)
    check("safari bare: the identifiers an argument list pins",
          SafariBare.pinnedIdentifiers(arguments: ["-NSMenuEnableMenuBarAgent", "NO"] + args) == SafariBare.pinnedIdentifiers(profiles: ["A8C3B0E9-7380-47F2-B49C-8AEF2960A155"])
          && SafariBare.pinnedIdentifiers(arguments: ["-NSToolbar Configuration bad id", "{}"]).isEmpty,
          "\(SafariBare.pinnedIdentifiers(arguments: args))")
    check("safari bare: nothing repaired under the tests", SafariBare.repair(ids: ["BrowserToolbarIdentifier-v6"]).isEmpty)
}
