import AppKit

// A windowed app's window stays on its Desktop, which is drawn beneath Margin's full-screen Space
// (decisions/2026-12-21-windowed-apps-beneath.md). Margin's own panel is over it, its hole where the
// document is, so the interface is the one every other page has. Other apps' windows are on that
// Desktop too: an opaque backing of Margin's right under each document keeps them out of what the
// document leaves see-through (its rounded corners, a translucent material). A backing is the size of
// its document, so nothing of it is seen when the person goes to that Desktop.
//
// AppKit orders a new window of Margin's into Margin's own Space, where it would be drawn over the
// document whatever their order: each backing is made see-through, moved to the Desktop by the window
// server (`DesktopPlacer`), ordered under its document there, and only then drawn.
final class WindowAppBackings {
    private(set) var documents: [Int: pid_t]
    let desktop: UInt64
    private var panels: [Int: NSPanel] = [:]
    private let placer: DesktopPlacer?
    private let spaces: (Int) -> [UInt64]?
    private let front: () -> pid_t?
    private let harness: Bool

    init(documents: [Int: pid_t], desktop: UInt64, placer: DesktopPlacer?, spaces: @escaping (Int) -> [UInt64]?,
         front: @escaping () -> pid_t?, harness: Bool) {
        self.documents = documents
        self.desktop = desktop
        self.placer = placer
        self.spaces = spaces
        self.front = front
        self.harness = harness
    }

    // Each backing's window number, by its document.
    var numbers: [Int: Int] { panels.compactMapValues { $0.windowNumber > 0 ? $0.windowNumber : nil } }

    private func make() -> NSPanel {
        let backing = NSPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        backing.isReleasedWhenClosed = false
        backing.hidesOnDeactivate = false
        backing.animationBehavior = .none
        backing.hasShadow = false
        backing.ignoresMouseEvents = true
        backing.isExcludedFromWindowsMenu = true
        backing.isOpaque = true
        backing.backgroundColor = .windowBackgroundColor
        backing.collectionBehavior = [.fullScreenAuxiliary, .ignoresCycle]
        backing.alphaValue = 0
        return backing
    }

