// Margin's own icon in the Dock, chosen in Settings › Appearance › App icon (`settings.appIcon`; the skies:
// app/shared/ui/app-icons.ts, their pictures in the UI folder's `pictures/`): put there while Margin runs, at its start
// and as it's chosen. The app's file keeps Margin's own, which the Dock shows while Margin isn't running: an icon put on
// a signed app's file breaks its signature.

import AppKit

enum AppIcon {
    static let key = "appIcon"
    static let own = "dawn"

    // The picture of the one chosen; nil: Margin's own (none chosen, or one this version hasn't got).
    static func picture(_ chosen: Any?, root: URL) -> NSImage? {
        guard let id = chosen as? String, id != own, id.range(of: "^[a-z][a-z-]{0,39}$", options: .regularExpression) != nil else { return nil }
        return NSImage(contentsOf: root.appendingPathComponent("pictures/app-icon-\(id).webp"))
    }
}

extension Shell {
    // (nil gives the Dock the file's own again.)
    func showAppIcon() {
        guard !options.harness, let settings = hostedSettings?.drawnSettings else { return }
        let chosen = settings[AppIcon.key] as? String ?? AppIcon.own
        guard chosen != appIconShown else { return }
        appIconShown = chosen
        NSApplication.shared.applicationIconImage = AppIcon.picture(chosen, root: OverlayPages.appRoot)
    }
}
