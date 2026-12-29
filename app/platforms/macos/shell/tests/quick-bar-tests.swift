// The quick window's bar (QuickBar.swift), part of tests.swift's run: the follower's math (a window's box, as the window
// server draws it through Stage Manager's spring and strip, to the bar's transform; at rest its place alone), what one
// look at the window does (placed, laid out again, hidden: gone, off screen, full screen; without the calls to follow,
// hidden while its box isn't its size, laid out again once a new size holds), and the bars' pushes: a bar made only
// over a window the browser made, its pushes kept until then, taken down with its window's number given back.
import AppKit
import Foundation

func quickBarTests() {
    typealias M = QuickBarMath
    let base = CGRect(x: 300, y: 200, width: 700, height: 450)
    let display = CGRect(x: 0, y: 0, width: 1512, height: 982)

    // ---- the math ----
    check("quick bar: its frame the window's top, its toolbar's height (or its menu's room)",
          M.barFrame(window: base, chrome: 52) == CGRect(x: 300, y: 200, width: 700, height: 52)
          && M.barFrame(window: base, chrome: 52, room: 200).height == 200 && M.barFrame(window: base, chrome: 52, room: 30).height == 52)
    check("quick bar: at rest a place alone", M.placement(CGPoint(x: 300, y: 200)) == CGAffineTransform(a: 1, b: 0, c: 0, d: 1, tx: -300, ty: -200))
    // (The lab's spring, its strip end: the 700×450 window drawn 100×97 at 16, 459.)
    let strip = CGRect(x: 16, y: 459, width: 100, height: 97)
    let t = M.transform(drawn: strip, real: base.size)!
    let bar = CGRect(x: 0, y: 0, width: 700, height: 52)
    let drawnBar = bar.applying(t.inverted())
    check("quick bar: in the strip, drawn over its window's thumbnail's top, at its scale",
          abs(drawnBar.minX - 16) < 0.01 && abs(drawnBar.minY - 459) < 0.01 && abs(drawnBar.width - 100) < 0.01 && abs(drawnBar.height - 52 * 97 / 450) < 0.01, "\(drawnBar)")
    let mid = M.transform(drawn: CGRect(x: 263, y: 267, width: 515, height: 361), real: base.size)!.inverted()
    let midBar = bar.applying(mid)
    check("quick bar: mid-spring, over its window's top as drawn", abs(midBar.minX - 263) < 0.01 && abs(midBar.minY - 267) < 0.01 && abs(midBar.width - 515) < 0.01, "\(midBar)")
    check("quick bar: no transform for a box of nothing", M.transform(drawn: .zero, real: base.size) == nil && M.transform(drawn: strip, real: .zero) == nil)
    check("quick bar: a spring told by its composed transform's scale; a move isn't one",
          M.springing(CGAffineTransform(a: 1.355, b: 0, c: 0, d: 2.26, tx: -170, ty: -867)) && !M.springing(M.placement(CGPoint(x: 40, y: 90))))
    check("quick bar: a window over a whole display is in its full screen", M.fullScreen(display, displays: [display]) && !M.fullScreen(base, displays: [display]))

    // ---- one look ----
    let spring = CGAffineTransform(a: 1.2, b: 0, c: 0, d: 1.25, tx: -40, ty: -80)
    let rest = M.placement(base.origin)
    func step(_ follow: Bool, _ composed: CGAffineTransform?, _ drawn: CGRect?, onScreen: Bool = true, stable: Bool = false) -> M.Step {
        M.step(canFollow: follow, composed: composed, drawn: drawn, onScreen: onScreen, base: base, displays: [display], stable: stable)
    }
    check("quick bar: at rest, placed where its window is", step(true, rest, base) == .transform(rest, springing: false))
    let moved = base.offsetBy(dx: 40, dy: 10)
    check("quick bar: its window moved (a drag): placed there, never laid out again", step(true, M.placement(moved.origin), moved) == .transform(M.placement(moved.origin), springing: false))
    check("quick bar: mid-spring: scaled with it, no press of its own", step(true, spring, strip) == .transform(t, springing: true))
    let wider = CGRect(x: 300, y: 200, width: 800, height: 450)
    check("quick bar: its window resized: laid out again at its new frame", step(true, M.placement(wider.origin), wider) == .rebase(wider))
    check("quick bar: its window gone: hidden", step(true, rest, nil) == .hide("its window is gone"))
    check("quick bar: its window off screen (minimized, hidden, another Space): hidden", step(true, rest, base, onScreen: false) == .hide("its window isn't on screen (minimized, hidden, another Space)"))
    check("quick bar: its window in full screen: hidden, left as Safari's", step(true, rest, display) == .hide("its window is in full screen"))
    // (Without the two calls: no transform read, none set.)
    if case .hide = step(false, nil, strip) {} else { check("quick bar: without the calls, a box not its size hides it (a spring can't be followed)", false, "\(step(false, nil, strip))") }
    check("quick bar: without the calls, a new size that holds: laid out again (a resize over)", step(false, nil, wider, stable: true) == .rebase(wider))
    check("quick bar: without the calls, at rest: placed", step(false, nil, base) == .transform(rest, springing: false))
    check("quick bar: without the calls, its window moved: laid out there", step(false, nil, moved) == .rebase(moved))
    // (A second drag started from where the window was first, and the window jumped there: the real Mac, 2026-12-28.)
    check("quick bar: its window moved: the next drag, and the bar laid out again, start from there", M.placed(base, step(true, M.placement(moved.origin), moved), drawn: moved) == moved)
    check("quick bar: in the strip, mid-spring, hidden or resized: its place as it was",
          M.placed(base, step(true, spring, strip), drawn: strip) == base && M.placed(base, step(true, rest, moved, onScreen: false), drawn: moved) == base
          && M.placed(base, step(true, rest, nil), drawn: nil) == base && M.placed(base, step(true, M.placement(wider.origin), wider), drawn: wider) == base)

    // ---- how often it looks ----
    var pace = QuickBarPace()
    check("quick bar: still and seen, looked at 30 times a second; hidden, 4", pace.speed(at: 10, visible: true) == .still && pace.speed(at: 10, visible: false) == .hidden)
    pace.stir(at: 10)
    check("quick bar: as its window moves or may be about to, every millisecond, and for half a second after, hidden or not",
          pace.speed(at: 10, visible: false) == .fast && pace.speed(at: 10.49, visible: true) == .fast && pace.speed(at: 10.5, visible: true) == .still && pace.speed(at: 10.5, visible: false) == .hidden)
    pace.stir(at: 10.4)
    check("quick bar: …moved again meanwhile: half a second from then", pace.speed(at: 10.8, visible: true) == .fast && pace.speed(at: 10.95, visible: true) == .still)
    func wakes(_ s: QuickBarPace.Speed, _ follows: Bool) -> DispatchTimeInterval { s.every(canFollow: follows).interval }
    check("quick bar: without the calls to follow it, only its box to read: never faster than that",
          wakes(.fast, true) == .milliseconds(1) && wakes(.fast, false) == .milliseconds(33) && wakes(.still, true) == .milliseconds(33) && wakes(.hidden, true) == .milliseconds(250))

    // ---- its window moved, a button of it pressed ----
    do {
        let hand = QuickBarHand(), gate = DispatchSemaphore(value: 0), began = DispatchSemaphore(value: 0), over = DispatchSemaphore(value: 0), lock = NSLock()
        var did: [String] = []
        let say = { (s: String) in lock.lock(); did.append(s); lock.unlock() }
        hand.move { began.signal(); gate.wait(); say("1") } // (its browser doesn't answer)
        began.wait()
        for n in 2...9 { hand.move { say("\(n)") } }
        hand.press { say("minimized"); over.signal() }
        gate.signal()
        over.wait()
        check("quick bar: dragged while its browser hangs: Margin never waits, then the newest place alone, its button after it", did == ["1", "9", "minimized"], "\(did)")
        hand.move { say("10"); over.signal() }
        over.wait()
        check("quick bar: …and moved again after", did.last == "10", "\(did)")
    }

    // ---- the bars ----
    let bars = QuickBars(pages: OverlayPages(root: OverlayPages.appRoot, sharesProcess: false), harness: true)
    var windows: [Set<Int>] = []
    bars.onWindows = { windows.append($0) }
    bars.push(#"{"type":"quickBar","quickId":"quick-1","bar":{"quickId":"quick-1","host":"news.example"}}"#)
    check("quick bar: a bar for a window not made yet: kept, nothing made", bars.bars.isEmpty && windows.isEmpty)
    bars.made("quick-1", frame: base, bundle: "test.margin.no-such-app")
    check("quick bar: a window the browser didn't make (no such app): no bar, Safari's toolbar left", bars.bars.isEmpty)
    // (Stage Manager moved it right of its strip: asked at 103, at 221; an older window of the same size kept apart.)
    let asked = CGRect(x: 103, y: 52, width: 1185, height: 763)
    let listed = [(number: 147914, rect: CGRect(x: 221, y: 52, width: 1185, height: 763)), (number: 148275, rect: CGRect(x: 221, y: 52, width: 1185, height: 763)), (number: 9, rect: CGRect(x: 103, y: 52, width: 600, height: 400))]
    check("quick bar: its window found moved by Stage Manager: that size, the newest", QuickBars.pick(listed, frame: asked)?.0 == 148275)
    check("quick bar: moved down too (a second one, asked a step on)", QuickBars.pick([(number: 7, rect: CGRect(x: 251, y: 90, width: 1185, height: 763))], frame: asked)?.0 == 7)
    check("quick bar: at its very place first", QuickBars.pick(listed + [(number: 50, rect: asked)], frame: asked)?.0 == 50)
    // (The real Mac, 2026-12-05 15:49: a listed window's box not a number crashed the log line that named it.)
    check("quick bar: a box that isn't a number said, never a crash", QuickBars.said(CGRect(x: CGFloat.infinity, y: .nan, width: 3, height: 4)).hasSuffix("3×4"))
    check("quick bar: no window of its size: none", QuickBars.pick([(number: 9, rect: CGRect(x: 103, y: 52, width: 600, height: 400))], frame: asked) == nil)
    bars.push(#"{"type":"quickBar","quickId":"quick-1","bar":null}"#)
    check("quick bar: gone before its window: nothing kept", bars.bars.isEmpty && bars.windows.isEmpty)
    // (Its window closed with no word from the browser (its copy gone, no Margin window to tell it to): the bar dropped as
    // its window is read gone, its number out of the host's quick set (Tirth's Mac, 2026-12-05 17:20).)
    let placed = bars.place("quick-2", window: 4242, pid: getpid(), frame: asked)
    check("quick bar: over its window: that number the quick set, told", bars.windows == [4242] && windows.last == [4242], "\(windows)")
    // (Its menu typed in: its panel may be key then, and only then, whatever a press on it asks.)
    let panel = placed.panel!
    check("quick bar: never key by itself", !panel.canBecomeKey && !bars.typing)
    placed.pageSaid("keys", ["on": true])
    check("quick bar: key while its menu is typed in", panel.canBecomeKey && bars.typing && !panel.canBecomeMain)
    placed.pageSaid("keys", ["on": false])
    check("quick bar: its menu closed: never key again", !panel.canBecomeKey && !bars.typing)
    // Its page loaded again by itself (its process ended): told what it showed, which nothing else said before its title changed.
    let shows = #"{"type":"quickBar","quickId":"quick-2","bar":{"quickId":"quick-2","host":"news.example"}}"#
    let shown = { placed.told.filter { shows.hasPrefix($0) }.count }
    placed.push(shows)
    placed.pageSaid("ready", [:])
    let first = shown()
    placed.pageSaid("ready", [:])
    check("quick bar: its page there: told what it shows, once; loaded again: told that again", first == 1 && shown() == 2, "\(placed.told)")
    // ...also when the last thing it was told was something else: how its rows light up.
    placed.say(#"{"type":"quickBarHighlights","instant":true}"#)
    let before = shown()
    placed.pageSaid("ready", [:])
    check("quick bar: ...with its highlights told since: the bar again all the same", shown() == before + 1, "\(placed.told)")
    // A display plugged in while its window is open.
    let displaysNow = QuickBarController.displaysNow, was = placed.displays, more = was + [CGRect(x: 5000, y: 0, width: 1920, height: 1080)]
    QuickBarController.displaysNow = { more }
    NotificationCenter.default.post(name: NSApplication.didChangeScreenParametersNotification, object: NSApp)
    check("quick bar: a display plugged in: it goes by those there now", was == displaysNow() && placed.displays == more, "\(placed.displays)")
    QuickBarController.displaysNow = displaysNow
    placed.windowGone()
    check("quick bar: its window closed: the bar dropped, its number out of the quick set, told", bars.bars.isEmpty && bars.windows.isEmpty && windows.last == [], "\(windows)")
    placed.windowGone()
    check("quick bar: told twice (the follower's next look before it stopped): nothing more", windows.last == [] && windows.count == 2, "\(windows)")
}
