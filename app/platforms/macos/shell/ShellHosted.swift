// Margin's own window in the shell (MarginWindow.swift, MarginWindowController.swift; docs/MARGIN-APP.md phase 2).
//
// The windows draw the library (LibraryWindowSource, HostedSession.swift, made in ShellHostedGlue.swift).
// DataSetWindowSource gives the settings and site icons each draw of the library's takes (`drawnText`, their text kept
// between their changes): one browser profile's lasting data set (DataSync.swift, read only), with the settings changed
// in Margin's window over it. A setting changed (the sidebar kept open) is kept here, and across launches in the app's defaults
// (`SettingsKeeper`), as a theme's setting changed (the sidebar's width, dragged: `ThemeSettingsKeeper`), until the
// app's own store has settings; nothing else is written anywhere.

import AppKit

// Where the theme settings changed in Margin's window last: read once as the source is made, written at each change.
// The app's: its defaults (`MarginWindowThemeSettings`: { theme id: { setting: a number, a string or a switch } }); a
// test's or the harness's: none (in memory only).
struct ThemeSettingsKeeper {
    var read: () -> [String: JSONObject]
    var write: ([String: JSONObject]) -> Void

    static let key = "MarginWindowThemeSettings"
    static let appDefaults = ThemeSettingsKeeper(
        read: { clean(UserDefaults.standard.dictionary(forKey: key) ?? [:]) },
        write: { UserDefaults.standard.set(clean($0), forKey: key) })

    // Only what a theme's settings are, within their limits: the core's (session/window_source.rs `clean_theme_settings`).
    static func clean(_ raw: [String: Any]) -> [String: JSONObject] {
        (SessionRules.call(["rule": "cleanThemeSettings", "raw": raw])["themes"] as? [String: JSONObject]) ?? [:]
    }
}

// Margin's settings changed in Margin's window (updateSettings), kept across launches: the app's defaults
// (`MarginWindowSettings`: { setting: a number, a string, a switch or a list of strings }); a test's or the harness's: none.
// Until the app's own store has settings. Only Margin's own keys (no `themes`: each theme's are ThemeSettingsKeeper's).
struct SettingsKeeper {
    var read: () -> JSONObject
    var write: (JSONObject) -> Void

    static let key = "MarginWindowSettings"
    static let appDefaults = SettingsKeeper(
        read: { clean(UserDefaults.standard.dictionary(forKey: key) ?? [:]) },
        write: { UserDefaults.standard.set(clean($0), forKey: key) })

    // The settings as they're kept, within their limits: the core's (session/window_source.rs `clean_settings`).
    static func clean(_ raw: [String: Any]) -> JSONObject {
        (SessionRules.call(["rule": "cleanSettings", "raw": raw])["settings"] as? JSONObject) ?? [:]
    }
}

// Margin as macOS's default browser (docs/LINK-ROUTING.md): read as macOS says it (the app that opens an https address),
// set through NSWorkspace (macOS asks the person to confirm), Safari made the default again when it's turned off. Margin's
// settings carry it as `defaultBrowser`, read from macOS each time, never kept.
struct LinkBrowser {
    var read: () -> Bool?
    var set: (_ on: Bool, _ done: @escaping @MainActor () -> Void) -> Void

    static let safari = "com.apple.Safari"
    static let system = LinkBrowser(
        read: {
            guard let probe = URL(string: "https://example.com/"), let app = NSWorkspace.shared.urlForApplication(toOpen: probe) else { return nil }
            return Bundle(url: app)?.bundleIdentifier == Bundle.main.bundleIdentifier
        },
        set: { on, done in
            let finish: @Sendable () -> Void = { DispatchQueue.main.async { MainActor.assumeIsolated { done() } } }
            guard let app = on ? Bundle.main.bundleURL : NSWorkspace.shared.urlForApplication(withBundleIdentifier: safari) else { return finish() }
            let name = on ? "Margin" : "Safari"
            // (macOS's own question, once: the http scheme's change makes it the web browser, https with it; https asked
            // only when it didn't follow.)
            NSWorkspace.shared.setDefaultApplication(at: app, toOpenURLsWithScheme: "http") { error in
                if let error { Diagnostics.note("default browser: \(name) not made the default (\(error.localizedDescription))") }
                let https = URL(string: "https://example.com/").flatMap { NSWorkspace.shared.urlForApplication(toOpen: $0) }
                guard error == nil, https?.standardizedFileURL != app.standardizedFileURL else { return finish() }
                NSWorkspace.shared.setDefaultApplication(at: app, toOpenURLsWithScheme: "https") { _ in finish() }
            }
        })
}

