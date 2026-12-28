// Checks of the profiles' sets as Margin.app reads them (app/platforms/macos/shell/DataSets.swift, over margin-core's
// store: read only since the copies' sync went, 2026-12-02), part of tests.swift's run, and the helpers the other
// checks write sets with. The files themselves (atomic writes, backups, a crash mid-write, revisions, later formats
// left alone, the names on disk) are margin-core's tests: app/shared/core/src/data/set.rs and store.rs.
import Foundation

func tempFolder(_ name: String) -> URL {
  let url = FileManager.default.temporaryDirectory.appendingPathComponent("margin-app-tests-\(name)-\(UUID().uuidString)", isDirectory: true)
  try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
  return url
}

// A test's own settings, empty: one name for each test, whichever run it is. (With a name made up for each, every run left an
// empty file in ~/Library/Preferences for good: nothing takes one away. Two runs at once are told apart by their number.)
func testSuite(_ name: String) -> String {
  let suite = "margin-tests-\(name)-\(ProcessInfo.processInfo.processIdentifier % 8)"
  UserDefaults.standard.removePersistentDomain(forName: suite)
  return suite
}

func space(_ name: String, _ order: Int = 0) -> JSONObject { ["name": name, "emoji": "", "color": "#000", "order": order] }

extension DataSets {
  // A profile's set written as a copy's first set was: `{ collection: { id: value } }`, each item at `at`.
  func seed(_ p: DataProfile, _ values: [String: [String: Any]], at: Double = 10) {
    put(p, items: values.mapValues { list in list.mapValues { ["updatedAt": at, "value": $0] as JSONObject } as JSONObject })
  }
}

extension Tests {
  static func dataSets() {
    let root = tempFolder("data-sets")
    defer { try? FileManager.default.removeItem(at: root) }
    let sets = DataSets(root: root)
    sets.testClock(1000)
    check("data: nothing stored: no profiles, no set", sets.profiles().isEmpty && sets.set(of: DataProfile(browser: "safari", profile: "P1")) == nil)
    let p1 = DataProfile(browser: "safari", profile: "P1"), p2 = DataProfile(browser: "chrome", profile: "Default")
    sets.seed(p1, ["spaces": ["work": space("Work", 1)], "settings": ["theme": "pixel"]])
    sets.seed(p2, ["spaces": ["home": space("Home")]])
    check("data: each profile's set listed, by browser too", sets.profiles() == [p2, p1] && sets.profiles(browser: "safari") == [p1], "\(sets.profiles())")
    check("data: a collection's live values", (sets.values("spaces", of: p1)["work"] as? JSONObject)?["name"] as? String == "Work"
          && sets.values("settings", of: p1)["theme"] as? String == "pixel" && sets.values("pins", of: p1).isEmpty)
    check("data: a set's items, as stored", ((sets.set(of: p2)?["spaces"] as? JSONObject)?["home"] as? JSONObject)?["updatedAt"] as? Double == 10)
    let again = DataSets(root: root)
    check("data: read again by another reader", again.profiles(browser: "chrome") == [p2] && (again.values("spaces", of: p2)["home"] as? JSONObject)?["name"] as? String == "Home")
    check("data: the names on disk (the core's rule)", DataNames.fileName("s-Ab_9") == "s-%41b_9")
  }
}
