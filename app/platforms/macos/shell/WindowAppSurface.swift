import AppKit

// A normal Desktop can contain other apps. Keep an opaque backing immediately below
// the document, with Margin's nonactivating panel above it only while it has focus.
// Neither panel follows the user to another Space.
final class WindowAppSurface {
    let pid: pid_t
    let document: Int
    let panel: MarginPanel
    let backing: NSPanel

    init(pid: pid_t, document: Int, frame: CGRect, harness: Bool) {
        self.pid = pid
        self.document = document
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
        backing.order(.below, relativeTo: document)
        panel.level = .floating
        panel.orderFrontRegardless()
        // Freeze the Space choice after first order. Nothing follows Cmd-Tab or a swipe.
        backing.collectionBehavior = [.ignoresCycle]
        panel.collectionBehavior = [.ignoresCycle]
        return panel.isVisible && backing.isVisible
    }

    // Observe the stacking order before revealing the interface. Only window IDs are read.
    var ready: Bool {
        guard panel.isOnActiveSpace, backing.isOnActiveSpace,
              let list = CGWindowListCopyWindowInfo(.optionOnScreenOnly, kCGNullWindowID) as? [[String: Any]] else { return false }
        let numbers = list.compactMap { $0[kCGWindowNumber as String] as? Int }
        guard let front = numbers.firstIndex(of: panel.windowNumber), let app = numbers.firstIndex(of: document),
              let back = numbers.firstIndex(of: backing.windowNumber) else { return false }
        return front < app && app < back
    }

    func frontChanged(_ front: pid_t?) {
        guard !panel.harness else { return }
        if front == pid, panel.isOnActiveSpace {
            backing.order(.below, relativeTo: document)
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
