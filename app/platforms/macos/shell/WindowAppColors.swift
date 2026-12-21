import AppKit

// AppKit delivers just the colour the person chose. Keep it in extended sRGB so
// colours from a wide-gamut display survive a round trip through preferences.
final class WindowAppColors {
    enum Part: Int { case both, background, toolbar, reset }
    struct Match: Equatable {
        var background: NSColor?
        var toolbar: NSColor?
    }
    private let defaults: UserDefaults
    init(_ defaults: UserDefaults = .standard) { self.defaults = defaults }

    private func key(_ bundle: String, _ dark: Bool) -> String {
        "MarginWindowColors." + (dark ? "dark." : "light.") + bundle
    }

    func match(_ bundle: String, dark: Bool) -> Match {
        let stored = defaults.dictionary(forKey: key(bundle, dark))
        func color(_ name: String) -> NSColor? {
            guard let rgb = stored?[name] as? [Double], rgb.count == 3, rgb.allSatisfy(\.isFinite) else { return nil }
            return NSColor(srgbRed: rgb[0], green: rgb[1], blue: rgb[2], alpha: 1)
        }
        return Match(background: color("background"), toolbar: color("toolbar"))
    }

    @discardableResult func set(_ part: Part, color: NSColor?, bundle: String, dark: Bool) -> Bool {
        guard !bundle.isEmpty else { return false }
        let name = key(bundle, dark)
        if part == .reset { defaults.removeObject(forKey: name); return true }
        guard let c = color?.usingColorSpace(.extendedSRGB) else { return false }
        let rgb = [Double(c.redComponent), Double(c.greenComponent), Double(c.blueComponent)]
        guard rgb.allSatisfy(\.isFinite) else { return false }
        var stored = defaults.dictionary(forKey: name) ?? [:]
        if part != .toolbar { stored["background"] = rgb }
        if part != .background { stored["toolbar"] = rgb }
        defaults.set(stored, forKey: name)
        return true
    }

    // Return from menu tracking before asking AppKit to display its loupe.
    final class Menu: NSObject {
        private var choice: Part?
        @objc private func choose(_ item: NSMenuItem) { choice = Part(rawValue: item.tag) }
        func popUp(at point: CGPoint, in view: NSView, custom: Bool) -> Part? {
            let menu = NSMenu()
            menu.autoenablesItems = false
            func add(_ label: String, _ part: Part) {
                let item = menu.addItem(withTitle: label, action: #selector(choose(_:)), keyEquivalent: "")
                item.target = self
                item.tag = part.rawValue
                item.isEnabled = part != .reset || custom
            }
            add("Match Background and Toolbar…", .both)
            add("Match Background…", .background)
            add("Match Toolbar…", .toolbar)
            menu.addItem(.separator())
            add("Reset Window Colors", .reset)
            menu.popUp(positioning: nil, at: point, in: view)
            return choice
        }
    }
}
