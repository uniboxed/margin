// What in macOS keeps an item from being shown, put right from its page card (margin-core session/failed.rs): the place it's
// turned on opened as the card's button is pressed, and looked at while the card is up, so the item comes by itself once it's
// on. Margin's own permission (Accessibility; from macOS 27.3 it's under System & App Protection Override, which has no link of
// its own to open: decisions/2026-12-17-accessibility-prompt-27-3.md), and its extension in Safari. A card that only says Margin
// in Safari didn't answer (`silent`) isn't looked at: its item comes once the copy it waited for links after all.

import AppKit
import SafariServices

final class CardFixes {
    private let over: (JSONObject) -> Void, safari: (_ opens: () async -> Void) async -> Bool
    private var up: [Int: String] = [:] // what's in the way, by the Margin window whose card says it
    private var timer: Timer?
    private var waited = SafariProfiles.defaultMargin // the profile of Safari's whose copy was last waited for

    // `safari`: Margin's own Safari in front with what `opens` brings up; false: there's none, and it's the person's.
    init(over: @escaping (JSONObject) -> Void, safari: @escaping (_ opens: () async -> Void) async -> Bool) { (self.over, self.safari) = (over, safari) }

    // Whether Margin's extension is on in Safari (nil: not known). In one profile: off where Safari's own file says so, read only
    // with Full Disk Access. Else as macOS says it, in one word for all of them: turned off in the profile the pages were in and
    // on in four others, that word wasn't "off" (2026-12-31).
    static func safariExtension(in profile: String? = nil, _ told: @escaping (Bool?) -> Void) {
        guard !PrivateCalls.inTests else { return told(nil) }
        DispatchQueue.global(qos: .userInitiated).async {
            if let profile, SafariProfiles.isOff(profile) { return DispatchQueue.main.async { MainActor.assumeIsolated { told(false) } } }
            SFSafariExtensionManager.getStateOfSafariExtension(withIdentifier: marginExtensionIdentifier) { state, _ in
                let on = state?.isEnabled
                DispatchQueue.main.async { MainActor.assumeIsolated { told(on) } }
            }
        }
    }
    // (For a page whose profile's copy is waited for.)
    func reads(_ profile: String, _ told: @escaping (Bool?) -> Void) {
        waited = profile
        Self.safariExtension(in: profile, told)
    }
    // Margin's own permission, by the place macOS keeps it.
    static func permission(_ why: String) -> SystemSettings? {
        SystemSettings(rawValue: why).flatMap { $0 == .accessibility || $0 == .protection ? $0 : nil }
    }

    // A window's card now: its why (nil: no card, or none this can help with), and its item's app.
    func card(_ window: Int, _ why: String?, _ app: String?) {
        up[window] = why.flatMap { Self.permission($0) != nil || Self.safaris.contains($0) && app == safariIdentifier ? $0 : nil }
        if up.values.allSatisfy({ $0 == "silent" }) {
            timer?.invalidate()
            timer = nil
        } else if timer == nil {
            timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.look() } }
        }
    }
    private static let safaris = ["off", "silent"]
    // A copy of Margin in Safari linked: the one waited for, it can be shown now.
    func linked(_ profile: String) {
        guard profile == waited else { return }
        for why in Self.safaris where up.values.contains(why) { goes(["why": why, "browser": "safari"]) }
    }
    private func look() {
        let whys = Set(up.values)
        for why in whys.filter({ Self.permission($0) != nil }) where SafariAX.trusted { goes(["why": why]) }
        if whys.contains("off") {
            Self.safariExtension(in: waited) { [weak self] on in if on == true, self?.up.values.contains("off") == true { self?.goes(["why": "off", "browser": "safari"]) } }
        }
    }
    private func goes(_ what: JSONObject) {
        Diagnostics.note("page card: \(what["why"] ?? "") is put right: its item asked for again")
        over(what)
    }

    // The card's button.
    func fix(_ why: String) {
        Diagnostics.note("page card: \(why): its button pressed")
        guard !PrivateCalls.inTests else { return }
        if let place = Self.permission(why) { return place.open() }
        if why == "privateLimited" { return SystemSettings.screenTime.open() }
        guard Self.safaris.contains(why) else { return }
        Task { await showsSafari(Self.extensions) }
    }
    // Safari's own settings, its extensions in them, in front of Margin: in Margin's Safari, or in the person's, started if need be.
    func showsSafari(_ opens: @escaping () async -> Void) async {
        guard !PrivateCalls.inTests else { return }
        if await safari(opens) { return }
        await OpensOver.comes(safariIdentifier, opens)
    }
    // (Its answer can wait for as long as Safari starts: not waited for longer than that takes.)
    static func extensions() async {
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            var over = false
            let ends = { (failed: Bool) in
                guard !over else { return }
                over = true
                if failed { Diagnostics.note("page card: Safari didn't open its Extensions settings") }
                done.resume()
            }
            SFSafariApplication.showPreferencesForExtension(withIdentifier: marginExtensionIdentifier) { error in
                let failed = error != nil
                DispatchQueue.main.async { MainActor.assumeIsolated { ends(failed) } }
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) { MainActor.assumeIsolated { ends(false) } }
        }
    }
}
