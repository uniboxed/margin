// Margin's own window (MarginWindow.swift, MarginWindowController.swift, ShellHosted.swift), part of
// tests.swift's run, with nothing on screen: the page area from the UI's layout and the window's frame
// (windowed and full screen), where the pointer passes through to the window behind, the buttons'
// place, the menu bar's items and what each does, and the stand-in source's state from a data set.
import AppKit
import QuartzCore
import Foundation

func marginWindowTests() {

    do {
        func display(_ ids: [UInt64]) -> DisplaySpaces {
            DisplaySpaces(display: "main", current: 2,
                          spaces: ids.map { ManagedSpace(id: $0, type: ManagedSpace.fullScreenType) })
        }
        var finishes = 0, reads = 0
        func done() { finishes += 1 }
        let future = ProcessInfo.processInfo.systemUptime + 2
        Shell.finishClosing([], until: future, read: { reads += 1; return nil }, then: done)
        Shell.finishClosing([4], until: future, read: { [display([2])] }, then: done)
        Shell.finishClosing([4], until: future, read: { nil }, then: done)
        Shell.finishClosing([4], until: 0, read: { [display([2, 4])] }, then: done)
        check("quit: no full-screen base, unrelated Spaces, unreadable list or deadline never hold up exit",
              finishes == 4 && reads == 0)
        Shell.finishClosing([4, 6], until: future, read: {
            reads += 1
            return [display(reads == 1 ? [2, 6] : [2])]
        }, then: done)
        check("quit: wait for the last full-screen base to leave", finishes == 4 && reads == 1)
        let limit = Date().addingTimeInterval(1)
        while finishes == 4 && Date() < limit { RunLoop.current.run(until: Date().addingTimeInterval(0.01)) }
        check("quit: finish once as soon as only unrelated Spaces remain", finishes == 5 && reads == 2)
    }

    var slides = LibraryPresentation()
    let first = slides.queue(["x": 320]), second = slides.queue(["x": 400])
    slides.ending = true
    check("Library: a paint only releases its own position", slides.accept(first) && slides.pending?.id == second)
    check("Library: the last paint completes the slide once", slides.accept(second) && slides.pending == nil && !slides.accept(second))
    slides.cancel()
    let beforeReverse = slides.queue([:])
    slides.cancel()
    let reversed = slides.queue([:])
    check("Library: no late placement after a reversal", !slides.accept(beforeReverse) && slides.accept(reversed))
    let slow = slides.queue([:]), fast = slides.queue([:])
    check("Library: an out of order paint cannot go backwards", slides.accept(fast) && !slides.accept(slow))

    // Its first entry into full screen (issue #32): asked as its page's script starts, the window is shown only once
    // its page is ready and has acknowledged the push at the final size (MarginWindowController.revealStep).
    do {
        let step = MarginWindowController.revealStep
        check("first entry: shown only once its page is ready and has asked for its hello (pushes reach it)",
              step(false, true, nil, { _ in true }) == .wait && step(true, false, nil, { _ in true }) == .wait && step(false, false, 3, { _ in true }) == .wait)
        check("first entry: ready, nothing pushed yet: a push numbered after the entry", step(true, true, nil, { _ in false }) == .probe)
        check("first entry: shown once its page said it drew that push, not before",
              step(true, true, 4, { $0 <= 3 }) == .wait && step(true, true, 4, { $0 <= 4 }) == .show && step(true, true, 4, { $0 <= 9 }) == .show)
        check("first entry: no numbered push to wait for: shown at once", step(true, true, 0, { _ in false }) == .show)
    }

    // The page's plain pushes are the core's (page/push.rs): the bytes the Swift wrote before, numbers as Swift's
    // `\(Double)` writes them (whole ones with .0, the shortest digits, the exponent form from 1e16 and below 1e-4).
    do {
        let old = { (x: Double, y: Double) in #"{"type":"pointer","x":\#(x),"y":\#(y)}"# }
        let values: [Double] = [0, 12, 12.5, -3.25, 0.1, 1.0 / 3.0, 1e-5, 1.5e-7, 9007199254740992, 1e16, 1234.5678]
        let same = values.allSatisfy { v in PageCore.pushMessage(.pointer, x: v, y: -v) == old(v, -v) }
        check("page pushes: the pointer's bytes as the Swift wrote them", same, values.map { PageCore.pushMessage(.pointer, x: $0, y: -$0) + " vs " + old($0, -$0) }.joined(separator: "; "))
        check("page pushes: pointerLeft, hoverAt and none, pageHosted, pageSlides, pressOutside",
              PageCore.pushMessage(.pointerLeft, x: 3, y: 4.5) == #"{"type":"pointerLeft","x":3.0,"y":4.5}"#
                && PageCore.pushMessage(.hoverAt, x: 10, y: 20) == #"{"type":"hoverAt","x":10.0,"y":20.0}"#
                && PageCore.pushMessage(.hoverAt) == #"{"type":"hoverAt"}"#
                && PageCore.pushMessage(.pageHosted, on: true) == #"{"type":"pageHosted","on":true}"#
                && PageCore.pushMessage(.pageSlides, on: false) == #"{"type":"pageSlides","on":false}"#
                && PageCore.pushMessage(.pressOutside) == #"{"type":"pressOutside"}"#)
    }
    func layout(_ l: Double, _ t: Double, _ r: Double, _ b: Double, w: Double, h: Double, radius: Double = 0) -> PageLayout {
        PageLayout(left: l, top: t, right: r, bottom: b, radius: radius, radii: [radius, radius, radius, radius], width: w, height: h, mode: "windowed")
    }

    // ---- macOS's menu bar (2026-11-19): made active by it, the keys back to the app shown once it's up again ----
    do {
        let screen = CGRect(x: 0, y: 0, width: 1512, height: 982)
        func by(_ full: Bool = true, _ shown: Bool = true, _ field: Bool = false, x: CGFloat = 400, y: CGFloat = 980) -> Bool {
            MarginWindowController.madeActiveByBar(fullScreen: full, appShown: shown, fieldWantsKeys: field, pointer: CGPoint(x: x, y: y), screen: screen)
        }
        check("menu bar: made active with the pointer at the top and an app shown: the bar did it", by())
        check("menu bar: the pointer lower down (⌘-Tab, the Dock, a click in Margin's UI): not the bar", !by(y: 900) && !by(y: 941))
        check("menu bar: the pointer at the top of another display: not this one's bar", !by(x: 1600) && !by(x: -10))
        check("menu bar: nothing shown, out of full screen, or a field of Margin's wanting the keys: not watched",
              !by(true, false) && !by(false) && !by(true, true, true))
        func down(y: CGFloat = 500, buttons: Int = 0, menus: Int = 0, panels: Bool = false) -> Bool {
            MarginWindowController.barDown(pointer: CGPoint(x: 400, y: y), screen: screen, buttons: buttons, menus: menus, panels: panels)
        }
        check("menu bar: up once the pointer's lower, no button held, no menu and no panel open", !down())
        check("menu bar: still down with the pointer at the top, a button held, a menu open, or a panel open (Wi-Fi, Notification Center, a status item's menu)",
              down(y: 960) && down(buttons: 1) && down(menus: 1) && down(panels: true))
        func takes(full: Bool = true, shown: Bool = true, dock: Bool = true, field: Bool = false, front: Bool = false, down: Bool = false, x: CGFloat = 400, y: CGFloat = 0) -> Bool {
            MarginWindowController.takesBarAtEdge(fullScreen: full, appShown: shown, barElsewhere: dock, fieldWantsKeys: field, marginFront: front, buttonsDown: down,
                                                  pointer: CGPoint(x: x, y: y), screen: screen)
        }
        check("menu bar another app's: the pointer at the top edge (top left, within 2 pt) takes the bar for Margin", takes() && takes(y: 2))
        check("menu bar over an app with a Dock icon: not lower, not on another display", !takes(y: 3) && !takes(y: 500) && !takes(x: 1600) && !takes(x: -10))
        check("menu bar at the edge: the bar Margin's already, nothing shown, out of full screen, a field of Margin's wanting the keys, Margin in front already, a button held: nothing",
              !takes(dock: false) && !takes(shown: false) && !takes(full: false) && !takes(field: true) && !takes(front: true) && !takes(down: true))
        check("menu bar: the keys go back once it's been up 0.4 s; the watch gives up after 2 minutes",
              MarginWindowController.barUpFor == 0.4 && MarginWindowController.barWatchMost == 120 && MarginWindowController.barBand == 40)
    }

    // ---- the trackpad's phases told to the page (the space swipe as Arc's, 2026-11-20) ----
    do {
        func name(_ p: NSEvent.Phase, _ m: NSEvent.Phase = []) -> String? { MarginWindowController.wheelPhaseName(phase: p, momentum: m) }
        check("trackpad phases: touched, began, lifted, cancelled; the momentum's start and end; a move or none: nothing told",
              name(.mayBegin) == "mayBegin" && name(.began) == "began" && name(.ended) == "ended" && name(.cancelled) == "cancelled"
              && name([], .began) == "momentum" && name([], .ended) == "momentumEnd" && name([], .cancelled) == "momentumEnd"
              && name(.changed) == nil && name([], .changed) == nil && name([]) == nil && name(.stationary) == nil)
    }

    // ---- its Space shown again (2026-11-20: back from another app's full screen, the app shown wasn't the active one) ----
    do {
        func back(space: Bool = true, full: Bool = true, shown: Bool = true, front: Bool = true, field: Bool = false, other: Bool = false, modal: Bool = false, bar: Bool = false) -> Bool {
            MarginWindowController.handsBackOnReturn(onActiveSpace: space, fullScreen: full, appShown: shown, marginFront: front, fieldWantsKeys: field,
                                                     otherWindowKey: other, modal: modal, barWatched: bar)
        }
        check("back to its Space: Margin made the active app with an app shown: the keys back to that app", back())
        check("back to its Space: not when the app shown is already the active app, nothing's shown, it isn't on the current Space or not in full screen",
              !back(front: false) && !back(shown: false) && !back(space: false) && !back(full: false))
        check("back to its Space: never while a field or menu of Margin's wants the keys, another window of Margin's has them (the quit prompt, a file picker), a sheet's up, or the menu bar's watch runs",
              !back(field: true) && !back(other: true) && !back(modal: true) && !back(bar: true))
        check("back to its Space: looked at 0.15 s and 0.5 s after the change", MarginWindowController.backLooks == [0.15, 0.5])
    }

    do {
        let screen = CGRect(x: 265, y: 1440, width: 1920, height: 1080)
        let slipped = MarginWindowController.panelSlipped
        check("a full-screen child carried along with a vertical tile change is realigned on its own screen",
              slipped(screen.offsetBy(dx: 0, dy: -32), screen) && slipped(screen.offsetBy(dx: 0, dy: 32), screen) &&
              !slipped(screen, screen) && !slipped(screen.offsetBy(dx: 0, dy: 1080), screen) &&
              !slipped(screen.insetBy(dx: 4, dy: 4), screen))
    }

    // Separate top and size changes reproduce the carry a combined setFrame can miss.
    do {
        let rect = CGRect(x: -20000, y: -20000, width: 1710, height: 1073)
        let base = MarginWindow(frame: rect, harness: true)
        let panel = MarginPanel(frame: rect, harness: true)
        let fixed = panel.frame
        let backing = MarginBackdrop(frame: fixed)
        let windows: [NSWindow] = [base, panel, backing]
        if NSScreen.screens.allSatisfy({ screen in windows.allSatisfy { !screen.frame.intersects($0.frame.insetBy(dx: -1100, dy: -1100)) } }) {
            base.orderBack(nil)
            base.addChildWindow(panel, ordered: .above)
            base.addChildWindow(backing, ordered: .below)
            let anchor = LiveSplitAnchor(base: base, panel: panel, backing: backing, frame: fixed)
            func positions() -> [CGRect?] {
                CATransaction.flush()
                return [panel, backing].map { MarginWindowController.serverBounds($0.windowNumber) }
            }
            let start = positions()
            var stayed = anchor != nil && panel.parent == nil && backing.parent == nil && start.allSatisfy { $0 != nil }
            for jump: CGFloat in [579, 0, 413, 0] {
                base.setFrameTopLeftPoint(CGPoint(x: fixed.minX, y: fixed.maxY - jump))
                stayed = stayed && base.frame.maxY == fixed.maxY - jump && positions() == start && panel.frame == fixed && backing.frame == fixed
                base.setFrame(CGRect(x: fixed.minX, y: fixed.minY, width: 640, height: fixed.height - jump), display: false)
                stayed = stayed && positions() == start && panel.frame == fixed && backing.frame == fixed
            }
            check("split: actual panel and backdrop stay fixed across separate row moves and resizes, including server bounds", stayed)
            anchor?.restore()
            check("split: ending the gesture restores both child links at their original positions",
                  panel.parent === base && backing.parent === base && positions() == start)
            for child in base.childWindows ?? [] { base.removeChildWindow(child) }
            for w in windows { w.orderOut(nil) }
        }
    }

    // ---- Margin's UI in a non-activating panel (2026-11-17): key only when allowed, never main; the editing keys ----
    do {
        let panel = MarginPanel(frame: CGRect(x: -20000, y: -20000, width: 800, height: 600), harness: true)
        let off = !panel.canBecomeKey && !panel.canBecomeMain
        panel.allowKey = true
        check("hosted: Margin's panel is non-activating and borderless, kept when Margin isn't active, key only when allowed (a field of Margin's), never main",
              panel.styleMask.contains(.nonactivatingPanel) && panel.styleMask.contains(.borderless) && !panel.hidesOnDeactivate && !panel.isFloatingPanel
                && off && panel.canBecomeKey && !panel.canBecomeMain && panel.collectionBehavior == MarginPanel.behavior && !panel.collectionBehavior.contains(.canJoinAllSpaces))
        func ev(_ c: String, _ mods: NSEvent.ModifierFlags) -> NSEvent {
            NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: mods, timestamp: 0, windowNumber: 0, context: nil, characters: c, charactersIgnoringModifiers: c, isARepeat: false, keyCode: 0)!
        }
        check("hosted: the editing keys Margin's web view sends itself while it has the keys and Margin isn't active: ⌘A ⌘C ⌘V ⌘X ⌘Z ⇧⌘Z, nothing else",
              OverlayWebView.editAction(ev("a", .command)) == #selector(NSText.selectAll(_:)) && OverlayWebView.editAction(ev("c", .command)) == #selector(NSText.copy(_:))
                && OverlayWebView.editAction(ev("v", .command)) == #selector(NSText.paste(_:)) && OverlayWebView.editAction(ev("x", .command)) == #selector(NSText.cut(_:))
                && OverlayWebView.editAction(ev("z", .command)) == Selector(("undo:")) && OverlayWebView.editAction(ev("z", [.command, .shift])) == Selector(("redo:"))
                && OverlayWebView.editAction(ev("a", [.command, .option])) == nil && OverlayWebView.editAction(ev("t", .command)) == nil && OverlayWebView.editAction(ev("a", [])) == nil)
    }

    // ---- a key that reached Margin while the keyboard is the app shown's: sent on to it (MarginWindows.relayTarget) ----
    do {
        let r = MarginWindows.relayTarget
        check("hosted: a key that reached Margin with the app shown in front goes on to it when no window of Margin's takes keys (none key, its full-screen window, its panel with no field), never when a field of Margin's has them, another window of Margin's is key (the quit prompt, a picker), Margin is the front app, or the app in front isn't the one shown",
              r(.none, false, 501, 99, 501) == 501 && r(.base, false, 501, 99, 501) == 501 && r(.panel, false, 501, 99, 501) == 501
                && r(.panel, true, 501, 99, 501) == nil && r(.base, true, 501, 99, 501) == nil && r(.other, false, 501, 99, 501) == nil
                && r(.none, false, 99, 99, 501) == nil && r(.none, false, 777, 99, 501) == nil && r(.none, false, 501, 99, nil) == nil && r(.none, false, nil, 99, 501) == nil)
    }

    // ---- the page area ----
    let main: CGFloat = 1117
    // A 1200 × 800 window, its AppKit frame's bottom-left at (100, 117): its top left at (100, 200).
    let windowed = MarginWindowGeometry.content(of: CGRect(x: 100, y: 117, width: 1200, height: 800), mainHeight: main)
    check("hosted: the content from the window's frame, top left (drawn under the title bar: the whole window)", windowed == CGRect(x: 100, y: 200, width: 1200, height: 800), "\(windowed)")
    let sidebar = layout(260, 8, 8, 8, w: 1200, h: 800, radius: 10)
    check("hosted: windowed, the page area is the content less the sidebar and the frame's insets, on screen",
          MarginWindowGeometry.pageRect(layout: sidebar, content: windowed) == CGRect(x: 360, y: 208, width: 932, height: 784))
    // Full screen: the content is the whole display (its own Space), the page measured at that size.
    let display = MarginWindowGeometry.content(of: CGRect(x: 0, y: 0, width: 1512, height: 982), mainHeight: 982)
    check("hosted: full screen, the content is the display", display == CGRect(x: 0, y: 0, width: 1512, height: 982))
    check("hosted: full screen, the page area from a layout measured at the display's size",
          MarginWindowGeometry.pageRect(layout: layout(248, 8, 8, 8, w: 1512, h: 982), content: display) == CGRect(x: 248, y: 8, width: 1256, height: 966))
    check("hosted: a layout from before the window went full screen (the old size) gives no area yet",
          MarginWindowGeometry.pageRect(layout: sidebar, content: display) == nil)
    check("hosted: the sidebar hidden, the page fills the window",
          MarginWindowGeometry.pageRect(layout: layout(0, 0, 0, 0, w: 1200, h: 800), content: windowed) == windowed)
    check("hosted: half a point off the content's size still counts as measured at it",
          MarginWindowGeometry.pageRect(layout: layout(260, 8, 8, 8, w: 1200.4, h: 799.6), content: windowed) != nil)
    check("hosted: insets that leave nothing: no area", MarginWindowGeometry.pageRect(layout: layout(700, 0, 600, 0, w: 1200, h: 800), content: windowed) == nil)
    // The window moved: the same layout, the area moves with it.
    let moved = MarginWindowGeometry.content(of: CGRect(x: 300, y: 17, width: 1200, height: 800), mainHeight: main)
    check("hosted: the window moved: the area follows it", MarginWindowGeometry.pageRect(layout: sidebar, content: moved) == CGRect(x: 560, y: 308, width: 932, height: 784))
    // A notched display whose safe inset drifted a point from the window (the real Mac, 2026-12-17 18:05: the area
    // under the inset 1074, the window 1073, hosting's pinned area 1073): the window's own height, so the panel, its
    // web view and the page's measure agree with the content.
    let notch = { (h: CGFloat) in CGRect(x: 0, y: 1107 - h, width: 1710, height: h) } // (top left: its bottom at 1107)
    check("hosted: a notched display's inset a point off the window: the window's own height, whatever was pinned",
          MarginWindowGeometry.interfaceHeight(area: notch(1074), own: notch(1073), pinned: notch(1073)) == 1073 &&
          MarginWindowGeometry.interfaceHeight(area: notch(1074), own: notch(1073), pinned: nil) == 1073 &&
          MarginWindowGeometry.interfaceHeight(area: notch(1073), own: notch(1074), pinned: notch(1073)) == 1074)
    check("hosted: the window not a point off it (a transition, a split half): the pinned area a point off, else the area",
          MarginWindowGeometry.interfaceHeight(area: notch(1074), own: notch(1107), pinned: notch(1073)) == 1073 &&
          MarginWindowGeometry.interfaceHeight(area: notch(1074), own: notch(1107), pinned: nil) == 1074 &&
          MarginWindowGeometry.interfaceHeight(area: notch(1074), own: CGRect(x: 0, y: 34, width: 855, height: 1073), pinned: nil) == 1074 &&
          MarginWindowGeometry.interfaceHeight(area: notch(1074), own: notch(1107), pinned: notch(1040)) == 1074)
    check("hosted: the 14\" display's 33.5 inset: the interface at whole points, its top at 34 as the windows' tiles",
          MarginWindowGeometry.interfaceHeight(area: notch(1073.5), own: notch(1073.5), pinned: notch(1073.5)) == 1073 &&
          MarginWindowGeometry.interfaceHeight(area: notch(1073.5), own: CGRect(x: 0, y: 74, width: 301, height: 1025), pinned: notch(1073.5)) == 1073 &&
          MarginWindowGeometry.interfaceHeight(area: notch(1073.5), own: notch(1107), pinned: nil) == 1073)
    check("lent to the screen's cover: its page at the same place on the screen, its size kept",
          MarginWindowGeometry.lentFrame(panel: CGRect(x: 0, y: 0, width: 1710, height: 1073), in: CGRect(x: 0, y: 0, width: 1710, height: 1107))
            == CGRect(x: 0, y: 0, width: 1710, height: 1073) &&
          MarginWindowGeometry.lentFrame(panel: CGRect(x: -1920, y: 100, width: 1920, height: 1055), in: CGRect(x: -1920, y: 100, width: 1920, height: 1080))
            == CGRect(x: 0, y: 0, width: 1920, height: 1055))
    let measured1074 = layout(300, 40, 8, 8, w: 1710, h: 1074)
    check("hosted: a page measured at 1074 has no area in 1073 of content (why the panel must follow the window)",
          MarginWindowGeometry.pageRect(layout: measured1074, content: notch(1073)) == nil &&
          MarginWindowGeometry.pageRect(layout: measured1074, content: notch(1074)) != nil)

    // ---- where the pointer goes through to the window behind ----
    let palette = CGRect(x: 400, y: 100, width: 500, height: 300) // the palette, over the page (in the content)
    let slot = PassThrough.slot(in: windowed, layout: sidebar, hits: [palette])
    check("hosted: the pass-through's slot is the page area", slot.rect == MarginWindowGeometry.pageRect(layout: sidebar, content: windowed))
    check("hosted: over the page area: the window behind gets it", PassThrough.pageGets(CGPoint(x: 900, y: 700), slot))
    check("hosted: over the sidebar: Margin's", !PassThrough.pageGets(CGPoint(x: 200, y: 500), slot))
    check("hosted: over the palette drawn over the page: Margin's", !PassThrough.pageGets(CGPoint(x: 700, y: 400), slot))
    check("hosted: in a rounded corner of the page area: Margin's (the frame drawn there)", !PassThrough.pageGets(CGPoint(x: 361, y: 209), slot))
    check("hosted: outside the window: never the page's", !PassThrough.pageGets(CGPoint(x: 50, y: 50), slot))
    check("hosted: a held button keeps what it had", PassThrough.decide(CGPoint(x: 200, y: 500), slot, buttonsDown: true, ignoring: true))
    let region = CatchRegion.of(frame: windowed, slot: slot)
    check("hosted: the fill under the UI has the page area as its hole (in the content)", region.hole == CGRect(x: 260, y: 8, width: 932, height: 784) && !region.all)
    check("hosted: the fill covers what the theme draws over the hole", region.contains(CGPoint(x: 700, y: 300), in: windowed.size) && !region.contains(CGPoint(x: 1000, y: 700), in: windowed.size))
    check("hosted: no layout yet: the whole window is Margin's", CatchRegion.of(frame: windowed, slot: nil).all)

    // ---- the buttons where the theme draws its window controls ----
    let origins = MarginWindowGeometry.buttonOrigins(controls: CGRect(x: 6, y: 7, width: 60, height: 14), button: CGSize(width: 14, height: 16), step: 20)
    check("hosted: the three buttons centred in the theme's box, their own step apart", origins == [CGPoint(x: 9, y: 6), CGPoint(x: 29, y: 6), CGPoint(x: 49, y: 6)], "\(origins)")
    let narrow = MarginWindowGeometry.buttonOrigins(controls: CGRect(x: 10, y: 40, width: 30, height: 20), button: CGSize(width: 14, height: 14), step: 20)
    check("hosted: a box narrower than the buttons: from its left", narrow.first == CGPoint(x: 10, y: 43), "\(narrow)")
    check("hosted: no box (hidden in full screen): AppKit's own place", MarginWindowGeometry.buttonOrigins(controls: .zero, button: CGSize(width: 14, height: 14), step: 20).isEmpty)
    check("hosted: a drag region", MarginWindowGeometry.inDragRegion(CGPoint(x: 100, y: 10), [CGRect(x: 80, y: 0, width: 180, height: 28)])
          && !MarginWindowGeometry.inDragRegion(CGPoint(x: 100, y: 40), [CGRect(x: 80, y: 0, width: 180, height: 28)]))

    // ---- Margin's menu bar ----
    let target = MarginMenuTarget()
    var ran: [MarginMenuAction] = []
    target.handle = { ran.append($0) }
    let bar = MarginMenu.build(target: target)
    check("hosted: the menu bar: Margin, File, Edit, View, Window", bar.items.map(\.title) == ["Margin", "File", "Edit", "View", "Window"], "\(bar.items.map(\.title))")
    func key(_ action: MarginMenuAction) -> (String, NSEvent.ModifierFlags)? { MarginMenu.item(action, in: bar).map { ($0.keyEquivalent, $0.keyEquivalentModifierMask) } }
    check("hosted: New Tab is ⌘T", key(.newTab).map { $0 == ("t", .command) } == true)
    check("hosted: New Window is ⌘N", key(.newWindow).map { $0 == ("n", .command) } == true)
    check("hosted: Close Tab is ⌘W", key(.closeTab).map { $0 == ("w", .command) } == true)
    check("hosted: Toggle Sidebar is ⌃⌘S", key(.toggleSidebar).map { $0 == ("s", [.command, .control]) } == true)
    let items = bar.items.flatMap { $0.submenu?.items ?? [] }
    let fullScreen = items.first { $0.action == #selector(NSWindow.toggleFullScreen(_:)) }
    check("hosted: Enter Full Screen is the window's own (⌃⌘F, titled by AppKit), no target", fullScreen?.keyEquivalent == "f" && fullScreen?.keyEquivalentModifierMask == [.command, .control] && fullScreen?.target == nil)
    // (Tirth, 2026-11-15) while hosting is on Margin is always full screen: no item to leave it, no ⌃⌘F.
    let always = MarginMenu.build(target: target, fullScreenItem: false).items.flatMap { $0.submenu?.items ?? [] }
    check("hosted: always full screen: no Enter/Exit Full Screen item, no ⌃⌘F, Toggle Sidebar still there", !always.contains { $0.action == #selector(NSWindow.toggleFullScreen(_:)) }
          && !always.contains { $0.keyEquivalent == "f" && $0.keyEquivalentModifierMask == [.command, .control] } && always.contains { $0.representedObject as? String == MarginMenuAction.toggleSidebar.rawValue })
    check("hosted: Margin's windows are always full screen by default", MarginWindows.Options().alwaysFullScreen && !MarginWindowController.Options().alwaysFullScreen)
    // Always full screen and not in: asked only when macOS would take it (Margin active, its window on the current
    // Space), looked at again with a back-off until it's in.
    var retry = FullScreenRetry()
    func ask(_ r: FullScreenRetry, inFullScreen: Bool = false, entering: Bool = false, closed: Bool = false, firstAsked: Bool = true, ready: Bool = true, since: TimeInterval = .infinity) -> Bool {
        r.shouldAsk(inFullScreen: inFullScreen, entering: entering, closed: closed, firstAsked: firstAsked, ready: ready, sinceLastAsk: since)
    }
    check("hosted: full screen: never asked before its first ask, while it's in, on its way in, or once closed", !ask(retry, firstAsked: false) && !ask(retry, inFullScreen: true) && !ask(retry, entering: true) && !ask(retry, closed: true))
    check("hosted: full screen: not asked while macOS wouldn't take it (Margin not active, or its window not on the current Space yet: opened from another app's full-screen Space)", !ask(retry, ready: false))
    check("hosted: full screen: asked once it would, and not twice within a quarter of a second", ask(retry) && !ask(retry, since: 0.1) && ask(retry, since: 0.3))
    let looks = (0..<7).map { _ in retry.nextLook() }
    check("hosted: full screen: looked at again after 0.3 s, doubling, then every 5 s, for as long as it isn't in (no end: Margin is always full screen)", looks == [0.3, 0.6, 1.2, 2.4, 5, 5, 5], "\(looks)")
    retry.takeable()
    check("hosted: full screen: macOS would take it after a wait: its looks from the shortest delay again (an ask still refused is made again soon)", retry.nextLook() == 0.3 && retry.nextLook() == 0.6)
    let forwards = [Double.infinity, 0.4, 0.9, 1.5, 60, 60].map { retry.forward(sinceLast: $0) }
    check("hosted: full screen: while macOS wouldn't take it, Margin brought forward 0.8 s apart, three times at most (never taking another app's keys look after look): by its own activation and through LaunchServices at once from the first (its own activation alone isn't honoured on macOS 14+)",
          forwards == [.both, nil, .both, .both, nil, nil], "\(forwards)")
    retry.entered()
    check("hosted: full screen: in: the back-off and the forwards from the start again the next time", retry.nextLook() == 0.3 && retry.forward(sinceLast: .infinity) == .both)
    check("hosted: the standard app menu: About, Hide, Hide Others, Show All, Quit ⌘Q",
          [#selector(NSApplication.orderFrontStandardAboutPanel(_:)), #selector(NSApplication.hide(_:)), #selector(NSApplication.hideOtherApplications(_:)),
           #selector(NSApplication.unhideAllApplications(_:)), #selector(NSApplication.terminate(_:))].allSatisfy { sel in bar.items[0].submenu?.items.contains { $0.action == sel } == true }
          && bar.items[0].submenu?.items.last?.keyEquivalent == "q")
    check("hosted: Edit's keys for the UI's fields (copy, paste, select all)",
          [#selector(NSText.copy(_:)), #selector(NSText.paste(_:)), #selector(NSText.cut(_:)), #selector(NSText.selectAll(_:))].allSatisfy { sel in items.contains { $0.action == sel } })
    check("hosted: ⌘W closes the tab, ⇧⌘W the window (Margin's own item)", MarginMenu.item(.closeWindow, in: bar).map { $0.keyEquivalent == "w" && $0.keyEquivalentModifierMask == [.command, .shift] } == true
          && MarginMenuAction.closeWindow.effect == .closeWindow)
    for action in MarginMenuAction.allCases {
        guard let item = MarginMenu.item(action, in: bar), let selector = item.action, let to = item.target as? MarginMenuTarget, to === target else { check("hosted: an item for \(action), to Margin's target", false); continue }
        _ = to.perform(selector, with: item) // as AppKit sends a chosen item's action to its target
    }
    check("hosted: each of Margin's items says its own action", ran == MarginMenuAction.allCases, "\(ran)")
    target.enabled = { $0 == .newWindow }
    check("hosted: an item is enabled as the windows say (no window: only New Window)",
          MarginMenu.item(.newWindow, in: bar).map(target.validateMenuItem) == true && MarginMenu.item(.newTab, in: bar).map(target.validateMenuItem) == false)
    check("hosted: New Tab opens the palette (the same word as ⌘T)", MarginMenuAction.newTab.effect == .page(#"{"type":"command","name":"palette"}"#))
    check("hosted: Toggle Sidebar is the UI's", MarginMenuAction.toggleSidebar.effect == .page(#"{"type":"command","name":"toggle-sidebar"}"#))
    check("hosted: Close Tab is the source's (it knows the tab in front)", MarginMenuAction.closeTab.effect == .source("closeTab"))
    check("backdrop: the whole display (the menu bar's band too: hosted toolbars reach into it), a window with no display its own frame",
          MarginBackdrop.frame(window: NSRect(x: 0, y: 0, width: 1512, height: 949), screen: NSRect(x: 0, y: 0, width: 1512, height: 982)) == NSRect(x: 0, y: 0, width: 1512, height: 982)
          && MarginBackdrop.frame(window: NSRect(x: -20000, y: -20000, width: 1200, height: 800), screen: nil) == NSRect(x: -20000, y: -20000, width: 1200, height: 800))

    // Its layer as the window server says (MarginBackdrop.layer): below the apps on the first read, never told again;
    // its parent's layer first (a child joining a raised window), its level told once and read again.
    do {
        let below = Int(CGWindowLevelForKey(.desktopIconWindow)) + 1
        func run(_ number: Int, _ reads: [Int?]) -> (layer: Int?, reads: Int, told: Int) {
            var left = reads, asked = 0, told = 0
            let layer = MarginBackdrop.layer(number: number, read: { _ in asked += 1; return left.isEmpty ? nil : left.removeFirst() }, reassert: { told += 1 })
            return (layer, asked, told)
        }
        let first = run(7, [below]), fixed = run(7, [1, below]), held = run(7, [1, 1]), gone = run(7, [1, nil])
        let none = run(0, [below]), unlisted = run(7, [nil])
        check("backdrop: read below the apps at once: that layer, its level never told again",
              first.layer == below && first.reads == 1 && first.told == 0)
        check("backdrop: read at its raised parent's layer (1), told its level once, read below then: the second read's",
              fixed.layer == below && fixed.reads == 2 && fixed.told == 1)
        check("backdrop: still at its parent's layer after being told: that layer; nothing on the second read keeps the first's (never taken as below)",
              held.layer == 1 && held.told == 1 && gone.layer == 1)
        check("backdrop: no window number, or not in the window server's list: unread (never below), its level not told",
              none.layer == nil && none.reads == 0 && unlisted.layer == nil && unlisted.told == 0)
    }

    // What a read means (MarginBackdrop.verdict, alpha): shown only below the apps; at or above them taken out until a
    // later look (a Space change's transient read, 2026-12-16), out for good only `offAfter` reads in a row.
    do {
        let v = MarginBackdrop.verdict
        check("backdrop: below the apps shown; nothing read: unread (left see-through), whatever came before",
              v(-2147483627, 0) == .below && v(-1, 2) == .below && v(nil, 0) == .unread && v(nil, 2) == .unread)
        check("backdrop: at or above the apps (the normal layer 0, a raised parent's 1): taken out until a later read, off for good only at the \(MarginBackdrop.offAfter)rd in a row",
              MarginBackdrop.offAfter == 3 && v(1, 0) == .out && v(0, 1) == .out && v(1, 2) == .off && v(25, 5) == .off)
        // A Space change's run of reads as syncBackdrop counts them: a read below resets the run.
        var misses = 0, said: [MarginBackdrop.Verdict] = []
        for layer in [1, 1, -2147483627, 1, nil, 1, -2147483627] as [Int?] {
            let verdict = v(layer, misses)
            said.append(verdict)
            if verdict == .below { misses = 0 } else if verdict != .unread { misses += 1 }
        }
        check("backdrop: two transient reads at its parent's layer then one below: shown again, never off; a read below starts the run again",
              said == [.out, .out, .below, .out, .unread, .out, .below] && misses == 0, "\(said)")
        let a = MarginBackdrop.alpha
        check("backdrop: see-through until a read says below the apps, whatever its window's alpha; then its window's",
              a(false, 1) == 0 && a(false, 0) == 0 && a(true, 1) == 1 && a(true, 0) == 0 && a(true, 0.5) == 0.5)
        let b = MarginBackdrop(frame: NSRect(x: -20000, y: -20000, width: 400, height: 300))
        check("backdrop: never takes the mouse, the keys or main, below every normal window",
              b.ignoresMouseEvents && !b.canBecomeKey && !b.canBecomeMain && b.level.rawValue < NSWindow.Level.normal.rawValue)
        b.close()
    }
    check("hosted: New Window makes a window", MarginMenuAction.newWindow.effect == .newWindow)
    check("hosted: New Window held with a toast while an app is opened or placed, or the first window shows its last item again; else made",
          MarginWindows.newWindowToast(busy: true, resuming: false) != nil && MarginWindows.newWindowToast(busy: false, resuming: true) != nil
          && MarginWindows.newWindowToast(busy: false, resuming: false) == nil)

    // Margin's own settings source (the core's session/app_settings.rs: kept in the library's set): a setting changed
    // in the UI kept and drawn again; nothing else asked of it does anything.
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("margin-hosted-tests-\(UUID().uuidString)")
    defer { try? FileManager.default.removeItem(at: folder) }
    let sync = DataSets(root: folder)
    let settingsLibrary = Library.open(dataRoot: folder, background: false)
    let source = DataSetWindowSource(data: sync, library: settingsLibrary, pick: { nil })
    check("hosted source: no profile's set: seeded from Margin's own changes alone, once", settingsLibrary.settingsSeeded)
    var changed = 0
    source.onChange = { changed += 1 }
    let echo = Diagnostics.echo
    Diagnostics.echo = { _ in }
    source.perform("setSpace", ["spaceId": "personal", "windowId": 3])
    source.perform("pinTab", ["tabId": 4, "windowId": 3])
    Diagnostics.echo = echo
    check("hosted source: what isn't a setting changes nothing, draws nothing", changed == 0)
    source.perform("updateSettings", ["patch": ["sidebarPinnedOpen": false], "windowId": 3])
    source.perform("updateThemeSettings", ["themeId": "arcadia", "patch": ["sidebarWidth": 300], "windowId": 3])
    let settings = source.drawnSettings
    check("hosted source: the sidebar kept open or not, and its width, kept in the library's set and drawn",
          changed == 2 && settings["sidebarPinnedOpen"] as? Bool == false && ((settings["themes"] as? JSONObject)?["arcadia"] as? JSONObject)?["sidebarWidth"] as? Int == 300
          && settingsLibrary.liveValues("settings")["sidebarPinnedOpen"] as? Bool == false)
    let drawn = source.settingsAndIcons()
    check("hosted source: what the library's draw takes (settingsAndIcons): the same settings, the site icons (none here)",
          NSDictionary(dictionary: drawn.settings).isEqual(to: settings) && drawn.icons.isEmpty)
    // Each draw's text of them (spliced into the library's state by the core): the same settings and icons, kept until
    // something it reads may have changed.
    let text = source.drawnText()
    let read = (try? JSONSerialization.jsonObject(with: Data(("{" + text + "}").utf8))) as? JSONObject
    check("hosted source: each draw's text: the settings and site icons drawn",
          (read?["settings"] as? NSDictionary)?.isEqual(to: settings) == true && (read?["favicons"] as? JSONObject)?.isEmpty == true, text)
    let madeBefore = source.textsMade
    check("hosted source: …kept while nothing it reads changed", source.drawnText() == text && source.textsMade == madeBefore)
    // Margin as macOS's default browser (docs/LINK-ROUTING.md): as macOS says it, in every draw; the switch asks macOS
    // and is never kept; the question's answer is (`defaultBrowserAsked`).
    var macDefault: Bool? = false
    var asked: [Bool] = []
    var finish: (@MainActor () -> Void)?
    source.defaultBrowser = LinkBrowser(read: { macDefault }, set: { on, done in asked.append(on); finish = done })
    check("default browser: as macOS says it, drawn", source.drawnSettings["defaultBrowser"] as? Bool == false)
    let drawnBefore = changed
    source.perform("updateSettings", ["patch": ["defaultBrowser": true, "defaultBrowserAsked": true], "windowId": 3])
    check("default browser: the switch asks macOS, the answer kept, the switch's value never kept",
          asked == [true] && source.drawnSettings["defaultBrowserAsked"] as? Bool == true && settingsLibrary.liveValues("settings")["defaultBrowser"] == nil, "\(asked) \(settingsLibrary.liveValues("settings"))")
    macDefault = true
    finish?()
    check("default browser: macOS's change done: read again and drawn", source.drawnSettings["defaultBrowser"] as? Bool == true && changed > drawnBefore + 1)
    let n = changed
    source.perform("updateSettings", ["patch": ["defaultBrowser": false], "windowId": 3])
    check("default browser: turned off: Safari asked for, nothing else drawn again until macOS says so", asked == [true, false] && changed == n)
    source.defaultBrowser = nil
    check("default browser: not said (a test's source): none drawn", source.drawnSettings["defaultBrowser"] == nil)
    source.perform("updateSettings", ["patch": ["sidebarPinnedOpen": true], "windowId": 3])
    check("hosted source: …a setting changed here: made again", source.drawnText().contains(#""sidebarPinnedOpen":true"#), source.drawnText())
    // Site icons: a hosted page's, said by its copy (`hostIcon`, the library object's `siteIconSeen`), taken into the
    // library's set and drawn.
    let made = source.textsMade
    let png = "data:image/png;base64,iVBORw0KGgoAAAA="
    settingsLibrary.perform("siteIconSeen", ["origin": "https://a.test", "data": png, "href": ""])
    check("hosted source: …a hosted page's icon its copy said: taken and drawn",
          source.drawnText().contains(#""favicons":{"https://a.test""#) && source.textsMade == made + 1, source.drawnText())

    // ---- a theme per space (2026-11-20): the theme of the space a window shows (the library's: the core's) ----
    do {
        let root = tempFolder("space-theme")
        defer { try? FileManager.default.removeItem(at: root) }
        let lib = Library.open(dataRoot: root, background: false)
        check("space theme: no spaces: none", lib.spaceTheme(window: 1) == nil)
        func space(_ id: String, _ order: Int, _ theme: Any?) -> JSONObject {
            var v: JSONObject = ["name": id, "order": order]
            if let theme { v["theme"] = theme }
            return ["collection": "spaces", "id": id, "value": v]
        }
        func window(_ w: String, _ s: String) -> JSONObject { ["collection": "windows", "id": w, "value": ["spaceId": s]] }
        lib.store([space("a", 0, "pixel"), space("b", 1, nil), space("c", 2, "material"), window("1", "c"), window("2", "b"), window("3", "gone")], at: 1)
        check("space theme: the window's space's own", lib.spaceTheme(window: 1) == "material")
        check("space theme: a space with none: none (the profile's)", lib.spaceTheme(window: 2) == nil)
        check("space theme: a window with no space of its own, or one gone: the first space's (the one it shows)",
              lib.spaceTheme(window: 9) == "pixel" && lib.spaceTheme(window: 3) == "pixel")
        lib.store([space("a", 0, String(repeating: "x", count: 60))], at: 2)
        let long = lib.spaceTheme(window: 9)
        lib.store([space("a", 0, 3)], at: 3)
        check("space theme: an odd value: none", long == nil && lib.spaceTheme(window: 9) == nil)
    }

    // ---- Margin's settings and a theme's (the sidebar's width, dragged) last across launches in the library's set;
    // what the app's defaults kept before seeded once, and never written now (overlay retirement's C, 2026-12-02) ----
    do {
        var storedThemes: [String: JSONObject] = ["arcadia": ["sidebarWidth": 300]]
        var stored: JSONObject = ["archiveAfterHours": 24]
        var writes = 0
        let themeKeeper = ThemeSettingsKeeper(read: { storedThemes }, write: { storedThemes = $0; writes += 1 })
        let keeper = SettingsKeeper(read: { stored }, write: { stored = $0; writes += 1 })
        let root = tempFolder("window-settings")
        defer { try? FileManager.default.removeItem(at: root) }
        func source() -> DataSetWindowSource {
            DataSetWindowSource(data: DataSets(root: root), library: Library.open(dataRoot: root, background: false), pick: { nil }, keeper: themeKeeper, settingsKeeper: keeper)
        }
        func width(_ s: DataSetWindowSource, _ theme: String) -> Any? { ((s.drawnSettings["themes"] as? JSONObject)?[theme] as? JSONObject)?["sidebarWidth"] }
        let first = source()
        check("settings: what the app's defaults kept is seeded, drawn from the start", int(width(first, "arcadia")) == 300 && int(first.drawnSettings["archiveAfterHours"]) == 24)
        check("settings: none chosen in Margin's Settings yet: no theme of its own", first.chosenTheme == nil)
        first.perform("updateThemeSettings", ["themeId": "arcadia", "patch": ["sidebarWidth": 342], "windowId": 1])
        first.perform("updateThemeSettings", ["themeId": "pixel", "patch": ["sidebarWidth": "280px"], "windowId": 1])
        first.perform("updateSettings", ["patch": ["theme": "pixel", "archiveAfterHours": 6, "themes": ["x": 1]], "windowId": 1])
        check("settings: the theme chosen there is the window's theme", first.chosenTheme == "pixel" && first.drawnSettings["theme"] as? String == "pixel")
        check("settings: the app's defaults never written now", writes == 0 && int(stored["archiveAfterHours"]) == 24, "\(stored)")
        storedThemes = ["arcadia": ["sidebarWidth": 999]]
        let next = source()
        check("settings: the next launch draws what was changed (the defaults not seeded again)",
              int(width(next, "arcadia")) == 342 && width(next, "pixel") as? String == "280px" && next.chosenTheme == "pixel" && int(next.drawnSettings["archiveAfterHours"]) == 6)
        let cleaned = ThemeSettingsKeeper.clean(["arcadia": ["sidebarWidth": 300, "name": "x", "on": true, "list": [1, 2], "nested": ["a": 1], "long": String(repeating: "x", count: 201)], "bad": "not settings", "empty": [String: Any]()])
        check("theme settings: only numbers, short strings and switches are kept, per theme", Set(cleaned.keys) == ["arcadia"] && Set(cleaned["arcadia"]?.keys.map { $0 } ?? []) == ["sidebarWidth", "name", "on"], "\(cleaned)")
        let cleanedSettings = SettingsKeeper.clean(["theme": "arcadia", "on": true, "n": 3, "sites": ["a.com", "b.com"], "mixed": ["a", 1], "nested": ["a": 1], "themes": ["x": 1], "long": String(repeating: "x", count: 501)])
        check("settings: only numbers, switches, short strings and lists of strings are kept, never `themes`", Set(cleanedSettings.keys) == ["theme", "on", "n", "sites"], "\(cleanedSettings)")

        // The built-in packages Margin carries (dist/app, as the app's Resources/app has them).
        let builtins = BuiltinThemes(root: testAppRoot)
        for id in ["arcadia", "neubrutalism", "pixel", "liquid-glass", "material"] {
            let json = builtins.message(id)
            let o = json.flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) as? JSONObject }
            check("built-in themes: \(id)'s package, in the theme message's shape", o?["id"] as? String == id && o?["html"] is String && o?["css"] is String && o?["manifest"] is String)
        }
        check("built-in themes: Neubrutalism's earlier name still gives it", builtins.message("neo-brutalism").map { $0.contains(#""id":"neubrutalism""#) } == true)
        check("built-in themes: an imported theme's id, or junk, is no built-in", builtins.message("my-theme") == nil && builtins.message("../overlay") == nil && builtins.message("") == nil)
        check("built-in themes: none without the folder (a test's, the harness's)", BuiltinThemes(root: nil).message("pixel") == nil)
    }

    // ---- a windowed app's own edge covered by its surround (rimless) ----
    do {
        let card = CGRect(x: 200, y: 10, width: 1000, height: 800)
        func rimless(_ hole: CGRect, _ radii: [CGFloat], _ window: CGRect?, _ corners: [CGFloat]?) -> WindowGroundView.Hole {
            MarginWindowController.rimless(hole, radii: radii, card: card, window: window, corners: corners)
        }
        let small = CGRect(x: 585, y: 206, width: 230, height: 408), own: [CGFloat] = [16, 16, 16, 16]
        check("windowed app: its edge covered all round, its corners following it",
              rimless(small, own, small, own) == .init(rect: small.insetBy(dx: 3, dy: 3), radii: [13, 13, 13, 13]))
        check("windowed app: the same through a drag, its bounds not read yet",
              rimless(small, own, nil, own) == .init(rect: small.insetBy(dx: 3, dy: 3), radii: [13, 13, 13, 13]))
        check("windowed app: square corners stay square, never below nothing",
              rimless(small, [], small, nil) == .init(rect: small.insetBy(dx: 3, dy: 3), radii: [0, 0, 0, 0]))
        check("windowed app: filling its card, its own edge covered there too, the rounder corner kept",
              rimless(card, [10, 10, 10, 10], card, own) == .init(rect: card.insetBy(dx: 3, dy: 3), radii: [13, 13, 13, 13]))
        let cut = CGRect(x: 200, y: 100, width: 1000, height: 300), wide = CGRect(x: 100, y: 100, width: 1200, height: 300)
        check("windowed app: an edge the page cuts it at shows its content, no strip over it",
              rimless(cut, [], wide, own) == .init(rect: CGRect(x: 200, y: 103, width: 1000, height: 294), radii: [0, 0, 0, 0]))
        check("windowed app: a window with no rounded corners (full screen) has no edge to cover",
              rimless(small, [], small, [0, 0, 0, 0]) == .init(rect: small, radii: []))
        let tiny = CGRect(x: 300, y: 300, width: 20, height: 200)
        check("windowed app: a sliver is left as it is", rimless(tiny, [], tiny, own) == .init(rect: tiny, radii: []))
    }

    // ---- the window's ground with the page area cut out of it (WindowGroundView): Margin's window in front of what it hosts ----
    do {
        let ground = WindowGroundView(frame: NSRect(x: 0, y: 0, width: 1512, height: 949))
        check("ground: hidden, nothing drawn, while nothing shows through (the window's own background fills it)", !ground.isShown && ground.isHidden && !ground.fills(CGPoint(x: 700, y: 400)) && ground.hitTest(NSPoint(x: 10, y: 10)) == nil)
        // The hosted window at the page area beside a 260 pt sidebar, top left in the content; the card's corners 10 pt.
        let hosted = CGRect(x: 260, y: 8, width: 1244, height: 933)
        ground.show(color: .gray, hole: hosted, radii: [10, 10, 10, 10])
        check("ground: the hosted window's bounds cut out (it shows through there), the ground everywhere else of the content",
              ground.isShown && !ground.fills(CGPoint(x: 700, y: 400)) && !ground.fills(CGPoint(x: 261, y: 400)) && ground.fills(CGPoint(x: 250, y: 400)) && ground.fills(CGPoint(x: 700, y: 4))
              && ground.fills(CGPoint(x: 1508, y: 400)) && ground.fills(CGPoint(x: 700, y: 945)) && ground.hole == hosted && ground.color == .gray)
        check("ground: the hole's corners rounded as the page card's: outside the curve is the ground's, inside it the hosted window's",
              ground.fills(CGPoint(x: 261, y: 9)) && ground.fills(CGPoint(x: 1503, y: 9)) && ground.fills(CGPoint(x: 1503, y: 940)) && ground.fills(CGPoint(x: 261, y: 940))
              && !ground.fills(CGPoint(x: 264, y: 12)) && !ground.fills(CGPoint(x: 1500, y: 937)))
        let draws = ground.draws
        ground.show(color: .gray, hole: hosted, radii: [10, 10, 10, 10])
        check("ground: shown as it is already: not drawn again", ground.draws == draws)
        // A hosted window kept at a frame it had (the sidebar narrower now): square where it doesn't meet the card's corners.
        ground.show(color: .gray, hole: hosted, radii: [0, 10, 10, 0])
        check("ground: a corner of the hole that isn't the page card's is square", !ground.fills(CGPoint(x: 261, y: 9)) && !ground.fills(CGPoint(x: 261, y: 940)) && ground.fills(CGPoint(x: 1503, y: 9)) && ground.draws == draws + 1)
        // What it draws (its layer rendered): clear in the hole, the colour around it and outside the corner's curve.
        ground.show(color: NSColor(srgbRed: 156 / 255, green: 157 / 255, blue: 161 / 255, alpha: 1), hole: hosted, radii: [10, 10, 10, 10])
        if let layer = ground.layer, let ctx = CGContext(data: nil, width: 1512, height: 949, bitsPerComponent: 8, bytesPerRow: 1512 * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                                                         bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) {
            layer.render(in: ctx)
            let data = Array(UnsafeBufferPointer(start: ctx.data!.assumingMemoryBound(to: UInt8.self), count: 1512 * 949 * 4))
            // (x, y from the top left, as the content; memory's first row is the top.)
            func pixel(_ x: Int, _ y: Int) -> [Int] { let i = (y * 1512 + x) * 4; return [Int(data[i]), Int(data[i + 1]), Int(data[i + 2]), Int(data[i + 3])] }
            let grey = [156, 157, 161, 255]
            func near(_ a: [Int], _ b: [Int]) -> Bool { zip(a, b).allSatisfy { abs($0 - $1) <= 2 } }
            check("ground drawn: nothing in the hole (alpha 0 at its middle, just inside each edge and inside each corner's curve)",
                  [pixel(880, 470), pixel(262, 470), pixel(1502, 470), pixel(880, 10), pixel(880, 939), pixel(265, 13), pixel(1499, 936)].allSatisfy { $0[3] == 0 }, "\(pixel(880, 470)) \(pixel(265, 13))")
            check("ground drawn: its colour around the hole and outside each corner's curve (the page card's rounded corners are never see-through)",
                  [pixel(100, 470), pixel(880, 3), pixel(1508, 470), pixel(880, 945), pixel(260, 8), pixel(1503, 8), pixel(1503, 940), pixel(260, 940)].allSatisfy { near($0, grey) }, "\(pixel(260, 8)) \(pixel(1503, 940))")
        } else { check("ground drawn: its layer renders", false) }
        ground.clear()
        check("ground: cleared: hidden again, nothing kept", !ground.isShown && ground.color == nil && ground.hole == nil && !ground.fills(CGPoint(x: 250, y: 400)))
    }

    // ---- the ground's colour from what the page says it draws around the card's corners (PageFill) ----
    do {
        let grey = PageFill.color("rgb(156, 157, 161)"), gutter = PageFill.color("rgb(240, 236, 228)"), ink = PageFill.color("rgb(17, 17, 17)")
        check("page fill: a computed colour read (rgb, rgba, color(srgb …)); none for a see-through one or anything else",
              grey == NSColor(srgbRed: 156 / 255, green: 157 / 255, blue: 161 / 255, alpha: 1) && PageFill.color("rgba(0, 0, 0, 0.5)")?.alphaComponent == 0.5
              && PageFill.color("color(srgb 0.801961 0.768627 0.939216)") != nil && PageFill.color("rgba(0, 0, 0, 0)") == nil && PageFill.color("red") == nil && PageFill.color("") == nil)
        check("page fill: the colour most corners have (Neubrutalism's ink shadow at one corner aside), none for none",
              PageFill.common([gutter, gutter, ink, gutter].compactMap { $0 }) == gutter && PageFill.common([ink, grey].compactMap { $0 }) == ink && PageFill.common([]) == nil)
        check("front: the raised level is one above normal and below floating (a hosted app's panels, menus and tooltips still come above Margin's window)",
              FrontMechanism.raised.rawValue == NSWindow.Level.normal.rawValue + 1 && FrontMechanism.raised.rawValue < NSWindow.Level.floating.rawValue)
    }
}

// The covered route on the Mac (decisions/2026-12-19-pane-toolbar-covered.md): Safari's toolbar over a split's
// window-mode pane (52 pt) lies under Margin's window above the page area; what the room above it (the page area's top
// inset) doesn't hold is a strip at the page area's top, the page area and its panes below it. The real core page.
@MainActor
func pageStripTests() {
    let model = PageCore(pointerEvery: 0.05)
    model.configure(grace: nil, switchGrace: nil, startupLabel: "", order: false, raised: 1000, normal: 0)
    model.setFullScreen(true)
    let content = FakeHostWorld.display
    let geometry = #"{"insets":{"left":260,"top":40,"right":8,"bottom":8},"radius":6,"radii":[6,6,6,6],"container":{"width":1512,"height":949},"mode":"fullscreen","pageHosted":true,"split":"sp","panes":[{"id":"a","rect":[260,40,618,901]},{"id":"b","rect":[886,40,618,901]}]}"#
    _ = Array(geometry.utf8).withUnsafeBufferPointer { model.setLayout($0) }
    _ = model.setHosting(true)
    let wholeBefore = model.update(content: content, display: content)?.rect
    let before = model.hostedPlacement(content: content, display: content)?.page
    let panesBefore = model.panes(content: content)?.panes.map(\.rect) ?? []
    check("page strip: none until a band is said", model.strip == 0 && !model.setBand(nil))
    check("page strip: Safari's toolbar (52) under a room of 40: a strip of 12", model.setBand(52) && model.strip == 12 && !model.setBand(52))
    let wholeAfter = model.update(content: content, display: content)?.rect
    let after = model.hostedPlacement(content: content, display: content)?.page
    let panesAfter = model.panes(content: content)?.panes.map(\.rect) ?? []
    check("page strip: the hosted window's place and each pane 12 pt lower and shorter, the page area itself whole",
          wholeBefore != nil && wholeAfter == wholeBefore && before != nil && after.map { $0.minY == before!.minY + 12 && $0.height == before!.height - 12 && $0.minX == before!.minX } == true
          && panesBefore.count == 2 && zip(panesBefore, panesAfter).allSatisfy { $1.minY == $0.minY + 12 && $1.height == $0.height - 12 && $1.minX == $0.minX },
          "\(String(describing: wholeAfter)) \(String(describing: before)) \(String(describing: after)) \(panesBefore) \(panesAfter)")
    // (The toolbar turned off: its room above the page area gone, the page's top inset 8: the strip the band past it.)
    let off = #"{"insets":{"left":260,"top":8,"right":8,"bottom":8},"radius":6,"radii":[6,6,6,6],"container":{"width":1512,"height":949},"mode":"fullscreen","pageHosted":true,"split":"sp","panes":[{"id":"a","rect":[260,8,618,933]},{"id":"b","rect":[886,8,618,933]}]}"#
    _ = Array(off.utf8).withUnsafeBufferPointer { model.setLayout($0) }
    let offStrip = model.strip
    _ = Array(geometry.utf8).withUnsafeBufferPointer { model.setLayout($0) }
    check("page strip: it follows the page's own top: the toolbar's room gone (8), a strip of 44; back (40), 12 again", offStrip == 44 && model.strip == 12, "\(offStrip) \(model.strip)")
    check("page strip: a band the room holds draws none; none said: none", model.setBand(30) && model.strip == 0 && !model.setBand(nil) && model.strip == 0)
    // The engine's layout of the moment the strip moves: its top row as the page now lays it out.
    let t = HostTarget.safariWindow("1")
    let mainRect = CGRect(x: 280, y: 74, width: 700, height: 1000), top = CGRect(x: 990, y: 74, width: 700, height: 500)
    let below = CGRect(x: 990, y: 582, width: 700, height: 492), card = CGRect(x: 400, y: 200, width: 900, height: 700)
    let extras = [HostExtra(target: t, role: .pane, rect: top), HostExtra(target: t, role: .pane, rect: below), HostExtra(target: t, role: .card, rect: card)]
    let moved = HostLayout.belowStrip(12, mainRect: mainRect, extras: extras)
    check("page strip: the layout's top row 12 lower and shorter (main's and the top pane's), a stacked pane below it and a card as they were",
          moved.mainRect == CGRect(x: 280, y: 86, width: 700, height: 988) && moved.extras.map(\.rect) == [CGRect(x: 990, y: 86, width: 700, height: 488), below, card],
          "\(String(describing: moved.mainRect)) \(moved.extras.map(\.rect))")
    let back = HostLayout.belowStrip(-12, mainRect: moved.mainRect, extras: moved.extras)
    check("page strip: the strip gone, the top row back up; none moved: all as they were",
          back.mainRect == mainRect && back.extras == extras && HostLayout.belowStrip(0, mainRect: mainRect, extras: extras).extras == extras)
}
