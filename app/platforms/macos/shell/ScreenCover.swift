// Margin's screen held as it is while a hosted window goes into full screen slowly (HostEngine `screenCover`): a picture
// of Margin's own windows on its display, taken as the ask begins, in a panel over every Space that stays put while macOS changes Space.
// The freeze (Freezer) holds the screen only ~1.7 s; a slow Safari (its extension late under load) then showed the
// window's Desktop with a small Safari window on it, and the slide to its new Space and back (Tirth, 2026-12-10). The
// panel takes the presses meanwhile (nothing under it is meant to be pressed then) and never the keys.
//
// Only over a window that's opaque where it's seen: a page area showing a hosted window through its hole would be a hole
// in the picture too (no other app's window is read: no Screen Recording permission), so then no cover, unless a picture
// of that hosted page is given (`under`: its web view's, from its browser's copy, MarginWindows `coverPage`), drawn under
// Margin's where the window is (decisions/2026-12-19-first-card-under-cover.md). Its own window's picture needs no
// permission (ThemeCover's). Gone by `copyFullScreenMax`'s bound at the latest (`cap`).
//
// Margin's own page is lent to it while it's up (MarginWindows `screenCover`, MarginWindowController `lendPage`), at the
// same place on the screen, over the picture: the theme's loader goes on moving while macOS changes Space under it (a
// picture alone held it still, up to 2 s at a launch: the real screen, 2026-12-17). The same web view, moved: never
// drawn again, never loaded again. The picture stays under it for any frame it doesn't draw.
import AppKit

// The cover's view: every press is its own (nothing under it, its lent page included, is meant to be pressed then).
final class ScreenCoverView: NSView {
    override func hitTest(_ point: NSPoint) -> NSView? { frame.contains(point) ? self : nil }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func mouseDown(with event: NSEvent) {}
    override func rightMouseDown(with event: NSEvent) {}
    override func otherMouseDown(with event: NSEvent) {}
    override func scrollWheel(with event: NSEvent) {}
}

@MainActor
final class ScreenCover {
    private var panel: NSPanel?
    private var cap: Timer?
    private(set) var shows = 0
    // Its own Space over the transitions (CoverSpace.swift), when the private calls allow it: nil, a panel as before.
    var space: CoverSpace?
    // Whether it's up in that Space, over macOS's own transitions (no freeze needed under it).
    private(set) var above = false
    // Called first as it goes (let go, or its cap): what was lent to it is given back.
    // It returns whether the page given back has drawn in its own window again (nil: nothing to wait for).
    var willHide: (() -> (() -> Bool)?)?

    // Going: its page given back, the panel out a moment later (`hide`).
    private var closing: Timer?
    private var say: ((String) -> Void)?
    var isUp: Bool { panel != nil && closing == nil }
    // When it went up (CACurrentMediaTime), while it's up.
    private(set) var upAt: CFTimeInterval?
    // Its view, while it's up: a lent page goes in it.
    var view: NSView? { panel?.contentView }
    // Its frame on the screen (AppKit's), while it's up.
    var frame: CGRect? { panel?.frame }

