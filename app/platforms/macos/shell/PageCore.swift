// One Margin window's page in the core (margin-ffi page.rs over margin-core's page::Page, docs/CORE-REFACTOR.md step 3
// part 11 and part 7's page area): what MarginWindowController decides with, read and told through typed calls. Its
// page card's state and the loader's grace (a deadline: the window's timer calls `graceOver` then), the holes and the
// ground, in front of what it hosts, the page area from its page's layout, the placements, and its pointer (the slot,
// the catch region, each pointer event's way: passthrough.rs PagePointer). The main thread's. Here: the calls and
// their values as Margin's window holds them; nothing decided.

import AppKit
import MarginCore

// A rect as it is (CGRect's own `minX`, `width`… would standardize it: the core does, as CGRect does).
nonisolated extension CGRect {
    var raw: MarginRect { MarginRect(x: Double(origin.x), y: Double(origin.y), width: Double(size.width), height: Double(size.height)) }
}

nonisolated extension CGPoint {
    var margin: MarginPoint { MarginPoint(x: Double(x), y: Double(y)) }
}

// CGRects as the core's rects, in place (one layout: four doubles), for the length of a call.
nonisolated func withRects<T>(_ list: [CGRect], _ body: (UnsafePointer<MarginRect>?, Int) -> T) -> T {
    list.withUnsafeBufferPointer { b in b.withMemoryRebound(to: MarginRect.self) { body($0.baseAddress, $0.count) } }
}

nonisolated func rects(_ p: UnsafePointer<MarginRect>?, _ n: Int) -> [CGRect] {
    guard let p, n > 0 else { return [] }
    return UnsafeBufferPointer(start: p, count: n).map(CGRect.init)
}

// A text for the length of a call: its bytes, their count, and whether there's one (nil: none).
nonisolated func withText<T>(_ s: String?, _ body: (UnsafePointer<UInt8>?, Int, Bool) -> T) -> T {
    guard var s else { return body(nil, 0, false) }
    return s.withUTF8 { body($0.baseAddress, $0.count, true) }
}

extension NSColor {
    // The core's colour, as PageFill made it (sRGB).
    convenience init(_ c: MarginRgba) { self.init(srgbRed: CGFloat(c.r), green: CGFloat(c.g), blue: CGFloat(c.b), alpha: CGFloat(c.a)) }
}

// How long a show is expected to take, as the core's session says it (core/page/mod.rs `Pace`: the page's grace follows):
// carried through to the page, never decided here.
enum ShowPace: UInt8 { case usual = 0, quick = 1, slow = 2 }

final class PageCore {
    private let page: OpaquePointer?

    init(pointerEvery: TimeInterval) {
        page = margin_page_new()
        margin_page_set_pointer_every(page, pointerEvery)
    }

    deinit { margin_page_free(page) }

    // The page object, for the session's typed read of a drag's frame (`margin_session_page_rect`).
    var pointer: OpaquePointer? { page }

    // The loader's grace and a quick switch's (nil: the core's own, page/mod.rs LOADER_GRACE and SWITCH_GRACE), the start's
    // loader label, how it's kept in front (the mechanism asked for, the window levels).
    func configure(grace: TimeInterval?, switchGrace: TimeInterval?, startupLabel: String, order: Bool, raised: Int, normal: Int) {
        withText(startupLabel) { t, n, _ in margin_page_configure(page, grace ?? -1, switchGrace ?? -1, t, n, order, Int64(raised), Int64(normal)) }
    }

    // ---- its page's layout ----

    private var layoutRev = 0
    private var layoutBuilt = -1
    private var layoutValue: PageLayout?

    // The page's layout report (`geometry`'s JSON as the page sent it): kept if it's one; whether a split's panes changed.
    func setLayout(_ bytes: UnsafeBufferPointer<UInt8>) -> (taken: Bool, panesChanged: Bool) {
        let bits = margin_page_set_layout(page, bytes.baseAddress, bytes.count)
        if bits & 1 != 0 { layoutRev += 1 }
        return (bits & 1 != 0, bits & 2 != 0)
    }

    // ---- what its page says, and its hello (core/page/said.rs, hello.rs) ----

