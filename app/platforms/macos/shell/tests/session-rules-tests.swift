// The session's smaller rules (part of tests.swift's run): the pin and favourite requests of the library (open and
// reset, each with an item or not, no address, passed over), the profile a page opens in, a host's name outside ASCII, a host's
// logged form, the ground's holes with zero-size and touching rects, the pointer through several holes, the page's layout
// report, the page's words for Safari's own controls, and the keys Safari would read as it starts. (The core's rules alone:
// its own tests, app/shared/core.)
import AppKit
import Foundation

func sessionRulesTests() {
    let echo = Diagnostics.echo
    Diagnostics.echo = { _ in }
    defer { Diagnostics.echo = echo }
    libraryPinRequestTests()
    defaultProfileTests()
    hostNameTests()
    hostIdLogTests()
    groundHoleTests()
    passThroughHoleTests()
    pageLayoutReportTests()
    safariControlTests()
    keysHeldTests()
    sharedListTests()
}

// ---- the lists the core keeps for every shell (app/engines/browsers, margin-core session/engine_op.rs), as read here ----

private func sharedListTests() {
    let operations = SessionRules.constants["engineOperations"] as? [String] ?? []
    check("the shell knows every operation the core asks of the window engine", !operations.isEmpty && Set(operations) == Set(EngineOperation.allCases.map(\.rawValue)), "\(operations)")
    let ids = Browsers.all.map(\.id)
    check("the browsers read from the core's table, each with its app", ids == ["safari", "chrome", "edge", "brave", "firefox"] && Browsers.named("firefox")?.bundles.count == 3
          && Browsers.bundles.contains("org.mozilla.firefox") && Browsers.all.allSatisfy { !$0.app.isEmpty && !$0.name.isEmpty }, "\(ids)")
    let way = { (facts: JSONObject) in SessionRules.call(facts.merging(["rule": "browserWay"]) { $1 })["way"] as? String }
    check("who takes Margin from a folder takes it from the Chrome Web Store too, by a word of its own", Browsers.all.filter { $0.store != nil }.map(\.id) == ["chrome", "edge", "brave"]
          && Browsers.all.allSatisfy { ($0.store == nil) == ($0.developerMode == nil) } && ChromiumSetup.store?.lastPathComponent == ChromiumSetup.extensionId)
    check("the store where it has one, the folder for who has it", way(["store": true, "folder": true]) == "store" && way(["store": true, "folder": true, "linked": true]) == "folder" && way([:]) == "absent")
    check("every browser but the one with tabs of its own has a way to be started", Set(HostTarget.itemBrowsers.map(\.id)) == Set(Browsers.all.filter { !$0.tabbed }.map(\.id)))
}

// ---- the library's pin and favourite requests (HostedSession.handle: openPin, resetPin, openFavorite, resetFavorite) ----

