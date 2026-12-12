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
  options.hostSystem = GlueHostWorld()
  options.appCatalog.folders = []
  options.appCatalog.spotlight = false
  options.appCatalog.icons = AppIconCache(folder: root.appendingPathComponent("icons"))
  let link = SocketLink(dispatch: FakeDispatch(), safariSince: { nil }, wake: Notification.Name("com.unibox.margin.test.brief.\(ProcessInfo.processInfo.processIdentifier)"))
  let shell = Shell(link: link, apps: ScriptedApps(), hotKeys: FakeKeys(), options: options)
  let live = env["MARGIN_BRIEF_AI_LIVE"]?.split(separator: ",").contains("on-device") == true
  var calls = 0
  var localURL: String?
  let ai = BriefAI(root: root) { call in
    calls += 1
    if let localURL, (call["request"] as? JSONObject)?["url"] as? String == localURL {
      return await BriefRunner.perform(call)
    }
    guard call["kind"] as? String == "on-device" else { return ["kind": "failed", "why": "other"] }
    if calls == 1 { return ["kind": "on-device", "text": #"{"ok":false,"word":"ready"}"#] }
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
  _ = made.source.perform("openLauncher", ["windowId": c.id, "settings": true])
  let category = #"document.querySelector('.settings-category[data-category="brief"]')"#
  guard await waitJS(web, "return !!\(category)") else { return check("brief: Settings offers Brief", false) }
  // Theme actions require a real press. Deliver it to the off-screen panel, as in hostedScenario.
  func click(_ selector: String, _ number: Int) async {
    let box = await js(web, "const r = (\(selector)).getBoundingClientRect(); return [r.x, r.y, r.width, r.height]")
    guard let r = rect(box) else { return check("brief: a button to press", false, selector) }
    press(c.panel, at: CGPoint(x: r.midX, y: r.midY), number: number)
  }
  await click(category, 1)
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
}
