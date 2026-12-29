// Margin's own prompt on ⌘Q (asked 2026-11-07, after Arc's: "Are you sure you want to quit? … Always quit, Cancel,
// Quit"; for Margin as the app since 2026-11-17: ShellQuit.swift says when it comes up and what each choice does).
// Shown centred on Margin's window, above whatever is hosted there: a panel above normal and floating windows (a
// hosted full-screen member, a window-mode app's window, Margin's own window in front of them), joining the Space that's
// current (Margin's full-screen one) without changing it, never in the window cycle. It
// takes the keys without activating Margin, so a hosted app in front stays the active app.
//
// Return (or ⌘Q again) quits, Escape cancels, "Always quit" quits and stops asking. Clicking anywhere else cancels
// (it loses the keys; and, should it never have got them, any press outside it is heard by its own monitors, which
// need no permission): it's never left up. Its look follows the Mac's light or dark appearance (nothing forced:
// QuitPromptStyle).
// With apps hosted it lists them (since 2026-12-18): a box each, its icon and name, "Opened by you" on one the person
// opened, a box above them for all or none, and under them what happens to the unchecked and the checked (the core's
// words, changing with the boxes). Tab moves between the boxes and Space turns one; a click anywhere on a row does too.
// Past six apps the list scrolls. Never a tab's title or address: those are counted (QuitSummary).
//
// In the tests (`harness`) it's never ordered in and never takes the keys (a panel like this would take them from the
// person's own front app): only its state and its buttons are there.
// A theme that says how Margin's windows look (OwnLook.swift) has it in its own colours, corners, edges and type, with a
// title bar where its windows have one; else the look below.

import AppKit
import UniformTypeIdentifiers

// Quit, Always quit, Cancel (its own key or button, or a press in one of Margin's windows: the keys go back where they
// were), or `left`: cancelled because something else took the keys or the front (a press in another app's window, another
// app in front, the prompt's key taken). Nothing is given back then: whatever took the keys has them, and giving them to
// the hosted app activated it, which brought Margin's Space back over the Space the person had swiped to (2026-11-25).
enum QuitChoice: Equatable { case quit, always, cancel, left }

// The prompt's colours, each for light and dark, resolved by the appearance it's drawn in.
enum QuitPromptStyle {
    static func dynamic(light: NSColor, dark: NSColor) -> NSColor {
        NSColor(name: nil) { $0.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? dark : light }
    }
    static let card = dynamic(light: NSColor(calibratedWhite: 0.98, alpha: 0.98), dark: NSColor(calibratedWhite: 0.11, alpha: 0.97))
    static let border = dynamic(light: NSColor(calibratedWhite: 0, alpha: 0.14), dark: NSColor(calibratedWhite: 1, alpha: 0.10))
    static let plainButton = dynamic(light: NSColor(calibratedWhite: 0, alpha: 0.07), dark: NSColor(calibratedWhite: 1, alpha: 0.10))
    static let badgeStroke = dynamic(light: NSColor(calibratedWhite: 0, alpha: 0.20), dark: NSColor(calibratedWhite: 1, alpha: 0.14))
    static let destructiveButton = NSColor(calibratedRed: 0.82, green: 0.18, blue: 0.16, alpha: 1)
    static let listGround = dynamic(light: NSColor(calibratedWhite: 0, alpha: 0.04), dark: NSColor(calibratedWhite: 1, alpha: 0.05))

    // A colour as it's drawn in light or dark (the tests read it).
    static func resolved(_ color: NSColor, dark: Bool) -> NSColor {
        var out = color
        NSAppearance(named: dark ? .darkAqua : .aqua)?.performAsCurrentDrawingAppearance {
            out = color.usingColorSpace(.deviceRGB) ?? color
        }
        return out
    }
}

final class QuitPrompt: NSPanel {
    var onChoice: ((QuitChoice) -> Void)?
    private var chosen = false
    private let harness: Bool
    private(set) var isUp = false

