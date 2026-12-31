// Settings › Brief through the real off-screen page, Mac shell and Rust core. Only the model is stood in.
// MARGIN_E2E_ONLY=brief MARGIN_BRIEF_AI_LIVE=on-device tools/app-tests/run.sh e2e also asks Apple's model.
import Foundation
import WebKit

func briefScenario() async {
  let root = FileManager.default.temporaryDirectory.appendingPathComponent("margin-e2e-brief-\(UUID().uuidString)")
  defer { try? FileManager.default.removeItem(at: root) }
  var options = Shell.Options()
  options.harness = true
  options.root = URL(fileURLWithPath: env["MARGIN_APP_ROOT"]!)
  options.dataRoot = root.appendingPathComponent("data")
  options.hostSystem = FakeHostWorld()
  options.appCatalog.folders = []
  options.appCatalog.spotlight = false
  options.appCatalog.icons = AppIconCache(folder: root.appendingPathComponent("icons"))
  let link = SocketLink(dispatch: FakeDispatch(), safariSince: { nil }, wake: Notification.Name("com.unibox.margin.test.brief.\(ProcessInfo.processInfo.processIdentifier)"))
  let shell = Shell(link: link, apps: ScriptedApps(), hotKeys: FakeKeys(), options: options)
  let live = env["MARGIN_BRIEF_AI_LIVE"]?.split(separator: ",").contains("on-device") == true
  var calls = 0
  var localURL: String?
  let ai = BriefAI(root: root) { call in
    if let prompt = call["prompt"] as? String, prompt.contains("\"titles\"") {
      check("brief: the writer gets only the accepted topic and its titles", !prompt.contains("Bike") && !prompt.contains("example.test") && !prompt.contains("visits") && prompt.contains("Orchard harvest"))
      if live { return await BriefRunner.perform(call) }
      return ["kind": "on-device", "text": #"{"stories":[{"group":1,"sentence":"Recent pages cover Orchard harvest checklist and calendar.","sources":[1,2]}]}"#]
    }
    calls += 1
    if let localURL, (call["request"] as? JSONObject)?["url"] as? String == localURL {
      return await BriefRunner.perform(call)
    }
    guard call["kind"] as? String == "on-device" else { return ["kind": "failed", "why": "other"] }
    if calls == 1 { return ["kind": "on-device", "text": #"{"ok":false,"word":"ready"}"#] }
    if let prompt = call["prompt"] as? String, prompt.contains("Orchard harvest") {
      check("brief: the preview sends numbered titles only to the on-device model", !prompt.contains("example.test") && !prompt.contains("t-orchard") && !prompt.contains("visits") && prompt.contains("checklist"))
      if live { return await BriefRunner.perform(call) }
      return ["kind": "on-device", "text": #"{"groups":[{"topic":"Orchard harvest","sources":[2,3]}]}"#]
    }
    if live { return await BriefRunner.perform(call) }
    return ["kind": "on-device", "text": #"{"ok":true,"word":"ready"}"#]
  }
  shell.briefSettings = BriefSettings(ai: ai, prompt: { _, _, _, _, _, then in then(nil) },
                                      keys: ({ _ in false }, { _, _ in false }, { _ in false }), onDevice: { true })
  shell.start()
  defer { shell.stop {} }
  let made = shell.makeMarginWindows()
  let c = made.open()
  defer { made.closeAll() }
  guard await until(10, { c.isReady }) else { return check("brief: Margin's window draws its page", false) }
  let web = c.webView
  shell.briefSettings.offersProviders = true // (as once something uses them: the rows and their requests stay whole)
  _ = made.source.perform("openLauncher", ["windowId": c.id, "settings": true])
  let category = #"document.querySelector('.settings-category[data-category="brief"]')"#
  guard await waitJS(web, "return !!\(category)") else { return check("brief: Settings offers Brief", false) }
  // Theme actions require a real press. Deliver it to the off-screen panel, as in hostedScenario.
  func click(_ selector: String, _ number: Int) async {
    _ = await js(web, "(\(selector))?.scrollIntoView({block:'nearest',behavior:'instant'})")
    let box = await js(web, "const r = (\(selector)).getBoundingClientRect(); return [r.x, r.y, r.width, r.height]")
    guard let r = rect(box) else { return check("brief: a button to press", false, selector) }
    press(c.panel, at: CGPoint(x: r.midX, y: r.midY), number: number)
  }
  await click(category, 1)
  check("brief: with Ask the app uses the shared model list", await until(5) { c.asks.contains("ai.list") })
  // The separate provider rows are offered only in a window with Brief but without Ask.
  // Keep both paths covered using the same shell and a fresh page with just that capability left out.
  web.configuration.userContentController.addUserScript(WKUserScript(source: """
    (() => {
      const handler = window.webkit.messageHandlers.margin, post = handler.postMessage.bind(handler);
      window.keptHandler = handler; // (WebKit may drop the object with nothing holding it, and the way in below with it.)
      handler.postMessage = async message => {
        const result = await post(message);
        if (message.op !== 'hello') return result;
        const hello = JSON.parse(result);
        hello.platform.features = hello.platform.features.filter(f => f !== 'ask');
        window.briefOnly = true;
        return JSON.stringify(hello);
      };
    })();
    """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
  c.webViewWebContentProcessDidTerminate(web)
  guard await until(10, { c.isReady }), await waitJS(web, "return window.briefOnly === true") else {
    return check("brief: a window with Brief alone", false, "ready \(c.isReady), page \(String(describing: c.marginPage))")
  }
  _ = made.source.perform("openLauncher", ["windowId": c.id, "settings": true])
  guard await waitJS(web, "return !!\(category)") else { return check("brief: the fresh page offers Brief", false) }
  await click(category, 2)
  guard await waitJS(web, "return document.querySelectorAll('.settings-form select').length === 2") else {
    return check("brief: the app answered with both tiers", false, "\(c.asks)")
  }
  func choose(_ backend: String) async {
    _ = await js(web, """
      const select = document.querySelector('.settings-form select');
      select.value = '\(backend)';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      """)
  }
  await choose("on-device")
  let button = "Array.from(document.querySelectorAll('.settings-form button')).find(b => b.textContent === 'Test')"
  guard await waitJS(web, "return !!\(button)") else { return check("brief: Test offered after choosing a provider", false, "\(c.asks)") }
  check("brief: choosing a provider saves it without running it", calls == 0 && (BriefAI(root: root).call(["type": "settings"])["small"] as? JSONObject)?["backend"] as? String == "on-device")
  await click(button, 2)
  let status = "\(button)?.parentElement.querySelector('[role=status]')"
  check("brief: a wrong answer in the right shape fails", await waitJS(web, "return \(status)?.classList.contains('error')") && calls == 1)
  await click(button, 3)
  let success = "return \(status)?.textContent.includes('It answered') === true"
  var passed = await waitJS(web, success)
  if live {
    for _ in 0..<10 where !passed { passed = await waitJS(web, success) }
  }
  let line = await js(web, "return \(status)?.textContent") as? String ?? ""
  check("brief: a correct answer reaches Test in the window that asked", passed && calls == 2, line)
  await choose("openai")
  check("brief: a new provider has no test result from the previous one", await waitJS(web, "return \(status)?.textContent.includes('Add your OpenAI API key') === true"))

  // The real HTTP path to a stand-in on a free port, with only the native text prompts answered here.
  let server = Process(), input = Pipe(), output = Pipe()
  server.executableURL = URL(fileURLWithPath: env["MARGIN_NODE"]!)
  server.arguments = [env["MARGIN_FAKE_BRIEF"]!]
  server.standardInput = input
  server.standardOutput = output
  guard (try? server.run()) != nil else { return check("brief: the local server starts", false) }
  defer { try? input.fileHandleForWriting.close(); server.terminate() }
  let first = String(decoding: output.fileHandleForReading.availableData, as: UTF8.self)
  guard let port = UInt16(first.trimmingCharacters(in: .whitespacesAndNewlines)), port > 0 else {
    return check("brief: the local server gives its port", false)
  }
  localURL = "http://127.0.0.1:\(port)/v1/chat/completions"
  shell.briefSettings.prompt = { _, _, _, placeholder, _, then in then(placeholder == "11434" ? String(port) : "test:local") }
  await choose("local")
  let portButton = "Array.from(document.querySelectorAll('.settings-form button')).find(b => b.textContent === 'Choose the port…')"
  guard await waitJS(web, "return !!\(portButton)") else { return check("brief: local model chosen", false) }
  await click(portButton, 4)
  guard await waitJS(web, "return document.body.innerText.includes('test:local. On port \(port).')") else {
    return check("brief: local port chosen", false)
  }
  await click(button, 5)
  let answered = await waitJS(web, success)
  let localLine = await js(web, "return \(status)?.textContent") as? String ?? ""
  check("brief: local server receives the model and schema and answers through URLSession", answered && calls == 3, localLine)

  // The quick tier still points at the server. Preview always uses the Mac's own model.
  let preview = "Array.from(document.querySelectorAll('.settings-form button')).find(b => b.textContent === 'Group Recent Tabs')"
  await click(preview, 6)
  guard await waitJS(web, "return document.body.innerText.includes('No recent web tabs')") else {
    return check("brief: an empty space needs no model", false, "\(c.asks.suffix(2))")
  }
  check("brief: an empty space needs no model", calls == 3)
  guard let space = shell.library.space(ofWindow: c.id) ?? shell.library.spaces().first?.id else {
    return check("brief: a space for the sample tabs", false)
  }
  let now = shell.library.now()
  let titles = ["Bike maintenance", "Orchard harvest checklist", "Orchard harvest calendar"]
  let entries: [JSONObject] = titles.enumerated().map { i, title in
    let value: JSONObject = ["title": title, "url": "https://example.test/\(i)", "spaceId": space, "lastUsed": now - Double(i)]
    return ["collection": "tabs", "id": "t-orchard\(i)", "value": value]
  }
  shell.library.store(entries, at: now)
  c.stateChanged(); c.sendState()
  await click(preview, 7)
  let grouped = """
    const buttons = Array.from(document.querySelectorAll('.settings-form button')).map(b => b.textContent);
    return ['Orchard harvest checklist', 'Orchard harvest calendar', 'Bike maintenance'].every(t => buttons.filter(b => b === t).length === 1)
      && Array.from(document.querySelectorAll('.settings-form .setting-group')).some(g => g.textContent.includes('Orchard'))
      && Array.from(document.querySelectorAll('.settings-form .setting-group')).some(g => g.textContent.includes('Other recent tabs'));
    """
  var ready = await waitJS(web, grouped)
  if live {
    for _ in 0..<8 where !ready { ready = await waitJS(web, grouped) }
  }
  let previewLine = await js(web, "return \(preview)?.parentElement.querySelector('[role=status]')?.textContent") as? String ?? ""
  check("brief: a topic and its original tabs appear, with the unrelated tab still available", ready && calls == 4, previewLine)

  // One of the pages is now only in history. Record two visits in this space, with a different
  // space's unrelated page left out. The test library is temporary and never talks to a browser.
  let clock = shell.library.now
  shell.library.store([["collection": "tabs", "id": "t-orchard2", "deleted": true] as JSONObject], at: now + 1)
  let url = "https://example.test/2"
  for hours in [2.0, 1.0] {
    shell.library.now = { now - hours * 3_600_000 }
    shell.library.perform("historyVisit", ["url": url, "title": titles[2], "space": space, "load": true])
  }
  shell.library.now = clock
  shell.library.perform("historyVisit", ["url": "https://example.test/other", "title": "Elsewhere", "space": "other", "load": true])
  c.stateChanged(); c.sendState()
  let digest = "Array.from(document.querySelectorAll('.settings-form button')).find(b => b.textContent === 'Create a Brief')"
  await click(digest, 8)
  let summary = """
    const text = document.querySelector('.settings-form').textContent;
    return text.includes('3 recent pages') && text.includes('2 recorded visits') && text.includes('History ·')
      && text.includes('Other recent pages') && text.includes('Orchard harvest calendar') && !text.includes('Elsewhere');
    """
  var summarized = await waitJS(web, summary)
  if live {
    for _ in 0..<8 where !summarized { summarized = await waitJS(web, summary) }
  }
  let digestLine = await js(web, "return \(digest)?.parentElement.querySelector('[role=status]')?.textContent") as? String ?? ""
  guard summarized, calls == 5 else { return check("brief: a local recap includes this space’s history and tab sources", false, digestLine) }
  check("brief: a local recap includes this space’s history and tab sources", true)
  check("brief: checked writing appears with both of its sources", await waitJS(web, "return document.body.innerText.includes('Recent pages cover') && document.body.innerText.split('Cited ·').length === 3"))
  shell.library.perform("historyDelete", ["url": url])
  let source = "Array.from(document.querySelectorAll('.settings-form button')).find(b => b.textContent === 'Orchard harvest calendar')"
  await click(source, 9)
  check("brief: a deleted history source cannot be opened from an old Brief",
        await waitJS(web, "return document.body.innerText.includes('A source changed') && !(\(source))") && calls == 5)
  shell.briefSettings.onDevice = { false }
  await click(digest, 10)
  check("brief: activity remains available when on-device AI is unavailable",
        await waitJS(web, "return document.body.innerText.includes('2 recent pages') && document.body.innerText.includes('without AI grouping')") && calls == 5)

  var calendarReads = 0
  shell.briefSettings.readCalendar = {
    calendarReads += 1
    if calendarReads == 1 { return ["status": "denied"] }
    return ["status": "ready", "events": [["title": "Sample appointment", "start": now, "allDay": false]]]
  }
  func control(_ label: String) -> String {
    "Array.from(document.querySelectorAll('.settings-form button')).find(b => b.textContent === '\(label)')"
  }
  await click(control("Open Brief"), 11)
  guard await waitJS(web, "return !!document.querySelector('.brief-page') && !!\(control("Show calendar"))") else {
    return check("brief: opens a dedicated tab", false, "\(String(describing: c.marginPage)) \(c.asks.suffix(3))")
  }
  check("brief: opening the page requests neither Calendar nor a morning run", c.marginPage == "brief" && calendarReads == 0 && calls == 5)
  let activity = shell.briefSettings.activity
  let archive = root.appendingPathComponent("memory/activity.json")
  activity.start(file: archive, spaces: [space])
  let sample = "The fruit stall opens on Thursday."
  activity.save(space: space, title: "Sample editor", text: sample, at: now)
  activity.save(space: "other", title: "Elsewhere", text: "Other space only", at: now)
  shell.briefSettings.morning.publish(shell)
  check("brief: only this space’s saved summary reaches the page",
        await waitJS(web, "return document.body.innerText.includes('The fruit stall opens') && !document.body.innerText.includes('Other space only')"))
  check("brief: saved text stays out of the push history", !c.pushed.contains { $0.contains(sample) })
  await click(control("Include app activity"), 20)
  check("brief: app recording needs a separate press", await waitJS(web, "return !!\(control("Stop and clear app activity"))"))
  activity.record(space: space, bundle: "test.example", name: "Example Editor", at: now)
  shell.briefSettings.morning.publish(shell)
  check("brief: app names are shown without a model run", await waitJS(web, "return document.body.innerText.includes('Example Editor')") && calls == 5)
  // The switches (Settings › Smart Intelligence), each kept as Settings keeps it.
  func setting(_ key: String, _ on: Bool) { _ = made.source.perform("updateSettings", ["patch": [key: on]]) }
  setting("smartApps", false)
  check("brief: App activity switched off takes its names out of the page",
        await waitJS(web, "return !document.body.innerText.includes('Example Editor') && document.body.innerText.includes('The fruit stall opens')"))
  setting("smartApps", true)
  check("brief: ...and on again they're back", await waitJS(web, "return document.body.innerText.includes('Example Editor')"))
  setting("smartIntelligence", false)
  shell.briefAsked("brief.ai.set", ["tier": "small", "backend": "codex"], window: c.id)
  check("brief: the master switch off leaves a line on the open page and asks for nothing",
        await waitJS(web, "return document.body.innerText.includes('Smart Intelligence is off') && !document.body.innerText.includes('The fruit stall opens') && !\(control("Show calendar"))")
        && (BriefAI(root: root).call(["type": "settings"])["small"] as? JSONObject)?["backend"] as? String == "local" && calls == 5)
  setting("smartIntelligence", true)
  check("brief: ...and on again the page is as it was", await waitJS(web, "return document.body.innerText.includes('The fruit stall opens') && !!\(control("Show calendar"))"))
  await click(control("Remember for 7 days"), 23)
  check("brief: the current space can opt into persistence",
        await waitJS(web, "return !!\(control("Keep only until quit"))") && FileManager.default.fileExists(atPath: archive.path))
  await click(control("Keep only until quit"), 24)
  check("brief: opting out immediately removes the disk copy",
        await waitJS(web, "return !!\(control("Remember for 7 days"))") && !FileManager.default.fileExists(atPath: archive.path))
  await click(control("Stop and clear app activity"), 21)
  check("brief: stopping clears the apps and keeps explicitly added summaries",
        await waitJS(web, "return !document.body.innerText.includes('Example Editor') && document.body.innerText.includes('The fruit stall opens')"))
  await click(control("Clear saved summaries"), 22)
  check("brief: saved summaries can be removed", await waitJS(web, "return !document.body.innerText.includes('The fruit stall opens')"))
  await click(control("Show calendar"), 12)
  check("brief: calendar denial leaves the page usable", await waitJS(web, "return document.body.innerText.includes('Privacy & Security')"))
  await click(control("Show calendar"), 13)
  check("brief: upcoming calendar events appear only on request", await waitJS(web, "return document.body.innerText.includes('Sample appointment')") && calendarReads == 2)
  await click(control("Hide calendar"), 14)
  check("brief: hide removes event data", await waitJS(web, "return !document.body.innerText.includes('Sample appointment')"))
  let noon = Calendar.current.date(bySettingHour: 12, minute: 0, second: 0, of: Date().addingTimeInterval(86400))!
  shell.library.now = { noon.timeIntervalSince1970 * 1000 }
  defer { shell.library.now = clock }
  shell.briefSettings.morning.battery = { 0.1 }
  await click(control("Enable morning updates"), 15)
  check("brief: low battery postpones automatic generation", await waitJS(web, "return !!\(control("Turn off morning updates")) && !document.body.innerText.includes('Last automatic update')"))
  shell.briefSettings.morning.battery = { nil }
  shell.briefSettings.morning.tick(shell)
  check("brief: an eligible morning produces the local recap", await waitJS(web, "return document.body.innerText.includes('Last automatic update') && document.body.innerText.includes('2 recent pages')"))
  setting("smartLocal", false)
  let gone = await waitJS(web, "return !document.body.innerText.includes('Morning updates') && !document.body.innerText.includes('2 recent pages')")
  let shown = await js(web, "return document.body.innerText") as? String ?? ""
  check("brief: morning updates stop with the local Brief they write", gone && !shell.briefSettings.morning.waits && !shell.smartEnabled("smartMorning"),
        "gone \(gone) waits \(shell.briefSettings.morning.waits) on \(shell.smartEnabled("smartMorning")) \(shown)")
  setting("smartLocal", true)
  let there = await waitJS(web, "return !!\(control("Turn off morning updates"))")
  check("brief: ...and go on by themselves with it, the page asking for nothing", there && shell.briefSettings.morning.waits)
  shell.briefSettings.morning.tick(shell)
  check("brief: ...the next one written", await waitJS(web, "return document.body.innerText.includes('Last automatic update')"))
  await click(control("Turn off morning updates"), 16)
  check("brief: disabling automatic runs clears the cached result", await waitJS(web, "return !!\(control("Enable morning updates")) && !document.body.innerText.includes('2 recent pages')") && calendarReads == 2)
}
