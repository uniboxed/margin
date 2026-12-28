// What the windows Margin draws outside its page are drawn in (the quit question, picture in picture, Ask): the
// theme's own word on them, as its page read it from its sheet (`ownLook`: app/shared/ui/own-tokens.ts, colours and sizes
// only, each already readable on what it's on; themes/README.md "What Margin draws itself"). Nil: the theme says nothing,
// and each has Margin's own look.
import AppKit
import SwiftUI

struct OwnLook {
    struct Shade {
        let colors: [String: NSColor]
        let bar: [NSColor] // a title bar, left to right; none: its ground goes on under the title
        init?(_ said: Any?) {
            guard let said = said as? JSONObject else { return nil }
            let named = said.compactMapValues { OwnLook.color($0) }
            guard OwnLook.needed.allSatisfy({ named[$0] != nil }) else { return nil }
            let ends = (said["bar"] as? [Any] ?? []).compactMap { OwnLook.color($0) }
            colors = named
            bar = ends.count == 2 && named["onBar"] != nil ? ends : []
        }
    }
    static let needed = ["paper", "ink", "muted", "line", "surface", "key", "onKey", "button", "onButton", "main", "onMain", "rim", "buttonRim"]

    let theme: String
    let dark: Bool? // nil: as the Mac is
    let r, buttonR, rim, buttonRim: CGFloat
    let families: [String]
    let light, night: Shade
    let json: String // as it was said, for a page that draws in it (picture in picture)

    init?(_ said: Any?) {
        guard let said = said as? JSONObject, let theme = said["theme"] as? String, theme.count <= 64,
              let light = Shade(said["light"]), let night = Shade(said["dark"]), let json = jsonString(said), json.utf8.count < 8000 else { return nil }
        func size(_ name: String, _ most: CGFloat) -> CGFloat { ((said[name] as? NSNumber)?.doubleValue).map { min(most, max(0, CGFloat($0))) } ?? 0 }
        (self.theme, self.light, self.night, self.json) = (theme, light, night, json)
        dark = ["light": false, "dark": true][said["mode"] as? String ?? ""]
        (r, buttonR, rim, buttonRim) = (size("r", 40), size("buttonR", 40), size("rim", 4), size("buttonRim", 4))
        families = Array((said["font"] as? [Any] ?? []).compactMap { $0 as? String }.filter { $0.count < 80 }.prefix(8))
    }

