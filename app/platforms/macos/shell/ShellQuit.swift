// Margin's quit, asked first (QuitPrompt.swift; asked 2026-11-17 for Margin as the app, after the prompt it had over a
// browser's window, 2026-11-07).
//
// ⌘Q (or ⌥⌘Q) while Margin's window or an app Margin hosts is in front is Margin's first (the shortcuts' quit guard,
// held by Shell.updateHostedKeys under ShortcutSet.guardsQuit): without it, the key in a hosted Safari quit Safari
// alone and left Margin with an item that had no page. Margin's own prompt comes up instead, centred on Margin's
// window, above whatever is hosted there:
//   Quit (Return, or ⌘Q again): Margin quits as it always does (Options.quit: the app's terminate, which comes back to
//     Shell.stop: every hosted app given back at once, DECISIONS.md "Margin's quit gives every host back at once").
//   Cancel (Escape, its button, a click in a window of Margin's): nothing happens; the keys are back where they were (the
//     hosted app never stopped being the active app: the prompt takes the keys without activating Margin). Taken down the
//     same when something else takes the keys or the front (a click in another app, a swipe to another Space, another
//     app in front: QuitChoice `left`), but then nothing is given back: the hosted app activated would bring Margin's
//     Space back over the one the person went to (2026-11-25, a swipe with the prompt up came back to Margin).
//   Always quit: quits, and stops asking (Settings › Apps, "Ask before quitting with ⌘Q" off; the app's defaults'
//     `MarginAskBeforeQuit` NO too, the key it had before it was a setting).
// With asking off, a hosted app's ⌘Q still quits Margin. In Margin itself its menu handles the key.
// To ask again: Settings › Apps, "Ask before quitting with ⌘Q".
// A quit that isn't the person's key (the Dock's Quit, the menu item clicked, a new build, logging out) never asks.
//
// The apps (asked 2026-12-18: "give them a list of apps that will be quit … they can unselect/select apps"): with apps
// hosted, the prompt lists them by name, each with a box. An app Margin opened starts checked (quit with Margin) unless
// Settings › Apps "When Margin quits" says to keep them open; one the person opened themselves starts unchecked (given
// back as it was). An unchecked app Margin opened is handed over to the person: its window back on the Desktop, its Dock
// icon given back, never asked to quit; a checked one the person opened is asked to quit. Always quit also leaves the
// setting as the boxes of the apps Margin opened say (all checked: quit, none: keep open; core/session/quit.rs). A quit
// that doesn't ask does what the setting says (`QuitPlan.unasked`). Never a tab's title or address: those are counted.

import AppKit

// What Margin's quit closes, counted: web items with a page (their browser windows are closed, the items stay in their
// spaces), apps Margin started (quit), and apps the person had open themselves that Margin hosts (given back as they
// were, left open).
struct QuitSummary: Equatable {
    var tabs = 0
    var apps = 0
    var kept = 0

    // The prompt's words (the core's, core/session/quit.rs).
    var note: String {
        SessionRules.call(["rule": "quitNote", "tabs": tabs, "apps": apps, "kept": kept])["note"] as? String ?? ""
    }
}

// What Margin's quit does with the apps it hosts: those Margin started kept open (handed over to the person, never asked
// to quit) and those the person opened asked to quit (HostEngine.quitAll). Empty: as Margin always did.
struct QuitPlan: Equatable {
    var keeping: Set<pid_t> = []
    var alsoQuitting: [HostApp] = []

    init() {}
    // From the prompt's boxes: an unchecked app Margin opened kept, a checked one of the person's quit.
    init(rows: [QuitAppRow]) {
        keeping = Set(rows.filter { $0.byMargin && !$0.checked }.map(\.app.pid))
        alsoQuitting = rows.filter { !$0.byMargin && $0.checked }.map(\.app)
    }
    // A quit that doesn't ask: the boxes as they'd start (`QuitAppRow.checkedAtFirst`, the setting's).
    static func unasked(_ apps: [HostEngine.QuitApp], setting: String) -> QuitPlan {
        QuitPlan(rows: apps.map { QuitAppRow($0, name: "", setting: setting) })
    }
}

// One app in the prompt's list: which launch it is, its name and icon, whether Margin opened it, and its box.
struct QuitAppRow {
    let app: HostApp
    let name: String
    let icon: NSImage?
    let byMargin: Bool
    var checked: Bool

