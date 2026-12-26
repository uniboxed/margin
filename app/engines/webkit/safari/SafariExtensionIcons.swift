// A Safari extension's own toolbar icon, for the buttons Margin's page toolbar draws (ui/behaviors/toolbar.ts
// `extensionIcons`). Safari says an extension's name and identifier, never its icon. The identifier names the extension
// inside the app it came with (`WebExtension-com.example.app.Extension (TEAMID)`), and macOS has an extension's own id
// start with its app's: so its app is asked for by those, and the picture its manifest gives the toolbar is read from the
// app. A public call and files anyone can read: no permission, nothing run, nothing asked of Safari. Only in the folders
// apps are installed in (reading an app left in Downloads or on the Desktop would make macOS ask): elsewhere, or with no
// picture there, the app's own icon.

import AppKit
import Foundation

nonisolated enum SafariExtensionIcons {
    struct Icon: Equatable, Sendable {
        var png: Data
        var plain: Bool // one dark or light colour: drawn in the toolbar's ink, as Safari does
    }
    static let pixels = 40 // (up to 20 pt, at 2x)
    static let maxFile = 4 << 20, maxManifest = 1 << 20

    /// The extension's bundle id in the identifier Safari gives its button: nil when it has none.
    static func bundleId(_ identifier: String) -> String? {
        var text = identifier[...]
        for prefix in ["WebExtension-", "AppExtension-"] where text.hasPrefix(prefix) { text = text.dropFirst(prefix.count) }
        let id = String(text.prefix { !$0.isWhitespace })
        return id.contains(".") && AppCatalog.isBundleId(id) ? id : nil
    }

    /// The ids its app can have: its own with parts taken off the end, the longest first, never fewer than two parts.
    static func appIds(_ id: String) -> [String] {
        let parts = id.split(separator: ".")
        return stride(from: parts.count - 1, through: 2, by: -1).map { parts.prefix($0).joined(separator: ".") }
    }

    /// The icon for one identifier. `app`: where the app with a bundle id is; `folders`: the ones read.
    static func icon(_ identifier: String, folders: [URL], app: (String) -> URL?) -> Icon? {
        guard let id = bundleId(identifier) else { return nil }
        for appId in appIds(id) {
            guard let url = app(appId)?.resolvingSymlinksInPath() else { continue }
            if folders.contains(where: { url.path.hasPrefix($0.path.hasSuffix("/") ? $0.path : $0.path + "/") }) {
                guard let bundle = plugIn(id, in: url) else { continue } // (another app of the same maker)
                if let file = toolbarPicture(in: bundle), let image = NSImage(contentsOf: file), let made = render(image) { return made }
            }
            return render(NSWorkspace.shared.icon(forFile: url.path)).map { Icon(png: $0.png, plain: false) }
        }
        return nil
    }

    private static func plist(_ bundle: URL) -> [String: Any]? {
        guard let data = read(bundle.appendingPathComponent("Contents/Info.plist"), most: maxManifest) else { return nil }
        return (try? PropertyListSerialization.propertyList(from: data, format: nil)) as? [String: Any]
    }

    private static func plugIn(_ id: String, in app: URL) -> URL? {
        let folder = app.appendingPathComponent("Contents/PlugIns", isDirectory: true)
        let all = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
        return all.first { $0.pathExtension == "appex" && (plist($0)?["CFBundleIdentifier"] as? String)?.lowercased() == id.lowercased() }
    }

    /// The picture an extension gives its toolbar button: a web extension's manifest's (`action`, `browser_action`,
    /// `page_action`, else its `icons`), a Safari app extension's in its Info.plist.
    static func toolbarPicture(in bundle: URL) -> URL? {
        let resources = bundle.appendingPathComponent("Contents/Resources", isDirectory: true)
        if let data = read(resources.appendingPathComponent("manifest.json"), most: maxManifest),
           let manifest = (try? JSONSerialization.jsonObject(with: data, options: [.json5Allowed])) as? [String: Any] {
            let given = ["action", "browser_action", "page_action"].compactMap { (manifest[$0] as? [String: Any])?["default_icon"] } + [manifest["icons"] as Any]
            for one in given { if let path = best(one), let file = inside(resources, path) { return file } }
            return nil
        }
        let ext = plist(bundle)?["NSExtension"] as? [String: Any]
        guard let name = (ext?["SFSafariToolbarItem"] as? [String: Any])?["Image"] as? String else { return nil }
        return inside(resources, name)
    }

    /// One path, or the smallest of several big enough to be sharp (else the biggest).
    static func best(_ icon: Any) -> String? {
        if let path = icon as? String { return path }
        let sizes = ((icon as? [String: Any]) ?? [:]).compactMap { k, v in Int(k).flatMap { n in (v as? String).map { (n, $0) } } }.sorted { $0.0 < $1.0 }
        return (sizes.first { $0.0 >= 32 } ?? sizes.last)?.1
    }

    /// A file inside the extension's own resources, never past them.
    private static func inside(_ folder: URL, _ path: String) -> URL? {
        let root = folder.resolvingSymlinksInPath().path + "/"
        let file = folder.appendingPathComponent(path.hasPrefix("/") ? String(path.dropFirst()) : path).standardizedFileURL.resolvingSymlinksInPath()
        guard !path.isEmpty, file.path.hasPrefix(root), let size = (try? file.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey])),
              size.isRegularFile == true, let bytes = size.fileSize, bytes > 0, bytes <= maxFile else { return nil }
        return file
    }

    private static func read(_ file: URL, most: Int) -> Data? {
        guard let size = (try? file.resourceValues(forKeys: [.fileSizeKey]))?.fileSize, size <= most else { return nil }
        return try? Data(contentsOf: file)
    }

    /// The picture drawn whole in a square, and whether it's one plain colour.
    static func render(_ image: NSImage) -> Icon? {
        guard image.size.width > 0, image.size.height > 0,
              let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
                                         isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0),
              let context = NSGraphicsContext(bitmapImageRep: rep) else { return nil }
        let side = CGFloat(pixels), k = min(side / image.size.width, side / image.size.height)
        let size = NSSize(width: image.size.width * k, height: image.size.height * k)
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = context
        context.imageInterpolation = .high
        image.draw(in: NSRect(x: (side - size.width) / 2, y: (side - size.height) / 2, width: size.width, height: size.height), from: .zero, operation: .copy, fraction: 1)
        context.flushGraphics()
        NSGraphicsContext.restoreGraphicsState()
        guard let png = rep.representation(using: .png, properties: [:]), let plain = plain(rep) else { return nil }
        return Icon(png: png, plain: plain)
    }

    /// Whether everything drawn is one grey, black or white, with some of the square see-through; nil: nothing drawn.
    private static func plain(_ rep: NSBitmapImageRep) -> Bool? {
        guard let data = rep.bitmapData else { return nil }
        var low = 255, high = 0, spread = 0, solid = 0, clear = 0
        for y in 0..<rep.pixelsHigh {
            for x in 0..<rep.pixelsWide {
                let p = data + y * rep.bytesPerRow + x * 4, a = Int(p[3])
                if a < 26 { clear += 1 }
                guard a > 200 else { continue }
                solid += 1
                let c = (0..<3).map { min(255, Int(p[$0]) * 255 / a) } // (drawn premultiplied)
                low = min(low, c.min()!); high = max(high, c.max()!); spread = max(spread, c.max()! - c.min()!)
            }
        }
        guard solid > 0 || clear < rep.pixelsHigh * rep.pixelsWide else { return nil }
        return solid > 0 && clear > rep.pixelsHigh * rep.pixelsWide / 10 && spread <= 24 && high - low <= 48
    }

    /// Several at once, for the page: `{ identifier: { src, plain } }`, those with none left out.
    static func answer(_ ids: [String], folders: [URL], app: (String) -> URL?) -> [String: [String: Any]] {
        var out: [String: [String: Any]] = [:]
        for id in ids.prefix(100) where out[id] == nil && id.utf8.count <= 200 {
            if let icon = icon(id, folders: folders, app: app) { out[id] = ["src": AppIconCache.url(icon.png), "plain": icon.plain] }
        }
        return out
    }
}
