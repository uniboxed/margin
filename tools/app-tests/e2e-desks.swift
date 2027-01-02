// Two of Margin's windows, each on a Desktop of its own (⌘N; part of the e2e run): the real shell, core, pages and link, the
// Desktops the stand-in's. What each shows stays in view on its own as the person goes from one to the other: an app and a
// page, pages of one Safari profile in both, each in a window of its own, their tabs taken along; the same item asked for in
// the other window, its card in the one that had it; one closed.
import AppKit
import Foundation
import WebKit

func desksScenario() async {
  func check(_ label: String, _ ok: Bool, _ detail: @autoclosure () -> String = "") { e2eCheck("desks: \(label)", ok, detail()) }
  let fake = Fake()
  do { try fake.start() } catch { return check("the fake extension starts", false, "\(error)") }
  defer { fake.stop() }
  guard await until(5, { fake.first("ready") != nil }) else { return check("the fake extension starts", false) }
  var its = HostedSession.Options()
  its.preparesBrowser = false
  let h = HostedMargin("desks", session: its)
  defer { h.ends() }
  let world = h.world, made = h.made, library = h.library, session = h.session, engine = h.engine
  guard await h.links(fake) else { return check("the copy linked", false) }
  _ = made.source.perform("updateSettings", ["patch": ["sidebarPinnedOpen": true]])
  let space = library.spaces().first?.id ?? ""
  func add(_ value: JSONObject) -> String { ((library.perform("addItem", value.merging(["spaceId": space]) { a, _ in a }).result as? JSONObject)?["tabId"] as? String) ?? "" }
  let notes = add(["target": ItemTarget.app(bundleId: "com.apple.Notes", name: "Notes").json]), edit = add(["target": ItemTarget.app(bundleId: "com.apple.TextEdit", name: "TextEdit").json])
  let one = add(["url": "https://one.example/", "title": "One"]), two = add(["url": "https://two.example/", "title": "Two"]), three = add(["url": "https://three.example/", "title": "Three"])
  func pick(_ item: String, in c: MarginWindowController) async -> Bool {
    _ = library.perform("activateTab", ["windowId": c.id, "tabId": item])
    let there = await until(10) { session.shown[c.id] == item && c.pageState == .shown && !engine.busy }
    await session.idle()
    return there
  }
  func goes(to c: MarginWindowController) async -> Bool {
    made.uses(c)
    let there = await until(5) { engine.desk == c.desk && world.current == world.marginDesks[c.desk] && session.hostingWindow.map { $0 == c.id } != false }
    try? await Task.sleep(nanoseconds: 400_000_000)
    await session.idle()
    return there
  }
  // What a window shows is in view on its Desktop, in its page area, nothing of another one there.
  func shows(_ c: MarginWindowController, _ item: String) -> Bool {
    guard let id = session.open[item]?.host, let host = engine.hosts[id], let desk = world.marginDesks[c.desk] else { return false }
    return session.shown[c.id] == item && c.pageState == .shown && c.hosted == host.window && world.spaces(window: host.window) == [desk] && world.orderedIn(window: host.window) == true
      && !world.hidden.contains(host.pid) && h.rests(id, over: c.window.pageRect ?? .zero)
  }
  func said(_ c: MarginWindowController) -> String {
    let host = session.shown[c.id].flatMap { session.open[$0]?.host }.flatMap { engine.hosts[$0] }
    return "window \(c.id): \(session.shown[c.id] ?? "nothing") \(c.pageState) hosted \(c.hosted ?? 0), \(host.map { "\($0.id) window \($0.window) on \(world.spaces(window: $0.window) ?? []) at \(world.bounds(window: $0.window) ?? .null)" } ?? "no host"); elsewhere \(session.elsewhere); \(session.done.suffix(5))"
  }

  let c = h.open { $0.pageOutAfter = 0.2 }
  c.visible = { true }
  guard await until(15, { c.isReady }) else { return check("Margin's window's page drawn", false) }
  guard await pick(notes, in: c) else { return check("an app shown in the first window", false, said(c)) }
  // (Safari, started for the page made ahead, is hidden till its toolbar is out. Out of hiding only once the person is on the other
  // Desktop, its windows come over the app on this one, and Safari has the keys as they're back. Not what this is about: first
  // in view behind the app.)
  let behind = await until(15) {
    guard let app = c.hosted, let list = world.onScreenWindows(), let at = list.firstIndex(where: { $0.number == app }) else { return false }
    let pids = Set(engine.hosts.values.filter(\.isPage).map(\.pid)), its = list.indices.filter { pids.contains(list[$0].pid) }
    return !engine.busy && !its.isEmpty && its.allSatisfy { $0 > at }
  }
  guard behind else { return check("Safari's page made ahead, behind the app", false, "\(world.order()) hidden \(world.hidden) \(said(c))") }

  // ---- ⌘N ----
  let d = h.open(from: c.id, palette: true, desk: 1)
  d.visible = { true }
  guard await until(15, { d.isReady }) else { return check("its page drawn", false) }
  let there = await goes(to: d)
  check("another window: on a Desktop of its own, empty, its command bar open; the first one's app in view on its own", there && d.pageState == .empty && shows(c, notes), "\(d.pageState) \(said(c))")
  check("… as large as the first", d.window.frame.size == c.window.frame.size, "\(d.window.frame) \(c.window.frame)")
  let edited = await pick(edit, in: d)
  check("an app picked in it: shown there, the first window's untouched", edited && shows(d, edit) && shows(c, notes), "\(said(d))\n   \(said(c))")

  // (Out of sight a window's page leaves it after a while; on its own Desktop it stays: Mission Control shows it.)
  c.hasDesktop = { true }
  c.visible = { false }
  c.visibilityChanged("the test: out of sight")
  try? await Task.sleep(nanoseconds: 500_000_000)
  check("the first one out of sight for long: its drawing kept, as Mission Control shows its Desktop", !c.pageOut && c.pageOuts == 0 && c.webView.window === c.panel)
  c.visible = { true }
  c.visibilityChanged("the test: in sight")

  // ---- from one to the other ----
  var mark = world.calls.count, covers = c.pushes
  let came = await goes(to: c), back = await until(3) { world.keys == c.hosted } && came
  let calls = world.calls.dropFirst(mark).filter { $0.hasPrefix("hide") || $0.hasPrefix("launch") || $0.hasPrefix("terminate") }
  check("back to the first: its app there as it was, with the keys; nothing hidden or opened", back && shows(c, notes) && shows(d, edit) && calls.isEmpty, "\(calls) keys \(String(describing: world.keys))\n   \(said(c))\n   \(said(d))")
  check("… no loader, no card on the way", !c.pushed.suffix(max(0, c.pushes - covers)).contains { $0.contains(#""state":"loading""#) || $0.contains(#""state":"elsewhere""#) }, "\(c.pushed.suffix(3))")

  // ---- pages of one profile in both ----
  let paged = await pick(one, in: c)
  check("a page in the first", paged && shows(c, one) && shows(d, edit), said(c))
  _ = await goes(to: d)
  let other = await pick(two, in: d)
  check("another page of that profile in the second: a Safari window of its own for it, the first one's in view still", other && shows(d, two) && shows(c, one) && c.hosted != d.hosted, "\(said(d))\n   \(said(c))")
  mark = fake.events.count
  _ = await goes(to: c)
  check("back to the first: its page, asked for nothing", shows(c, one) && shows(d, two) && fake.all("hostShow", since: mark).isEmpty, "\(said(c))\n   \(said(d))")
  let next = await pick(three, in: c)
  check("a third in the first: a tab beside its page, in the same window", next && shows(c, three) && shows(d, two), "\(said(c))\n   \(said(d))")

  // ---- what one shows, asked for in the other ----
  let taken = await pick(two, in: c)
  check("the second one's page picked in the first: here, the second with its card", taken && shows(c, two) && session.elsewhere[d.id] == two && d.pageState != .shown, "\(said(c))\n   \(said(d))")
  covers = d.pushes
  _ = await goes(to: d)
  let again = await until(8) { shows(d, two) }
  await session.idle()
  check("… and there again as that one is in front, the first with the card", again && session.elsewhere[c.id] == two, "\(said(d))\n   \(said(c))")
  let apps = await pick(notes, in: d)
  _ = await goes(to: c)
  _ = await until(8) { c.pageState == .shown }
  await session.idle()
  check("an app of the first one's before, in the second: on its Desktop", apps && shows(d, notes), "\(said(d))\n   \(said(c))")

  // ---- one closed ----
  let its2 = d.hosted ?? 0
  d.window.close()
  let gone = await until(5) { d.isClosed && world.marginDesks.count == 1 }
  await session.idle()
  try? await Task.sleep(nanoseconds: 500_000_000)
  check("the second closed: its Desktop gone, the first as it was", gone && c.pageState == .shown && engine.pidsApart.isEmpty && engine.desk == 0 && session.shown[c.id] == two,
        "gone \(gone) closed \(d.isClosed) Desktops \(world.marginDesks) apart \(engine.pidsApart) desk \(engine.desk) \(said(c))")
  check("… its app on the first one's, out of sight", world.spaces(window: its2) == [FakeHostWorld.marginSpace] && !engine.visible.keys.contains { engine.hosts[$0]?.window == its2 }, "\(world.spaces(window: its2) ?? [])")
}

// Margin quit for a new version with several windows open (ReopenNote.swift): each back on its space, the one used last at the
// end, which alone shows again what it showed; a private one's in no note.
func windowsBackScenario() async {
  func check(_ label: String, _ ok: Bool, _ detail: @autoclosure () -> String = "") { e2eCheck("windows back: \(label)", ok, detail()) }
  var its = HostedSession.Options()
  its.preparesBrowser = false
  let h = HostedMargin("back", session: its)
  defer { h.ends() }
  let library = h.library, made = h.made, first = library.spaces().first?.id ?? ""
  func space(_ name: String) -> String { ((library.perform("createSpace", ["windowId": 90, "name": name]).result as? JSONObject)?["spaceId"] as? String) ?? "" }
  let work = space("Work"), rest = space("Rest")
  let added = library.perform("addItem", ["spaceId": work, "target": ItemTarget.app(bundleId: "com.apple.Notes", name: "Notes").json, "front": true])
  _ = library.perform("activateTab", ["windowId": 90, "tabId": (added.result as? JSONObject)?["tabId"] as? String ?? ""])
  let left = [rest, first, work]
  h.shell.showMarginWindow(spaces: left)
  let there = await until(10) { made.controllers.count == 3 }
  let on = made.controllers.map { library.space(ofWindow: $0.id) ?? "none" }
  check("each on its own space", there && on == left, "\(on) of \(left)")
  let last = made.controllers.last
  check("the one used last: what it showed again; nothing asked for in the others", h.session.resuming == last?.id && last?.hosting == true && made.controllers.dropLast().allSatisfy { !$0.hosting && $0.pageState == .empty },
        "\(String(describing: h.session.resuming)) \(made.controllers.map { $0.pageState })")
  if let last { made.uses(last) }
  if let one = made.controllers.first { made.uses(one) }
  check("as it quits: each one's space, the one used last at the end", h.shell.spacesOpen.last == rest && Set(h.shell.spacesOpen) == Set(left) && h.shell.spacesOpen.count == 3, "\(h.shell.spacesOpen)")
  _ = h.open(private: true)
  check("a private window isn't among them", h.shell.spacesOpen.count == 3)
  let count = made.controllers.count
  h.shell.showMarginWindow(spaces: left)
  try? await Task.sleep(nanoseconds: 300_000_000)
  check("with windows open already: none more", made.controllers.count == count)
}
