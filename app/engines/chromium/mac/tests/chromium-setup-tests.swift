// Settings › Browser's reads of Chrome's, Edge's and Brave's files (ChromiumSetup.swift), against folders made here: a browser's
// Application Support as it keeps it (Local State's profiles, each one's Preferences and Secure Preferences, its
// NativeMessagingHosts), never the person's.

import AppKit
import Foundation

func chromiumSetupTests() {
    let root = FileManager.default.temporaryDirectory.appendingPathComponent("margin-chromium-setup-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: root) }
    let chrome = ChromiumBrowser.named("chrome")!
    let data = root.appendingPathComponent(chrome.folder)
    func write(_ path: String, _ value: Any) {
        let url = data.appendingPathComponent(path)
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? JSONSerialization.data(withJSONObject: value).write(to: url)
    }
    let id = ChromiumSetup.extensionId
    let connector = root.appendingPathComponent("Margin.app/Contents/Helpers/margin-connector")
    try? FileManager.default.createDirectory(at: connector.deletingLastPathComponent(), withIntermediateDirectories: true)
    FileManager.default.createFile(atPath: connector.path, contents: Data("#!/bin/sh\n".utf8), attributes: [.posixPermissions: 0o755])

    // Never run: nothing there.
    check("chromium setup: a browser never run: its host file missing, Margin missing",
          ChromiumSetup.read(chrome, root: root, connector: connector) == .init(hostFile: "missing", extensionState: "missing", profilesOn: 0))
    // Run once, Margin not added; its host file written by this Margin.app.
    write("Local State", ["profile": ["info_cache": ["Default": ["name": "Personal"], "Profile 1": ["name": "Work"], "../x": [:]]]])
    write("Default/Preferences", ["extensions": ["settings": ["other": [:]]]])
    write("NativeMessagingHosts/\(ChromiumSetup.hostName).json", ["name": ChromiumSetup.hostName, "path": connector.path, "type": "stdio", "allowed_origins": ["chrome-extension://\(id)/"]])
    var r = ChromiumSetup.read(chrome, root: root, connector: connector)
    check("chromium setup: registered, Margin not added", r.hostFile == "ok" && r.extensionState == "missing" && r.profilesOn == 0, "\(r)")
    check("chromium setup: another copy's connector: other", ChromiumSetup.hostFile(data: data, connector: root.appendingPathComponent("elsewhere")) == "other")
    // Added but turned off (Developer mode's Load unpacked keeps it in Secure Preferences on the Mac).
    write("Default/Secure Preferences", ["extensions": ["settings": [id: ["disable_reasons": [1]]]]])
    r = ChromiumSetup.read(chrome, root: root, connector: connector)
    check("chromium setup: added and turned off", r.extensionState == "off" && r.profilesOn == 0, "\(r)")
    // On in one profile, said the old way and the new.
    write("Profile 1/Preferences", ["extensions": ["settings": [id: ["state": 1]]]])
    r = ChromiumSetup.read(chrome, root: root, connector: connector)
    check("chromium setup: on in one profile", r.extensionState == "on" && r.profilesOn == 1, "\(r)")
    write("Profile 1/Preferences", ["extensions": ["settings": [id: ["disable_reasons": 0]]]])
    r = ChromiumSetup.read(chrome, root: root, connector: connector)
    check("chromium setup: on, no reason to be off", r.extensionState == "on" && r.profilesOn == 1, "\(r)")
    // A host file that allows another extension, or names nothing that runs: missing.
    write("NativeMessagingHosts/\(ChromiumSetup.hostName).json", ["name": ChromiumSetup.hostName, "path": connector.path, "allowed_origins": ["chrome-extension://other/"]])
    check("chromium setup: a host file for another extension: missing", ChromiumSetup.hostFile(data: data, connector: connector) == "missing")
    write("NativeMessagingHosts/\(ChromiumSetup.hostName).json", ["name": ChromiumSetup.hostName, "path": "/nowhere/margin-connector", "allowed_origins": ["chrome-extension://\(id)/"]])
    check("chromium setup: a host file naming no connector: missing", ChromiumSetup.hostFile(data: data, connector: connector) == "missing")
    // Unreadable Local State: unknown, never a guess.
    try? Data("{".utf8).write(to: data.appendingPathComponent("Local State"))
    check("chromium setup: Local State unreadable: unknown", ChromiumSetup.extensionState(data: data).state == "unknown")
    // What Settings takes: a browser not installed says only that; one installed every fact read.
    let none = ChromiumSetup.facts(chrome, installed: false, running: false, outside: false, linked: false, files: nil)
    check("chromium setup: not installed: only that said", Set(none.keys) == ["id", "name", "short", "installed"] && none["installed"] as? Bool == false)
    let some = ChromiumSetup.facts(chrome, installed: true, running: true, outside: true, linked: false,
                                   files: .init(hostFile: "ok", extensionState: "on", profilesOn: 2))
    check("chromium setup: installed: every fact for the form",
          some["outside"] as? Bool == true && some["hostFile"] as? String == "ok" && some["extension"] as? String == "on" && some["profiles"] as? Int == 2)
    // Brave looks for host files in Chrome's folder: its own is never read.
    let brave = ChromiumBrowser.named("brave")!, both = root.appendingPathComponent("two")
    func host(_ folder: String, _ path: String) {
        let url = both.appendingPathComponent("\(folder)/NativeMessagingHosts/\(ChromiumSetup.hostName).json")
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? JSONSerialization.data(withJSONObject: ["name": ChromiumSetup.hostName, "path": path, "allowed_origins": ["chrome-extension://\(id)/"]]).write(to: url)
    }
    host(brave.folder, connector.path)
    check("chromium setup: Brave: a host file in its own folder isn't one it reads", ChromiumSetup.read(brave, root: both, connector: connector).hostFile == "missing")
    host(chrome.folder, connector.path)
    check("chromium setup: Brave: registered by the one in Chrome's folder", ChromiumSetup.read(brave, root: both, connector: connector).hostFile == "ok" && brave.hosts == chrome.hosts)
    check("chromium setup: the table: Chrome, Edge and Brave, their bundles as the core's",
          ChromiumBrowser.all.map(\.id) == ["chrome", "edge", "brave"] && ChromiumBrowser.all.allSatisfy { HostTarget.itemBrowser($0.id)?.bundle == $0.bundle })

    chromiumExtensionTests(root.appendingPathComponent("two", isDirectory: true))
}

// The extensions turned on in a profile (ChromiumExtensions.swift): its button's name and icon, from the profile's own files.
private func chromiumExtensionTests(_ root: URL) {
    let edge = ChromiumBrowser.named("edge")!, data = root.appendingPathComponent(edge.folder)
    func write(_ path: String, _ bytes: Data) {
        let url = path.hasPrefix("/") ? URL(fileURLWithPath: path) : data.appendingPathComponent(path)
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? bytes.write(to: url)
    }
    func write(_ path: String, _ value: Any) { write(path, try! JSONSerialization.data(withJSONObject: value)) }
    func id(_ c: String) -> String { String(repeating: c, count: 32) }
    func names(_ copy: String) -> [String]? { ChromiumExtensions.enabled(edge, copy: copy, root: root)?.map(\.name) }
    let margin = ChromiumSetup.extensionId, own = root.appendingPathComponent("mine").path
    check("chromium extensions: a browser never run: not known", names("copy-one-1") == nil)
    let action: [String: Any] = ["action": ["default_popup": "p.html", "default_icon": ["16": "s.png", "48": "b.png"]]]
    func entry(_ name: String, _ more: [String: Any] = [:], _ manifest: [String: Any] = action) -> [String: Any] {
        ["path": "\(name)/1.0_0", "location": 1, "manifest": manifest.merging(["name": name]) { a, _ in a }].merging(more) { $1 }
    }
    write("Local State", ["profile": ["info_cache": ["Default": ["name": "One"], "Profile 1": ["name": "Two"], "Profile 2": ["name": "Three"]]]])
    write("Default/Preferences", ["extensions": ["settings": [margin: ["location": 4], id("a"): entry("Only here")]]])
    write("Profile 1/Preferences", ["extensions": ["settings": [id("b"): entry("Turned off since", ["disable_reasons": [1]])]]])
    write("Profile 1/Secure Preferences", ["extensions": ["settings": [
        margin: ["location": 4, "path": own], id("b"): entry("zebra"), id("c"): entry("Off", ["disable_reasons": [1]]), id("d"): entry("Built in", ["location": 5]),
        id("e"): entry("No button", [:], ["content_scripts": []]), id("f"): entry("Beside", [:], ["action": [:], "side_panel": ["default_path": "s.html"]]),
        id("g"): ["path": own, "location": 4], id("h"): entry("Old kind", [:], ["browser_action": [:]]), id("i"): entry("Outside", ["path": "../../x", "manifest": NSNull()]), "not-an-id": entry("Odd"),
    ]]])
    write(own + "/manifest.json", ["name": "__MSG_app__", "default_locale": "en", "action": ["default_icon": "s.png"]])
    write(own + "/_locales/en/messages.json", ["APP": ["message": "Loaded by hand"]])
    write("Default/Local Extension Settings/\(margin)/000003.log", Data("\u{1}dataMeta:link{\"profile\":\"copy-one-1\"}".utf8))
    write("Profile 1/Local Extension Settings/\(margin)/000005.ldb", Data([0xff, 0xfe]) + Data("{\"profile\":\"copy-two-2\"}".utf8))
    check("chromium extensions: the profile by Margin's own copy in it", names("copy-one-1") == ["Only here"], "\(names("copy-one-1") ?? [])")
    let two = ChromiumExtensions.enabled(edge, copy: "copy-two-2", root: root)
    check("chromium extensions: those turned on that have a button, the signed file's word taken; never Margin's own nor the browser's built in",
          two?.map(\.name) == ["Beside", "Loaded by hand", "Old kind", "zebra"], "\(two?.map(\.name) ?? [])")
    check("chromium extensions: one with a panel is waited for longer", two?.map(\.waits) == [2, 1.2, 1.2, 4] && two?.first?.id == "chrome-extension:" + id("f"))
    check("chromium extensions: each one's id is one the toolbar may ask for", two?.allSatisfy { SafariTool.extensionID($0.id) && ChromiumExtensions.isId($0.id) } == true
          && !ChromiumExtensions.isId("chrome-extension:" + id("z")) && !ChromiumExtensions.isId("chrome-extension:abc"))
    // Set to open the last windows again: in either file, by the copy's own profile.
    let last = { ChromiumExtensions.opensLast(edge, copy: "copy-two-2", root: root) }
    check("chromium profile: nothing set: a new tab at its start", !last())
    func starts(_ how: Int, _ file: String) { write("Profile 1/\(file)", ["session": ["restore_on_startup": how], "extensions": ["settings": [margin: ["location": 4, "path": own]]]]) }
    let kept = try! Data(contentsOf: data.appendingPathComponent("Profile 1/Secure Preferences"))
    for (how, opens) in [(1, true), (4, false), (5, false), (6, true)] {
        starts(how, "Secure Preferences")
        check("chromium profile: set to \(how) at its start", last() == opens)
    }
    write("Profile 1/Secure Preferences", kept)
    starts(1, "Preferences")
    check("chromium profile: ...in its other file too", last())
    check("chromium profile: ...another profile's says nothing, nor a browser never run", !ChromiumExtensions.opensLast(edge, copy: "copy-one-1", root: root)
          && !ChromiumExtensions.opensLast(ChromiumBrowser.named("chrome")!, copy: "copy-two-2", root: root))
    write("Profile 1/Preferences", ["extensions": ["settings": [id("b"): entry("Turned off since", ["disable_reasons": [1]])]]])
    check("chromium extensions: a copy no profile has, with Margin on in two: not known, never a guess", names("copy-three") == nil)
    write("Default/Preferences", ["extensions": ["settings": [id("a"): entry("Only here")]]])
    check("chromium extensions: ...on in one alone: that one", names("copy-three")?.count == 4)
    // Brave: its Shields first in the list, and a start that goes on where it was until the person says otherwise.
    let brave = ChromiumBrowser.named("brave")!, its = root.appendingPathComponent(brave.folder + "/Default/Preferences")
    func says(_ session: [String: Any]) {
        write(its.path, ["session": session, "extensions": ["settings": [margin: ["location": 4], id("a"): entry("Only here")]]])
        write(root.appendingPathComponent(brave.folder + "/Local State").path, ["profile": ["info_cache": ["Default": ["name": "One"]]]])
    }
    check("chromium extensions: Brave never run: not known, its start its own", ChromiumExtensions.enabled(brave, copy: "copy-brave", root: root) == nil && ChromiumExtensions.opensLast(brave, copy: "copy-brave", root: root))
    says([:])
    let list = ChromiumExtensions.enabled(brave, copy: "copy-brave", root: root)
    check("chromium extensions: Brave's Shields before its extensions, and only Brave's", list?.map(\.name) == ["Brave Shields", "Only here"] && list?.first == ChromiumExtensions.shields && !(two ?? []).contains(ChromiumExtensions.shields))
    check("chromium extensions: ...by an id the toolbar may ask for and pin", SafariTool.extensionID(ChromiumExtensions.shields.id) && ChromiumExtensions.isId(ChromiumExtensions.shields.id))
    check("chromium profile: Brave goes on where it was with nothing set", ChromiumExtensions.opensLast(brave, copy: "copy-brave", root: root))
    says(["restore_on_startup": 5])
    check("chromium profile: ...and not once the person set a new tab", !ChromiumExtensions.opensLast(brave, copy: "copy-brave", root: root))
    // Its icon, from any profile that has it; never a file outside its folder.
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 48, pixelsHigh: 48, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    NSColor.red.setFill()
    NSBezierPath(ovalIn: NSRect(x: 8, y: 8, width: 32, height: 32)).fill()
    NSGraphicsContext.restoreGraphicsState()
    let png = rep.representation(using: .png, properties: [:])!
    write("Profile 1/Extensions/zebra/1.0_0/b.png", png)
    write(own + "/s.png", png)
    let icons = SafariExtensionIcons.answer(["chrome-extension:" + id("z")], folders: []) { _ in nil }
    check("chromium extensions: its own icon", ChromiumExtensions.icon("chrome-extension:" + id("b"), root: root)?.plain == false && ChromiumExtensions.icon("chrome-extension:" + id("g"), root: root) != nil)
    check("chromium extensions: none where there's no picture", ChromiumExtensions.icon("chrome-extension:" + id("f"), root: root) == nil && ChromiumExtensions.icon("chrome-extension:" + id("i"), root: root) == nil && icons.isEmpty)
    // Its row in the browser's own menu.
    let all = ["Reader", "Reader Plus", "Très bien"], row = { ChromiumToolbarAX.calls($0, $1, of: all) }
    check("chromium toolbar: an extension's row: its name alone, Chrome's with a mark after it, Edge's with a space",
          row("Reader", "Reader") && row("Reader, Ask on every visit. Select to change", "Reader") && row("Reader Allowed only when clicked", "Reader") && row("Très bien No access needed", "Très bien"))
    check("chromium toolbar: ...never one whose name goes on, nor its other buttons",
          !row("Readers", "Reader") && !row("Reader Plus Allowed on All Sites", "Reader") && row("Reader Plus Allowed on All Sites", "Reader Plus") && !row("Pin Reader to toolbar", "Reader") && !row("Reader", ""))
}