private func libraryPinRequestTests() {
    let s = Sidebar("pin-requests"), r = s.rig, library = s.library
    defer { s.ends(); try? FileManager.default.removeItem(at: s.root) }
    s.add("a.example", "b.example", "pin.example", "fav.example", "shut.example")
    let a = s["a.example"], b = s["b.example"], web = ItemTarget.web(browser: "safari", profile: nil).json
    for name in ["a.example", "b.example"] { r.run { s.pick(name) } }
    let pin = library.perform("pinTab", ["windowId": 1, "tabId": s["pin.example"]]).result as? String ?? ""
    let fav = library.perform("addFavorite", ["windowId": 1, "tabId": s["fav.example"]]).result as? String ?? ""
    check("pin requests: set up: a pin, a favourite, two pages open", !pin.isEmpty && !fav.isEmpty && s.isOpen("a.example") && s.shows("b.example"), "\(pin) \(fav) \(s.said)")
    // One clicked, as the library asks for it (`item`: the item it has open, nil: none yet; `then`: a row picked before its
    // turn): the pages shown and navigated meanwhile (by their items), what the session said, the items made.
    func click(_ type: String, _ item: String?, _ url: String?, then next: String? = nil) -> (shown: [String], moved: [String], said: [String], made: [String]) {
        let mark = r.links.asked.count, done = r.session.done.count, had = Set(library.items().map(\.id)), favorite = type.hasSuffix("Favorite")
        var ask: JSONObject = ["type": type, "windowId": 1, "item": item ?? NSNull(), "target": web, favorite ? "favorite" : "pin": favorite ? fav : pin, "spaceId": s.space]
        ask["url"] = url
        r.run { r.session.request(ask); if let next { s.pick(next) } }
        let asks = r.links.asked.dropFirst(mark)
        return (asks.filter { $0.type == "hostShow" }.compactMap { $0.payload["itemId"] as? String }, asks.filter { $0.type == "hostNavigate" }.compactMap { $0.payload["url"] as? String },
                Array(r.session.done.dropFirst(done)), library.items().map(\.id).filter { !had.contains($0) })
    }

    var did = click("openPin", a, "https://a.example/")
    check("a pin with its item open: that one shown, its page left where it is, no second item", s.shows("a.example") && did.moved.isEmpty && did.made.isEmpty, "\(did) \(s.said)")
    for (type, bound, id) in [("openPin", "pinnedBy", pin), ("openFavorite", "favoriteId", fav), ("resetPin", "pinnedBy", pin)] {
        did = click(type, nil, "https://\(type.lowercased()).example/")
        let its = did.made.first, value = library.items().first { $0.id == its }?.value
        check("\(type) with no item: one made at its address, bound to it, shown", did.made.count == 1 && value?[bound] as? String == id && r.session.shown[1] == its && did.shown == did.made,
              "\(did) \(s.said)")
    }
    r.run { s.pick("b.example") }
    did = click("openPin", nil, nil)
    check("a pin with no item and no address: said, nothing made, what's shown not touched", did.said.contains("openPin: no item made (no address)") && did.made.isEmpty && s.shows("b.example"),
          "\(did) \(s.said)")
    did = click("openPin", a, "https://a.example/", then: "b.example")
    check("a pin passed over before its turn: never seen, the row picked after it shown", did.said.contains("\(a): not shown, \(b) asked for since") && !did.shown.contains(a)
          && s.shows("b.example"), "\(did) \(s.said)")

    for type in ["resetPin", "resetFavorite"] {
        r.run { s.pick("b.example") }
        did = click(type, a, "https://a.example/root")
        let asks = r.links.asked.suffix(2).map(\.type)
        check("\(type), its page wandered off: back at its address first, then shown", did.moved == ["https://a.example/root"] && did.shown == [a] && asks == ["hostNavigate", "hostShow"]
              && s.shows("a.example"), "\(did) \(asks) \(s.said)")
    }
    did = click("resetPin", s["shut.example"], "https://shut.example/")
    check("resetPin, its item not open: opened at its address, not navigated a second time", did.moved.isEmpty && s.shows("shut.example"), "\(did) \(s.said)")
    for item in [a, nil] {
        did = click("resetPin", item, item == nil ? "" : nil)
        check("resetPin with no address, \(item == nil ? "no item" : "its item open"): nothing happens", did.moved.isEmpty && did.shown.isEmpty && did.made.isEmpty && s.shows("shut.example"),
              "\(did) \(s.said)")
    }
    // 2026-11-23: its page flashed before the row picked after it.
    did = click("resetPin", a, "https://a.example/", then: "b.example")
    check("resetPin, another row picked right after: its page back at its address but never seen, that row shown", did.moved == ["https://a.example/"] && !did.shown.contains(a)
          && s.shows("b.example"), "\(did) \(s.said)")
}

// ---- the profile a page with none of its own opens in ----

