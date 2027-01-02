// Settings › Browser's reads of Firefox's files (GeckoSetup.swift), against a folder made here, never the person's.

import AppKit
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
    // Several profiles, and Firefox set to ask at each start: started with the one it was used with last.
    let data = root.appendingPathComponent("Firefox")
    check("firefox setup: it doesn't ask for a profile: none said", GeckoSetup.profileArguments(data: data).isEmpty)
    check("firefox setup: never run: none said", GeckoSetup.profileArguments(data: root.appendingPathComponent("nowhere")).isEmpty)
    let asks = root.appendingPathComponent("asks")
    write("asks/Profiles/b.work/x", Data())
    write("asks/profiles.ini", Data("[Profile1]\nPath=Profiles/gone\nIsRelative=1\nShowSelector=1\n\n[Profile0]\nName=x\nIsRelative=1\nPath=Profiles/b.work\nStoreID=1\nShowSelector=1\n\n[Install1]\nDefault=Profiles/b.work\nLocked=1\n".utf8))
    check("firefox setup: it asks at each start: the one used last is said", GeckoSetup.profileArguments(data: asks) == ["--profile", asks.appendingPathComponent("Profiles/b.work").path], "\(GeckoSetup.profileArguments(data: asks))")
    write("asks/profiles.ini", Data("[Profile1]\nPath=Profiles/gone\nIsRelative=1\nShowSelector=1\n".utf8))
    check("firefox setup: ...its folder gone: none said", GeckoSetup.profileArguments(data: asks).isEmpty)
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
    func edition(_ there: [String], _ running: [String] = [], _ remembered: String? = nil) -> String {
        GeckoSetup.edition(of: there, running: running, remembered: remembered)
    }
    check("firefox setup: none installed, or one: that one", edition([]) == everyday && edition([developer]) == developer)
    check("firefox setup: no previous link: the everyday one", edition([everyday, developer]) == everyday)
    check("firefox setup: the edition that answered before", edition([everyday, developer], [], developer) == developer)
    check("firefox setup: an open copy comes first", edition([everyday, developer], [everyday], developer) == everyday)
    for path in ["away/extensions.json", "Firefox/Profiles/a.default/extensions.json"] { write(path, Data("{".utf8)) }
    check("firefox setup: its files unreadable: unknown, never a guess", now().extensionState == "unknown")
    check("firefox setup: its bundle as the core's and the engine's",
          SessionRules.call(["rule": "defaultBrowser", "setting": GeckoSetup.id])["bundleId"] as? String == everyday && HostTarget.itemBrowser(GeckoSetup.id)?.bundle == GeckoSetup.bundle)

    geckoExtensionTests(root.appendingPathComponent("two", isDirectory: true))
}