    static let width: CGFloat = 460
    static let level = NSWindow.Level.modalPanel
    static let behavior: NSWindow.CollectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary, .ignoresCycle]

    /// What a key does while it's up (nil: nothing). Return quits, Escape cancels, ⌘Q quits.
    static func choice(keyCode: UInt16, command: Bool, q: UInt16 = KeyboardLetters.keyCode("KeyQ", us: 12)) -> QuitChoice? {
        switch keyCode {
        case 36, 76: return .quit // Return, Enter
        case 53: return .cancel // Escape
        case q where command: return .quit // ⌘Q again
        default: return nil
        }
    }

    init(note: String, tabs: Int = 0, apps: [QuitAppRow] = [], look: OwnLook? = nil, harness: Bool = false) {
        self.harness = harness
        let view = QuitPromptView(note: note, tabs: tabs, apps: apps, look: look)
        super.init(contentRect: NSRect(origin: harness ? CGPoint(x: -30000, y: -30000) : .zero, size: view.frame.size), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
        isOpaque = false
        backgroundColor = .clear
        hasShadow = true
        level = Self.level
        animationBehavior = .none
        hidesOnDeactivate = false
        isReleasedWhenClosed = false
        collectionBehavior = Self.behavior
        isExcludedFromWindowsMenu = true
        appearance = look?.appearance
        view.pick = { [weak self] choice in self?.choose(choice) }
        contentView = view
    }

    var view: QuitPromptView? { contentView as? QuitPromptView }
    // The listed apps with their boxes as they are now.
    var apps: [QuitAppRow] { view?.apps ?? [] }

    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }

    /// Where it goes over a window (`window`: top-left origin, the window server's bounds): centred, a little above the middle.
    static func frame(over window: CGRect, size: CGSize) -> CGRect {
        CGRect(x: (window.midX - size.width / 2).rounded(), y: (window.midY - size.height / 2 - 40).rounded(), width: size.width, height: size.height)
    }

    /// Shown centred on a window (`window`: top-left origin, the window server's bounds), with the keys.
    func show(over window: CGRect) {
        isUp = true
        guard !harness else { return } // (a test's: never on screen, never with the keys)
        setFrame(ScreenGeometry.appKitRect(Self.frame(over: window, size: frame.size)), display: true)
        makeKeyAndOrderFront(nil)
        watchPresses()
    }

    func choose(_ choice: QuitChoice) {
        guard !chosen else { return }
        chosen = true
        takeDown()
        onChoice?(choice)
    }

    /// Taken down with no choice (Margin quits some other way).
    func dismiss() {
        chosen = true
        takeDown()
    }

    private func takeDown() {
        isUp = false
        for monitor in monitors { NSEvent.removeMonitor(monitor) }
        monitors = []
        if !harness { orderOut(nil) }
    }

    // A press anywhere but on the prompt while it's up: cancelled (another app's window: the global monitor; one of
    // Margin's own: the local one). Losing the keys does the same; this holds when it never had them.
    private var monitors: [Any] = []
    private func watchPresses() {
        let presses: NSEvent.EventTypeMask = [.leftMouseDown, .rightMouseDown, .otherMouseDown]
        if let global = NSEvent.addGlobalMonitorForEvents(matching: presses, handler: { [weak self] _ in MainActor.assumeIsolated { self?.choose(.left) } }) {
            monitors.append(global)
        }
        if let local = NSEvent.addLocalMonitorForEvents(matching: presses, handler: { [weak self] event in
            if let self, event.window !== self { self.choose(.cancel) }
            return event
        }) {
            monitors.append(local)
        }
    }

    override func keyDown(with event: NSEvent) {
        if let c = Self.choice(keyCode: event.keyCode, command: event.modifierFlags.contains(.command)) { choose(c) } else { super.keyDown(with: event) }
    }

    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        if let c = Self.choice(keyCode: event.keyCode, command: event.modifierFlags.contains(.command)) { choose(c); return true }
        return super.performKeyEquivalent(with: event)
    }

    override func cancelOperation(_ sender: Any?) { choose(.cancel) }

    // Its keys taken (another app's window, or Margin's own, a press there already chose): cancelled, never left up.
    override func resignKey() {
        super.resignKey()
        if !chosen { choose(.left) }
    }
}