private func defaultProfileTests() {
    let root = tempFolder("default-profile"), links = FakeHostedLinks(), own = HostedSession.defaultSafariProfile
    defer { try? FileManager.default.removeItem(at: root) }
    let session = HostedSession(library: Library.open(dataRoot: root, background: false), engine: StubLaunchEngine(), links: links)
    let cases: [(what: String, linked: [String], asked: String?, want: String)] = [
        ("a profile of its own: that one", [], "p-x", "p-x"), ("nothing linked: Safari's default", [], nil, own), ("the default's copy linked: the default", ["zz", own, "aa"], nil, own),
        ("only others' linked: the first of them", ["zz", "aa", "mm"], nil, "aa"),
    ]
    for c in cases { links.profiles = c.linked; check("a page's profile, \(c.what)", session.resolve(c.asked) == c.want, "\(session.resolve(c.asked))") }
}

// ---- a host's name outside ASCII (the session's `idna` port; the rest of what makes a web address is the core's own) ----

private func hostNameTests() {
    let yes = ["é.com", "a😀", "ab.שלום", "Ⓐ"], no = ["-é", "aש", "a\u{200D}b"]
    check("a link's host with other letters than ASCII's: a web address only when macOS makes a valid name of it", yes.allSatisfy(SessionRules.idna) && !no.contains(where: SessionRules.idna),
          "\(yes.map(SessionRules.idna)) \(no.map(SessionRules.idna))")
}

// ---- a host's logged form (HostID.description: never a profile's name) ----

private func hostIdLogTests() {
    let logged = { (raw: String) in HostID(raw: raw).description }
    check("host id logged: an app's as its bundle id", logged("com.apple.Notes") == "com.apple.Notes" && logged("app:com.x") == "app:com.x")
    check("host id logged: Safari's default profile, and its other roles", logged("safari:") == "safari:default" && logged("safari:#card") == "safari:default#card" && logged("safari:#pane2") == "safari:default#pane2")
    check("host id logged: a profile by its number (djb2 of its UTF-8, mod 10000)",
          logged("safari:Work") == "safari:p4872" && logged("safari:s-default") == "safari:p8010" && logged("safari:Ünïcødé") == "safari:p9586" && logged("safari:x") == "safari:p7693"
          && logged("safari:" + String(repeating: "z", count: 300)) == "safari:p8205", logged("safari:Work"))
    check("host id logged: a role after the number; a suffix that isn't a role is the profile's",
          logged("safari:Work#card") == "safari:p4872#card" && logged("safari:Work#pane1") == "safari:p4872#pane1" && logged("safari:a#b") == "safari:p3883"
          && logged("safari:Work#pane4") == "safari:p4872#pane4" && logged("safari:Work#pane0") != "safari:p4872#pane0" && !logged("safari:Work#pane0").contains("#"), logged("safari:a#b"))
}

// ---- the ground's holes (MarginWindowController.subtract, groundHoles): zero-size and touching rects ----

