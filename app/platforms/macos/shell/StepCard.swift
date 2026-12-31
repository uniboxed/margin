// A reminder beside System Settings. No keys, no permission controls and no imitation of a system prompt.
import AppKit
import CoreGraphics

final class StepCard {
    // (The words Set Up and Settings say too: app/shared/ui/browsers/needs.ts ACCESS_PROMISE.)
    static let promise = "What Margin sees this way stays on your Mac. We don’t collect it, and it isn’t sent to anyone."
    private var panel: NSPanel?
    private var timer: Timer?
    private var seen = false
    private var until = Date.distantPast

    func show(done: @escaping () -> Void) {
        guard !PrivateCalls.inTests else { return }
        dismiss()
        seen = false
        until = Date().addingTimeInterval(15)
        timer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.tick(done) }
        }
    }

    @objc func dismiss() {
        timer?.invalidate()
        timer = nil
        panel?.orderOut(nil)
        panel = nil
    }

    private func tick(_ done: () -> Void) {
        if SafariAX.accessState == "on" {
            dismiss()
            done()
            NSApp.activate()
            return
        }
        guard let frame = Self.settingsFrame() else {
            if seen || Date() > until { dismiss() }
            return
        }
        guard !seen else { return }
        seen = true
        let screen = NSScreen.screens.first { $0.frame.contains(CGPoint(x: frame.midX, y: frame.midY)) } ?? NSScreen.main
        guard let visible = screen?.visibleFrame else { return }
        let width: CGFloat = 280
        let card = NSPanel(contentRect: NSRect(x: 0, y: 0, width: width, height: 224),
                           styleMask: [.titled, .nonactivatingPanel], backing: .buffered, defer: false)
        card.isFloatingPanel = true
        card.level = .floating
        card.collectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary]
        card.isReleasedWhenClosed = false
        card.title = "Let Margin place windows"
        let close = NSButton(title: "Close", target: self, action: #selector(dismiss))
        close.bezelStyle = .rounded
        let lines = SystemSettings.access == .protection ? [
            "1. Press + and choose Margin.",
            "2. Choose “Override System Protections”.",
            "3. Press OK beside each line, then Allow.",
            "4. Enter your password or use Touch ID."
        ] : ["Turn on the switch beside Margin."]
        let stack = NSStackView()
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 10
        stack.translatesAutoresizingMaskIntoConstraints = false
        for text in [SystemSettings.accessName] + lines + [Self.promise] {
            let field = NSTextField(wrappingLabelWithString: text)
            field.preferredMaxLayoutWidth = width - 32
            field.font = .systemFont(ofSize: 13, weight: text == SystemSettings.accessName ? .semibold : .regular)
            if text == Self.promise { field.textColor = .secondaryLabelColor }
            stack.addArrangedSubview(field)
            field.widthAnchor.constraint(equalToConstant: width - 32).isActive = true
        }
        stack.addArrangedSubview(close)
        guard let view = card.contentView else { return }
        view.addSubview(stack)
        NSLayoutConstraint.activate([stack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 16),
                                     stack.topAnchor.constraint(equalTo: view.topAnchor, constant: 16)])
        card.setContentSize(NSSize(width: width, height: stack.fittingSize.height + 32))
        let x = frame.maxX + width + 12 <= visible.maxX ? frame.maxX + 12 : frame.minX - width - 12
        let y = min(frame.maxY, visible.maxY) - card.frame.height
        card.setFrameOrigin(NSPoint(x: max(visible.minX, min(x, visible.maxX - width)), y: max(visible.minY, y)))
        card.orderFrontRegardless()
        panel = card
    }

    private static func settingsFrame() -> NSRect? {
        guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.systempreferences").first,
              let height = NSScreen.screens.first?.frame.height,
              let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [JSONObject] else { return nil }
        for w in windows where int(w[kCGWindowOwnerPID as String]) == Int(app.processIdentifier) && int(w[kCGWindowLayer as String]) == 0 {
            guard let bounds = w[kCGWindowBounds as String] as? JSONObject,
                  let frame = CGRect(dictionaryRepresentation: bounds as CFDictionary), frame.width > 320 else { continue }
            return NSRect(x: frame.minX, y: height - frame.maxY, width: frame.width, height: frame.height)
        }
        return nil
    }
}
