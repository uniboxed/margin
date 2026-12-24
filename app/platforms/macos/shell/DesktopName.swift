// Margin's own Desktop called "Margin" in Mission Control.
//
// macOS numbers its Desktops and lets nobody name one, neither a person nor an app. So while Mission Control is open a
// small window of Margin's with its name on it lies over that number, in its very place: read through Accessibility from
// macOS's own row (`DesktopCalls.Plate`), and macOS moves it along with the row. Presses go through it. A row that isn't
// as known (another macOS): none, and the number stays as macOS has it.
//
// Nothing runs meanwhile, and nothing is asked: Mission Control puts "transient" windows away, and macOS says so of
// Margin's `sentry`, a point of a window, nearly clear (27.3, 2026-12-23: 0.3 s after the row came, when it's at rest).
// There's no other notice of it left: the Dock's (`AXExposeShowAllWindows`) isn't sent any more, and Accessibility's own
// tell nothing of the row. It's only ever on the Desktop shown, put there a moment after that one has come: on every
// Desktop, as it was at first, it was Margin's window on an empty one too, so macOS made Margin the app in front there
// and went back to its Desktop, or brought its panel along (a swipe there, the last app on it quit or hidden).
import AppKit

final class DesktopName {
    private let own: OwnDesktop
    private let sentry: NSPanel, label: NSPanel, back = NSVisualEffectView(), text = NSTextField(labelWithString: "Margin")
    private var notes: [(from: NotificationCenter, NSObjectProtocol)] = []
    private var looking = false, shown: DesktopCalls.Plate?, gone = 0.0
    private let queue = DispatchQueue(label: "margin.desktop-name", qos: .userInteractive)
    var closed: () -> Void = {} // Mission Control was open, and isn't any more: Desktops may have come and gone

    private static func window(_ rect: NSRect, level: NSWindow.Level, _ behavior: NSWindow.CollectionBehavior) -> NSPanel {
        let p = NSPanel(contentRect: rect, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        p.level = level
        p.collectionBehavior = behavior.union([.fullScreenAuxiliary, .ignoresCycle])
        (p.isOpaque, p.hasShadow, p.backgroundColor, p.animationBehavior) = (false, false, .clear, .none)
        (p.isReleasedWhenClosed, p.hidesOnDeactivate, p.canHide, p.ignoresMouseEvents) = (false, false, false, true)
        return p
    }

    init(_ own: OwnDesktop) {
        self.own = own
        // (Over the band at the top and what else is Margin's: it's told as unseen when something covers it too.)
        let edge = NSScreen.screens.first?.frame ?? .zero
        sentry = Self.window(NSRect(x: edge.minX, y: edge.midY, width: 2, height: 2), level: NSWindow.Level(rawValue: NSWindow.Level.statusBar.rawValue + 1), [.transient, .moveToActiveSpace])
        sentry.backgroundColor = NSColor(white: 0.5, alpha: 0.02) // (none at all and macOS doesn't count it as seen)
        // (Always one size, the name's ground changing in it: resized, it was gone for two frames as the row opened.)
        label = Self.window(NSRect(x: 0, y: 0, width: 240, height: 32), level: NSWindow.Level(rawValue: Int(CGShieldingWindowLevel())), [.stationary, .canJoinAllSpaces]) // (a stationary one doesn't count so)
        back.material = .hudWindow
        back.blendingMode = .behindWindow
        back.state = .active
        back.appearance = NSAppearance(named: .darkAqua) // (its names are white on any picture)
        back.wantsLayer = true
        back.layer?.cornerCurve = .continuous
        back.layer?.masksToBounds = true
        text.font = .systemFont(ofSize: NSFont.systemFontSize)
        text.textColor = .white
        text.sizeToFit()
        back.addSubview(text)
        label.contentView?.addSubview(back)
        let spaces = NSWorkspace.shared.notificationCenter
        notes = [(.default, NotificationCenter.default.addObserver(forName: NSWindow.didChangeOcclusionStateNotification, object: sentry, queue: .main) { [weak self] _ in MainActor.assumeIsolated { self?.changed() } }),
                 (spaces, spaces.addObserver(forName: NSWorkspace.activeSpaceDidChangeNotification, object: nil, queue: .main) { [weak self] _ in MainActor.assumeIsolated { self?.follows() } })]
        sentry.orderFrontRegardless()
    }
    deinit { for (center, note) in notes { center.removeObserver(note) } }

    private var spaces = 0
    private func follows() {
        sentry.orderOut(nil)
        spaces += 1
        let mine = spaces
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in if let self, mine == spaces { sentry.orderFrontRegardless() } }
    }

    // (Unseen for any other reason, a display asleep: Mission Control isn't open, and that's the end of it.)
    private func changed() {
        guard sentry.isVisible, !sentry.occlusionState.contains(.visible), !looking, !own.isAtWork, let reader = own.plate() else { return }
        looking = true
        queue.async { [weak self] in
            var last: DesktopCalls.Plate?, missing = 0, known = false
            let t0 = ProcessInfo.processInfo.systemUptime
            func tell(_ plate: DesktopCalls.Plate?) { last = plate; DispatchQueue.main.async { MainActor.assumeIsolated { self?.show(plate) } } }
            // (Its row can still be on its way; one that never comes isn't as known. Gone for two looks: closed, or a
            // Desktop just made or taken away.)
            while true {
                let been = ProcessInfo.processInfo.systemUptime - t0
                if let now = reader.read() {
                    (missing, known) = (0, true)
                    if now != last { tell(now) }
                } else {
                    missing += 1
                    if last != nil { tell(nil) }
                    if missing > 3, !known && been > 0.6 || !DesktopCalls.isOpen { break }
                }
                usleep(been < 20 ? 10_000 : 40_000)
            }
            DispatchQueue.main.async { MainActor.assumeIsolated { self?.show(nil); self?.looking = false; self?.closed() } }
        }
    }

    private func show(_ plate: DesktopCalls.Plate?) {
        let plate = own.isAtWork ? nil : plate // (Margin's own, under its cover)
        guard plate != shown else { return }
        let first = shown == nil, now = ProcessInfo.processInfo.systemUptime
        shown = plate
        guard let plate else { gone = now; return label.orderOut(nil) }
        let rect = ScreenGeometry.appKitRect(plate.cover(text.attributedStringValue.size().width, number: (plate.name as NSString).size(withAttributes: [.font: text.font as Any]).width))
        let size = label.frame.size, ground = NSRect(x: (size.width - rect.width) / 2, y: (size.height - rect.height) / 2, width: rect.width, height: rect.height)
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        label.setFrameOrigin(NSPoint(x: rect.minX - ground.minX, y: rect.minY - ground.minY))
        back.frame = ground
        back.layer?.cornerRadius = plate.opened ? 5 : 7
        text.setFrameOrigin(NSPoint(x: ((rect.width - text.frame.width)).rounded() / 2, y: ((rect.height - text.frame.height)).rounded() / 2 + (plate.opened ? 1 : 0)))
        CATransaction.commit()
        guard first else { return }
        // (Back within a moment, a Desktop made or taken away meanwhile: as it was, at once.)
        let fades = now - gone > 0.3
        label.alphaValue = fades ? 0 : 1
        label.orderFrontRegardless()
        guard fades else { return }
        NSAnimationContext.runAnimationGroup { $0.duration = 0.12; label.animator().alphaValue = 1 }
        Diagnostics.note("own Desktop: its name in Mission Control, over \"\(plate.name)\"")
    }
}