private func groundHoleTests() {
    let r = CGRect(x: 0, y: 0, width: 100, height: 100)
    let sub = MarginWindowController.subtract
    check("holes: a zero-size cut leaves the rect whole", sub(r, CGRect(x: 50, y: 50, width: 0, height: 0)) == [r] && sub(r, CGRect(x: 50, y: 0, width: 0, height: 100)) == [r])
    check("holes: a cut touching an edge (sharing it) leaves the rect whole",
          sub(r, CGRect(x: 100, y: 0, width: 50, height: 100)) == [r] && sub(r, CGRect(x: 0, y: -50, width: 100, height: 50)) == [r])
    check("holes: a cut apart leaves it whole, one covering it leaves nothing", sub(r, CGRect(x: 200, y: 200, width: 5, height: 5)) == [r] && sub(r, CGRect(x: -1, y: -1, width: 102, height: 102)).isEmpty)
    check("holes: a cut inside: above, below, left, right of it",
          sub(r, CGRect(x: 10, y: 20, width: 30, height: 40)) == [CGRect(x: 0, y: 0, width: 100, height: 20), CGRect(x: 0, y: 60, width: 100, height: 40), CGRect(x: 0, y: 20, width: 10, height: 40), CGRect(x: 40, y: 20, width: 60, height: 40)])
    check("holes: slivers of half a point or less left out", sub(r, CGRect(x: 0.5, y: 0.4, width: 99, height: 99.1)) == [CGRect(x: 99.5, y: 0.4, width: 0.5, height: 99.1)].filter { $0.width > 0.5 } && sub(r, CGRect(x: 0.6, y: 0, width: 99.4, height: 100)) == [CGRect(x: 0, y: 0, width: 0.6, height: 100)],
          "\(sub(r, CGRect(x: 0.6, y: 0, width: 99.4, height: 100)))")
    let holes = MarginWindowController.groundHoles
    let a = (rect: r, radii: [CGFloat]([6, 6, 6, 6])), touching = (rect: CGRect(x: 100, y: 0, width: 50, height: 100), radii: [CGFloat]([1, 2, 3, 4]))
    check("holes: touching holes both whole, each with its corners", holes([a, touching]) == [WindowGroundView.Hole(rect: a.rect, radii: a.radii), WindowGroundView.Hole(rect: touching.rect, radii: touching.radii)])
    check("holes: the same rect twice: the second leaves nothing", holes([a, a]) == [WindowGroundView.Hole(rect: r, radii: a.radii)])
    let zero = (rect: CGRect(x: 10, y: 10, width: 0, height: 0), radii: [CGFloat]([2, 2, 2, 2]))
    check("holes: a zero-size hole kept as it is, with its corners (nothing to cut it), and it cuts nothing after it",
          holes([a, zero]) == [WindowGroundView.Hole(rect: r, radii: a.radii), WindowGroundView.Hole(rect: zero.rect, radii: zero.radii)]
          && holes([zero, a]) == [WindowGroundView.Hole(rect: zero.rect, radii: zero.radii), WindowGroundView.Hole(rect: r, radii: a.radii)])
    let card = (rect: CGRect(x: 50, y: 50, width: 100, height: 100), radii: [CGFloat]([9, 9, 9, 9]))
    check("holes: an overlap: the later one's pieces, square", holes([a, card]) == [WindowGroundView.Hole(rect: r, radii: a.radii), WindowGroundView.Hole(rect: CGRect(x: 50, y: 100, width: 100, height: 50), radii: []),
                                                                                       WindowGroundView.Hole(rect: CGRect(x: 100, y: 50, width: 50, height: 50), radii: [])], "\(holes([a, card]))")
}

// ---- the pointer through several holes (PassThrough with `holes`, CatchRegion) ----