// The prompt's look: a rounded card (light or dark, as the Mac is), Margin's icon, the question, what quitting closes,
// the apps listed when there are any, and three buttons (as Arc's). Its height follows the note's lines and the list.
final class QuitPromptView: NSView {
    var pick: (QuitChoice) -> Void = { _ in }
    private(set) var buttons: [PromptButton] = []
    let title: NSTextField
    let note: NSTextField
    private(set) var apps: [QuitAppRow]
    private(set) var checks: [QuitCheck] = [] // a box per listed app, in the list's order
    private(set) var all: QuitCheck? // the box over the list: all or none
    private(set) var footer: NSTextField?
    private(set) var list: NSScrollView?
    private let tabs: Int
    let look: OwnLook?

    static let question = "Are you sure you want to quit Margin?"
    static let listTitle = "Quit with Margin"
    static let personTag = "Opened by you"
    static let rowHeight: CGFloat = 30
    static let rowsShown = 6 // past it, the list scrolls
    static let barTitle = "Quit Margin"
    static let barHeight: CGFloat = 24

    init(note text: String, tabs: Int = 0, apps: [QuitAppRow] = [], look: OwnLook? = nil) {
        self.apps = apps
        self.tabs = tabs
        self.look = look
        func font(_ size: CGFloat, _ weight: NSFont.Weight = .regular) -> NSFont { look?.font(size, weight) ?? .systemFont(ofSize: size, weight: weight) }
        let ink = look?["ink"] ?? .labelColor, muted = look?["muted"] ?? .secondaryLabelColor
        let bar = look?.hasBar == true ? Self.barHeight : 0
        let width = QuitPrompt.width, inset: CGFloat = 28, inner = width - inset * 2
        title = NSTextField(labelWithString: Self.question)
        note = NSTextField(wrappingLabelWithString: text)
        note.font = font(13)
        note.textColor = muted
        note.isSelectable = false
        note.maximumNumberOfLines = 4
        note.preferredMaxLayoutWidth = inner
        let noteHeight = text.isEmpty ? 0 : max(18, ceil(note.sizeThatFits(NSSize(width: inner, height: 200)).height))
        // The footer's height: its longest words' (two lines at most), so the card never changes size as boxes turn.
        let footerField = NSTextField(wrappingLabelWithString: "")
        footerField.font = font(12)
        footerField.textColor = muted
        footerField.isSelectable = false
        footerField.maximumNumberOfLines = 2
        footerField.preferredMaxLayoutWidth = inner
        let longest = QuitAppRow.words(tabs: 0, rows: [QuitAppRow.placeholder(checked: true), QuitAppRow.placeholder(checked: false)]).footer
        footerField.stringValue = longest
        let footerHeight = apps.isEmpty ? 0 : max(16, ceil(footerField.sizeThatFits(NSSize(width: inner, height: 100)).height))
        let shown = min(apps.count, Self.rowsShown)
        let listHeight = apps.isEmpty ? 0 : CGFloat(shown) * Self.rowHeight + 8
        let headerHeight: CGFloat = apps.isEmpty ? 0 : 24
        // From the bottom: the buttons, the footer, the list and its header, the note, the question, the icon.
        let buttonY: CGFloat = 24, buttonHeight: CGFloat = look?.stands == true ? 28 : 36
        let footerY = buttonY + buttonHeight + (apps.isEmpty ? 0 : 20)
        let listY = footerY + footerHeight + (apps.isEmpty ? 0 : 8)
        let headerY = listY + listHeight + (apps.isEmpty ? 0 : 6)
        let noteY = apps.isEmpty ? buttonY + buttonHeight + 26 : headerY + headerHeight + (noteHeight == 0 ? 10 : 14)
        let titleY = noteY + noteHeight + (noteHeight == 0 ? 0 : 6)
        let iconY = titleY + 28 + 22
        super.init(frame: NSRect(x: 0, y: 0, width: width, height: iconY + 48 + inset + bar))

        let icon = NSImageView(image: NSApplication.shared.applicationIconImage ?? NSImage())
        icon.frame = NSRect(x: inset, y: iconY, width: 48, height: 48)
        addSubview(icon)

        // (As large as it fits: a type as wide as a terminal's was cut at the edge.)
        var titleSize: CGFloat = bar > 0 ? 16 : 20
        repeat { title.font = font(titleSize, .semibold); titleSize -= 1 } while title.intrinsicContentSize.width > inner && titleSize >= 12
        title.textColor = ink
        title.frame = NSRect(x: inset, y: titleY, width: inner, height: 28)
        addSubview(title)

        note.frame = NSRect(x: inset, y: noteY, width: inner, height: noteHeight)
        note.isHidden = text.isEmpty
        addSubview(note)

        if !apps.isEmpty {
            // The header: the box for all or none and the list's title, the count checked on the right.
            let all = QuitCheck(title: Self.listTitle, look: look) { [weak self] in self?.turnAll() }
            all.allowsMixedState = true
            all.font = font(13, .semibold)
            all.frame = NSRect(x: inset + 8, y: headerY, width: inner - 90, height: headerHeight)
            addSubview(all)
            self.all = all

            let scroll = NSScrollView(frame: NSRect(x: inset, y: listY, width: inner, height: listHeight))
            scroll.drawsBackground = false
            scroll.hasVerticalScroller = apps.count > Self.rowsShown
            scroll.autohidesScrollers = true
            scroll.borderType = .noBorder
            scroll.scrollerStyle = .overlay
            let rowsView = QuitListDocument(frame: NSRect(x: 0, y: 0, width: inner, height: CGFloat(apps.count) * Self.rowHeight + 8))
            for (i, row) in apps.enumerated() {
                let y = 4 + CGFloat(i) * Self.rowHeight
                let rowView = QuitAppRowView(frame: NSRect(x: 0, y: y, width: inner, height: Self.rowHeight), row: row, look: look) { [weak self] in self?.turn(i) }
                rowsView.addSubview(rowView)
                checks.append(rowView.check)
            }
            scroll.documentView = rowsView
            scroll.contentView.scroll(to: .zero)
            addSubview(scroll)
            list = scroll

            footerField.frame = NSRect(x: inset, y: footerY, width: inner, height: footerHeight)
            addSubview(footerField)
            footer = footerField
            // (Tab: the header's box, then each app's, in the list's order.)
            all.nextKeyView = checks.first
            for (a, b) in zip(checks, checks.dropFirst()) { a.nextKeyView = b }
            refresh()
        }

        let always = PromptButton(title: "Always quit", badge: nil, style: .plain, look: look) { [weak self] in self?.pick(.always) }
        let cancel = PromptButton(title: "Cancel", badge: "esc", style: .plain, look: look) { [weak self] in self?.pick(.cancel) }
        let quit = PromptButton(title: "Quit", badge: "↩", style: .destructive, look: look) { [weak self] in self?.pick(.quit) }
        always.frame = NSRect(x: inset, y: buttonY, width: always.fittingWidth, height: buttonHeight)
        quit.frame = NSRect(x: width - inset - quit.fittingWidth, y: buttonY, width: quit.fittingWidth, height: buttonHeight)
        cancel.frame = NSRect(x: quit.frame.minX - 10 - cancel.fittingWidth, y: buttonY, width: cancel.fittingWidth, height: buttonHeight)
        for b in [always, cancel, quit] { addSubview(b) }
        buttons = [always, cancel, quit]
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override var isOpaque: Bool { false }

    /// One app's box turned (a click on its row or its box, Space on it).
    func turn(_ index: Int) {
        guard apps.indices.contains(index) else { return }
        apps[index].checked.toggle()
        refresh()
    }

    /// The header's box: every app checked, unless every one is already (then none).
    func turnAll() {
        let every = apps.allSatisfy(\.checked)
        for i in apps.indices { apps[i].checked = !every }
        refresh()
    }

    // The boxes, the header's and the footer's words as the apps are now.
    private func refresh() {
        for (i, check) in checks.enumerated() where apps.indices.contains(i) { check.state = apps[i].checked ? .on : .off }
        let checked = apps.filter(\.checked).count
        all?.state = checked == 0 ? .off : checked == apps.count ? .on : .mixed
        all?.setAccessibilityValueDescription("\(checked) of \(apps.count) checked")
        footer?.stringValue = QuitAppRow.words(tabs: tabs, rows: apps).footer
    }

    // The card, in the colours of the appearance it's drawn in (the Mac's: nothing sets one here); the list on a
    // rounded ground of its own.
    override func draw(_ dirtyRect: NSRect) {
        if let look { return draw(in: look) }
        let card = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: 18, yRadius: 18)
        QuitPromptStyle.card.setFill()
        card.fill()
        QuitPromptStyle.border.setStroke()
        card.lineWidth = 1
        card.stroke()
        if let list {
            QuitPromptStyle.listGround.setFill()
            NSBezierPath(roundedRect: list.frame, xRadius: 10, yRadius: 10).fill()
        }
    }

