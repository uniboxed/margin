// What in macOS keeps an item from being shown, put right from its page card (margin-core session/failed.rs): the place it's
// turned on opened as the card's button is pressed, and looked at while the card is up, so the item comes by itself once it's
// on. Margin's own permission (Accessibility; from macOS 27.3 it's under System & App Protection Override, which has no link of
// its own to open: decisions/2026-12-17-accessibility-prompt-27-3.md), and its extension in Safari.

import AppKit
import SafariServices

final class CardFixes {
    private let over: (JSONObject) -> Void, safari: () async -> Void
    private var up: [Int: String] = [:] // what's in the way, by the Margin window whose card says it
    private var timer: Timer?

    init(over: @escaping (JSONObject) -> Void, safari: @escaping () async -> Void) { (self.over, self.safari) = (over, safari) }

    // Whether Margin's extension is on in Safari, as macOS says it (nil: not known).
    static func safariExtension(_ told: @escaping (Bool?) -> Void) {
        guard !PrivateCalls.inTests else { return told(nil) }
        SFSafariExtensionManager.getStateOfSafariExtension(withIdentifier: marginExtensionIdentifier) { state, _ in
            let on = state?.isEnabled
            DispatchQueue.main.async { MainActor.assumeIsolated { told(on) } }
        }
    }
    // Margin's own permission, by the place macOS keeps it.
    static func permission(_ why: String) -> SystemSettings? {
        SystemSettings(rawValue: why).flatMap { $0 == .accessibility || $0 == .protection ? $0 : nil }
    }

    // A window's card now: its why (nil: no card, or none this can help with), and its item's app.
    func card(_ window: Int, _ why: String?, _ app: String?) {
        up[window] = why.flatMap { Self.permission($0) != nil || $0 == "off" && app == safariIdentifier ? $0 : nil }
        if up.isEmpty {
            timer?.invalidate()
            timer = nil
        } else if timer == nil {
            timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.look() } }
        }
    }
    private func look() {
        let whys = Set(up.values)
        for why in whys.filter({ Self.permission($0) != nil }) where SafariAX.trusted { goes(["why": why]) }
        if whys.contains("off") {
            Self.safariExtension { [weak self] on in if on == true, self?.up.values.contains("off") == true { self?.goes(["why": "off", "browser": "safari"]) } }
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
        guard why == "off" else { return }
        SFSafariApplication.showPreferencesForExtension(withIdentifier: marginExtensionIdentifier) { error in
            let failed = error != nil
            DispatchQueue.main.async { MainActor.assumeIsolated {
                if failed { Diagnostics.note("page card: Safari didn't open its Extensions settings") }
                Task { await self.safari() }
            } }
        }
    }
}
