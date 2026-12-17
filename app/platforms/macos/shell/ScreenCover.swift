// Margin's screen held as it is while a hosted window goes into full screen slowly (HostEngine `screenCover`): a picture
// of Margin's own windows on its display, taken as the ask begins, in a panel over every Space that stays put while macOS changes Space.
// The freeze (Freezer) holds the screen only ~1.7 s; a slow Safari (its extension late under load) then showed the
// window's Desktop with a small Safari window on it, and the slide to its new Space and back (Tirth, 2026-12-10). The
// panel takes the presses meanwhile (nothing under it is meant to be pressed then) and never the keys.
//
// Only over a window that's opaque where it's seen: a page area showing a hosted window through its hole would be a hole
// in the picture too (no other app's window is read: no Screen Recording permission), so then no cover. Its own window's
// picture needs no permission (ThemeCover's). Gone by `copyFullScreenMax`'s bound at the latest (`cap`).
import AppKit

@MainActor
final class ScreenCover {
    private var panel: NSPanel?
    private var cap: Timer?
    private(set) var shows = 0

    var isUp: Bool { panel != nil }

    // Up over `window`'s frame, from its picture now: whether it's up (why not said).
    func show(over window: NSWindow, say: @escaping (String) -> Void) -> Bool {
        if panel != nil { return true }
        let t0 = CACurrentMediaTime()
        guard let (picture, count) = ScreenCover.picture(over: window) else { say("screen cover: no picture of Margin's windows"); return false }
        guard ScreenCover.opaque(picture) else { say("screen cover: Margin's \(count) window(s) see-through where they're seen (a hosted window shown): none (its picture in \(Int((CACurrentMediaTime() - t0) * 1000)) ms)"); return false }
        let frame = window.screen?.frame ?? window.frame
        let p = NSPanel(contentRect: frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        p.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.screenSaverWindow)))
        p.collectionBehavior = [.canJoinAllSpaces, .stationary, .fullScreenAuxiliary, .ignoresCycle]
        p.isOpaque = true
        p.hasShadow = false
        p.backgroundColor = .black
        p.isReleasedWhenClosed = false
        p.hidesOnDeactivate = false
        p.animationBehavior = .none
        let view = NSView(frame: NSRect(origin: .zero, size: frame.size))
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
        shows += 1
        say("screen cover: up over Margin's window \(window.windowNumber) (its picture \(picture.width)×\(picture.height), \(Int((CACurrentMediaTime() - t0) * 1000)) ms)")
        cap = Timer.scheduledTimer(withTimeInterval: 40, repeats: false) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self, self.panel != nil else { return }
                say("screen cover: not let go within 40 s: gone")
                self.hide()
            }
        }
        return true
    }

    func hide() {
        cap?.invalidate()
        cap = nil
        guard let p = panel else { return }
        panel = nil
        p.orderOut(nil)
        p.contentView = nil
        p.close()
    }

    // CGWindowListCreateImageFromArray (public, its Swift name withdrawn from the SDK since macOS 14: looked up by name).
    private typealias ArrayImage = @convention(c) (CGRect, CFArray, UInt32) -> Unmanaged<CGImage>?
    private static let arrayImage: ArrayImage? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CGWindowListCreateImageFromArray").map { unsafeBitCast($0, to: ArrayImage.self) }

    // The window server's picture of `window`'s display as Margin's own windows on it paint it (its page, its panel, its
    // ground: each a window of its own; another app's never read), at their best resolution, with how many. Nil: none.
    static func picture(over window: NSWindow) -> (CGImage, Int)? {
        guard let arrayImage, let screen = window.screen,
              let display = (screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value,
              let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] else { return nil }
        let rect = CGDisplayBounds(display)
        let me = getpid()
        let ids: [CGWindowID] = list.compactMap { w in
            guard (w[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value == me,
                  let n = (w[kCGWindowNumber as String] as? NSNumber)?.uint32Value,
                  let b = w[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: b), r.intersects(rect) else { return nil }
            return n
        }
        guard !ids.isEmpty else { return nil }
        let pointers = ids.map { UnsafeRawPointer(bitPattern: UInt($0)) }
        let array = pointers.withUnsafeBufferPointer { CFArrayCreate(nil, UnsafeMutablePointer(mutating: $0.baseAddress), $0.count, nil) }
        guard let array, let image = arrayImage(rect, array, 1 | 8)?.takeRetainedValue() else { return nil }
        return (image, ids.count)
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