    // The same in the theme's look: its ground and edge, its title bar, the list on its raised (or sunken) surface.
    private func draw(in look: OwnLook) {
        look.box(bounds, radius: look.r, ground: look["paper"], line: look["rim"], width: look.rim)
        let ends = look.bar(effectiveAppearance)
        if ends.count == 2, let ink = look.color("onBar") {
            let bar = NSRect(x: 3, y: bounds.height - 3 - Self.barHeight, width: bounds.width - 6, height: Self.barHeight)
            let r = max(0, look.r - 3)
            NSGradient(starting: ends[0], ending: ends[1])?.draw(in: NSBezierPath(roundedRect: bar, xRadius: r, yRadius: r), angle: 0)
            let words: [NSAttributedString.Key: Any] = [.font: look.font(13, .bold), .foregroundColor: ink]
            let high = (Self.barTitle as NSString).size(withAttributes: words).height
            (Self.barTitle as NSString).draw(at: NSPoint(x: bar.minX + 8, y: bar.midY - high / 2), withAttributes: words)
        }
        if let list { look.box(list.frame, radius: min(look.r, 14), ground: look["surface"], line: look["line"], width: look.stands ? 0 : 1, sunk: true) }
    }

    override func viewDidChangeEffectiveAppearance() {
        super.viewDidChangeEffectiveAppearance()
        needsDisplay = true
        for b in buttons { b.needsDisplay = true }
        window?.invalidateShadow()
    }
}