private func passThroughHoleTests() {
    let rect = CGRect(x: 100, y: 50, width: 400, height: 300)
    let left = CGRect(x: 100, y: 50, width: 196, height: 300), right = CGRect(x: 304, y: 50, width: 196, height: 300)
    var slot = Slot(rect: rect, holes: [left, right])
    let gets = { (x: CGFloat, y: CGFloat) in PassThrough.pageGets(CGPoint(x: x, y: y), slot) }
    check("pass-through holes: in a hole: the page's; in the gap between them: Margin's", gets(150, 100) && gets(400, 100) && !gets(300, 100))
    check("pass-through holes: a hole's edges as CGRect.contains (min in, max out)", gets(100, 50) && !gets(296, 100) && gets(304, 100) && !gets(500, 100) && !gets(150, 350))
    slot.holes = []
    check("pass-through holes: none (a card's content only, none open): Margin's everywhere", !gets(150, 100) && !gets(400, 100))
    slot.holes = [CGRect(x: 0, y: 0, width: 1000, height: 1000)]
    check("pass-through holes: a hole past the slot: only the slot's part", gets(150, 100) && !gets(50, 100) && !gets(600, 100))
    slot.holes = [CGRect(x: 150, y: 100, width: 0, height: 0), CGRect(x: 150, y: 100, width: 50, height: 0)]
    check("pass-through holes: zero-size holes take nothing", !gets(150, 100) && !gets(175, 100))
    slot.holes = [left, right]
    slot.hits = [CGRect(x: 120, y: 60, width: 20, height: 20)]
    check("pass-through holes: something drawn over a hole: Margin's", !gets(130, 70) && gets(150, 100))
    slot.hits = []
    slot.radius = 20
    check("pass-through holes: the slot's rounded corner still the theme's in a hole", !gets(101, 51) && gets(110, 80) && gets(400, 200))
    slot.captureAll = true
    check("pass-through holes: the whole window asked: Margin's", !gets(150, 100))
    slot.captureAll = false
    slot.radius = 0
    // The catch region: the holes in the frame's coordinates, cut to the slot, empty ones left out.
    let frame = CGRect(x: 50, y: 25, width: 600, height: 400)
    slot.holes = [left, right, CGRect(x: 120, y: 60, width: 0, height: 10), CGRect(x: 0, y: 0, width: 120, height: 60)]
    let region = CatchRegion.of(frame: frame, slot: slot)
    check("pass-through holes: the catch region's holes: offset into the frame, cut to the slot, empty ones gone",
          region.holes == [CGRect(x: 50, y: 25, width: 196, height: 300), CGRect(x: 254, y: 25, width: 196, height: 300), CGRect(x: 50, y: 25, width: 20, height: 10)], "\(String(describing: region.holes))")
    let probes = [(150, 100), (300, 100), (400, 100), (110, 55), (130, 70), (600, 300), (99, 49)].map { CGPoint(x: CGFloat($0.0), y: CGFloat($0.1)) }
    check("pass-through holes: the catch region fills exactly what the page doesn't get",
          probes.allSatisfy { region.contains(CGPoint(x: $0.x - frame.minX, y: $0.y - frame.minY), in: frame.size) == !PassThrough.pageGets($0, slot) })
    slot.holes = nil
    check("pass-through holes: no holes (one host): the whole slot", gets(300, 100) && CatchRegion.of(frame: frame, slot: slot).holes == nil)
}

// ---- the page's layout report (PageLayout(geometry:)) ----

