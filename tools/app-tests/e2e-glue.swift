// Margin as the app, joined up, end to end (part of e2e.swift's run; app/platforms/macos/shell/HostedSession.swift,
// ShellHostedGlue.swift, ShellHost.swift `join`): the real shell, its library in a temporary folder, the session and the
// host engine, Margin's own window with the real page off every display (never key, the app never active), and the real
// link to fake-extension.mts as Safari's default profile's copy. In macOS's place the window manager the engine's own tests
// run on (app/platforms/macos/shell/tests/fake-host-world.swift), by the real clock: every app's and Safari's window is
// its, on one Desktop; no app is started, and no real window but Margin's two is made or moved.
//
// What it follows: the first run (nothing to import) makes a space and opens the UI's space editor; an app picked in the
// palette (the page's `app.open`) is an item of the space, its window laid over Margin's page area by Margin's own layout
// (pageHosted, the sidebar docked): the page card `loading` (opaque, the theme's own loader) while the app starts, then
// `shown`: the page area a hole (the window's own picture see-through there, the ground and the theme's frame round it),
// the pointer through it to the app but for the frame, the rounded corners and what the theme draws over it; a typed address
// (the page's `newTab`) is a web item: Safari started with no Dock icon, a window asked of the copy (`newWindow`), and the
// item's tab (`hostShow`); a switch between two that are open only raises a window, no loader; a second web item is a tab
// switch only; an app of a size of its own (Calculator) lies in the middle, its buttons covered; ⌘T with a hosted app in
// front draws the palette over the page area, the pointer there Margin's, and Escape gives the app the keys again; the
// sidebar's edge dragged in the page (its real handle, pointer events): the app follows it, and is laid out once at the
// end; Keep open off: the sidebar comes out over the app; hover and the + menu while the app keeps its keys; ⌘Q with a
// hosted app in front is Margin's prompt, and quitting quits what Margin started and leaves the person's own apps alone.
import AppKit
import MarginCore
import UniformTypeIdentifiers
import WebKit

// Margin joined as the app joins it, for every scenario that hosts: its windows on a Desktop with ordinary windows over
// their page area (`onDesktop`); `harness`: the Dock, the menu bar and the Desktops, the person's here, are left alone.
final class HostedMargin {
  // Off every display, its top right under the menu bar of the stand-in's display there.
  static let frame = CGRect(x: -20000, y: 34, width: 1200, height: 800)
  // Where Safari opens a window its copy asks for.
  static let copysWindow = CGRect(x: -19900, y: 134, width: 800, height: 600)
  static let safari = HostTarget.safariWindow("s-default").id

  let world = FakeHostWorld(real: true), apps = ScriptedApps(), keys = FakeKeys(), root: URL, link: SocketLink, shell: Shell, engine: HostEngine
  let made: MarginWindows, session: HostedSession
  var library: Library { shell.library }
  private(set) var windowOf: [Int: Int] = [:] // a window's id to its copy → its number
  let door = StandInDoor()
  private(set) var popups: [String: Int] = [:] // a private page's window, by its item
  private var bases: [Int] = [], stopped = false // (each Margin window's, the last opened last)
  private var base: Int { shell.hosted?.hostingWindow.flatMap { id in made.controllers.first { $0.id == id }?.window.windowNumber } ?? bases.last ?? 0 }

  init(_ name: String, session its: HostedSession.Options = HostedSession.Options(), _ set: (inout Shell.Options) -> Void = { _ in }) {
    root = FileManager.default.temporaryDirectory.appendingPathComponent("margin-e2e-\(name)-\(UUID().uuidString)")
    var options = Shell.Options(), its = its
    its.readyAhead = true // (as the app has it)
    options.harness = true
    options.root = URL(fileURLWithPath: env["MARGIN_APP_ROOT"]!)
    options.dataRoot = root
    // (No installed apps read: the Mac's folders and Spotlight left alone, the icons' cache a temporary one.)
    options.appCatalog.folders = []
    options.appCatalog.spotlight = false
    options.appCatalog.icons = AppIconCache(folder: root.appendingPathComponent("icons"))
    options.hostedOptions = its
    set(&options)
    link = SocketLink(dispatch: FakeDispatch(), safariSince: { nil }, wake: Notification.Name("com.unibox.margin.test.\(name).\(ProcessInfo.processInfo.processIdentifier)"))
    shell = Shell(link: link, apps: apps, hotKeys: keys, options: options)
    var host = HostEngine.Options()
    host.every = 0.01
    host.safariBareArguments = { (FakeHostWorld.bareSafari, "a test's") }
    // (Margin's own process and windows are real here: none of the stand-in's has a number of theirs.)
    (world.nextWindow, world.nextPid) = (1_500_000_000, 900_000)
    world.otherScreens = [HostScreen(all: CGRect(x: Self.frame.minX, y: 0, width: Self.frame.width, height: Self.frame.maxY), free: Self.frame, bar: Self.frame.minY)]
    engine = HostEngine(system: world, marker: nil, options: host, pid: FakeHostWorld.own, observation: world)
    shell.host = engine
    shell.start()
    made = shell.makeMarginWindows(options: .init(onDesktop: true, harness: true))
    session = shell.hosted!
    let (world, engine) = (world, engine)
    session.marginActive = { world.front == FakeHostWorld.own }
    session.activateMargin = { world.comesFront(FakeHostWorld.own) }
    session.safariActive = { world.front.flatMap { world.apps[$0]?.bundle } == FakeHostWorld.safari }
    (engine.goesToo, engine.unhides) = ({}, {}) // (this process is never hidden)
    let (told, several, restack, coming) = (engine.hostedWindow, engine.hostedWindows, engine.restack, engine.coming)
    engine.hostedWindow = { [weak self] in told?($0); self?.stands() }
    engine.hostedWindows = { [weak self] in several?($0); self?.stands() }
    engine.restack = { [weak self] in restack?(); self?.stands() }
    engine.coming = { [weak self] in coming?($0); self?.stands() }
    world.onFrontApp = { [weak self] pid in
      self?.made.onFrontApp?(pid)
      self?.apps.bringToFront(pid == FakeHostWorld.own ? ProcessInfo.processInfo.processIdentifier : pid)
    }
  }

  // The stand-in copy linked as Safari's default profile's, `windows` its own already; the windows it opens and closes are
  // opened and closed in the window manager too.
  // `privately`: whether it's let into Safari's private windows (nil: a copy that knows nothing of them).
  func links(_ fake: Fake, windows: [JSONObject] = [], first: Bool = true, privately: Bool? = nil) async -> Bool {
    if privately != nil { engine.privateDoor = door }
    fake.heard = { [weak self] e in
      guard let self, let id = int(e["windowId"]), case let pid = world.pid(FakeHostWorld.safari), pid != 0 else { return }
      if e["ev"] as? String == "made" { windowOf[id] = world.newWindow(of: pid, Self.copysWindow) }
      if e["ev"] as? String == "privateMade", let item = e["item"] as? String, let at = e["payload"] as? JSONObject,
         let x = num(at["left"]), let y = num(at["top"]), let w = num(at["width"]), let h = num(at["height"]) {
        let n = world.newWindow(of: pid, CGRect(x: x, y: y, width: w, height: h))
        popups[item] = n
        door.popups.insert(n)
        world.toolbars.remove(n)
      }
      if e["ev"] as? String == "closed", let n = windowOf.removeValue(forKey: id) { world.closeWindow(n) }
    }
    if first {
      guard await until(3, { self.link.port != nil }) else { return false }
      fake.tell(["do": "wantLink"])
      guard await until(3, { fake.first("wantLink") != nil }), let nonce = fake.first("wantLink")?["nonce"] as? String else { return false }
      link.wantLink(nonce: nonce)
      guard await until(3, { fake.first("link") != nil }) else { return false }
    }
    let f = Self.copysWindow
    var connect: JSONObject = ["do": "connect", "id": "S", "profile": "s-default", "windows": windows, "newWindow": ["left": f.minX, "top": f.minY, "width": f.width, "height": f.height]]
    if let privately { connect["privately"] = privately }
    fake.tell(connect)
    return await until(5, { self.shell.isLinked("safari:s-default") })
  }

  // One of Margin's windows, its base and its panel in the window manager too. (`from`, `palette`, `new`, `private`: as ⌘N's and
  // ⇧⌘N's are opened.)
  func open(from: Int? = nil, palette: Bool = false, new: Bool = false, private isPrivate: Bool = false, _ set: (inout MarginWindowController.Options) -> Void = { _ in }) -> MarginWindowController {
    var o = MarginWindowController.Options()
    (o.front, o.frame) = (made.options.front, Self.frame)
    set(&o)
    let c = made.open(o, from: from, palette: palette, new: new, private: isPrivate), world = world
    c.hostedBounds = { world.bounds(window: $0) }
    c.hostedPid = { world.wins[$0]?.pid }
    c.appActive = { world.front == FakeHostWorld.own }
    let base = c.window.windowNumber
    bases.append(base)
    for (n, layer) in [(base, 0), (c.panel.windowNumber, 1)] {
      var w = FakeHostWorld.Win(pid: FakeHostWorld.own, spaces: [FakeHostWorld.marginSpace], frame: Self.frame)
      (w.layer, w.canFullScreen) = (layer, false)
      world.wins[n] = w
    }
    for n in [FakeHostWorld.marginWindow, FakeHostWorld.marginPanel] { world.wins[n] = nil }
    (world.main[FakeHostWorld.own], world.focused[FakeHostWorld.own]) = (base, c.panel.windowNumber)
    return c
  }
  // Its base right under what's shown, over everything else it holds (MarginWindowController `stand`; a harness orders no
  // real window).
  private func stands() {
    let held = world.order().filter(engine.heldWindows.contains), shown = engine.visible.keys.compactMap { engine.hosts[$0]?.window }
    if let last = held.last(where: shown.contains) { world.puts(base, under: last) } else if let first = held.first { world.puts(base, over: first) }
  }

  // An app in front (its Dock icon, ⌘Tab), and the shell's look at it.
  func front(_ pid: pid_t) async {
    world.personTabs(to: pid)
    _ = await until(2) { self.apps.frontPid == (pid == FakeHostWorld.own ? ProcessInfo.processInfo.processIdentifier : pid) }
    shell.track()
  }
  func pid(_ id: HostID) -> pid_t { engine.hosts[id]?.pid ?? 0 }
  func window(_ id: HostID) -> Int { engine.hosts[id]?.window ?? 0 }
  func bounds(_ id: HostID) -> CGRect { world.bounds(window: window(id)) ?? .null }
  // In view: in front of Margin's base, not under it.
  func over(_ id: HostID) -> Bool { world.inFront(window(id), of: base) == true }
  // The windows of apps in view over Margin's base, the front one first.
  var seen: [Int] { Array(world.order().prefix { $0 != base }.filter { world.wins[$0]?.pid != FakeHostWorld.own }) }
  // Whether its window lies where it should over its part of the page (docs/WINDOWED-HOSTING.md): an app's 4 pt past it on
  // every side, one of a size of its own in the middle; a page's one point past its sides and below, its title bar above it;
  // none above the menu bar.
  func rests(_ id: HostID, over pane: CGRect) -> Bool { engine.near(bounds(id), place(id, over: pane)) }
  func place(_ id: HostID, over pane: CGRect) -> CGRect {
    let its = bounds(id)
    var f = pane.insetBy(dx: -HostEngine.crop, dy: -HostEngine.crop)
    if engine.hosts[id]?.isCopys == true {
      let top = world.pageTop(window(id)) + 1
      f = CGRect(x: pane.minX - HostEngine.line, y: pane.minY - top, width: pane.width + 2 * HostEngine.line, height: pane.height + top + HostEngine.line) // (started with square corners)
    } else if world.wins[window(id)]?.resizable == false {
      f = CGRect(x: (f.midX - its.width / 2).rounded(), y: (f.midY - its.height / 2).rounded(), width: its.width, height: its.height)
    }
    let top = Self.frame.minY + 1
    return f.minY < top ? CGRect(x: f.minX, y: top, width: f.width, height: f.maxY - top) : f
  }

  // Margin quits (already done: `quit`), and what it kept goes.
  func quit() { stopped = true }
  func ends() {
    made.closeAll()
    if !stopped { stopped = true; shell.stop {} }
    try? FileManager.default.removeItem(at: root)
  }
}

// Its browser's private windows, by hand: what has no address field (a page's popup), and a pick of its menu's New Private Window.
final class StandInDoor: PrivateDoor, @unchecked Sendable {
  var popups: Set<Int> = []
  var picks: @MainActor () -> Void = {}
  func menu(_ pid: pid_t, key: String, press: Bool) async -> PrivateMenu {
    if press { await MainActor.run { picks() } }
    return .ready
  }
  func enters(_ address: String, _ pid: pid_t, window: Int) async -> Bool { true }
  func startsAgain(_ pid: pid_t, at address: String) async -> Bool { false }
  func browses(_ pid: pid_t, window: Int) async -> Bool? { !popups.contains(window) }
}

// The window server's own picture of one of this process's windows (CGWindowListCreateImage of that window alone, as
// tools/glass-shots: no Screen Recording, and it pictures a window off every display), as alpha at points of the
// window (top left, points). What the hosted window would show through is where it's 0. Nil: no picture.
@MainActor
func windowAlpha(_ window: NSWindow, at points: [CGPoint]) -> [Int]? {
  typealias Create = @convention(c) (CGRect, UInt32, UInt32, UInt32) -> Unmanaged<CGImage>?
  guard let symbol = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CGWindowListCreateImage"),
        let image = unsafeBitCast(symbol, to: Create.self)(.null, 8, UInt32(window.windowNumber), 1 | 16)?.takeRetainedValue(), image.width > 0, image.height > 0,
        let ctx = CGContext(data: nil, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: image.width * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue), let data = ctx.data else { return nil }
  ctx.clear(CGRect(x: 0, y: 0, width: image.width, height: image.height))
  ctx.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
  let bytes = data.assumingMemoryBound(to: UInt8.self)
  let sx = CGFloat(image.width) / window.frame.width, sy = CGFloat(image.height) / window.frame.height
  return points.map { p in
    let x = min(image.width - 1, max(0, Int(p.x * sx))), y = min(image.height - 1, max(0, Int(p.y * sy)))
    return Int(bytes[(y * image.width + x) * 4 + 3]) // (memory's first row is the top)
  }
}

// A real key press (an NSEvent to the window: never through the window server, so it reaches nothing of the person's).
func key(_ window: NSWindow, _ characters: String, code: UInt16) {
  for type in [NSEvent.EventType.keyDown, .keyUp] {
    if let e = NSEvent.keyEvent(with: type, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                context: nil, characters: characters, charactersIgnoringModifiers: characters, isARepeat: false, keyCode: code) {
      window.sendEvent(e)
    }
  }
}

// A point of the sidebar where a press does nothing (no row, button, field, handle or drag region under it), in the
// content (top left); as the dev hook's `say: spot` finds one for check10.
@MainActor
func emptySidebarSpot(_ web: WKWebView) async -> CGPoint? {
  let found = await js(web, """
    // (The double-click's own rule, as the dev hook's `say: spot`: app/shared/ui/empty.ts.)
    if (window.marginApp && marginApp.devEmptySpot) { const s = marginApp.devEmptySpot(); return s === 'none' ? null : s.split(',').map(Number); }
    const page = document.querySelector('m-page')?.getBoundingClientRect();
    if (!page || page.left < 40) return null;
    const busy = 'a, button, input, textarea, select, [contenteditable], [m-action], [m-input], [m-drag], [m-resize], [m-drag-region], [m-rename], [m-editor], [m-menu], [m-notice], [m-prompt], [m-window-controls], [draggable="true"], [role="button"], [tabindex]';
    for (const x of [page.left / 2, page.left * 0.3, page.left * 0.7]) {
      for (let y = innerHeight - 90; y > 90; y -= 12) {
        const el = document.elementFromPoint(x, y);
        if (el && !el.closest(busy) && !el.closest('m-page')) return [x, y];
      }
    }
    return null;
    """) as? [Double]
  return found.map { CGPoint(x: $0[0], y: $0[1]) }
}

