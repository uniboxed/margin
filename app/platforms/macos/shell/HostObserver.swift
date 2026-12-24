// What an app says of its windows by Accessibility, as HostEngine hears it (`heard`): a watch per app it holds or starts
// (an AXObserver: a window created, destroyed, moved, resized, minimized or not, the focused or main window changed, the
// app hidden or shown), stopped when the app is given back.

import AppKit
import ApplicationServices

nonisolated enum HostAXNote: String, Sendable {
    case created, destroyed, moved, resized, miniaturized, deminiaturized
    case focused = "focused window changed"
    case main = "main window changed"
    case hidden = "app hidden", shown = "app shown"
}

// An app's notifications: the system's (RealHostObservation), or a test's stand-in.
protocol HostObservation: AnyObject {
    // Each notification of the app's, heard on the main thread, with its window's number when it has one. True: watched.
    func watch(pid: pid_t, _ heard: @escaping (HostAXNote, Int?) -> Void) -> Bool
    func unwatch(pid: pid_t)
}

// ---- the real one ----

@_silgen_name("_AXUIElementGetWindow") nonisolated private func realObservedWindowNumber(_ element: AXUIElement, _ id: UnsafeMutablePointer<CGWindowID>) -> AXError
nonisolated private func observedWindowNumber(_ element: AXUIElement, _ id: UnsafeMutablePointer<CGWindowID>) -> AXError { windowNumber(element, id, realObservedWindowNumber) }

final class RealHostObservation: HostObservation {
    private let ax = HostAXWatch()
    func watch(pid: pid_t, _ heard: @escaping (HostAXNote, Int?) -> Void) -> Bool { ax.watch(pid: pid, heard) }
    func unwatch(pid: pid_t) { ax.unwatch(pid: pid) }
}