private func pageLayoutReportTests() {
    let base: JSONObject = ["insets": ["left": 260, "top": 8, "right": 8, "bottom": 8], "container": ["width": 1512, "height": 949]]
    func layout(_ extra: JSONObject) -> PageLayout? {
        var g = base
        for (k, v) in extra { g[k] = v }
        return PageLayout(geometry: g)
    }
    let bare = layout([:])
    check("layout report: only insets and a size: no radius, four of it, full screen, no fills, no split",
          bare?.radius == 0 && bare?.radii == [0, 0, 0, 0] && bare?.mode == "fullscreen" && bare?.fills == [] && bare?.split == nil && bare?.panes == [] && bare?.outside == false && bare?.hosted == false)
    check("layout report: a negative radius kept from going below 0, the radii as given or four of the radius",
          layout(["radius": -3])?.radius == 0 && layout(["radius": -3])?.radii == [-3, -3, -3, -3] && layout(["radius": 4, "radii": [1, 2, 3]])?.radii == [4, 4, 4, 4]
          && layout(["radius": 4, "radii": [1, "2", 3, 4, 5]])?.radii == [1, 3, 4, 5])
    check("layout report: pageOutside and pageHosted as Swift reads a bool (a number 1 is one)",
          layout(["pageOutside": NSNumber(value: 1), "pageHosted": true])?.outside == true && layout(["pageOutside": NSNumber(value: 1), "pageHosted": true])?.hosted == true
          && layout(["pageOutside": "true", "pageHosted": NSNumber(value: 2)])?.outside == false && layout(["pageOutside": "true", "pageHosted": NSNumber(value: 2)])?.hosted == false)
    check("layout report: a mode that isn't a string: full screen", layout(["mode": 3])?.mode == "fullscreen" && layout(["mode": "windowed"])?.mode == "windowed")
    let fills = layout(["fills": ["#111", 2, String(repeating: "c", count: 81), "#444", "#555"]])?.fills
    check("layout report: fills: the first four, one that isn't a string or is past 80 characters empty", fills == ["#111", "", "", "#444"], "\(String(describing: fills))")
    check("layout report: fills: fewer than four: none", layout(["fills": ["#111", "#222"]])?.fills == [])
    check("layout report: fills: 80 at most counted in Unicode scalars (80 characters of 160 scalars: not said)",
          layout(["fills": [String(repeating: "e\u{301}", count: 80), "a", "b", "c"]])?.fills.first == "" && layout(["fills": [String(repeating: "e\u{301}", count: 40), "a", "b", "c"]])?.fills.first?.count == 40)
    let pane = { (id: Any, rect: [Any]) -> JSONObject in ["id": id, "rect": rect] }
    let two = layout(["split": "sp-1", "panes": [pane("a", [260, 8, 600, 900]), pane("b:c.d_e-f", [870, 8, 600, 900])]])
    check("layout report: a split of two panes, each its item and box", two?.split == "sp-1" && two?.panes == [PagePane(item: "a", rect: CGRect(x: 260, y: 8, width: 600, height: 900)), PagePane(item: "b:c.d_e-f", rect: CGRect(x: 870, y: 8, width: 600, height: 900))])
    let refused: [JSONObject] = [
        ["split": "sp-1", "panes": [pane("a", [0, 0, 1, 1])]],
        ["split": "sp-1", "panes": (0..<17).map { pane("p\($0)", [0, 0, 1, 1]) }],
        ["split": "sp-1", "panes": [pane("a", [0, 0, 1, 1]), pane("a", [2, 0, 1, 1])]],
        ["split": "sp-1", "panes": [pane("a", [0, 0, 1, 1]), pane("b", [2, 0, 0, 1])]],
        ["split": "sp-1", "panes": [pane("a", [0, 0, 1, 1]), pane("b", [2, 0, 1])]],
        ["split": "sp-1", "panes": [pane("a", [0, 0, 1, 1]), pane("b", [2, 0, 1, true])]],
        ["split": "sp-1", "panes": [pane("a", [0, 0, 1, 1]), pane("b c", [2, 0, 1, 1])]],
        ["split": "sp-1", "panes": [pane("a", [0, 0, 1, 1]), pane("é", [2, 0, 1, 1])]],
        ["split": "sp-1", "panes": [pane("a", [0, 0, 1, 1]), pane("", [2, 0, 1, 1])]],
        ["split": "sp-1", "panes": [pane("a", [0, 0, 1, 1]), pane(String(repeating: "x", count: 257), [2, 0, 1, 1])]],
        ["split": "sp 1", "panes": [pane("a", [0, 0, 1, 1]), pane("b", [2, 0, 1, 1])]],
        ["split": 7, "panes": [pane("a", [0, 0, 1, 1]), pane("b", [2, 0, 1, 1])]],
        ["split": "sp-1", "panes": "a"],
    ]
    let said = refused.map { layout($0).map { $0.split == nil && $0.panes.isEmpty } ?? false }
    // (A split tree, docs/FLEX-SPLIT.md step 3: up to 16 panes, read through the core's typed struct in order.)
    let most = layout(["split": "sp-1", "panes": (0..<16).map { pane("p\($0)", [$0 * 10, 0, 9, 9]) }])
    check("layout report: a split of sixteen panes (the most), each its item and box in order",
          most?.panes.count == 16 && most?.panes.last == PagePane(item: "p15", rect: CGRect(x: 150, y: 0, width: 9, height: 9))
          && most?.panes.map(\.item) == (0..<16).map { "p\($0)" }, "\(String(describing: most?.panes.count))")
    check("layout report: not a split (one pane or seventeen, an item twice, an empty box, three numbers, a bool, an id with a space, non-ASCII, empty, past 256, a bad split id): none, the layout kept",
          said.allSatisfy { $0 }, "\(said)")
    check("layout report: a 256-character item id is one", layout(["split": "s", "panes": [pane(String(repeating: "x", count: 256), [0, 0, 1, 1]), pane("b", [2, 0, 1, 1])]])?.panes.count == 2)
    check("layout report: not a report: a negative size, insets that aren't numbers", layout(["container": ["width": -1, "height": 10]]) == nil && layout(["insets": ["left": "0", "top": 0, "right": 0, "bottom": 0]]) == nil)
}

