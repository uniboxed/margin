// Stage Manager keeps one app with a Dock icon on its stage at a time. So of two of them that Margin shows side by side,
// one went to its strip (2026-12-22). An app assigned to every Desktop (the Dock's own "All Desktops") is on every stage,
// and stays put: so those two are, as long as they're seen on Margin's Desktop, and an app from its start until it has a
// window. Off it again one of two goes to the strip, so it's hidden first (HostEngine `beside`). One alone isn't: on every
// Desktop, it slid along to the next one at a swipe, and macOS never made it the active app on the way back (2026-12-23).
// An app with no Dock icon has no stage. As a swipe to the next Desktop begins the two are taken off it (`Ties`, SwipeTap).

import AppKit

final class StageStay {
    private let connection: Int32
    private let everywhere: (@convention(c) (Int32, pid_t) -> Int32)?
    private let toSpace: (@convention(c) (Int32, pid_t, UInt64) -> Int32)?
    let ties: Ties
    private let on: (@convention(c) (Int32, Int32, CFArray) -> Unmanaged<CFArray>?)?
    private(set) var staying: Set<pid_t> = []
    private var space: UInt64 = 0 // Margin's Desktop

    init() {
        let sky = !Self.allowed ? nil : dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY)
        connection = sky.flatMap { privateSymbol("SLSMainConnectionID", in: $0) }.map { unsafeBitCast($0, to: (@convention(c) () -> Int32).self)() } ?? 0
        everywhere = sky.flatMap { privateSymbol("SLSProcessAssignToAllSpaces", in: $0) }.map { unsafeBitCast($0, to: (@convention(c) (Int32, pid_t) -> Int32).self) }
        toSpace = sky.flatMap { privateSymbol("SLSProcessAssignToSpace", in: $0) }.map { unsafeBitCast($0, to: (@convention(c) (Int32, pid_t, UInt64) -> Int32).self) }
        ties = Ties(connection, toSpace)
        on = sky.flatMap { privateSymbol("SLSCopySpacesForWindows", in: $0) }.map { unsafeBitCast($0, to: (@convention(c) (Int32, Int32, CFArray) -> Unmanaged<CFArray>?).self) }
    }

    // Public calls only: not used, unless it's let in alone (`MarginStageStay` YES). It's the one thing no public call does:
    // two apps side by side with Stage Manager on (eleven public ways tried, 2026-12-23).
    static let allowed = !PublicOnly.on || UserDefaults.standard.bool(forKey: "MarginStageStay")

    static var stageManager: Bool {
        CFPreferencesAppSynchronize("com.apple.WindowManager" as CFString)
        return (CFPreferencesCopyAppValue("GloballyEnabled" as CFString, "com.apple.WindowManager" as CFString) as? Bool) == true
    }

    func again(_ pid: pid_t) { staying.remove(pid) }
    // The menu bar's text on the Desktop `window` is on: white (macOS darkens what's behind it), or black. Picked from that
    // Desktop's wallpaper, whatever lies under the bar; no public call tells it without an item of one's own in the bar.
    private let theme = (PublicOnly.on ? nil : dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY))
        .flatMap { privateSymbol("SLSGetMenuAppearanceThemeOnSpace", in: $0) }.map { unsafeBitCast($0, to: (@convention(c) (UInt64) -> Int32).self) }
    func barTextIsWhite(over window: Int) -> Bool? {
        guard let on, let theme, let its = (on(connection, 7, [NSNumber(value: window)] as CFArray)?.takeRetainedValue() as? [NSNumber])?.first?.uint64Value else { return nil }
        return theme(its) == 1
    }
    // `pids`: the ones to be on every Desktop now.
    // `base`: Margin's own window, on its Desktop. (The Space macOS calls the active one is the display's last used: another's.)
    func update(_ pids: Set<pid_t>, base: Int?) {
        guard connection != 0, let everywhere, let toSpace, let on else { return }
        if let base, let its = (on(connection, 7, [NSNumber(value: base)] as CFArray)?.takeRetainedValue() as? [NSNumber])?.first?.uint64Value { space = its }
        let want = !pids.isEmpty && Self.stageManager ? pids : []
        for pid in want.subtracting(staying) where everywhere(connection, pid) == 0 { staying.insert(pid) }
        for pid in staying.subtracting(want) {
            staying.remove(pid)
            if space != 0, NSRunningApplication(processIdentifier: pid) != nil { _ = toSpace(connection, pid, space) }
        }
        ties.hold(staying, on: space)
    }
    // All of them put back on Margin's Desktop from another thread, as a swipe begins (SwipeTap): the engine hears of it a moment
    // later and says the same (`update`), which changes nothing then.
    nonisolated final class Ties: @unchecked Sendable {
        private let lock = NSLock(), connection: Int32, toSpace: (@convention(c) (Int32, pid_t, UInt64) -> Int32)?
        private var its: (pids: Set<pid_t>, space: UInt64) = ([], 0)
        init(_ connection: Int32, _ toSpace: (@convention(c) (Int32, pid_t, UInt64) -> Int32)?) { (self.connection, self.toSpace) = (connection, toSpace) }
        func hold(_ pids: Set<pid_t>, on space: UInt64) { lock.lock(); its = (pids, space); lock.unlock() }
        func tie() {
            lock.lock()
            defer { lock.unlock() }
            guard let toSpace, its.space != 0 else { return }
            for pid in its.pids { _ = toSpace(connection, pid, its.space) }
        }
    }
}
