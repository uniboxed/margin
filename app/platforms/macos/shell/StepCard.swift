// A reminder beside System Settings, or Safari's. No keys, no permission controls and no imitation of a system prompt.
import AppKit
import CoreGraphics

final class StepCard {
    // (The words Set Up and Settings say too: app/shared/ui/browsers/needs.ts ACCESS_PROMISE.)
    static let promise = "What Margin sees this way stays on your Mac. We don’t collect it, and it isn’t sent to anyone."
    /// What to press in another app's window, said beside it: the app by its bundle, `name` what it calls the place.
    struct Words: Equatable {
        var beside: String, title: String, name: String?, lines: [String], note: String?
        static var access: Words {
            Words(beside: SystemSettings.bundle, title: "Let Margin place windows", name: SystemSettings.accessName,
                  lines: SystemSettings.access == .protection ? [
                      "1. Press + and choose Margin.",
                      "2. Choose “Override System Protections”.",
                      "3. Press OK beside each line, then Allow.",
                      "4. Enter your password or use Touch ID."
                  ] : ["Turn on the switch beside Margin."], note: StepCard.promise)
        }
    }
    private var panel: NSPanel?
    private var timer: Timer?
    private var at = NSRect.zero
    private var begun = 0.0, last: Double? // since when its window is waited for, and when it was there last

    /// Beside that app's window for as long as it's the app in front, and gone with it. `met`: what's asked for is done, looked at
    /// from the press of the button on, whether the card is up yet or not.
    func show(_ words: Words, met: @escaping () -> Bool, done: @escaping () -> Void) {
        guard !PrivateCalls.inTests else { return }
        dismiss()
        (begun, last) = (ProcessInfo.processInfo.systemUptime, nil)
        timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.tick(words, met, done) }
        }
    }

    @objc func dismiss() {
        timer?.invalidate()
        timer = nil
        panel?.orderOut(nil)
        panel = nil
    }

    private func tick(_ words: Words, _ met: () -> Bool, _ done: () -> Void) {
        if met() {
            dismiss()
            return done()
        }
        let now = ProcessInfo.processInfo.systemUptime
        guard let frame = Self.frame(of: words.beside) else {
            panel?.orderOut(nil)
            if let why = Self.givenUp(now, begun: begun, last: last) {
                Diagnostics.note("the card beside \(words.beside): given up: \(why)")
                dismiss()
            }
            return
        }
        if last == nil { Diagnostics.note("the card beside \(words.beside): its window there after \(Int((now - begun) * 1000)) ms") }
        last = now
        // (Over that app alone: with another in front, or Margin again, it waits.)
        guard NSWorkspace.shared.frontmostApplication?.bundleIdentifier == words.beside else {
            panel?.orderOut(nil)
            return
        }
        let card = panel ?? make(words)
        if panel == nil || frame != at {
            let screen = NSScreen.screens.first { $0.frame.contains(CGPoint(x: frame.midX, y: frame.midY)) } ?? NSScreen.main
            if let visible = screen?.visibleFrame { card.setFrameOrigin(Self.place(card.frame.size, beside: frame, in: visible)) }
            at = frame
        }
        panel = card
        if !card.isVisible { card.orderFrontRegardless() }
    }
    // With none of that app's windows there: why the step isn't waited for any longer. An app's first start on a Mac can take
    // long (Safari's: over 15 s on a slow one, 2027-01-01, and Margin never came back after the step), and its windows can be
    // gone for a moment, as one makes way for the next. Nil: still waited for.
    nonisolated static func givenUp(_ now: Double, begun: Double, last: Double?) -> String? {
        if let last { return now - last > 5 ? "its window was closed" : nil }
        return now - begun > 120 ? "it never had a window" : nil
    }
    // At its right, else at its left, else over its right edge, the tops level.
    nonisolated static func place(_ size: NSSize, beside frame: NSRect, in visible: NSRect) -> NSPoint {
        let gap: CGFloat = 12
        let x = frame.maxX + gap + size.width <= visible.maxX ? frame.maxX + gap
            : frame.minX - gap - size.width >= visible.minX ? frame.minX - gap - size.width : visible.maxX - size.width - gap
        return NSPoint(x: x, y: max(visible.minY, min(frame.maxY, visible.maxY) - size.height))
    }

    private func make(_ words: Words) -> NSPanel {
        let width: CGFloat = 280
        let card = NSPanel(contentRect: NSRect(x: 0, y: 0, width: width, height: 224),
                           styleMask: [.titled, .nonactivatingPanel], backing: .buffered, defer: false)
        card.isFloatingPanel = true
        card.level = .floating
        card.collectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary]
        card.isReleasedWhenClosed = false
        card.hidesOnDeactivate = false
        card.title = words.title
        let close = NSButton(title: "Close", target: self, action: #selector(dismiss))
        close.bezelStyle = .rounded
        let stack = NSStackView()
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 10
        stack.translatesAutoresizingMaskIntoConstraints = false
        for text in [words.name].compactMap(\.self) + words.lines + [words.note].compactMap(\.self) {
            let field = NSTextField(wrappingLabelWithString: text)
            field.preferredMaxLayoutWidth = width - 32
            field.font = .systemFont(ofSize: 13, weight: text == words.name ? .semibold : .regular)
            if text == words.note { field.textColor = .secondaryLabelColor }
            stack.addArrangedSubview(field)
            field.widthAnchor.constraint(equalToConstant: width - 32).isActive = true
        }
        stack.addArrangedSubview(close)
        guard let view = card.contentView else { return card }
        view.addSubview(stack)
        NSLayoutConstraint.activate([stack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 16),
                                     stack.topAnchor.constraint(equalTo: view.topAnchor, constant: 16)])
        card.setContentSize(NSSize(width: width, height: stack.fittingSize.height + 32))
        return card
    }

    // That app's foremost window on screen.
    private static func frame(of bundle: String) -> NSRect? {
        let its = Set(NSRunningApplication.runningApplications(withBundleIdentifier: bundle).map { Int($0.processIdentifier) })
        guard !its.isEmpty, let height = NSScreen.screens.first?.frame.height,
              let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [JSONObject] else { return nil }
        for w in windows where its.contains(int(w[kCGWindowOwnerPID as String]) ?? -1) && int(w[kCGWindowLayer as String]) == 0 {
            guard let bounds = w[kCGWindowBounds as String] as? JSONObject,
                  let frame = CGRect(dictionaryRepresentation: bounds as CFDictionary), frame.width > 320 else { continue }
            return NSRect(x: frame.minX, y: height - frame.maxY, width: frame.width, height: frame.height)
        }
        return nil
    }
}