// ---- what the page may ask of Safari's own controls (SafariChrome.swift) ----

private func safariControlTests() {
    func settings(_ title: String, on host: String) -> Bool { SafariTool.permissions.matches(menu: "Safari", title: title, host: host) }
    check("Safari's controls: a menu item only by its own menu and name, a site's settings only for the site shown",
          settings("Settings for example.org…", on: "www.example.org") && !settings("Settings for other.org…", on: "example.org")
          && SafariTool.console.matches(menu: "Develop", title: "Show JavaScript Console", host: "example.org")
          && !SafariTool.inspector.matches(menu: "History", title: "Show Web Inspector", host: "example.org"))
    check("Safari's controls: only the ones there are, an extension's button only by its whole id", SafariTool("permissions", id: nil) == .permissions && SafariTool("press", id: nil) == nil
          && SafariTool("extension", id: "Reload") == nil && SafariTool("extension", id: "com.example.extension.action") == .button("com.example.extension.action")
          && SafariTool.extensionID("WebExtension-com.example.app.Extension (ABCDE12345)") && !SafariTool.extensionID("My extension v1.0 (Beta)"))
    check("Safari's controls: a picture that isn't one never gets to the clipboard",
          MarginWindowController.toolbarPicture("data:image/jpeg;base64,QUJD") == nil && MarginWindowController.toolbarPicture("https://example.org/") == nil)
    // Capture Text: the words of a picture of a page, a line each, top to bottom.
    func picture(_ lines: [String]) -> String {
        let size = NSSize(width: 700, height: 300)
        let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 700, pixelsHigh: 300, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
        NSColor.white.setFill()
        NSRect(origin: .zero, size: size).fill()
        for (i, line) in lines.enumerated() { (line as NSString).draw(at: NSPoint(x: 40, y: 200 - 90 * i), withAttributes: [.font: NSFont.systemFont(ofSize: 40), .foregroundColor: NSColor.black]) }
        NSGraphicsContext.restoreGraphicsState()
        return "data:image/png;base64," + (bitmap.representation(using: .png, properties: [:]) ?? Data()).base64EncodedString()
    }
    let words = MarginWindowController.toolbarPicture(picture(["Morning market", "Fresh bread daily"])).flatMap { PageText.lines(in: $0.bytes) }
    let blank = MarginWindowController.toolbarPicture(picture([])).flatMap { PageText.lines(in: $0.bytes) }
    check("Capture Text: a page's words, a line each; none in an empty one; what isn't a picture isn't read",
          words == ["Morning market", "Fresh bread daily"] && blank == [] && PageText.lines(in: Data("no picture".utf8)) == nil, "\(String(describing: words)) \(String(describing: blank))")
    check("Share: the button's box as the page says it, else none", PageShare.box([10, 20, 30, 26]) == CGRect(x: 10, y: 20, width: 30, height: 26)
          && PageShare.box([10, 20, 0, 26]) == nil && PageShare.box([10, 20, 30]) == nil && PageShare.box("10,20,30,26") == nil)
}

// ---- the keys Safari would read as it starts (HostedSession.keysHeld) ----

private func keysHeldTests() {
    let s = Sidebar("keys-held"), r = s.rig, w = r.w
    defer { s.ends(); try? FileManager.default.removeItem(at: s.root) }
    s.add("a.example")
    w.held = ["⌥", "⌘"]
    w.after(1) { w.held = [] }
    var started: Double?
    w.onCall = { if started == nil, $0.hasPrefix("launch") { started = w.clock } }
    let t0 = w.clock
    r.run { s.pick("a.example") }
    w.onCall = nil
    let said = r.window.keysSaid
    check("a first page picked with keys held: its loader says to let go of them, and Safari starts once they are", said.map(\.keys) == [["⌥", "⌘"], nil] && said.first?.app == "Safari"
          && (started ?? 0) >= t0 + 1 && s.shows("a.example"),
          "\(said) \(String(describing: started)) from \(t0) \(s.said)")
}
