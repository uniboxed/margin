// Opened straight from its download (in the disk image, or where a browser put it), before anything else of Margin's
// starts: the disk image's own window once more (scripts/disk-picture.ts), and here the app's icon can really be dragged
// onto the folder. Margin then moves itself (UpdatePlace.swift) and starts from Applications. From anywhere else it can't be
// updated, and macOS forgets a permission given to a copy that's gone with the image.
//
// The button does the same for the keyboard and VoiceOver. Not Now starts Margin where it is, and isn't asked again for
// that version (Settings has it: ShellUpdates.swift "update-place"). Closing the window quits Margin: nothing was begun.

import AppKit

final class MoveIn: NSObject, NSWindowDelegate {
    private let window: NSWindow
    let view: MoveInView
    private let closed: () -> Void
    private var over = false
    // (Among the app's own files, beside its pages: scripts/build.ts APP_FILES.)
    static var picture: URL { OverlayPages.appRoot.appendingPathComponent("move-in.webp") }

    // `move`: off the main thread. `moved`: where it is now. `stays`: Not Now. `closed`: the window closed by the person.
    init(move: @escaping () throws -> URL = { try UpdatePlace.move() }, picture: URL = MoveIn.picture, moved: @escaping (URL) -> Void, stays: @escaping () -> Void, closed: @escaping () -> Void) {
        let ground = NSImage(contentsOf: picture)
        if ground == nil { Diagnostics.warn("no picture for the window that moves Margin in: \(picture.path)") }
        view = MoveInView(picture: ground)
        window = NSWindow(contentRect: NSRect(origin: .zero, size: MoveInView.size), styleMask: [.titled, .closable, .fullSizeContentView], backing: .buffered, defer: false)
        self.closed = closed
        super.init()
        window.title = "Move Margin to Applications"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.isReleasedWhenClosed = false
        window.isMovableByWindowBackground = true
        window.appearance = NSAppearance(named: .aqua) // (the page is paper in the dark too)
        window.contentView = view
        window.delegate = self
        window.center()
        view.onMove = { [weak self] in self?.goes(move, moved) }
        view.onStay = { [weak self] in self?.ends(stays) }
    }

    func show() {
        if NSApp.activationPolicy() != .regular { NSApp.setActivationPolicy(.regular) }
        NSApp.activate()
        window.makeKeyAndOrderFront(nil)
        window.orderFrontRegardless() // (macOS may leave the Finder the front app: this was under the disk image's own window then)
        view.nudges()
    }

    private func ends(_ then: @escaping () -> Void) {
        guard !over else { return }
        over = true
        window.orderOut(nil)
        then()
    }

    private func goes(_ move: @escaping () throws -> URL, _ moved: @escaping (URL) -> Void) {
        Task { [weak self] in
            // (As long as the icon takes to go into the folder, even where the copy is there at once.)
            async let shown: Void? = try? await Task.sleep(for: .seconds(0.45))
            let result = await Task.detached(priority: .userInitiated) { Result { try move() } }.value
            _ = await shown
            guard let self else { return }
            switch result {
            case .success(let there): ends { moved(there) }
            case .failure(let error):
                Diagnostics.warn("Margin couldn't be moved to Applications: \(error)")
                if case UpdatePlace.MoveFailure.taken = error { view.comesBack(MoveInView.taken) } else { view.comesBack(MoveInView.failed) }
            }
        }
    }

    // (Not while it's being copied.)
    func windowShouldClose(_ sender: NSWindow) -> Bool { !view.going }
    func windowWillClose(_ notification: Notification) { ends(closed) }
}

final class MoveInView: NSView {
    // (As the picture has them: scripts/disk-picture.ts DISK, tests/disk-image.test.ts.)
    static let size = NSSize(width: 720, height: 440)
    static let places = (app: CGPoint(x: 116, y: 160), folder: CGPoint(x: 468, y: 200))
    static let line = "Drag Margin onto the folder. It opens from there by itself."
    static let moving = "Moving in…"
    // (The words Settings has for the same: app/shared/ui/updates.ts.)
    static let taken = "Another Margin is open in Applications. Quit that one, then try again."
    static let failed = "Margin couldn’t move itself. Quit it, then drag it to Applications in the Finder."