    static func color(_ said: Any?) -> NSColor? {
        guard let text = said as? String, text.count == 7, text.hasPrefix("#"), let v = UInt32(text.dropFirst(), radix: 16) else { return nil }
        return NSColor(srgbRed: CGFloat(v >> 16 & 255) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
    }

    /// One of its colours, light or dark as what it's drawn in is (nil: it has none of that name).
    func color(_ name: String) -> NSColor? {
        guard let l = light.colors[name], let d = night.colors[name] else { return nil }
        return NSColor(name: nil) { $0.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? d : l }
    }
    /// One every look has (`needed`).
    subscript(_ name: String) -> NSColor { color(name) ?? .labelColor }
    /// Its edges stand up, lit from the top left.
    var stands: Bool { color("hi") != nil && color("lo") != nil }
    var appearance: NSAppearance? { dark.flatMap { NSAppearance(named: $0 ? .darkAqua : .aqua) } }
    func bar(_ appearance: NSAppearance) -> [NSColor] { (appearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? night : light).bar }
    var hasBar: Bool { !light.bar.isEmpty && !night.bar.isEmpty }

    /// Its type: the first of its families this Mac has, or the theme's own file of it (`OwnFonts`); else the system's.
    func font(_ size: CGFloat, _ weight: NSFont.Weight = .regular) -> NSFont {
        for family in families {
            if ["system-ui", "-apple-system", "blinkmacsystemfont", "sans-serif"].contains(family.lowercased()) { break }
            if let own = OwnFonts.font(theme, family, size, weight) { return own }
            // (A family's own weights: the nearest there is.)
            let asked = NSFontDescriptor(fontAttributes: [.family: family, .traits: [NSFontDescriptor.TraitKey.weight: weight]])
            if let font = NSFont(descriptor: asked, size: size), font.familyName == family { return font }
        }
        return .systemFont(ofSize: size, weight: weight)
    }

    // ---- drawn ----

    /// A box in it: its ground, its line, and for a theme whose edges stand up, those (`sunk`: pressed, or a field).
    func box(_ rect: NSRect, radius: CGFloat, ground: NSColor, line: NSColor?, width: CGFloat, raised: Bool = true, sunk: Bool = false) {
        let path = NSBezierPath(roundedRect: rect, xRadius: min(radius, rect.height / 2), yRadius: min(radius, rect.height / 2))
        ground.setFill()
        path.fill()
        if width > 0, let line, !(raised && stands) {
            let inside = rect.insetBy(dx: width / 2, dy: width / 2), r = min(max(0, radius - width / 2), inside.height / 2)
            let edge = NSBezierPath(roundedRect: inside, xRadius: r, yRadius: r)
            edge.lineWidth = width
            line.setStroke()
            edge.stroke()
        }
        guard raised, let hi = color("hi"), let lo = color("lo") else { return }
        // Two lines a side, square: the outer dark one round the bottom right, the light one round the top left.
        let dark = NSColor.black
        let (a, b, c) = sunk ? (lo, dark, hi) : (hi, ground, dark)
        let top = NSGraphicsContext.current?.isFlipped == true
        func side(_ rect: NSRect, topLeft: NSColor, bottomRight: NSColor) {
            let (t, u) = top ? (rect.minY, rect.maxY - 1) : (rect.maxY - 1, rect.minY)
            bottomRight.setFill()
            NSRect(x: rect.minX, y: u, width: rect.width, height: 1).fill()
            NSRect(x: rect.maxX - 1, y: rect.minY, width: 1, height: rect.height).fill()
            topLeft.setFill()
            NSRect(x: rect.minX, y: t, width: rect.width - 1, height: 1).fill()
            NSRect(x: rect.minX, y: rect.minY + (top ? 0 : 1), width: 1, height: rect.height - 1).fill()
        }
        side(rect, topLeft: a, bottomRight: c)
        side(rect.insetBy(dx: 1, dy: 1), topLeft: b, bottomRight: sunk ? ground : lo)
    }
}

/// A theme's own font files, read from its package the first time one of its windows is drawn (nothing registered with the
/// Mac: a descriptor of the file itself).
enum OwnFonts {
    /// A theme's package (JSON: ThemeStore's); none in the tests.
    static var package: (String) -> String? = { _ in nil }
    /// One of its files, as its theme.json lists them: whose it is, for which weights (CSS's), and whether the plain letters are
    /// in it (a family comes as two files as a rule, one with only the accented ones: that one first, all the rest was Helvetica).
    struct Face {
        let file: NSFontDescriptor
        let family: String
        let weights: ClosedRange<Double>
        let italic, plain: Bool
        func off(_ weight: Double) -> Double { max(weights.lowerBound - weight, weight - weights.upperBound, 0) }
    }
    private static var read: [String: [Face]] = [:]

    static func faces(_ theme: String) -> [Face] {
        if let known = read[theme] { return known }
        func object(_ text: String) -> JSONObject? { try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? JSONObject }
        var out: [Face] = []
        if let pkg = package(theme).flatMap(object), let files = pkg["files"] as? JSONObject, let own = (pkg["manifest"] as? String).flatMap(object) {
            for one in own["fonts"] as? [JSONObject] ?? [] {
                guard let family = one["family"] as? String, let base64 = (one["file"] as? String).flatMap({ files[$0] as? String }), let data = Data(base64Encoded: base64),
                      let file = (CTFontManagerCreateFontDescriptorsFromData(data as CFData) as? [NSFontDescriptor])?.first else { continue }
                let ends = (one["weight"] as? String ?? "400").split(separator: " ").compactMap { Double($0) }
                var glyphs = [CGGlyph](repeating: 0, count: 4)
                out.append(Face(file: file, family: family, weights: (ends.min() ?? 400)...(ends.max() ?? 400), italic: one["style"] as? String == "italic",
                                plain: CTFontGetGlyphsForCharacters(CTFontCreateWithFontDescriptor(file, 12, nil), Array("Aez0".utf16), &glyphs, 4)))
            }
        }
        read[theme] = out
        return out
    }

    /// `family` as the theme brings it (nil: it doesn't): the file nearest that weight (of two alike the later, as in its sheet), the
    /// family's others behind it for the letters it has none of.
    static func font(_ theme: String, _ family: String, _ size: CGFloat, _ weight: NSFont.Weight) -> NSFont? {
        let steps: [(NSFont.Weight, Double)] = [(.regular, 400), (.medium, 500), (.semibold, 600), (.bold, 700)], value = steps.first { $0.0 == weight }?.1 ?? 400
        let its = faces(theme).reversed().filter { $0.family == family && !$0.italic }.sorted { $0.off(value) < $1.off(value) }
        guard let best = its.firstIndex(where: \.plain) else { return nil }
        let files = its.map { weighed($0.file, value) ?? $0.file }
        return NSFont(descriptor: files[best].addingAttributes([.cascadeList: files.indices.filter { $0 != best }.map { files[$0] }]), size: size)
    }

