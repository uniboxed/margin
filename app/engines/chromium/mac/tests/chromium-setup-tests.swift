// Settings › Browser's reads of Chrome's and Edge's files (ChromiumSetup.swift), against folders made here: a browser's
// Application Support as it keeps it (Local State's profiles, each one's Preferences and Secure Preferences, its
// NativeMessagingHosts), never the person's.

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
    check("chromium setup: a browser never run: its host file missing, Margin missing, its toolbar unknown",
          ChromiumSetup.read(chrome, root: root, connector: connector) == .init(hostFile: "missing", extensionState: "missing", profilesOn: 0, toolbar: "unknown"))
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
    check("chromium setup: added and turned off", r.extensionState == "off" && r.profilesOn == 0 && r.toolbar == "unknown", "\(r)")
    // On in one profile whose toolbar shows in full screen (its default), then turned off there.
    write("Profile 1/Preferences", ["extensions": ["settings": [id: ["state": 1]]]])
    r = ChromiumSetup.read(chrome, root: root, connector: connector)
    check("chromium setup: on in one profile, its toolbar shown in full screen by default", r.extensionState == "on" && r.profilesOn == 1 && r.toolbar == "shown", "\(r)")
    write("Profile 1/Preferences", ["extensions": ["settings": [id: ["disable_reasons": 0]]], "browser": ["show_fullscreen_toolbar": false]])
    r = ChromiumSetup.read(chrome, root: root, connector: connector)
    check("chromium setup: Always Show Toolbar in Full Screen off: hidden", r.extensionState == "on" && r.toolbar == "hidden", "\(r)")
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
                                   files: .init(hostFile: "ok", extensionState: "on", profilesOn: 2, toolbar: "hidden"))
    check("chromium setup: installed: every fact for the form",
          some["outside"] as? Bool == true && some["hostFile"] as? String == "ok" && some["extension"] as? String == "on" && some["profiles"] as? Int == 2 && some["toolbar"] as? String == "hidden")
    check("chromium setup: the table: Chrome and Edge, their bundles as the core's",
          ChromiumBrowser.all.map(\.id) == ["chrome", "edge"] && ChromiumBrowser.all.allSatisfy { HostTarget.chromiumBundles[$0.id] == $0.bundle })
}