// A box in the prompt: a checkbox that takes a click with the prompt not yet the key window (it takes the keys without
// activating Margin), its action Margin's own.
final class QuitCheck: NSButton {
    private let turned: () -> Void
    private let look: OwnLook?
    init(title: String, look: OwnLook? = nil, turned: @escaping () -> Void) {
        self.turned = turned
        self.look = look
        super.init(frame: .zero)
        setButtonType(.switch)
        self.title = title
        target = self
        action = #selector(clicked)
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }
    @objc private func clicked() { turned() }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    /// Pressed as a click would (tests).
    func press() { turned() }

    // In a theme's look: its box and tick, the title beside it.
    private var box: NSRect { NSRect(x: 2, y: (bounds.height - 15) / 2, width: 15, height: 15) }
    override func draw(_ dirtyRect: NSRect) {
        guard let look else { return super.draw(dirtyRect) }
        let on = state != .off && !look.stands
        look.box(box, radius: min(look.buttonR, 4), ground: look[on ? "key" : "surface"], line: look[on ? "key" : "muted"], width: 1.5, sunk: true)
        // (Edges that stand up are all dark in the dark: an empty box couldn't be seen.)
        if look.stands, effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua {
            look["muted"].setStroke()
            NSBezierPath(rect: box.insetBy(dx: 0.5, dy: 0.5)).stroke()
        }
        if state != .off {
            let mark = NSBezierPath(), b = box, up: CGFloat = isFlipped ? -1 : 1
            if state == .mixed {
                mark.move(to: NSPoint(x: b.minX + 4, y: b.midY)); mark.line(to: NSPoint(x: b.maxX - 4, y: b.midY))
            } else {
                mark.move(to: NSPoint(x: b.minX + 3.5, y: b.midY)); mark.line(to: NSPoint(x: b.minX + 6.5, y: b.midY - 3 * up)); mark.line(to: NSPoint(x: b.maxX - 3.5, y: b.midY + 3.5 * up))
            }
            mark.lineWidth = 2
            look[on ? "onKey" : "ink"].setStroke()
            mark.stroke()
        }
        guard !title.isEmpty else { return }
        let words: [NSAttributedString.Key: Any] = [.font: font ?? look.font(13), .foregroundColor: look["ink"]]
        (title as NSString).draw(at: NSPoint(x: box.maxX + 7, y: (bounds.height - (title as NSString).size(withAttributes: words).height) / 2), withAttributes: words)
    }
    override func drawFocusRingMask() { if look == nil { super.drawFocusRingMask() } else { box.fill() } }
    override var focusRingMaskBounds: NSRect { look == nil ? super.focusRingMaskBounds : box }
}

