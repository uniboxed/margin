// Margin's screen held as it is while a hosted window goes into full screen slowly (HostEngine `screenCover`): a picture
// of Margin's own window, taken as the ask begins, in a panel over every Space that stays put while macOS changes Space.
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
        guard let picture = ThemeCover.wholePicture(of: window) else { say("screen cover: no picture of Margin's window"); return false }
        guard ScreenCover.opaque(picture) else { say("screen cover: Margin's window is see-through where it's seen (a hosted window shown): none"); return false }
        let p = NSPanel(contentRect: window.frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        p.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.screenSaverWindow)))
        p.collectionBehavior = [.canJoinAllSpaces, .stationary, .fullScreenAuxiliary, .ignoresCycle]
        p.isOpaque = true
        p.hasShadow = false
        p.backgroundColor = .black
        p.isReleasedWhenClosed = false
        p.hidesOnDeactivate = false
        p.animationBehavior = .none
        let view = NSView(frame: NSRect(origin: .zero, size: window.frame.size))
        view.wantsLayer = true
        view.layer?.contents = picture
        view.layer?.contentsGravity = .resize
        p.contentView = view
        p.setFrame(window.frame, display: false)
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