    // The window server's list, front to back: where each window is in it, and each document's bounds.
    // Nil: unread, or a document that isn't its app's any more.
    private struct Stack {
        var index: [Int: Int] = [:]
        var bounds: [Int: CGRect] = [:]
    }
    private func stack() -> Stack? {
        guard !documents.isEmpty,
              let list = CGWindowListCopyWindowInfo(.optionOnScreenOnly, kCGNullWindowID) as? [[String: Any]] else { return nil }
        var out = Stack()
        for (i, item) in list.enumerated() {
            guard let n = item[kCGWindowNumber as String] as? Int else { continue }
            if let pid = documents[n] {
                guard (item[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value == pid,
                      let raw = item[kCGWindowBounds as String] as? NSDictionary,
                      let bounds = CGRect(dictionaryRepresentation: raw) else { return nil }
                if (item[kCGWindowAlpha as String] as? NSNumber)?.doubleValue == 0 { continue }
                out.bounds[n] = bounds
            }
            out.index[n] = i
        }
        return out
    }

    // Every document on screen (its Desktop drawn): only then may its app be made the active one
    // without macOS changing Space for it.
    var documentsOnScreen: Bool {
        guard let stack = stack() else { return false }
        return documents.keys.allSatisfy { stack.bounds[$0] != nil }
    }

    // A window the active app orders in on a Space the Dock doesn't count as shown has the Dock change to that Space
    // ("switching to space 1 for window … ordered on non-visible space", the real Mac 2026-12-22: back in Margin by
    // ⌘Tab, its backing ordered, the person taken to the Desktop). Never ordered while Margin is that app: the app
    // shown gets the keys first (`lookBack`), and its activation asks again (`followDesktop`).
    // (The window server's word for the front app: NSWorkspace's comes later, as an app is shown.)
    private var mayOrder: Bool { front().map { $0 != ProcessInfo.processInfo.processIdentifier } == true }
    var marginInFront: Bool { front() == ProcessInfo.processInfo.processIdentifier }

    // Out of sight, nothing ordered or moved, as Margin is about to be made the active app: AppKit puts all of its
    // windows in front then, a backing over its document. `show` draws each again once its app has the keys.
    func hideForActivation() {
        guard !harness else { return }
        for backing in panels.values where backing.isVisible && backing.alphaValue > 0 { backing.alphaValue = 0 }
    }

    // Each document's backing at its bounds, on the Desktop, right under it, ordered only when it isn't. False while
    // one isn't there yet (its document not on screen, or the window server hasn't moved it): asked again.
    @discardableResult func show() -> Bool {
        guard !harness, let placer, let stack = stack() else { return false }
        let mayOrder = mayOrder
        for n in panels.keys where documents[n] == nil { panels.removeValue(forKey: n)?.close() }
        var all = true
        for n in documents.keys {
            guard let bounds = stack.bounds[n] else { all = false; continue }
            let at = stack.index[n], back = panels[n].flatMap { stack.index[$0.windowNumber] }
            let under = at.flatMap { a in back.map { $0 == a + 1 } } == true
            guard under || mayOrder || (panels[n] != nil && back != nil) else { all = false; continue }
            let backing = panels[n] ?? make()
            panels[n] = backing
            let frame = ScreenGeometry.appKitRect(bounds)
            if backing.frame != frame { backing.setFrame(frame, display: false) }
            if !backing.isVisible {
                backing.alphaValue = 0
                backing.orderFrontRegardless()
            }
            let number = backing.windowNumber
            guard number > 0 else { all = false; continue }
            if spaces(number) != [desktop] {
                backing.alphaValue = 0
                guard placer.place(number, in: desktop), spaces(number) == [desktop] else { all = false; continue }
            }
            if !under {
                if mayOrder { backing.order(.below, relativeTo: n) } else { all = false }
            }
            // (Never seen over its document; nor drawn again while Margin is the active app: AppKit can still be about to
            // put it in front, its place read just before.)
            let below = under || mayOrder || at.flatMap { a in back.map { $0 > a } } == true
            let drawn = below && (mayOrder || backing.alphaValue > 0)
            if !drawn { all = false }
            if backing.alphaValue != (drawn ? 1 : 0) { backing.alphaValue = drawn ? 1 : 0 }
        }
        return all
    }

    func update(_ windows: [Int: pid_t]) {
        documents = windows
        for n in panels.keys where documents[n] == nil { panels.removeValue(forKey: n)?.close() }
    }

    // Each backing kept at its document's frame (the window server's coordinates). Movement follows
    // the frames Margin's window already reads.
    func sync(frames: [Int: CGRect]) {
        for (n, backing) in panels {
            guard let bounds = frames[n], !bounds.isEmpty else { continue }
            let frame = ScreenGeometry.appKitRect(bounds)
            if backing.frame != frame { backing.setFrame(frame, display: false) }
        }
    }

    // On screen, each document under Margin's `panel` with its own backing behind it.
    func ready(under panel: Int) -> Bool {
        guard !harness, let stack = stack(), let front = stack.index[panel] else { return false }
        for n in documents.keys {
            guard stack.bounds[n] != nil, let at = stack.index[n], let backing = panels[n], backing.alphaValue > 0,
                  let back = stack.index[backing.windowNumber], front < at, at < back else { return false }
        }
        // On-screen membership alone can include a completely occluded window.
        // For one utility, the centre must lead to that actual document below
        // our interface. Cut panes may legitimately overlap each other's centres.
        if documents.count == 1, let n = documents.keys.first, let bounds = stack.bounds[n] {
            let frame = ScreenGeometry.appKitRect(bounds)
            let centre = CGPoint(x: frame.midX, y: frame.midY)
            return NSWindow.windowNumber(at: centre, belowWindowWithWindowNumber: panel) == n
        }
        return true
    }

    // Out of sight while Margin's Space isn't the current one: nothing of Margin's is on the
    // person's Desktop. Ordered out, not only see-through: with a window of Margin's still there macOS doesn't change
    // Space as the person brings Margin to the front (the real Mac, 2026-12-22). `show` orders it in again once the app
    // shown is the active one.
    func suspend() {
        for backing in panels.values where backing.isVisible {
            backing.alphaValue = 0
            backing.orderOut(nil)
        }
    }

    func close() {
        for backing in panels.values {
            backing.orderOut(nil)
            backing.close()
        }
        panels.removeAll()
    }
}