// Accessibility's notifications for the engine, each app on a queue of its own (an app answers on its main thread,
// which may be busy), every element its own: nothing shared with the engine's (HostAX). The run loop source of each
// app's AXObserver is on the main run loop, so its callbacks come there; each window's number is found on the queue.
// As window managers do (yabai): the app's element watched for created, moved, resized, focused and main window
// changed; each window's element for destroyed and minimized or not (registered as the window is created, or listed
// at the start: Accessibility lists only the current Space's windows, so one elsewhere is followed by the poll alone).
nonisolated final class HostAXWatch: @unchecked Sendable {
    let refuses = PrivateCalls.inTests

    // (An element handed to the queue: only ever used there.)
    private struct Held: @unchecked Sendable { let element: AXUIElement }

    final class Entry: @unchecked Sendable {
        let pid: pid_t
        // (What's heard is acted on at once. Each app on a queue of its own: one busy after its start held up all the others'.)
        let queue: DispatchQueue
        let heard: (HostAXNote, Int?) -> Void // (called on the main thread only)
        weak var owner: HostAXWatch?
        var observer: AXObserver? // (on the queue, then the main thread at its end)
        var windows: [(element: AXUIElement, number: Int)] = [] // on the queue only
        var over = false // (the same)
        init(pid: pid_t, heard: @escaping (HostAXNote, Int?) -> Void, owner: HostAXWatch) {
            self.pid = pid
            queue = DispatchQueue(label: "margin.host.observe.\(pid)", qos: .userInitiated)
            self.heard = heard
            self.owner = owner
        }
    }
    private var entries: [pid_t: Entry] = [:] // on the main thread only

    private static let appNotes: [(String, HostAXNote)] = [
        (kAXWindowCreatedNotification, .created), (kAXWindowMovedNotification, .moved), (kAXWindowResizedNotification, .resized),
        (kAXFocusedWindowChangedNotification, .focused), (kAXMainWindowChangedNotification, .main), (kAXSheetCreatedNotification, .created),
        (kAXApplicationHiddenNotification, .hidden), (kAXApplicationShownNotification, .shown),
    ]
    private static let windowNotes: [(String, HostAXNote)] = [
        (kAXUIElementDestroyedNotification, .destroyed), (kAXWindowMiniaturizedNotification, .miniaturized), (kAXWindowDeminiaturizedNotification, .deminiaturized),
    ]

    private static let callback: AXObserverCallback = { _, element, notification, refcon in
        guard let refcon else { return }
        let entry = Unmanaged<Entry>.fromOpaque(refcon).takeUnretainedValue()
        entry.owner?.received(entry, element, notification as String)
    }

    private func attr(_ e: AXUIElement, _ name: String) -> AnyObject? {
        var v: AnyObject?
        return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil
    }

    private func number(_ e: AXUIElement) -> Int? {
        var n: CGWindowID = 0
        return observedWindowNumber(e, &n) == .success && n > 0 ? Int(n) : nil
    }

    // (main thread)
    func watch(pid: pid_t, _ heard: @escaping (HostAXNote, Int?) -> Void) -> Bool {
        guard !refuses, AXIsProcessTrusted(), entries[pid] == nil else { return entries[pid] != nil }
        let entry = Entry(pid: pid, heard: heard, owner: self)
        entries[pid] = entry
        entry.queue.async {
            var observer: AXObserver?
            guard AXObserverCreate(pid, Self.callback, &observer) == .success, let observer else { return }
            self.register(entry, observer, until: Date() + 10)
            entry.observer = observer
            let source = AXObserverGetRunLoopSource(observer)
            DispatchQueue.main.async {
                // (Unwatched meanwhile: never added.)
                guard self.entries[pid] === entry else { return }
                CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes)
            }
        }
        return true
    }

    // (queue) The app's own notifications, and the windows it has. An app just started takes none yet, and says so: asked
    // again until it does, 10 s at most (Safari, watched from its start, was never heard at all, 2026-12-23).
    private func register(_ entry: Entry, _ observer: AXObserver, until: Date) {
        let refcon = Unmanaged.passUnretained(entry).toOpaque(), app = AXUIElementCreateApplication(entry.pid)
        AXUIElementSetMessagingTimeout(app, 0.5)
        var refused = false
        for (name, _) in Self.appNotes {
            let e = AXObserverAddNotification(observer, app, name as CFString, refcon)
            if e != .success, e != .notificationAlreadyRegistered, e != .notificationUnsupported { refused = true }
            if e == .cannotComplete { break } // (it answers nothing now)
        }
        if !refused { for w in (attr(app, kAXWindowsAttribute) as? [AXUIElement]) ?? [] { follow(w, entry, observer) } }
        guard refused, Date() < until else { return }
        let held = Observer(observer: observer)
        entry.queue.asyncAfter(deadline: .now() + 0.1) { if !entry.over { self.register(entry, held.observer, until: until) } }
    }
    private struct Observer: @unchecked Sendable { let observer: AXObserver }

    // (main thread) Its source off the main run loop after the queue's set-up is over: no callback after this.
    func unwatch(pid: pid_t) {
        guard let entry = entries.removeValue(forKey: pid) else { return }
        entry.queue.async {
            entry.over = true
            guard let observer = entry.observer else { return }
            DispatchQueue.main.async {
                CFRunLoopRemoveSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(observer), .commonModes)
                entry.observer = nil
            }
        }
    }

    // (queue) A window's own notifications, and its number kept for when it's destroyed (its element can't say then).
    private func follow(_ w: AXUIElement, _ entry: Entry, _ observer: AXObserver) {
        guard let n = number(w), !entry.windows.contains(where: { $0.number == n }) else { return }
        entry.windows.append((w, n))
        let refcon = Unmanaged.passUnretained(entry).toOpaque()
        for (name, _) in Self.windowNotes { _ = AXObserverAddNotification(observer, w, name as CFString, refcon) }
    }

    // (main thread, the callback) Its window's number found on the queue, then told on the main thread.
    fileprivate func received(_ entry: Entry, _ element: AXUIElement, _ name: String) {
        guard let note = (Self.appNotes + Self.windowNotes).first(where: { $0.0 == name })?.1 else { return }
        let held = Held(element: element)
        entry.queue.async {
            let element = held.element
            var n = self.number(element)
            if n == nil, let kept = entry.windows.first(where: { CFEqual($0.element, element) }) { n = kept.number }
            if note == .destroyed { entry.windows.removeAll { CFEqual($0.element, element) } }
            if note == .created, let observer = entry.observer { self.follow(element, entry, observer) }
            let number = n
            DispatchQueue.main.async { MainActor.assumeIsolated { if self.entries[entry.pid] === entry { entry.heard(note, number) } } }
        }
    }
}