// The list's rows, top first.
final class QuitListDocument: NSView {
    override var isFlipped: Bool { true }
}

// One app's row: its box, its icon, its name, and "Opened by you" on one the person opened. A click anywhere on it turns
// its box.
final class QuitAppRowView: NSView {
    let check: QuitCheck
    private let turned: () -> Void

    init(frame: NSRect, row: QuitAppRow, look: OwnLook? = nil, turned: @escaping () -> Void) {
        self.turned = turned
        check = QuitCheck(title: "", look: look, turned: turned)
        super.init(frame: frame)
        let h = frame.height
        check.setAccessibilityLabel(row.byMargin ? row.name : "\(row.name), \(QuitPromptView.personTag)")
        check.frame = NSRect(x: 8, y: (h - 20) / 2, width: 20, height: 20)
        addSubview(check)
        let icon = NSImageView(image: row.icon ?? NSWorkspace.shared.icon(for: .applicationBundle))
        icon.imageScaling = .scaleProportionallyUpOrDown
        icon.frame = NSRect(x: 34, y: (h - 20) / 2, width: 20, height: 20)
        icon.setAccessibilityElement(false)
        addSubview(icon)
        var tagWidth: CGFloat = 0
        if !row.byMargin {
            let tag = NSTextField(labelWithString: QuitPromptView.personTag)
            tag.font = look?.font(11) ?? .systemFont(ofSize: 11)
            tag.textColor = look?["muted"] ?? .tertiaryLabelColor
            tag.alignment = .right
            tagWidth = ceil(tag.intrinsicContentSize.width) + 4 // (a theme's own font can be drawn a little past its width: cut)
            tag.frame = NSRect(x: frame.width - 12 - tagWidth, y: (h - 15) / 2, width: tagWidth, height: 15)
            tag.setAccessibilityElement(false)
            addSubview(tag)
        }
        let name = NSTextField(labelWithString: row.name)
        name.font = look?.font(13) ?? .systemFont(ofSize: 13)
        name.textColor = look?["ink"] ?? .labelColor
        name.lineBreakMode = .byTruncatingTail
        name.frame = NSRect(x: 62, y: (h - 17) / 2, width: frame.width - 62 - 12 - (tagWidth > 0 ? tagWidth + 8 : 0), height: 17)
        name.setAccessibilityElement(false)
        addSubview(name)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override var isFlipped: Bool { true }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func hitTest(_ point: NSPoint) -> NSView? {
        // (The box takes its own clicks; anywhere else on the row is the row's.)
        let hit = super.hitTest(point)
        return hit === check || hit == nil ? hit : self
    }
    override func mouseUp(with event: NSEvent) {
        if bounds.contains(convert(event.locationInWindow, from: nil)) { turned() }
    }
    override func mouseDown(with event: NSEvent) {}
}

// One of the prompt's buttons: a rounded pill, its title and a key badge, pressed on mouse up inside.
final class PromptButton: NSView {
    enum Style { case plain, destructive }
    let title: String
    private let badge: String?
    private let style: Style
    private let look: OwnLook?
    private let action: () -> Void
    private var pressed = false { didSet { needsDisplay = true } }
    private var hovered = false { didSet { needsDisplay = true } }