    // Up over `window`'s frame, from its picture now: whether it's up (why not said). `under`: pictures of the hosted
    // windows that show through its page area (each at its frame, the window server's coordinates), drawn under Margin's
    // own picture as the screen has them (`composite`): with them, a page area showing a hosted window is covered too.
    func show(over window: NSWindow, under: [(CGImage, CGRect)] = [], hosted: Int? = nil, say: @escaping (String) -> Void) -> Bool {
        // (Asked again while going: kept up, the going called off; its page is lent to it again.)
        self.say = say
        if let c = closing { c.invalidate(); closing = nil; armCap(say); return true }
        if panel != nil { return true }
        let t0 = CACurrentMediaTime()
        guard let (own, behind, count) = ScreenCover.pictures(over: window, around: under.isEmpty ? nil : hosted) else {
            say(under.isEmpty ? "screen cover: no picture of Margin's windows" : "screen cover: no picture of Margin's windows around its hosted window \(hosted.map(String.init) ?? "?")")
            return false
        }
        var picture = own
        if !under.isEmpty {
            guard let display = ScreenCover.displayBounds(window), let whole = ScreenCover.composite(own, behind: behind, display: display, under: under) else {
                say("screen cover: the hosted page's picture couldn't be drawn under Margin's: none")
                return false
            }
            picture = whole
        }
        guard ScreenCover.opaque(picture) else { say("screen cover: Margin's \(count) window(s) see-through where they're seen (a hosted window shown): none (its picture in \(Int((CACurrentMediaTime() - t0) * 1000)) ms)"); return false }
        let frame = window.screen?.frame ?? window.frame
        let p = NSPanel(contentRect: frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        p.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.screenSaverWindow)))
        p.collectionBehavior = [.canJoinAllSpaces, .stationary, .fullScreenAuxiliary, .ignoresCycle]
        // (Not opaque to the window server, opaque as it's drawn: the picture fills it. An opaque one occluded Margin's
        // own panel, so WebKit didn't draw the page given back to it until the cover had gone, and the hosted app was
        // seen whole for ~0.5 s with no sidebar over it ("layout pending on a hidden panel", the real screen, 2026-12-17).)
        p.isOpaque = false
        p.hasShadow = false
        p.backgroundColor = .clear
        p.isReleasedWhenClosed = false
        p.hidesOnDeactivate = false
        p.animationBehavior = .none
        let view = ScreenCoverView(frame: NSRect(origin: .zero, size: frame.size))
        view.wantsLayer = true
        view.layer?.contents = picture
        view.layer?.contentsGravity = .resize
        // (The strip above a full-screen window on a display with a camera housing: black on the real screen (macOS
        // keeps it so in a full-screen Space), while the picture there is whatever Margin's windows paint behind it, its
        // light ground. Shown as is, the cover lit that strip as an empty white menu bar for as long as it was up (the
        // real screen, 2026-12-11: every first open of an app, ~0.4 s). Black as the screen has it, to a whole point: 34 for
        // the 14" display's 33.5, where Margin's panel starts.)
        let top = (window.styleMask.contains(.fullScreen) ? window.screen?.safeAreaInsets.top ?? 0 : 0).rounded(.up)
        if top > 0 {
            let strip = CALayer()
            strip.backgroundColor = NSColor.black.cgColor
            strip.frame = CGRect(x: 0, y: frame.height - top, width: frame.width, height: top)
            view.layer?.addSublayer(strip)
        }
        p.contentView = view
        p.setFrame(frame, display: false)
        p.orderFrontRegardless()
        panel = p
        upAt = CACurrentMediaTime()
        shows += 1
        above = space?.raise(p.windowNumber) ?? false
        say("screen cover: up over Margin's window \(window.windowNumber) (its picture \(picture.width)×\(picture.height), \(Int((CACurrentMediaTime() - t0) * 1000)) ms\(above ? ", in its own Space over the transitions" : space == nil ? "" : ", its own Space refused: a panel"))")
        armCap(say)
        return true
    }

    private func armCap(_ say: @escaping (String) -> Void) {
        cap?.invalidate()
        cap = Timer.scheduledTimer(withTimeInterval: 40, repeats: false) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self, self.panel != nil else { return }
                say("screen cover: not let go within 40 s: gone")
                self.hide()
            }
        }
    }

    // Let go. A page lent to it is given back first, and the panel goes once that page has drawn in its own window
    // (`willHide`'s answer), two frames at least and `drawnMax` at most: never a frame without it.
    func hide() {
        cap?.invalidate()
        cap = nil
        let giveBack = willHide
        willHide = nil
        let drawn = giveBack?()
        guard panel != nil else { return }
        guard giveBack != nil else { return close() }
        guard closing == nil else { return }
        let t0 = CACurrentMediaTime()
        closing = Timer.scheduledTimer(withTimeInterval: 1.0 / 120, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self, self.closing != nil else { return }
                let waited = CACurrentMediaTime() - t0
                guard waited >= ScreenCover.drawnMin, drawn?() ?? true || waited >= ScreenCover.drawnMax else { return }
                self.lastWait = waited
                let done = drawn?() ?? true
                self.say?("screen cover: down, its page \(done ? "drawn in its own window" : "not drawn in its own window") in \(Int(waited * 1000)) ms")
                self.close()
            }
        }
    }
    static let drawnMin: TimeInterval = 0.034
    static let drawnMax: TimeInterval = 0.5
    // How long the last cover waited for its page to draw in its own window (the log's).
    private(set) var lastWait: TimeInterval?

    private func close() {
        closing?.invalidate()
        closing = nil
        guard let p = panel else { return }
        panel = nil
        upAt = nil
        if above { space?.lower(); above = false }
        p.orderOut(nil)
        p.contentView = nil
        p.close()
    }

    // CGWindowListCreateImageFromArray (public, its Swift name withdrawn from the SDK since macOS 14: looked up by name).
    private typealias ArrayImage = @convention(c) (CGRect, CFArray, UInt32) -> Unmanaged<CGImage>?
    private static let arrayImage: ArrayImage? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CGWindowListCreateImageFromArray").map { unsafeBitCast($0, to: ArrayImage.self) }

    // `window`'s display, in the window server's coordinates (top left).
    static func displayBounds(_ window: NSWindow) -> CGRect? {
        guard let screen = window.screen,
              let display = (screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value else { return nil }
        return CGDisplayBounds(display)
    }

    // Margin's picture of `display` over pictures of the hosted windows under it (and Margin's windows behind those,
    // `behind`, under them), each at its frame (the window server's
    // coordinates): the screen as it is, where Margin's own picture is see-through (its page area's hole). A page's picture
    // is its web view's, which may be shorter than its window (Safari's toolbar shown over it): drawn at its own shape,
    // at the bottom of its frame, as the web view is; what it doesn't reach stays see-through (and the cover isn't up).
    static func composite(_ picture: CGImage, behind: CGImage? = nil, display: CGRect, under: [(CGImage, CGRect)]) -> CGImage? {
        guard display.width > 0, display.height > 0,
              let ctx = CGContext(data: nil, width: picture.width, height: picture.height, bitsPerComponent: 8, bytesPerRow: 0,
                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        let scale = CGFloat(picture.width) / display.width
        ctx.interpolationQuality = .high
        if let behind { ctx.draw(behind, in: CGRect(x: 0, y: 0, width: picture.width, height: picture.height)) }
        for (image, frame) in under where image.width > 0 && image.height > 0 && frame.width > 0 && frame.height > 0 {
            let w = frame.width * scale
            let h = min(frame.height * scale, w * CGFloat(image.height) / CGFloat(image.width))
            ctx.draw(image, in: CGRect(x: (frame.minX - display.minX) * scale, y: (display.maxY - frame.maxY) * scale, width: w, height: h))
        }
        ctx.draw(picture, in: CGRect(x: 0, y: 0, width: picture.width, height: picture.height))
        return ctx.makeImage()
    }

    // The window server's picture of `window`'s display as Margin's own windows on it paint it (its page, its panel, its
    // ground: each a window of its own; another app's never read), at their best resolution, with how many. Nil: none.
    static func picture(over window: NSWindow) -> (CGImage, Int)? {
        guard let (above, _, count) = pictures(over: window, around: nil) else { return nil }
        return (above, count)
    }

    // The same, in two when `hosted` (a hosted window's number) is given: Margin's windows in front of it, and those behind
    // it (its backdrop, opaque behind a hosted window: drawn over a page's picture, it hid it under the cover, black on
    // the real screen 2026-12-19), nil when none is behind it. The window server's order, front to back. Nil: no picture,
    // or `hosted` isn't on the screen.
    static func pictures(over window: NSWindow, around hosted: Int?) -> (above: CGImage, below: CGImage?, count: Int)? {
        guard let arrayImage, let screen = window.screen,
              let display = (screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value,
              let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] else { return nil }
        let rect = CGDisplayBounds(display)
        let me = getpid()
        let number = { (w: [String: Any]) in (w[kCGWindowNumber as String] as? NSNumber)?.intValue }
        let split = hosted.flatMap { h in list.firstIndex { number($0) == h } }
        if hosted != nil, split == nil { return nil }
        var above: [CGWindowID] = [], below: [CGWindowID] = []
        for (i, w) in list.enumerated() {
            guard (w[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value == me, let n = number(w),
                  let b = w[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: b), r.intersects(rect) else { continue }
            if let split, i > split { below.append(CGWindowID(n)) } else { above.append(CGWindowID(n)) }
        }
        func image(_ ids: [CGWindowID]) -> CGImage? {
            let pointers = ids.map { UnsafeRawPointer(bitPattern: UInt($0)) }
            let array = pointers.withUnsafeBufferPointer { CFArrayCreate(nil, UnsafeMutablePointer(mutating: $0.baseAddress), $0.count, nil) }
            return array.flatMap { arrayImage(rect, $0, 1 | 8)?.takeRetainedValue() }
        }
        guard !above.isEmpty, let front = image(above) else { return nil }
        if below.isEmpty { return (front, nil, above.count) }
        guard let back = image(below) else { return nil }
        return (front, back, above.count + below.count)
    }

    // Whether a picture is opaque everywhere (its alpha read at 64 × 40 cells: a hole of a page area is far bigger).
    static func opaque(_ image: CGImage) -> Bool {
        let w = 64, h = 40
        var px = [UInt8](repeating: 0, count: w * h * 4)
        guard let ctx = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
        ctx.interpolationQuality = .low
        ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        var i = 3
        while i < px.count { if px[i] < 250 { return false }; i += 4 }
        return true
    }
}
