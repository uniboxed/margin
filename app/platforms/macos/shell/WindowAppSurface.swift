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
        var guests: [(index: Int, number: Int, bounds: CGRect)] = []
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
                guard (item[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value == pid,
                      let raw = item[kCGWindowBounds as String] as? NSDictionary,
                      let bounds = CGRect(dictionaryRepresentation: raw) else { return nil }
                if (item[kCGWindowAlpha as String] as? NSNumber)?.doubleValue == 0 { continue }
                order.guests.append((i, n, bounds))
            }
        }
        return order
    }

    private func orderBacking() -> Bool {
        guard let number = stack()?.guests.last?.number else { return false }
        backing.order(.below, relativeTo: number)
        return true
    }

    func update(_ windows: [Int: pid_t], deferred: Bool = false) -> Bool {
        guard !windows.isEmpty else { return false }
        documents = windows
        if deferred { return true }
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
        guard order.guests.allSatisfy({ front < $0.index && $0.index < back }) else { return false }
        // On-screen membership alone can include a completely occluded window.
        // For one utility, the centre must lead to that actual document below
        // our interface. Cut panes may legitimately overlap each other's centres.
        if order.guests.count == 1, let guest = order.guests.first {
            let frame = ScreenGeometry.appKitRect(guest.bounds).intersection(panel.frame)
            guard !frame.isEmpty else { return false }
            let centre = CGPoint(x: frame.midX, y: frame.midY)
            return NSWindow.windowNumber(at: centre, belowWindowWithWindowNumber: panel.windowNumber) == guest.number
        }
        return true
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

    // Zero alpha still leaves a window in AppKit's ordering and hit tests.
    func suspend() {
        panel.orderOut(nil)
        backing.orderOut(nil)
    }

    func close() {
        suspend()
        panel.close()
        backing.close()
    }
}

// The other end of a swipe is a real, independent Space. Keep a painted
// destination there even before AppKit announces the end of the gesture.
// No pixels from a guest or from the user's Desktop are copied.
final class WindowAppReturnView: NSView {
    private let icon = NSImageView()
    private let button = NSButton()
    private var token: UUID?
    private var resume: ((UUID) async -> Bool)?

    init() {
        super.init(frame: .zero)
        wantsLayer = true
        layer?.masksToBounds = true
        layer?.cornerCurve = .continuous
        layer?.backgroundColor = NSColor.windowBackgroundColor.cgColor
        icon.imageScaling = .scaleProportionallyUpOrDown
        button.bezelStyle = .rounded
        button.controlSize = .large
        button.target = self
        button.action = #selector(performResume)
        addSubview(icon)
        addSubview(button)
    }
    required init?(coder: NSCoder) { nil }

    func configure(_ p: HostEngine.DesktopPage, resume: @escaping (UUID) async -> Bool) {
        let app = NSRunningApplication(processIdentifier: p.pid)
        token = p.token
        self.resume = resume
        icon.image = app?.icon
        button.title = p.members.count > 1 ? "Resume Split View" : "Resume " + (app?.localizedName ?? "App")
        button.isEnabled = true
        button.sizeToFit()
        needsLayout = true
    }

    override func layout() {
        super.layout()
        let w = min(button.fittingSize.width, max(0, bounds.width - 16))
        let h = button.fittingSize.height
        let side = max(0, min(72, bounds.width - 16, bounds.height - h - 32))
        let y = (bounds.height - side - h - 12) / 2
        button.frame = CGRect(x: (bounds.width - w) / 2, y: y, width: w, height: h).integral
        icon.frame = CGRect(x: (bounds.width - side) / 2, y: y + h + 12, width: side, height: side).integral
    }

    @objc func performResume() {
        guard button.isEnabled, let token, let resume else { return }
        button.isEnabled = false
        Task { [weak self] in
            let done = await resume(token)
            guard let self, self.token == token else { return }
            self.button.isEnabled = true
            if !done, self.window?.isOnActiveSpace == true {
                self.button.title = "Try Again"
                self.needsLayout = true
            }
        }
    }
}
