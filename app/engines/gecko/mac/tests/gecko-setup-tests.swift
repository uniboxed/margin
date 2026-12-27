// Settings › Browser's reads of Firefox's files (GeckoSetup.swift), against a folder made here, never the person's.

import Foundation

func geckoSetupTests() {
    let root = FileManager.default.temporaryDirectory.appendingPathComponent("margin-gecko-setup-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: root) }
    func write(_ path: String, _ data: Data) {
        let url = root.appendingPathComponent(path)
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? data.write(to: url)
    }
    func json(_ path: String, _ value: Any) { write(path, (try? JSONSerialization.data(withJSONObject: value)) ?? Data()) }
    let connector = root.appendingPathComponent("Margin.app/Contents/Helpers/margin-connector"), id = GeckoSetup.extensionId
    write("Margin.app/Contents/Helpers/margin-connector", Data("#!/bin/sh\n".utf8))
    try? FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: connector.path)
    func now() -> ChromiumSetup.Files { GeckoSetup.read(root: root, connector: connector) }

    check("firefox setup: never run: its host file missing, Margin missing", now() == .init(hostFile: "missing", extensionState: "missing", profilesOn: 0))
    write("Firefox/profiles.ini", Data("[Install1]\nDefault=Profiles/a.default\n\n[Profile1]\nName=x\nIsRelative=1\nPath=Profiles/a.default\n\n[Profile0]\nIsRelative=0\nPath=\(root.path)/away\n\n[General]\nVersion=2\n".utf8))
    json("Firefox/Profiles/a.default/extensions.json", ["addons": [["id": "other@x", "active": true]]])
    json("Mozilla/NativeMessagingHosts/\(ChromiumSetup.hostName).json", ["name": ChromiumSetup.hostName, "path": connector.path, "type": "stdio", "allowed_extensions": [id]])
    check("firefox setup: registered, Margin not added", now() == .init(hostFile: "ok", extensionState: "missing", profilesOn: 0), "\(now())")
    check("firefox setup: another copy's connector: other", GeckoSetup.hostFile(root: root, connector: root.appendingPathComponent("elsewhere")) == "other")
    json("Firefox/Profiles/a.default/extensions.json", ["addons": [["id": id, "active": false, "userDisabled": true]]])
    check("firefox setup: added and turned off", now().extensionState == "off", "\(now())")
    json("away/extensions.json", ["addons": [["id": id, "active": true]]])
    check("firefox setup: on in a profile kept elsewhere", now().extensionState == "on" && now().profilesOn == 1, "\(now())")
    json("Mozilla/NativeMessagingHosts/\(ChromiumSetup.hostName).json", ["name": ChromiumSetup.hostName, "path": connector.path, "allowed_extensions": ["other@x"]])
    check("firefox setup: a host file for another add-on: missing", now().hostFile == "missing")
    // The Firefox started: the everyday one, unless Margin's add-on is on only in another of its editions.
    let (everyday, developer) = (GeckoSetup.editions[0], GeckoSetup.editions[1])
    func edition(_ there: [String]) -> String {
        GeckoSetup.edition(of: there, data: root.appendingPathComponent("Firefox")) { $0.lastPathComponent == "Dev.app" ? developer : $0.lastPathComponent == "Firefox.app" ? everyday : nil }
    }
    check("firefox setup: none installed, or one: that one", edition([]) == everyday && edition([developer]) == developer)
    check("firefox setup: two, the add-on in neither as far as is known: the everyday one", edition([everyday, developer]) == everyday)
    write("away/compatibility.ini", Data("[Compatibility]\nLastVersion=1\nLastPlatformDir=/Applications/Dev.app/Contents/Resources\n".utf8))
    write("Firefox/Profiles/a.default/compatibility.ini", Data("[Compatibility]\nLastPlatformDir=/Applications/Firefox.app/Contents/Resources\n".utf8))
    check("firefox setup: ...on in the other's profile, off in its own: the other", edition([everyday, developer]) == developer)
    json("Firefox/Profiles/a.default/extensions.json", ["addons": [["id": id, "active": true]]])
    check("firefox setup: ...on in both: the everyday one", edition([everyday, developer]) == everyday)
    for path in ["away/extensions.json", "Firefox/Profiles/a.default/extensions.json"] { write(path, Data("{".utf8)) }
    check("firefox setup: its files unreadable: unknown, never a guess", now().extensionState == "unknown")
    check("firefox setup: its bundle as the core's and the engine's",
          SessionRules.call(["rule": "defaultBrowser", "setting": GeckoSetup.id])["bundleId"] as? String == everyday && HostTarget.itemBrowser(GeckoSetup.id)?.bundle == GeckoSetup.bundle)
}
