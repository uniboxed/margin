// Margin.app's own log: os_log, subsystem com.unibox.margin, category shell. Read it with
//   /usr/bin/log stream --predicate 'subsystem == "com.unibox.margin"'
// (in zsh, `log` is a builtin). Only what the app does and how long it took:
// never a page's title or address.
//
// Lines carry ids, window numbers, Space ids, counts, modes, results and milliseconds only:
//   private calls on macOS …: freeze ok, spaces ok, park ok (…)     the launch check (PrivateCalls.swift)
//   private calls: macOS build changed from … to …                  a new macOS build
//   host: …                                                         the host engine (HostEngine.swift)
//   dev hook: …                                                     the dev-only hook (DevHooks.swift; DEV-HOOK)
// Words that come from outside the app (a copy's error, a browser's message) go through scrub()
// before they reach a line: Margin doesn't choose them, and a browser's error can name a page.

import Foundation
import os

enum Diagnostics {
    static let logger = Logger(subsystem: "com.unibox.margin", category: "shell")

    // Also each line here (tools/app-tests print them).
    static var echo: ((String) -> Void)?

    static func note(_ line: String) {
        logger.notice("\(line, privacy: .public)")
        echo?(line)
    }

    // Where in Margin's code a warning came from, never what it says (ErrorReports.swift).
    static var onWarn: ((_ file: String, _ line: Int) -> Void)?

    static func warn(_ line: String, file: StaticString = #fileID, at number: Int = #line) {
        logger.error("\(line, privacy: .public)")
        echo?("warning: " + line)
        onWarn?("\(file)", number)
    }

    // Anything in `text` that could be a page's address or a quoted title taken out, and the rest cut
    // at `max` characters. Link keys ("safari:s-a#3") and Margin's own words are left as they are.
    static func scrub(_ text: String, max: Int = 600) -> String {
        var s = text
        for (pattern, with) in scrubRules {
            s = s.replacingOccurrences(of: pattern, with: with, options: .regularExpression)
        }
        return s.count > max ? String(s.prefix(max)) + "…" : s
    }

    // Quotes first, so an address inside a quoted title goes with it. An address ends at a space, a
    // quote or a bracket, and a full stop or comma after it stays the sentence's.
    private static let scrubRules: [(String, String)] = [
        (#""[^"\n]*""#, "\"…\""), // a quoted title, as browsers quote them in errors
        ("“[^”\n]*”", "“…”"),
        (#"(?i)\b[a-z][a-z0-9+.\-]*://(?:[^\s"“”'<>()\[\]]*[^\s"“”'<>()\[\],.;:!?])?"#, "(an address)"), // https://…, file://…
        (#"(?i)\b(?:about|data|blob|javascript|mailto|file|view-source|tel):(?:[^\s"“”'<>()\[\]]*[^\s"“”'<>()\[\],.;:!?])"#, "(an address)"),
        (#"(?i)\bwww\.(?:[^\s"“”'<>()\[\]]*[^\s"“”'<>()\[\],.;:!?])"#, "(an address)"),
    ]

    // A monotonic clock (seconds), for timings.
    static func now() -> TimeInterval { ProcessInfo.processInfo.systemUptime }

    // Milliseconds since `start` (from now()), as a log shows them.
    static func ms(since start: TimeInterval) -> String {
        String(format: "%.1f ms", (now() - start) * 1000)
    }
}

// Margin's start, step by step (issue #32): each step's line says how long after macOS started the process it came
// (`start +412 ms: …`), so a launch by hand reads in the log from the click to its window's first full-screen entry.
// Only the first window's start: `done` stops it (its window in full screen, or the start given up), and a step said
// once is never said again. Only Margin.app's own (never a test's harness, which makes shells and windows too).
enum StartTrace {
    // When macOS started this process (its kernel's start time), on the wall clock; nil: unread.
    static let processStart = started(getpid())
    nonisolated static func started(_ pid: pid_t) -> Date? {
        guard pid > 0 else { return nil }
        var info = kinfo_proc()
        var size = MemoryLayout<kinfo_proc>.stride
        var mib: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_PID, pid]
        guard sysctl(&mib, 4, &info, &size, nil, 0) == 0, size == MemoryLayout<kinfo_proc>.stride,
              info.kp_proc.p_pid == pid, info.kp_proc.p_starttime.tv_sec > 0 else { return nil }
        let t = info.kp_proc.p_starttime
        return Date(timeIntervalSince1970: TimeInterval(t.tv_sec) + TimeInterval(t.tv_usec) / 1_000_000)
    }
    private(set) static var on = Bundle.main.bundleIdentifier == "com.unibox.margin"
    private static var said: Set<String> = []

    // `step`: what happened, in Margin's words (never an address or a title).
    static func mark(_ step: String) {
        guard on, said.insert(step).inserted else { return }
        let ms = processStart.map { Int((Date().timeIntervalSince($0) * 1000).rounded()) }
        Diagnostics.note("start +\(ms.map(String.init) ?? "?") ms: \(step)")
    }

    // The start is over (`why`): said once, nothing more after it.
    static func done(_ why: String) {
        guard on else { return }
        mark(why)
        on = false
    }
}
