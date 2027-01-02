// Margin's own window end to end (part of e2e.swift's run; app/platforms/macos/shell/MarginWindow.swift,
// MarginWindowController.swift, ShellHosted.swift): the real overlay page (dist/app) in a MarginWindow off
// every display, never key, the app never active, fed by a stand-in source (no browser, no link).
//
// What it follows: the page knows it's in Margin's window (`app-window`, windowed), draws the source's spaces
// and says where its page area is, which the window publishes in screen points; with nothing hosted, the page
// area is the theme's launcher, opaque, and the window (opaque too) takes the mouse there; the menu's New Tab
// opens the palette and again closes it; Toggle Sidebar asks the source to turn Keep open off, the sidebar
// staying beside the launcher (as on Margin's new-tab page); full screen is the page's mode; a resize moves the
// area; a press on a pin is a request of the source for this window; the source's change is drawn; New Window
// makes a second window; the shell's windows draw the library.
import AppKit
import MarginCore
import WebKit

// Entries stored as given at `at` (ms), no rule run (the core's `apply` call; a test's only: library-tests.swift has the
// unit checks' copy).
extension Library {
  func store(_ entries: [Any], at: Double) {
    let request = KeysCore.json(["type": "apply", "entries": entries, "at": at] as JSONObject)
    _ = KeysCore.bytes(request) { p, n in KeysCore.answer { margin_library_call(corePointer, p, n, $0) } }
  }
}

final class FakeWindowSource: MarginWindowSource {
  var state: JSONObject
  var onChange: (() -> Void)?
  var asked: [(type: String, payload: JSONObject)] = []
  init(_ state: JSONObject) { self.state = state }
  func stateText(window: Int? = nil) -> String { jsonString(state) ?? "null" }
  func spaceTheme(window: Int) -> String? { nil }
  func spaceAppearance(window: Int) -> SpaceAppearance? { nil }
  @discardableResult func perform(_ type: String, _ payload: JSONObject) -> JSONObject? {
    asked.append((type, payload))
    if type == "updateSettings", let patch = payload["patch"] as? JSONObject {
      var settings = state["settings"] as? JSONObject ?? [:]
      settings.merge(patch) { _, new in new }
      state["settings"] = settings
      onChange?()
    }
    return nil
  }
}

// A real press (an NSEvent to the window, which is never key) at a point of its content (from the top left).
// (`number`: the press's event number, its release's too, as the window server's; `clicks`: its click count, 2 for a
// double-click's second press.)
func press(_ window: NSWindow, at p: CGPoint, number: Int = 0, clicks: Int = 1, modifiers: NSEvent.ModifierFlags = []) {
  let at = NSPoint(x: p.x, y: window.frame.height - p.y)
  for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
    if let e = NSEvent.mouseEvent(with: type, location: at, modifierFlags: modifiers, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                  context: nil, eventNumber: number, clickCount: clicks, pressure: type == .leftMouseDown ? 1 : 0) {
      window.sendEvent(e)
    }
  }
}

// One of the window's three buttons, the theme's own (0 close, 1 minimize, 2 the third: Arcadia's order; the page's build
// leaves no `m-action` to find them by), pressed as a person presses it: a theme's actions run on a real press only.
@MainActor
func pressWindowButton(_ c: MarginWindowController, _ at: Int, number: Int) async {
  let box = await js(c.webView, "const r = document.querySelectorAll('.margin-sidebar .window-controls button')[\(at)]?.getBoundingClientRect(); return r ? [r.x, r.y, r.width, r.height] : null")
  if let r = rect(box) { press(c.panel, at: CGPoint(x: r.midX, y: r.midY), number: number) }
}

