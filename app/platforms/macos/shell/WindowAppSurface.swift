import AppKit

// A normal Desktop can contain other apps. Keep an opaque backing immediately below
// the documents, with Margin's nonactivating panel above it while a member has focus.
// Neither panel follows the user to another Space.
final class WindowAppSurface {
    private(set) var documents: [Int: pid_t]
    let panel: MarginPanel
    let backing: NSPanel

    init(documents: [Int: pid_t], frame: CGRect, harness: Bool) {
        self.documents = documents
        panel = MarginPanel(frame: MarginWindowGeometry.content(of: frame), harness: harness)
        backing = NSPanel(contentRect: frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        backing.isReleasedWhenClosed = false
        backing.hidesOnDeactivate = false
        backing.animationBehavior = .none
        backing.hasShadow = false
        backing.ignoresMouseEvents = true
        backing.isExcludedFromWindowsMenu = true
        backing.isOpaque = true
        backing.backgroundColor = .windowBackgroundColor
        for w in [backing, panel] {
            w.collectionBehavior = [.moveToActiveSpace, .ignoresCycle]
            w.setFrame(frame, display: false)
        }
    }

    func show() -> Bool {
        guard !panel.harness else { return false }
        guard orderBacking() else { return false }
        panel.level = .floating
        panel.orderFrontRegardless()
        // Freeze the Space choice after first order. Nothing follows Cmd-Tab or a swipe.
        backing.collectionBehavior = [.ignoresCycle]
        panel.collectionBehavior = [.ignoresCycle]
        return panel.isVisible && backing.isVisible
    }

    // Reorder against the backmost live member. A missing sibling can still
    // be ordering in. Verify every document and owner before revealing it.
    private struct Order {
        var front: Int?
        var back: Int?
        var guests: [(index: Int, number: Int)] = []
    }
    private func stack() -> Order? {
        guard !documents.isEmpty,
              let list = CGWindowListCopyWindowInfo(.optionOnScreenOnly, kCGNullWindowID) as? [[String: Any]] else { return nil }
        var order = Order()
        for (i, item) in list.enumerated() {
            guard let n = item[kCGWindowNumber as String] as? Int else { continue }
            if n == panel.windowNumber { order.front = i }
            if n == backing.windowNumber { order.back = i }
            if let pid = documents[n] {
                guard (item[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value == pid else { return nil }
                order.guests.append((i, n))
            }
        }
        return order
    }

    private func orderBacking() -> Bool {
        guard let number = stack()?.guests.last?.number else { return false }
        backing.order(.below, relativeTo: number)
        return true
    }

    func update(_ windows: [Int: pid_t]) -> Bool {
        guard !windows.isEmpty else { return false }
        documents = windows
        // The new app can activate while it is launching, before its identity
        // is admitted. In that case another activation notification may never come.
        if let front = NSWorkspace.shared.frontmostApplication?.processIdentifier, windows.values.contains(front) {
            frontChanged(front)
            return true
        }
        return orderBacking()
    }

    var ready: Bool {
        guard panel.isOnActiveSpace, backing.isOnActiveSpace, panel.alphaValue > 0, backing.alphaValue > 0,
              let order = stack(), order.guests.count == documents.count,
              let front = order.front, let back = order.back else { return false }
        return order.guests.allSatisfy { front < $0.index && $0.index < back }
    }

    // Continue the chosen colour under transparent margins and rounded corners
    // of the actual guest. Keep the backing opaque everywhere else.
    private var fills: [Int: NSView] = [:]
    func fillBehind(_ grounds: [Int: WindowGroundView]) {
        for n in fills.keys where grounds[n] == nil || documents[n] == nil {
            fills.removeValue(forKey: n)?.removeFromSuperview()
        }
        for (n, ground) in grounds where documents[n] != nil {
            let fill = fills[n] ?? NSView()
            if fill.superview == nil {
                fills[n] = fill
                fill.wantsLayer = true
                backing.contentView?.addSubview(fill)
            }
            if fill.frame != ground.frame { fill.frame = ground.frame }
            fill.layer?.backgroundColor = ground.color?.cgColor
        }
    }

    func frontChanged(_ front: pid_t?) {
        guard !panel.harness else { return }
        if let front, documents.values.contains(front), panel.isOnActiveSpace {
            guard orderBacking() else { return }
            backing.alphaValue = 1
            panel.alphaValue = 1
            panel.level = .floating
            panel.orderFrontRegardless()
        } else if front != getpid() {
            panel.level = .normal
            panel.alphaValue = 0
            backing.alphaValue = 0
        }
    }

    func close() {
        panel.orderOut(nil)
        backing.orderOut(nil)
        panel.close()
        backing.close()
    }
}
