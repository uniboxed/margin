// A Safari extension's own icon (SafariExtensionIcons.swift), part of tests.swift's run: stand-in apps in a temporary
// folder, never the person's own.
import AppKit
import Foundation

func extensionIconTests() {
    let fm = FileManager.default
    let root = fm.temporaryDirectory.appendingPathComponent("margin-ext-icons-\(getpid())", isDirectory: true).resolvingSymlinksInPath()
    defer { try? fm.removeItem(at: root) }
    let apps = root.appendingPathComponent("Applications", isDirectory: true), elsewhere = root.appendingPathComponent("Downloads", isDirectory: true)
    func write(_ url: URL, _ data: Data) { try? fm.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true); try? data.write(to: url) }
    // A picture: a disc of one colour in a clear square, or two colours.
    func picture(_ side: Int, _ a: NSColor, _ b: NSColor? = nil) -> Data {
        let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: side, pixelsHigh: side, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                                   colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
        let s = CGFloat(side)
        a.setFill(); NSBezierPath(ovalIn: NSRect(x: s / 8, y: s / 8, width: s * 0.75, height: s * 0.75)).fill()
        if let b { b.setFill(); NSBezierPath(ovalIn: NSRect(x: s / 3, y: s / 3, width: s / 3, height: s / 3)).fill() }
        NSGraphicsContext.restoreGraphicsState()
        return rep.representation(using: .png, properties: [:])!
    }
    func ext(_ folder: URL, app: String, id: String, manifest: String? = nil, info: [String: Any] = [:], files: [String: Data]) -> URL {
        let bundle = folder.appendingPathComponent("\(app).app"), appex = bundle.appendingPathComponent("Contents/PlugIns/\(app) Extension.appex")
        var plist = info
        plist["CFBundleIdentifier"] = id
        write(appex.appendingPathComponent("Contents/Info.plist"), try! PropertyListSerialization.data(fromPropertyList: plist, format: .xml, options: 0))
        if let manifest { write(appex.appendingPathComponent("Contents/Resources/manifest.json"), Data(manifest.utf8)) }
        for (name, data) in files { write(appex.appendingPathComponent("Contents/Resources/" + name), data) }
        return bundle
    }
    let red = picture(38, .red, .white), black = picture(48, .black), white = picture(32, .white), logo = picture(64, .black, .white)
    let where_: [String: URL] = [
        "com.example.reader": ext(apps, app: "Reader", id: "com.example.reader.Extension", manifest: #"{"browser_action":{"default_icon":{"19":"a.png","38":"images/b.png","128":"c.png"}},"icons":{"48":"a.png"}}"#,
                                  files: ["a.png": black, "images/b.png": red, "c.png": black]),
        "com.example.plain": ext(apps, app: "Plain", id: "com.example.plain.safari", manifest: #"{"action":{"default_icon":"/img/t.png"}}"#, files: ["img/t.png": black]),
        "com.example.pale": ext(apps, app: "Pale", id: "com.example.pale.ext", manifest: #"{"action":{},"icons":{"32":"w.png"}}"#, files: ["w.png": white]),
        "com.example.logo": ext(apps, app: "Logo", id: "com.example.logo.ext", manifest: #"{"icons":{"16":"l.png"}}"#, files: ["l.png": logo]),
        "com.example.old": ext(apps, app: "Old", id: "com.example.old.Extension", info: ["NSExtension": ["SFSafariToolbarItem": ["Image": "bar.png"]]], files: ["bar.png": black]),
        "com.example.bad": ext(apps, app: "Bad", id: "com.example.bad.Extension", manifest: #"{"action":{"default_icon":"../../../../../Plain.app/Contents/PlugIns/Plain Extension.appex/Contents/Resources/img/t.png"}}"#, files: [:]),
        "com.example.away": ext(elsewhere, app: "Away", id: "com.example.away.Extension", manifest: #"{"action":{"default_icon":"r.png"}}"#, files: ["r.png": black]),
    ]
    var asked: [String] = []
    func icon(_ id: String) -> SafariExtensionIcons.Icon? { SafariExtensionIcons.icon(id, folders: [apps]) { asked.append($0); return where_[$0] } }
    check("extension icons: the bundle id in Safari's identifier", SafariExtensionIcons.bundleId("WebExtension-com.example.reader.Extension (ABCDE12345)") == "com.example.reader.Extension"
          && SafariExtensionIcons.bundleId("com.example.x-y") == "com.example.x-y" && SafariExtensionIcons.bundleId("WebExtension-") == nil && SafariExtensionIcons.bundleId("Reload") == nil
          && SafariExtensionIcons.appIds("a.b.c.d") == ["a.b.c", "a.b"] && SafariExtensionIcons.appIds("a.b") == [])
    let reader = icon("WebExtension-com.example.reader.Extension (ABCDE12345)")
    check("extension icons: the toolbar's own picture, the smallest sharp one, in its colours", reader?.plain == false && reader.flatMap { NSBitmapImageRep(data: $0.png) }.map { $0.pixelsWide == 40 && $0.pixelsHigh == 40 } == true
          && (reader.flatMap { NSBitmapImageRep(data: $0.png)?.colorAt(x: 20, y: 8) }?.redComponent ?? 0) > 0.8 && asked == ["com.example.reader"], "\(asked)")
    check("extension icons: a picture of one colour, black or white, is drawn in the bar's ink; two colours aren't",
          icon("com.example.plain.safari")?.plain == true && icon("com.example.pale.ext")?.plain == true && icon("com.example.logo.ext")?.plain == false && icon("com.example.old.Extension")?.plain == true)
    let own = icon("com.example.bad.Extension"), away = icon("com.example.away.Extension")
    check("extension icons: a path out of the extension, or an app outside the apps' folders: the app's own icon, nothing in it read", own != nil && own?.plain == false && away != nil && away?.plain == false)
    asked = []
    check("extension icons: an extension that isn't there: none", icon("com.example.reader.Other") == nil && icon("org.none.app.Extension") == nil && icon("Reload") == nil
          && asked == ["com.example.reader", "com.example", "org.none.app", "org.none"], "\(asked)")
    let many = SafariExtensionIcons.answer(["com.example.plain.safari", "org.none.app.x"], folders: [apps]) { where_[$0] }
    check("extension icons: several at once, those with none left out", Set(many.keys) == ["com.example.plain.safari"] && many["com.example.plain.safari"]?["plain"] as? Bool == true
          && (many["com.example.plain.safari"]?["src"] as? String)?.hasPrefix("data:image/png;base64,") == true)

    // The ones turned on, from Safari's own file: each profile's, as their buttons are named, Margin's own left out.
    func states(_ on: [String: Any]) -> Data { try! PropertyListSerialization.data(fromPropertyList: on, format: .binary, options: 0) }
    let safari = root.appendingPathComponent("Safari", isDirectory: true), server = "A8C3B0E9-7380-47F2-B49C-8AEF2960A155"
    write(apps.appendingPathComponent("Pale.app/Contents/PlugIns/Pale Extension.appex/Contents/Resources/manifest.json"), Data(#"{"name":"__MSG_appName__","default_locale":"en"}"#.utf8))
    write(apps.appendingPathComponent("Pale.app/Contents/PlugIns/Pale Extension.appex/Contents/Resources/_locales/en/messages.json"), Data(#"{"appname":{"message":"Pale for Safari"}}"#.utf8))
    write(apps.appendingPathComponent("Plain.app/Contents/PlugIns/Plain Extension.appex/Contents/Resources/manifest.json"), Data(#"{"name":"A Plain One"}"#.utf8))
    write(safari.appendingPathComponent("WebExtensions/Extensions.plist"), states([
        "com.example.pale.ext (ABCDE12345)": ["Enabled": true], "com.example.plain.safari (ABCDE12345)": ["Enabled": true],
        "com.example.reader.Extension (ABCDE12345)": ["Enabled": false], "com.example.logo.ext (ABCDE12345)": [String: Any](),
        "com.example.old.Extension (ABCDE12345)": ["Enabled": true, "RemovedDate": Date()], "org.none.app.Extension (X)": ["Enabled": true],
        SafariProfiles.marginExtension + " (ABCDE12345)": ["Enabled": true],
    ]))
    write(safari.appendingPathComponent("Profiles/\(server)/WebExtensions/Extensions.plist"), states(["com.example.plain.safari (ABCDE12345)": ["Enabled": true]]))
    func on(_ profile: String) -> [SafariExtensions.Button]? { SafariExtensions.enabled(safari, profile: profile, folders: [apps]) { where_[$0] } }
    check("extensions: the ones turned on, by name", on("DefaultProfile") == [.init(id: "WebExtension-com.example.plain.safari (ABCDE12345)", name: "A Plain One"),
                                                                          .init(id: "WebExtension-com.example.pale.ext (ABCDE12345)", name: "Pale for Safari")], "\(on("DefaultProfile") ?? [])")
    check("extensions: another profile's its own", on(server)?.map(\.name) == ["A Plain One"])
    check("extensions: none known for a profile with no file, or no id of one", on("B1") == nil && on("") == nil && on("../..") == nil)
    check("extensions: each one's id is a button's", on("DefaultProfile")?.allSatisfy { SafariTool.extensionID($0.id) } == true)
}
