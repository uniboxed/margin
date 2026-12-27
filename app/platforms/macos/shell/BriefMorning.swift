import Foundation
import IOKit.ps

// One enrolled space on this Mac. Only its id survives a restart. Keep the result in memory
// and recheck its sources before showing it again, including after history has been cleared.
final class BriefMorning {
    private let key = "briefMorningSpace"
    private var defaults: UserDefaults?
    private var space: String?
    private var timer: Timer?
    private var attempt: Double?
    private var done: Double?
    private var result: JSONObject?
    private var running = false
    private var generation = 0
    private var pages: [Int: (request: Int, space: String)] = [:]
    var waits: Bool { timer != nil } // its timer is on
    var battery: () -> Double? = { charge() }

    private static func charge() -> Double? {
        guard let info = IOPSCopyPowerSourcesInfo()?.takeRetainedValue(),
              let sources = IOPSCopyPowerSourcesList(info)?.takeRetainedValue() as? [CFTypeRef] else { return nil }
        for source in sources {
            guard let data = IOPSGetPowerSourceDescription(info, source)?.takeUnretainedValue() as? [String: Any],
                  data[kIOPSPowerSourceStateKey] as? String == kIOPSBatteryPowerValue,
                  let current = data[kIOPSCurrentCapacityKey] as? Double, let max = data[kIOPSMaxCapacityKey] as? Double, max > 0 else { continue }
            return current / max
        }
        return nil
    }

    func start(_ shell: Shell, defaults: UserDefaults) {
        self.defaults = defaults
        space = defaults.string(forKey: key)
        schedule(shell)
    }

    func stop() {
        timer?.invalidate()
        timer = nil
        generation += 1
        running = false
        attempt = nil
        done = nil
        result = nil
    }

    private func schedule(_ shell: Shell) {
        stop()
        guard space != nil, shell.smartEnabled("smartMorning") else { return }
        let timer = Timer(timeInterval: 300, repeats: true) { [weak shell] _ in
            MainActor.assumeIsolated {
                if let shell { shell.briefSettings.morning.tick(shell) }
            }
        }
        timer.tolerance = 30
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
    }

    // The kept settings changed: the timer follows its switch at once, and an open Brief page what's shown of it.
    func settingsChanged(_ shell: Shell) {
        guard space != nil || !pages.isEmpty else { return }
        if (timer != nil) != (space != nil && shell.smartEnabled("smartMorning")) { schedule(shell) }
        publish(shell)
    }

    func show(_ shell: Shell, window: Int, request: Int, current: String, enable: Bool?) {
        pages[window] = (request, current)
        if let enable, enable != (space == current) {
            space = enable ? current : nil
            defaults?.set(space, forKey: key)
            schedule(shell)
        }
        tick(shell)
        publish(shell)
    }

    func tick(_ shell: Shell) {
        guard shell.smartEnabled("smartMorning") else { return } // Morning updates off: never run on the timer.
        guard let space, !running, let controller = shell.marginWindows?.controllers.first(where: {
            shell.briefSpace($0.id) == space
        }) else { return }
        let at = shell.library.now()
        var query: JSONObject = ["type": "morning.due", "at": at,
                                 "offset": TimeZone.current.secondsFromGMT(for: Date(timeIntervalSince1970: at / 1000)) / 60]
        query["battery"] = battery()
        query["started"] = attempt
        query["done"] = done
        guard shell.briefSettings.ai.call(query)["due"] as? Bool == true else { return }
        let run = generation
        running = true
        attempt = at
        shell.briefSettings.preview(library: shell.library, window: controller.id, space: space, digest: true) { [weak shell, weak self] value in
            guard let shell, let self, generation == run else { return }
            running = false
            if let mode = value["mode"] as? String, ["local", "empty", "single", "recent", "grouped", "failed"].contains(mode) {
                result = value
                done = at
            }
            publish(shell)
        }
    }

    private func sources(_ value: JSONObject) -> Set<String> {
        Set((value["groups"] as? [JSONObject] ?? []).flatMap { ($0["tabs"] as? [JSONObject] ?? []).compactMap { $0["id"] as? String } })
    }

    func changeActivity(_ shell: Shell, window: Int, request: Int, space: String, action: String) {
        guard let page = pages[window], page.request == request, page.space == space else { return }
        shell.briefSettings.activity.change(action, space: space)
        publish(shell)
    }

    func publish(_ shell: Shell) {
        let windows = shell.marginWindows?.controllers ?? []
        pages = pages.filter { id, _ in windows.contains { $0.id == id && $0.marginPage == "brief" } }
        for controller in windows {
            guard let page = pages[controller.id], let current = shell.briefSpace(controller.id), page.space == current else { continue }
            let request = page.request
            let enabled = current == space
            var message: JSONObject = ["type": "briefPage", "space": current, "request": request, "enabled": enabled,
                                       "elsewhere": !enabled && space != nil, "running": enabled && running]
            if enabled, let result, let done {
                let now = shell.library.briefPreview(window: controller.id, space: current, at: shell.library.now(), digest: true, onDevice: false)
                if sources(result) == sources(now) {
                    message["result"] = result
                    message["at"] = done
                } else {
                    message["changed"] = true
                }
            }
            message["activity"] = shell.briefSettings.activity.snapshot(space: current, showsApps: shell.smartEnabled("smartApps"))
            if let json = jsonString(message) { controller.push(json, kept: false, kind: "briefPage") }
        }
    }
}

extension Shell {
    func briefSpace(_ window: Int) -> String? { library.space(ofWindow: window) ?? library.spaces().first?.id }

    func briefPageAsked(_ name: String, _ payload: JSONObject, _ controller: MarginWindowController) {
        let window = controller.id
        if name == "brief.open" {
            _ = library.perform("openMarginPage", ["windowId": window, "page": "brief"])
            return
        }
        guard controller.marginPage == "brief", let request = payload["request"] as? Int,
              let space = payload["space"] as? String, space == briefSpace(window) else { return }
        if name == "brief.activity" {
            guard smartEnabled("smartApps"), let action = payload["action"] as? String else { return } // App activity off.
            briefSettings.morning.changeActivity(self, window: window, request: request, space: space, action: action)
            return
        }
        if name == "brief.calendar" {
            guard smartEnabled("smartCalendar") else { return } // Calendar off.
            Task { [weak self, weak controller] in
                guard let self else { return }
                let answer = await briefSettings.readCalendar()
                guard let controller, controller.marginPage == "brief", space == briefSpace(window) else { return }
                if let json = jsonString(["type": "briefCalendar", "request": request, "space": space, "calendar": answer]) {
                    controller.push(json)
                }
            }
            return
        }
        if name == "brief.morning", !smartEnabled("smartMorning") { return } // Morning updates off: can't enroll a space.
        briefSettings.morning.show(self, window: window, request: request, current: space,
                                   enable: name == "brief.morning" ? payload["enable"] as? Bool : nil)
    }
}
