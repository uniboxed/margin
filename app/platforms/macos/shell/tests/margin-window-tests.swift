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
              && PageCore.pushMessage(.pointerLeft, on: true, x: 3, y: 4.5) == #"{"type":"pointerLeft","x":3.0,"y":4.5,"held":true}"#
                && PageCore.pushMessage(.hoverAt, x: 10, y: 20) == #"{"type":"hoverAt","x":10.0,"y":20.0}"#
                && PageCore.pushMessage(.hoverAt) == #"{"type":"hoverAt"}"#
                && PageCore.pushMessage(.pageHosted, on: true) == #"{"type":"pageHosted","on":true}"#
                && PageCore.pushMessage(.pageSlides, on: false) == #"{"type":"pageSlides","on":false}"#
                && PageCore.pushMessage(.pressOutside) == #"{"type":"pressOutside"}"#)
    }
    func layout(_ l: Double, _ t: Double, _ r: Double, _ b: Double, w: Double, h: Double, radius: Double = 0) -> PageLayout {
        PageLayout(left: l, top: t, right: r, bottom: b, radius: radius, radii: [radius, radius, radius, radius], width: w, height: h, mode: "windowed")
    }

    // ---- the trackpad's phases told to the page (the space swipe as Arc's, 2026-11-20) ----
    do {
        func name(_ p: NSEvent.Phase, _ m: NSEvent.Phase = []) -> String? { MarginWindowController.wheelPhaseName(phase: p, momentum: m) }
        check("trackpad phases: touched, began, lifted, cancelled; the momentum's start and end; a move or none: nothing told",
              name(.mayBegin) == "mayBegin" && name(.began) == "began" && name(.ended) == "ended" && name(.cancelled) == "cancelled"
              && name([], .began) == "momentum" && name([], .ended) == "momentumEnd" && name([], .cancelled) == "momentumEnd"
              && name(.changed) == nil && name([], .changed) == nil && name([]) == nil && name(.stationary) == nil)
    }

    // ---- ⌘N: a window of its own over the ones there (2026-12-30) ----
    do {
        let area = CGRect(x: 0, y: 0, width: 1512, height: 949)
        let first = MarginWindowGeometry.newFrame(in: area, beside: [])
        check("a new window: smaller than the display, in its middle", first.width == 1089 && first.height == 721 && abs(first.midX - area.midX) <= 1 && abs(first.midY - area.midY) <= 1, "\(first)")
        let second = MarginWindowGeometry.newFrame(in: area, beside: [first])
        check("the next one a step down and to the right (AppKit's y goes up)", second == first.offsetBy(dx: 28, dy: -28), "\(second)")
        check("one closed: its place is the next one's", MarginWindowGeometry.newFrame(in: area, beside: [second]) == first)
        for (name, area) in [("a laptop's", area), ("a small one", CGRect(x: 0, y: 0, width: 1024, height: 640)), ("one beside the main one, below it", CGRect(x: -2560, y: -300, width: 2560, height: 1410))] {
            var all: [CGRect] = []
            for _ in 0..<12 { all.append(MarginWindowGeometry.newFrame(in: area, beside: all)) }
            check("a dozen new windows stay on the display, none too small: \(name)", all.allSatisfy { area.contains($0) && $0.width >= 640 && $0.height >= 420 }, "\(all)")
            check("...each seen beside the one before it: \(name)", zip(all, all.dropFirst()).allSatisfy { $0 != $1 }, "\(all)")
        }
        let tiny = CGRect(x: 0, y: 0, width: 600, height: 400)
        check("a display smaller than a window can be: all of it", MarginWindowGeometry.newFrame(in: tiny, beside: []) == tiny && MarginWindowGeometry.newFrame(in: tiny, beside: [tiny]) == tiny)

        func kept(_ p: CGRect, _ area: CGRect) -> CGRect? { MarginWindowGeometry.newKept(p, in: area) }
        check("one stays where it was left", kept(first, area) == first && kept(second, area) == second)
        let less = CGRect(x: 0, y: 0, width: 1000, height: 600), fits = kept(first, less)
        check("its display smaller by now: no larger than that, all of it on it", fits == less, "\(String(describing: fits))")
        let low = CGRect(x: 0, y: 0, width: 1512, height: 760), under = kept(first.offsetBy(dx: 0, dy: 60), low)
        check("...its top never over the display's", under == CGRect(x: first.minX, y: low.maxY - first.height, width: first.width, height: first.height), "\(String(describing: under))")
        let aside = kept(first.offsetBy(dx: 1130, dy: 0), area)
        check("mostly past the edge: enough of it in view to take hold of", aside.map { area.maxX - $0.minX >= 120 && $0.size == first.size } == true, "\(String(describing: aside))")
        check("nothing of it there any more: another place", kept(first.offsetBy(dx: 3000, dy: 0), area) == nil && kept(first.offsetBy(dx: 0, dy: -900), area) == nil)

        typealias W = MarginWindows.Lying
        let d = CGRect(x: 0, y: 0, width: 1512, height: 982), e = d.offsetBy(dx: 1512, dy: 0), full = area, far = area.offsetBy(dx: 1512, dy: 0)
        func over(_ id: Int, _ all: [W], leaving: Int? = nil) -> Int? { MarginWindows.over(id, all, leaving: leaving) }
        // A, then B over it, then N small over B.
        let a = W(id: 1, display: d, place: full, usedAt: 1), b = W(id: 2, display: d, place: full, usedAt: 2), n = W(id: 3, display: d, place: first, covers: false, usedAt: 3)
        check("two over the display: the one used last covers the other", over(1, [a, b]) == 2 && over(2, [a, b]) == nil)
        check("...the one left stays in view till the other's app is there", over(1, [a, b], leaving: 1) == nil && over(2, [a, b], leaving: 1) == 1)
        check("a new one covers none, and none covers it", over(1, [a, b, n]) == 2 && over(2, [a, b, n]) == nil && over(3, [a, b, n]) == nil)
        check("a new one lies on the one used before it", MarginWindows.under(3, [a, b, n]) == 2)
        var b2 = b
        b2.usedAt = 4
        check("the one behind it pressed: that one covers it", over(3, [a, b2, n]) == 2 && MarginWindows.under(3, [a, b2, n]) == 1)
        let m = W(id: 4, display: d, place: second, covers: false, usedAt: 5)
        check("two new ones: each on the one before, both seen", MarginWindows.under(4, [a, b, n, m]) == 3 && MarginWindows.under(3, [a, b, n, m]) == 2 && over(3, [a, b, n, m]) == nil && over(4, [a, b, n, m]) == nil)
        let grown = W(id: 3, display: d, place: full, covers: false, usedAt: 3)
        check("one just grown, its page not drawn yet: the one in view stays so", over(2, [a, b, grown]) == nil && over(3, [a, b, grown]) == nil)
        let there = W(id: 3, display: d, place: full, usedAt: 3)
        check("...and then it's in front", over(2, [a, b, there]) == 3 && over(1, [a, b, there]) == 3 && over(3, [a, b, there]) == nil)
        let other = W(id: 5, display: e, place: far, usedAt: 9), onOther = W(id: 6, display: e, place: first.offsetBy(dx: 1512, dy: 0), covers: false, usedAt: 10)
        check("another display's: never over it or under it", over(3, [a, b, n, other]) == nil && MarginWindows.under(6, [a, b, n, other, onOther]) == 5 && MarginWindows.under(3, [a, b, n, other, onOther]) == 2)
        // The one behind closed: never a small one over a bare Desktop.
        func bare(_ gone: Int, _ all: [W]) -> Int? { MarginWindows.bare(without: gone, all) }
        let small = { (w: W) -> W in var w = w; w.small = true; return w }
        let (n1, m1, o1) = (small(n), small(m), small(onOther))
        check("the only one behind a new one closed: the new one is over the display, of two the one used last", bare(2, [b, n1]) == 3 && bare(2, [b, n1, m1]) == 4)
        check("...not with another one behind it still, nor as a new one itself closes", bare(2, [a, b, n1]) == nil && bare(3, [b, n1, m1]) == nil && bare(2, [a, b]) == nil && bare(2, [b]) == nil)
        check("...by display; with none left anywhere the one there is", bare(2, [b, other, o1]) == nil && bare(5, [b, n1, other, o1]) == 6 && bare(2, [b, o1]) == 6)
        let next = { MarginWindows.next(after: $0, [a, b, n, other]) }
        check("⌘` goes round all of a display's, new ones too", next(1) == 2 && next(2) == 3 && next(3) == 1 && next(5) == nil)
        func turns(_ command: Bool = true, menu: Bool = false, asked: Bool = false, closed: Bool = false) -> Bool {
            MarginWindowController.turnsByKey(command: command, menu: menu, asked: asked, closed: closed)
        }
        check("...by ⌘ held alone: never as a menu or a window of Margin's closes (its ⌘W), nor as Margin asked to be in front",
              turns() && !turns(false) && !turns(menu: true) && !turns(asked: true) && !turns(closed: true))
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

    // ---- Margin made active with ⌘ held: macOS's ⌘`, or ⌘O in a small window on another Desktop (2026-12-28) ----
    do {
        // (Each activation: whether its Desktop is seen, ⌘ held, Margin's own asking; when. The last one's answer.)
        func turn(_ all: (Bool, Bool, Bool, TimeInterval)...) -> Bool {
            var a = MarginWindowController.Activations(), last = false
            for (seen, command, asked, at) in all { last = a.isTurn(seen: seen, command: command, asked: asked, at: at) }
            return last
        }
        check("made active with ⌘ held on its own Desktop: macOS's ⌘`; not without ⌘", turn((true, true, false, 9)) && !turn((true, false, false, 9)))
        check("made active with ⌘ held from another Desktop, and again as its own arrives: no turn, it goes there",
              !turn((false, true, false, 9)) && !turn((false, true, false, 9), (true, true, false, 9.6)))
        check("the ⌘` after that is one, and after its Dock icon at once", turn((false, true, false, 9), (true, true, false, 11)) && turn((false, false, false, 9), (true, true, false, 9.9)))
        check("made active by its own asking with ⌘ held, its Desktop in view (a small window on another display): no turn", !turn((true, true, true, 9)))
    }

    // ---- nothing shown and Margin in front: the keys are the sidebar's (2026-12-28: ⌘Z after Clear went to an empty window) ----
    do {
        func keeps(desktop: Bool = true, front: Bool = true, empty: Bool = true, coming: Bool = false, field: Bool = false, other: Bool = false, modal: Bool = false) -> Bool {
            MarginWindowController.keepsEmptyKeys(onDesktop: desktop, inFront: front, empty: empty, coming: coming, fieldWantsKeys: field, otherWindowKey: other, modal: modal)
        }
        check("nothing shown, Margin in front: its panel has the keys with no field in use", keeps())
        check("nothing shown: not with a page or an app there or on its way, nor with Margin behind another app or on another Desktop",
              !keeps(empty: false) && !keeps(coming: true) && !keeps(front: false) && !keeps(desktop: false))
        check("nothing shown: a field of Margin's has them its own way, another window of Margin's keeps them", !keeps(field: true) && !keeps(other: true) && !keeps(modal: true))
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
    let notch = { (h: CGFloat) in CGRect(x: 0, y: 1107 - h, width: 1710, height: h) } // (top left: its bottom at 1107)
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
    let region = CatchRegion.of(frame: windowed, slot: slot)
    check("hosted: the fill under the UI has the page area as its hole (in the content)", region.hole == CGRect(x: 260, y: 8, width: 932, height: 784) && !region.all)
    check("hosted: the fill covers what the theme draws over the hole", region.contains(CGPoint(x: 700, y: 300), in: windowed.size) && !region.contains(CGPoint(x: 1000, y: 700), in: windowed.size))
    check("hosted: no layout yet: the whole window is Margin's", CatchRegion.of(frame: windowed, slot: nil).all)

    // ---- where a drag moves it ----
    check("hosted: a drag region", MarginWindowGeometry.inDragRegion(CGPoint(x: 100, y: 10), [CGRect(x: 80, y: 0, width: 180, height: 28)])
          && !MarginWindowGeometry.inDragRegion(CGPoint(x: 100, y: 40), [CGRect(x: 80, y: 0, width: 180, height: 28)]))

    // ---- why Margin has no Desktop of its own (OwnDesktop.swift): each reason said once, until it has had one ----
    if let defaults = UserDefaults(suiteName: testSuite("own-desktop")) {
        func said(_ why: OwnDesktop.Reason?, had: Bool = false) -> OwnDesktop.Reason? { OwnDesktop.toSay(why, had: had, defaults) }
        check("own Desktop: why there's none is said once, each reason for itself, nothing with no reason",
              said(.shared) == .shared && said(.shared) == nil && said(nil) == nil && said(.permission) == .permission && said(.shared) == nil)
        check("own Desktop: ...and again once it has had one meanwhile", said(nil, had: true) == nil && said(.shared) == .shared)
    }

    // ---- Margin's menu bar ----
    let target = MarginMenuTarget()
    var ran: [MarginMenuAction] = []
    target.handle = { ran.append($0) }
    let bar = MarginMenu.build(target: target)
    check("hosted: the menu bar: Margin, File, Edit, View, Tabs, Spaces, Window, Help", bar.items.map(\.title) == ["Margin", "File", "Edit", "View", "Tabs", "Spaces", "Window", "Help"], "\(bar.items.map(\.title))")
    func key(_ action: MarginMenuAction) -> (String, NSEvent.ModifierFlags)? { MarginMenu.item(action, in: bar).map { ($0.keyEquivalent, $0.keyEquivalentModifierMask) } }
    check("hosted: New Tab is ⌘T", key(.newTab).map { $0 == ("t", .command) } == true)
    check("hosted: New Window is ⌘N", key(.newWindow).map { $0 == ("n", .command) } == true)
    check("hosted: Close Tab is ⌘W", key(.closeTab).map { $0 == ("w", .command) } == true)
    let arrow = { (n: Int) in String(Character(Unicode.Scalar(UInt32(n))!)) }
    let keys: [(MarginMenuAction, String, NSEvent.ModifierFlags)] = [
        (.toggleSidebar, "s", .option), (.ask, "i", [.command, .control]), (.editTheme, "e", [.command, .control]),
        (.themeChanges, "e", [.command, .control, .shift]), (.reopenTab, "t", [.command, .shift]), (.pinTab, "d", .command), (.editAddress, "l", .command),
        (.copyAddress, "c", [.command, .shift]), (.addSplit, "=", [.control, .shift]), (.nextTab, arrow(NSDownArrowFunctionKey), [.command, .option]), (.previousSpace, arrow(NSLeftArrowFunctionKey), [.command, .option]), (.setUp, "", .command),
        (.quickTab, "n", [.command, .option]), (.newPrivateWindow, "n", [.command, .shift]), (.paneLeft, arrow(NSLeftArrowFunctionKey), [.control, .option]), (.movePaneDown, arrow(NSDownArrowFunctionKey), [.control, .option, .shift]),
        (.back, "[", .command), (.forward, "]", .command), (.reload, "r", .command), (.settings, ",", .command),
    ]
    let unlike = keys.filter { k in key(k.0).map { $0 == (k.1, k.2) } != true }.map { "\($0.0): \(String(describing: key($0.0)))" }
    check("hosted: an item shows the key Margin holds for it, one with none shows none", unlike.isEmpty, unlike.joined(separator: ", "))
    // Changed in Settings › Shortcuts: the menu follows. (⌘T opens the command bar whatever else does.)
    let rebound = ShortcutSet.bindings(from: ["toggle-sidebar": ["Ctrl+Meta+KeyB"], "palette": ["Ctrl+Meta+KeyA"], "copy-url": [""], "ask-intelligence": ["Meta+F5"]])
    MarginMenu.setKeys(rebound.filter { $0.value != .togglePin }, in: bar, target: target)
    check("hosted: a changed key is the menu's too, one taken away is gone from it", key(.toggleSidebar).map { $0 == ("b", [.command, .control]) } == true && key(.newTab).map { $0 == ("t", .command) } == true
          && key(.copyAddress)?.0 == "" && key(.pinTab)?.0 == "" && key(.ask).map { $0 == (arrow(NSF5FunctionKey), .command) } == true, "\(String(describing: key(.toggleSidebar))) \(String(describing: key(.newTab))) \(String(describing: key(.copyAddress))) \(String(describing: key(.ask)))")
    // ⌘R given to a command before it was Reload's (Settings gives it to none now): that command's alone, never on two items.
    MarginMenu.setKeys(ShortcutSet.bindings(from: ["toggle-pin": ["Meta+KeyR"]]), in: bar, target: target)
    check("hosted: a page's own key on a command of Margin's: beside that one alone", key(.pinTab).map { $0 == ("r", .command) } == true && key(.reload)?.0 == "" && key(.back)?.0 == "[",
          "\(String(describing: key(.pinTab))) \(String(describing: key(.reload)))")
    // Over an app only what's held there shows its key: ⌘L, ⌘D and ⇧⌘T are the app's, and ⌘, its own settings.
    MarginMenu.setKeys(ShortcutSet.held(ShortcutSet.bindings, marginInFront: false, browser: false, spaces: 3, items: 4), settings: false, in: bar, target: target)
    check("hosted: over an app the menu shows the keys Margin holds there alone", [.editAddress, .pinTab, .reopenTab, .settings].allSatisfy { key($0)?.0 == "" }
          && [.newTab, .toggleSidebar, .nextTab, .paneLeft].allSatisfy { key($0)?.0.isEmpty == false }, "\(MarginMenuAction.allCases.filter { key($0)?.0 == "" })")
    MarginMenu.setKeys(ShortcutSet.bindings, in: bar, target: target)
    check("hosted: …all of them again with Margin in front", key(.settings).map { $0 == (",", .command) } == true && key(.pinTab).map { $0 == ("d", .command) } == true && key(.reload)?.0 == "r")
    // Ask and the theme's two only where the app has them (`AppFeature`): ⌃⌘I is Ask's own item then, the chat's gone.
    let with = MarginMenu.build(target: target, features: [.ask, .themeChanges]), without = MarginMenu.build(target: target, features: [])
    check("Set Up needs the first start feature", MarginMenu.item(.setUp, in: without) == nil
          && MarginMenu.item(.setUp, in: bar)?.title == "Set Up Margin…")
    check("Import needs the reader feature", MarginMenu.item(.importBrowser, in: without) == nil
          && MarginMenu.item(.importBrowser, in: bar)?.title == "Import from Another Browser…")
    func titles(_ bar: NSMenu) -> [String] { [MarginMenuAction.ask, .editTheme, .themeChanges].compactMap { MarginMenu.item($0, in: bar)?.title } }
    check("hosted: View: Ask, Edit Theme and Theme Changes only where the app has them", titles(with) == ["Ask", "Edit Theme", "Theme Changes"] && titles(without).isEmpty, "\(titles(with)) \(titles(without))")
    check("hosted: Ask keeps ⌃⌘I", MarginMenu.item(.ask, in: with).map { $0.keyEquivalent == "i" && $0.keyEquivalentModifierMask == [.command, .control] } == true)
    check("hosted: each is a word to the window's page", MarginMenuAction.ask.effect == .page(#"{"type":"command","name":"ask-intelligence"}"#) && MarginMenuAction.editTheme.effect == .page(#"{"type":"command","name":"edit-theme"}"#)
          && MarginMenuAction.themeChanges.effect == .page(#"{"type":"command","name":"theme-changes"}"#))
    check("facts: what the build says of Margin is taken by the core, a folder without it isn't", Shell.handFacts(from: testAppRoot)
          && !Shell.handFacts(from: testAppRoot.appendingPathComponent("pictures")))
    // The Spaces menu: them by name as it opens, the one shown ticked, once however often it opens; Pin Tab by what's shown.
    if let spaces = bar.items[5].submenu {
        var went: [Int] = []
        target.goes = { went.append($0) }
        target.facts = { MarginMenuFacts(item: true, pinned: true, spaces: ["🏠 Home", "Work"], space: 1) }
        target.menuNeedsUpdate(spaces)
        target.menuNeedsUpdate(spaces)
        let named = spaces.items.suffix(2)
        check("hosted: Spaces: each by its name, the one shown ticked, its key beside it", spaces.items.count == 5 && named.map(\.title) == ["🏠 Home", "Work"] && named.map(\.state) == [.off, .on]
              && named.map(\.keyEquivalent) == ["1", "2"] && named.last?.keyEquivalentModifierMask == .control, "\(spaces.items.map(\.title))")
        if let work = named.last, let action = work.action { _ = target.perform(action, with: work) }
        check("hosted: Spaces: picked: that one gone to", went == [2])
        let pin = MarginMenu.item(.pinTab, in: bar)
        _ = pin.map(target.validateMenuItem)
        let on = pin?.title
        target.facts = { MarginMenuFacts() }
        _ = pin.map(target.validateMenuItem)
        target.menuNeedsUpdate(spaces)
        check("hosted: Pin Tab is Unpin Tab for a pin; no spaces, none named", on == "Unpin Tab" && pin?.title == "Pin Tab" && spaces.items.count == 2)
    }
    check("hosted: Minimize is ⌘M, Margin's own (AppKit's is never enabled over the display)", key(.minimize).map { $0 == ("m", .command) } == true && MarginMenuAction.minimize.effect == .minimize)
    // Edit's items: whose they are, and what a pick does there.
    do {
        let holder = MarginWindows.editHolder
        check("hosted: Edit's items: a field of Margin's has them; a window of its own with the keys (the ask panel, a sheet); else the page shown; nothing there: AppKit's way",
              holder(.panel, true, true) == .field && holder(.none, true, false) == .field && holder(.other, false, true) == .own && holder(.none, false, true) == .page
                && holder(.panel, false, true) == .page && holder(.none, false, false) == .own)
        final class Field: NSResponder {
            var did: [String] = []
            @objc func copy(_ sender: Any?) { did.append("copy") }
            @objc func undo(_ sender: Any?) { did.append("undo") }
        }
        let field = Field()
        var sent: [String] = []
        let edit = bar.items[2].submenu?.items.filter { !$0.isSeparatorItem } ?? []
        func pick(_ title: String) { if let i = edit.first(where: { $0.title == title }), let action = i.action { _ = target.perform(action, with: i) } }
        target.edits = { _ in .field(field) }
        let on = edit.allSatisfy(target.validateMenuItem)
        pick("Copy")
        pick("Undo")
        target.edits = { key in .page { sent.append((key.shift ? "⇧" : "") + "⌘" + key.key) } }
        let over = edit.allSatisfy(target.validateMenuItem)
        edit.forEach { pick($0.title) }
        target.edits = { _ in .own }
        check("hosted: Edit's items: on over a field and over a page; the field does them itself, the page gets their keys",
              on && over && field.did == ["copy", "undo"] && sent == ["⌘z", "⇧⌘z", "⌘x", "⌘c", "⌘v", "⌘a"], "\(on) \(over) \(field.did) \(sent)")
    }
    let items = bar.items.flatMap { $0.submenu?.items ?? [] }
    let fullScreen = items.first { $0.action == #selector(NSWindow.toggleFullScreen(_:)) }
    check("hosted: Enter Full Screen is the window's own (⌃⌘F, titled by AppKit), no target", fullScreen?.keyEquivalent == "f" && fullScreen?.keyEquivalentModifierMask == [.command, .control] && fullScreen?.target == nil)
    // (Tirth, 2026-11-15) while hosting is on Margin is always full screen: no item to leave it. ⌃⌘F is the page alone, and
    // the way back from it (decisions/2026-12-28-full-page-way-back.md).
    let over = MarginMenu.build(target: target, fullScreenItem: false)
    let always = over.items.flatMap { $0.submenu?.items ?? [] }
    let page = always.filter { $0.keyEquivalent == "f" && $0.keyEquivalentModifierMask == [.command, .control] }
    check("hosted: always full screen: no Enter/Exit Full Screen item, ⌃⌘F is Full Page alone, Toggle Sidebar still there", !always.contains { $0.action == #selector(NSWindow.toggleFullScreen(_:)) }
          && page.map(\.title) == ["Full Page"] && page.first?.representedObject as? String == MarginMenuAction.fullPage.rawValue && always.contains { $0.representedObject as? String == MarginMenuAction.toggleSidebar.rawValue })
    check("hosted: Full Page is the UI's; in a window, none of it", MarginMenuAction.fullPage.effect == .page(#"{"type":"command","name":"full-page"}"#) && MarginMenu.item(.fullPage, in: bar) == nil)
    check("hosted: ...nor Zoom, which has no window to act on there; Minimize is Margin's own", items.contains { $0.action == #selector(NSWindow.performZoom(_:)) } && !always.contains { $0.action == #selector(NSWindow.performZoom(_:)) }
          && always.contains { $0.representedObject as? String == MarginMenuAction.minimize.rawValue })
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
    check("hosted: the standard app menu: Services, Hide, Hide Others, Show All, Quit ⌘Q; About Margin's own, to come over its window",
          MarginMenu.item(.about, in: bar)?.title == "About Margin" && bar.items[0].submenu?.items.contains { $0.submenu?.title == "Services" } == true
          && [#selector(NSApplication.hide(_:)), #selector(NSApplication.hideOtherApplications(_:)),
           #selector(NSApplication.unhideAllApplications(_:)), #selector(NSApplication.terminate(_:))].allSatisfy { sel in bar.items[0].submenu?.items.contains { $0.action == sel } == true }
          && bar.items[0].submenu?.items.last?.keyEquivalent == "q")
    check("hosted: Settings… is ⌘, right after About in Margin's menu, and opens Margin's own Settings",
          key(.settings).map { $0 == (",", .command) } == true && MarginMenu.item(.settings, in: bar)?.title == "Settings…"
          && bar.items[0].submenu?.items.firstIndex { $0.representedObject as? String == MarginMenuAction.settings.rawValue } == 2 && MarginMenuAction.settings.effect == .settings)
    check("hosted: Edit's keys for the UI's fields (copy, paste, select all)",
          [#selector(NSText.copy(_:)), #selector(NSText.paste(_:)), #selector(NSText.cut(_:)), #selector(NSText.selectAll(_:))].allSatisfy { sel in items.contains { $0.action == sel } })
    check("hosted: ⌘W closes the tab, ⇧⌘W the window (Margin's own item)", MarginMenu.item(.closeWindow, in: bar).map { $0.keyEquivalent == "w" && $0.keyEquivalentModifierMask == [.command, .shift] } == true
          && MarginMenuAction.closeWindow.effect == .closeWindow)
    for action in MarginMenuAction.allCases {
        guard let item = MarginMenu.item(action, in: action == .fullPage ? over : bar), let selector = item.action, let to = item.target as? MarginMenuTarget, to === target else { check("hosted: an item for \(action), to Margin's target", false); continue }
        _ = to.perform(selector, with: item) // as AppKit sends a chosen item's action to its target
    }
    check("hosted: each of Margin's items says its own action", ran == MarginMenuAction.allCases, "\(ran)")
    target.enabled = { $0 == .newWindow }
    check("hosted: an item is enabled as the windows say (no window: only New Window)",
          MarginMenu.item(.newWindow, in: bar).map(target.validateMenuItem) == true && MarginMenu.item(.newTab, in: bar).map(target.validateMenuItem) == false)
    // Gray with nothing to act on, by what the window shows.
    do {
        let panes: Set<MarginMenuAction> = [.paneLeft, .paneRight, .paneUp, .paneDown, .movePaneLeft, .movePaneRight, .movePaneUp, .movePaneDown]
        let page: Set<MarginMenuAction> = [.back, .forward, .reload, .copyAddress], tab: Set<MarginMenuAction> = [.pinTab, .addSplit]
        func gray(_ facts: MarginMenuFacts) -> Set<MarginMenuAction> { Set(MarginMenuAction.allCases.filter { !facts.can($0) }) }
        let none = gray(MarginMenuFacts()), app = gray(MarginMenuFacts(item: true, closes: true)), split = gray(MarginMenuFacts(item: true, web: true, closes: true, split: true, closed: { true }))
        check("hosted: nothing shown: what acts on a tab, a page or a split is gray", none == panes.union(page).union(tab).union([.closeTab, .reopenTab]), "\(none)")
        check("hosted: an app shown: a page's items and a split's are gray; in a split of pages none is", app == panes.union(page).union([.reopenTab]) && split.isEmpty, "\(app) \(split)")
        // A private window (⇧⌘N): what its pages take, what opens a window, and what a normal one is brought in front for.
        let page2 = gray(MarginMenuFacts(isPrivate: true, item: true, web: true, closes: true, split: true, closed: { true })), bare = gray(MarginMenuFacts(isPrivate: true))
        check("hosted: a private window: no pins, splits, closed tabs, themes nor Ask; its own tabs, windows and pages",
              page2 == panes.union([.pinTab, .addSplit, .reopenTab, .ask, .editTheme, .themeChanges, .nextSpace, .previousSpace]), "\(page2)")
        check("hosted: ...nothing open in it: its page's items gray too", bare == page2.union(page).union([.closeTab]), "\(bare.subtracting(page2))")
        check("hosted: ...what it has none of happens in a normal one", MarginMenuAction.leavesPrivate == [.settings, .setUp, .importBrowser, .shortcuts, .quickTab]
              && MarginMenuAction.inPrivate.isDisjoint(with: MarginMenuAction.leavesPrivate) && Set(MarginMenuAction.allCases) == page2.union(MarginMenuAction.inPrivate).union(MarginMenuAction.leavesPrivate))
    }
    check("hosted: New Tab opens the palette (the same word as ⌘T)", MarginMenuAction.newTab.effect == .page(#"{"type":"command","name":"palette"}"#))
    check("hosted: Toggle Sidebar is the UI's", MarginMenuAction.toggleSidebar.effect == .page(#"{"type":"command","name":"toggle-sidebar"}"#))
    check("hosted: Next Tab and Previous Tab are the UI's, the keys' own words; held, a repeat",
          MarginMenuAction.nextTab.effect == .page(#"{"type":"command","name":"next-tab"}"#) && MarginMenuAction.previousTab.effect == .page(#"{"type":"command","name":"prev-tab"}"#)
          && MarginMenuAction.held(#"{"type":"command","name":"next-tab"}"#) == #"{"type":"command","name":"next-tab","repeat":true}"#)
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
    check("hosted: New Private Window makes one of Margin's own, with none open too, never a word to the page", MarginMenuAction.newPrivateWindow.effect == .newPrivateWindow && MarginMenuAction.opensWindow.contains(.newPrivateWindow))
    check("hosted: ...held as New Window is, its toast by its own name", MarginWindows.newWindowToast(busy: true, resuming: false, private: true) == "Still opening an app. Try New Private Window again in a moment."
          && MarginWindows.newWindowToast(busy: false, resuming: false, private: true) == nil)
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
    check("default browser: …what macOS is being asked drawn while its question is up",
          source.drawnSettings["defaultBrowserPending"] as? Bool == true && source.drawnSettings["defaultBrowser"] as? Bool == false)
    macDefault = true
    finish?()
    check("default browser: macOS's change done: read again and drawn",
          source.drawnSettings["defaultBrowser"] as? Bool == true && source.drawnSettings["defaultBrowserPending"] == nil && changed > drawnBefore + 1)
    source.perform("updateSettings", ["patch": ["defaultBrowser": false], "windowId": 3])
    check("default browser: turned off: asked for, the question drawn", asked == [true, false] && source.drawnSettings["defaultBrowserPending"] as? Bool == false)
    let n = changed
    finish?()
    check("default browser: …the answer no: drawn as macOS still has it", source.drawnSettings["defaultBrowser"] as? Bool == true
          && source.drawnSettings["defaultBrowserPending"] == nil && settingsLibrary.liveValues("settings")["defaultBrowserPending"] == nil && changed == n + 1)
    check("default browser: turned off, the links go back to the browser from before, Safari with none known or gone",
          LinkBrowser.back(before: "org.mozilla.firefox") { _ in true } == "org.mozilla.firefox"
          && LinkBrowser.back(before: "org.mozilla.firefox") { _ in false } == LinkBrowser.safari && LinkBrowser.back(before: nil) { _ in true } == LinkBrowser.safari)
    source.defaultBrowser = nil
    check("default browser: not said (a test's source): none drawn", source.drawnSettings["defaultBrowser"] == nil)
    source.perform("updateSettings", ["patch": ["sidebarPinnedOpen": true], "windowId": 3])
    check("hosted source: …a setting changed here: made again", source.drawnText().contains(#""sidebarPinnedOpen":true"#), source.drawnText())
    // Site icons: a hosted page's, said by its copy (`hostIcon`, the library object's `siteIconSeen`), taken into the
    // library's set and drawn.
    let made = source.textsMade, icons = source.iconsRev
    let png = "data:image/png;base64,iVBORw0KGgoAAAA="
    settingsLibrary.perform("siteIconSeen", ["origin": "https://a.test", "data": png, "href": ""])
    check("hosted source: …a hosted page's icon its copy said: taken and drawn",
          source.drawnText().contains(#""favicons":{"https://a.test""#) && source.textsMade == made, source.drawnText())
    let bare = source.drawnText(icons: false)
    check("hosted source: …the icons are others then, and the text without them is the settings alone",
          source.iconsRev == icons + 1 && bare.hasPrefix(#""settings":{"#) && !bare.contains("favicons") && source.drawnText().hasPrefix(bare + ","), bare)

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
        for id in ["arcadia", "pixel", "liquid-glass", "material", "blocks", "crowd", "fluent", "adwaita", "carbon",
                   "shadcn", "one-ui", "dots", "metro", "aqua", "aero", "luna", "gray",
                   "omarchy", "ubuntu", "plasma", "platinum", "macintosh", "nextstep", "beos", "dos",
                   "linear", "vercel", "airbnb", "duolingo", "teenage-engineering", "raycast"] {
            let json = builtins.message(id)
            let o = json.flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) as? JSONObject }
            check("built-in themes: \(id)'s package, in the theme message's shape", o?["id"] as? String == id && o?["html"] is String && o?["css"] is String && o?["manifest"] is String)
        }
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
        // (Its share of the page reaches into the gap beside it; its window past its pane, but at the left, where it's late.)
        let pane = CGRect(x: 204, y: 104, width: 992, height: 292), late = CGRect(x: 204, y: 96, width: 1000, height: 308)
        check("windowed app: while a divider is dragged only at an edge its window ends at, not along the gap",
              MarginWindowController.rimless(pane, radii: [], card: pane.insetBy(dx: -4, dy: -4), window: late, corners: own, drag: true).rect == CGRect(x: 207, y: 104, width: 989, height: 292))
        check("windowed app: ...nor under its pane's title bar, where the gap is wide",
              MarginWindowController.rimless(pane, radii: [], card: CGRect(x: 200, y: 84, width: 1000, height: 316), window: late, corners: own, drag: true, pane: pane).rect == CGRect(x: 207, y: 104, width: 989, height: 292))
        // Two panes one above the other and one beside them, their divider on its way right: the upper two reach over the third's.
        do {
            let panes = [CGRect(x: 0, y: 0, width: 400, height: 700), CGRect(x: 0, y: 740, width: 400, height: 260), CGRect(x: 408, y: 0, width: 592, height: 1000)]
            let wide = [420, 420, 592].enumerated().map { CGRect(x: panes[$0].minX, y: panes[$0].minY, width: $1, height: panes[$0].height) }
            let shares = MarginWindowController.shares(CGRect(x: 0, y: 0, width: 1000, height: 1000), panes)
            let apart = MarginWindowController.apart(wide.map { .init(rect: $0, radii: [8, 8, 8, 8]) }, shares)
            check("divider dragged: holes that overlap are each one still, up to their share", apart.map(\.rect) == [CGRect(x: 0, y: 0, width: 404, height: 700), CGRect(x: 0, y: 740, width: 404, height: 260), panes[2]] && apart.allSatisfy { $0.radii.count == 4 }, "\(apart)")
            check("divider dragged: a hole ends where the window over its own still was", MarginWindowController.short(panes[0], pane: panes[0], of: [(panes[2], CGRect(x: 370, y: -4, width: 700, height: 1008)), (panes[1], CGRect(x: 0, y: 690, width: 400, height: 314))]) == CGRect(x: 0, y: 0, width: 370, height: 690) &&
                  MarginWindowController.short(panes[2], pane: panes[2], of: [(panes[0], CGRect(x: -4, y: -4, width: 600, height: 708))]) == panes[2] && MarginWindowController.short(panes[0], pane: panes[0], of: [(panes[2], CGRect(x: 407, y: -1, width: 594, height: 1002))]) == panes[0])
            check("divider dragged: ...in pieces where no share is known", MarginWindowController.apart(wide.map { .init(rect: $0, radii: []) }, [nil, nil, nil]).count > 3)
        }
        check("windowed app: a sliver is left as it is", rimless(tiny, [], tiny, own) == .init(rect: tiny, radii: []))
    }

    // ---- a pane whose app can't be seen in it (PaneFill): Mission Control, a swipe with two side by side ----
    do {
        let fill = PaneFill(frame: NSRect(x: 0, y: 0, width: 1512, height: 949))
        check("pane fill: hidden, nothing in it, till it's needed; no press lands on it", fill.isHidden && fill.panes.isEmpty && fill.hitTest(NSPoint(x: 700, y: 400)) == nil)
        func pane(_ n: Int, _ r: CGRect) -> PaneFill.Pane { .init(window: n, rect: r, radii: [10, 10, 10, 10]) { NSImage(size: NSSize(width: 32, height: 32)) } }
        let left = CGRect(x: 260, y: 8, width: 600, height: 900), right = CGRect(x: 868, y: 8, width: 636, height: 900)
        fill.show([pane(7, left), pane(8, right)], color: .black, fade: 0)
        check("pane fill: each pane in its place, its icon in the middle", !fill.isHidden && fill.panes[7]?.frame == CGRect(x: 260, y: 41, width: 600, height: 900) && fill.panes[8]?.sublayers?.first?.frame == CGRect(x: 270, y: 402, width: 96, height: 96),
              "\(String(describing: fill.panes[7]?.frame)) \(String(describing: fill.panes[8]?.sublayers?.first?.frame))")
        check("pane fill: ...no press lands on it", fill.hitTest(NSPoint(x: 700, y: 400)) == nil)
        fill.show([pane(8, right)], color: .black, fade: 0)
        check("pane fill: one back: the other's alone", Array(fill.panes.keys) == [8] && !fill.isHidden)
        let words = { fill.panes[8]?.sublayers?.compactMap { $0 as? CATextLayer }.compactMap { $0.string as? String } }
        check("pane fill: no words for that", words() == [])
        fill.show([.init(window: 8, rect: right, radii: [10, 10, 10, 10], words: "In full screen") { nil }], color: .black, ink: .white, fade: 0)
        check("pane fill: one in a full screen of its own says so, under its icon", words() == ["In full screen"] && fill.panes[8]?.sublayers?.last?.frame.maxY ?? 999 < fill.panes[8]?.sublayers?.first?.frame.minY ?? 0)
        fill.show([pane(8, right)], color: .black, fade: 0)
        check("pane fill: ...no more after", words() == [])
        fill.show([], color: .black, fade: 0)
        check("pane fill: none left: hidden, nothing kept", fill.panes.isEmpty && fill.isHidden && fill.layer?.sublayers?.isEmpty != false)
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
        // (A preview's card over a small app: the ground round that app stays, but for the card.)
        ground.cut(CGRect(x: 100, y: 300, width: 600, height: 400))
        check("ground: nothing of it where a preview's card lies, the rest as it was",
              !ground.fills(CGPoint(x: 250, y: 400)) && ground.fills(CGPoint(x: 250, y: 200)) && ground.fills(CGPoint(x: 1508, y: 400)) && !ground.fills(CGPoint(x: 900, y: 200)) && ground.layer?.mask != nil)
        ground.cut(nil)
        check("ground: ...whole again once it's closed", ground.fills(CGPoint(x: 250, y: 400)) && ground.layer?.mask == nil)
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
        check("page fill: the colour most corners have (an ink shadow at one corner aside), none for none",
              PageFill.common([gutter, gutter, ink, gutter].compactMap { $0 }) == gutter && PageFill.common([ink, grey].compactMap { $0 }) == ink && PageFill.common([]) == nil)
        check("front: the raised level is one above normal and below floating (a hosted app's panels, menus and tooltips still come above Margin's window)",
              FrontMechanism.raised.rawValue == NSWindow.Level.normal.rawValue + 1 && FrontMechanism.raised.rawValue < NSWindow.Level.floating.rawValue)
    }
}