final class DataSetWindowSource {
    let data: DataSync
    // The profile whose settings are drawn (asked again at every draw: a copy linking can change it).
    let pick: () -> DataProfile?
    var onChange: (() -> Void)?
    // The keys Margin holds may have changed (a setting changed here, or the picked set's settings): the shell's
    // (ShellHostedGlue.swift `hostedKeysChanged`), which holds `keyBindings` again at once.
    var onKeys: (() -> Void)?
    // Settings changed in the UI (updateSettings), and each theme's (updateThemeSettings), over the set's.
    private(set) var settings: JSONObject = [:]
    private(set) var themeSettings: [String: JSONObject] = [:]
    // The theme chosen in Margin's own Settings (nil: none chosen there: the profile's set says).
    var chosenTheme: String? { settings["theme"] as? String }

    private let keeper: ThemeSettingsKeeper?
    private let settingsKeeper: SettingsKeeper?
    // Margin as macOS's default browser (nil: not said, a test's): read again when Margin comes in front (it may have
    // been changed in System Settings) and once a change asked here is over.
    var defaultBrowser: LinkBrowser? {
        didSet {
            readDefaultBrowser()
            if defaultBrowser != nil, active == nil {
                active = NotificationCenter.default.addObserver(forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
                    MainActor.assumeIsolated { self?.readDefaultBrowser() }
                }
            }
        }
    }
    private var isDefaultBrowser: Bool?
    private var active: NSObjectProtocol?
    private func readDefaultBrowser() {
        let now = defaultBrowser?.read()
        guard now != isDefaultBrowser else { return }
        isDefaultBrowser = now
        edits += 1
        onChange?()
    }

    init(data: DataSync, pick: @escaping () -> DataProfile?, keeper: ThemeSettingsKeeper? = nil, settingsKeeper: SettingsKeeper? = nil) {
        self.data = data
        self.pick = pick
        self.keeper = keeper
        self.settingsKeeper = settingsKeeper
        themeSettings = keeper?.read() ?? [:]
        settings = settingsKeeper?.read() ?? [:]
        // (After the shell's own: a set changed on disk is drawn again.)
        let before = data.onChange
        data.onChange = { [weak self] p, collections in
            before?(p, collections)
            guard let self, p == self.pick() else { return }
            self.onChange?()
            if collections.contains("settings") { self.onKeys?() }
        }
    }

    // What each draw of the library's takes of the profile: its settings with each theme's own under `themes` and what
    // was changed in the UI over them, and its site icons.
    func settingsAndIcons() -> (settings: JSONObject, icons: JSONObject) { settingsAndIcons(pick()) }
    private func settingsAndIcons(_ p: DataProfile?) -> (settings: JSONObject, icons: JSONObject) {
        (drawnSettings(p), p.map { data.values("siteIcons", of: $0) } ?? [:])
    }