// The add-ons turned on in a profile (GeckoExtensions.swift): their names and icons, from its files and theirs.
private func geckoExtensionTests(_ root: URL) {
    let profile = root.appendingPathComponent("Profiles/a.default", isDirectory: true)
    func write(_ path: String, _ data: Data) {
        let url = root.appendingPathComponent(path)
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? data.write(to: url)
    }
    func json(_ value: Any) -> Data { try! JSONSerialization.data(withJSONObject: value) }
    // An add-on's file, as Mozilla's are: a zip, its files deflated (`-0`: stored).
    func pack(_ name: String, _ files: [String: Data], _ how: String = "-9") -> String {
        for (path, data) in files { write("src/\(name)/\(path)", data) }
        let zip = Process()
        zip.executableURL = URL(fileURLWithPath: "/usr/bin/zip")
        zip.currentDirectoryURL = root.appendingPathComponent("src/\(name)")
        zip.arguments = ["-q", "-r", how, root.appendingPathComponent("\(name).xpi").path, "."]
        try? zip.run()
        zip.waitUntilExit()
        return root.appendingPathComponent("\(name).xpi").path
    }
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 48, pixelsHigh: 48, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    NSColor.red.setFill()
    NSBezierPath(ovalIn: NSRect(x: 8, y: 8, width: 32, height: 32)).fill()
    NSGraphicsContext.restoreGraphicsState()
    let png = rep.representation(using: .png, properties: [:])!, long = Data(String(repeating: "margin ", count: 9000).utf8)
    let panel = pack("panel", ["manifest.json": json(["action": ["default_popup": "p.html", "default_icon": ["16": "i/s.png", "48": "/i/b.png"]]]), "i/b.png": png, "long.txt": long, "empty.txt": Data()])
    let stored = pack("stored", ["manifest.json": Data("// (as Firefox takes it)\n{\"browser_action\": {}, \"icons\": {\"48\": \"b.png\"}}".utf8), "b.png": png], "-0")
    let plain = pack("plain", ["manifest.json": json(["content_scripts": []])])
    write("folder/manifest.json", json(["action": ["default_icon": "../../secret.png"]]))
    write("secret.png", png)
    func addon(_ id: String, _ name: String, _ path: String, _ more: [String: Any] = [:]) -> [String: Any] {
        ["id": id, "type": "extension", "active": true, "location": "app-profile", "path": path, "defaultLocale": ["name": name]].merging(more) { $1 }
    }
    write("profiles.ini", Data("[Profile0]\nIsRelative=1\nPath=Profiles/a.default\n".utf8))
    write("Profiles/a.default/.parentlock", Data())
    check("firefox extensions: a profile with no list: not known, never a guess", GeckoExtensions.enabled(in: profile) == nil)
    let folder = root.appendingPathComponent("folder").path
    write("Profiles/a.default/extensions.json", json(["addons": [
        addon("{0A-b}", "zebra", panel), addon("Old.One@x.org", "Stored", stored, ["locales": [["locales": ["en", "de"], "name": "Its name here"], ["locales": ["xx"], "name": "no"]]]),
        addon("plain@x", "No button", plain), addon("off@x", "Off", panel, ["active": false]), addon("hidden@x", "Hidden", panel, ["hidden": true]), addon("built@x", "Built in", panel, ["location": "app-builtin"]),
        addon("theme@x", "Theme", panel, ["type": "theme"]), addon(GeckoSetup.extensionId, "Margin", panel), addon("folder@x", "By hand", folder), addon("gone@x", "Gone", "/nowhere/x.xpi"), addon("a b@x", "Odd", panel),
    ]]))
    let all = GeckoExtensions.enabled(in: profile), local = Locale.preferredLanguages.first.map { $0.lowercased().hasPrefix("en") || $0.lowercased().hasPrefix("de") } == true
    check("firefox extensions: those turned on that have a button; never Margin's own nor Firefox's",
          all?.map(\.name) == ["By hand", local ? "Its name here" : "Stored", "zebra"], "\(all?.map(\.name) ?? [])")
    check("firefox extensions: one with a panel is waited for longer", all?.map(\.waits) == [1.2, 1.2, 4], "\(all?.map(\.waits) ?? [])")
    check("firefox extensions: each one's id is one the toolbar may ask for", all?.allSatisfy { SafariTool.extensionID($0.id) && GeckoExtensions.bare($0.id) != nil } == true
          && GeckoExtensions.bare("moz-extension:a/b") == nil && GeckoExtensions.bare("chrome-extension:a") == nil && GeckoExtensions.bare("moz-extension:") == nil)
    check("firefox extensions: the name of its button, as Firefox makes it", GeckoExtensions.widget("moz-extension:{0A-b}") == "_0a-b_" && GeckoExtensions.widget("moz-extension:Old.One@x.org") == "old_one_x_org")
    check("firefox extensions: no Firefox with that profile open: not known", GeckoExtensions.enabled(pid: getpid(), data: root) == nil)
    check("firefox extensions: its icon, from its file; never a file outside its own",
          GeckoExtensions.icon("moz-extension:{0A-b}", data: root)?.plain == false && GeckoExtensions.icon("moz-extension:Old.One@x.org", data: root) != nil && GeckoExtensions.icon("moz-extension:folder@x", data: root) == nil)
    let zip = URL(fileURLWithPath: panel)
    check("zip: a file as it was, an empty one, one that isn't there",
          ZipFile.read("long.txt", in: zip) == long && ZipFile.read("empty.txt", in: zip) == Data() && ZipFile.read("long", in: zip) == nil && ZipFile.read("i/b.png", in: zip) == png)
    write("cut.xpi", (try! Data(contentsOf: zip)).dropLast(400))
    write("odd.xpi", Data(repeating: 0x50, count: 30))
    check("zip: one cut short, or none at all: nothing", ZipFile.read("long.txt", in: root.appendingPathComponent("cut.xpi")) == nil && ZipFile.read("long.txt", in: root.appendingPathComponent("odd.xpi")) == nil && ZipFile.read("x", in: root.appendingPathComponent("none")) == nil)
}