    // An op's route (`Said`): what the window's mechanism does with it; the Page's own (its layout, the theme's hits,
    // the pointer's wants) kept in the core already.
    enum Said {
        case none, ready, fullScreen
        case want(over: Bool) // the positions its page wants (kept by the core); something of Margin's is open over the page
        case haptic(level: Bool)
        case layout(taken: Bool, panesChanged: Bool)
        // Its corners' radius, as the theme's card draws them, and how much of Margin's own is right above it.
        case peekRect(CGRect?, radius: CGFloat, above: CGFloat)
        case hits([CGRect], all: Bool)
        case chrome(controls: CGRect?, drags: [CGRect])
        case focus(Bool, was: Bool) // a field of Margin's wants the keys (kept by the core), and whether one did before
        case counts(spaces: Int, items: Int, toolbar: Bool?) // toolbar: whether it's shown (nil: none to show or hide)
        case resizing(on: Bool, divider: Bool, keep: CGSize?) // keep: the size its follow keeps (a theme switch's card motion)
        case ask(String, JSONObject)
        case log(warn: Bool, String)
        case drawn(Int) // its page drew its layout pushes up to this number (kept by the core: page/drawn.rs)
    }

    // An op and its body's JSON (a layout's: its report) as the page sent it; `content`: the window's content rect.
    func said(_ op: String, _ body: UnsafeBufferPointer<UInt8>, content: CGRect) -> Said {
        var out = MarginSaid()
        var op = op
        let kind = op.withUTF8 { margin_page_said(page, $0.baseAddress, $0.count, body.baseAddress, body.count, content.raw, &out) }
        let text = out.text.map { p -> String in
            defer { margin_buffer_free(p, out.text_len) }
            return String(decoding: UnsafeBufferPointer(start: p, count: out.text_len), as: UTF8.self)
        }
        func listed() -> [CGRect] {
            guard out.rects > 0 else { return [] }
            var list = [MarginRect](repeating: MarginRect(), count: out.rects)
            let n = list.withUnsafeMutableBufferPointer { margin_page_said_rects(page, $0.baseAddress, $0.count) }
            return list.prefix(n).map(CGRect.init)
        }
        let rect = out.has_rect ? CGRect(out.rect) : nil
        switch kind {
        case 1: return .ready
        case 2:
            if out.flag { layoutRev += 1 }
            return .layout(taken: out.flag, panesChanged: out.flag2)
        case 3: return .peekRect(rect, radius: CGFloat(out.a) / 100, above: out.b < 0 ? .infinity : CGFloat(out.b) / 100)
        case 4: return .hits(listed(), all: out.flag)
        case 5: return .chrome(controls: rect, drags: listed())
        case 6: return .focus(out.flag, was: out.flag2)
        case 7: return .counts(spaces: Int(out.a), items: Int(out.b), toolbar: out.flag ? out.flag2 : nil)
        case 8: return .want(over: out.flag)
        case 9: return .fullScreen
        case 10: return .resizing(on: out.flag, divider: out.flag2, keep: rect?.size)
        case 11: return .haptic(level: out.flag)
        case 13:
            let o = text.flatMap { (try? JSONSerialization.jsonObject(with: Data($0.utf8))) as? JSONObject } ?? [:]
            return .ask(o["name"] as? String ?? "", o["arg"] as? JSONObject ?? [:])
        case 14: return .log(warn: out.flag, text ?? "")
        case 15: return .drawn(Int(out.a))
        default: return .none
        }
    }