    init(app: HostApp, name: String, icon: NSImage? = nil, byMargin: Bool, checked: Bool) {
        self.app = app
        self.name = name
        self.icon = icon
        self.byMargin = byMargin
        self.checked = checked
    }
    init(_ entry: HostEngine.QuitApp, name: String, icon: NSImage? = nil, setting: String) {
        self.init(app: entry.app, name: name, icon: icon, byMargin: entry.byMargin, checked: Self.checkedAtFirst(byMargin: entry.byMargin, setting: setting))
    }

    // A row standing for none in particular (the footer's longest words, measured).
    static func placeholder(checked: Bool) -> QuitAppRow {
        QuitAppRow(app: HostApp(pid: 0, bundleId: "", launchedAt: nil), name: "", byMargin: true, checked: checked)
    }

    // Whether its box starts checked (the core's: core/session/quit.rs `checked_at_first`).
    static func checkedAtFirst(byMargin: Bool, setting: String) -> Bool {
        SessionRules.call(["rule": "quitAppChecked", "setting": setting, "byMargin": byMargin])["checked"] as? Bool ?? byMargin
    }
    // The words above and under the list, as the boxes are now (the core's `tabs_note`, `list_footer`).
    static func words(tabs: Int, rows: [QuitAppRow]) -> (note: String, footer: String) {
        let quitting = rows.filter(\.checked).count
        let w = SessionRules.call(["rule": "quitListWords", "tabs": tabs, "quitting": quitting, "staying": rows.count - quitting])
        return (w["note"] as? String ?? "", w["footer"] as? String ?? "")
    }
    // What Always quit leaves Settings' "When Margin quits" at: nil, unchanged (the core's `remembered`).
    static func remembered(_ rows: [QuitAppRow]) -> String? {
        SessionRules.call(["rule": "quitRemembered", "checked": rows.filter(\.byMargin).map(\.checked)])["setting"] as? String
    }
}

extension Shell {
    static let askBeforeQuitKey = "MarginAskBeforeQuit"
    static let askBeforeQuitSetting = "askBeforeQuit"
    static let appsAtQuitSetting = "appsAtQuit"

    // Margin's own settings as they're drawn (the library's, else the app's defaults' copy of them).
    private var ownSettings: JSONObject { hostedSettings?.drawnSettings ?? SettingsKeeper.appDefaults.read() }

    // Settings › Apps, "Ask before quitting with ⌘Q": the setting, else what the app's defaults kept before it was one
    // (`MarginAskBeforeQuit`, `options.asksBeforeQuit`), else on.
    var asksBeforeQuit: Bool {
        if let on = ownSettings[Self.askBeforeQuitSetting] as? Bool { return on }
        return options.asksBeforeQuit()
    }

    func setAskBeforeQuit(_ on: Bool) {
        options.setAskBeforeQuit(on)
        hostedSettings?.perform("updateSettings", ["patch": [Self.askBeforeQuitSetting: on]])
    }

    // Settings › Apps, "When Margin quits": "quit" or "keep" (the apps Margin opened).
    var appsAtQuit: String { ownSettings[Self.appsAtQuitSetting] as? String == "keep" ? "keep" : "quit" }

    // The apps hosted now, for the prompt's list: by name (a running app's own, else its bundle's), A to Z.
    func quitRows() -> [QuitAppRow] {
        let setting = appsAtQuit
        return (host?.quitApps() ?? []).map { entry in
            let running = options.harness ? nil : NSRunningApplication(processIdentifier: entry.app.pid)
            let url = running?.bundleURL ?? NSWorkspace.shared.urlForApplication(withBundleIdentifier: entry.app.bundleId)
            let name = running?.localizedName ?? url.map { FileManager.default.displayName(atPath: $0.path).replacingOccurrences(of: ".app", with: "") } ?? entry.app.bundleId
            let icon = running?.icon ?? url.map { NSWorkspace.shared.icon(forFile: $0.path) }
            return QuitAppRow(entry, name: name, icon: icon, setting: setting)
        }.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }

    // A second ⌘Q can confirm the prompt inside CarbonHotKeys' main-queue callback.
    // Let it return before AppKit waits for Shell.stop. Both host cleanup and its timeout need that queue.
    static func requestTermination() {
        RunLoop.main.perform { NSApp.terminate(nil) }
    }

    // What's hosted now, counted for the prompt.
    func quitSummary() -> QuitSummary {
        var summary = QuitSummary()
        summary.tabs = hosted?.open.values.filter { $0.profile != nil }.count ?? 0
        for h in host?.hosts.values.map({ $0 }) ?? [] {
            guard case .app = h.target else { continue }
            if h.personApp { summary.kept += 1 } else { summary.apps += 1 }
        }
        return summary
    }

