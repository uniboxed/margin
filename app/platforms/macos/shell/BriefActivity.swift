import Foundation

// Session-only. Keep the last time Margin showed an app, never the contents of its windows.
// A summary is independent of the activity switch and requires a separate native Save press.
final class BriefActivity {
    private struct App {
        let space: String
        let bundle: String
        let name: String
        let at: Double
    }
    private struct Summary {
        let space: String
        let title: String
        let text: String
        let at: Double
    }
    private var enabled = Set<String>()
    private var apps: [App] = []
    private var summaries: [Summary] = []
    private var pending: Task<Void, Never>?
    private var last: String?

    func change(_ action: String, space: String) {
        switch action {
        case "enable":
            enabled.insert(space)
        case "disable":
            enabled.remove(space)
            apps.removeAll { $0.space == space }
            last = nil
        case "clear":
            summaries.removeAll { $0.space == space }
        default: return
        }
    }

    func forgetMissingSpaces(_ spaces: Set<String>) {
        enabled.formIntersection(spaces)
        apps.removeAll { !spaces.contains($0.space) }
        summaries.removeAll { !spaces.contains($0.space) }
    }

    func stop() {
        pending?.cancel()
        pending = nil
        last = nil
        forgetMissingSpaces([])
    }

    func record(space: String, bundle: String, name: String, at: Double) {
        guard enabled.contains(space), !bundle.isEmpty, !name.isEmpty, at.isFinite else { return }
        apps.removeAll { $0.space == space && $0.bundle == bundle }
        apps.insert(App(space: space, bundle: bundle, name: String(name.prefix(100)), at: at), at: 0)
        if apps.count > 128 { apps.removeLast() }
    }

    func save(space: String, title: String, text: String, at: Double) {
        guard !text.isEmpty, text.utf16.count <= 400, at.isFinite else { return }
        let title = String(title.prefix(100))
        summaries.removeAll { $0.space == space && $0.title == title && $0.text == text }
        summaries.insert(Summary(space: space, title: title, text: text, at: at), at: 0)
        var count = 0
        summaries.removeAll { row in
            guard row.space == space else { return false }
            count += 1
            return count > 8
        }
        if summaries.count > 32 { summaries.removeLast() }
    }

    func snapshot(space: String) -> JSONObject {
        let recent: [JSONObject] = apps.lazy.filter { $0.space == space }.prefix(8).map {
            ["name": $0.name, "at": $0.at]
        }
        let saved: [JSONObject] = summaries.filter { $0.space == space }.map {
            ["title": $0.title, "text": $0.text, "at": $0.at]
        }
        return ["enabled": enabled.contains(space), "apps": recent, "summaries": saved]
    }

    // Coalesce host events outside the session's core callback. No polling, background
    // Accessibility reads, or model requests. Ignore transient switches and failed shows.
    func changed(_ shell: Shell) {
        guard !enabled.isEmpty, pending == nil else { return }
        pending = Task { [weak self, weak shell] in
            guard !Task.isCancelled, let self else { return }
            pending = nil
            guard let shell, let session = shell.hosted, let window = session.hostingWindow,
                  let item = session.shown[window],
                  let controller = shell.marginWindows?.controllers.first(where: { $0.id == window }),
                  controller.pageState == .shown else { last = nil; return }
            guard last != item else { return }
            guard let source = shell.chatSource(controller), source.profile == nil,
                  let bundle = source.appBundle, enabled.contains(source.space) else { last = nil; return }
            last = item
            record(space: source.space, bundle: bundle, name: source.title, at: shell.library.now())
            shell.briefSettings.morning.publish(shell)
        }
    }
}