    // The same as each draw's text (`"settings":…,"favicons":…`, which the core splices into the library's state:
    // LibraryWindowSource), made again only when what it reads may have changed: the data set (any call of the data's
    // but a read, `DataSync.changes`, written yet or not), a setting changed here, or another profile picked.
    func drawnText() -> String {
        let p = pick()
        if let kept = drawn, kept.profile == p, kept.changes == data.changes, kept.edits == edits { return kept.text }
        let s = settingsAndIcons(p)
        let text = #""settings":"# + (jsonString(s.settings) ?? "{}") + #","favicons":"# + (jsonString(s.icons) ?? "{}")
        drawn = (p, data.changes, edits, text)
        textsMade += 1
        return text
    }
    private var drawn: (profile: DataProfile?, changes: Int, edits: Int, text: String)?
    private var edits = 0 // the settings changed here (`perform`)
    private(set) var textsMade = 0 // (the tests')
    // (The settings alone: a UI request's, a search's engine and the favorites' scope.)
    var drawnSettings: JSONObject { drawnSettings(pick()) }

    // The keys Margin holds, from these settings (the ones Settings shows and edits; the core's `settings_bindings`:
    // a key changed in Margin's Settings, an app key turned off, the defaults under them), made again only when what
    // they're read from may have changed, as `drawnText`.
    var keyBindings: [Combo: AppCommand] {
        let p = pick()
        if let kept = keys, kept.profile == p, kept.changes == data.changes, kept.edits == edits { return kept.bindings }
        let bindings = ShortcutSet.bindings(settings: drawnSettings(p))
        keys = (p, data.changes, edits, bindings)
        return bindings
    }
    private var keys: (profile: DataProfile?, changes: Int, edits: Int, bindings: [Combo: AppCommand])?
    private func drawnSettings(_ p: DataProfile?) -> JSONObject {
        let set: JSONObject = p.map { data.values("settings", of: $0) } ?? [:]
        let themes: JSONObject = p.map { data.values("themeSettings", of: $0) } ?? [:]
        var out = overlaid(set: set, themes: themes)
        // (As macOS says it now, whatever a set says.)
        out["defaultBrowser"] = isDefaultBrowser
        return out
    }
    // The settings changed in the UI over the set's (each theme's over its own).
    // (The core's: session/window_source.rs `drawn_settings`.)
    private func overlaid(set: JSONObject, themes: JSONObject) -> JSONObject {
        let r = SessionRules.call(["rule": "drawnSettings", "set": set, "setThemes": themes, "ui": settings, "uiThemes": themeSettings])
        return r["settings"] as? JSONObject ?? set
    }

    // A settings request of the UI's (the core's `settings` route: core/session/ui.rs), kept and drawn again.
    @discardableResult func perform(_ type: String, _ payload: JSONObject) -> JSONObject? {
        if type == "updateSettings", var patch = payload["patch"] as? JSONObject, !patch.isEmpty {
            // (Margin as the default browser: macOS's own setting, changed through macOS, never kept here.)
            if let on = patch.removeValue(forKey: "defaultBrowser") as? Bool, let defaultBrowser {
                Diagnostics.note("default browser: \(on ? "Margin" : "Safari") asked to be macOS's default browser")
                defaultBrowser.set(on) { [weak self] in self?.readDefaultBrowser() }
            }
            guard !patch.isEmpty else { return nil }
            // (Over what was changed before, within the limits: the core's `update_settings`.)
            settings = SessionRules.call(["rule": "updateSettings", "ui": settings, "patch": patch])["ui"] as? JSONObject ?? settings
            edits += 1
            settingsKeeper?.write(settings)
            onChange?()
            onKeys?()
            return nil
        }
        if type == "updateThemeSettings", let theme = payload["themeId"] as? String, let patch = payload["patch"] as? JSONObject, !patch.isEmpty {
            // (The core's `update_theme_settings`.)
            let next = SessionRules.call(["rule": "updateThemeSettings", "uiThemes": themeSettings, "theme": theme, "patch": patch])["uiThemes"]
            themeSettings = next as? [String: JSONObject] ?? themeSettings
            edits += 1
            keeper?.write(themeSettings)
            onChange?()
            return nil
        }
        return nil
    }
}