    // ⌘Q or ⌥⌘Q, taken by the quit guard. With the prompt up: Quit (the key again). Else the prompt, over the Margin
    // window that hosts (else the one in front); with none to centre it on, or asking turned off since the guard was
    // last set, the quit itself.
    func quitKey() {
        if let prompt = quitPrompt { return prompt.choose(.quit) }
        guard !hostQuitting, quitsAsked == 0 else { return }
        let windows = marginWindows
        let over = hosted?.hostingWindow.flatMap { id in windows?.controllers.first { $0.id == id } } ?? windows?.front
        guard asksBeforeQuit, let over else { return quitNow("asked by its key, nothing to ask over") }
        let summary = quitSummary()
        let rows = quitRows()
        // (No app hosted: the counts' note alone, as before. Apps hosted: the tabs' note and the list.)
        let prompt = QuitPrompt(note: rows.isEmpty ? summary.note : QuitAppRow.words(tabs: summary.tabs, rows: rows).note, tabs: summary.tabs, apps: rows, harness: options.harness)
        quitPrompt = prompt
        // (The window of Margin's that had the keys, if Margin is the active app: it has them again after a Cancel.)
        let hadKeys = options.harness ? nil : NSApp.keyWindow
        Diagnostics.note("⌘Q with Margin or an app it hosts in front: Margin's quit prompt (\(summary.tabs) tab(s), \(summary.apps) app(s) Margin started, \(summary.kept) of the person's; \(rows.filter(\.checked).count) of \(rows.count) listed checked)")
        prompt.onChoice = { [weak self, weak prompt] choice in
            guard let self else { return }
            self.quitPrompt = nil
            let chosen = prompt?.apps ?? rows
            if choice == .quit || choice == .always {
                self.quitPlan = QuitPlan(rows: chosen)
                if !chosen.isEmpty {
                    Diagnostics.note("quit prompt: \(chosen.filter(\.checked).count) of \(chosen.count) apps checked: kept open \(chosen.filter { $0.byMargin && !$0.checked }.map(\.app.bundleId)), the person's quit \(chosen.filter { !$0.byMargin && $0.checked }.map(\.app.bundleId))")
                }
            }
            self.quitChoices.append(choice)
            if self.quitChoices.count > 20 { self.quitChoices.removeFirst(self.quitChoices.count - 20) }
            Diagnostics.note("quit prompt: \(choice == .cancel ? "cancelled" : choice == .left ? "cancelled, the keys or the front taken by something else: nothing given back" : choice == .always ? "always quit" : "quit")")
            switch choice {
            case .cancel:
                if !self.options.harness, NSApp.isActive, let hadKeys, hadKeys.isVisible { hadKeys.makeKey() }
                // (Margin not the active app: the prompt had the keys without it, so they go back to the app shown.)
                if !self.options.harness, !NSApp.isActive { self.keysBackToShown("the quit prompt cancelled") }
            case .left:
                break // (whatever took the keys or the front has them)
            case .always:
                self.setAskBeforeQuit(false)
                if let setting = QuitAppRow.remembered(chosen), setting != self.appsAtQuit {
                    self.hostedSettings?.perform("updateSettings", ["patch": [Self.appsAtQuitSetting: setting]])
                    Diagnostics.note("quit prompt: Always quit: the apps Margin opens \(setting == "keep" ? "kept open" : "quit") at its quit from now (Settings › Apps)")
                }
                self.quitNow("always quit")
            case .quit:
                self.quitNow("quit")
            }
        }
        prompt.show(over: over.contentFrame)
    }

    // Margin's quit, asked of the app: the guard let go first, for good (a ⌘Q while it quits is the front app's).
    func quitNow(_ why: String) {
        shortcuts.setQuitGuard(active: false)
        shortcuts.setAppKeyGuard(active: false)
        shortcuts.setSafariKeyGuard(active: false)
        quitsAsked += 1
        Diagnostics.note("Margin quits (\(why))")
        options.quit()
    }

    // What the quit does with the apps: the prompt's choice, else Settings' "When Margin quits".
    func quitPlanNow() -> QuitPlan {
        if let quitPlan { return quitPlan }
        return QuitPlan.unasked(host?.quitApps() ?? [], setting: appsAtQuit)
    }

    // The prompt taken down with no choice made (Margin quits some other way while it's up).
    func dismissQuitPrompt() {
        guard let prompt = quitPrompt else { return }
        quitPrompt = nil
        prompt.onChoice = nil
        prompt.dismiss()
    }
}