    // The page's hello (the core's: its fields, their order, its card's state and words): `texts` in
    // MarginHelloFacts' order (browser, mode, state, windows, themes, apps, marginPage, paneMin, appMin, paneLoading,
    // picture, hostedFrame, hostedFrames, theme, paneUnopened; nil: none).
    // The page card's state as its page is told it (margin-core page/push.rs `state_message`).
    var stateMessage: String {
        var len = 0
        guard let p = margin_page_state_message(page, &len) else { return "null" }
        defer { margin_buffer_free(p, len) }
        return String(decoding: UnsafeBufferPointer(start: p, count: len), as: UTF8.self)
    }
    // The page's plain pushes as the core builds them (page/push.rs), and the hosted window's frames as its page is told
    // them.
    enum PushKind: UInt8 { case pageHosted = 0, pageSlides = 1, pointer = 2, pointerLeft = 3, hoverAt = 4, pressOutside = 5 }
    static func pushMessage(_ kind: PushKind, on: Bool = false, x: Double = .nan, y: Double = .nan) -> String {
        var len = 0
        guard let p = margin_page_push_message(kind.rawValue, on, x, y, &len) else { return "{}" }
        defer { margin_buffer_free(p, len) }
        return String(decoding: UnsafeBufferPointer(start: p, count: len), as: UTF8.self)
    }
    // A push that changes what the page area shows, numbered (`{"seq":n,…}`: page/drawn.rs); nil: sent as it is.
    func tagPush(_ json: String) -> String? {
        var json = json, len = 0
        guard let p = json.withUTF8({ margin_page_tag_push(page, $0.baseAddress, $0.count, &len) }) else { return nil }
        defer { margin_buffer_free(p, len) }
        return String(decoding: UnsafeBufferPointer(start: p, count: len), as: UTF8.self)
    }
    // A number taken for a push written with it (the state's, too big to copy through `tagPush`).
    func drawnTag() -> UInt64 { margin_page_drawn_tag(page) }
    // The last number a layout push was given (0: none yet), and whether its page said it drew up to `mark`.
    var drawnMark: UInt64 { margin_page_drawn_mark(page) }
    func drawnThrough(_ mark: UInt64) -> Bool { margin_page_drawn_through(page, mark) }
    func hostedFramesText(every: Bool, content: CGRect) -> String {
        var len = 0
        guard let p = margin_page_hosted_frames_text(page, every ? 1 : 0, content.raw, &len) else { return every ? "[]" : "null" }
        defer { margin_buffer_free(p, len) }
        return String(decoding: UnsafeBufferPointer(start: p, count: len), as: UTF8.self)
    }
    // The windows list as its page is told it (`windows_list`: its id, full screen or not, whether it's the one in front).
    static func windowsList(window: Int, fullScreen: Bool, focused: Bool) -> String {
        var len = 0
        guard let p = margin_page_windows_list(Int64(window), fullScreen, focused, &len) else { return "[]" }
        defer { margin_buffer_free(p, len) }
        return String(decoding: UnsafeBufferPointer(start: p, count: len), as: UTF8.self)
    }
    // Margin's own page in the page area as its page is told it (`margin_page`; nil: the launcher).
    static func marginPageMessage(_ named: String?) -> String {
        var len = 0
        let made: UnsafeMutablePointer<UInt8>? = if let named {
            Array(named.utf8).withUnsafeBufferPointer { margin_page_margin_page_message($0.baseAddress, $0.count, &len) }
        } else {
            margin_page_margin_page_message(nil, 0, &len)
        }
        guard let p = made else { return #"{"type":"marginPage","page":null}"# }
        defer { margin_buffer_free(p, len) }
        return String(decoding: UnsafeBufferPointer(start: p, count: len), as: UTF8.self)
    }

    // (`takesIn`: an app the person has open is taken in where Margin's window is, its card's words Open in Margin; else it's
    // shown on its own Desktop. `windowLook`: it can be a window too, not always over the display.)
    func hello(windowId: Int, singleSpace: Bool, takesIn: Bool = false, windowLook: Bool = false, texts: [String?]) -> String {
        var all: [UInt8] = [0]
        var spans: [(Int, Int)?] = []
        for t in texts {
            guard let t else { spans.append(nil); continue }
            spans.append((all.count, t.utf8.count))
            all.append(contentsOf: t.utf8)
        }
        return all.withUnsafeBufferPointer { base -> String in
            let b = { (i: Int) -> MarginBytes in
                guard i < spans.count, let (at, n) = spans[i], let p = base.baseAddress else { return MarginBytes(ptr: nil, len: 0) }
                return MarginBytes(ptr: p + at, len: n)
            }
            var f = MarginHelloFacts(window_id: Int64(windowId), page_minimum: .nan,
                                     browser: b(0), mode: b(1), state: b(2), windows: b(3), themes: b(4), apps: b(5), margin_page: b(6),
                                     pane_min: b(7), app_min: b(8), pane_loading: b(9), picture: b(10),
                                     hosted_frame: b(11), hosted_frames: b(12), theme: b(13), pane_unopened: b(14),
                                     outside_activates: !singleSpace && !takesIn && HostDestination.hostsAppsHere,
                                     pane_tiles: singleSpace, covers_title: HostDestination.hostsAppsHere && AppColorFill.available,
                                     window_look: windowLook)
            var len = 0
            guard let p = margin_page_hello(page, &f, &len) else { return "null" }
            defer { margin_buffer_free(p, len) }
            return String(decoding: UnsafeBufferPointer(start: p, count: len), as: UTF8.self)
        }
    }

    // The layout kept, as Margin's window and the tests read it (made when it's asked for after a change).
    var layout: PageLayout? {
        guard layoutBuilt != layoutRev else { return layoutValue }
        layoutBuilt = layoutRev
        var l = MarginPageLayout()
        var text = [UInt8](repeating: 0, count: 1024)
        let read = { (text: inout [UInt8]) in text.withUnsafeMutableBufferPointer { margin_page_layout_get(self.page, &l, $0.baseAddress, $0.count) } }
        var need = read(&text)
        if need > text.count { text = [UInt8](repeating: 0, count: need); need = read(&text) }
        layoutValue = need < 0 || need > text.count ? nil : PageLayout(l, text: text)
        return layoutValue
    }

    func setHits(_ hits: [CGRect], captureAll: Bool) {
        withRects(hits) { margin_page_set_hits(page, $0, $1, captureAll) }
    }

    func setFullScreen(_ on: Bool) { margin_page_set_full_screen(page, on) }

    // ---- the page area ----

    // The page area again (the window's content and its display's frame, top left): nil, left as it is; else what the
    // window's page area is set to.
    func update(content: CGRect, display: CGRect?) -> (rect: CGRect?, radius: CGFloat)? {
        var out = MarginRect(), radius = 0.0
        let said: UInt8 = if var d = display?.raw { margin_page_update(page, content.raw, &d, &out, &radius) } else { margin_page_update(page, content.raw, nil, &out, &radius) }
        switch said {
        case 1: return (nil, CGFloat(radius))
        case 2: return (CGRect(out), CGFloat(radius))
        default: return nil
        }
    }

    func setHostsWindowed(_ on: Bool) { margin_page_set_hosts_windowed(page, on) }

    func hostedPlacement(content: CGRect, display: CGRect?) -> HostPlacement? {
        var out = MarginPlacement()
        let ok = if var d = display?.raw { margin_page_hosted_placement(page, content.raw, &d, &out) } else { margin_page_hosted_placement(page, content.raw, nil, &out) }
        return ok ? HostPlacement(page: CGRect(out.page), area: CGRect(out.area), display: CGRect(out.display)) : nil
    }

    func idlePlacement(content: CGRect) -> HostPlacement? {
        var out = MarginPlacement()
        return margin_page_idle_placement(page, content.raw, &out) ? HostPlacement(page: CGRect(out.page), area: CGRect(out.area), display: CGRect(out.display)) : nil
    }

    // A split's panes on the screen (hosting, a split laid out), in the split's order.
    func panes(content: CGRect) -> (split: String, panes: [PagePane])? {
        var o = MarginPagePanes()
        var text = [UInt8](repeating: 0, count: 1024)
        let read = { (text: inout [UInt8]) in text.withUnsafeMutableBufferPointer { margin_page_panes(self.page, content.raw, &o, $0.baseAddress, $0.count) } }
        var need = read(&text)
        if need > text.count { text = [UInt8](repeating: 0, count: need); need = read(&text) }
        guard need >= 0, need <= text.count else { return nil }
        let s = { (m: MarginText) in String(decoding: text[m.at..<(m.at + m.len)], as: UTF8.self) }
        // (The C arrays, MAX_PANES long, read as buffers: as many as the count says.)
        var items = o.items, boxes = o.rects
        let list = withUnsafeBytes(of: &items) { ib in
            withUnsafeBytes(of: &boxes) { rb in
                let i = ib.bindMemory(to: MarginText.self), r = rb.bindMemory(to: MarginRect.self)
                return (0..<min(Int(o.count), i.count, r.count)).map { PagePane(item: s(i[$0]), rect: CGRect(r[$0])) }
            }
        }
        return (s(o.split), list)
    }

    // ---- what it shows ----

    // Hosting, or not: nil, no change; else whether several hosts were visible (none now).
    func setHosting(_ on: Bool) -> Bool? {
        let bits = margin_page_set_hosting(page, on)
        return bits & 1 == 0 ? nil : bits & 2 != 0
    }
    // Whether the page area may pass the window's edge, when it changed since the page was told: nil, no change.
    func slidesChange() -> Bool? {
        switch margin_page_slides_change(page) { case 1: return false; case 2: return true; default: return nil }
    }
    func setLoading(_ label: String?, app: String?) -> Bool {
        withText(label) { l, ln, lh in withText(app) { a, an, ah in margin_page_set_loading(page, l, ln, lh, a, an, ah) } }
    }
    func setShowing(_ label: String?, app: String?, pace: ShowPace) -> Bool {
        withText(label) { l, ln, lh in withText(app) { a, an, ah in margin_page_set_showing(page, l, ln, lh, a, an, ah, pace.rawValue) } }
    }
    func setElsewhere(_ label: String?, app: String?) -> Bool {
        withText(label) { l, ln, lh in withText(app) { a, an, ah in margin_page_set_elsewhere(page, l, ln, lh, a, an, ah) } }
    }
    func setMinimized(_ label: String?, app: String?, restorable: Bool) -> Bool {
        withText(label) { l, ln, lh in withText(app) { a, an, ah in margin_page_set_minimized(page, l, ln, lh, a, an, ah, restorable) } }
    }
    func setOutside(_ label: String?, app: String?, why: String?) -> Bool {
        withText(label) { l, ln, lh in withText(app) { a, an, ah in withText(why) { w, wn, wh in margin_page_set_outside(page, l, ln, lh, a, an, ah, w, wn, wh) } } }
    }
    func setFailed(_ label: String?, app: String?, why: String?) -> Bool {
        withText(label) { l, ln, lh in withText(app) { a, an, ah in withText(why) { w, wn, wh in margin_page_set_failed(page, l, ln, lh, a, an, ah, w, wn, wh) } } }
    }
    func setStuck(_ why: String?) -> Bool { withText(why) { margin_page_set_stuck(page, $0, $1, $2) } }
    func setCopySlow(_ on: Bool) -> Bool { margin_page_set_copy_slow(page, on) }
    // A field of Margin's wants the keys (its page's `focus`, kept as it's read), and whether a press on Margin's UI
    // leaves the keyboard where it is now (an app shown, no field of Margin's: core/page/press.rs).
    var fieldKeys: Bool { margin_page_field_keys(page) }
    var keysStay: Bool { margin_page_keys_stay(page) }
    enum HostedSaid { case same, moved, changed }
    func setHosted(_ number: Int?) -> HostedSaid {
        switch margin_page_set_hosted(page, number != nil, Int64(number ?? 0)) {
        case 1: return .moved
        case 2: return .changed
        default: return .same
        }
    }
    // A hosted window its row's close took out of sight (core page `hosted_closed`); true: a hole of it may be open.
    func hostedClosed(_ number: Int) -> Bool { margin_page_hosted_closed(page, Int64(number)) }
    // A split's panes covered by their own loaders while its windows come (core page/cover.rs): the session's list as
    // its JSON (`[{ item, label, app, hold }]`; `[]`: over); true: it changed.
    func setPanesCover(_ json: String) -> Bool {
        var bytes = Array(json.utf8)
        return bytes.withUnsafeMutableBufferPointer { margin_page_set_panes_cover(page, $0.baseAddress, $0.count) }
    }
    // The panes still loading as its page is told them (`{"type":"panesCover","panes":[…]}`).
    var panesCoverMessage: String {
        var len = 0
        guard let p = margin_page_panes_cover_message(page, &len) else { return #"{"type":"panesCover","panes":[]}"# }
        defer { margin_buffer_free(p, len) }
        return String(decoding: UnsafeBufferPointer(start: p, count: len), as: UTF8.self)
    }
    // The hosted window's own corners as the window server draws them (top-left, top-right, bottom-right, bottom-left;
    // nil: unread, square).
    func setHostedCorners(_ corners: [CGFloat]?) {
        guard let corners, corners.count == 4 else { return margin_page_set_hosted_corners(page, nil) }
        let raw = corners.map(Double.init)
        raw.withUnsafeBufferPointer { margin_page_set_hosted_corners(page, $0.baseAddress) }
    }
    // The one hosted window's hole short of the page area: what's behind it in the ground colour (a window-mode app's).
    var backdropGround: Bool { margin_page_backdrop_ground(page) }
    // The holes the last placing cut in the ground, as its page is told them (`{"type":"groundHoles","holes":[…]}`).
    var groundHolesMessage: String {
        var len = 0
        guard let p = margin_page_ground_holes_message(page, &len) else { return #"{"type":"groundHoles","holes":[]}"# }
        defer { margin_buffer_free(p, len) }
        return String(decoding: UnsafeBufferPointer(start: p, count: len), as: UTF8.self)
    }
    func setHostedFrame(_ frame: CGRect?) {
        guard var f = frame?.raw else { return margin_page_set_hosted_frame(page, nil) }
        margin_page_set_hosted_frame(page, &f)
    }
    // Every visible host's window while several are; true: more than their rects changed.
    func setVisible(_ list: [HostShownWindow]) -> Bool {
        let shown = list.map { MarginShown(window: Int64($0.window), rect: $0.rect.raw, z: Int64($0.z), role: $0.role.code, focused: $0.focused) }
        return shown.withUnsafeBufferPointer { margin_page_set_visible(page, $0.baseAddress, $0.count) }
    }
    func setFrames(_ frames: [Int: CGRect]) {
        let list = frames.map { MarginFrame(window: Int64($0.key), rect: $0.value.raw) }
        list.withUnsafeBufferPointer { margin_page_set_frames(page, $0.baseAddress, $0.count) }
    }
    func frame(of window: Int) -> CGRect? {
        var out = MarginRect()
        return margin_page_frame(page, Int64(window), &out) ? CGRect(out) : nil
    }
    func setFollowing(_ on: Bool) -> Bool { margin_page_set_following(page, on) }
    // Its window's bounds read in the follow, each placing (nil: unread): the hole where the window is, never ahead.
    func setFollowFrame(_ frame: CGRect?) {
        guard var f = frame?.raw else { return margin_page_set_follow_frame(page, nil) }
        margin_page_set_follow_frame(page, &f)
    }

    // ---- the page card's state ----

    func settle(now: Double) -> MarginSettled {
        var out = MarginSettled()
        margin_page_settle(page, now, &out)
        return out
    }
    func graceOver() -> MarginSettled {
        var out = MarginSettled()
        margin_page_grace_over(page, &out)
        return out
    }

    // What it holds, at once.
    var read: MarginPageRead {
        var out = MarginPageRead()
        margin_page_read(page, &out)
        return out
    }

    enum Text: UInt8 { case loader = 0, loaderApp, loading, showing, stuck }
    func text(_ which: Text) -> String? {
        var buf = [UInt8](repeating: 0, count: 256)
        var n = buf.withUnsafeMutableBufferPointer { margin_page_text(page, which.rawValue, $0.baseAddress, $0.count) }
        if n > buf.count {
            buf = [UInt8](repeating: 0, count: n)
            n = buf.withUnsafeMutableBufferPointer { margin_page_text(page, which.rawValue, $0.baseAddress, $0.count) }
        }
        return n < 0 ? nil : String(decoding: buf[0..<n], as: UTF8.self)
    }

    // ---- the holes ----

    enum Ground { case none, one(hole: CGRect, radii: [CGFloat]), several([WindowGroundView.Hole]) }
    struct HolePlaced {
        var slot: Bool
        var region: Bool
        var ground: Ground
        var fill: MarginRgba?
    }
    func placeHole(content: CGRect) -> HolePlaced {
        var o = MarginHolePlaced()
        margin_page_place_hole(page, content.raw, &o)
        let ground: Ground
        switch o.ground {
        case 1:
            let r = o.hole.radii
            ground = .one(hole: CGRect(o.hole.rect), radii: [CGFloat(r.0), CGFloat(r.1), CGFloat(r.2), CGFloat(r.3)])
        case 2:
            ground = .several(UnsafeBufferPointer(start: o.holes, count: o.holes_len).map { h in
                let r = h.radii
                return WindowGroundView.Hole(rect: CGRect(h.rect), radii: h.has_radii ? [CGFloat(r.0), CGFloat(r.1), CGFloat(r.2), CGFloat(r.3)] : [])
            })
        default:
            ground = .none
        }
        return HolePlaced(slot: o.slot, region: o.region, ground: ground, fill: o.has_fill ? o.fill : nil)
    }

    var holes: [CGRect] {
        let n = margin_page_holes(page, nil, 0)
        guard n > 0 else { return [] }
        var out = [MarginRect](repeating: MarginRect(), count: n)
        _ = out.withUnsafeMutableBufferPointer { margin_page_holes(page, $0.baseAddress, $0.count) }
        return out.map(CGRect.init)
    }

    var paneHoles: [(rect: CGRect, window: Int, card: Bool)] {
        let n = margin_page_pane_holes(page, nil, 0)
        guard n > 0 else { return [] }
        var out = [MarginPaneHole](repeating: MarginPaneHole(), count: n)
        _ = out.withUnsafeMutableBufferPointer { margin_page_pane_holes(page, $0.baseAddress, $0.count) }
        return out.map { (CGRect($0.rect), Int($0.window), $0.card) }
    }

    // ---- in front ----

    func setYielding(_ number: Int?) -> Bool { margin_page_set_yielding(page, number != nil, Int64(number ?? 0)) }
    func setCovering(_ number: Int?) -> Bool { margin_page_set_covering(page, number != nil, Int64(number ?? 0)) }

    func keepFront(level: Int) -> MarginKeepFront {
        var out = MarginKeepFront()
        margin_page_keep_front(page, Int64(level), &out)
        return out
    }

    // ---- its pointer ----

    var slot: Slot? {
        var v = MarginSlotView()
        return margin_page_slot(page, &v) ? Slot(v) : nil
    }
    var region: CatchRegion {
        var v = MarginCatchView()
        margin_page_catch(page, &v)
        return CatchRegion(v)
    }

    func setButtons(_ controls: CGRect?, fullScreen: Bool) {
        guard var c = controls?.raw else { return margin_page_set_buttons(page, nil, fullScreen) }
        margin_page_set_buttons(page, &c, fullScreen)
    }

    // What a pointer event decided: its way (`pass`: the panel lets it through), whether it's over the content, the
    // position its page is told.
    struct Moved {
        enum Push: Equatable { case at(Double, Double), left(Double, Double) }
        var pass: Bool
        var inside: Bool
        var push: Push?
        init(_ out: MarginPointer) {
            (pass, inside) = (out.pass, out.inside)
            push = out.push == 1 ? .at(out.x, out.y) : out.push == 2 ? .left(out.x, out.y) : nil
        }
    }
    func moved(_ at: CGPoint, content: CGRect, buttonsDown: Bool, now: TimeInterval) -> Moved {
        var out = MarginPointer()
        margin_page_pointer(page, at.margin, content.raw, buttonsDown, now, &out)
        return Moved(out)
    }
    // With no event of its own: told whenever it isn't where the page was last told (core/passthrough.rs `look`).
    func look(_ at: CGPoint, content: CGRect, buttonsDown: Bool, now: TimeInterval) -> Moved {
        var out = MarginPointer()
        margin_page_pointer_look(page, at.margin, content.raw, buttonsDown, now, &out)
        return Moved(out)
    }
    // Over the window no more, wherever it is: whether its page is told so.
    func gone() -> Bool { margin_page_pointer_gone(page) }
    // A sidebar is out over its page: the pointer is followed everywhere.
    var follows: Bool { margin_page_pointer_follows(page) }
    func again(_ at: CGPoint, content: CGRect) -> Bool { margin_page_pointer_again(page, at.margin, content.raw) }
    func gets(_ at: CGPoint) -> Bool { margin_page_gets(page, at.margin) }
    // Where a press goes (the core's: page/press.rs `press_route`), and whether it tells the page it was outside.
    enum PressRoute: UInt8 { case none = 0, caught = 1, tapOrHost = 2, host = 3 }
    func pressRoute(_ at: CGPoint, onHits: Bool, pageArea: CGRect?, card: CGRect?, here: Bool) -> PressRoute {
        var a = pageArea?.raw ?? MarginRect(), c = card?.raw ?? MarginRect()
        let code = withUnsafePointer(to: &a) { ap in
            withUnsafePointer(to: &c) { cp in
                margin_page_press_route(page, at.margin, onHits, pageArea == nil ? nil : ap, card == nil ? nil : cp, here)
            }
        }
        return PressRoute(rawValue: code) ?? .none
    }
    func pressOutside(_ at: CGPoint, inContent: Bool) -> Bool { margin_page_press_outside(page, at.margin, inContent) }
    var ignoring: Bool { margin_page_ignoring(page) }
}

extension HostRole {
    // As the page has it: 0 main, 1 a pane, 2 the card.
    var code: UInt8 { switch self { case .main: 0; case .pane: 1; case .card: 2 } }
}