extension Shell {
    // The profile Margin's window shows: a linked copy's (the first, by its key), else one of the browser Margin
    // was last linked with, else any; only one with spaces in its set. Nil: none (Personal, empty).
    func hostedProfile() -> DataProfile? {
        // (The choice is the core's: session/window_source.rs `hosted_profile`.)
        let sets: [JSONObject] = data.profiles().map { ["browser": $0.browser, "profile": $0.profile, "hasSpaces": !data.values("spaces", of: $0).isEmpty] }
        let linked: [JSONObject] = links.values.filter { $0.connection.isUp }.map { ["browser": $0.connection.hello.browser, "profile": $0.connection.hello.profile] }
        let r = SessionRules.call(["rule": "hostedProfile", "sets": sets, "linked": linked, "lastBrowser": options.lastBrowser()])
        guard let p = r["profile"] as? JSONObject, let browser = p["browser"] as? String, let profile = p["profile"] as? String else { return nil }
        return DataProfile(browser: browser, profile: profile)
    }

    // The theme Margin's window draws (a package's JSON): the one its settings choose (`hostedSettings`: what was
    // chosen in Margin's own Settings, else the profile's set), an imported one or a built-in Margin carries; with none
    // chosen, a linked copy's package; nil: Arcadia, bundled with the page.
    // A window's (`spaceTheme`: the theme of the space it shows, the library's `spaceTheme(window:)`): that one first
    // (2026-11-20, Tirth: a theme per space), when Margin has that theme (an imported one removed since: the next one
    // down).
    func hostedTheme(spaceTheme own: String? = nil) -> String? {
        // (The choice is the core's: session/window_source.rs `hosted_theme`; its package read here.)
        let message = { (id: String) in self.userThemes.store.message(id) ?? self.builtinThemes.message(id) }
        let chosen = hostedSettings?.chosenTheme
        let profile = hostedProfile().flatMap { data.values("settings", of: $0)["theme"] as? String }
        let has = [own, chosen, profile].compactMap { $0 }.filter { message($0) != nil }
        let linked: [JSONObject] = links.map { ["key": $0.key, "sent": $0.value.theme != nil] }
        let r = SessionRules.call(["rule": "hostedTheme", "space": own ?? NSNull(), "chosen": chosen ?? NSNull(), "profile": profile ?? NSNull(), "has": has, "linked": linked])
        if let id = r["has"] as? String { return message(id) }
        if let key = r["linked"] as? String { return links[key]?.theme }
        return builtinThemes.message("arcadia")
    }

    // Margin's windows, made once.
    @discardableResult
    func makeMarginWindows(options windowOptions: MarginWindows.Options? = nil) -> MarginWindows {
        if let marginWindows { return marginWindows }
        var o = windowOptions ?? MarginWindows.Options()
        o.harness = o.harness || options.harness
        // (How Margin's window is kept in front of what it hosts: `defaults write com.unibox.margin MarginFront order`
        // for the ordering way; unset or anything else: its level, the ordering way if the window server doesn't hold it.)
        if !o.harness, windowOptions == nil, UserDefaults.standard.string(forKey: FrontMechanism.key) == FrontMechanism.order.rawValue { o.front = .order }
        let source = makeHostedSource()
        let windows = MarginWindows(pages: pages, source: source, options: o)
        windows.theme = { [weak self] _, own in self?.hostedTheme(spaceTheme: own) }
        windows.themes = { [weak self] in self?.themesListJSON ?? "[]" }
        windows.profiles = { [weak self] in self?.profilesJSON() ?? "null" }
        windows.background = { [weak self] type, payload in await self?.performBackground(type, payload) ?? ["ok": false, "error": "Pictures aren’t available here."] }
        windows.browser = options.lastBrowser()
        marginWindows = windows
        joinHosted(windows)
        followLinkedFolders() // (the themes loaded unpacked: their folders followed again)
        Diagnostics.note("Margin's window: its settings read from \(hostedProfile().map(\.key) ?? "no data set yet")")
        return windows
    }

    // Opened by hand, or again: Margin's menu bar, and its window in front (a new one if none is open).
    func showMarginWindow() {
        let windows = makeMarginWindows()
        windows.installMenu()
        windows.reopen()
    }
}