    /// A file with a weight axis, at `weight`; nil: it has none.
    private static func weighed(_ d: NSFontDescriptor, _ weight: Double) -> NSFontDescriptor? {
        let axis = 0x77676874 // 'wght'
        guard let axes = CTFontCopyVariationAxes(CTFontCreateWithFontDescriptor(d, 12, nil)) as? [[String: Any]],
              axes.contains(where: { ($0[kCTFontVariationAxisIdentifierKey as String] as? Int) == axis }) else { return nil }
        return CTFontDescriptorCreateCopyWithVariation(d, axis as CFNumber, weight)
    }
}

// The same for a SwiftUI window (Ask): its ground, words, accent, buttons and type; with no look, the
// system's, as they were. `ownLook` in the environment is what its parts ask.
extension EnvironmentValues {
    @Entry var ownLook: OwnLook? = nil
}

extension View {
    /// The window itself: `ground` with no look.
    func owned(_ look: OwnLook?, ground: NSColor) -> some View { modifier(OwnWindow(look: look, ground: ground)) }
    /// A text style in the look's type.
    func ownFont(_ style: Font.TextStyle, _ weight: NSFont.Weight = .regular) -> some View { modifier(OwnText(style: style, weight: weight)) }
    /// A card's ground: the look's, else `plain`.
    func ownCard(_ plain: some View) -> some View { modifier(OwnCard(plain: plain)) }
    /// The button that does what the window is for.
    func ownMain() -> some View { modifier(OwnMain()) }
}

struct OwnWindow: ViewModifier {
    let look: OwnLook?
    let ground: NSColor
    @ViewBuilder func body(content: Content) -> some View {
        if let look {
            content.font(Font(look.font(13)))
                .foregroundStyle(Color(nsColor: look["ink"]), Color(nsColor: look["muted"]))
                .tint(Color(nsColor: look["key"]))
                .buttonStyle(OwnButtonStyle(look: look))
                .background(Color(nsColor: look["paper"]))
                .preferredColorScheme(look.dark.map { $0 ? .dark : .light })
                .environment(\.ownLook, look)
        } else {
            content.background(Color(nsColor: ground))
        }
    }
}

struct OwnText: ViewModifier {
    let style: Font.TextStyle
    let weight: NSFont.Weight
    @Environment(\.ownLook) private var look
    static let sizes: [Font.TextStyle: CGFloat] = [.title: 22, .title3: 15, .headline: 13, .body: 13, .callout: 12, .caption: 11]
    func body(content: Content) -> some View {
        content.font(look.map { Font($0.font(Self.sizes[style] ?? 13, style == .headline || style == .title ? .semibold : weight)) } ?? (weight == .bold ? .system(style).bold() : .system(style)))
    }
}

struct OwnCard<Plain: View>: ViewModifier {
    let plain: Plain
    @Environment(\.ownLook) private var look
    @ViewBuilder func body(content: Content) -> some View {
        if let look { content.background { OwnBox(look: look, kind: .card) } } else { content.background { plain } }
    }
}

struct OwnMain: ViewModifier {
    @Environment(\.ownLook) private var look
    @ViewBuilder func body(content: Content) -> some View {
        if let look { content.buttonStyle(OwnButtonStyle(look: look, main: true)) } else { content }
    }
}

struct OwnButtonStyle: ButtonStyle {
    let look: OwnLook
    var main = false
    @Environment(\.isEnabled) private var enabled
    @Environment(\.controlSize) private var size
    func makeBody(configuration: Configuration) -> some View {
        let small = size == .small || size == .mini
        configuration.label
            .font(Font(look.font(small ? 12 : 13, main && look.stands ? .bold : .medium)))
            .foregroundStyle(Color(nsColor: look[main ? "onMain" : "onButton"]))
            .padding(.horizontal, small ? 9 : 13).padding(.vertical, small ? 4 : 6)
            .background { OwnBox(look: look, kind: main ? .main : .button, sunk: configuration.isPressed) }
            .opacity(enabled ? 1 : 0.5)
    }
}

/// A button's or a card's ground as the look has it.
struct OwnBox: NSViewRepresentable {
    enum Kind { case button, main, card }
    let look: OwnLook
    var kind = Kind.button
    var sunk = false
    final class Ground: NSView {
        var box: OwnBox?
        override func draw(_ dirtyRect: NSRect) {
            guard let box else { return }
            let look = box.look, card = box.kind == .card
            look.box(bounds, radius: card ? look.r : look.buttonR, ground: look[card ? "surface" : box.kind == .main ? "main" : "button"],
                     line: look[card ? "rim" : "buttonRim"], width: card ? look.rim : look.buttonRim, sunk: box.sunk || card && look.stands)
        }
    }
    func makeNSView(context: Context) -> Ground { Ground() }
    func updateNSView(_ view: Ground, context: Context) {
        view.box = self
        view.needsDisplay = true
    }
}