@MainActor
func hostedScenario() async {
  func check(_ label: String, _ ok: Bool, _ detail: @autoclosure () -> String = "") { e2eCheck("hosted: \(label)", ok, detail()) }
  let values: [String: [String: Any]] = [
    "spaces": ["home": ["name": "Home", "emoji": "🏠", "color": "#6c5ce7", "order": 0], "work": ["name": "Work", "emoji": "💼", "color": "#0984e3", "order": 1]],
    "pins": ["p1": ["spaceId": "home", "url": "https://pinned.example/", "title": "Pinned Site", "pos": 0]],
    "tabs": ["t-aaaaaaaaaa": ["spaceId": "home", "url": "https://kept.example/", "title": "Kept Page", "order": 3, "lastUsed": 100]],
    "settings": ["sidebarPinnedOpen": true],
  ]
  // (What Margin's window draws of them: the library's snapshot of them as stored, the profile's settings over it.)
  let stored = FileManager.default.temporaryDirectory.appendingPathComponent("margin-e2e-hosted-\(UUID().uuidString)", isDirectory: true)
  defer { try? FileManager.default.removeItem(at: stored) }
  let library = Library.open(dataRoot: stored, background: false)
  var entries: [Any] = []
  for (c, list) in values where c != "settings" { for (id, v) in list { entries.append(["collection": c, "id": id, "value": v] as JSONObject) } }
  library.store(entries, at: 1)
  var drawn = library.snapshot()
  drawn["settings"] = (values["settings"] ?? [:]).merging(["themes": JSONObject()]) { a, _ in a }
  drawn["favicons"] = JSONObject()
  let source = FakeWindowSource(drawn)
  let pages = OverlayPages(root: URL(fileURLWithPath: env["MARGIN_APP_ROOT"]!))
  // Every warning said meanwhile (the page's own come as "Margin's window N: …"), passed on as before.
  var warned: [String] = []
  let echo = Diagnostics.echo
  // (Nothing orders Margin's base in a run off every display, so it's never seen to settle in its place: said, and right.)
  Diagnostics.echo = { line in if line.hasPrefix("warning: "), !line.contains(": not settled: ") { warned.append(line) }; echo?(line) }
  defer { Diagnostics.echo = echo }
  // (Windowed Margin is kept for later: this run checks its window both ways, so not always full screen.)
  let windows = MarginWindows(pages: pages, source: source, options: .init(harness: true, alwaysFullScreen: false))
  defer { windows.closeAll() }
  let c = windows.open()
  func buttons(_ w: MarginWindowController) -> [NSButton] {
    [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton].compactMap { w.window.standardWindowButton($0) }
  }
  check("a window: macOS's three buttons out of sight (the theme draws the window's)", buttons(c).count == 3 && buttons(c).allSatisfy { $0.isHidden })
  check("only Margin's session restores the base window", !c.window.isRestorable)
  var published: [CGRect?] = []
  c.window.onPageRectChange = { published.append($0) }
  check("its window off every display, not key, the app not active",
        !c.window.onADisplay && !NSScreen.screens.contains { $0.frame.intersects(c.window.frame) } && !c.window.isKeyWindow && !NSApp.isActive, "\(c.window.frame)")
  check("a regular, resizable window with a transparent title bar, its UI drawn under it",
        c.window.styleMask.contains(.titled) && c.window.styleMask.contains(.fullSizeContentView) && c.window.styleMask.contains(.resizable)
          && c.window.titlebarAppearsTransparent && !c.window.isOpaque && c.window.collectionBehavior.contains(.fullScreenPrimary))
  check("Margin's UI in a borderless, non-activating panel over it, its child at its level, never key or main by itself, kept on deactivation",
        c.panel.styleMask.contains(.nonactivatingPanel) && c.panel.styleMask.contains(.borderless) && c.panel.parent === c.window && c.panel.level == c.window.level
          && c.panel.frame == c.window.frame && !c.panel.canBecomeKey && !c.panel.canBecomeMain && !c.panel.hidesOnDeactivate && c.webView.window === c.panel
          && c.window.contentView?.subviews.isEmpty == true && c.window.backgroundColor == .clear,
        "style \(c.panel.styleMask.rawValue) child \(c.panel.parent === c.window) level \(c.panel.level.rawValue)/\(c.window.level.rawValue) frame \(c.panel.frame) \(c.window.frame)")
  // (Set Up asks for its browsers while it's being drawn: 2026-12-29, the reply was lost and the page stayed empty.)
  let reply = #"{"type":"pagePicture"}"#
  c.replyOnceDrawn(#"{"type":"import","step":"sources","sources":[]}"#)
  check("a reply before its page is drawn isn't sent yet", !c.pushed.contains(reply))
  // (Said when it fails: how far the page got, read from the web view alone, nothing asked of a page that may not
  // answer. Once on GitHub's virtual Mac, 2026-12-03: not drawn in 45 s, no warning, the windows after it drawn.)
  guard await until(15, { c.isReady }) else {
    return check("its page drawn", false, "loading \(c.webView.isLoading), progress \(c.webView.estimatedProgress), at \(c.webView.url?.absoluteString ?? "nothing"), titled '\(c.webView.title ?? "")', warnings \(warned)")
  }
  check("a reply before its page was drawn is sent once it is", c.pushed.filter { $0 == reply }.count == 1, "\(c.pushed)")
  let mark = await js(c.webView, "const i = new Image(); i.src = 'margin-icon.png'; await i.decode().catch(() => {}); return i.naturalWidth") as? Int
  check("Margin's own icon is served to its page", mark == 256, "\(String(describing: mark))")
  let hello = await js(c.webView, "return marginApp.appWindow()") as? JSONObject ?? [:]
  check("the page knows it's in Margin's window, windowed", hello["appWindow"] as? Bool == true && hello["mode"] as? String == "windowed", "\(hello)")
  let rows = await js(c.webView, "return document.body.innerText") as? String ?? ""
  check("the source's space drawn: its name, its pin, its kept tab", rows.contains("Home") && rows.contains("Pinned Site") && rows.contains("Kept Page"), String(rows.prefix(300)))

  // ---- the page area ----
  guard await until(5, { c.window.pageRect != nil }), let page = c.window.pageRect else { return check("a page area published", false) }
  let content = c.contentFrame
  check("the page area in screen points: beside the sidebar, inside the window's frame",
        page.minX >= content.minX + 150 && page.maxX <= content.maxX && page.minY >= content.minY && page.maxY <= content.maxY && page.width >= 600 && page.height >= 600,
        "page \(page) content \(content)")
  check("published with its callback", published.last == page, "\(published)")
  // The window's buttons: the theme's own, pressed as a person presses them (the app then does it: `minimized` a test's).
  let buttonOf = "[...document.querySelectorAll('.margin-sidebar .window-controls button')]"
  let named = await js(c.webView, "return \(buttonOf).map((b) => `${b.getAttribute('aria-label')} ${b.firstElementChild.getBoundingClientRect().width}`).join()") as? String
  check("the theme's three window buttons are there in a window, 12 points each", named == "Close Window 12,Minimize 12,Enter Full Screen 12", named ?? "none")
  await pressWindowButton(c, 1, number: 8101)
  check("its minimize pressed as a window: into the Dock", await until(3, { c.minimized == ["dock"] }), "\(c.minimized)")

  // ---- nothing hosted: the page area is Margin's own, the theme's launcher, opaque ----
  check("its panel's background is opaque (no edge of it see-through)",
        (c.panel.backgroundColor.usingColorSpace(.sRGB)?.alphaComponent ?? 0) == 1 && !c.window.isOpaque)
  let launcher = await js(c.webView, """
    const l = document.querySelector('.launcher'); if (!l) return null;
    const r = l.getBoundingClientRect(), bg = getComputedStyle(l).backgroundColor;
    return [r.x, r.y, r.width, r.height, bg];
    """) as? [Any]
  let box = launcher.flatMap { l in rect(Array(l.prefix(4))) }
  let bg = launcher?.last as? String ?? ""
  let local = page.offsetBy(dx: -content.minX, dy: -content.minY)
  check("with nothing hosted, the theme's launcher fills the page area", box.map { abs($0.minX - local.minX) <= 1 && abs($0.minY - local.minY) <= 1 && abs($0.width - local.width) <= 1 && abs($0.height - local.height) <= 1 } == true,
        "\(String(describing: box)) page \(local)")
  check("… opaque: its background has no transparency", bg.hasPrefix("rgb(") || (bg.hasPrefix("rgba(") && !bg.hasSuffix(", 0)") && bg.contains(", 1)")), bg)
  c.pointerMoved(CGPoint(x: page.midX, y: page.midY), buttonsDown: false)
  check("over the page area: the window takes the mouse (nothing is behind it)", !c.panel.ignoresMouseEvents && c.slot == nil)
  c.pointerMoved(CGPoint(x: content.minX + 60, y: page.midY), buttonsDown: false)
  check("over the sidebar: the window takes it", !c.panel.ignoresMouseEvents)
  c.pointerMoved(CGPoint(x: content.minX + 26, y: content.minY + 26), buttonsDown: false)
  check("windowed, over the theme's window buttons: the panel takes it (they're the page's)", !c.panel.ignoresMouseEvents && c.controls == nil)

  // ---- the menu: New Tab opens the palette ----
  guard let newTab = MarginMenu.item(.newTab, in: windows.menu), let action = newTab.action, let target = newTab.target as? MarginMenuTarget else { return check("New Tab in the menu", false) }
  _ = target.perform(action, with: newTab)
  check("File › New Tab: the palette opens in the window", await waitJS(c.webView, "return marginApp.appWindow().palette === true"))
  let palette = rect(await js(c.webView, "const r = document.querySelector('[m-input=\"palette\"]')?.getBoundingClientRect(); return r ? [r.x, r.y, r.width, r.height] : null"))
  if let palette, await until(3, { c.hits.contains { $0.contains(CGPoint(x: palette.midX, y: palette.midY)) } || c.captureAll }) {
    let over = CGPoint(x: content.minX + palette.midX, y: content.minY + palette.midY)
    c.pointerMoved(over, buttonsDown: false)
    check("over the palette drawn over the page area: the window takes the mouse", !page.contains(over) || !c.panel.ignoresMouseEvents, "\(palette) \(c.hits)")
  } else { check("the palette's box reported over the page", false, "\(String(describing: palette)) \(c.hits)") }
  _ = target.perform(action, with: newTab)
  check("New Tab again: the palette closes", await waitJS(c.webView, "return marginApp.appWindow().palette === false"))

  // Kept rows in a real, off-screen web view. The source only records requests.
  do {
    let saved = source.state
    var openTabs = drawn["openTabs"] as? JSONObject ?? [:]
    var more = openTabs["keptTabs"] as? JSONObject ?? [:]
    var second = more["t-aaaaaaaaaa"] as? JSONObject ?? [:]
    second["id"] = "t-bbbbbbbbbb"
    second["url"] = "https://another.example/"
    second["title"] = "Another Page"
    second["order"] = 2
    more["t-bbbbbbbbbb"] = second
    openTabs["keptTabs"] = more
    source.state["openTabs"] = openTabs
    source.onChange?()
    let start = source.asked.count
    let selector = ".tab[data-tab-id]"
    let ready = await waitJS(c.webView, "return document.querySelectorAll('\(selector)').length === 2")
    if ready {
      for i in 0...1 {
        let box = await js(c.webView, "const b = document.querySelectorAll('\(selector)')[\(i)].getBoundingClientRect(); return [b.x,b.y,b.width,b.height]")
        if let r = rect(box) {
          press(c.panel, at: CGPoint(x: r.midX, y: r.midY), number: 40+i, modifiers: i == 0 ? .command : .shift)
          _ = await waitJS(c.webView, "return document.querySelectorAll('[m-selected]').length === \(i+1)")
        }
      }
    }
    let selected = await until(2) { c.pageWantsKeyboard }
    check("⌘-click then Shift-click selects two kept tabs without switching", ready && selected && !source.asked.dropFirst(start).contains { $0.type == "activateTab" })
    windows.perform(.closeTab)
    let closed = await until(3) { source.asked.dropFirst(start).contains { $0.type == "closeTab" } && !c.pageWantsKeyboard }
    let requests = source.asked.dropFirst(start).filter { $0.type == "closeTab" }
    let ids = (requests.first?.payload["selection"] as? [JSONObject])?.compactMap { $0["tabId"] as? String }
    check("File › Close Tab sends the selected group once and releases the keyboard",
          closed && requests.count == 1 && ids == ["t-aaaaaaaaaa", "t-bbbbbbbbbb"], "\(requests)")
    // The panel can lose keyboard focus to the page it just activated. Return a
    // tab to its own row, then take the next one before the first copy lands.
    let dragStart = source.asked.count
    let clear = "return document.querySelector('.today-split .clear')?.getBoundingClientRect().width > 0"
    let dragging = "return document.querySelectorAll('.arcadia.m-dragging .m-drag-ghost').length === 1"
    for i in 0...1 {
      let box = await js(c.webView, "const b = document.querySelectorAll('\(selector):not(.m-drag-ghost)')[\(i)].getBoundingClientRect(); return [b.x,b.y,b.width,b.height]")
      guard let r = rect(box) else { check("tab \(i) for a second drag", false); break }
      func mouse(_ type: NSEvent.EventType, _ dx: CGFloat) {
        let p = c.webView.convert(CGPoint(x: r.midX + dx, y: r.midY), to: nil)
        if let e = NSEvent.mouseEvent(with: type, location: p, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                                     windowNumber: c.panel.windowNumber, context: nil, eventNumber: 42+i, clickCount: 1, pressure: type == .leftMouseUp ? 0 : 1) {
          c.panel.sendEvent(e)
        }
      }
      c.pointerMoved(CGPoint(x: content.minX + r.midX, y: content.minY + r.midY), buttonsDown: false)
      let shown = await waitJS(c.webView, clear)
      mouse(.leftMouseDown, 0)
      _ = await js(c.webView, i == 1 ? "window.dispatchEvent(new Event('blur'))" : "return true")
      mouse(.leftMouseDragged, 18)
      let held = await waitJS(c.webView, dragging)
      mouse(.leftMouseUp, 18)
      let released = await waitJS(c.webView, "return !document.querySelector('.m-dragging, .m-drop-before, .m-drop-after')")
      let steady = await js(c.webView, clear) as? Bool == true
      check("drag \(i+1) starts independently and keeps Clear through release", shown && held && released && steady,
            "shown \(shown), held \(held), released \(released), steady \(steady)")
    }
    let returned = await waitJS(c.webView, "return !document.querySelector('.m-drag-ghost, .m-landing')")
    let edits = source.asked.dropFirst(dragStart).filter { ["moveTab", "pinTab", "closeTab"].contains($0.type) }
    check("both tabs return without a reorder, pin or close", returned && edits.isEmpty, "\(edits)")
    source.state = saved
    source.onChange?()
    _ = await waitJS(c.webView, "return document.querySelectorAll('\(selector)').length === 1")
  }

  // The non-key panel gets its hover separately from its press. A tiny movement between
  // down and up used to hide the ×, so WebKit sent the click to the tab itself.
  do {
    // The close button has no box until the pointer enters the row.
    let row = ".tab[data-tab-id='t-aaaaaaaaaa']", selector = "\(row) .close"
    if let r = rect(await js(c.webView, "const r = document.querySelector(\"\(row)\")?.getBoundingClientRect(); return r ? [r.x, r.y, r.width, r.height] : null")) {
      c.pointerMoved(CGPoint(x: content.minX + r.midX, y: content.minY + r.midY), buttonsDown: false)
    }
    let shown = await waitJS(c.webView, "return document.querySelector(\"\(selector)\")?.getBoundingClientRect().width > 0")
    if shown, let b = rect(await js(c.webView, "const r = document.querySelector(\"\(selector)\")?.getBoundingClientRect(); return r ? [r.x, r.y, r.width, r.height] : null")) {
      func button(_ type: NSEvent.EventType, _ dx: CGFloat) {
        let loc = c.webView.convert(CGPoint(x: b.midX + dx, y: b.midY), to: nil)
        if let e = NSEvent.mouseEvent(with: type, location: loc, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                                     windowNumber: c.panel.windowNumber, context: nil, eventNumber: 1, clickCount: 1, pressure: type == .leftMouseUp ? 0 : 1) {
          switch type {
          case .leftMouseDown: c.webView.mouseDown(with: e)
          case .leftMouseDragged: c.webView.mouseDragged(with: e)
          default: c.webView.mouseUp(with: e)
          }
        }
      }
      let at = CGPoint(x: content.minX + b.midX, y: content.minY + b.midY)
      c.pointerMoved(at, buttonsDown: false)
      let visible = await waitJS(c.webView, "return getComputedStyle(document.querySelector(\"\(selector)\")).visibility === 'visible'")
      let rested = await until(2) { !c.hoverClockRunning }
      let start = source.asked.count, pushes = c.hoverPushes
      button(.leftMouseDown, 0)
      _ = await js(c.webView, "return true")
      c.pointerMoved(CGPoint(x: at.x + 1, y: at.y), buttonsDown: true)
      button(.leftMouseDragged, 1)
      _ = await js(c.webView, "return true")
      let kept = c.hoverPushes == pushes && !c.hoverClockRunning
      button(.leftMouseUp, 1)
      _ = await until(2) { source.asked.count > start }
      let asks = source.asked.dropFirst(start)
      check("moving one point while pressing × closes just that row once without activating it or starting the hover clock",
            visible && rested && kept && asks.map(\.type) == ["closeTab"] && asks.first?.payload["tabId"] as? String == "t-aaaaaaaaaa",
            "visible \(visible) rested \(rested) kept \(kept) requests \(asks)")
      c.pointerMoved(CGPoint(x: page.midX, y: page.midY), buttonsDown: false)
    } else { check("a tab with a close button in the sidebar", false) }
  }

  // ---- a press on a pin: the source's request, for this window ----
  if let pin = rect(await js(c.webView, "const r = document.querySelector('[data-pin-id=\"p1\"]')?.getBoundingClientRect(); return r ? [r.x, r.y, r.width, r.height] : null")) {
    let activationsBefore = c.activations.count
    press(c.panel, at: CGPoint(x: pin.midX, y: pin.midY))
    check("a press in Margin's UI with nothing hosted (its launcher): Margin made the active app once it's over, as a press in its window always made it (a test's never really is)",
          c.activations.count == activationsBefore + 1 && c.activations.last == "a press in its launcher, nothing hosted" && c.keysGivenBack == 0, "\(c.activations)")
    check("a press on a pin: openPin asked of the source, for window \(c.id)",
          await until(3, { source.asked.contains { $0.type == "openPin" && $0.payload["windowId"] as? Int == c.id } }), "\(source.asked.map(\.type))")
  } else { check("the pin's row", false) }

  // ---- Toggle Sidebar: Keep open off; with nothing hosted (the launcher) the sidebar hides as on any page ----
  // (2026-11-25: every page, Margin's own too, can hide the sidebar; until then the launcher kept it beside it.)
  let before = page
  windows.perform(.toggleSidebar)
  check("View › Toggle Sidebar: Keep open off, asked of the source", await until(3, { source.asked.contains { $0.type == "updateSettings" } }), "\(source.asked.map(\.type))")
  let hiddenSidebar = await waitJS(c.webView, "return document.querySelector('.arcadia')?.dataset.sidebar === 'hidden'")
  check("with nothing hosted the sidebar hides as on any page: the page area out to the frame on the left, the rest as it was",
        await until(5, { guard let r = c.window.pageRect else { return false }; return hiddenSidebar && r.minX < before.minX && r.maxX == before.maxX && r.minY == before.minY && r.height == before.height }),
        "\(String(describing: c.window.pageRect)) was \(before)")
  var settings = source.state["settings"] as? JSONObject ?? [:]
  settings["sidebarPinnedOpen"] = true
  source.state["settings"] = settings
  source.onChange?()
  check("Keep open again (the source's change): the page area as it was", await until(5, { c.window.pageRect == before }), "\(String(describing: c.window.pageRect))")

  // ---- a resize, full screen ----
  let bigger = CGRect(x: -20000, y: -20000, width: 1400, height: 900)
  c.window.setFrame(ScreenGeometry.appKitRect(bigger), display: false)
  check("resized: the page area follows, measured at the new size",
        await until(5, { (c.window.pageRect?.width ?? 0) == before.width + 200 && (c.window.pageRect?.height ?? 0) == before.height + 100 }), "\(String(describing: c.window.pageRect))")
  c.toggleFullScreen() // (a test's window: its state only, it never leaves its place)
  check("full screen: the page draws in full-screen mode", await waitJS(c.webView, "return marginApp.appWindow().mode === 'fullscreen'"))
  check("full screen: the theme's three buttons still there, the third saying the way back; macOS's own in its bar at the top edge",
        await waitJS(c.webView, "const b = \(buttonOf); return b.length === 3 && b[2].getBoundingClientRect().width > 0 && b[2].getAttribute('aria-label') === 'Exit Full Screen'")
          && buttons(c).allSatisfy { !$0.isHidden })
  await pressWindowButton(c, 1, number: 8102)
  check("its minimize pressed over the display: Margin put away, never its window alone", await until(3, { c.minimized == ["dock", "hidden"] }), "\(c.minimized)")
  await pressWindowButton(c, 2, number: 8103)
  check("its third button pressed: a window again", await until(3, { !c.isFullScreen }))
  c.toggleFullScreen()
  _ = await waitJS(c.webView, "return marginApp.appWindow().mode === 'fullscreen'")
  check("full screen: a page area still", await until(3, { c.window.pageRect != nil }))
  c.toggleFullScreen()
  check("windowed again", await waitJS(c.webView, "return marginApp.appWindow().mode === 'windowed'") && c.mode == "windowed")

  // ---- a space's own theme, given to the page ahead of the switch to it (app/shared/ui/next-space.ts) ----
  do {
    let theme = windows.theme
    windows.theme = { _, id in id == "liquid-glass" ? #"{"id":"liquid-glass"}"# : nil }
    let given = await js(c.webView, """
      const ask = (id) => webkit.messageHandlers.margin.postMessage({ op: 'themePackage', id });
      const [text, none, odd] = [await ask('liquid-glass'), await ask('no-such-theme'), await ask('x'.repeat(65))];
      return [text ? JSON.parse(text).id : null, none ?? null, odd ?? null].map(String);
      """) as? [String]
    check("a space's theme read ahead: its package's JSON for the page, nothing for one there isn't", given == ["liquid-glass", "null", "null"], "\(String(describing: given))")
    windows.theme = theme
  }
  c.setHosting(true)
  check("a desktop shell can measure a hosted page without entering full screen",
        await until(5) { c.layout?.mode == "windowed" && c.hostedPlacement?.area == c.contentFrame &&
          (c.hostedPlacement?.page.width ?? 0) > 0 } && !c.isFullScreen)
  c.setHosting(false)

  // ---- always full screen, opened while macOS wouldn't take the toggle (Margin not active; its window not on the
  // current Space yet: opened from another app's full-screen Space, 2026-11-17): asked only once it would, and until it's in ----
  do {
    var ready = false, macOSEnters = true // (whether macOS would take the toggle now; its answer when asked)
    // (Its own source: a source tells one set of windows of its changes.)
    let always = MarginWindows(pages: pages, source: FakeWindowSource(source.state), options: .init(harness: true, alwaysFullScreen: true))
    defer { always.closeAll() }
    var o = MarginWindowController.Options()
    o.harnessEnters = { macOSEnters }
    o.harnessReady = { ready }
    let w = always.open(o)
    check("before the first entry the transparent base has no visible traffic lights, its panel is still unseen",
          buttons(w).count == 3 && buttons(w).allSatisfy { $0.isHidden } && w.window.alphaValue == 0 && w.panel.alphaValue == 0 && !w.isShown)
    check("always full screen, its window not on the current Space yet: nothing asked (macOS would refuse it), waiting", w.fullScreenAsks == 0 && !w.isFullScreen && w.fullScreenWaits >= 1, "\(w.fullScreenAsks) \(w.fullScreenWaits)")
    w.windowDidBecomeKey(Notification(name: NSWindow.didBecomeKeyNotification, object: w.window))
    w.windowDidBecomeMain(Notification(name: NSWindow.didBecomeMainNotification, object: w.window))
    NotificationCenter.default.post(name: NSApplication.didBecomeActiveNotification, object: NSApp)
    check("its window key and main, Margin active, still not on the current Space: still nothing asked; Margin brought forward once for it, not at every event",
          w.fullScreenAsks == 0 && !w.isFullScreen && w.fullScreenForwards == 1 && w.forwardWays == [.both], "\(w.fullScreenAsks) \(w.fullScreenForwards)")
    // The real page measures even off every display, but WebKit may suspend animation frames there.
    // Give the controller the compositor's acknowledgement only when the test asks for it.
    func acknowledge(_ controller: MarginWindowController) {
      if let seq = controller.layoutMark() { controller.pageSaid("drawn", ["seq": seq]) }
    }
    func probes(_ controller: MarginWindowController) -> Int {
      controller.pushed.filter { $0.hasPrefix(#"{"seq":"#) && $0.contains(#""type":"pageState""#) }.count
    }
    let prepared = await until(5) { w.isReady && w.layout?.mode == "fullscreen" && probes(w) == 1 }
    acknowledge(w)
    check("the first full-screen layout draws during the wait without advancing the real window or the host",
          prepared && !w.isFullScreen && !w.isShown && !w.window.ignoresMouseEvents && buttons(w).allSatisfy { $0.isHidden } && w.panel.alphaValue == 0,
          "ready \(w.isReady) layout \(String(describing: w.layout)) probes \(probes(w))")
    ready = true
    always.workspaceEvents.post(name: NSWorkspace.activeSpaceDidChangeNotification, object: nil)
    let spaceIn = await until(1, { w.isFullScreen })
    func backdropStatus(_ c: MarginWindowController) -> String {
      guard let b = c.backdrop else { return "no backdrop" }
      let layer = MarginWindowController.serverLayer(b.windowNumber)
      return "child \(b.parent === c.window) level \(b.level.rawValue) layer \(String(describing: layer)) alpha \(b.alphaValue) confirmed \(c.backdropBelow) misses \(c.backdropMisses)"
    }
    check("the Space changes and its window is on the current one: asked at once, in full screen", spaceIn && w.fullScreenAsks == 1, "\(w.fullScreenAsks)")
    check("a matching draw is reused on entry, with the base and page together and the controls restored",
          w.isShown && w.window.alphaValue == 1 && w.panel.alphaValue == 1 &&
            buttons(w).allSatisfy { !$0.isHidden } && probes(w) == 1, "shown \(w.isShown), probes \(probes(w)), \(backdropStatus(w))")
    check("the backdrop joins the first draw once its order is confirmed",
          await until(0.2) { w.backdropBelow && w.backdrop?.alphaValue == 1 } && probes(w) == 1, backdropStatus(w))
    NotificationCenter.default.post(name: NSApplication.didBecomeActiveNotification, object: NSApp)
    w.windowDidBecomeKey(Notification(name: NSWindow.didBecomeKeyNotification, object: w.window))
    await watch(0.8)
    check("in full screen: no event and no look asks again", w.fullScreenAsks == 1 && w.isFullScreen)

    // No event at all tells it: its own look finds out.
    ready = false
    let quiet = always.open(o)
    let asksAtOpen = quiet.fullScreenAsks
    ready = true
    let lookedIn = await until(3, { quiet.isFullScreen })
    check("no event as its window comes onto the current Space: its own look (0.3 s, then doubling) asks, in full screen", asksAtOpen == 0 && lookedIn && quiet.fullScreenAsks == 1,
          "\(asksAtOpen) \(quiet.fullScreenAsks)")
    _ = await until(4) { quiet.isReady && probes(quiet) > 0 }
    acknowledge(quiet)
    check("a draw after entry can finish the reveal", quiet.isShown)

    // macOS refuses it though everything looks right: asked again with the back-off, not in a loop, until it's in.
    macOSEnters = false
    let stubborn = always.open(o)
    await watch(1.6)
    let refused = stubborn.fullScreenAsks
    check("macOS refuses the toggle: asked again and again with a back-off (after 1.6 s: the first ask and the looks at 0.3 and 0.9 s, not a loop), still not in", !stubborn.isFullScreen && (2...4).contains(refused), "\(refused)")
    stubborn.showWindowedFallback()
    check("the windowed fallback: its visible panel, macOS's buttons still out of sight (the theme's are drawn)",
          await until(3, { stubborn.layout?.mode == "windowed" }) && stubborn.isShown &&
            buttons(stubborn).allSatisfy { $0.isHidden } && stubborn.panel.alphaValue == 1 && stubborn.window.alphaValue == 1)
    macOSEnters = true
    let tookIt = await until(4, { stubborn.isFullScreen })
    check("… and in as soon as macOS takes it (never given up while its window is open)", tookIt, "\(stubborn.fullScreenAsks)")
    check("a later successful entry after a windowed fallback keeps the page on screen",
          await until(3, { stubborn.layout?.mode == "fullscreen" }) && stubborn.isShown && stubborn.panel.alphaValue == 1)
    if let b = stubborn.backdrop {
      func verify(_ first: Int?, _ second: Int?, _ expected: Int?, reads: Int) -> Bool {
        var count = 0
        let layer = b.serverLayer { _ in
          count += 1
          return count == 1 ? first : second
        }
        return count == reads && layer == expected
      }
      let confirmed = await until(0.2) { stubborn.backdropBelow }
      check("the backdrop's confirmed order needs just one read, a transient raised layer gets one correction",
            confirmed && verify(-1, nil, -1, reads: 1) && verify(1, -1, -1, reads: 2) &&
              b.parent === stubborn.window && b.level == MarginBackdrop.level && stubborn.backdropOff == nil &&
              b.alphaValue == stubborn.window.alphaValue, backdropStatus(stubborn))
      check("an unsafe or unconfirmed backdrop is rejected after that correction",
            verify(1, 0, 0, reads: 2) && verify(1, nil, 1, reads: 2) && verify(nil, nil, nil, reads: 1))
      let readLayer = stubborn.serverLevel
      var missed = 0
      stubborn.serverLevel = { _ in missed += 1; return nil }
      stubborn.syncBackdrop("missing layer")
      await watch(0.1)
      check("an unverified backdrop stays transparent and retries only once",
            missed == 2 && b.alphaValue == 0 && !stubborn.backdropBelow && stubborn.backdropOff == nil)
      stubborn.serverLevel = { _ in 1 }
      stubborn.syncBackdrop("ordering in progress")
      check("an unsafe backdrop is detached while the page stays visible",
            b.alphaValue == 0 && b.parent == nil && !b.isVisible && stubborn.panel.alphaValue == 1 && stubborn.backdropOff == nil)
      stubborn.serverLevel = readLayer
      stubborn.syncBackdrop("order settled")
      check("a later confirmed order restores the same backdrop",
            await until(0.2) { stubborn.backdropBelow } && b === stubborn.backdrop && b.parent === stubborn.window && b.alphaValue == 1 &&
            stubborn.backdropMisses == 0 && stubborn.backdropOff == nil, backdropStatus(stubborn))
    } else { check("the full-screen fallback retry attached a backdrop", false) }

    ready = false
    let resized = always.open(o)
    let firstSize = await until(5) { resized.isReady && resized.layout?.mode == "fullscreen" && probes(resized) == 1 }
    acknowledge(resized)
    resized.window.setFrame(ScreenGeometry.appKitRect(bigger), display: false)
    resized.fullScreenChanged(true)
    check("the page drawn before a resize cannot reveal the new full-screen size",
          firstSize && !resized.isShown && resized.panel.alphaValue == 0 && buttons(resized).allSatisfy { $0.isHidden } && probes(resized) == 2)
    let measured = await until(4) { resized.layout?.width == bigger.width }
    acknowledge(resized)
    check("the resized launch is shown after WebKit draws at the right size",
          measured && resized.isShown && resized.panel.alphaValue == 1)
  }

  // ---- the source changed: drawn ----
  var pins = source.state["pins"] as? [JSONObject] ?? []
  if !pins.isEmpty { pins[0]["title"] = "Renamed Site" }
  source.state["pins"] = pins
  source.onChange?()
  check("the source's change drawn", await waitJS(c.webView, "return document.body.innerText.includes('Renamed Site')"))
  // ---- one change, however often it's said: sent once, before anything after it; the same state again: not at all ----
  do {
    func states(since mark: Int) -> Int { c.pushed.suffix(c.pushes - mark).filter { $0.contains(#""type":"state""#) }.count }
    if !pins.isEmpty { pins[0]["title"] = "Renamed Twice" }
    source.state["pins"] = pins
    var mark = c.pushes
    for _ in 0..<3 { source.onChange?() }
    let waits = c.pushes == mark
    c.push(#"{"type":"measure"}"#)
    check("a change said three times in one turn: one state, before what's said next",
          waits && c.pushes == mark + 2 && states(since: mark) == 1 && c.pushed.last == #"{"type":"measure"}"#, "\(c.pushed.suffix(4))")
    check("…and drawn", await waitJS(c.webView, "return document.body.innerText.includes('Renamed Twice')"))
    mark = c.pushes
    source.onChange?()
    _ = await js(c.webView, "return 1")
    check("…the same state again: nothing sent", c.pushes == mark, "\(c.pushed.suffix(3))")
    if !pins.isEmpty { pins[0]["title"] = "Renamed Site" }
    source.state["pins"] = pins
    source.onChange?()
    check("a change waits for its number to be read: it has one by then, not drawn yet", states(since: mark) == 0 && c.layoutMark() != nil && states(since: mark) == 1)
    _ = await waitJS(c.webView, "return document.body.innerText.includes('Renamed Site')")
  }

  // ---- New Window ----
  windows.perform(.newWindow)
  check("File › New Window: a second window, off every display", windows.controllers.count == 2 && !NSScreen.screens.contains { $0.frame.intersects(windows.controllers[1].window.frame) })
  let second = windows.controllers[1]
  check("its page drawn too, its own id", await until(15, { second.isReady }) && second.id == c.id + 1)
  // (One page process for Margin's windows: OverlayWebView.swift OverlaySharedProcess.)
  let pidOf = { (v: WKWebView) in (v.value(forKey: "_webProcessIdentifier") as? NSNumber)?.int32Value ?? 0 }
  if ProcessInfo.processInfo.operatingSystemVersion.majorVersion >= 26 {
    check("its page in the first window's page process (one process for Margin's windows)", pidOf(second.webView) == pidOf(c.webView) && pidOf(c.webView) != 0,
          "\(pidOf(second.webView)) \(pidOf(c.webView))")
  }
  second.window.performClose(nil)
  check("closed: one window left", await until(3, { windows.controllers.count == 1 }), "\(windows.controllers.count)")

  // ---- hidden a while: its page out of its window, its drawing let go; back as soon as it's visible, or a field of
  // Margin's wants the keys (MarginWindowController `pageOut`, DECISIONS.md "Hidden Margin windows let go of their drawing") ----
  check("Margin's own windows: a page out after 30 s hidden (MarginPageOutWhenHidden unset); a test's: never unless it asks",
        MarginWindows.Options().pageOutAfter == 30 && MarginWindows.Options(harness: true).pageOutAfter == 30)
  do {
    c.visible = { false }
    c.visibilityChanged("a test: hidden")
    await watch(0.5)
    check("a test's window that didn't ask: never out", !c.pageOut && c.webView.superview === c.panel.contentView)
    var o = MarginWindowController.Options()
    o.pageOutAfter = 0.2
    let w = windows.open(o)
    defer { if windows.controllers.contains(where: { $0 === w }) { w.close(); windows.closed(w) } }
    var shown = true
    w.visible = { shown }
    guard await until(15, { w.isReady }) else { return check("hidden: its page drawn", false) }
    let content = w.panel.contentView
    let order = content?.subviews.firstIndex { $0 === w.webView }
    check("its page in its panel, over the ground and the catch fill", w.webView.superview === content && order == (content?.subviews.count ?? 0) - 1)
    shown = false
    w.visibilityChanged("a test: hidden")
    check("hidden: still in until its time is up", !w.pageOut && w.webView.superview === content)
    shown = true
    w.visibilityChanged("a test: shown again")
    await watch(0.4)
    check("shown again before its time: never taken out", !w.pageOut && w.pageOuts == 0)
    shown = false
    w.visibilityChanged("a test: hidden")
    check("hidden for its time: its page out of its window, kept", await until(2, { w.pageOut }) && w.webView.superview == nil && w.webView.window == nil && w.pageOuts == 1)
    // Out: the source's changes still reach its page; a resize still lays it out at the window's size.
    var outPins = source.state["pins"] as? [JSONObject] ?? []
    if !outPins.isEmpty { outPins[0]["title"] = "Changed While Out" }
    source.state["pins"] = outPins
    source.onChange?()
    check("out: the source's change still reaches its page", await waitJS(w.webView, "return document.body.innerText.includes('Changed While Out')"))
    let wider = CGRect(x: -20000, y: -20000, width: 1300, height: 860)
    w.window.setFrame(ScreenGeometry.appKitRect(wider), display: false)
    check("out: resized, its page at the window's new size", await until(3, { w.webView.frame.size == w.panel.contentView?.bounds.size && w.webView.frame.width == 1300 }), "\(w.webView.frame)")
    // Visible again: back at once, where it was, at its size.
    shown = true
    w.visibilityChanged("a test: shown")
    let back = w.panel.contentView
    check("visible again: back in its panel at once, on top, at its size", !w.pageOut && w.webView.superview === back && back?.subviews.last === w.webView
          && w.webView.window === w.panel && w.webView.frame == back?.bounds, "\(w.webView.frame) \(String(describing: back?.bounds))")
    check("back: its page drawn as the source has it", await waitJS(w.webView, "return document.body.innerText.includes('Changed While Out')"))
    // Out again, and a field of Margin's wants the keys (⌘T's palette): back first.
    shown = false
    w.visibilityChanged("a test: hidden")
    _ = await until(2, { w.pageOut })
    let asks = w.keyAsks
    w.run(.newTab)
    let paletteOpen = await waitJS(w.webView, "return marginApp.appWindow().palette === true")
    let asked = await until(3, { w.keyAsks > asks })
    check("out, a field of Margin's wants the keys (the palette): its page back first", paletteOpen && asked && !w.pageOut && w.webView.superview === w.panel.contentView,
          "palette \(paletteOpen) asks \(w.keyAsks) out \(w.pageOut)")
    await watch(0.5)
    check("… and never out while the field has the keys", !w.pageOut && w.pageOuts == 2)
    w.run(.newTab)
    _ = await waitJS(w.webView, "return marginApp.appWindow().palette === false")
    // Shown (its window ordered in, opened again): back first.
    w.visibilityChanged("a test: hidden")
    _ = await until(2, { w.pageOut })
    w.show()
    check("out, then shown: back in its window", !w.pageOut && w.webView.superview === w.panel.contentView && w.pageOuts == 3, "\(w.pageOuts)")
    // Closed while out: closed as any window.
    w.visibilityChanged("a test: hidden")
    _ = await until(2, { w.pageOut })
    w.window.performClose(nil)
    check("closed while its page is out: closed, one window left", await until(3, { windows.controllers.count == 1 }) && w.pageOut, "\(windows.controllers.count)")
    var pinsBack = source.state["pins"] as? [JSONObject] ?? []
    if !pinsBack.isEmpty { pinsBack[0]["title"] = "Renamed Site" }
    source.state["pins"] = pinsBack
    source.onChange?()
  }
  check("nothing warned: the page drew the source's state as it is, and nothing asked for a display", warned.isEmpty, "\(warned.prefix(5))")

  // ---- a theme with the system's materials (Liquid Glass): the page asks before it makes the theme's sheet, the web
  // view's system appearance goes on, and the sheet keeps `-apple-visual-effect`; a theme that doesn't ask turns it
  // off again and the same sheet draws its plain look (OverlayWebView.swift OverlaySystemAppearance) ----
  let glassDir = URL(fileURLWithPath: env["MARGIN_APP_ROOT"]!).deletingLastPathComponent().appendingPathComponent("webkit/themes/liquid-glass")
  if let manifest = try? String(contentsOf: glassDir.appendingPathComponent("theme.json"), encoding: .utf8),
     let html = try? String(contentsOf: glassDir.appendingPathComponent("theme.html"), encoding: .utf8),
     let css = try? String(contentsOf: glassDir.appendingPathComponent("theme.css"), encoding: .utf8) {
    func draw(_ id: String, _ manifest: String) async {
      let message: JSONObject = ["type": "theme", "theme": ["id": id, "manifest": manifest, "html": html, "css": css, "files": [String: String]()] as JSONObject]
      _ = try? await c.webView.callAsyncJavaScript("marginApp.receive(m)", arguments: ["m": jsonString(message) ?? ""], in: nil, contentWorld: .page)
    }
    let system = { c.webView.value(forKey: "_useSystemAppearance") as? Bool }
    // [the page knows the property, the panel's material, whether it still has a shadow of its own, the theme's id]
    let look = """
      const p = document.querySelector('.liquid-glass .look-panel'); if (!p) return null;
      const cs = getComputedStyle(p);
      return [CSS.supports('-apple-visual-effect', '-apple-system-glass-material'), cs.getPropertyValue('-apple-visual-effect'), cs.boxShadow !== 'none'];
      """
    check("no theme has asked yet: the web view's system appearance off (Arcadia draws as it always has)", system() == false)
    await draw("liquid-glass", manifest)
    check("Liquid Glass drawn in Margin's window", await waitJS(c.webView, "return !!document.querySelector('.liquid-glass .look-panel')"))
    if ProcessInfo.processInfo.operatingSystemVersion.majorVersion >= 26 {
      check("a theme that asks for the system's materials: its web view's system appearance on", system() == true)
      let glass = await js(c.webView, look) as? [Any] ?? []
      check("… before its sheet was made: the panel is the system's glass, with no shadow of its own",
            glass.count == 3 && glass[0] as? Bool == true && glass[1] as? String == "-apple-system-glass-material" && glass[2] as? Bool == false, "\(glass)")
    }
    // The same theme without the word in its manifest (another id): off, and its plain look.
    let plain = manifest.replacingOccurrences(of: "\"systemMaterials\": true,", with: "").replacingOccurrences(of: "\"id\": \"liquid-glass\"", with: "\"id\": \"plain-glass\"")
    await draw("plain-glass", plain)
    let off = await until(5, { system() == false })
    check("a theme that doesn't ask: off again", plain != manifest && off)
    check("… and the same sheet draws its plain look: no material, the panel's own hairline and shadow",
          await waitJS(c.webView, "const p = document.querySelector('.liquid-glass .look-panel'); if (!p) return false; const cs = getComputedStyle(p); return !CSS.supports('-apple-visual-effect', 'none') && cs.getPropertyValue('-apple-visual-effect') === '' && cs.boxShadow !== 'none';"))
    check("nothing warned drawing either", warned.isEmpty, "\(warned.prefix(5))")

    // ---- another theme without its motion (2026-11-20's way, still Margin's with reduced motion or the page hidden,
    // `marginApp.setMotion(false)` here): at once when the hosted window covers its page area already; a bigger page area
    // (Arcadia's after Pixel's): the theme before held until the hosted window has taken it, at most 300 ms ----
    _ = await js(c.webView, "marginApp.setMotion(false); return true")
    let themes = glassDir.deletingLastPathComponent()
    func pkg(_ id: String) -> JSONObject? {
      let d = themes.appendingPathComponent(id)
      guard let m = try? String(contentsOf: d.appendingPathComponent("theme.json"), encoding: .utf8), let h = try? String(contentsOf: d.appendingPathComponent("theme.html"), encoding: .utf8),
            let cs = try? String(contentsOf: d.appendingPathComponent("theme.css"), encoding: .utf8) else { return nil }
      return ["id": id, "manifest": m, "html": h, "css": cs, "files": [String: String]()]
    }
    func send(_ m: JSONObject) async { _ = try? await c.webView.callAsyncJavaScript("marginApp.receive(m)", arguments: ["m": jsonString(m) ?? ""], in: nil, contentWorld: .page) }
    func slot() async -> [Int] { (await js(c.webView, "const r = document.querySelector('m-page')?.getBoundingClientRect(); return r ? [r.left, r.top, r.width, r.height].map(Math.round) : null") as? [Any] ?? []).compactMap { ($0 as? NSNumber)?.intValue } }
    func swaps() async -> [[String: Any]] { (await js(c.webView, "return marginApp.stats().themeSwaps") as? [[String: Any]]) ?? [] }
    if let arcadia = pkg("arcadia"), let pixel = pkg("pixel") {
      await send(["type": "theme", "theme": arcadia])
      _ = await waitJS(c.webView, "return !!document.querySelector('.arcadia:not(.look)')")
      let big = await slot()
      await send(["type": "hostedFrame", "rect": big])
      await send(["type": "theme", "theme": pixel])
      let drewPixel = await waitJS(c.webView, "return !!document.querySelector('.pixel') && !document.querySelector('.arcadia:not(.look)')")
      let small = await slot()
      let first = (await swaps()).last
      check("another theme with a smaller page area, the hosted window covering it: drawn at once (no wait)", drewPixel && small.count == 4 && big.count == 4 && small[2] < big[2]
            && first?["id"] as? String == "pixel" && (first?["waitedMs"] as? NSNumber)?.intValue == 0 && first?["covered"] as? Bool == true, "\(String(describing: first)) \(big) \(small)")
      // The window at Pixel's page area; Arcadia's is bigger: held until the window says it's there.
      await send(["type": "hostedFrame", "rect": small])
      let n = (await swaps()).count
      // Off screen, WebKit can delay even a 2 ms poll past the entire 300 ms hold. Observe the new
      // root instead, then let mounting and the background read finish their queued promises.
      let holding = (try? await c.webView.callAsyncJavaScript("""
        return await new Promise((resolve) => {
          const mounted = new MutationObserver(() => {
            if (!document.querySelector('.arcadia:not(.look)')) return;
            mounted.disconnect();
            const { port1, port2 } = new MessageChannel();
            port1.onmessage = () => {
              port1.close(); port2.close();
              clearTimeout(timeout);
              if (marginApp.stats().themeHolding !== 'arcadia') return resolve(false);
              marginApp.receive(frame);
              resolve(true);
            };
            port2.postMessage(null);
          });
          const timeout = setTimeout(() => { mounted.disconnect(); resolve(false); }, deadline);
          mounted.observe(document.body, { childList: true, subtree: true });
          marginApp.receive(theme);
        });
        """, arguments: ["theme": jsonString(["type": "theme", "theme": arcadia]) ?? "", "frame": jsonString(["type": "hostedFrame", "rect": big]) ?? "", "deadline": 3000 * slow],
        in: nil, contentWorld: .page)) as? Bool == true
      _ = await waitJS(c.webView, "return marginApp.stats().themeSwaps.length > \(n)")
      let held = (await swaps()).last
      let heldDrawn = await waitJS(c.webView, "return !!document.querySelector('.arcadia:not(.look)') && !document.querySelector('.pixel')")
      let waited = (held?["waitedMs"] as? NSNumber)?.intValue ?? -1
      check("a bigger page area: the theme before held until the hosted window took it, then drawn in one go", holding && held?["id"] as? String == "arcadia" && held?["covered"] as? Bool == true && waited >= 0
            && heldDrawn, "holding \(holding) \(String(describing: held))")
      motion("a bigger page area: the hosted window took it before the 300 ms fallback (\(waited) ms, under 290)", waited < 290, "\(waited) ms")
      // The window never coming: drawn anyway after 300 ms, never stuck. (By 600 ms: a real-time budget, a motion check:
      // a virtual Mac ran the page's 300 ms timer after 1.1 s, 2026-12-01.)
      await send(["type": "theme", "theme": pixel])
      _ = await waitJS(c.webView, "return !!document.querySelector('.pixel')")
      await send(["type": "hostedFrame", "rect": small])
      let m = (await swaps()).count
      await send(["type": "theme", "theme": arcadia])
      _ = await waitJS(c.webView, "return marginApp.stats().themeSwaps.length > \(m)")
      let late = (await swaps()).last
      let lateDrawn = await waitJS(c.webView, "return !!document.querySelector('.arcadia:not(.look)')")
      let lateMs = (late?["waitedMs"] as? NSNumber)?.intValue ?? -1
      check("the hosted window not at the bigger page area in 300 ms: the new theme drawn anyway, never stuck", late?["covered"] as? Bool == false && lateMs >= 290
            && lateDrawn, "\(String(describing: late))")
      motion("the hosted window not at the bigger page area: the theme drawn anyway within 600 ms (\(lateMs) ms)", lateMs < 600, "\(lateMs) ms")

      // ---- with its motion (2026-12-08, ui/space-switch-motion.ts) ----
      // A hidden page (this one: off every display, WebKit draws it no frames) switches without it, as before.
      _ = await js(c.webView, "marginApp.setMotion(true); return true")
      await send(["type": "hostedFrame", "rect": big])
      _ = await until(2, { c.window.pageRect != nil })
      let k = (await swaps()).count
      await send(["type": "theme", "theme": pixel])
      _ = await waitJS(c.webView, "return marginApp.stats().themeSwaps.length > \(k)")
      let hidden = await js(c.webView, "return document.visibilityState") as? String
      let unmoved = (await swaps()).last
      check("with its motion on, a hidden page: the theme switched without it", hidden == "hidden" && unmoved?["motion"] as? String == "none", "\(String(describing: hidden)) \(String(describing: unmoved))")
      // Its way through Margin's own window, the motion asked for even so (`always`; its frames, a display's, are the
      // browser tests', tests/theme/space-switch-motion.test.ts): the page's own reports held, the motion's said (its
      // first and its last here), the page area the app takes the new theme's at the end, nothing of the motion left.
      // (An app's window held in the page area: with none, one of Margin's own pages is there and the theme before goes as one
      // picture, that page in it, its card never moved: overlay.ts `ownCard`, 2026-12-28.)
      let heldBefore = await js(c.webView, "return marginApp.appWindow().pageHosted") as? Bool == true
      await send(["type": "pageHosted", "on": true])
      _ = await js(c.webView, "marginApp.setMotion('always'); return true")
      await send(["type": "theme", "theme": arcadia])
      _ = await waitJS(c.webView, "return !!document.querySelector('.arcadia:not(.look)')")
      // (That switch over, its own motion's record said, before the one checked here is counted.)
      _ = await waitJS(c.webView, "return marginApp.stats().themeSwaps.at(-1)?.id === 'arcadia'")
      let wide = await slot()
      await send(["type": "hostedFrame", "rect": wide])
      _ = await until(2, { c.window.pageRect != nil })
      let areaBefore = c.window.pageRect
      let from = published.count
      let m2 = (await swaps()).count
      let coversBefore = c.cover.shows
      await send(["type": "theme", "theme": pixel])
      _ = await waitJS(c.webView, "return marginApp.stats().themeSwaps.length > \(m2) && marginApp.stats().themeSwaps.at(-1).id === 'pixel'")
      let moved = (await swaps()).last
      let atEnd = await js(c.webView, """
        const page = document.querySelector('m-page'), running = document.getAnimations();
        return { clean: [!!document.querySelector('.pixel') && !document.querySelector('.arcadia:not(.look)'), !document.getElementById('m-theme-card'),
          !document.documentElement.hasAttribute('m-theme-motion'), !(document.documentElement.getAttribute('style') ?? '').includes('--m-theme'),
          !(page?.getAttribute('style') ?? '').includes('!important'), running.length === 0],
          running: running.map((a) => { const e = a.effect, t = e?.target;
            return [a.animationName ?? a.transitionProperty ?? 'script', e?.pseudoElement ?? '', t?.localName, t?.getAttribute('class'), 'in', t?.parentElement?.getAttribute('class'), a.playState, a.currentTime, 'of', e?.getComputedTiming().endTime].join(' '); }) };
        """) as? JSONObject
      let clean = atEnd?["clean"] as? [Bool] ?? []
      let narrow = await slot()
      _ = await until(2, { c.window.pageRect != areaBefore })
      let areas = published[from...].compactMap { $0 }
      let areaAfter = c.window.pageRect
      // (Each side's way one way only: the card's spring never passes the new card.)
      func oneWay(_ v: [CGFloat]) -> Bool { zip(v, v.dropFirst()).allSatisfy { $1 >= $0 - 0.01 } || zip(v, v.dropFirst()).allSatisfy { $1 <= $0 + 0.01 } }
      let toward = [areas.map(\.minX), areas.map(\.minY), areas.map(\.maxX), areas.map(\.maxY)].allSatisfy(oneWay)
      check("with its motion: the card moved (its first frame and its last at least)", moved?["id"] as? String == "pixel" && moved?["motion"] as? String == "card"
            && ((moved?["frames"] as? NSNumber)?.intValue ?? 0) >= 2, "\(String(describing: moved))")
      check("… the page areas the app took each toward the new one, the last the new theme's (its page area narrower)", !areas.isEmpty && toward && areas.last == areaAfter
            && (areaAfter?.width ?? .infinity) < (areaBefore?.width ?? 0) && narrow.count == 4 && wide.count == 4 && narrow[2] < wide[2],
            "before \(String(describing: areaBefore)) after \(String(describing: areaAfter)) said \(areas.map { "\(Int($0.minX)),\(Int($0.width))" }) \(wide) \(narrow)")
      check("… and the page as Pixel draws it: no frame, mark, variable, card style or transition of the motion's left", clean == [true, true, true, true, true, true], "\(clean) \(atEnd?["running"] as? [String] ?? [])")
      // (The theme before pictured by the app, ThemeCover.swift, not a view transition, whose pictures WebKit keeps for
      // good: 2026-12-08, Margin's page at 2.5 GB after a few minutes of switches. Its cover gone once it's over.)
      let coverGone = await until(2, { !c.cover.isUp })
      check("… the theme before pictured by the app's cover, gone once it's over", moved?["picture"] as? String == "cover" && c.cover.shows == coversBefore + 1 && coverGone,
            "\(String(describing: moved?["picture"])) shows \(c.cover.shows - coversBefore) up \(c.cover.isUp)")
      // ---- several themes sent before the first is drawn (a fast swipe through spaces, 2026-12-08) ----
      // Back to the theme on screen (the one between not drawn): nothing drawn, nothing pictured, its runtime kept.
      func skips() async -> [Int] { (await js(c.webView, "const s = marginApp.stats().themesSkipped; return [s.superseded, s.drawn]") as? [Any] ?? []).compactMap { ($0 as? NSNumber)?.intValue } }
      let skipsBefore = await skips()
      let n3 = (await swaps()).count
      let covers3 = c.cover.shows
      _ = try? await c.webView.callAsyncJavaScript("document.querySelector('.pixel').dataset.e2eKept = '1'; marginApp.receive(a); marginApp.receive(b); return true",
        arguments: ["a": jsonString(["type": "theme", "theme": arcadia]) ?? "", "b": jsonString(["type": "theme", "theme": pixel]) ?? ""], in: nil, contentWorld: .page)
      let skippedBoth = await waitJS(c.webView, "const s = marginApp.stats().themesSkipped; return s.superseded > \(skipsBefore.first ?? 0) && s.drawn > \(skipsBefore.last ?? 0)")
      let kept = await js(c.webView, "return document.querySelector('.pixel')?.dataset.e2eKept === '1' && !document.querySelector('.arcadia:not(.look)')") as? Bool
      let n3After = (await swaps()).count
      let skipsAfter = await skips()
      check("back to the theme on screen before the one between is drawn: neither drawn, nothing pictured, the page as it was",
            skippedBoth && kept == true && n3After == n3 && c.cover.shows == covers3 && !c.cover.isUp,
            "skips \(skipsBefore) → \(skipsAfter) kept \(String(describing: kept)) swaps \(n3After - n3) covers \(c.cover.shows - covers3)")
      // On to a third theme: only the last drawn, from the one on screen, pictured once.
      if let third = pkg("blocks") {
        let n4 = (await swaps()).count
        let covers4 = c.cover.shows
        _ = try? await c.webView.callAsyncJavaScript("marginApp.receive(a); marginApp.receive(b); return true",
          arguments: ["a": jsonString(["type": "theme", "theme": arcadia]) ?? "", "b": jsonString(["type": "theme", "theme": third]) ?? ""], in: nil, contentWorld: .page)
        _ = await waitJS(c.webView, "return marginApp.stats().themeSwaps.length > \(n4) && marginApp.stats().themeSwaps.at(-1).id === 'blocks'")
        let gone = await until(2, { !c.cover.isUp })
        let after4 = await swaps()
        check("through a theme to another before the first is drawn: only the last drawn, from the one on screen, pictured once",
              after4.count == n4 + 1 && after4.last?["id"] as? String == "blocks" && after4.last?["picture"] as? String == "cover" && c.cover.shows == covers4 + 1 && gone,
              "\(after4.suffix(2)) covers \(c.cover.shows - covers4)")
      } else {
        check("Mondrian's package beside the app's page (dist/webkit/themes/blocks)", false, themes.path)
      }
      // ---- a swipe begun while a theme is on its way (2026-12-09: swiping fast back and forth, it slowed down and
      // stopped between spaces): the theme gives way, its runtime (the swipe's) kept, drawn once the swipe has landed ----
      do {
        // (A swipe as the sidebar marks its own, `m-swiping` on its part: ui/behaviors/swipe.ts. Removed: it has landed.)
        func landed() async { _ = await js(c.webView, "for (const el of document.querySelectorAll('.m-swiping')) el.classList.remove('m-swiping'); return true") }
        // ([swaps given way, themes read and let go, swaps drawn, the document's fonts]; -1 where unread.)
        func counts() async -> [Int] {
          let read = (await js(c.webView, "const s = marginApp.stats(); return [s.themesDeferred, s.themesReadUnused, s.themeSwaps.length, document.fonts.size]") as? [Any] ?? []).map { ($0 as? NSNumber)?.intValue ?? -1 }
          return (0..<4).map { $0 < read.count ? read[$0] : -1 }
        }
        // The swipe begins as the theme before's picture goes up (the app asked for its cover).
        let a0 = await counts()
        let coversA = c.cover.shows
        let gaveA = (try? await c.webView.callAsyncJavaScript("""
          const handler = window.webkit.messageHandlers.margin, own = handler.postMessage;
          for (const el of document.querySelectorAll('[class]')) if (el.matches('.arcadia')) el.dataset.e2eKept = '1';
          handler.postMessage = function (m) {
            if (m && m.op === 'cover' && m.step === 'show') document.querySelector('[m-swipe="spaces"]')?.classList.add('m-swiping');
            return own.apply(this, arguments);
          };
          try {
            marginApp.receive(theme);
            const from = performance.now();
            while (marginApp.stats().themesDeferred <= before) {
              if (performance.now() - from > deadline) return false;
              await new Promise((r) => setTimeout(r, 5));
            }
            return true;
          } finally { handler.postMessage = own; }
          """, arguments: ["theme": jsonString(["type": "theme", "theme": arcadia]) ?? "", "before": a0[0], "deadline": 3000 * slow], in: nil, contentWorld: .page)) as? Bool == true
        let keptA = await js(c.webView, "return !document.querySelector('.arcadia:not(.look)') && !!document.querySelector('[data-e2e-kept]') && !!document.querySelector('.m-swiping')") as? Bool
        let pictureGoneA = await until(2, { !c.cover.isUp })
        let a1 = await counts()
        check("a swipe begun as the theme before's picture went up: the new theme not drawn, the sidebar swiped kept, the picture gone",
              gaveA && keptA == true && pictureGoneA && a1[2] == a0[2] && a1[1] == a0[1] && a1[2] >= 0,
              "gave \(gaveA) kept \(String(describing: keptA)) gone \(pictureGoneA) counts \(a0) → \(a1) covers \(c.cover.shows - coversA)")
        await landed()
        let drawnA = await waitJS(c.webView, "return !!document.querySelector('.arcadia:not(.look)') && marginApp.stats().themeSwaps.length > \(a0[2])")
        _ = await until(2, { !c.cover.isUp })
        let lastA = (await swaps()).last
        check("… then, the swipe landed, drawn as ever (pictured again, its card moved)", drawnA && lastA?["id"] as? String == "arcadia" && lastA?["picture"] as? String == "cover",
              "\(String(describing: lastA))")
        // The swipe begins while the theme is read (its sheet made): read, then let go, its fonts with it. (Pixel
        // changed since it was drawn: as it was, it's kept read, overlay.ts `keptThemes`.)
        var changed = pixel
        changed["css"] = (pixel["css"] as? String ?? "") + "\n/* changed */\n"
        let b0 = await counts()
        let gaveB = (try? await c.webView.callAsyncJavaScript("""
          const proto = CSSStyleSheet.prototype, own = proto.replaceSync;
          document.querySelector('.arcadia:not(.look)').dataset.e2eKept = '1';
          proto.replaceSync = function (text) {
            if (String(text).length > 2000) document.querySelector('[m-swipe="spaces"]')?.classList.add('m-swiping');
            return own.apply(this, arguments);
          };
          try {
            marginApp.receive(theme);
            const from = performance.now();
            // (Given way to: read in the swap, then let go (`themesReadUnused`), or read already as the cover went up and kept
            // for once the swipe has landed (`themesDeferred`, overlay.ts readEarly).)
            for (;;) {
              const s = marginApp.stats();
              if (s.themesReadUnused > before || s.themesDeferred > deferredBefore) return true;
              if (performance.now() - from > deadline) return false;
              await new Promise((r) => setTimeout(r, 5));
            }
          } finally { proto.replaceSync = own; }
          """, arguments: ["theme": jsonString(["type": "theme", "theme": changed]) ?? "", "before": b0[1], "deferredBefore": b0[0], "deadline": 3000 * slow], in: nil, contentWorld: .page)) as? Bool == true
        let keptB = await js(c.webView, "return !document.querySelector('.pixel') && document.querySelector('.arcadia:not(.look)')?.dataset.e2eKept === '1' && !!document.querySelector('.m-swiping')") as? Bool
        _ = await until(2, { !c.cover.isUp })
        let b1 = await counts()
        // (Its fonts let go with a read let go; a read kept keeps them for the theme to come.)
        let letGoB = b1[1] > b0[1]
        check("a swipe begun while the new theme was read: not drawn, the sidebar swiped kept, a read let go taking the theme's fonts with it",
              gaveB && keptB == true && b1[2] == b0[2] && (!letGoB || b1[3] == b0[3]) && b1[3] >= 0 && !c.cover.isUp,
              "gave \(gaveB) kept \(String(describing: keptB)) counts \(b0) → \(b1) up \(c.cover.isUp)")
        await landed()
        let drawnB = await waitJS(c.webView, "return !!document.querySelector('.pixel') && !document.querySelector('.arcadia:not(.look)') && marginApp.stats().themeSwaps.at(-1)?.id === 'pixel'")
        _ = await until(2, { !c.cover.isUp })
        let lastB = (await swaps()).last
        check("… then, the swipe landed, drawn as ever", drawnB, "\(String(describing: lastB))")
        // The swipe begins while the new theme's card moves (the theme before pictured over the window for its circle):
        // the motion at its end at once, the picture gone, so the fingers move the sidebar drawn.
        let c0 = await counts()
        let endedMs = (try? await c.webView.callAsyncJavaScript("""
          marginApp.receive(theme);
          const from = performance.now();
          while (!(document.querySelector('.arcadia:not(.look)') && marginApp.stats().themeSwaps.length === before)) {
            if (performance.now() - from > deadline) return -1;
            await new Promise((r) => setTimeout(r, 2));
          }
          // Off screen WebKit can wake a 2 ms timer a second late. Time the moving frame's
          // removal itself, and still require the swap to finish and the native picture to go.
          const frame = document.getElementById('m-theme-card');
          if (!frame) return -3;
          let ended;
          const watch = new MutationObserver(() => { if (!frame.isConnected) ended ??= performance.now(); });
          watch.observe(document.documentElement, { childList: true });
          try {
            const t = performance.now();
            document.querySelector('[m-swipe="spaces"]').classList.add('m-swiping');
            window.dispatchEvent(new WheelEvent('wheel', { deltaX: 12 }));
            while (marginApp.stats().themeSwaps.length === before) {
              if (performance.now() - t > deadline) return -2;
              await new Promise((r) => setTimeout(r, 2));
            }
            return ended == null ? -4 : Math.round(ended - t);
          } finally { watch.disconnect(); }
          """, arguments: ["theme": jsonString(["type": "theme", "theme": arcadia]) ?? "", "before": c0[2], "deadline": 3000 * slow], in: nil, contentWorld: .page)) as? NSNumber
        let gone = await until(1, { !c.cover.isUp })
        let lastC = (await swaps()).last
        await landed()
        let ms = endedMs?.intValue ?? -3
        check("a swipe begun while the new theme's card moved: its motion over at once, the picture gone", ms >= 0 && gone && lastC?["id"] as? String == "arcadia",
              "\(ms) ms up \(c.cover.isUp) \(String(describing: lastC))")
        motion("… over well before its circle's own end (\(ms) ms, under 300)", ms >= 0 && ms < 300, "\(ms) ms")
        // (The theme before the next part's: Pixel, as it was.)
        await send(["type": "theme", "theme": pixel])
        _ = await waitJS(c.webView, "return !!document.querySelector('.pixel') && marginApp.stats().themeSwaps.at(-1)?.id === 'pixel'")
        _ = await until(2, { !c.cover.isUp })
      }
      // ---- a theme come while the hosted window is on its way (a switch parks the one shown, then shows the next:
      // 2026-12-09, the circle alone): it waits for the window, at most 300 ms, and its card moves ----
      func finishFrameWait(with messages: [JSONObject]) async -> Bool {
        await send(["type": "pageHosted", "on": true])
        await send(["type": "hostedFrame", "rect": NSNull()])
        return (try? await c.webView.callAsyncJavaScript("""
          marginApp.receive(theme);
          // This wait begins before the new root can mount. Check after the swap's queued promises
          // run, without depending on a hidden page's first timer firing within 300 ms.
          await new Promise((resolve) => {
            const { port1, port2 } = new MessageChannel();
            port1.onmessage = () => { port1.close(); port2.close(); resolve(); };
            port2.postMessage(null);
          });
          const from = performance.now();
          while (marginApp.stats().themeComing !== 'arcadia') {
            if (performance.now() - from > deadline) return false;
            await new Promise((r) => setTimeout(r, 2));
          }
          for (const message of messages) marginApp.receive(message);
          // The reply should release the swap in this turn, before any timeout can fire.
          await Promise.resolve();
          return marginApp.stats().themeComing === '';
          """, arguments: ["theme": jsonString(["type": "theme", "theme": arcadia]) ?? "", "messages": messages.compactMap { jsonString($0) }, "deadline": 3000 * slow],
          in: nil, contentWorld: .page)) as? Bool == true
      }
      do {
        let wasHosted = await js(c.webView, "return marginApp.appWindow().pageHosted") as? Bool == true
        let n5 = (await swaps()).count
        let coming = await finishFrameWait(with: [["type": "hostedFrame", "rect": wide]])
        _ = await waitJS(c.webView, "return marginApp.stats().themeSwaps.length > \(n5) && marginApp.stats().themeSwaps.at(-1).id === 'arcadia'")
        let came = (await swaps()).last
        _ = await until(2, { !c.cover.isUp })
        check("a theme come before the hosted window: it waited for the window, and its card moved (not the circle alone)",
              coming && came?["id"] as? String == "arcadia" && came?["motion"] as? String == "card", "coming \(coming) \(String(describing: came))")
        if !wasHosted { await send(["type": "pageHosted", "on": false]) }
      }
      // ---- the theme of a space a swipe landed on: held while the swipe's momentum still comes (the next swipe of a run
      // may begin), then drawn with the transition chosen, as a click's switch is (2026-12-11: "play chosen
      // transition in single and multiple swipe"; here the circle, chosen: with none the space comes in in its own theme) ----
      do {
        var chosen = source.state
        chosen["settings"] = (source.state["settings"] as? JSONObject ?? [:]).merging(["spaceTransition": "circle"]) { _, new in new }
        await send(["type": "state", "state": chosen])
        let n6 = (await swaps()).count
        let shown = await js(c.webView, "return marginApp.shownSpace()") as? String
        let run = (try? await c.webView.callAsyncJavaScript("""
          const handler = window.webkit.messageHandlers.margin, own = handler.postMessage;
          const said = [];
          handler.postMessage = function (m) { if (m && m.op === 'cover' && (m.step === 'show' || m.step === 'reveal')) said.push(m.step === 'reveal' ? [m.step, m.style, m.ms] : [m.step]); return own.apply(this, arguments); };
          const wait = async (ok) => { const from = performance.now(); while (!ok()) { if (performance.now() - from > deadline) return false; await new Promise((r) => setTimeout(r, 5)); } return true; };
          try {
            document.dispatchEvent(new CustomEvent('m-swipe-switch', { detail: { spaceId: marginApp.shownSpace() } }));
            marginApp.receive(JSON.stringify({ type: 'wheelPhase', phase: 'ended' }));
            marginApp.receive(JSON.stringify({ type: 'wheelPhase', phase: 'momentum' }));
            marginApp.receive(theme);
            const held = await wait(() => marginApp.stats().themeAfterSwipe === 'pixel');
            const heldSaid = said.length;
            marginApp.receive(JSON.stringify({ type: 'wheelPhase', phase: 'momentumEnd' }));
            const drawn = await wait(() => marginApp.stats().themeSwaps.length > before && marginApp.stats().themeSwaps.at(-1).id === 'pixel');
            return { held, heldSaid, drawn, said };
          } finally { handler.postMessage = own; }
          """, arguments: ["theme": jsonString(["type": "theme", "theme": pixel]) ?? "", "before": n6, "deadline": 3000 * slow], in: nil, contentWorld: .page)) as? [String: Any]
        let said = (run?["said"] as? [[Any]] ?? []).map { $0.map { "\($0)" } }
        _ = await until(2, { !c.cover.isUp })
        let last = (await swaps()).last
        check("a theme come as a swipe's momentum still came: held till it ended, nothing pictured meanwhile",
              shown != nil && run?["held"] as? Bool == true && (run?["heldSaid"] as? NSNumber)?.intValue == 0, "shown \(String(describing: shown)) \(String(describing: run))")
        check("… then drawn with the transition chosen (the circle), never a fade of its own, its card moved",
              run?["drawn"] as? Bool == true && said.first == ["show"] && said.contains { $0.first == "reveal" } && said.allSatisfy { $0.first != "reveal" || $0[1] == "circle" }
              && last?["id"] as? String == "pixel" && last?["motion"] as? String == "card", "\(said) \(String(describing: last))")
        if !heldBefore { await send(["type": "pageHosted", "on": false]) }
        // A hard flick's momentum, its end not come yet: held 0.32 s from its lift at most (overlay.ts MOMENTUM_HOLD_MS),
        // then drawn anyway, with the transition chosen. Told again as it lands (no touch since): still from the lift.
        // (No upper bound on its time here: this page is off every display, a hidden page to WebKit, whose timers it runs
        // about once a second after a while, each of the swap's steps a timer's turn: 2026-12-11, measured 1 s for a
        // setTimeout(0). The lower bound is checked at the first request for the cover.)
        let n8 = (await swaps()).count
        let flick = (try? await c.webView.callAsyncJavaScript("""
          const handler = window.webkit.messageHandlers.margin, own = handler.postMessage;
          const reveals = [], from = performance.now();
          let asked;
          handler.postMessage = function (m) {
            if (m && m.op === 'cover' && m.step === 'show') asked ??= performance.now() - from;
            if (m && m.op === 'cover' && m.step === 'reveal') reveals.push(m.style + ' ' + m.ms);
            return own.apply(this, arguments);
          };
          try {
            marginApp.receive(JSON.stringify({ type: 'wheelPhase', phase: 'began' }));
            document.dispatchEvent(new CustomEvent('m-swipe-switch', { detail: { spaceId: marginApp.shownSpace() } }));
            marginApp.receive(JSON.stringify({ type: 'wheelPhase', phase: 'ended' }));
            marginApp.receive(JSON.stringify({ type: 'wheelPhase', phase: 'momentum' }));
            marginApp.receive(theme);
            await new Promise((r) => setTimeout(r, 300));
            document.dispatchEvent(new CustomEvent('m-swipe-switch', { detail: { spaceId: marginApp.shownSpace() } }));
            while (!(marginApp.stats().themeSwaps.length > before && marginApp.stats().themeSwaps.at(-1).id === 'arcadia')) {
              if (performance.now() - from > deadline) return { timedOut: true, reveals, swaps: JSON.stringify(marginApp.stats().themeSwaps.slice(before)), after: marginApp.stats().themeAfterSwipe, stats: JSON.stringify(marginApp.stats(), (k, v) => Array.isArray(v) && v.length > 3 ? v.slice(-3) : v).slice(0, 1500) };
              await new Promise((r) => setTimeout(r, 5));
            }
            const ms = Math.round(performance.now() - from);
            marginApp.receive(JSON.stringify({ type: 'wheelPhase', phase: 'momentumEnd' }));
            return { ms, asked, reveals };
          } catch (e) { return { error: String(e) }; } finally { handler.postMessage = own; }
          """, arguments: ["theme": jsonString(["type": "theme", "theme": arcadia]) ?? "", "before": n8, "deadline": 8000 * slow], in: nil, contentWorld: .page)) as? [String: Any]
        _ = await until(2, { !c.cover.isUp })
        let flickMs = (flick?["asked"] as? NSNumber)?.intValue ?? -1
        check("a theme come as a hard flick's momentum still came, its end never said: requested after the 320 ms hold from lift, with the transition chosen",
              flickMs >= 310 && (flick?["reveals"] as? [String])?.count == 1 && (flick?["reveals"] as? [String])?.first?.hasPrefix("circle ") == true, "\(String(describing: flick))")
        // (A switch of no swipe's, after: the transition chosen, as before.)
        let n7 = (await swaps()).count
        let plain = (try? await c.webView.callAsyncJavaScript("""
          const handler = window.webkit.messageHandlers.margin, own = handler.postMessage;
          const styles = [];
          handler.postMessage = function (m) { if (m && m.op === 'cover' && m.step === 'reveal') styles.push(m.style); return own.apply(this, arguments); };
          try {
            document.dispatchEvent(new CustomEvent('m-swipe-switch', { detail: { spaceId: 'not-shown' } }));
            marginApp.receive(theme);
            const from = performance.now();
            while (!(marginApp.stats().themeSwaps.length > before && marginApp.stats().themeSwaps.at(-1).id === 'pixel')) {
              if (performance.now() - from > deadline) return null;
              await new Promise((r) => setTimeout(r, 5));
            }
            return styles;
          } finally { handler.postMessage = own; }
          """, arguments: ["theme": jsonString(["type": "theme", "theme": pixel]) ?? "", "before": n7, "deadline": 3000 * slow], in: nil, contentWorld: .page)) as? [String]
        _ = await until(2, { !c.cover.isUp })
        check("a switch no swipe made (the space shown not the one a swipe went to): the transition chosen, not the swipe's fade",
              plain != nil && !(plain ?? []).isEmpty && !(plain ?? []).contains("fade"), "\(String(describing: plain))")
        await send(["type": "state", "state": source.state])
      }
      // Still force motion in this hidden window so the theme starts the same frame wait as it would on screen.
      let wasHosted = await js(c.webView, "return marginApp.appWindow().pageHosted") as? Bool == true
      let local = await finishFrameWait(with: [["type": "marginPage", "page": "settings"], ["type": "pageHosted", "on": false]])
      let settingsDrawn = await waitJS(c.webView, "return !!document.querySelector('.arcadia:not(.look) .settings-page') && !marginApp.stats().swapsPending")
      check("Settings takes the page during a theme switch, releasing the wait without a hosted frame",
            local && settingsDrawn, "released \(local), drawn \(settingsDrawn)")
      // Both Spaces have Settings selected. There is no second marginPage message. After the slide,
      // momentum alone should let the next theme start in this turn, even in a hidden web view.
      let keptSettings = (try? await c.webView.callAsyncJavaScript("""
        marginApp.devDispatch('settings.category', 'browsing');
        const pane = document.querySelector('.settings-pane[data-category="browsing"]');
        const state = JSON.parse(snapshot);
        const spaceId = marginApp.shownSpace() === 'home' ? 'work' : 'home';
        state.spaces.find(s => s.id === spaceId).theme = 'pixel';
        (state.openTabs ?? state).activeSpaceByWindow = { [marginApp.windowId()]: spaceId };
        document.dispatchEvent(new CustomEvent('m-swipe-switch', { detail: { spaceId } }));
        marginApp.receive(JSON.stringify({ type: 'wheelPhase', phase: 'momentum' }));
        marginApp.receive(JSON.stringify({ type: 'state', state }));
        const held = marginApp.shownSpace() === spaceId && pane?.isConnected && !!pane.closest('[inert]');
        marginApp.receive(theme);
        await Promise.resolve();
        return held && marginApp.stats().themeAfterSwipe === '';
        """, arguments: ["snapshot": source.stateText(), "theme": jsonString(["type": "theme", "theme": pixel]) ?? ""],
        in: nil, contentWorld: .page)) as? Bool == true
      await send(["type": "wheelPhase", "phase": "momentumEnd"])
      let resumed = await waitJS(c.webView, """
        const panes = document.querySelectorAll('.settings-pane');
        return !marginApp.stats().swapsPending && panes.length === 1 && panes[0].matches('.pixel [data-category="browsing"]') && !panes[0].closest('[inert]');
        """)
      check("Settings stays visible across Spaces and resumes the same category as soon as the next theme draws",
            keptSettings && resumed, "kept \(keptSettings), resumed \(resumed)")
      await send(["type": "pageHosted", "on": true])
      // (It stays till that window is there, never the bare ground meanwhile: ui/runtime.ts `pageLingers`, 2026-12-28.)
      let stayed = await js(c.webView, "return !!document.querySelector('.settings-page')") as? Bool == true
      await send(["type": "marginPage", "page": NSNull()])
      await send(["type": "pageState", "state": "shown"])
      let left = await waitJS(c.webView, "return !document.querySelector('.settings-page')")
      check("switching back: Settings stays till the window that comes in its place is there, then goes", stayed && left, "stayed \(stayed), left \(left)")
      // Start from a hosted page. The sidebar is still settling, so the
      // incoming form can draw before the view changes system appearance.
      _ = try? await c.webView.callAsyncJavaScript("""
        marginApp.setMotion(false);
        document.querySelector('m-launcher').parentElement.classList.add('m-settling');
        const state = JSON.parse(snapshot);
        const spaceId = marginApp.shownSpace() === 'home' ? 'work' : 'home';
        state.spaces.find(s => s.id === spaceId).theme = 'liquid-glass';
        state.settings.pageToolbar = true;
        (state.openTabs ?? state).activeSpaceByWindow = { [marginApp.windowId()]: spaceId };
        marginApp.receive(JSON.stringify({ type: 'state', state }));
        """, arguments: ["snapshot": source.stateText()], in: nil, contentWorld: .page)
      await draw("liquid-glass", manifest)
      await send(["type": "marginPage", "page": "settings"])
      await send(["type": "pageHosted", "on": false])
      let earlyForm = await waitJS(c.webView, """
        const form = document.querySelector('m-launcher > div')?.shadowRoot?.querySelector('.liquid-glass .settings-page');
        return !!form?.getBoundingClientRect().width && marginApp.stats().themeAfterSwipe === 'liquid-glass';
        """)
      let toolbarLook = """
        const slot = document.querySelector('m-page > m-page-toolbar');
        const bar = slot?.shadowRoot?.querySelector('[role=toolbar]') ?? slot;
        const address = bar?.querySelector('.m-tool-url');
        if (!address || slot.inert || address.textContent !== 'Settings') return null;
        const style = getComputedStyle(address);
        return [bar.offsetHeight, address.offsetHeight, style.borderRadius, style.paddingLeft].join('/');
        """
      let earlyBar = await js(c.webView, toolbarLook) as? String
      _ = await js(c.webView, "document.querySelector('m-launcher').parentElement.classList.remove('m-settling'); return true")
      let drawnForm = await waitJS(c.webView, "return !!document.querySelector('.liquid-glass .settings-page') && !marginApp.stats().swapsPending")
      let finalBar = await js(c.webView, toolbarLook) as? String
      check("the Settings toolbar already has its final controls and dimensions while the sidebar settles",
            earlyBar != nil && earlyBar == finalBar, "during \(earlyBar ?? "missing"), after \(finalBar ?? "missing")")
      check("a website to Settings: the destination form before the sidebar lands and after", earlyForm && drawnForm,
            "during \(earlyForm), after \(drawnForm)")
      if ProcessInfo.processInfo.operatingSystemVersion.majorVersion >= 26 {
        let glass = await js(c.webView, look) as? [Any] ?? []
        check("the early Settings sheet keeps the system material at handoff",
              glass.count == 3 && glass[1] as? String == "-apple-system-glass-material", "\(glass)")
      }
      await send(["type": "marginPage", "page": NSNull()])
      await send(["type": "pageHosted", "on": true])
      if !wasHosted { await send(["type": "pageHosted", "on": false]) }
      _ = await js(c.webView, "marginApp.setMotion(true); return true")
    } else {
      check("Arcadia's and Pixel's packages beside the app's page (dist/webkit/themes)", false, themes.path)
    }
  } else {
    check("Liquid Glass's package beside the app's page (dist/webkit/themes/liquid-glass)", false, glassDir.path)
  }

  // ---- the shell's source: the library (the stand-in only when its rules don't load) ----
  let root = FileManager.default.temporaryDirectory.appendingPathComponent("margin-e2e-hosted-\(UUID().uuidString)")
  defer { try? FileManager.default.removeItem(at: root) }
  var options = Shell.Options()
  options.harness = true
  options.root = URL(fileURLWithPath: env["MARGIN_APP_ROOT"]!)
  options.dataRoot = root
  // (Margin's quit and whether it asks first, kept here: never the app's defaults.)
  final class Quit { var asks = true; var asked = 0 }
  let quit = Quit()
  options.asksBeforeQuit = { quit.asks }
  options.setAskBeforeQuit = { quit.asks = $0 }
  options.quit = { quit.asked += 1 }
  let link = SocketLink(dispatch: FakeDispatch(), safariSince: { nil }, wake: Notification.Name("com.unibox.margin.test.hosted.\(ProcessInfo.processInfo.processIdentifier)"))
  let frontApps = ScriptedApps(), hotKeys = FakeKeys()
  let shell = Shell(link: link, apps: frontApps, hotKeys: hotKeys, options: options)
  let made = shell.makeMarginWindows()
  check("the shell's windows: made once, in a test never on a display", made === shell.makeMarginWindows() && made.options.harness)
  check("the shell's windows draw the library: nothing imported, a first space, Personal", made.source is LibraryWindowSource
        && ((((try? JSONSerialization.jsonObject(with: Data(made.source.stateText(window: nil).utf8))) as? JSONObject)?["spaces"] as? [JSONObject])?.first?["name"] as? String) == "Personal")

  // ---- ⌘Q with Margin itself in front (nothing hosted): its prompt; Always quit quits and stops asking ----
  let command = Combo.parse("Meta+KeyQ")!
  shell.track()
  check("quit: no Margin window open: ⌘Q isn't held", !shell.shortcuts.guardsQuit && !hotKeys.held.values.contains(command))
  // With no window: what makes sense then is there, one opened for it.
  check("menu: no Margin window open: Settings…, Check for Updates…, New Tab, Quick Tab, Private Window, Set Up, Import and the shortcuts are there, and the spaces; what acts on a tab isn't, nor Reopen Closed Tab with none closed",
        MarginMenuAction.allCases.filter(made.menuTarget.enabled) == [.settings, .newTab, .newWindow, .newPrivateWindow, .about, .checkUpdates, .setUp, .importBrowser, .shortcuts, .quickTab] && made.menuTarget.facts().spaces.map { $0.hasSuffix("Personal") } == [true],
        "\(MarginMenuAction.allCases.filter(made.menuTarget.enabled)) \(made.menuTarget.facts().spaces)")
  made.perform(.newTab)
  if let first = made.controllers.first {
    check("menu: New Tab: a window opened, its command bar up once it's drawn", await waitJS(first.webView, "return !!document.querySelector('[m-input=\"palette\"]')") && made.controllers.count == 1, "\(first.pushed.suffix(3))")
    check("menu: nothing shown: Close Tab is gray, New Tab isn't", !made.menuTarget.enabled(.closeTab) && made.menuTarget.enabled(.newTab))
    // (Its page's process ends with the command bar open: the keys aren't kept for a field that's gone.)
    let had = await until(5) { first.pageWantsKeyboard }
    first.webViewWebContentProcessDidTerminate(first.webView)
    let gone = !first.pageWantsKeyboard && !first.hasKeys && !first.panel.allowKey
    let again = await until(10) { first.isReady }
    check("its page stopped with a field open: no field of Margin's has the keys any more, and none once it's there again", had && gone && again && !first.pageWantsKeyboard, "had \(had) wants \(first.pageWantsKeyboard) has \(first.hasKeys)")
    first.close()
  } else { check("menu: New Tab: a window opened", false) }
  _ = await until(3) { made.controllers.isEmpty }
  made.menuTarget.goes(1)
  let told = await until(10) { made.controllers.first?.pushed.contains(#"{"type":"command","name":"space-index","index":1}"#) == true }
  check("menu: a space picked with no window: one opened, told which", told && made.controllers.count == 1)
  made.controllers.first?.close()
  _ = await until(3) { made.controllers.isEmpty }
  made.perform(.settings)
  check("menu: Settings…: a window opened, its Settings asked for", made.controllers.count == 1 && made.controllers.first?.asks.contains("openLauncher") == true, "\(made.controllers.map(\.asks))")
  let own = made.controllers.first ?? made.open()
  made.perform(.settings)
  check("menu: Settings… with a window open: in that one", made.controllers.count == 1 && own.asks.filter { $0 == "openLauncher" }.count == 2, "\(own.asks)")
  frontApps.bringToFront(1) // (another app in front)
  shell.track()
  check("quit: another app in front: ⌘Q is that app's", !shell.shortcuts.guardsQuit && !hotKeys.held.values.contains(command))
  frontApps.bringToFront(ProcessInfo.processInfo.processIdentifier)
  shell.track()
  check("quit: Margin in front with a window: ⌘Q is Margin's first", shell.shortcuts.guardsQuit && hotKeys.held.values.contains(command))
  // A shortcut recorded in its Settings: Margin's keys let go meanwhile, so the page hears them; ⌘Q still asks.
  let tabKey = Combo.parse("Meta+KeyT")!
  let heldBefore = hotKeys.held.values.contains(tabKey)
  own.ask("keys.recording", ["on": true])
  check("keys: a shortcut being recorded in Settings: Margin's own let go, ⌘Q's prompt still there",
        heldBefore && own.recordingKeys && !shell.shortcuts.isActive && !hotKeys.held.values.contains(tabKey) && hotKeys.held.values.contains(command))
  own.ask("keys.recording", ["on": false])
  check("keys: …done: held again", !own.recordingKeys && hotKeys.held.values.contains(tabKey))
  own.ask("keys.recording", ["on": true])
  _ = own.pageHello()
  check("keys: …its page loaded again meanwhile: held again", !own.recordingKeys && hotKeys.held.values.contains(tabKey))
  hotKeys.press("Meta+KeyQ")
  check("quit: ⌘Q with Margin in front: its prompt, nothing asked of the app yet; nothing hosted, said so", shell.quitPrompt?.isUp == true && quit.asked == 0
        && shell.quitPrompt?.view?.note.stringValue == "Nothing Margin opened is running.", shell.quitPrompt?.view?.note.stringValue ?? "none")
  check("quit: the prompt is never ordered in or given the keys in a test", shell.quitPrompt?.isVisible == false && shell.quitPrompt?.isKeyWindow == false)
  shell.quitPrompt?.view?.buttons.first { $0.title == "Always quit" }?.press()
  check("quit: Always quit: Margin's quit asked once, and it stops asking (its stored setting off)", quit.asked == 1 && !quit.asks && shell.quitPrompt == nil && shell.quitsAsked == 1)
  shell.track()
  check("quit: … ⌘Q let go for the quit", !shell.shortcuts.guardsQuit && !hotKeys.held.values.contains(command))
  own.close()
  shell.stop {}
  // The next launch, asking off: ⌘Q is never held, with Margin in front too (its menu's Quit, as any app's).
  do {
    var again = options
    again.dataRoot = root.appendingPathComponent("again")
    let apps2 = ScriptedApps(), keys2 = FakeKeys()
    let shell2 = Shell(link: SocketLink(dispatch: FakeDispatch(), safariSince: { nil }, wake: Notification.Name("com.unibox.margin.test.hosted2.\(ProcessInfo.processInfo.processIdentifier)")), apps: apps2, hotKeys: keys2, options: again)
    let windows2 = shell2.makeMarginWindows()
    let w2 = windows2.open()
    apps2.bringToFront(ProcessInfo.processInfo.processIdentifier)
    shell2.track()
    check("quit: asking off (after Always quit): ⌘Q isn't Margin's hot key even with Margin in front, its other keys held as before",
          !shell2.shortcuts.guardsQuit && !keys2.held.values.contains(command) && shell2.shortcuts.isActive && keys2.held.values.contains(Combo.parse("Meta+KeyT")!))
    quit.asks = true
    shell2.track()
    check("quit: asking on again (the stored setting): held again at the next read", shell2.shortcuts.guardsQuit && keys2.held.values.contains(command))
    w2.close()
    shell2.stop {}
  }
}