    init(title: String, badge: String?, style: Style, look: OwnLook? = nil, action: @escaping () -> Void) {
        self.title = title
        self.badge = badge
        self.style = style
        self.look = look
        self.action = action
        super.init(frame: .zero)
        addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseEnteredAndExited, .activeAlways, .inVisibleRect], owner: self))
        setAccessibilityRole(.button)
        setAccessibilityLabel(title)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    // (On the red button: white in light and dark. On a plain one: the label's own colour.)
    private var textColor: NSColor { look?[style == .destructive ? "onMain" : "onButton"] ?? (style == .destructive ? .white : .labelColor) }
    private var titleAttrs: [NSAttributedString.Key: Any] {
        [.font: look.map { $0.font($0.stands ? 13 : 14, style == .destructive && $0.stands ? .bold : .medium) } ?? .systemFont(ofSize: 14, weight: .medium), .foregroundColor: textColor]
    }
    private var badgeAttrs: [NSAttributedString.Key: Any] {
        look.map { [.font: $0.font(10, .semibold), .foregroundColor: textColor] } ?? [.font: NSFont.systemFont(ofSize: 10, weight: .semibold), .foregroundColor: style == .destructive ? NSColor(calibratedWhite: 1, alpha: 0.85) : NSColor.secondaryLabelColor]
    }

    var fittingWidth: CGFloat {
        let t = (title as NSString).size(withAttributes: titleAttrs).width
        let b = badge.map { ($0 as NSString).size(withAttributes: badgeAttrs).width + 16 } ?? 0
        return ceil(t + 36 + (badge == nil ? 0 : b + 8))
    }

    override func draw(_ dirtyRect: NSRect) {
        let base: NSColor = style == .destructive ? QuitPromptStyle.destructiveButton : QuitPromptStyle.plainButton
        let fill = pressed ? base.blended(withFraction: 0.2, of: .black) ?? base : hovered ? base.blended(withFraction: 0.12, of: style == .destructive ? .white : .labelColor) ?? base : base
        if let look {
            // (The main one of a theme whose edges stand up: a dark line round it, as its default button.)
            let main = style == .destructive, frame = main && look.stands ? bounds.insetBy(dx: 1, dy: 1) : bounds
            if frame != bounds { NSColor.black.setFill(); bounds.fill() }
            let ground = look[main ? "main" : "button"], lit = look.stands || !(hovered || pressed) ? ground : ground.blended(withFraction: pressed ? 0.16 : 0.08, of: textColor) ?? ground
            look.box(frame, radius: look.buttonR, ground: lit, line: look["buttonRim"], width: look.buttonRim, sunk: pressed)
        } else {
            fill.setFill()
            NSBezierPath(roundedRect: bounds, xRadius: 9, yRadius: 9).fill()
        }
        let t = (title as NSString).size(withAttributes: titleAttrs)
        var x: CGFloat = 18
        (title as NSString).draw(at: NSPoint(x: x, y: (bounds.height - t.height) / 2), withAttributes: titleAttrs)
        x += t.width + 8
        if let badge {
            let b = (badge as NSString).size(withAttributes: badgeAttrs)
            let pill = NSRect(x: x, y: (bounds.height - 18) / 2, width: b.width + 12, height: 18)
            (look.map { _ in textColor.withAlphaComponent(0.4) } ?? (style == .destructive ? NSColor(calibratedWhite: 1, alpha: 0.30) : QuitPromptStyle.badgeStroke)).setStroke()
            let corner = look.map { min($0.buttonR, 5) } ?? 5, path = NSBezierPath(roundedRect: pill, xRadius: corner, yRadius: corner)
            path.lineWidth = 1
            path.stroke()
            (badge as NSString).draw(at: NSPoint(x: pill.minX + 6, y: pill.midY - b.height / 2), withAttributes: badgeAttrs)
        }
    }

    override func mouseEntered(with event: NSEvent) { hovered = true }
    override func mouseExited(with event: NSEvent) { hovered = false; pressed = false }
    override func mouseDown(with event: NSEvent) { pressed = true }
    override func mouseUp(with event: NSEvent) {
        let inside = bounds.contains(convert(event.locationInWindow, from: nil))
        pressed = false
        if inside { action() }
    }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    /// Pressed as a click would (tests, accessibility).
    func press() { action() }
    override func accessibilityPerformPress() -> Bool { action(); return true }
}
