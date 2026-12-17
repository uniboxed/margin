// Margin's ask for Accessibility: the system's own prompt, which also lists Margin under Privacy & Security ›
// Accessibility (off until it's turned on). Hosting reads and moves other apps' windows through Accessibility
// (HostSystem.swift), and nothing asked for it before: an override that covered it on 27.3, once removed, left Margin
// with no way to be added to the list (2026-12-17).
//
// Asked when Margin's window is shown, at most once a run, only while Margin isn't trusted. Never at a start in the
// background (a browser opening, a link, login): nothing of Margin's is in front to ask over then.

import AppKit
import ApplicationServices

enum AccessibilityAsk {
    private static var asked = false

    static func askIfNeeded() {
        guard !asked, !PrivateCalls.inTests, !AXIsProcessTrusted() else { return }
        asked = true
        // (kAXTrustedCheckOptionPrompt's value, as a string: the constant is a global var Swift 6 won't read here.)
        let trusted = AXIsProcessTrustedWithOptions(["AXTrustedCheckOptionPrompt": true] as CFDictionary)
        Diagnostics.note("Accessibility: \(trusted ? "trusted" : "not trusted: the system's prompt asked, Margin listed under Privacy & Security › Accessibility")")
    }
}