    var onMove: () -> Void = {}, onStay: () -> Void = {}
    private(set) var going = false
    let app = NSImageView(), folder = NSImageView(), says = NSTextField(wrappingLabelWithString: MoveInView.line)
    let moves = NSButton(title: "Move to Applications", target: nil, action: nil), stays = NSButton(title: "Not Now", target: nil, action: nil)
    private var held: CGPoint? // from the icon's middle to where it was taken
    private var touched = false
    var still: Bool { NSWorkspace.shared.accessibilityDisplayShouldReduceMotion }

    override var isFlipped: Bool { true }

    init(picture: NSImage?) {
        super.init(frame: NSRect(origin: .zero, size: Self.size))
        wantsLayer = true
        let ground = NSImageView(frame: bounds)
        ground.image = picture
        ground.imageScaling = .scaleAxesIndependently
        ground.setAccessibilityElement(false)
        addSubview(ground)
        for (icon, file) in [(folder, "/Applications"), (app, Bundle.main.bundlePath)] {
            let image = NSWorkspace.shared.icon(forFile: file)
            image.size = NSSize(width: 128, height: 128)
            icon.image = image
            icon.imageScaling = .scaleProportionallyUpOrDown
            icon.wantsLayer = true
            icon.setAccessibilityElement(false) // (the button says it)
        }
        let names = [("Margin", Self.places.app), ("Applications", Self.places.folder)].map { text, at in
            let name = NSTextField(labelWithString: text)
            name.font = .systemFont(ofSize: 13)
            name.textColor = .black
            name.alignment = .center
            name.frame = NSRect(x: at.x - 90, y: at.y + 75, width: 180, height: 18)
            name.setAccessibilityElement(false)
            return name
        }
        says.font = .systemFont(ofSize: 13.5, weight: .medium)
        says.textColor = NSColor(srgbRed: 0x4a / 255, green: 0x57 / 255, blue: 0x80 / 255, alpha: 1)
        says.alignment = .center
        says.frame = NSRect(x: 252, y: 312, width: 436, height: 38)
        for (button, action) in [(stays, #selector(stay)), (moves, #selector(move))] {
            button.target = self
            button.action = action
            button.bezelStyle = .rounded
            button.controlSize = .large
            button.sizeToFit()
        }
        moves.keyEquivalent = "\r"
        stays.keyEquivalent = "\u{1b}"
        let wide = stays.frame.width + 10 + moves.frame.width
        stays.setFrameOrigin(NSPoint(x: 470 - wide / 2, y: 364))
        moves.setFrameOrigin(NSPoint(x: 470 - wide / 2 + stays.frame.width + 10, y: 364))
        for part in names + [says, stays, moves, folder, app] { addSubview(part) }
        for (icon, at) in [(folder, Self.places.folder), (app, Self.places.app)] { icon.frame = Self.box(at) }
    }
    required init?(coder: NSCoder) { nil }

    static func box(_ middle: CGPoint) -> NSRect { NSRect(x: middle.x - 64, y: middle.y - 64, width: 128, height: 128) }
    /// Whether an icon let go of there lands in the folder: its middle over the folder, or nearly.
    static func lands(_ middle: CGPoint) -> Bool { hypot(middle.x - places.folder.x, middle.y - places.folder.y) < 84 }
    private var middle: CGPoint { CGPoint(x: app.frame.midX, y: app.frame.midY) }

    // ---- the icon in the hand ----

    // (The icon's own clicks come here, for the whole way it's dragged: an image view moves the window otherwise.)
    override func hitTest(_ point: NSPoint) -> NSView? {
        let at = superview.map { convert(point, from: $0) } ?? point
        return !going && app.frame.insetBy(dx: 8, dy: 8).contains(at) ? self : super.hitTest(point)
    }
    override var mouseDownCanMoveWindow: Bool { false }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func resetCursorRects() { if !going { addCursorRect(app.frame.insetBy(dx: 8, dy: 8), cursor: .openHand) } }

    override func mouseDown(with event: NSEvent) { takes(convert(event.locationInWindow, from: nil)) }
    override func mouseDragged(with event: NSEvent) { drags(convert(event.locationInWindow, from: nil)) }
    override func mouseUp(with event: NSEvent) { lets() }

    func takes(_ at: CGPoint) {
        guard !going, app.frame.contains(at) else { return }
        touched = true
        app.layer?.removeAllAnimations()
        held = CGPoint(x: at.x - middle.x, y: at.y - middle.y)
        NSCursor.closedHand.push()
    }
    func drags(_ at: CGPoint) {
        guard let held else { return }
        let to = CGPoint(x: min(max(at.x - held.x, 20), Self.size.width - 20), y: min(max(at.y - held.y, 20), Self.size.height - 20))
        app.frame = Self.box(to)
        open(Self.lands(to))
    }
    func lets() {
        guard held != nil else { return }
        held = nil
        NSCursor.pop()
        if Self.lands(middle) { move() } else { back() }
    }

    // The folder grows a little under the icon: let go of here, it goes in.
    private var opened = false
    private func open(_ yes: Bool) {
        guard yes != opened else { return }
        opened = yes
        slides(0.16) { self.folder.animator().frame = Self.box(Self.places.folder).insetBy(dx: yes ? -7 : 0, dy: yes ? -7 : 0) }
    }
    private func back() {
        open(false)
        slides(0.32) { self.app.animator().frame = Self.box(Self.places.app) }
        window?.invalidateCursorRects(for: self)
    }
    private func slides(_ seconds: Double, _ what: @escaping () -> Void) {
        NSAnimationContext.runAnimationGroup { context in
            context.duration = still ? 0 : seconds
            context.timingFunction = CAMediaTimingFunction(controlPoints: 0.2, 0.9, 0.3, 1)
            what()
        }
    }

    // Once, a moment after it's there: the icon leans towards the folder, as it's meant to go. Not for who asked macOS for less motion.
    func nudges() {
        guard !still else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.1) { [weak self] in
            guard let self, !touched, !going, let layer = app.layer else { return }
            let lean = CAKeyframeAnimation(keyPath: "transform.translation")
            lean.values = [CGSize.zero, CGSize(width: 24, height: -9), CGSize.zero].map { NSValue(size: $0) }
            lean.keyTimes = [0, 0.42, 1]
            lean.timingFunctions = [CAMediaTimingFunction(name: .easeInEaseOut), CAMediaTimingFunction(name: .easeInEaseOut)]
            lean.duration = 0.9
            layer.add(lean, forKey: "lean")
        }
    }

    // ---- in ----

    @objc func move() {
        guard !going else { return }
        (going, touched) = (true, true)
        tells(Self.moving)
        for button in [moves, stays] { button.isEnabled = false }
        window?.invalidateCursorRects(for: self)
        open(false)
        slides(0.4) {
            self.app.animator().frame = NSRect(x: Self.places.folder.x - 14, y: Self.places.folder.y - 8, width: 28, height: 28)
            self.app.animator().alphaValue = 0
        }
        onMove()
    }
    @objc func stay() {
        guard !going else { return }
        onStay()
    }
    /// It couldn't: the icon is back in the margin, and why is said.
    func comesBack(_ why: String) {
        going = false
        tells(why)
        for button in [moves, stays] { button.isEnabled = true }
        slides(0.32) {
            self.app.animator().frame = Self.box(Self.places.app)
            self.app.animator().alphaValue = 1
        }
        window?.invalidateCursorRects(for: self)
    }
    private func tells(_ text: String) {
        says.stringValue = text
        NSAccessibility.post(element: NSApp as Any, notification: .announcementRequested, userInfo: [.announcement: text, .priority: NSAccessibilityPriorityLevel.high.rawValue])
    }
}