@MainActor
// The messages Margin's window pushed, each without the number a layout push carries (`"seq":n,`, fix/split-smooth:
// the page's drawn word answers it), for the checks that compare a message's whole text.
func unseq(_ pushed: [String]) -> [String] {
  pushed.map { $0.replacingOccurrences(of: #"\"seq\":[0-9]+,"#, with: "", options: .regularExpression) }
}

func glueScenario() async {
  func check(_ label: String, _ ok: Bool, _ detail: @autoclosure () -> String = "") { e2eCheck("glue: \(label)", ok, detail()) }
  let fake = Fake()
  do { try fake.start() } catch { return check("fake extension starts", false) }
  defer { fake.stop() }
  guard await until(5, { fake.first("ready") != nil }) else { return check("fake extension starts", false) }
  // Keep the preference local. The final key goes through AppKit as it does in Margin.
  final class Quit { var asks = true; var asked = 0 }
  let quit = Quit()
  // (The default browser's start at launch, before anything is picked: the "at launch" scenario's. Here Safari starts for its first page.)
  var its = HostedSession.Options()
  its.preparesBrowser = false
  let h = HostedMargin("glue", session: its) { options in
    options.asksBeforeQuit = { quit.asks }
    options.setAskBeforeQuit = { quit.asks = $0 }
    options.quit = { quit.asked += 1; Shell.requestTermination() }
  }
  defer { h.ends() }
  let world = h.world, shell = h.shell, keys = h.keys, made = h.made, library = h.library, session = h.session, engine = h.engine
  // (The person's own app, open beside Margin all along.)
  world.installed.insert("test.mail")
  let mail = world.start("test.mail")

  // ---- Safari's default profile's copy linked, with a window of the person's (never drawn over) ----
  let theirs: JSONObject = ["windowId": 1, "left": -20000, "top": -20000, "width": 1200, "height": 800, "state": "normal", "focused": true]
  guard await h.links(fake, windows: [theirs]) else { return check("the copy linked", false) }

  // ---- the first run: a space made, the UI's editor open for it ----
  check("the windows draw the library", made.source is LibraryWindowSource)
  // (Keep open on, as most of what follows was written for: the sidebar docked beside the hosted app, its edge dragged.
  // Off, while an app is hosted: the block "Keep open off while an app is hosted" below.)
  _ = made.source.perform("updateSettings", ["patch": ["sidebarPinnedOpen": true]])
  let c = h.open { $0.pageOutAfter = 0.2 }
  c.visible = { true }
  // (Off every display WebKit takes the page for hidden and stops drawing after its first frame: not this view, so the
  // window server's picture of the window has what the page draws now, and the loader's fade runs. As tools/glass-shots.)
  do {
    typealias SetBool = @convention(c) (AnyObject, Selector, Bool) -> Void
    let sel = NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")
    if c.webView.responds(to: sel), let imp = class_getMethodImplementation(type(of: c.webView), sel) { unsafeBitCast(imp, to: SetBool.self)(c.webView, sel, false) }
  }
  guard await until(15, { c.isReady }) else { return check("Margin's window's page drawn", false) }
  let first = library.spaces().first?.id ?? ""
  check("the first run, nothing imported: one space, Personal", library.spaces().count == 1 && library.spaces().first?.value["name"] as? String == "Personal")
  check("its page asked to open the UI's space editor for it", c.pushed.contains { $0.contains("edit-space") && $0.contains(first) })
  check("the space editor open in the page", await waitJS(c.webView, "return !!document.querySelector('[m-input=\"space-name\"]')"))
  // (Closed with Escape in its field, as a person would: in window mode the sidebar stays docked, so an editor left open
  // keeps its field, and Margin's window, in front of the hosted app.)
  _ = await js(c.webView, "document.querySelector('[m-input=\"space-name\"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true")
  check("the space editor closed (Escape)", await waitJS(c.webView, "return !document.querySelector('[m-input=\"space-name\"]')"))

  // ---- on its Desktop, nothing hosted ----
  let emptyLauncher = await waitJS(c.webView, "return !!document.querySelector('.launcher')")
  let emptyRoot = await waitJS(c.webView, "return document.querySelector('.arcadia')?.getAttribute('m-page-state') === 'empty' && !document.querySelector('.arcadia').hasAttribute('m-starting')")
  check("nothing hosted: the page area the theme's launcher, the window's own ground, never a see-through hole, the pointer Margin's everywhere",
        emptyLauncher && emptyRoot && c.window.pageRect != nil && c.pageState == .empty && c.hole == nil && c.slot == nil && !c.ground.isShown && c.panel.backgroundColor == .windowBackgroundColor
          && c.pageHello().contains(#""pageState":"empty""#) && c.pageHello().contains(#""mode":"fullscreen""#))
  check("Margin on its Desktop: a base with no title bar that never has the keys nor is the main window, its UI in a non-activating panel over all of it, both off every display",
        !c.window.styleMask.contains(.titled) && !c.window.canBecomeKey && !c.window.canBecomeMain && c.panel.styleMask.contains(.nonactivatingPanel) && c.panel.frame == c.window.frame
          && c.webView.window === c.panel && c.activations.isEmpty && !c.window.onADisplay && !c.panel.onADisplay, "\(c.window.frame) \(c.panel.frame)")
  c.toggleFullScreen()
  check("asked to leave its place over the display (⌃⌘F, the page's own ask): refused", c.isFullScreen && c.refusedExits == 1)
  // The window's buttons on the Desktop: minimize puts all of Margin away (a test's says so only); the third leaves the page
  // alone on the display, and the sidebar back, there being no window to go to.
  if let item = MarginMenu.item(.minimize, in: made.menu), let action = item.action, let target = item.target as? MarginMenuTarget { _ = target.perform(action, with: item) }
  check("Minimize (⌘M) on its Desktop: Margin put away, as Hide Margin does it", c.minimized == ["hidden"], "\(c.minimized)")
  let whole = c.window.pageRect
  let named = await js(c.webView, "return document.querySelectorAll('.margin-sidebar .window-controls button')[2]?.getAttribute('aria-label')") as? String
  await pressWindowButton(c, 2, number: 8201)
  let alone = await until(3) { c.window.pageRect == c.contentFrame }
  check("its third button: the page alone to the display's edges, its place over the display kept", named == "Enter Full Page" && alone && c.isFullScreen && c.refusedExits == 1,
        "\(named ?? "none") \(String(describing: c.window.pageRect)) \(c.contentFrame)")
  // (Kept open otherwise, the sidebar's key goes back from the page alone: 2026-12-28, the way back.)
  if let item = MarginMenu.item(.toggleSidebar, in: made.menu), let action = item.action, let target = item.target as? MarginMenuTarget { _ = target.perform(action, with: item) }
  let backByKey = await until(3) { c.window.pageRect == whole }
  let docked = await waitJS(c.webView, "const r = document.querySelectorAll('.margin-sidebar .window-controls button')[2]?.getBoundingClientRect(); return !!r && r.left > 0 && r.top > 0 && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button')?.getAttribute('aria-label') === 'Enter Full Page'")
  check("... back from it by the sidebar's key: the sidebar docked, all as it was", backByKey && docked, "docked \(docked) \(String(describing: c.window.pageRect)) \(String(describing: whole))")
  // ⌃⌘F's own word (margin-core's keys say it to the page): there and back.
  c.run(.fullPage)
  let there = await until(3) { c.window.pageRect == c.contentFrame }
  c.run(.fullPage)
  let again = await until(3) { c.window.pageRect == whole }
  check("... ⌃⌘F: the page alone, and back", there && again, "there \(there) back \(again) \(String(describing: c.window.pageRect))")
  check("its menu has no Enter/Exit Full Screen item", !made.menu.items.flatMap { $0.submenu?.items ?? [] }.contains { $0.action == #selector(NSWindow.toggleFullScreen(_:)) })

  // ---- the space swipe as Arc's (2026-11-20): the trackpad's phases reach the page; its detent's tick reaches the app ----
  _ = await js(c.webView, "window.__phases = []; document.addEventListener('m-wheel-phase', (e) => window.__phases.push(e.detail.phase)); return true")
  c.wheelPhase("began")
  c.wheelPhase("ended")
  c.wheelPhase("momentum")
  let phasesSeen = await waitJS(c.webView, "return JSON.stringify(window.__phases) === JSON.stringify(['began', 'ended', 'momentum'])")
  let phasesThere = await js(c.webView, "return JSON.stringify(window.__phases)") as? String ?? "?"
  check("the trackpad's phases told to the page, in order, as the swipe hears them (m-wheel-phase)", phasesSeen && c.wheelPhasesSaid.suffix(3) == ["began", "ended", "momentum"], phasesThere)
  let hapticsBefore = c.haptics
  _ = await js(c.webView, "window.webkit.messageHandlers.margin.postMessage({ op: 'perform', name: 'haptic.alignment' }); return true")
  let ticked = await until(2) { c.haptics == hapticsBefore + 1 }
  check("a swipe's detent: the trackpad's alignment tick asked of Margin.app", ticked, "\(c.haptics - hapticsBefore)")
  // Edit Theme Color's ticks (M2.9 step 6): a texture's is the level's change; the device each gesture comes from told
  // to the page (PointerKind.swift: a touch's press a trackpad, a wheel's notch a mouse), the Mac's haptics with it.
  let levelsBefore = c.hapticLevels
  _ = await js(c.webView, "window.webkit.messageHandlers.margin.postMessage({ op: 'perform', name: 'haptic.level' }); return true")
  let leveled = await until(2) { c.hapticLevels == levelsBefore + 1 && c.haptics == hapticsBefore + 2 }
  check("edit theme color's texture: the trackpad's level change asked of Margin.app", leveled, "\(c.hapticLevels - levelsBefore)")
  made.pointerSaw(PointerFacts(kind: .press, touch: true), in: c)
  made.pointerSaw(PointerFacts(kind: .scroll), in: c)
  let toldKinds = c.pointersSaid.suffix(2).compactMap { (try? JSONSerialization.jsonObject(with: Data($0.utf8))) as? JSONObject }
  check("a gesture's device told to the page: a touch's press a trackpad, then a wheel's notch a mouse, the Mac's haptics with each",
        toldKinds.map { $0["kind"] as? String ?? "" } == ["trackpad", "mouse"] && toldKinds.allSatisfy { $0["haptics"] is Bool && $0["uiSounds"] is Bool }, "\(c.pointersSaid.suffix(2))")
  let pageHas = await waitJS(c.webView, "const d = marginApp.stats().device; return !!d && d.pointer === 'mouse' && typeof d.haptics === 'boolean'")
  let pageDevice = await js(c.webView, "return JSON.stringify(marginApp.stats().device)") as? String ?? "?"
  check("…the page has the last (its host's device: a mouse)", pageHas, pageDevice)
  // The profiles' names told to the page (M2.10: a space's tooltip shows its profile): as they change, once each.
  made.profiles = { #"{"names":{"safari":{"s-default":"Personal","s-work":"Work"}},"fallback":{"safari":"s-default"}}"# }
  made.tellProfiles()
  let toldOnce = c.profilesSaid
  made.tellProfiles()
  check("the profiles' names told to a drawn page, not again unchanged", toldOnce?.contains(#""s-work":"Work""#) == true && c.profilesSaid == toldOnce, "\(String(describing: c.profilesSaid))")
  let pageNames = await waitJS(c.webView, "const p = marginApp.stats().profileNames; return !!p && p.names.safari['s-work'] === 'Work' && p.fallback.safari === 's-default'")
  let pageNamesSaid = await js(c.webView, "return JSON.stringify(marginApp.stats().profileNames)") as? String ?? "?"
  check("…the page has them (its host's platform: the view model names each space's profile)", pageNames, pageNamesSaid)

  // ---- its card (its item in another Margin window) and the item coming back (bug of 2026-11-20: the launcher was
  // drawn for the loader's grace between the card and the loader) ----
  c.setElsewhere("Notes", app: "com.apple.Notes", picture: nil)
  let cardMark = c.pageStates.count
  let carded = c.pageState == .elsewhere
  check("menu: a card in the page's place: Close Tab is there for its item", made.menuTarget.enabled(.closeTab), "\(c.pageState) \(String(describing: session.shown[c.id]))")
  c.setShowing("Notes", app: "com.apple.Notes", slow: false)
  let stillCard = c.pageState == .elsewhere
  c.setHosting(true)
  c.setElsewhere(nil, app: nil, picture: nil)
  let backStates = Array(c.pageStates.dropFirst(cardMark))
  check("its item back from its card: the card kept until it hosts, then the loader at once (no grace), never its launcher in between",
        carded && stillCard && backStates == ["loading Notes"] && c.pageState == .loading, "\(carded) \(stillCard) \(backStates)")
  c.setHosting(false) // (as the session does: hosting off before the loader's words go)
  c.setShowing(nil, app: nil, slow: false)
  // A press on its card (another display: the window in use without becoming key): its item asked back there.
  c.setElsewhere("Notes", app: "com.apple.Notes", picture: nil)
  var cardAsks: [Int] = []
  let onKey = made.onKey
  made.onKey = { cardAsks.append($0) }
  let cardPage = c.window.pageRect
  if let page = cardPage { c.pressEnded(at: CGPoint(x: page.midX - c.contentFrame.minX, y: page.midY - c.contentFrame.minY)) }
  c.pressEnded(at: CGPoint(x: 2, y: 2)) // (its sidebar's corner, outside the page area: nothing)
  c.setElsewhere(nil, app: nil, picture: nil)
  c.pressEnded(at: CGPoint(x: (cardPage?.midX ?? 0) - c.contentFrame.minX, y: (cardPage?.midY ?? 0) - c.contentFrame.minY)) // (no card: nothing)
  made.onKey = onKey
  check("a press on its card's page area: its item asked back in this window, once; outside it or with no card, nothing", cardPage != nil && cardAsks == [c.id], "\(cardAsks) \(String(describing: cardPage))")

  // ---- closed (its close button) while it hosts: held until what it shows is parked, then only this window closes
  // (a second window of its own; the session's hooks put back after) ----
  do {
    let other = made.open()
    _ = await until(5) { other.isFullScreen }
    let onClosing = made.onClosing, onClosed = made.onClosed
    other.setHosting(true)
    var closeHolds: [() -> Void] = []
    made.onClosing = { _, done in closeHolds.append(done) }
    var closedIds: [Int] = []
    made.onClosed = { id, _ in closedIds.append(id) }
    let firstPress = other.windowShouldClose(other.window)
    let againPress = other.windowShouldClose(other.window)
    let heldOpen = !other.isClosed && closedIds.isEmpty && made.controllers.contains { $0 === other }
    closeHolds.first?()
    let closedAfter = await until(2) { other.isClosed }
    made.onClosing = onClosing
    made.onClosed = onClosed
    check("closed while it hosts: held (pressed again: still held, asked once), closed once what it shows is parked: that window only, gone from Margin's windows, the first one still open",
          !firstPress && !againPress && closeHolds.count == 1 && heldOpen && closedAfter && closedIds == [other.id] && !made.controllers.contains { $0 === other }
            && made.controllers.contains { $0 === c } && !c.isClosed,
          "\(firstPress) \(againPress) \(closeHolds.count) \(heldOpen) \(closedAfter) \(closedIds)")
    // Not hosting: closed at once, nothing asked.
    let plain = made.open()
    made.onClosing = { _, done in closeHolds.append(done) }
    let plainCloses = plain.windowShouldClose(plain.window)
    made.onClosing = onClosing
    check("closed while it hosts nothing: closed at once, nothing held", plainCloses && closeHolds.count == 1)
    plain.window.close()
    _ = await until(2) { plain.isClosed }
  }

  // ---- ⌘N with another window there: a small one to see, over the display once something's shown in it (2026-12-30) ----
  do {
    var small = MarginWindowController.Options()
    (small.front, small.frame) = (made.options.front, CGRect(x: HostedMargin.frame.minX + 80, y: HostedMargin.frame.minY + 60, width: 900, height: 620))
    func opens() async -> MarginWindowController? {
      let w = made.open(small, from: c.id, palette: true, new: true)
      w.visible = { true }
      return await until(15) { w.isReady } ? w : nil // (a test's is never revealed)
    }
    func third(_ w: MarginWindowController, is name: String) async -> Bool {
      await waitJS(w.webView, "return document.querySelectorAll('.margin-sidebar .window-controls button')[2]?.getAttribute('aria-label') === '\(name)'")
    }
    guard let w = await opens() else { return check("⌘N: its page drawn", false) }
    let layer = w.panel.contentView?.layer
    check("⌘N: a small window, round, with a shadow, nothing of its own behind it; nothing hosted in it", w.isNew && w.panel.frame.size == CGSize(width: 900, height: 620)
            && (layer?.cornerRadius ?? 0) > 0 && layer?.masksToBounds == true && w.panel.hasShadow && !w.window.isOpaque && w.panel.backgroundColor == .clear && w.pageState == .empty && w.hole == nil,
          "\(w.isNew) \(w.panel.frame) \(layer?.cornerRadius ?? -1) \(w.panel.hasShadow) \(w.window.isOpaque) \(w.pageState)")
    check("... its command bar open in it", await waitJS(w.webView, "return document.activeElement?.closest?.('[m-panel=\"palette\"], .palette') != null || !!document.querySelector('[m-input=\"palette\"]')"))
    let named = await third(w, is: "Enter Full Screen")
    check("... its page told it's small: its third button makes it large", named && w.pushed.contains { $0.contains(#""smallWindow""#) && $0.contains("true") })
    await pressWindowButton(w, 2, number: 8301)
    let grown = await until(3) { !w.isNew && !w.isGrowing }
    let whole = await third(w, is: "Enter Full Page")
    check("... pressed: over the display as every window of Margin's, its corners and its shadow gone, its page told", grown && whole && layer?.cornerRadius == 0 && layer?.masksToBounds == false
            && !w.panel.hasShadow && w.window.isOpaque && w.panel.backgroundColor == .windowBackgroundColor, "\(grown) \(whole) \(layer?.cornerRadius ?? -1) \(w.panel.hasShadow)")
    w.window.close()
    // Something shown in it: large by itself.
    if let other = await opens() {
      let before = other.isNew
      other.setHosting(true)
      check("... something shown in one: over the display by itself", before && !other.isNew)
      other.setHosting(false)
      other.window.close()
    }
    // Nothing picked in it: ⌘W closes it, no other.
    if let last = await opens() {
      let open = made.controllers.count
      last.run(.closeTab)
      let gone = await until(2) { last.isClosed }
      check("... nothing picked in it: Close Tab (⌘W) closes it, no other", gone && made.controllers.count == open - 1 && !c.isClosed, "\(gone) \(made.controllers.count) of \(open)")
    }
  }
  let pickMark = c.pageStates.count

  // ---- an app picked in the palette: an item, the app's window laid over Margin's page area ----
  let display = c.contentFrame
  // (Whether the theme's loading bar is ever drawn from here: Arcadia's root gets `loading` while the tab in front loads.)
  _ = await js(c.webView, "window.__sawLoading = false; new MutationObserver(() => { if (document.querySelector('.arcadia.loading')) window.__sawLoading = true; }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] }); return true")
  // (Margin's page card as the app's window comes up under it.)
  var asItCame = "", loadingThen: (String?, [Int])?
  world.onStartedWindow = { n in
    guard asItCame.isEmpty, world.wins[n].flatMap({ world.apps[$0.pid]?.bundle }) == "com.apple.TextEdit" else { return }
    asItCame = "\(c.pageState.rawValue) hole \(c.hole == nil ? "none" : "open") ground \(c.ground.isShown ? "cut" : "whole") clear \(c.panel.backgroundColor == .clear)"
    loadingThen = (c.loadingLabel, c.loadingTabs)
  }
  _ = await js(c.webView, "window.webkit.messageHandlers.margin.postMessage({ op: 'perform', name: 'app.open', arg: { bundleId: 'com.apple.TextEdit' } }); return true")
  let textEdit = HostTarget.app("com.apple.TextEdit").id
  guard await until(10, { engine.shown == textEdit && c.pageState == .shown }) else { return check("the app picked: opened by the engine", false, "\(world.calls) \(c.pageStates) \(session.done.suffix(4))") }
  await session.idle()
  let item = library.items(space: first).first { $0.value["url"] as? String == "app://com.apple.TextEdit" }?.id ?? ""
  check("the pick: an item of the window's space, its app started with no Dock icon", !item.isEmpty && library.target(ofItem: item) != nil && world.calls.contains("launch com.apple.TextEdit"))
  let barSeen = await waitJS(c.webView, "return window.__sawLoading === true && !document.querySelector('.arcadia.loading')")
  check("the theme's loading bar for the app's item as it starts (the page told its number is loading), gone once it's shown; no spinner of Margin's own",
        loadingThen?.0 == "com.apple.TextEdit" && loadingThen?.1 == [session.number(ofItem: item)] && barSeen && c.loadingLabel == nil && c.loadingTabs.isEmpty
          && c.pushed.contains { $0.contains(#""type":"loading""#) }, "\(String(describing: loadingThen)) \(barSeen)")
  let dockedFixed = await waitJS(c.webView, "const r = document.querySelector('.arcadia'); const h = document.querySelector('[m-resize]')?.getBoundingClientRect(); return r?.dataset.sidebar === 'open' && !document.querySelector('.launcher') && !r.hasAttribute('m-sidebar-fixed') && getComputedStyle(document.querySelector('[m-resize]')).display !== 'none' && h.width > 0 && h.height > 0")
  check("its page draws its own layout, the sidebar docked (pageHosted), no launcher, its edge's handle there to drag", dockedFixed)
  let expected = c.layout.flatMap { MarginWindowGeometry.pageRect(layout: $0, content: display) }
  let page = expected ?? .zero
  check("the engine got the page area from Margin's own layout (the theme's frame around it)", expected != nil && engine.placement.page == page && c.window.pageRect == page && page.minX > display.minX + 100
          && c.hostedPlacement?.area == display, "\(engine.placement.page) \(String(describing: expected))")
  let editWindow = h.window(textEdit)
  check("the app's window an ordinary one, a little larger than the page area on every side (none of its own edge seen), over Margin's base, with the keys",
        h.rests(textEdit, over: page) && world.wins[editWindow]?.fullScreen == false && h.seen == [editWindow] && c.hosted == editWindow && world.keys == editWindow,
        "\(h.bounds(textEdit)) want \(h.place(textEdit, over: page)) seen \(h.seen) keys \(String(describing: world.keys)) \(world.calls.suffix(5))")
  // ---- the page card: loading while the app started, shown now: the page area a hole ----
  let states = Array(c.pageStates.dropFirst(pickMark))
  check("the page card `loading` as the app started, with its name, nothing of Margin's window see-through as its window came up behind it; `shown` once that was in place",
        asItCame == "loading hole none ground whole clear false" && states == ["loading com.apple.TextEdit", "shown"]
        && unseq(c.pushed).contains(#"{"type":"pageState","state":"loading","label":"com.apple.TextEdit","bundleId":"com.apple.TextEdit"}"#) && unseq(c.pushed).contains(#"{"type":"pageState","state":"shown","label":null}"#), "\(asItCame) \(states)")
  // (From the pick on: the card's checks before it said `elsewhere` with Notes' bundle id, as a card does.)
  let fromPick = Array(c.pushed.drop { !$0.contains(#""label":"com.apple.TextEdit""#) })
  check("an app item's loader: the pageState message names the app's bundle id (the page shows its icon), and only while loading",
        !fromPick.isEmpty && fromPick.filter { $0.contains(#""type":"pageState""#) && $0.contains(#""state":"loading""#) && !$0.contains(#""starting":true"#) }.allSatisfy { $0.contains(#""bundleId":"com.apple.TextEdit""#) }
        && fromPick.filter { $0.contains(#""type":"pageState""#) && !$0.contains(#""state":"loading""#) }.allSatisfy { !$0.contains("bundleId") }, "\(c.pushed.filter { $0.contains("pageState") })")
  let rootShown = await waitJS(c.webView, "const l = document.querySelector('.arcadia > m-page-loader'); return document.querySelector('.arcadia')?.getAttribute('m-page-state') === 'shown' && !!l && !l.hasAttribute('m-default') && document.querySelectorAll('m-page-loader').length === 1 && l.textContent.trim() === '' && getComputedStyle(l).pointerEvents === 'none'")
  check("the theme's root says shown; the theme's own loader (Arcadia's slot, no default of Margin's beside it) has its part taken out and lets go as it's shown", rootShown)
  // (The page card's rounded corners and the frame round it, the space's colour mixed into a near-white: read from the page,
  // as it computes it. The theme draws them itself, over the app.)
  let frameCSS = (await js(c.webView, "return getComputedStyle(document.querySelector('m-page')).boxShadow.split(') ')[0] + ')'") as? String) ?? ""
  let radii = c.layout?.radii.map { CGFloat($0) } ?? [], radius = radii.max() ?? 0
  func inContent(_ r: CGRect) -> CGRect { r.offsetBy(dx: -display.minX, dy: -display.minY) }
  let ground = PageFill.color(frameCSS)
  check("shown: the hole is the page area, whatever the app's window has past it: Margin's window clear there, its ground drawn around it with the page card's rounded corners, in the theme's frame colour",
        radius > 0 && c.hole == page && c.panel.backgroundColor == .clear && c.ground.isShown && c.ground.hole == inContent(page) && c.ground.radii == radii
        && frameCSS.hasPrefix("color(srgb ") && c.layout?.fills == Array(repeating: frameCSS, count: 4) && ground != nil && c.pageGround == ground && c.ground.color == ground,
        "hole \(String(describing: c.hole)) ground \(String(describing: c.ground.hole)) \(c.ground.radii) fills \(String(describing: c.layout?.fills))")
  // The window server's own picture of Margin's window (the real compositing: the page, the ground, the window's
  // background): see-through across the page area and inside the corners' curves, painted everywhere else.
  let local = inContent(page)
  let r2 = radius / 2.0.squareRoot()
  // (Its left edge 16 pt in: the sidebar's resize handle reaches a few points over the page area, and takes the pointer there.)
  let holePoints = [CGPoint(x: local.midX, y: local.midY), CGPoint(x: local.minX + 16, y: local.midY), CGPoint(x: local.maxX - 3, y: local.midY), CGPoint(x: local.midX, y: local.minY + 3),
                    CGPoint(x: local.midX, y: local.maxY - 3), CGPoint(x: local.maxX - radius + r2 - 3, y: local.minY + radius - r2 + 3), CGPoint(x: local.maxX - radius + r2 - 3, y: local.maxY - radius + r2 - 3)]
  let solidPoints = [CGPoint(x: 60, y: local.midY), CGPoint(x: local.minX - 4, y: local.midY), CGPoint(x: local.midX, y: local.minY - 4), CGPoint(x: local.maxX + 4, y: local.midY),
                     CGPoint(x: local.midX, y: local.maxY + 4), CGPoint(x: local.minX + 0.5, y: local.minY + 0.5), CGPoint(x: local.maxX - 0.5, y: local.maxY - 0.5)]
  // (The corners' points: 0.5 pt in along the diagonal, well outside the curve for any card's corner (Arcadia's is Arc's
  // 6 pt since M2.10: 1.8 pt outside it; 1 pt in was 1.1 pt outside, its edge's antialiasing showing).)
  _ = await until(3) { windowAlpha(c.panel, at: holePoints)?.allSatisfy { $0 == 0 } == true }
  let holeAlpha = windowAlpha(c.panel, at: holePoints), solidAlpha = windowAlpha(c.panel, at: solidPoints)
  check("shown, as the window server pictures Margin's window: see-through (alpha 0) across the page area, up to its edges and inside its corners' curves",
        holeAlpha?.allSatisfy { $0 == 0 } == true, "\(String(describing: holeAlpha))")
  check("shown, as the window server pictures it: painted (alpha 255) on the sidebar, on the theme's frame at each side of the page area and outside the curve of its rounded corners",
        solidAlpha?.allSatisfy { $0 == 255 } == true, "\(String(describing: solidAlpha))")
  // (Its title buttons lie in the page area's corner, its window being 4 pt past it: each would take it out of Margin.)
  let editLights = [16, 39, 62].map { CGPoint(x: local.minX - HostEngine.crop + $0, y: local.minY - HostEngine.crop + 16) }
  _ = await until(3) { windowAlpha(c.panel, at: editLights)?.allSatisfy { $0 == 255 } == true }
  let editAlpha = windowAlpha(c.panel, at: editLights)
  check("shown, as the window server pictures it: the app's three title buttons painted out", editAlpha?.allSatisfy { $0 == 255 } == true, "\(String(describing: editAlpha))")
  // Several visible hosts (docs/PEEK-SPLIT.md §1): holes for each, the pointer through them, a card's content alone.
  await multiHoleChecks(c, page: page, main: editWindow, bounds: { world.bounds(window: $0) }, check: check)
  // The pointer: through the hole to the app, Margin's on its sidebar, its frame and the card's rounded corners; a drag keeps who had it.
  let middle = CGPoint(x: page.midX, y: page.midY)
  check("the pointer's slot is the hole (its radius the card's); the catch fill everywhere but there", c.slot?.rect == page && c.slot?.radius == radius && c.slot?.captureAll == false, "\(String(describing: c.slot))")
  c.pointerMoved(middle, buttonsDown: false)
  let overApp = c.panel.ignoresMouseEvents
  c.pointerMoved(CGPoint(x: page.minX - 120, y: page.midY), buttonsDown: false)
  let overSidebar = c.panel.ignoresMouseEvents
  c.pointerMoved(CGPoint(x: page.minX - 4, y: page.midY), buttonsDown: false)
  let overFrame = c.panel.ignoresMouseEvents
  c.pointerMoved(CGPoint(x: page.minX + 0.5, y: page.minY + 0.5), buttonsDown: false)
  let overCorner = c.panel.ignoresMouseEvents
  c.pointerMoved(CGPoint(x: page.maxX - 1, y: page.midY), buttonsDown: false)
  let atRight = c.panel.ignoresMouseEvents
  c.pointerMoved(CGPoint(x: page.midX, y: page.minY + 1), buttonsDown: false)
  let atEdge = atRight && c.panel.ignoresMouseEvents
  check("the pointer: over the page area it goes through to the app (to its very edge); over the sidebar, the frame's strip and outside a rounded corner's curve it's Margin's",
        overApp && !overSidebar && !overFrame && !overCorner && atEdge, "app \(overApp) sidebar \(overSidebar) frame \(overFrame) corner \(overCorner) edge \(atEdge)")
  c.pointerMoved(middle, buttonsDown: false)
  c.pointerMoved(CGPoint(x: page.minX - 120, y: page.midY), buttonsDown: true)
  let dragFromApp = c.panel.ignoresMouseEvents
  c.pointerMoved(CGPoint(x: page.minX - 120, y: page.midY), buttonsDown: false)
  c.pointerMoved(middle, buttonsDown: true)
  let dragFromMargin = c.panel.ignoresMouseEvents
  c.pointerMoved(middle, buttonsDown: false)
  check("the pointer: a drag begun in the app stays the app's over Margin's sidebar; one begun on Margin stays Margin's over the app", dragFromApp && !dragFromMargin && c.panel.ignoresMouseEvents)
  // (Its title: the app's name as the catalog read it, else its bundle id.)
  let title = library.items().first { $0.id == item }?.value["title"] as? String ?? "?"
  let lit = await waitJS(c.webView, "return document.querySelector('.tab.active')?.getAttribute('aria-label') === \(jsonString(title) ?? "''")")
  let rows = await js(c.webView, "return [...document.querySelectorAll('.tab')].map(t => t.className + ' ' + t.getAttribute('aria-label')).join(' | ')") as? String ?? ""
  check("the sidebar highlights the app's item", lit, rows)

  // ---- a typed address: a web item, Safari started with no Dock icon, its copy's window, the tab ----
  // (As the app shown before leaves for this first open: the page area already covered, and Margin's window committed since,
  // so no frame shows the hole with nothing in it.)
  var asItLeft: (hole: Bool, commits: Int)?
  let commitsBefore = c.coverCommits, tells = engine.hostedWindow
  engine.hostedWindow = { n in if n == nil, asItLeft == nil { asItLeft = (c.hole != nil, c.coverCommits) }; tells?(n) }
  let since = fake.events.count
  _ = await js(c.webView, "window.webkit.messageHandlers.margin.postMessage({ op: 'send', type: 'newTab', payload: { url: 'https://example.com/' } }); return true")
  guard await until(10, { fake.first("hostShow", since: since) != nil }) else { return check("a web item: its tab asked of the copy", false, "\(world.calls.suffix(6)) \(session.done.suffix(4))") }
  let web = library.items(space: first).first { $0.value["url"] as? String == "https://example.com/" }?.id ?? "", safari = HostedMargin.safari
  // (The copy says hostShow before it answers, and the session gives up its turn while it waits: `idle` alone isn't the end.)
  func webShown(_ id: String) async -> Bool {
    await until(5) {
      engine.shown == safari && session.shown[c.id] == id && session.safariTabs[id] != nil && c.pageState == .shown && c.hosted == h.window(safari) && c.hole == page
    }
  }
  guard await webShown(web) else { return check("the web item shown", false, "\(c.pageStates.suffix(4)) hole \(String(describing: c.hole)) page \(page) \(session.done.suffix(4))") }
  await session.idle()
  engine.hostedWindow = tells
  let safariWin = h.window(safari)
  let asked = fake.all("req", since: since).compactMap { ($0["msg"] as? JSONObject)?["type"] as? String }.filter { $0 != "closeWindow" }
  check("Safari started with no Dock icon and its toolbars out, then a window asked of its copy, then the item's tab",
        world.calls.contains("launch com.apple.Safari") && world.bare.contains(h.pid(safari)) && !world.toolbars.contains(safariWin) && asked == ["newWindow", "hostShow"], "\(asked) \(world.calls.suffix(12))")
  check("a first open: the app shown before leaves only once the page area is covered and Margin's window committed (no frame of the hole with nothing in it)",
        asItLeft?.hole == false && (asItLeft?.commits ?? 0) > commitsBefore, "\(String(describing: asItLeft)) (commits before \(commitsBefore))")
  // (Tirth, 2026-11-15) a Safari Margin started: the windows it restored are closed; Margin's own one never is.
  // The restored window can be closed during launch, before the first new tab.
  let shown = fake.first("hostShow", since: since)?["payload"] as? JSONObject ?? [:]
  let madeId = int(shown["windowId"])
  let closed = fake.all("req").compactMap { $0["msg"] as? JSONObject }.filter { $0["type"] as? String == "closeWindow" }
    .compactMap { int(($0["payload"] as? JSONObject)?["windowId"]) }
  check("only the window restored by the test browser was closed, never the hosted one",
        madeId == 90 && closed == [1], "made \(String(describing: madeId)) closed \(closed)")
  check("hostShow names the copy's new window, the item and its address", shown["itemId"] as? String == web && shown["url"] as? String == "https://example.com/", "\(shown)")
  check("the page's window over the page area, its title bar above that or under the menu bar's edge; the app's under Margin's base, as large as it was",
        h.rests(safari, over: page) && h.seen == [safariWin] && engine.hosts[textEdit]?.phase == .parked && h.rests(textEdit, over: page) && world.hidden.isEmpty && world.keys == safariWin,
        "\(h.bounds(safari)) want \(h.place(safari, over: page)) seen \(h.seen) hidden \(world.hidden) keys \(String(describing: world.keys))")
  check("a web item's loader: the pageState message names Safari's bundle id (the browser it opens in: its icon)",
        unseq(c.pushed).contains(#"{"type":"pageState","state":"loading","label":"Safari","bundleId":"com.apple.Safari"}"#), "\(c.pushed.filter { $0.contains("pageState") }.suffix(4))")

  // ---- back to the app: an instant switch, straight from shown to shown ----
  let statesBefore = c.pageStates.count, callsBefore = world.calls.count
  var holeClosed = false
  engine.hostedWindow = { number in tells?(number); if c.hole == nil || c.pageState != .shown { holeClosed = true } }
  let backAt = Date()
  _ = library.perform("activateTab", ["windowId": c.id, "tabId": item])
  guard await until(5, { engine.shown == textEdit }) else { return check("back to the app", false, "\(session.done.suffix(4))") }
  let switchMs = Int((Date().timeIntervalSince(backAt) * 1000).rounded())
  await session.idle()
  engine.hostedWindow = tells
  let switched = world.acts.suffix(from: min(world.acts.count, world.calls.prefix(callsBefore).filter { !$0.hasPrefix("assign") }.count))
  check("back to the app: its window raised over Safari's, nothing started, hidden, moved or sized",
        h.seen == [editWindow] && h.rests(textEdit, over: page) && c.loadingLabel == nil && c.loadingTabs.isEmpty && world.keys == editWindow
          && !switched.contains { a in ["launch", "hide", "frame", "terminate", "copy close"].contains { a.hasPrefix($0) } }, "\(switched) seen \(h.seen)")
  check("back to the app: shown → shown with no loader (nothing said to the page, the hole never closed)",
        c.pageStates.count == statesBefore && !holeClosed && c.pageState == .shown && c.hosted == editWindow && c.hole == page,
        "states \(c.pageStates.dropFirst(statesBefore)) closed \(holeClosed)")
  motion("back to the app: in place in \(switchMs) ms on the stand-in, under the loader's 120 ms grace", switchMs < 120, "\(switchMs) ms")
  // (A show that isn't in place within the grace: the loader, with the item's name, then shown again. The panel's own
  // ground meanwhile is the colour the theme's loader draws (the layout's `under`, ui/runtime.ts pageLoaderColor): the
  // frames before the page draws its loader are that colour, never the frame's. Arcadia's loader is opaque: its own.)
  let loaderCSS = (await js(c.webView, "return getComputedStyle(document.querySelector('.arcadia > m-page-loader:not([m-default])')).backgroundColor") as? String) ?? ""
  let loaderGround = PageFill.color(loaderCSS)
  c.setShowing("Slow one")
  let inGrace = c.pageState == .shown && c.hole == page
  c.graceOver()
  let late = c.pageState == .loading && c.hole == nil && loaderGround != nil && c.panel.backgroundColor == loaderGround && !c.ground.isShown && c.slot == nil && unseq(c.pushed).last == #"{"type":"pageState","state":"loading","label":"Slow one"}"#
  let lateDrawn = await waitJS(c.webView, "const l = document.querySelector('.arcadia > m-page-loader:not([m-default])'); return document.querySelector('.arcadia')?.getAttribute('m-page-state') === 'loading' && l?.textContent.trim() === 'Opening Slow one…' && getComputedStyle(l).opacity === '1' && getComputedStyle(l).pointerEvents === 'auto'")
  _ = await until(3) { windowAlpha(c.panel, at: holePoints)?.allSatisfy { $0 == 255 } == true }
  let cardAlpha = windowAlpha(c.panel, at: holePoints)
  c.pointerMoved(middle, buttonsDown: false)
  let loadingPointer = c.panel.ignoresMouseEvents
  check("a show not in place within the grace: what's drawn stays for it, then the page card `loading`: the hole closed at once (the window's own ground whole, the loader's colour), the pointer Margin's, the loader drawn with the item's name",
        inGrace && late && lateDrawn && !loadingPointer, "grace \(inGrace) late \(late) (loader \(loaderCSS), panel \(String(describing: c.panel.backgroundColor))) drawn \(lateDrawn) pointer through \(loadingPointer)")
  check("loading, as the window server pictures Margin's window: the page card opaque (alpha 255 across the page area): whatever opens behind it isn't seen", cardAlpha?.allSatisfy { $0 == 255 } == true, "\(String(describing: cardAlpha))")
  c.setShowing(nil)
  let fadeMs = await js(c.webView, "const l = document.querySelector('.arcadia > m-page-loader'); return Math.round(parseFloat(getComputedStyle(l).transitionDuration) * 1000)") as? Int ?? -1
  _ = await until(3) { windowAlpha(c.panel, at: holePoints)?.allSatisfy { $0 == 0 } == true }
  check("… and shown again once it is: the hole open again (see-through in the window's picture once the loader has faded, \(fadeMs) ms, at most 150)", c.pageState == .shown && c.hole == page
        && fadeMs > 0 && fadeMs <= 150 && windowAlpha(c.panel, at: holePoints)?.allSatisfy { $0 == 0 } == true, "\(fadeMs) \(String(describing: windowAlpha(c.panel, at: holePoints)))")
  _ = library.perform("activateTab", ["windowId": c.id, "tabId": web])
  guard await webShown(web) else { return check("back to Safari", false, "\(session.done.suffix(4))") }
  await session.idle()
  check("the sidebar highlights the web item", await waitJS(c.webView, "return document.querySelector('.tab.active')?.getAttribute('aria-label') === 'https://example.com/'"))

  // ---- a second web item: a tab switch only ----
  let calls = world.calls.count
  let since2 = fake.events.count
  _ = await js(c.webView, "window.webkit.messageHandlers.margin.postMessage({ op: 'send', type: 'newTab', payload: { url: 'https://second.example/' } }); return true")
  guard await until(5, { fake.first("hostShow", since: since2) != nil }) else { return check("the second web item's tab", false) }
  let second = library.items(space: first).first { $0.value["url"] as? String == "https://second.example/" }?.id ?? ""
  guard await webShown(second) else { return check("the second web item's tab shown", false, "\(session.done.suffix(4))") }
  await session.idle()
  check("a second web item of the profile: only its tab, the engine not asked", world.calls.count == calls && fake.all("req", since: since2).count == 1, "\(world.calls.dropFirst(calls))")

  // ---- the background mini player (M2.4): the copy's `media` push drawn in Margin's window, its buttons back to the copy ----
  do {
    let firstTab = session.safariTabs[web] ?? -1
    let source: JSONObject = ["tabId": firstTab, "itemId": web, "url": "https://example.com/", "title": "Background Song", "subtitle": "The Band", "playing": true, "muted": false,
                              "canPrev": true, "canNext": true, "updatedAt": Date().timeIntervalSince1970 * 1000, "pausedAt": NSNull()]
    let pushesBefore = c.pushes
    fake.tell(["do": "send", "id": "S", "msg": ["k": "push", "windowId": 90, "msg": ["type": "media", "sources": [source]]]])
    let drawn = await waitJS(c.webView, "const p = document.querySelector('.mini-player'); return !!p && p.querySelector('.mini-title')?.textContent.trim() === 'Background Song' && p.querySelector('.mini-sub')?.textContent.trim() === 'The Band' && !!p.querySelector('[aria-label=\"Next track\"]')")
    let pushed = c.pushed.suffix(c.pushes - pushesBefore).first { $0.contains(#""type":"media""#) } ?? ""
    let player = await js(c.webView, "return (document.querySelector('.mini-player')?.outerHTML ?? 'no mini player').slice(0, 600)") as? String ?? "?"
    check("mini player: the copy's `media` push for its hosted window reaches Margin's window (its tab by the UI's number, no item id or address) and the theme draws it, the playing item in the background",
          drawn && pushed.contains(#""tabId":\#(session.number(ofItem: web))"#) && !pushed.contains("itemId") && !pushed.contains("example.com"), "\(pushed) \(player)")
    // (Its Play/Pause, pressed: a real press on the theme's button, as the UI takes only those.)
    let reqsBefore = fake.events.count
    let at = await js(c.webView, "const r = document.querySelector('.mini-player [aria-label=\"Play or pause\"]')?.getBoundingClientRect(); return r ? [r.left + r.width / 2, r.top + r.height / 2] : null") as? [Double]
    if let at, at.count == 2 {
      let spot = CGPoint(x: at[0], y: at[1])
      c.pointerMoved(CGPoint(x: display.minX + spot.x, y: display.minY + spot.y), buttonsDown: false)
      press(c.panel, at: spot)
    }
    let asked = await until(5) { fake.first("req", since: reqsBefore) { ($0["msg"] as? JSONObject)?["type"] as? String == "hostMedia" } != nil }
    let media = (fake.first("req", since: reqsBefore) { ($0["msg"] as? JSONObject)?["type"] as? String == "hostMedia" }?["msg"] as? JSONObject)?["payload"] as? JSONObject ?? [:]
    check("mini player: its Play/Pause: the copy asked hostMedia for that item's tab (the library's mediaControl, the session)",
          asked && media["itemId"] as? String == web && media["command"] as? String == "toggle" && int(media["tabId"]) == firstTab, "\(media) \(session.done.suffix(3))")
    // The playing item in front: the mini player goes; another in front: it's back.
    _ = library.perform("activateTab", ["windowId": c.id, "tabId": web])
    await session.idle()
    let hiddenInFront = await waitJS(c.webView, "return !document.querySelector('.mini-player')")
    _ = library.perform("activateTab", ["windowId": c.id, "tabId": second])
    await session.idle()
    let backInBackground = await waitJS(c.webView, "return !!document.querySelector('.mini-player')")
    check("mini player: never for the item in front (its page shows it), back once another is", hiddenInFront && backInBackground)
    // A push of a type not passed on, from the person's own window, and the copy's sources gone (a tab closed): nothing, then none.
    let before = c.pushes
    let sentBefore = fake.all("sent").count
    let none: [JSONObject] = []
    fake.tell(["do": "send", "id": "S", "msg": ["k": "push", "windowId": 90, "msg": ["type": "peekOpen", "url": "https://x.example/"]]])
    fake.tell(["do": "send", "id": "S", "msg": ["k": "push", "windowId": 1, "msg": ["type": "media", "sources": [source]]]])
    fake.tell(["do": "send", "id": "S", "msg": ["k": "push", "windowId": 90, "msg": ["type": "media", "sources": none]]])
    _ = await until(3) { fake.all("sent").count >= sentBefore + 3 }
    let gone = await waitJS(c.webView, "return !document.querySelector('.mini-player')")
    // (The copy's pushes only, the kinds sent here: the session's own may come too, the library's state (an item's last
    // use written as its sound stops, auto-archive's: session/archive.rs) and a page's pageQuiet as the items in front
    // above settle; counting those failed this now and then on a busy runner.)
    let passed = c.pushed.suffix(c.pushes - before).filter { $0.contains(#""type":"media""#) || $0.contains(#""type":"peekOpen""#) }
    check("mini player: gone once the copy has no sources; a push not passed on, or for the person's own window, never reaches the page",
          gone && passed.count == 1 && passed.first.map { $0.contains(#""type":"media""#) && $0.contains(#""sources":[]"#) } == true, "\(passed) sent \(fake.all("sent").count - sentBefore)")
  }

  // ---- an app of a size of its own (Calculator): in the middle of the page area, the page round it painted as its own ----
  shell.briefSettings.activity.change("enable", space: first)
  let since3 = world.calls.count, buttonsAt = [8, 28, 48].map { CGRect(x: $0, y: 8, width: 14, height: 14) }
  world.onStartedWindow = { n in if world.wins[n].flatMap({ world.apps[$0.pid]?.bundle }) == "com.apple.calculator" { world.buttons[n] = buttonsAt } }
  _ = await js(c.webView, "window.webkit.messageHandlers.margin.postMessage({ op: 'perform', name: 'app.open', arg: { bundleId: 'com.apple.calculator' } }); return true")
  let calculator = HostTarget.app("com.apple.calculator").id
  guard await until(10, { engine.shown == calculator && c.pageState == .shown }) else { return check("Calculator picked: shown by the engine", false, "\(world.calls.dropFirst(since3)) \(session.done.suffix(4))") }
  await session.idle()
  world.onStartedWindow = nil
  let calcWindow = h.window(calculator), calcPid = h.pid(calculator), centred = h.place(calculator, over: page)
  check("Calculator: in the middle of the page area at its own size, alone in view, with the keys", centred.size == CGSize(width: 230, height: 408) && h.rests(calculator, over: page)
          && h.seen == [calcWindow] && world.keys == calcWindow, "\(h.bounds(calculator)) want \(centred) seen \(h.seen)")
  let noLauncher = await waitJS(c.webView, "return !document.querySelector('.launcher')")
  // (The first run's space editor, its field focused, closed before hosting began: a field taken out of the page fires
  // no focusout in WebKit, and the page says the keys are free anyway.)
  let focused = await js(c.webView, "const a = document.activeElement; return a ? a.outerHTML.slice(0, 200) : 'none'") as? String ?? "?"
  check("Calculator: no launcher under its window (its field would take the keys), no field of Margin's has them", noLauncher && !c.pageWantsKeyboard, focused)
  _ = await until(3) { c.hole == centred }
  check("Calculator: the hole its own bounds, square; the page round it in the window's colours, that and its edge of the window's own drawn over",
        c.hosted == calcWindow && c.hole == centred && c.windowAppGround?.color == .windowBackgroundColor && c.windowAppGround?.fills(CGPoint(x: 20, y: 20)) == true
          && c.windowAppGround?.fills(CGPoint(x: page.width / 2, y: page.height / 2)) == false && c.windowAppGround?.toned == centred.offsetBy(dx: -page.minX, dy: -page.minY),
        "hosted \(String(describing: c.hosted)) hole \(String(describing: c.hole)) want \(centred) round it \(String(describing: c.windowAppGround?.hole)) \(String(describing: c.windowAppGround?.toned))")
  // (Its three title buttons, read of its app: each would take it out of Margin.)
  _ = await until(3) { !c.captureAll }
  let lights = [15, 35, 55].map { CGPoint(x: centred.minX + CGFloat($0), y: centred.minY + 15) }
  func areCovered(_ points: [CGPoint]) -> Bool { points.allSatisfy { at in c.slot?.hits.contains { $0.contains(at) } == true } }
  let covered = await until(5) { c.refreshWindowControls(); return areCovered(lights) }
  let blocked = lights.allSatisfy { at in c.pointerMoved(at, buttonsDown: false); return !c.panel.ignoresMouseEvents }
  c.pointerMoved(CGPoint(x: centred.midX, y: centred.minY + 15), buttonsDown: false)
  check("Calculator: only its three title buttons covered, the rest of its title bar its own", covered && blocked && c.panel.ignoresMouseEvents, "slot \(String(describing: c.slot))")
  c.pointerMoved(CGPoint(x: centred.midX, y: centred.midY), buttonsDown: false)
  let overCalc = c.panel.ignoresMouseEvents, beside = CGPoint(x: page.minX + 20, y: page.minY + 20)
  do {
    let asks = Combo.parse("Ctrl+Meta+KeyI")!
    let heldForApp = await until(3) { keys.held.values.contains(asks) }
    keys.press("Ctrl+Meta+KeyI")
    let opened = await until(5) { c.asks.contains("ask.open") }
    check("Ask: ⌃⌘I opens the panel over the hosted app", heldForApp && opened && shell.asking != nil && c.hosted == calcWindow)
    let sent = c.ask("ask.sent", [:])
    check("Ask: See What's Sent has a reply, kept out of push history",
          sent?["ok"] as? Bool == true && sent?["result"] is String && !c.pushed.contains { $0.contains("ask.sent") })
    let talks = Library.folder(in: shell.data.root).appendingPathComponent("chats")
    func talkFiles() -> [String] {
      ((try? FileManager.default.contentsOfDirectory(atPath: talks.path)) ?? []).filter { $0.hasPrefix("c-") && $0.hasSuffix(".json") }
    }
    let wish = "What did I change?"
    let reply = c.ask("ask.send", ["text": wish])
    let saved = talkFiles()
    check("Ask: a local question is kept in the talk alone", reply?["ok"] as? Bool == true && saved.count == 1 && !c.pushed.contains { $0.contains(wish) })
    shell.asking?.stop("sleep")
    _ = c.ask("ask.send", ["text": wish])
    check("Ask: the same talk after sleep", talkFiles() == saved)
    _ = c.ask("ask.delete", ["chat": "all"])
    check("Ask: deleting the talk also removes its file", talkFiles().isEmpty)
    _ = made.source.perform("updateSettings", ["patch": ["smartAsk": false]])
    let shut = await until(3) { shell.asking == nil && !keys.held.values.contains(asks) }
    check("Ask off: the menu item and key go and no page can start it",
          shut && c.ask("ask.open", [:])?["ok"] as? Bool == false && MarginMenu.item(.ask, in: made.menu)?.isHidden == true)
    _ = made.source.perform("updateSettings", ["patch": ["smartAsk": true]])
    let heldAgain = await until(3) { keys.held.values.contains(asks) }
    check("Ask on again: the key and item return", heldAgain && MarginMenu.item(.ask, in: made.menu)?.isHidden == false)
    let apps = shell.briefSettings.activity.snapshot(space: first)["apps"] as? [JSONObject] ?? []
    check("the hosted Calculator appears once in this space’s recap", apps.count == 1 && apps.first?["name"] as? String == "Calculator", "\(apps)")
    shell.briefSettings.activity.change("disable", space: first)
  }
  c.pointerMoved(beside, buttonsDown: false)
  let aroundCalc = c.panel.ignoresMouseEvents
  world.personClicks(c.panel.windowNumber, at: beside)
  let tookKeys = world.front == FakeHostWorld.own
  c.pressed(beside)
  let pressGives = await until(3) { world.front == calcPid && world.keys == calcWindow }
  check("Calculator: the pointer through to it on its window; in the page area round it Margin's, and a press there gives Calculator the keys back", overCalc && !aroundCalc && tookKeys && pressGives,
        "over \(overCalc) around \(aroundCalc) front \(String(describing: world.front)) keys \(String(describing: world.keys)) hole \(String(describing: c.hole))")

  // ---- a press in Margin's sidebar (an empty spot) with Calculator shown: Margin never made active, the panel not key,
  // the keys back to Calculator once the press is over (Tirth's recording, 2026-11-17: the hosted app's inactive look
  // at every use of the sidebar) ----
  // AppKit says Margin is active, its panel key (as after its launch and after any press in the panel, with the hosted app
  // still the front app): the panel still can't be key, nor have the keys.
  NotificationCenter.default.post(name: NSApplication.didBecomeActiveNotification, object: NSApp)
  c.windowDidBecomeKey(Notification(name: NSWindow.didBecomeKeyNotification, object: c.window))
  check("AppKit says Margin is active and its window key, the hosted app still the front app, no field of Margin's: the panel can't be key (only a field of Margin's makes it so) and doesn't have the keys",
        !c.panel.allowKey && !c.panel.canBecomeKey && !c.hasKeys && !c.pageWantsKeyboard, "allow \(c.panel.allowKey) has \(c.hasKeys)")
  try? await Task.sleep(for: .milliseconds(700)) // (its looks at who has the keys after that are over)
  if let spot = await emptySidebarSpot(c.webView) {
    let handsBefore = c.handBacks.count
    let pressesBefore = c.panel.presses, marginBefore = c.activations.count, asksBefore = c.keyAsks, backBefore = c.keysGivenBack
    c.pointerMoved(CGPoint(x: display.minX + spot.x, y: display.minY + spot.y), buttonsDown: false)
    let takes = !c.panel.ignoresMouseEvents
    press(c.panel, at: spot)
    let back = await until(3) { c.keysGivenBack == backBefore + 1 }
    check("no press tap (the window server routes the press): a press on an empty spot of the sidebar with Calculator shown: Margin's panel took it (a non-activating panel), Margin not made active, the panel not asked to be key, the keys back to Calculator once it's over",
          takes && c.panel.presses == pressesBefore + 1 && c.panel.styleMask.contains(.nonactivatingPanel) && c.activations.count == marginBefore && c.keyAsks == asksBefore && !c.panel.canBecomeKey
            && back && !c.pageWantsKeyboard && !c.panel.allowKey && !c.hasKeys && c.handBacks.count == handsBefore + 1 && c.handBacks.last == calcPid,
          "hand-backs \(c.handBacks.suffix(2)) (Calculator \(calcPid)) allow \(c.panel.allowKey) takes \(takes) presses \(c.panel.presses - pressesBefore) Margin active \(c.activations.suffix(2)) key asks \(c.keyAsks - asksBefore) back \(back)")
    // ---- the press tap (docs/SIDEBAR-PRESS.md): a press on Margin's panel delivered to it, the keyboard never moved ----
    // (A stand-in tap: the real one never runs in a test. The records the real one delivers with: the stand-in's word.)
    var taps: [FakePaneTap] = []
    made.makePaneTap = { _, _ in let t = FakePaneTap(); taps.append(t); return t }
    made.paneTapTrusted = { true }
    made.paneTapGrace = 0
    made.sidebarTap = { true }
    made.paneSceneChanged()
    let told = taps.last?.scenes.last ?? nil
    let panelTold = told?.panels.first
    check("the press tap: made with Calculator shown alone (no split), started, told this window's panel: its number, Margin's pid, its content, its slot, the keys staying with Calculator",
          taps.count == 1 && taps.last?.started == 1 && told?.panes.isEmpty == true && told?.panels.count == 1 && panelTold?.window == c.panel.windowNumber
            && panelTold?.pid == ProcessInfo.processInfo.processIdentifier && panelTold?.content == MarginWindowGeometry.content(of: c.panel.frame) && panelTold?.slot == c.slot
            && panelTold?.keysStay == true && panelTold?.fullScreen == c.isFullScreen,
          "\(taps.count) \(String(describing: told))")
    check("the press tap: the core's way over what it was told: the empty spot Margin's UI with the keys staying, the page area Calculator's",
          panelTold.map { PanelPress.way(CGPoint(x: display.minX + spot.x, y: display.minY + spot.y), $0) } == .ui
            && panelTold.map { p in c.hole.map { PanelPress.way(CGPoint(x: $0.midX, y: $0.midY), p) } } == .some(.through))
    // Safari's panel (HostSafari `overToolbar`) closes at a press in Margin beside it, not at one in it.
    do {
      let hung = made.hungOver, at = CGPoint(x: display.minX + spot.x, y: display.minY + spot.y)
      var shut = 0
      made.shutToolbar = { shut += 1 }
      c.pressed(at)
      let none = shut
      made.hungOver = { HostHung(rect: CGRect(x: at.x - 40, y: at.y - 40, width: 80, height: 80), radius: 18) }
      c.pressed(at)
      let inside = shut
      made.hungOver = { HostHung(rect: CGRect(x: at.x + 40, y: at.y + 40, width: 80, height: 80), radius: 18) }
      c.pressed(at)
      check("Safari's panel: a press in Margin beside it closes it, one in it doesn't, nor any with none open", none == 0 && inside == 0 && shut == 1, "\(none) \(inside) \(shut)")
      made.hungOver = hung
      made.shutToolbar = nil
    }
    do {
      taps.last?.panelClaims = [7001]
      let backs = c.keysGivenBack, hands = c.handBacks.count, delivered = c.deliveredPresses, presses = c.panel.presses, asks = c.keyAsks, active = c.activations.count
      press(c.panel, at: spot, number: 7001)
      try? await Task.sleep(nanoseconds: 300_000_000)
      check("the press tap: a press it delivered to the panel (its number): the panel got it, nothing handed back (the keyboard never moved), nothing waited for, Margin never made active, the panel not asked to be key",
            c.panel.presses == presses + 1 && c.deliveredPresses == delivered + 1 && c.keysGivenBack == backs && c.handBacks.count == hands && c.keyAsks == asks
              && c.activations.count == active && world.keys == calcWindow && taps.last?.panelClaims.isEmpty == true,
            "delivered \(c.deliveredPresses - delivered) keys back \(c.keysGivenBack - backs) hand-backs \(c.handBacks.count - hands)")
      // One it didn't deliver (another window covered the panel there, the window server routed it): handed back as before.
      press(c.panel, at: spot, number: 7002)
      let routedBack = await until(3) { c.keysGivenBack == backs + 1 }
      check("the press tap: a press it didn't deliver (routed): the keys back to Calculator as before", routedBack && c.deliveredPresses == delivered + 1 && c.handBacks.last == calcPid,
            "\(c.keysGivenBack - backs) \(c.handBacks.suffix(2))")
    }
    // A field of Margin's takes the keys (the palette, as ⌘T opens it): the panel told the keys don't stay; let go: they do.
    c.run(.newTab)
    let fieldTold = await until(5) { c.pageWantsKeyboard && (taps.last?.scenes.last ?? nil)?.panels.first?.keysStay == false }
    c.push(#"{"type":"pressOutside"}"#)
    let fieldGone = await until(5) { !c.pageWantsKeyboard && (taps.last?.scenes.last ?? nil)?.panels.first?.keysStay == true }
    check("the press tap: a field of Margin's with the keys told as the keys not staying (its presses routed, as before), and as staying once it lets go", fieldTold && fieldGone,
          "\(fieldTold) \(fieldGone) \(String(describing: (taps.last?.scenes.last ?? nil)?.panels))")
    // The part off (`MarginSidebarTap` NO, or no records): no panel told, the tap gone with no split.
    made.sidebarTap = { false }
    made.paneSceneChanged()
    check("the press tap: the part off (no records, or MarginSidebarTap NO): no panel, and with no split the tap ended", taps.last?.stopped == 1 && (taps.last?.scenes.last ?? nil) == nil && made.paneTap == nil,
          "\(String(describing: taps.last?.scenes.last)) \(taps.last?.stopped ?? -1)")
    made.makePaneTap = { _, _ in nil }
    made.sidebarTap = { false }
    // ---- a double-click on the sidebar's empty part opens the palette (docs/SIDEBAR-PRESS.md), the real page's own ----
    // (Two presses at the spot, the second with its click count 2, as the press tap delivers the window server's own: the
    // page's dblclick. The palette as Margin's key opens it, its field taking the keys; on the page area: nothing.)
    do {
      let byBefore = await js(c.webView, "return marginApp.stats().palette.filter((p) => p.by === 'a double-click on the sidebar').length") as? Int ?? -1
      press(c.panel, at: spot, number: 7101, clicks: 1)
      press(c.panel, at: spot, number: 7102, clicks: 2)
      let opened = await waitJS(c.webView, "return marginApp.appWindow().palette")
      // (Said by the page once it's drawn: its timing's entry, `by` what opened it.)
      let said = await waitJS(c.webView, "return marginApp.stats().palette.filter((p) => p.by === 'a double-click on the sidebar').length === \(byBefore + 1)")
      let field = await until(3) { c.pageWantsKeyboard }
      check("a double-click on the sidebar's empty part (the page's own dblclick): the palette open as Margin's key opens it, said as a double-click's, its field taking the keys",
            opened && said && field, "opened \(opened) said \(said) field \(field)")
      c.push(#"{"type":"pressOutside"}"#)
      let closed = await waitJS(c.webView, "return !marginApp.appWindow().palette")
      // The page area's double-click (`<m-page>`: what's hosted, never Margin's empty part): never the palette. (The rows,
      // the folders, the switcher, the address field and the rest: tests/theme/empty-dblclick.test.ts, every theme, both
      // engines; a press on them here would switch or rename what the rest of this run reads.)
      let row = await js(c.webView, "const r = document.querySelector('m-page')?.getBoundingClientRect(); return r ? [r.left + r.width / 2, r.top + r.height / 2] : null") as? [Double]
      if let row, row.count == 2 {
        let at = CGPoint(x: row[0], y: row[1])
        press(c.panel, at: at, number: 7103, clicks: 1)
        press(c.panel, at: at, number: 7104, clicks: 2)
        try? await Task.sleep(nanoseconds: 300_000_000)
        let none = await js(c.webView, "return !marginApp.appWindow().palette && marginApp.stats().palette.length") as? Int ?? -1
        let byNow = await js(c.webView, "return marginApp.stats().palette.filter((p) => p.by === 'a double-click on the sidebar').length") as? Int ?? -1
        check("the page area's double-click (what's hosted): never the palette", closed && none >= 0 && byNow == byBefore + 1, "closed \(closed) by a double-click \(byNow - byBefore)")
      } else { check("the page area to double-click", false) }
    }
    // ---- what AppKit asks before it keys the panel for a press (the screen run of 2026-11-25, its DIAG lines: AppKit's own
    // left-mouse-down handling of a non-activating panel, `_NSShowNonActivatingKeyWindow`, keyed it whatever its
    // `canBecomeKey`, Margin having been the active app at launch). The panel becomes key on a click only if needed
    // (`becomesKeyOnlyIfNeeded`): the view the press hits says whether (`needsPanelToBecomeKey`). That view, at the empty
    // spot, is Margin's web view; it says no while the keys stay with the app shown, yes while a field of Margin's wants
    // them (the core's `keys_stay`, one rule). Not reproduced here (this process was never active): the question AppKit
    // asks is. ----
    do {
      _ = await until(3) { !c.pageWantsKeyboard }
      let local = NSPoint(x: spot.x, y: c.panel.frame.height - spot.y)
      let hit = c.panel.contentView?.hitTest(local)
      check("a press at the empty spot hits Margin's web view (the view AppKit asks), in a panel that becomes key only if needed",
            hit === c.webView && c.panel.becomesKeyOnlyIfNeeded, "\(String(describing: hit.map { type(of: $0) }))")
      check("…while the keys stay with the app shown (an app shown, no field of Margin's): it doesn't need the panel to become key",
            c.webView.needsPanelToBecomeKey == false && hit?.needsPanelToBecomeKey == false, "\(c.webView.needsPanelToBecomeKey)")
      c.run(.newTab)
      let fieldWants = await until(5) { c.pageWantsKeyboard }
      check("…a field of Margin's wanting the keys (the palette): it does, as before", fieldWants && c.webView.needsPanelToBecomeKey, "\(fieldWants) \(c.webView.needsPanelToBecomeKey)")
      c.push(#"{"type":"pressOutside"}"#)
      _ = await waitJS(c.webView, "return !marginApp.appWindow().palette")
      _ = await until(3) { !c.pageWantsKeyboard }
    }
    // ---- the press tap's own delivery (PaneClickTap.swift `PanelEvents`): a double-click on the empty spot made afresh,
    // put in AppKit's own queue in this process: the page's dblclick, the palette; AppKit never keys the panel nor takes the
    // process for active for it (here, off every display) ----
    do {
      _ = await until(3) { !c.pageWantsKeyboard }
      let content = MarginWindowGeometry.content(of: c.panel.frame)
      let at = CGPoint(x: content.minX + spot.x, y: content.minY + spot.y)
      final class Heard { var active = 0, key = 0 }
      let heard = Heard()
      let observers = [
        NotificationCenter.default.addObserver(forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in heard.active += 1 },
        NotificationCenter.default.addObserver(forName: NSWindow.didBecomeKeyNotification, object: c.panel, queue: .main) { _ in heard.key += 1 },
      ]
      defer { for o in observers { NotificationCenter.default.removeObserver(o) } }
      let activeBefore = NSApp.isActive, pressesBefore = c.panel.presses
      let byBefore = await js(c.webView, "return marginApp.stats().palette.filter((p) => p.by === 'a double-click on the sidebar').length") as? Int ?? -1
      var posted = true
      for (type, count) in [(CGEventType.leftMouseDown, 1), (.leftMouseUp, 1), (.leftMouseDown, 2), (.leftMouseUp, 2)] {
        guard let e = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: at, mouseButton: .left) else { posted = false; continue }
        e.setIntegerValueField(.mouseEventClickState, value: Int64(count))
        e.setIntegerValueField(.mouseEventNumber, value: 7200 + Int64(count))
        posted = PanelEvents.queue(e, window: c.panel.windowNumber, content: content) && posted
      }
      let reached = await until(3) { c.panel.presses == pressesBefore + 2 }
      let said = await waitJS(c.webView, "return marginApp.stats().palette.filter((p) => p.by === 'a double-click on the sidebar').length === \(byBefore + 1)")
      check("the press tap's delivery: a double-click made afresh reaches the panel (both presses) and its page (the palette, as a double-click's)",
            posted && reached && said, "posted \(posted) presses \(c.panel.presses - pressesBefore) said \(said)")
      check("the press tap's delivery: AppKit never took Margin for active for it (as before the presses: \(activeBefore)), never said it became active, never keyed the panel for it",
            NSApp.isActive == activeBefore && heard.active == 0 && heard.key == 0 && !c.panel.isKeyWindow,
            "active \(NSApp.isActive) (before \(activeBefore)), became active \(heard.active), panel key \(heard.key) \(c.panel.isKeyWindow)")
      c.push(#"{"type":"pressOutside"}"#)
      _ = await waitJS(c.webView, "return !marginApp.appWindow().palette")
      _ = await until(3) { !c.pageWantsKeyboard }
    }
  } else { check("an empty spot of the sidebar", false) }
  // (The engine asks Margin's window's page to measure at every look while it waits for a layout at its whole width:
  // a size the window took isn't measured until a frame is drawn, which can be seconds late. The page measures at once.)
  let measuresBefore = await js(c.webView, "return marginApp.stats().measures") as? Int ?? -1
  c.remeasure()
  let measuredAgain = await waitJS(c.webView, "return marginApp.stats().measures > \(measuresBefore)")
  check("Calculator: Margin's window's page measures when asked (no frame needed)", measuresBefore >= 0 && measuredAgain && c.layout?.outside == false && abs((c.layout?.width ?? 0) - display.width) <= 1,
        "\(measuresBefore) \(String(describing: c.layout))")

  // ---- Margin's keys while hosting: held while Margin or a hosted app is in front, the next/previous item of the space ----
  await h.front(mail)
  check("keys: another app in front: Margin's keys let go, ⌘Q that app's own", !shell.shortcuts.isActive && !shell.shortcuts.guardsQuit && !shell.shortcuts.guardsAppKeys && keys.held.isEmpty)
  await h.front(calcPid)
  check("keys: a hosted app in front (Calculator): Margin's keys held, the defaults (⌥⌘↑/↓, ⌘T…), the sidebar's too, and ⌘Q and ⌥⌘Q (Margin asks before it quits)", shell.shortcuts.isActive && keys.held.values.contains(Combo.parse("Alt+Meta+ArrowDown")!)
        && shell.shortcuts.guardsQuit && keys.held.values.contains(Combo.parse("Meta+KeyQ")!) && keys.held.values.contains(Combo.parse("Alt+Meta+KeyQ")!) && keys.held.values.contains(Combo.parse("Alt+KeyS")!), "\(keys.held.values)")
  let calcItem = session.shown[c.id] ?? ""
  keys.press("Alt+Meta+ArrowUp")
  let movedOn = await until(5, { (session.shown[c.id] ?? calcItem) != calcItem })
  await session.idle()
  let prevItem = session.shown[c.id] ?? ""
  check("keys: ⌥⌘↑ with a hosted app in front: the previous item of the space shown (as a sidebar pick)", movedOn && !prevItem.isEmpty && shell.hostedKeysRun.last == "prev-tab → \(c.id)"
        && library.requests.last { $0.type == "activateTab" }?.item == prevItem, "\(shell.hostedKeysRun) \(session.done.suffix(4))")
  keys.press("Alt+Meta+ArrowDown")
  let back = await until(5, { session.shown[c.id] == calcItem && engine.shown == calculator })
  await session.idle()
  check("keys: ⌥⌘↓ then: the next one, Calculator again", back && shell.hostedKeysRun.last == "next-tab → \(c.id)", "\(String(describing: session.shown[c.id])) \(shell.hostedKeysRun)")
  // ---- a hosted app's own keys that would undo its hosting (2026-11-19): Margin's while it's in front ----
  check("app keys: a hosted app in front: its ⌘W, ⇧⌘W, ⌥⌘W, ⌘M, ⌘H, ⌥⌘H, ⌃⌘F are Margin's", shell.shortcuts.guardsAppKeys
        && AppKey.allCases.allSatisfy { k in keys.held.values.contains(k.combo) }, "\(keys.held.values)")
  let appKeysBefore = shell.hostedKeysRun.count, callsThen = world.calls.count
  let beforeKeys = c.window.pageRect
  for k in ["Meta+KeyM", "Ctrl+Meta+KeyF", "Meta+KeyH"] { keys.press(k) }
  _ = await until(3) { shell.hostedKeysRun.count >= appKeysBefore + 3 }
  let aloneByKey = await until(3) { c.window.pageRect == c.contentFrame }
  keys.press("Ctrl+Meta+KeyF")
  let backByItsKey = await until(3) { c.window.pageRect == beforeKeys }
  _ = await until(3) { shell.hostedKeysRun.count >= appKeysBefore + 4 }
  check("app keys: ⌃⌘F in the window Margin hosts: the page alone to the display's edges, and back, never the app's window full screen by itself", aloneByKey && backByItsKey
        && shell.hostedKeysRun.dropFirst(appKeysBefore).filter { $0.contains("the page alone in Margin's window \(c.id)") }.count == 2 && !world.calls.dropFirst(callsThen).contains { $0.contains("fullscreen") || $0.contains("full screen") },
        "alone \(aloneByKey) back \(backByItsKey) \(String(describing: beforeKeys)) \(String(describing: c.window.pageRect)) \(shell.hostedKeysRun.suffix(4))")
  check("app keys: ⌘H in the window Margin hosts: nothing (it would take it out of Margin); ⌘M puts Margin away with it, never the app's window alone; Calculator still shown",
        shell.hostedKeysRun.dropFirst(appKeysBefore).count == 4 && shell.hostedKeysRun.dropFirst(appKeysBefore).filter { $0.contains("in the window Margin hosts: nothing") }.count == 1
        && shell.hostedKeysRun.dropFirst(appKeysBefore).contains { $0.contains("Margin's window \(c.id) put away") } && c.minimized.last == "hidden"
        && engine.shown == calculator && session.shown[c.id] == calcItem && !world.calls.dropFirst(callsThen).contains { $0.hasPrefix("close ") || $0.hasPrefix("hide ") }, "\(shell.hostedKeysRun.suffix(3))")
  world.focused[calcPid] = nil
  keys.press("Meta+KeyW")
  _ = await until(3) { shell.hostedKeysRun.count >= appKeysBefore + 5 }
  check("app keys: ⌘W with its keyboard's window unread: nothing closed", shell.hostedKeysRun.last == "⌘W → the window with its keys unread: nothing"
        && engine.shown == calculator && session.shown[c.id] == calcItem, "\(shell.hostedKeysRun.suffix(2))")
  world.focused[calcPid] = calcWindow
  await h.front(FakeHostWorld.own)
  let menuKey = { (a: MarginMenuAction) in MarginMenu.item(a, in: made.menu)?.keyEquivalent }
  check("menu: Margin in front: every key it has beside its items, ⌘, too", menuKey(.settings) == "," && menuKey(.pinTab) == "d" && menuKey(.newTab) == "t")
  check("keys: Margin itself in front: held, its sidebar key too", shell.shortcuts.isActive && keys.held.values.contains(Combo.parse("Alt+KeyS")!))
  check("app keys: Margin itself in front: let go (its own menu has Close Tab, Minimize, Hide)", !shell.shortcuts.guardsAppKeys && !keys.held.values.contains(Combo.parse("Meta+KeyW")!))
  let pushes = c.pushes
  keys.press("Meta+KeyT")
  check("keys: ⌘T: the palette, in Margin's window", c.pushed.suffix(max(1, c.pushes - pushes)).contains(#"{"type":"command","name":"palette"}"#))
  keys.press("Meta+KeyT") // (and closed again)
  _ = await waitJS(c.webView, "return !document.querySelector('[m-input=\"palette\"]:focus')")
  _ = await until(3) { !c.pageWantsKeyboard }

  // ---- ⌘T with the hosted app in front (bug of 2026-11-17: the palette opened behind the hosted window): drawn over
  // the page area; the pointer there Margin's; Escape: the app has the keys again ----
  await h.front(calcPid)
  check("menu: an app shown in front: only the keys Margin holds there (⌘T, not ⌘D or ⌘,, which are the app's)", menuKey(.settings) == "" && menuKey(.pinTab) == "" && menuKey(.newTab) == "t")
  let paletteAsks = c.keyAsks, paletteMargin = c.activations.count
  // (Nothing its first responder, as a panel that never had the keys: the field's keys must make the web view it.)
  c.panel.makeFirstResponder(nil)
  keys.press("Meta+KeyT")
  let paletteOpen = await waitJS(c.webView, "const i = document.querySelector('[m-input=\"palette\"]'); return !!i && document.activeElement === i")
  _ = await until(3) { c.pageWantsKeyboard && (c.captureAll || !c.hits.isEmpty) }
  // (Where the theme draws its palette, in the window: its field's box.)
  let fieldBox = await js(c.webView, "const r = document.querySelector('[m-input=\"palette\"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]") as? [Double] ?? [0, 0]
  let fieldAt = CGPoint(x: display.minX + fieldBox[0], y: display.minY + fieldBox[1])
  check("⌘T with a hosted app in front: its field has the keys through the panel, Margin never made active: the panel can be key and was asked to be (non-activating: the app stays the active one), the web view its first responder",
        c.pageWantsKeyboard && c.hasKeys && c.panel.allowKey && c.panel.canBecomeKey && c.keyAsks == paletteAsks + 1 && c.panel.firstResponder === c.webView && c.activations.count == paletteMargin,
        "keys \(c.pageWantsKeyboard) has \(c.hasKeys) allow \(c.panel.allowKey) asks \(c.keyAsks - paletteAsks) responder \(String(describing: c.panel.firstResponder)) Margin active \(c.activations.suffix(2))")
  // Typing: real key events to the panel (never through the window server), into the palette's field.
  for (ch, code) in [("a", UInt16(0)), ("b", UInt16(11)), ("c", UInt16(8))] { key(c.panel, ch, code: code) }
  let typed = await waitJS(c.webView, "const i = document.querySelector('[m-input=\"palette\"]'); return !!i && i.value === 'abc'")
  let typedValue = await js(c.webView, "return document.querySelector('[m-input=\"palette\"]')?.value ?? null")
  check("⌘T: what's typed reaches the palette's field (key events to the panel, its web view the first responder)", typed, "\(String(describing: typedValue))")
  // No search provider or history needed. The native index answers in the
  // same round trip, through the real bridge into the theme's results.
  _ = await js(c.webView, """
      const field = document.querySelector('[m-input="palette"]');
      field.value = 'jupyter';
      field.dispatchEvent(new Event('input', { bubbles: true }));
      """)
  let homepage = await waitJS(c.webView, "return [...document.querySelectorAll('.result, .palette-row')].some(r => r.textContent.includes('jupyter.org'))")
  check("⌘T: the offline website directory supplies a homepage through the native bridge", homepage)
  // ⌘A then a letter (Margin not the active app: the hosted app's menu bar, so Margin's web view sends the editing keys itself).
  if let selectAll = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: .command, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: c.panel.windowNumber,
                                      context: nil, characters: "a", charactersIgnoringModifiers: "a", isARepeat: false, keyCode: 0) {
    let took = c.webView.performKeyEquivalent(with: selectAll)
    key(c.panel, "z", code: 6)
    let replaced = await waitJS(c.webView, "return document.querySelector('[m-input=\"palette\"]')?.value === 'z'")
    let value = await js(c.webView, "return document.querySelector('[m-input=\"palette\"]')?.value ?? null")
    check("⌘T: ⌘A in the field with Margin not the active app selects what's typed (then typing replaces it)", took && replaced, "took \(took) \(String(describing: value))")
  }
  check("⌘T with a hosted app in front: the palette open in Margin's window, its field focused, over the page area, Calculator still shown",
        paletteOpen && c.pageWantsKeyboard && page.contains(fieldAt) && c.hosted == calcWindow && c.pageState == .shown,
        "open \(paletteOpen) keys \(c.pageWantsKeyboard) field \(fieldAt) page \(page)")
  // (Off every display WebKit can keep an older frame of a layer that just appeared: the page is asked for a new one
  // until the window server's picture has it. On the real screen it's check10's step c1.)
  for _ in 0..<30 where windowAlpha(c.panel, at: [CGPoint(x: fieldBox[0], y: fieldBox[1])]) != [255] {
    _ = await js(c.webView, "const el = document.querySelector('[m-input=\"palette\"]'); el.style.outlineOffset = el.style.outlineOffset ? '' : '0px'; void el.offsetWidth; await new Promise((done) => requestAnimationFrame(() => done(true))); return true")
    _ = await until(0.1) { windowAlpha(c.panel, at: [CGPoint(x: fieldBox[0], y: fieldBox[1])]) == [255] }
  }
  check("⌘T: as the window server pictures Margin's window, the palette's pixels are painted over the page area (alpha 255 at its field)",
        windowAlpha(c.panel, at: [CGPoint(x: fieldBox[0], y: fieldBox[1])]) == [255], "\(String(describing: windowAlpha(c.panel, at: [CGPoint(x: fieldBox[0], y: fieldBox[1])])))")
  // (As soon as the page has said where its palette is: its report of what it draws over the page area follows the draw.)
  _ = await until(3) { c.pointerMoved(fieldAt, buttonsDown: false); return !c.panel.ignoresMouseEvents }
  let overPalette = c.panel.ignoresMouseEvents
  check("⌘T: the pointer over the palette is Margin's (not passed to the app under it)", !overPalette, "hits \(c.hits.count) all \(c.captureAll)")
  // A file chooser that something of Margin's still open asked for closes (Edit Theme Color's Add Picture…): the app shown is
  // the active one again, and the keys come back to what's open, which would else lose Escape and ⌘Z to the app.
  let chooserAsks = c.keyAsks, chooserHands = c.handBacks.count
  c.keysBack("a file chooser closed")
  check("a file chooser closed over something of Margin's still open: the app shown active again, the keys that thing's again, not let go",
        c.handBacks.count == chooserHands + 1 && c.handBacks.last == calcPid && c.keyAsks == chooserAsks + 1 && c.pageWantsKeyboard && c.hasKeys && c.panel.allowKey && c.panel.firstResponder === c.webView,
        "hand-backs \(c.handBacks.count - chooserHands) asks \(c.keyAsks - chooserAsks) wants \(c.pageWantsKeyboard) has \(c.hasKeys) allow \(c.panel.allowKey)")
  let letsBefore = c.keyLets, handsEscape = c.handBacks.count
  key(c.panel, "\u{1b}", code: 53) // (Escape, a real key event to the panel)
  let paletteClosed = await waitJS(c.webView, "return !document.querySelector('[m-input=\"palette\"]')")
  let keysBack = await until(3) { !c.pageWantsKeyboard && c.handBacks.count == handsEscape + 1 }
  _ = await until(3) { !c.captureAll && !(c.slot?.hits.contains { $0.contains(CGPoint(x: centred.midX, y: centred.midY)) } ?? true) }
  c.pointerMoved(CGPoint(x: centred.midX, y: centred.midY), buttonsDown: false)
  check("⌘T then Escape: the palette gone, the panel lets go of the keys (it can't be key any more), Margin never made active, the keys and the pointer the hosted app's again",
        paletteClosed && keysBack && c.keyLets == letsBefore + 1 && !c.hasKeys && !c.panel.allowKey && !c.panel.canBecomeKey && c.activations.count == paletteMargin
          && c.handBacks.last == calcPid && world.keys == calcWindow && c.panel.ignoresMouseEvents,
        "closed \(paletteClosed) hand-backs \(c.handBacks.suffix(2)) lets \(c.keyLets - letsBefore) has \(c.hasKeys) allow \(c.panel.allowKey) Margin active \(c.activations.suffix(2)) keys \(String(describing: world.keys)) ignoring \(c.panel.ignoresMouseEvents)")
  // ---- ⌘N with the app shown: a small window over it, that one's app live behind it (2026-12-30) ----
  do {
    var small = MarginWindowController.Options()
    (small.front, small.frame) = (made.options.front, CGRect(x: HostedMargin.frame.minX + 80, y: HostedMargin.frame.minY + 60, width: 900, height: 620))
    let w = made.open(small, from: c.id, palette: true, new: true)
    w.visible = { true }
    _ = await until(15) { w.isReady }
    made.uses(w)
    let field = await until(5) { w.pageWantsKeyboard }
    check("⌘N over a hosted app: the new one in use, its command bar's field with the keys; the app shown behind it as it was", field && made.front === w && w.isNew && w.hasKeys
            && c.hosted == calcWindow && c.pageState == .shown && shell.hosted?.hostingWindow == c.id, "\(field) \(w.hasKeys) \(String(describing: c.hosted)) \(c.pageState)")
    let behind = await until(2) { made.isBehindNew(c) && c.panelScene == nil && c.behindScene != nil }
    check("... presses on its sidebar are macOS's to give, its app's window stays put all the same", behind)
    let hands = c.handBacks.count + w.handBacks.count, asks = w.homeAsks
    key(w.panel, "\u{1b}", code: 53)
    let home = await until(3) { !w.pageWantsKeyboard && w.homeAsks > asks }
    check("... Escape: the keys are Margin's from then on, never the app's behind it", home && c.handBacks.count + w.handBacks.count == hands && w.isNew && !w.hasKeys, "\(home) \(c.handBacks.suffix(2)) \(w.handBacks)")
    // The app behind it the front one still, its own key pressed: ⌘W is the new one's.
    await h.front(calcPid)
    let open = made.controllers.count
    shell.runAppKey(.closeTab)
    let gone = await until(3) { w.isClosed }
    check("... ⌘W with the app behind it in front: the new window closed, that app's item open as before", gone && made.controllers.count == open - 1 && !c.isClosed && c.hosted == calcWindow, "\(gone) \(shell.hostedKeysRun.suffix(2))")
    made.uses(c)
    let back = await until(2) { made.front === c && c.panelScene != nil && c.behindScene == nil }
    check("... and the one behind it is in use again", back && c.pageState == .shown)
  }
  // The WebKit bridge receives a tool request before the menu's focus release.
  // Simulate that order without pressing any real toolbar button.
  let beforeTool = c.keysGivenBack
  c.pageSaid("focus", ["on": true])
  c.pageWillSendTool(["action": "extension", "id": "org.test.extension"])
  c.pageSaid("focus", ["on": false])
  check("a native toolbar action releases the menu without raising the hosted page",
        !c.pageWantsKeyboard && !c.hasKeys && !c.panel.allowKey && c.keysGivenBack == beforeTool)
  c.pageSaid("focus", ["on": true])
  c.pageWillSendTool(["action": "extensions"])
  c.pageSaid("focus", ["on": false])
  check("listing extensions keeps the next ordinary keyboard return", c.keysGivenBack == beforeTool + 1)
  await session.idle()
  await watch(0.2) // (the keys' way back to Calculator over before the person goes to another app)
  await h.front(mail)
  check("keys: let go again once another app is in front", !shell.shortcuts.isActive, "front \(String(describing: world.front)) \(world.calls.suffix(4))")

  // ---- the sidebar's edge dragged: the page's own handle, pointer events as WebKit hands a person's drag ----
  // (Each event at the handle, `dx` from where the press landed; the handle moves with the width, the pointer doesn't.)
  func handle(_ type: String, dx: Double = 0) async {
    _ = await js(c.webView, """
      const h = document.querySelector('[m-resize]'); const r = h.getBoundingClientRect();
      if ('\(type)' === 'pointerdown' || '\(type)' === 'dblclick') window.__resizeAt = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      const at = window.__resizeAt;
      const init = { bubbles: true, cancelable: true, composed: true, button: 0, buttons: \(type == "pointerup" || type == "dblclick" ? 0 : 1), clientX: at.x + \(dx), clientY: at.y };
      h.dispatchEvent('\(type)' === 'dblclick' ? new MouseEvent('dblclick', init) : new PointerEvent('\(type)', { ...init, pointerId: 7, isPrimary: true }));
      return true
    """)
  }
  func called(_ prefix: String, since: Int) -> [String] { world.calls.dropFirst(since).filter { $0.hasPrefix(prefix) } }
  let placings = { session.done.filter { $0.hasPrefix("page area changed") }.count }
  let left = { c.window.pageRect?.minX ?? 0 }
  // A resizable app (TextEdit): it follows the drag, and is laid out once as the button is let go.
  _ = library.perform("activateTab", ["windowId": c.id, "tabId": item])
  guard await until(10, { engine.shown == textEdit }) else { return check("resize: back to the app", false, "\(session.done.suffix(4))") }
  await session.idle()
  try? await Task.sleep(nanoseconds: 300_000_000)
  var mark = world.calls.count
  let placed = placings(), statesMark = c.pageStates.count
  await handle("pointerdown")
  check("resize: a press on the handle alone: nothing held", session.resizing == nil)
  await handle("pointermove", dx: 12)
  await handle("pointermove", dx: 24)
  guard await until(5, { session.resizing == c.id }) else { return check("resize: the drag reaches the app (the page's sidebar.resizing)", false, "\(c.asks.suffix(4)) \(session.done.suffix(3))") }
  c.remeasure() // (a test's window gets no frames: the page's place as it is now)
  let live = await until(5, { left() == page.minX + 24 })
  let dragged = c.window.pageRect ?? .zero
  let followed = await until(3) { h.rests(textEdit, over: dragged) && c.hole == dragged }
  check("resize: while dragged the page area follows the pointer, and the app's window and the hole with it, before the button is let go: still shown, nothing said to the page",
        live && followed && c.pageState == .shown && c.ground.hole == inContent(dragged) && c.ground.color == ground && c.pageStates.count == statesMark && placings() == placed
          && !called("frame \(editWindow)", since: mark).isEmpty,
        "live \(live) page \(dragged) window \(h.bounds(textEdit)) want \(h.place(textEdit, over: dragged)) hole \(String(describing: c.hole)) states \(c.pageStates.dropFirst(statesMark)) placings \(placings() - placed)")
  c.pointerMoved(CGPoint(x: dragged.minX - 10, y: dragged.midY), buttonsDown: false)
  let framePointer = c.panel.ignoresMouseEvents
  c.pointerMoved(CGPoint(x: dragged.midX, y: dragged.midY), buttonsDown: false)
  check("resize: the sidebar still receives the pointer, the page area is the app's", !framePointer && c.panel.ignoresMouseEvents)
  // (What seeing through rests on: nothing the page draws covers the middle of its page slot. Every element whose box
  // holds that point, whether or not it takes the pointer, has no background of its own. The theme's loader card, drawn
  // for the last first open, has faded out by now.)
  let loaderGone = await waitJS(c.webView, "const l = document.querySelector('.arcadia > m-page-loader'); return !l || (getComputedStyle(l).visibility === 'hidden' && +getComputedStyle(l).opacity === 0)")
  check("resize: the theme's loader card, drawn for the placing before, has faded out and is hidden", loaderGone)
  let slotClear = await js(c.webView, """
    const r = document.querySelector('m-page').getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const paints = [...document.querySelectorAll('*')].filter((el) => {
      const b = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if (!(b.left <= x && x <= b.right && b.top <= y && y <= b.bottom) || cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) return false;
      return !/^(rgba\\(0, 0, 0, 0\\)|transparent)$/.test(cs.backgroundColor) || cs.backgroundImage !== 'none';
    });
    return paints.map((el) => el.localName + '.' + el.className).join(' | ')
  """) as? String
  check("resize: the page draws nothing over the middle of its page slot while shown (the hosted window shows through there)", slotClear == "", slotClear ?? "not read")
  await handle("pointermove", dx: 40)
  await handle("pointerup", dx: 40)
  guard await until(5, { session.resizing == nil && placings() == placed + 1 }) else { return check("resize: let go", false, "\(session.done.suffix(4)) placings \(placings() - placed)") }
  await session.idle()
  let narrower = c.window.pageRect ?? .zero
  let settled = await until(3) { h.rests(textEdit, over: narrower) && c.hole == narrower }
  check("resize: let go: the page area 40 pt narrower from its left, the app laid out for it once, still in view with no loader, the frame round it as the theme draws it",
        narrower.minX == page.minX + 40 && narrower.maxX == page.maxX && settled && engine.placement.page == narrower && h.seen == [editWindow] && placings() == placed + 1
          && c.pageStates.count == statesMark && c.ground.hole == inContent(narrower) && c.ground.radii == radii && c.pageGround == ground && c.window.frame.width == display.width,
        "\(narrower) window \(h.bounds(textEdit)) hole \(String(describing: c.hole)) seen \(h.seen) placings \(placings() - placed) states \(c.pageStates.dropFirst(statesMark))")
  let savedWidth = await js(c.webView, "return getComputedStyle(document.querySelector('.arcadia')).getPropertyValue('--m-sidebar-width').trim()") as? String ?? ""
  check("resize: the width saved as Margin's one sidebar width, every theme's (asked of the source), drawn from it", c.asks.contains("updateSettings") && !savedWidth.isEmpty, "\(savedWidth)")
  // An app out of view through that drag, of a size of its own (Calculator): in the middle of the page area as it is now.
  _ = library.perform("activateTab", ["windowId": c.id, "tabId": calcItem])
  let middleNow = await until(5) { engine.shown == calculator && h.rests(calculator, over: narrower) && c.hole == h.bounds(calculator) }
  check("resize: Calculator, out of view meanwhile, comes up in the middle of the page area as it is now", middleNow, "\(h.bounds(calculator)) want \(h.place(calculator, over: narrower)) hole \(String(describing: c.hole))")
  _ = library.perform("activateTab", ["windowId": c.id, "tabId": item])
  _ = await until(5) { engine.shown == textEdit && c.hole == narrower }
  await session.idle()
  // Double-click on the handle: the theme's default width, as one change.
  mark = world.calls.count
  await handle("dblclick")
  let backAtDefault = await until(10, { c.window.pageRect == page && engine.placement.page == page && session.resizing == nil && c.pageState == .shown && h.rests(textEdit, over: page) && c.hole == page })
  await session.idle()
  check("resize: a double-click on the handle: the default width again, the app placed for it, still shown", backAtDefault && engine.shown == textEdit && c.hosted == editWindow && session.shown[c.id] == item,
        "\(String(describing: c.window.pageRect)) want \(page) window \(h.bounds(textEdit)) \(session.done.suffix(4))")

  // ---- which of the copy's windows Margin draws: only the one it hosts; the person's own told not (their ⌘T stays
  // Safari's way) ----
  shell.track()
  let told = { (id: Int) in fake.all("drawn") { int($0["windowId"]) == id }.last.flatMap { $0["on"] as? Bool } }
  check("drawn: the person's own Safari window told not drawn, the hosted one drawn, each once",
        told(1) == false && told(madeId ?? -1) == true && fake.all("drawn") { int($0["windowId"]) == 1 }.count == 1,
        "\(fake.all("drawn").map { "\(int($0["windowId"]) ?? -1)=\($0["on"] ?? "?")" })")

  // ---- Keep open off while an app is hosted (Tirth, 2026-11-20; docked whatever it was until then): the sidebar
  // hidden, the app placed at the frame's page area, brought out over the app from the left edge (Margin's window is in
  // front of it), Margin's the pointer on it; Keep open on again: docked, the app placed beside it again ----
  do {
    let before = engine.shown, wide = { engine.placement.page.minX - display.minX < 20 && c.window.pageRect == engine.placement.page }
    _ = made.source.perform("updateSettings", ["patch": ["sidebarPinnedOpen": false]])
    c.stateChanged(); c.sendState()
    let hiddenDrawn = await waitJS(c.webView, "return document.querySelector('.arcadia')?.dataset.sidebar === 'hidden'")
    let placedWide = await until(10, { wide() && h.rests(textEdit, over: engine.placement.page) })
    await session.idle()
    check("Keep open off while an app is hosted: the sidebar hidden, the app placed at the frame's page area (the theme's frame alone at its left), still shown",
          before == textEdit && hiddenDrawn && placedWide && engine.shown == before && c.layout?.hosted == true,
          "page \(engine.placement.page) window \(h.bounds(textEdit)) shown \(String(describing: engine.shown))")
    c.pointerMoved(CGPoint(x: display.minX + 2, y: display.midY))
    let peeked = await waitJS(c.webView, "return document.querySelector('.arcadia')?.dataset.sidebar === 'peek'")
    let onSidebar = CGPoint(x: display.minX + 120, y: display.midY), onApp = CGPoint(x: display.maxX - 200, y: display.midY)
    let marginTakes = await until(3, { c.slot.map { !PassThrough.pageGets(onSidebar, $0) } ?? false })
    let appGets = c.slot.map { PassThrough.pageGets(onApp, $0) } ?? false
    check("…the left edge brings it out over the app: Margin takes the pointer on it, the app keeps it beside it; the app not placed again for it",
          peeked && marginTakes && appGets && wide() && h.rests(textEdit, over: engine.placement.page), "peeked \(peeked) margin \(marginTakes) app \(appGets) page \(engine.placement.page)")
    // It goes with the pointer (2026-12-29: "sometimes the sidebar is not closing by itself"), also when no move says so: looked
    // at as long as it's out, and no longer.
    let away = "return document.querySelector('.arcadia')?.dataset.sidebar === 'hidden'", out = "return document.querySelector('.arcadia')?.dataset.sidebar === 'peek'"
    let atEdge = CGPoint(x: display.minX, y: display.midY)
    c.harnessPointer = (onSidebar, false, true)
    let watched = await until(3) { c.pointerWatched }
    try? await Task.sleep(nanoseconds: 500_000_000) // (longer than one the pointer left stays)
    let stayed = await js(c.webView, out) as? Bool == true
    c.harnessPointer = (onApp, false, true)
    let gone = await waitJS(c.webView, away)
    let unwatched = await until(3) { !c.pointerWatched }
    check("…the pointer on it: it stays; over the app with no move heard: it goes, and nothing looks where the pointer is any more",
          watched && stayed && gone && unwatched, "watched \(watched) stayed \(stayed) gone \(gone) unwatched \(unwatched)")
    c.harnessPointer = nil
    c.pointerMoved(atEdge)
    let outAgain = await waitJS(c.webView, out)
    c.harnessPointer = (onSidebar, false, false)
    check("…on it, and Margin not in view there any more (Mission Control, another Desktop, a window over it): it goes", await waitJS(c.webView, away) && outAgain, "out \(outAgain)")
    c.harnessPointer = nil
    c.pointerMoved(onApp)
    c.push(#"{"type":"command","name":"toggle-sidebar"}"#)
    let byKey = await waitJS(c.webView, out)
    try? await Task.sleep(nanoseconds: 500_000_000)
    let kept = await js(c.webView, out) as? Bool == true
    c.pressed(onApp)
    check("…brought out by its key, the pointer over the app: it stays till a press on the app", await waitJS(c.webView, away) && byKey && kept, "out \(byKey) kept \(kept)")
    c.pointerMoved(onApp)
    _ = made.source.perform("updateSettings", ["patch": ["sidebarPinnedOpen": true]])
    c.stateChanged(); c.sendState()
    let dockedAgain = await waitJS(c.webView, "return document.querySelector('.arcadia')?.dataset.sidebar === 'open'")
    let backBeside = await until(10, { engine.placement.page == page && h.rests(textEdit, over: page) })
    await session.idle()
    check("Keep open on again: docked, the app placed beside it again, still shown", dockedAgain && backBeside && engine.shown == before && c.window.pageRect == page,
          "page \(engine.placement.page) docked \(page) window \(h.bounds(textEdit))")
    // A layout its page didn't measure hosting (the launcher's, from before hosting began): never a hosted placement, so
    // nothing is placed by it; the same measured hosting: the placement.
    if let real = c.layout {
      var geometry: JSONObject = ["insets": ["left": real.left, "top": real.top, "right": real.right, "bottom": real.bottom], "radius": real.radius, "radii": real.radii,
                                  "container": ["width": real.width, "height": real.height], "mode": real.mode, "fills": real.fills]
      c.pageSaid("layout", ["geometry": geometry])
      let none = c.hostedPlacement == nil && c.pageAreaWhyNot.contains("launcher")
      geometry["pageHosted"] = true
      c.pageSaid("layout", ["geometry": geometry])
      await session.idle()
      check("a layout its page didn't measure hosting (the launcher's): no hosted placement, nothing placed by it; measured hosting: the placement again",
            none && c.hostedPlacement?.page == page && engine.placement.page == page && engine.shown == before, "\(String(describing: c.hostedPlacement)) \(c.pageAreaWhyNot)")
    } else { check("a layout to check the hosted placement with", false) }
  }

  await h.front(h.pid(textEdit))
  // ---- the hosted app keeping its keys: the sidebar's hover lit by the pointer's moves, Margin's menus staying up
  // (Tirth, 2026-11-20: nothing highlighted under the pointer, the "+" menu gone as it came) ----
  do {
    // (A point of the page in the window server's coordinates, and in the web view's window's.)
    func centre(_ selector: String) async -> CGPoint? {
      guard let r = await js(c.webView, "const r = document.querySelector('\(selector)')?.getBoundingClientRect(); return r ? [r.left + r.width / 2, r.top + r.height / 2] : null") as? [Double], r.count == 2 else { return nil }
      return CGPoint(x: r[0], y: r[1])
    }
    // (A row that isn't the one shown: the shown one's own fill wins over hover in the theme.)
    let rowSelector = ".margin-sidebar .tab:not(.active)"
    guard let row = await centre(rowSelector) else { return check("a sidebar row to hover", false) }
    let fill = "return getComputedStyle(document.querySelector('\(rowSelector)')).backgroundColor"
    let before = await js(c.webView, fill) as? String
    let pushesBefore = c.hoverPushes
    c.pointerMoved(CGPoint(x: display.minX + row.x, y: display.minY + row.y), buttonsDown: false)
    let marked = await waitJS(c.webView, "return document.querySelector('\(rowSelector)')?.hasAttribute('m-hover') === true")
    let after = await js(c.webView, fill) as? String
    check("hover: the hosted app with the keys (Margin's panel not key, so WebKit's own :hover can't), the pointer over a sidebar row: the row marked by Margin's page and drawn with the theme's hover fill",
          !c.panel.isKeyWindow && marked && before != nil && after != nil && before != after && c.hoverPushes > pushesBefore && c.pageState == .shown,
          "marked \(marked) fill \(String(describing: before)) → \(String(describing: after)) pushes \(c.hoverPushes - pushesBefore) key \(c.panel.isKeyWindow)")
    c.pointerMoved(CGPoint(x: display.maxX - 200, y: display.midY), buttonsDown: false)
    let cleared = await waitJS(c.webView, "return !document.querySelector('[m-hover]')")
    let back = await js(c.webView, fill) as? String
    let pushesOver = c.hoverPushes
    c.pointerMoved(CGPoint(x: display.maxX - 180, y: display.midY), buttonsDown: false)
    _ = await waitJS(c.webView, "return true")
    check("hover: over the hosted app again: nothing of Margin's marked, the row's own fill again, and nothing more said to the page there",
          cleared && back == before && c.hoverPushes == pushesOver, "cleared \(cleared) fill \(String(describing: back)) pushes \(c.hoverPushes - pushesOver)")
    // The row shown (the active one) under the pointer: its own fill kept, as with WebKit's :hover (2026-11-20: the
    // rewritten selector outweighed the theme's `.active` rule, so the active row took the hover fill).
    let activeSelector = ".margin-sidebar :is(.tab, .pin).active"
    if let active = await centre(activeSelector) {
      let activeFill = "return getComputedStyle(document.querySelector('\(activeSelector)')).backgroundColor"
      let plainActive = await js(c.webView, activeFill) as? String
      c.pointerMoved(CGPoint(x: display.minX + active.x, y: display.minY + active.y), buttonsDown: false)
      let markedActive = await waitJS(c.webView, "return document.querySelector('\(activeSelector)')?.hasAttribute('m-hover') === true")
      try? await Task.sleep(for: .milliseconds(400)) // (past any fill transition)
      let hoveredActive = await js(c.webView, activeFill) as? String
      check("hover: the row shown, under the pointer (Margin's mark on it): its own active fill kept, never the hover fill",
            markedActive && plainActive != nil && hoveredActive == plainActive && plainActive != after,
            "marked \(markedActive) fill \(String(describing: plainActive)) → \(String(describing: hoveredActive)) hover \(String(describing: after))")
      c.pointerMoved(CGPoint(x: display.maxX - 200, y: display.midY), buttonsDown: false)
      _ = await waitJS(c.webView, "return !document.querySelector('[m-hover]')")
    } else { check("the row shown, to hover", false) }
    // A run of moves 2 ms apart for 200 ms over the sidebar: said to the page once a frame at most, the last place in the end.
    if let rows = await js(c.webView, "return [...document.querySelectorAll('\(rowSelector)')].slice(0, 2).map(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })") as? [[Double]], rows.count == 2 {
      let burstStart = c.hoverPushes, t0 = Date()
      for i in 0..<100 {
        let r = rows[i < 99 ? 0 : 1]
        c.pointerMoved(CGPoint(x: display.minX + r[0] + Double(i % 3), y: display.minY + r[1]), buttonsDown: false)
        try? await Task.sleep(nanoseconds: 2_000_000)
      }
      let took = Date().timeIntervalSince(t0)
      let last = await waitJS(c.webView, "return document.querySelectorAll('\(rowSelector)')[1]?.hasAttribute('m-hover') === true")
      let said = c.hoverPushes - burstStart
      let hz = c.hoverHz
      let frames = Int((took * Double(hz)).rounded(.up)) + 2
      check("hover: a run of moves (100 in \(Int(took * 1000)) ms) said to the page once a frame at most (\(said), at most \(frames) at \(hz) Hz), the last place marked in the end",
            said >= 2 && said <= frames && last, "said \(said) frames \(frames) last \(last)")
      c.pointerMoved(CGPoint(x: display.maxX - 200, y: display.midY), buttonsDown: false)
      _ = await waitJS(c.webView, "return !document.querySelector('[m-hover]')")
      let rested = await until(2) { !c.hoverClockRunning }
      check("hover: the frame clock and fallback stop when the pointer rests", rested)
      // Hold the first reply across several display frames. The last position
      // (including a leave) should be the only other one sent to WebKit.
      for leave in [false, true] {
        _ = await js(c.webView, """
          const receive = marginApp.receive;
          marginApp.receive = (m, sampledAt) => {
            const result = receive(m, sampledAt);
            if (JSON.parse(m).type !== 'hoverAt') return result;
            window.hoverStamped = Number.isFinite(sampledAt) && sampledAt >= performance.timeOrigin;
            marginApp.receive = receive;
            return new Promise(resolve => window.releaseHover = () => { delete window.releaseHover; resolve(); });
          };
          """)
        let start = c.hoverPushes
        func move(_ i: Int) {
          c.pointerMoved(CGPoint(x: display.minX + rows[i][0], y: display.minY + rows[i][1]), buttonsDown: false)
        }
        move(0)
        let held = await waitJS(c.webView, "return !!window.releaseHover && window.hoverStamped")
        for i in 0..<4 {
          move(i % 2)
          try? await Task.sleep(for: .milliseconds(20)) // longer than a 60 Hz frame while the first delivery is held
        }
        if leave { c.pointerMoved(CGPoint(x: display.maxX - 200, y: display.midY), buttonsDown: false) }
        let during = c.hoverPushes - start
        _ = await js(c.webView, "window.releaseHover?.()")
        let latest = await waitJS(c.webView, leave ? "return !document.querySelector('[m-hover]')" : "return document.querySelectorAll('\(rowSelector)')[1].hasAttribute('m-hover')")
        check("hover: while WebKit is busy only the latest \(leave ? "leave" : "row") follows the first move",
              held && during == 1 && latest && c.hoverPushes - start == 2, "held \(held), during \(during), total \(c.hoverPushes - start)")
      }
    } else { check("two sidebar rows to hover", false) }
    // WebKit's own :hover left where it was (the row the pointer was over while Margin's panel was key: it follows no move
    // once the panel isn't), Margin's marks on another row: only the marked one lit (Tirth's recording, 2026-11-20: the
    // row from before stayed lit beside the one under the pointer).
    if let rows = await js(c.webView, "return [...document.querySelectorAll('\(rowSelector)')].slice(0, 2).map(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })") as? [[Double]], rows.count == 2 {
      let fillOf = { (i: Int) in "return getComputedStyle(document.querySelectorAll('\(rowSelector)')[\(i)]).backgroundColor" }
      let plain = await js(c.webView, fillOf(1)) as? String
      let sel = NSSelectorFromString("_simulateMouseMove:")
      let p0 = c.webView.convert(NSPoint(x: rows[0][0], y: rows[0][1]), to: nil)
      if c.webView.responds(to: sel), let e = NSEvent.mouseEvent(with: .mouseMoved, location: p0, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                                                             windowNumber: c.panel.windowNumber, context: nil, eventNumber: 0, clickCount: 0, pressure: 0) {
        _ = c.webView.perform(sel, with: e) // (WebKit's own hover, as a key panel's move gives it: the test's way to get one)
        let webKitHover = await waitJS(c.webView, "return document.querySelectorAll('\(rowSelector)')[0].matches(':hover')")
        c.pointerMoved(CGPoint(x: display.minX + rows[1][0], y: display.minY + rows[1][1]), buttonsDown: false)
        let marked = await waitJS(c.webView, "return document.querySelectorAll('\(rowSelector)')[1].hasAttribute('m-hover') && !document.querySelectorAll('\(rowSelector)')[0].hasAttribute('m-hover')")
        let stale = await js(c.webView, fillOf(0)) as? String, lit = await js(c.webView, fillOf(1)) as? String
        let closeShown = await js(c.webView, "return [0, 1].map((i) => getComputedStyle(document.querySelectorAll('\(rowSelector)')[i].querySelector('.icon')).visibility)") as? [String]
        let stillWebKits = await js(c.webView, "return document.querySelectorAll('\(rowSelector)')[0].matches(':hover')") as? Bool
        check("hover: WebKit's own :hover left on a row from before, Margin's marks on another: the old one drawn plain (no fill, no ×), only the one under the pointer lit",
              webKitHover && marked && stillWebKits == true && plain != nil && stale == plain && lit != plain && closeShown == ["hidden", "visible"],
              "webkit \(webKitHover) marked \(marked) still \(String(describing: stillWebKits)) plain \(String(describing: plain)) old \(String(describing: stale)) new \(String(describing: lit)) × \(String(describing: closeShown))")
        c.pointerMoved(CGPoint(x: display.maxX - 200, y: display.midY), buttonsDown: false)
        _ = await waitJS(c.webView, "return !document.querySelector('[m-hover]')")
      } else { check("WebKit's test hook for its own hover", false) }
    } else { check("two sidebar rows for the old hover", false) }
    let rewritten = await js(c.webView, "let n = 0, m = 0; const walk = (rules) => { for (const r of rules) { if (r.selectorText) { if (/:hover/.test(r.selectorText)) n++; if (r.selectorText.includes('[m-hover]')) m++; } if (r.cssRules) walk(r.cssRules); } }; for (const s of document.adoptedStyleSheets) walk(s.cssRules); return [n, m]") as? [Int]
    check("hover: the window alone owns the theme's and Margin's hover fills, including while the panel has the keys", rewritten?.first == 0 && (rewritten?.last ?? 0) > 0, "\(String(describing: rewritten))")

    // The "+" pressed (a real press, the web view's own): its menu up, and still up after the press's hand-back.
    guard let plus = await centre(".margin-sidebar .add") else { return check("the sidebar's + button", false) }
    let inWindow = c.webView.convert(NSPoint(x: plus.x, y: plus.y), to: nil)
    let handBacks = c.handBacks.count
    for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
      if let e = NSEvent.mouseEvent(with: type, location: inWindow, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: c.panel.windowNumber,
                                    context: nil, eventNumber: 0, clickCount: 1, pressure: type == .leftMouseDown ? 1 : 0) {
        if type == .leftMouseDown { c.webView.mouseDown(with: e) } else { c.webView.mouseUp(with: e) }
      }
    }
    let menuUp = await waitJS(c.webView, "return !!document.querySelector('m-menu .tab-menu')")
    let wants = await until(2, { c.pageWantsKeyboard })
    c.afterPress()
    let stillUp = await waitJS(c.webView, "return !!document.querySelector('m-menu .tab-menu')")
    check("the + menu: up at the press, the keys taken for it as a field takes them (its arrows, Return, Escape), so the press's hand-back gives nothing back; still up",
          menuUp && wants && stillUp && c.handBacks.count == handBacks, "up \(menuUp) wants \(wants) still \(stillUp) handBacks \(c.handBacks.count - handBacks)")
    // Keep the menu open throughout. The final crossing wins, including
    // when the first move is still on its way to the web process.
    let folder = "m-menu .menu-item[data-icon=folder]"
    if let first = await centre("m-menu .menu-item"), let last = await centre(folder), first != last {
      let start = c.hoverPushes
      for p in [first, last, first, last] {
        c.pointerMoved(CGPoint(x: display.minX + p.x, y: display.minY + p.y), buttonsDown: false)
      }
      let marked = await waitJS(c.webView, """
        const row = document.querySelector('\(folder)[m-hover]');
        return !!row && document.querySelectorAll('m-menu .menu-item[m-hover]').length === 1
          && getComputedStyle(row).backgroundColor !== 'rgba(0, 0, 0, 0)';
        """)
      let rested = await until(2) { !c.hoverClockRunning }
      check("the + menu: rapid reversals leave only the final row lit and the clock at rest",
            marked && rested && c.pageWantsKeyboard && c.hoverPushes - start <= 2,
            "marked \(marked) rested \(rested) pushes \(c.hoverPushes - start)")
    } else { check("two distinct rows in the + menu to hover", false) }
    _ = await js(c.webView, "const m = document.querySelector('m-menu .tab-menu'); (m?.querySelector('[m-action]') ?? m)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true")
    let closed = await waitJS(c.webView, "return !document.querySelector('m-menu .tab-menu')")
    let given = await until(2, { !c.pageWantsKeyboard && c.handBacks.count == handBacks + 1 })
    check("the + menu closed (Escape): the keys back to the hosted app at once", closed && given, "closed \(closed) wants \(c.pageWantsKeyboard) handBacks \(c.handBacks.count - handBacks)")
  }

  // ---- ⌘Q with an app Margin hosts in front: Margin's own prompt ----
  await h.front(h.pid(textEdit))
  let running = Set(world.apps.keys), itemNow = session.shown[c.id]
  let untouched = { quit.asked == 0 && Set(world.apps.keys) == running && engine.shown == textEdit && session.shown[c.id] == itemNow && h.over(textEdit) && !world.calls.contains { $0.hasPrefix("terminate") } }
  check("quit: a hosted app in front: ⌘Q and ⌥⌘Q are Margin's first", shell.shortcuts.guardsQuit && keys.held.values.contains(Combo.parse("Meta+KeyQ")!) && keys.held.values.contains(Combo.parse("Alt+Meta+KeyQ")!))
  keys.press("Meta+KeyQ")
  let said = shell.quitPrompt?.view?.note.stringValue ?? ""
  check("quit: ⌘Q with a hosted app in front: Margin's prompt, nothing quit yet", shell.quitPrompt?.isUp == true && untouched(), "\(world.calls.suffix(3))")
  // (Since 2026-12-18 the apps are listed by name, each with a box, Margin's checked; the tabs counted, never a title or an address.)
  let listed = shell.quitPrompt?.apps ?? []
  check("quit: the prompt asks about Margin, counts the tabs (no title, no address) and lists the apps Margin opened, checked",
        shell.quitPrompt?.view?.title.stringValue == "Are you sure you want to quit Margin?"
        && said == "Margin will close 2 open tabs. They stay in their spaces." && !said.contains("example")
        && Set(listed.map(\.app.bundleId)) == ["com.apple.TextEdit", "com.apple.calculator"] && listed.count == 2 && listed.allSatisfy { $0.byMargin && $0.checked }
        && shell.quitPrompt?.view?.footer?.stringValue == "Unsaved work in the checked apps may be lost.", "\(said) \(listed.map(\.app.bundleId))")
  if let escape = QuitPrompt.choice(keyCode: 53, command: false) { shell.quitPrompt?.choose(escape) }
  shell.track()
  check("quit: Cancel (Escape): the prompt gone, everything as it was, ⌘Q still Margin's first; a cancel that gives the keys back",
        shell.quitPrompt == nil && untouched() && shell.shortcuts.guardsQuit && quit.asks && shell.quitChoices.last == .cancel, "\(shell.quitChoices)")
  keys.press("Alt+Meta+KeyQ")
  check("quit: ⌥⌘Q the same: the prompt", shell.quitPrompt?.isUp == true && untouched())
  await h.front(mail)
  check("quit: the prompt up and another app comes to the front: taken down (never left up), nothing quit",
        shell.quitPrompt == nil && untouched() && shell.quitChoices.last == .left, "\(shell.quitChoices)")
  keys.press("Meta+KeyQ")
  check("quit: an app Margin doesn't host in front: ⌘Q isn't Margin's (not held, no prompt)", !shell.shortcuts.guardsQuit && !keys.held.values.contains(Combo.parse("Meta+KeyQ")!) && shell.quitPrompt == nil && untouched())
  await h.front(h.pid(textEdit))
  // (Asking off, as after "Always quit": the key in a hosted app is still Margin's, so it never quits the hosted app alone.)
  quit.asks = false
  shell.track()
  check("quit: asking off with a hosted app in front: ⌘Q still Margin's first (it would quit Margin without asking, never the hosted app alone)",
        shell.shortcuts.guardsQuit && keys.held.values.contains(Combo.parse("Meta+KeyQ")!) && untouched())
  quit.asks = true
  shell.track()
  keys.press("Meta+KeyQ")
  check("quit: the hosted app in front again: the prompt again", shell.quitPrompt?.isUp == true && untouched())

  // ---- Quit (⌘Q again): Margin quits as it always does: the hosted apps given back while the link is up ----
  guard let runner = NSApp.delegate as? Runner else { return check("quit: test delegate", false) }
  runner.quitShell = shell
  // Carbon delivers this key on the main queue. Terminating inline blocks both cleanup and its
  // main-queue timeout, so bound this check independently of the main thread.
  let watchdog = DispatchWorkItem { print("FAIL quit: ⌘Q blocked AppKit waiting for cleanup"); exit(1) }
  DispatchQueue.global().asyncAfter(deadline: .now() + 12 * slow, execute: watchdog)
  defer { watchdog.cancel(); runner.quitShell = nil }
  DispatchQueue.main.async { keys.press("Meta+KeyQ") }
  guard await until(10, { runner.quitShell == nil }) else { return check("quit: hosted cleanup finished", false, "\(world.calls.suffix(8))") }
  h.quit()
  check("quit: ⌘Q again with the prompt up: Quit, asked of the app once; still asking next time (not Always quit)", quit.asked == 1 && shell.quitsAsked == 1 && shell.quitPrompt == nil && quit.asks)
  check("quit: ⌘Q is the front app's again while Margin quits", !shell.shortcuts.guardsQuit && !keys.held.values.contains(Combo.parse("Meta+KeyQ")!))
  check("quit: Margin's window closed, as it was until then: its card never emptied in view", c.isClosed && made.controllers.isEmpty && c.pageStates.last == "shown", "closed \(c.isClosed) \(c.pageStates.suffix(3))")
  let leftOpen = await until(3) { Set(world.apps.keys) == [mail] }
  check("quit: the apps and the Safari Margin started quit; the person's own app still open, its window where it was", leftOpen && world.windows(of: mail).allSatisfy { world.bounds(window: $0) == FakeHostWorld.defaultFrame },
        "\(world.apps.values.map(\.bundle))")
}

// Several visible hosts in Margin's real window and page (docs/PEEK-SPLIT.md §1), told as the engine tells them
// (`setVisibleHosts`), two stand-in windows beside the hosted one (their bounds given here): a split's two panes, each a
// hole of its own in the ground (its corners rounded only where they meet the page card's), the pointer through both and
// not the gap; a card over main: the pointer only through the card's content, the page around it caught (a press there
// reported), never see-through for the window server; then one host again, as it was.
func multiHoleChecks(_ c: MarginWindowController, page: CGRect, main: Int, bounds: @escaping (Int) -> CGRect?, check: (String, Bool, @autoclosure () -> String) -> Void) async {
  let content = c.contentFrame
  func local(_ p: CGPoint) -> CGPoint { CGPoint(x: p.x - content.minX, y: p.y - content.minY) }
  func mid(_ r: CGRect) -> CGPoint { CGPoint(x: r.midX, y: r.midY) }
  let radius = CGFloat(c.layout?.radii.first ?? 0)
  let half = ((page.width - 8) / 2).rounded(.down)
  let left = CGRect(x: page.minX, y: page.minY, width: half, height: page.height)
  let right = CGRect(x: page.maxX - half, y: page.minY, width: half, height: page.height)
  let gap = CGPoint(x: (left.maxX + right.minX) / 2, y: page.midY)
  let pane = 99901, card = 99902
  let cardRect = page.insetBy(dx: (page.width * 0.08).rounded(), dy: (page.height * 0.07).rounded())
  let was = c.hostedBounds
  c.hostedBounds = { n in n == pane ? right : n == card ? cardRect : bounds(n) }
  defer { c.hostedBounds = was }
  let pushesBefore = c.pushes // (the running count: `pushed` keeps only the last 50)

  // ---- a split of two ----
  c.setVisibleHosts([HostShownWindow(window: main, rect: left, role: .main, z: 0, focused: true), HostShownWindow(window: pane, rect: right, role: .pane, z: 1, focused: false)])
  check("several hosts: a split's two holes, each its window's frame inside its rect; the focused one's is `hole`",
        c.holes == [left, right] && c.hole == left && c.pageState == .shown, "\(c.holes) \(String(describing: c.hole))")
  check("several hosts: the ground cut for both (its corners rounded only where they meet the page card's), drawn in the gap between them",
        !c.ground.fills(local(mid(left))) && !c.ground.fills(local(mid(right))) && c.ground.fills(local(gap)) && c.ground.extras.count == 1
        && c.ground.radii == [radius, 0, 0, radius] && c.ground.extras.first?.radii == [0, radius, radius, 0] && radius > 0,
        "\(c.ground.radii) \(String(describing: c.ground.extras)) gap \(c.ground.fills(local(gap)))")
  check("several hosts: the pointer through each hole to its window, Margin's in the gap (caught there)",
        PassThrough.pageGets(mid(left), c.slot) && PassThrough.pageGets(mid(right), c.slot) && !PassThrough.pageGets(gap, c.slot) && c.catchRegion.contains(local(gap), in: content.size)
        && !c.catchRegion.contains(local(mid(right)), in: content.size), "\(String(describing: c.slot))")
  let points = [local(mid(left)), local(mid(right)), local(gap)]
  _ = await until(3) { windowAlpha(c.panel, at: points).map { $0[0] == 0 && $0[1] == 0 && $0[2] == 255 } == true }
  let alpha = windowAlpha(c.panel, at: points)
  check("several hosts: as the window server pictures Margin's window: see-through in both holes, painted in the gap", alpha.map { $0[0] == 0 && $0[1] == 0 && $0[2] == 255 } == true, "\(String(describing: alpha))")
  let frames = c.pushed.suffix(c.pushes - pushesBefore).filter { $0.contains(#""type":"hostedFrames""#) }
  let seen = await js(c.webView, "return marginApp.hostedFrames().map(f => f.role + (f.focused ? '*' : '')).join(',')") as? String
  check("several hosts: their frames pushed to the page beside `hostedFrame` (unchanged), back to front, the page keeping them",
        frames.count == 1 && frames.first?.contains(#""role":"main","focused":true"#) == true && frames.first?.contains(#""role":"pane","focused":false"#) == true && seen == "main*,pane",
        "\(frames) \(String(describing: seen))")

  // Smaller live windows each get a separate surround without filling the divider.
  if let owner = c.owner {
    let prior = owner.windowedApp, original = c.hostedBounds
    let a = left.insetBy(dx: 60, dy: 60), b = right.insetBy(dx: 80, dy: 40)
    owner.windowedApp = { n in n == main ? 211 : n == pane ? 212 : nil }
    c.hostedBounds = { $0 == main ? a : $0 == pane ? b : nil }
    c.setVisibleHosts(c.visibleHosts)
    check("Windowed split: each app's own colours stay inside its pane, divider and clicks stay intact",
          c.windowAppGrounds.count == 2 && c.windowAppGrounds[main]?.toned?.size == a.size && c.windowAppGrounds[pane]?.toned?.size == b.size &&
          c.holes == [a, b] && c.ground.fills(local(gap)) &&
          PassThrough.pageGets(mid(a), c.slot) && PassThrough.pageGets(mid(b), c.slot),
          "surrounds \(c.windowAppGrounds.keys) holes \(c.holes)")
    // One alone that its own app sizes: its surround, the pointer's hole and the colours with it at each step.
    let sizes = owner.windowSizesItself
    var alone = CGRect(x: page.minX + 200, y: page.minY + 100, width: 230, height: 408)
    c.hostedBounds = { $0 == main ? alone : bounds($0) }
    c.setVisibleHosts([])
    c.hostedMoved()
    func hole() -> CGRect? { c.windowAppGrounds[main]?.hole }
    let rest = hole()
    owner.windowSizesItself = { $0 == main }
    var off: [CGFloat] = []
    for width in [CGFloat(259), 298, 347, 395, 450, 402, 333, 285, 230] {
      alone.size.width = width
      c.hostedMoved()
      let around = c.windowAppGrounds[main]
      if around?.hole?.width != (rest?.width ?? 0) + width - 230 || around?.hole?.minX != rest?.minX || c.hole != alone || around?.toned?.size != alone.size { off.append(width) }
    }
    check("Windowed app sizing itself: its surround, the pointer's hole and its colours with it at each step, out and back",
          rest != nil && off.isEmpty && hole() == rest, "off at \(off); rest \(String(describing: rest)) now \(String(describing: hole()))")
    owner.windowSizesItself = sizes
    owner.windowedApp = prior
    c.hostedBounds = original
    c.hostedMoved()
    check("Windowed split: no orphaned surround after leaving", c.windowAppGrounds.isEmpty, "")
  }
  // ---- a card over main ----
  // (A still pointer over where the card's bar comes, in main's hole until then: the page's, through to main.)
  let overBar = CGPoint(x: cardRect.midX, y: cardRect.minY - 20)
  c.setVisibleHosts([])
  c.pointerMoved(overBar, buttonsDown: false)
  let passedBefore = c.panel.ignoresMouseEvents
  c.setVisibleHosts([HostShownWindow(window: main, rect: page, role: .main, z: 0, focused: false), HostShownWindow(window: card, rect: cardRect, role: .card, z: 1, focused: true)])
  check("several hosts: a card opening under a STILL pointer over its bar (in main's hole until then): Margin's panel takes the mouse there at once, with no move (never Safari's toolbar under the bar)",
        passedBefore && !c.panel.ignoresMouseEvents, "before \(passedBefore), now ignoring \(c.panel.ignoresMouseEvents)")
  // (Still there as the card closes: main's again at once; still over the card's content as it opens: the card's.)
  c.setVisibleHosts([])
  let throughMain = c.panel.ignoresMouseEvents
  c.pointerMoved(mid(cardRect), buttonsDown: false)
  c.setVisibleHosts([HostShownWindow(window: main, rect: page, role: .main, z: 0, focused: false), HostShownWindow(window: card, rect: cardRect, role: .card, z: 1, focused: true)])
  let throughCard = c.panel.ignoresMouseEvents
  c.setVisibleHosts([])
  c.pointerMoved(overBar, buttonsDown: true) // (a drag from the page: its way kept whatever the slot does)
  c.setVisibleHosts([HostShownWindow(window: main, rect: page, role: .main, z: 0, focused: false), HostShownWindow(window: card, rect: cardRect, role: .card, z: 1, focused: true)])
  let dragKept = c.panel.ignoresMouseEvents
  c.pointerMoved(overBar, buttonsDown: false)
  check("several hosts: …a still pointer there goes through to main again as soon as the card's gone, one over the card's content to the card as it opens; a held button keeps the drag's way through a slot's change",
        throughMain && throughCard && dragKept && !c.panel.ignoresMouseEvents, "main \(throughMain) card \(throughCard) drag \(dragKept) after \(c.panel.ignoresMouseEvents)")
  let around = CGPoint(x: page.minX + 20, y: page.midY)
  check("several hosts: a card open: main's hole and the card's, the card's the focused one; the ground cut for the page area (the card's inside it)",
        c.holes == [page, cardRect] && c.hole == cardRect && !c.ground.fills(local(mid(cardRect))) && !c.ground.fills(local(around)) && c.ground.extras.isEmpty, "\(c.holes) \(c.ground.extras)")
  check("several hosts: a card open: the pointer only through its content, the page around it caught",
        PassThrough.pageGets(mid(cardRect), c.slot) && !PassThrough.pageGets(around, c.slot) && c.catchRegion.contains(local(around), in: content.size)
        && !c.catchRegion.contains(local(mid(cardRect)), in: content.size), "\(String(describing: c.slot?.holes))")
  _ = await until(3) { windowAlpha(c.panel, at: [local(around), local(mid(cardRect))]).map { $0[0] > 0 && $0[1] == 0 } == true }
  let caughtAlpha = windowAlpha(c.panel, at: [local(around), local(mid(cardRect))])
  check("several hosts: a card open: the page around it never see-through to the window server (the pointer can't pass), the card's content is",
        caughtAlpha.map { $0[0] > 0 && $0[1] == 0 } == true, "\(String(describing: caughtAlpha))")
  let caught = c.caughtPresses.count
  c.pressed(around)
  let afterAround = c.caughtPresses.count
  c.pressed(mid(cardRect))
  check("several hosts: a card open: a press on the page around it reported as caught (Preview closes the card then), one on the card's content not",
        afterAround == caught + 1 && c.caughtPresses.count == afterAround && c.caughtPresses.last == around, "\(c.caughtPresses)")
  let hello = c.pageHello()
  check("several hosts: a page's hello has every visible host's frame (a page started again while a card is open knows them at once)",
        hello.contains(#""hostedFrames":[{"role":"main","focused":false"#) && hello.contains(#"{"role":"card","focused":true"#), String(hello.prefix(0)))

  // ---- The preview card drawn by the real page (Arcadia): where its <m-preview-page> is, for the card's window ----
  let rectsBefore = c.pushes // (the running count: `pushed` keeps only the last 50, full by now on a long run)
  c.push(#"{"type":"peek","peek":{"url":"https://docs.example.org/guide","title":"The Guide","loading":true}}"#)
  _ = await until(3) { c.cardRect != nil }
  let drawn = c.cardRect ?? .zero
  let near = { (a: CGFloat, b: CGFloat) in abs(a - b) <= 3 }
  check("Preview: the page draws the card and says where its page is (the theme's <m-preview-page>): centred in the page area, 8% each side, 7% and a 52 pt bar above (the card window's toolbar rests under it)",
        c.cardRect != nil && near(drawn.minX - page.minX, page.maxX - drawn.maxX) && near(drawn.minX - page.minX, (page.width * 0.08).rounded())
        && near(drawn.minY - page.minY, (page.height * 0.07).rounded() + 52) && page.contains(drawn), "\(drawn) in \(page)")
  let loaderUp = await js(c.webView, "return getComputedStyle(document.querySelector('m-preview-page')).backgroundColor") as? String
  check("Preview: while its window isn't in place the card's page is covered (its own loader), never the page card's loader over main",
        loaderUp != nil && loaderUp != "rgba(0, 0, 0, 0)" && c.pageState == .shown, "\(String(describing: loaderUp)) \(c.pageState)")
  c.push(#"{"type":"peek","peek":{"url":"https://docs.example.org/guide","title":"The Guide","loading":false}}"#)
  var clear: String?
  for _ in 0..<60 {
    clear = await js(c.webView, "return getComputedStyle(document.querySelector('m-preview-page')).backgroundColor") as? String
    if clear == "rgba(0, 0, 0, 0)" { break }
    try? await Task.sleep(nanoseconds: 50_000_000)
  }
  check("Preview: in place: the card's page clear (its window shows through), at the same place", clear == "rgba(0, 0, 0, 0)" && c.cardRect == drawn, "\(String(describing: clear)) \(String(describing: c.cardRect))")
  c.push(#"{"type":"peek","peek":null}"#)
  // reportHits sends the card geometry first, then the pointer regions in
  // a separate message. Check both before starting the page drag tests.
  let released = await until(3) {
    c.cardRect == nil && !c.captureAll && !c.hits.contains { $0.contains(local(mid(page))) }
  }
  check("Preview: closed by the app: animated out, card removed and pointer released", released && c.pushes > rectsBefore,
        "\(String(describing: c.cardRect)) hits \(c.hits) all \(c.captureAll)")

  // ---- one host again ----
  c.setVisibleHosts([])
  check("several hosts: one again: the hole the hosted window's alone, the ground and the pointer as before, the page told none",
        c.holes == [page] && c.hole == page && c.ground.extras.isEmpty && c.ground.hole == CGRect(origin: local(page.origin), size: page.size) && c.slot?.holes == nil && c.slot?.rect == page
        && unseq(c.pushed).last == #"{"type":"hostedFrames","frames":[]}"#, "\(c.holes) \(String(describing: c.slot)) \(String(describing: c.pushed.last))")
}

// Margin opened again with an item selected in its window's space (HostedSession.resumeLast; asked 2026-11-17: "open
// Margin and that's it, show a loader until the data is shown"), its default browser made ready first, out of sight
// (2026-11-18): the real shell, library, page and window, the engine on the stand-in window manager. The item is shown again
// by itself: the page's hello already says hosting and `loading`, so the first frame is the loader, never the launcher; its
// app is opened once Margin's window has its page area; then `shown`.
func glueResumeScenario() async {
  func check(_ label: String, _ ok: Bool, _ detail: @autoclosure () -> String = "") { e2eCheck("glue: at launch: \(label)", ok, detail()) }
  let fake = Fake()
  do { try fake.start() } catch { return check("fake extension starts", false) }
  defer { fake.stop() }
  guard await until(5, { fake.first("ready") != nil }) else { return check("fake extension starts", false) }
  let h = HostedMargin("resume")
  defer { h.ends() }
  let world = h.world, shell = h.shell, root = h.root, library = h.library, session = h.session, engine = h.engine
  guard await h.links(fake) else { return check("the copy linked", false) }
  // (What an earlier run left: an app item of the first space, the one selected there.)
  let space = library.spaces().first?.id ?? ""
  let added = library.perform("addItem", ["spaceId": space, "target": ItemTarget.app(bundleId: "com.apple.Notes", name: "Notes").json, "front": true])
  let item = (added.result as? JSONObject)?["tabId"] as? String ?? ""
  _ = library.perform("activateTab", ["windowId": 1, "tabId": item])
  await session.idle()
  check("an item selected in the window's space, nothing shown (no Margin window yet)", !item.isEmpty && engine.shown == nil
        && library.items().contains { $0.id == item && $0.value["selected"] as? Bool == true }, "\(library.items().map { $0.value })")
  _ = h.made.source.perform("updateSettings", ["patch": ["sidebarPinnedOpen": true]]) // (Keep open on: the docked first frame below)
  var atLaunch: String?
  world.onCall = { [made = h.made] call in
    if call == "launch com.apple.Notes", let c = made.controllers.first { atLaunch = "\(c.isFullScreen) \(c.pageState.rawValue) \(c.hostedPlacement != nil)" }
  }
  let c = h.open()
  let hello = c.pageHello()
  let startsWithBrowser = c.pageStates == ["loading \(HostedSession.startupLabel)"] && hello.contains(#""pageStarting":true"#)
  let startsWithItem = c.pageStates == ["loading Notes"] && !hello.contains(#""pageStarting":true"#)
  check("as the window is made, before its page has loaded: hosting, the page card loading (\"Getting you started\" while the browser is made ready, else the item's name), its hello saying so (the first frame is the loader, not the launcher)",
        c.hosting && c.pageState == .loading && (startsWithBrowser || startsWithItem) && hello.contains(#""pageHosted":true"#) && hello.contains(#""pageState":"loading""#)
        && session.resuming == c.id, "\(c.pageStates) \(c.pageState.rawValue) \(hello.contains("pageStarting"))")
  guard await until(15, { c.isReady }) else { return check("Margin's window's page drawn", false) }
  let first = await js(c.webView, "const r = document.querySelector('.arcadia'); const l = r?.querySelector('m-page-loader'); return [r?.getAttribute('m-page-state'), !!document.querySelector('.launcher'), l?.textContent ?? '', r?.dataset.sidebar].join('|')") as? String ?? "?"
  check("its page as it's first drawn: the theme's root loading (or already shown), no launcher, the loader with Margin's words, the sidebar docked",
        (first.hasPrefix("loading|false|Opening Notes…") || first.hasPrefix("loading|false|Getting you started…") || first.hasPrefix("shown|false|")) && first.hasSuffix("|open"), first)
  let notes = HostTarget.app("com.apple.Notes").id
  guard await until(15, { engine.shown == notes && c.pageState == .shown }) else { return check("the item shown again", false, "\(session.done.suffix(8)) \(c.pageStates) \(world.calls.suffix(8))") }
  await session.idle()
  check("its app opened only once Margin's window was up with its page area, still behind the loader", atLaunch == "true loading true", "\(String(describing: atLaunch))")
  let page = c.window.pageRect ?? .zero
  check("then shown: loading (Margin's start, then the item's name) → shown with never the launcher (never `empty`, hosting never turned off), its window over the page area, its item the one shown",
        (c.pageStates == ["loading \(HostedSession.startupLabel)", "loading Notes", "shown"] || c.pageStates == ["loading Notes", "shown"]) && !unseq(c.pushed).contains(#"{"type":"pageHosted","on":false}"#)
        && c.hole == page && h.rests(notes, over: page) && h.seen == [h.window(notes)] && session.shown[c.id] == item && session.resuming == nil, "\(c.pageStates) hole \(String(describing: c.hole)) seen \(h.seen)")
  let lit = await waitJS(c.webView, "return document.querySelector('.tab.active')?.getAttribute('aria-label') === 'Notes' && document.querySelector('.arcadia')?.getAttribute('m-page-state') === 'shown' && !document.querySelector('.launcher')")
  check("the sidebar highlights it, the theme's root says shown, no launcher", lit)

  // ---- a theme per space (2026-11-20): each window draws the theme of the space it shows ----
  do {
    // (One theme's root drawn, that one: the theme before gone.)
    let rootIs = { (cls: String) in "return !!document.querySelector('.\(cls == "arcadia" ? "arcadia:not(.look)" : cls)') && document.querySelectorAll('.arcadia').length === 1" }
    let before = library.snapshot()
    let firstSpace = ((before["openTabs"] as? JSONObject)?["activeSpaceByWindow"] as? JSONObject)?[String(c.id)] as? String ?? ""
    check("a theme per space: the window draws Arcadia to start with", await waitJS(c.webView, rootIs("arcadia")))
    let made = library.perform("createSpace", ["windowId": c.id, "name": "Pix", "theme": "pixel"])
    let pix = (made.result as? JSONObject)?["spaceId"] as? String ?? ""
    let drewPixel = await waitJS(c.webView, rootIs("pixel"))
    check("a theme per space: a space made with Pixel and shown: the window draws Pixel (its package from the app's built-ins)", !pix.isEmpty && drewPixel)
    _ = library.perform("setSpace", ["windowId": c.id, "spaceId": firstSpace])
    check("a theme per space: back to the first space: Arcadia again", await waitJS(c.webView, rootIs("arcadia")))
    _ = library.perform("setSpaceTheme", ["spaceId": firstSpace, "theme": "material"])
    check("a theme per space: the space shown given Material (its menu, Settings): drawn at once", await waitJS(c.webView, rootIs("material")))
    _ = library.perform("setSpaceTheme", ["spaceId": firstSpace, "theme": NSNull()])
    check("a theme per space: none again: the profile's (Arcadia)", await waitJS(c.webView, rootIs("arcadia")))
    // Mid-swipe (the sidebar `m-swiping`, as ui/behaviors/swipe.ts marks it): another theme waits for it to land.
    let marked = await js(c.webView, "const el = document.querySelector('.margin-sidebar'); el?.classList.add('m-swiping'); return !!el") as? Bool == true
    _ = library.perform("setSpaceTheme", ["spaceId": firstSpace, "theme": "pixel"])
    try? await Task.sleep(nanoseconds: 400_000_000)
    let waited = await js(c.webView, "return !!document.querySelector('.arcadia:not(.look)') && !document.querySelector('.pixel')") as? Bool == true
    _ = await js(c.webView, "document.querySelector('.margin-sidebar')?.classList.remove('m-swiping'); return true")
    let landed = await waitJS(c.webView, rootIs("pixel"))
    check("a theme per space: a theme come mid-swipe waits for it to land, then drawn", marked && waited && landed, "marked \(marked) waited \(waited) landed \(landed)")
    _ = library.perform("setSpaceTheme", ["spaceId": firstSpace, "theme": NSNull()])
    check("a theme per space: and back", await waitJS(c.webView, rootIs("arcadia")))
    _ = library.perform("deleteSpace", ["spaceId": pix])
  }

  // ---- a space's appearance (M2.9 step 3): Margin's window draws in the space's own light or dark ----
  do {
    let shown = ((library.snapshot()["openTabs"] as? JSONObject)?["activeSpaceByWindow"] as? JSONObject)?[String(c.id)] as? String ?? ""
    let systemDark = c.window.effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
    // (The other one: so each change is one the page can see, whatever this Mac's appearance.)
    let other = systemDark ? "light" : "dark", otherName: NSAppearance.Name = systemDark ? .aqua : .darkAqua
    let pageDark = { (dark: Bool) in "return matchMedia('(prefers-color-scheme: dark)').matches === \(dark)" }
    let marked = { (look: String) in " && document.querySelector('[m-background]')?.getAttribute('m-appearance') === '\(look)'" }
    let look = { (appearance: String) -> JSONObject in ["colors": ["#6c5ce7"], "appearance": appearance] }
    let start = await waitJS(c.webView, pageDark(systemDark))
    check("a space's appearance: none of its own: the window's, the system's", c.webView.appearance == nil && start)
    _ = library.perform("renameSpace", ["spaceId": shown, "background": look(other)])
    let own = await until(3) { c.webView.appearance?.name == otherName }
    check("a space's appearance: its own (\(other)): the window's web view in it", own, "\(String(describing: c.webView.appearance?.name))")
    check("a space's appearance: the page in it (prefers-color-scheme), its background marked so", await waitJS(c.webView, pageDark(!systemDark) + marked(other)))
    _ = library.perform("renameSpace", ["spaceId": shown, "background": look("auto")])
    let auto = await until(3) { c.webView.appearance == nil }
    let autoPage = await waitJS(c.webView, pageDark(systemDark))
    check("a space's appearance: automatic: the system's again", auto && autoPage)
    let made = library.perform("createSpace", ["windowId": c.id, "name": "Night"])
    let night = (made.result as? JSONObject)?["spaceId"] as? String ?? ""
    _ = library.perform("renameSpace", ["spaceId": night, "background": look(other)])
    let switched = await until(3) { c.webView.appearance?.name == otherName }
    let nightPage = await waitJS(c.webView, pageDark(!systemDark))
    check("a space's appearance: another space with its own, shown: the window in it", !night.isEmpty && switched && nightPage)
    _ = library.perform("setSpace", ["windowId": c.id, "spaceId": shown])
    let back = await until(3) { c.webView.appearance == nil }
    let backPage = await waitJS(c.webView, pageDark(systemDark))
    check("a space's appearance: back to one that follows the system: the system's", back && backPage)
    _ = library.perform("renameSpace", ["spaceId": shown, "background": NSNull()])
    _ = library.perform("deleteSpace", ["spaceId": night])
    check("a space's appearance: no background, none of its own", await until(3) { c.webView.appearance == nil })
    // Its theme given a light or dark in the theme store (ui/theme-options.ts): the window in it, unless the space has its own.
    func scheme(_ value: Any) { _ = h.made.source.perform("updateThemeSettings", ["themeId": "arcadia", "patch": ["marginScheme": value]]) }
    scheme(other)
    let themed = await until(3) { c.webView.appearance?.name == otherName }
    check("a theme's light or dark: the window's web view, and the page, in it", themed, "\(String(describing: c.webView.appearance?.name))")
    let themedPage = await waitJS(c.webView, pageDark(!systemDark))
    check("a theme's light or dark: the page in it", themedPage)
    let system = systemDark ? "dark" : "light", systemName: NSAppearance.Name = systemDark ? .darkAqua : .aqua
    _ = library.perform("renameSpace", ["spaceId": shown, "background": look(system)])
    check("a theme's light or dark: a space with its own keeps it", await until(3) { c.webView.appearance?.name == systemName })
    _ = library.perform("renameSpace", ["spaceId": shown, "background": NSNull()])
    scheme(NSNull())
    let unthemed = await until(3) { c.webView.appearance == nil }
    let unthemedPage = await waitJS(c.webView, pageDark(systemDark))
    check("a theme's light or dark: put back, the system's again", unthemed && unthemedPage)
  }

  // ---- Edit Theme Color's glass (M2.9 step 5): the system's materials on while its panel is open ----
  do {
    let switched = { (c.webView.value(forKey: "_useSystemAppearance") as? Bool) == true }
    // (Where the switch exists and isn't kept off: macOS 26 and later.)
    let glass = ProcessInfo.processInfo.operatingSystemVersion.majorVersion >= 26 && OverlaySystemAppearance.allowed
    let panelUp = "return !!document.querySelector('margin-background-picker')"
    let arcadia = await waitJS(c.webView, "return !!document.querySelector('.arcadia')")
    check("edit theme color's glass: Arcadia drawn, the switch off", arcadia && !switched())
    // Opened from the space's menu: the menu up (its `contextmenu` on the space's chip), its item really pressed (a
    // theme's action runs for a person's press only, a trusted event: ui/render.ts), as the + menu's check presses.
    let at = await js(c.webView, """
      const chip = document.querySelector('.chip.active'); if (!chip) return null;
      const r = chip.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      for (const type of ['mousedown', 'contextmenu']) chip.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 2, clientX: x, clientY: y }));
      const item = [...document.querySelectorAll('.menu-item')].find((e) => e.textContent.includes('Space Color'));
      if (!item) return null;
      const b = item.getBoundingClientRect();
      return [b.left + b.width / 2, b.top + b.height / 2];
      """) as? [Double]
    if let at, at.count == 2 {
      let inWindow = c.webView.convert(NSPoint(x: at[0], y: at[1]), to: nil)
      for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
        if let e = NSEvent.mouseEvent(with: type, location: inWindow, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: c.webView.window?.windowNumber ?? 0,
                                      context: nil, eventNumber: 0, clickCount: 1, pressure: type == .leftMouseDown ? 1 : 0) {
          if type == .leftMouseDown { c.webView.mouseDown(with: e) } else { c.webView.mouseUp(with: e) }
        }
      }
    }
    let up = await waitJS(c.webView, panelUp)
    check("edit theme color's glass: opened from the space's menu (its item pressed)", at?.count == 2 && up, "item \(String(describing: at)) up \(up)")
    check("edit theme color's glass: the system's materials on while it's open (\(glass ? "macOS 26+" : "off here"))", switched() == glass, "switched \(switched())")
    let known = await js(c.webView, "return CSS.supports('-apple-visual-effect', '-apple-system-glass-material')") as? Bool == true
    check("edit theme color's glass: the page knows the property (its panel read with it)", known == glass, "known \(known)")
    // A press outside closes it: the materials given back.
    _ = await js(c.webView, "document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 9, isPrimary: true })); return true")
    let gone = await waitJS(c.webView, "return !document.querySelector('margin-background-picker')")
    let off = await until(3) { !switched() }
    check("edit theme color's glass: closed, the switch off again (Arcadia as before)", gone && off, "gone \(gone) off \(off)")
  }

  // ---- a space's picture (M2.9 step 7): asked for by the page, kept by the store, served, drawn ----
  // (The page's own requests, as Edit Theme Color sends them: its buttons are in a closed root, worked by
  // tests/theme/picker-picture.test.ts. The file picker: the store's stand-in, `pick`.)
  do {
    let file = root.appendingPathComponent("chosen-photo.png")
    let ctx = CGContext(data: nil, width: 64, height: 40, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                        bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
    ctx.setFillColor(CGColor(red: 0.12, green: 0.25, blue: 0.38, alpha: 1))
    ctx.fill(CGRect(x: 0, y: 0, width: 64, height: 40))
    let png = NSMutableData()
    let dest = CGImageDestinationCreateWithData(png, UTType.png.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(dest, ctx.makeImage()!, nil)
    CGImageDestinationFinalize(dest)
    try? (png as Data).write(to: file)
    let send = { (type: String, payload: String) async -> JSONObject? in
      let text = await js(c.webView, "return await window.webkit.messageHandlers.margin.postMessage({ op: 'send', type: '\(type)', payload: \(payload) })") as? String
      return text.flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) as? JSONObject }
    }
    let isId = { (v: Any?) in ((v as? JSONObject)?["id"] as? String).map { $0.count == 64 && $0.allSatisfy { $0.isHexDigit && !$0.isUppercase } } == true }
    shell.backgrounds.pick = { file }
    let chosen = await send("backgroundChoose", "{}")
    let id = (chosen?["result"] as? JSONObject)?["id"] as? String ?? ""
    check("a space's picture: chosen (the file picker's stand-in): kept, its id answered", chosen?["ok"] as? Bool == true && isId(chosen?["result"]) && shell.backgrounds.ids().contains(id), "\(String(describing: chosen))")
    shell.backgrounds.pick = { nil }
    let cancelled = await send("backgroundChoose", "{}")
    check("a space's picture: the file picker cancelled: answered with nothing", cancelled?["ok"] as? Bool == true && cancelled?["result"] is NSNull, "\(String(describing: cancelled))")
    shell.backgrounds.pick = nil
    let dropped = await send("backgroundAdd", "{ bytes: '\((png as Data).base64EncodedString())' }")
    check("a space's picture: dropped (its bytes): kept, its id answered", dropped?["ok"] as? Bool == true && isId(dropped?["result"]), "\(String(describing: dropped))")
    let refused = await send("backgroundAdd", "{ bytes: 'aGVsbG8=' }")
    check("a space's picture: what isn't one: refused with words for the page", refused?["ok"] as? Bool == false && (refused?["error"] as? String)?.isEmpty == false, "\(String(describing: refused))")
    // Drawn: the shown space's background with it. Its ground (`--m-bg`, on the page's root) is the underlay's until
    // the picture is served, loaded and read from (a canvas copy: a picture from Margin's own scheme isn't tainted).
    let shown = ((library.snapshot()["openTabs"] as? JSONObject)?["activeSpaceByWindow"] as? JSONObject)?[String(c.id)] as? String ?? ""
    let bg = { (image: String) -> JSONObject in
      ["colors": [String](), "image": ["id": image, "fit": "cover", "focus": [0.5, 0.5]], "wheel": "analogous", "intensity": 0.5, "texture": "grain", "amount": 0, "appearance": "light"]
    }
    let ground = "return getComputedStyle(document.documentElement).getPropertyValue('--m-bg').trim()"
    _ = library.perform("renameSpace", ["spaceId": shown, "background": bg(String(repeating: "f", count: 64))])
    var unserved = ""
    for _ in 0..<40 { unserved = await js(c.webView, ground) as? String ?? ""; if !unserved.isEmpty { break }; try? await Task.sleep(nanoseconds: 50_000_000) }
    _ = library.perform("renameSpace", ["spaceId": shown, "background": bg(id)])
    var drawn = ""
    for _ in 0..<60 { drawn = await js(c.webView, ground) as? String ?? ""; if !drawn.isEmpty && drawn != unserved { break }; try? await Task.sleep(nanoseconds: 50_000_000) }
    check("a space's picture: one not kept: drawn without it (the underlay)", !unserved.isEmpty, unserved)
    check("a space's picture: served by Margin's scheme, loaded and read by the page: its ground the picture's", !drawn.isEmpty && drawn != unserved, "\(unserved) → \(drawn)")
    _ = library.perform("renameSpace", ["spaceId": shown, "background": NSNull()])
    try? FileManager.default.removeItem(at: file)
  }
}

// A private window of Margin's own (⇧⌘N; app/shared/core/src/session/private_window.rs): the real shell, core, page and window, its
// browser's copy played (fake-extension.mts `privately`). It opens as ⌘N's does, dark and nameless, in the theme of the one it
// came from; its page may ask what the core's list has and nothing else, always as itself; each page picked in it is a window
// its browser's copy made, tucked under Margin's look as any page's; it closes after them. Margin not let in there: the
// browser's own whole window in it.
func gluePrivateScenario() async {
  func check(_ label: String, _ ok: Bool, _ detail: @autoclosure () -> String = "") { e2eCheck("glue: private: \(label)", ok, detail()) }
  let fake = Fake()
  do { try fake.start() } catch { return check("fake extension starts", false) }
  defer { fake.stop() }
  guard await until(5, { fake.first("ready") != nil }) else { return check("fake extension starts", false) }
  var its = HostedSession.Options()
  its.preparesBrowser = false
  let h = HostedMargin("private", session: its)
  defer { h.ends() }
  let world = h.world, shell = h.shell, made = h.made, library = h.library, session = h.session, engine = h.engine
  guard await h.links(fake, privately: true) else { return check("the copy linked", false) }
  _ = made.source.perform("updateSettings", ["patch": ["sidebarPinnedOpen": true]])

  // ---- with no Margin window open: the menu opens the private one ----
  check("its copy lets Margin in there: the app knows it as it links, for Settings", await until(5) { shell.privateAccess["safari"] == true }, "\(shell.privateAccess)")
  made.perform(.newPrivateWindow)
  if let only = made.controllers.first {
    let command = await waitJS(only.webView, "return !!document.querySelector('[m-input=\"palette\"]')")
    check("no Margin window open, File › New Private Window: one opens, private, its command bar open", made.controllers.count == 1 && only.isPrivate && session.isPrivate(only.id) && command)
    only.window.close()
  } else { check("no Margin window open, File › New Private Window: one opens", false) }
  _ = await until(3) { made.controllers.isEmpty }

  // ---- over a normal one that shows an app: as ⌘N's ----
  let c = h.open()
  c.visible = { true }
  guard await until(15, { c.isReady }) else { return check("Margin's window's page drawn", false) }
  let space = library.spaces().first?.id ?? ""
  _ = library.perform("setSpaceTheme", ["spaceId": space, "theme": "pixel"])
  _ = library.perform("renameSpace", ["spaceId": space, "background": ["colors": ["#6c5ce7"], "appearance": "light"] as JSONObject])
  _ = await js(c.webView, "window.webkit.messageHandlers.margin.postMessage({ op: 'perform', name: 'app.open', arg: { bundleId: 'com.apple.TextEdit' } }); return true")
  let textEdit = HostTarget.app("com.apple.TextEdit").id
  guard await until(10, { engine.shown == textEdit && c.pageState == .shown }) else { return check("an app shown in the normal window", false, "\(session.done.suffix(4))") }
  await session.idle()
  let p = h.open(from: c.id, palette: true, new: true, private: true) { $0.frame = CGRect(x: HostedMargin.frame.minX + 80, y: HostedMargin.frame.minY + 60, width: 1000, height: 700) }
  p.visible = { true }
  guard await until(15, { p.isReady }) else { return check("its page drawn", false) }
  made.uses(p)
  check("a small window over the one in use, as ⌘N's, the app behind it as it was", p.isNew && p.panel.hasShadow && p.pageState == .empty && c.pageState == .shown && engine.shown == textEdit, "\(p.isNew) \(p.pageState) \(c.pageState)")
  check("... its command bar open in it", await waitJS(p.webView, "return !!document.querySelector('[m-input=\"palette\"]')"))
  check("... called Private Window, to VoiceOver too", p.window.title == "Private Window" && p.panel.accessibilityTitle() == "Private Window", "\(p.window.title) \(p.panel.accessibilityTitle() ?? "none")")
  let themed = await waitJS(p.webView, "return !!document.querySelector('.pixel')")
  let dark = await waitJS(p.webView, "return matchMedia('(prefers-color-scheme: dark)').matches")
  let light = await waitJS(c.webView, "return !matchMedia('(prefers-color-scheme: dark)').matches")
  check("... in the theme of the one it came from, dark though that one's space is light", themed && dark && light, "pixel \(themed) dark \(dark), the other light \(light)")
  let own = (try? JSONSerialization.jsonObject(with: Data(made.source.stateText(window: p.id).utf8))) as? JSONObject
  check("... nothing of the library in what it's told", (own?["spaces"] as? [JSONObject])?.compactMap { $0["name"] as? String } == ["Private"] && !p.pushed.contains { $0.contains("TextEdit") }, "\(p.pushed.filter { $0.contains("TextEdit") }.map { $0.prefix(200) })")

  // ---- what its page may ask ----
  func asks(_ w: MarginWindowController, _ type: String, _ payload: String = "{}") async -> JSONObject? {
    let text = await js(w.webView, "return await window.webkit.messageHandlers.margin.postMessage({ op: 'send', type: '\(type)', payload: \(payload) })") as? String
    return text.flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) as? JSONObject }
  }
  var letIn: [String] = []
  let away = ["workspace", "downloads", "media", "theme.package", "theme.shareCSS", "easel.picture", "easel.export", "pageTool", "pageWarns", "extensionIcons", "backgroundChoose", "backgroundAdd", "folderPrivacy",
              "allowSafariProfiles", "keys.recording", "settings.login", "settings.about", "historyClear", "app.open", "createSpace", "addItem", "activateTab", "ask", "no.such.name"]
  for type in away where (await asks(p, type))?["code"] as? String != "refused" { letIn.append(type) }
  check("its page asks for something it has none of: refused, whatever answers it elsewhere", letIn.isEmpty, "\(letIn)")
  let spaces = library.spaces().count, items = library.items().count
  _ = await asks(p, "updateSettings", "{ patch: { theme: 'arcadia' } }")
  check("... no setting but its sidebar's, nothing made in the library", library.spaces().count == spaces && library.items().count == items)

  // ---- a page picked in it ----
  let since = fake.events.count
  _ = await asks(p, "newTab", "{ url: 'https://secret.example/', windowId: \(c.id) }") // (another window's number said: its own all the same)
  guard await until(10, { fake.first("privateMade", since: since) != nil && p.pageState == .shown }) else {
    return check("a page opened in it", false, "\(p.pageStates) \(session.done.suffix(6)) \(world.calls.suffix(8)) \(fake.all("req", since: since).compactMap { ($0["msg"] as? JSONObject)?["type"] })")
  }
  await session.idle()
  let asked = fake.first("privateMade", since: since)?["payload"] as? JSONObject
  let one = fake.first("privateMade", since: since)?["item"] as? String ?? "", popup = h.popups[one] ?? 0
  let host = engine.hosts.values.first { $0.window == popup }
  check("a page picked in it: a window asked of its browser's copy for that page alone, at that address", asked?["url"] as? String == "https://secret.example/" && num(asked?["width"]) ?? 0 > 0, "\(asked ?? [:])")
  check("... in that window of Margin's, which lies over the display from then on, never in the one its page named", !p.isNew && p.hosted == popup && c.hosted != popup && session.shown[p.id] == one && session.shown[c.id] != one, "\(p.isNew) \(String(describing: p.hosted)) \(popup) \(session.shown)")
  check("... its title bar tucked above the page area, as any page's", host.map { h.rests($0.id, over: p.window.pageRect ?? .zero) } == true && world.keys == popup, "\(host.map { h.bounds($0.id) } ?? .null) \(p.window.pageRect ?? .null) keys \(String(describing: world.keys))")
  let page: JSONObject = ["type": "privatePage", "id": one, "windowId": 901, "tabId": 1901, "url": "https://secret.example/", "title": "Secret Page", "icon": "", "loading": false, "audible": false, "muted": false, "back": true, "forward": false]
  fake.tell(["do": "send", "id": "S", "msg": ["k": "push", "windowId": 901, "msg": page] as JSONObject])
  let rowed = await waitJS(p.webView, "return document.body.textContent.includes('Secret Page') || [...document.querySelectorAll('.tab')].some((e) => e.getAttribute('aria-label') === 'Secret Page')")
  let rowsSaid = await js(p.webView, "return [...document.querySelectorAll('.tab')].map((e) => e.getAttribute('aria-label')).join()") as? String ?? "?"
  check("... its title in that window's sidebar", rowed, rowsSaid)
  check("... in no window's title, and not a word of it in the other window", p.window.title == "Private Window" && p.panel.accessibilityTitle() == "Private Window" && !c.window.title.contains("Secret") && !c.pushed.contains { $0.contains("secret.example") || $0.contains("Secret Page") }, p.window.title)
  check("... downloads aren't told, and Ask is off there", made.downloads.privateOpen() && shell.askIsPrivate(p.id) && !shell.askIsPrivate(c.id))
  let acts = fake.events.count
  p.run(.reload)
  p.run(.back)
  let steered = await until(3) { fake.all("privateAct", since: acts).compactMap { ($0["payload"] as? JSONObject)?["do"] as? String } == ["reload", "back"] }
  check("... Reload and Back are its page's, asked of its copy", steered, "\(fake.all("privateAct", since: acts).compactMap { $0["payload"] }) \(p.asks.suffix(4))")
  _ = await asks(p, "newTab", "{ url: 'https://other.example/' }")
  let two = await until(10) { h.popups.count == 2 && p.hosted != popup && p.pageState == .shown }
  await session.idle()
  check("another page in it: a window of its own, the first out of sight", two && engine.visible.count == 1 && Set(h.popups.values).allSatisfy { world.bounds(window: $0) != nil }, "\(h.popups) \(String(describing: p.hosted))")

  // ---- from the normal window with this one open: here, in front ----
  made.uses(c)
  await session.idle()
  _ = await asks(c, "private.open", "{ url: 'https://more.example/', spaceId: '\(space)' }")
  let here = await until(10) { h.popups.count == 3 && made.front === p && p.hosted == h.popups[session.shown[p.id] ?? ""] && p.pageState == .shown }
  await session.idle()
  check("Open in Private Window with one open: in that one, which comes in front", here && made.controllers.count == 2 && session.privatePages(p.id).count == 3, "\(made.controllers.count) front \(made.front?.id ?? 0) \(session.privatePages(p.id)) \(session.done.suffix(4))")
  // What it has none of, asked for in the menus: the normal one's.
  made.perform(.settings)
  check("Settings… with the private one in front: the normal one comes in front for it", await until(5) { made.front === c && c.asks.contains("openLauncher") } && !p.asks.contains("openLauncher"), "\(made.front?.id ?? 0) \(c.asks.suffix(3)) \(p.asks.suffix(3))")
  _ = await js(c.webView, "document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true")
  // ⇧⌘N as Margin's own key, the app of a page in front: another one, from the window in front.
  made.uses(p)
  _ = await until(8) { !engine.busy && p.pageState == .shown }
  await session.idle()
  shell.runHosted(.newPrivateWindow, isRepeat: false)
  let more = await until(5) { made.controllers.count == 3 }
  let third = made.controllers.last
  check("⇧⌘N in it: another private window, from this one", more && third?.isPrivate == true && third?.openedFrom == p.id, "\(made.controllers.count) \(third?.openedFrom ?? 0)")
  if more, let third { third.window.close(); _ = await until(3) { third.isClosed } }
  made.uses(p)
  _ = await until(8) { p.pageState == .shown }
  await session.idle()

  // ---- it closes: its pages first; one that asks something keeps it ----
  world.fail = ["close"]
  p.window.performClose(nil)
  if !p.isClosed, !p.pagesClosing { _ = p.windowShouldClose(p.window) }
  let held = p.pagesClosing && !p.isClosed
  let stays = await until(8) { !p.pagesClosing }
  check("closed with a page that asks something first: it stays, that page in front for its answer", held && stays && !p.isClosed && !session.privatePages(p.id).isEmpty && p.pageState == .shown, "held \(held) closing \(p.pagesClosing) closed \(p.isClosed) \(session.privatePages(p.id)) \(p.pageState)")
  world.fail = []
  await session.idle()
  var pagesLeft = -1
  let onClosed = made.onClosed
  made.onClosed = { id, quitting in
    if id == p.id { pagesLeft = h.popups.values.filter { world.bounds(window: $0) != nil }.count }
    onClosed?(id, quitting)
  }
  if p.windowShouldClose(p.window) { p.window.close() }
  let gone = await until(8) { p.isClosed }
  made.onClosed = onClosed
  check("closed: its pages' windows first, then it, the other one there still", gone && pagesLeft == 0 && !c.isClosed && made.controllers.map(\.id) == [c.id], "closed \(gone) pages left \(pagesLeft) \(made.controllers.map(\.id))")
  _ = await until(5) { engine.shown == textEdit && c.pageState == .shown }
  await session.idle()
  library.flush()
  let files = FileManager.default.enumerator(at: h.root, includingPropertiesForKeys: nil)?.compactMap { $0 as? URL } ?? []
  let written = files.filter { f in ["secret.example", "other.example", "more.example", "Secret Page"].contains { (try? Data(contentsOf: f))?.range(of: Data($0.utf8)) != nil } }
  check("... nothing of its pages in any file of Margin's", !files.isEmpty && written.isEmpty, "\(written.map(\.lastPathComponent))")

  // ---- Open in Private Window, none open: a new one, that page on its way, no command bar over it ----
  let mark = fake.events.count
  _ = await asks(c, "private.open", "{ url: 'https://third.example/', spaceId: '\(space)' }")
  let opened = await until(5) { made.controllers.contains { $0.isPrivate } }
  if let q = made.controllers.first(where: \.isPrivate) {
    _ = await until(15) { q.isReady }
    check("Open in Private Window with none open: a new one, its page on its way, no command bar over it", opened && session.privatePages(q.id).count == 1 && !q.opensPalette && !q.pushed.contains { $0.contains(#""name":"new-tab""#) }, "\(session.privatePages(q.id)) \(fake.all("req", since: mark).count)")
    _ = q.windowShouldClose(q.window)
    if !(await until(10) { q.isClosed }) { q.window.close() }
  } else { check("Open in Private Window with none open: a new one", false) }

  // ---- Margin not let into its browser's private windows: the browser's own whole one, in it ----
  fake.tell(["do": "close", "id": "S"])
  _ = await until(5) { !shell.isLinked("safari:s-default") }
  guard await h.links(fake, first: false, privately: false) else { return check("the copy linked again", false) }
  var whole = 0
  h.door.picks = { whole = world.newWindow(of: world.pid(FakeHostWorld.safari), HostedMargin.copysWindow) }
  let w = h.open(from: c.id, private: true)
  w.visible = { true }
  guard await until(15, { w.isReady }) else { return check("another one's page drawn", false) }
  made.uses(w)
  _ = await asks(w, "newTab", "{ url: 'https://fourth.example/' }")
  let took = await until(10) { whole != 0 && w.hosted == whole && w.pageState == .shown }
  await session.idle()
  let said = (try? JSONSerialization.jsonObject(with: Data(made.source.stateText(window: w.id).utf8))) as? JSONObject
  let look = said?["privateWindow"] as? JSONObject, rows = said?["private"] as? [JSONObject] ?? []
  check("Margin not let in there: its browser's own private window in it, one row, and its page told so", took && look?["access"] as? Bool == false && look?["browser"] as? String == "Safari" && rows.count == 1 && rows.first?["bare"] as? Bool == false && rows.first?["name"] as? String == "Private Window",
        "\(took) \(whole) \(String(describing: w.hosted)) \(look ?? [:]) \(rows) \(session.done.suffix(4))")
  check("... the line's button asks for that browser's switch", (await asks(w, "private.allow"))?["ok"] as? Bool == true)
  if w.windowShouldClose(w.window) { w.window.close() }
  check("... closed: that window first too", await until(8) { w.isClosed } && world.bounds(window: whole) == nil)
  check("... the app knows it too, for Settings, as that copy says it", shell.privateAccess["safari"] == false, "\(shell.privateAccess)")

  // ---- only a private window open: what goes into none has a normal one opened for it ----
  // (Each time: the private one alone, `does`, and the normal one that came.)
  func alone(_ does: (MarginWindowController) async -> Void) async -> (private: MarginWindowController, normal: MarginWindowController)? {
    let q = h.open(from: made.lastNormal?.id, private: true)
    q.visible = { true }
    guard await until(15, { q.isReady }) else { return nil }
    for n in made.controllers where !n.isPrivate { n.window.close(); _ = await until(5) { n.isClosed } }
    made.uses(q)
    await session.idle()
    guard made.controllers.map(\.id) == [q.id] else { return nil }
    await does(q)
    guard await until(10, { made.lastNormal?.isReady == true }), let n = made.lastNormal else { return nil }
    return (q, n)
  }
  func closes(_ q: MarginWindowController) async { if q.windowShouldClose(q.window) { q.window.close() }; _ = await until(8) { q.isClosed } }
  // A link from another app, Margin the default browser: as the app opens it (AppDelegate `opens`).
  let linked = await alone { _ in
    shell.showMarginWindow(normal: true)
    shell.openLinks(["https://linked.example/"], facts: Shell.LinkFacts())
  }
  let landed = await until(10) { library.items().contains { $0.value["url"] as? String == "https://linked.example/" } }
  check("a link from another app with only a private window open: a normal window opened, and its page in that one", linked != nil && landed && made.controllers.count == 2 && linked.map { session.privatePages($0.private.id).isEmpty && session.requested[$0.normal.id] ?? session.shown[$0.normal.id] != nil } == true,
        "\(made.controllers.map { "\($0.id) \($0.isPrivate ? "private" : "normal")" }) \(library.items().count) \(session.requested) \(session.shown)")
  if let linked { await closes(linked.private) }
  // A quick window's page, put in Margin.
  let quick = await alone { _ in shell.windowForQuick() }
  check("a quick window's page put in Margin with only a private window open: a normal window opened for it", quick != nil && made.controllers.count == 2)
  if let quick { await closes(quick.private) }
  // Its card's Show in Settings.
  let settings = await alone { q in _ = await asks(q, "openLauncher", "{ settings: true }") }
  let drawn = settings == nil ? false : await waitJS(settings!.normal.webView, "return !!document.querySelector('.settings-page, .settings-form')")
  check("a private window's Show in Settings with no normal one open: a normal window opened, Settings in it", settings != nil && drawn && settings?.private.asks.contains("openLauncher") == true, "\(settings?.normal.asks.suffix(4) ?? []) \(drawn)")
  if let settings { await closes(settings.private) }
}
