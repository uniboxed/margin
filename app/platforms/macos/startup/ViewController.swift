// The converter's storyboard has a window with a view controller of this name. Margin never makes it (scripts/make-xcode.sh
// takes its place as the first one away): its own window is what opens, and what it needs is set up there, in Settings ›
// Browser (decisions/2026-12-28-set-up-in-settings.md). This stands in for the converter's own code.

import Cocoa

class ViewController: NSViewController {
    @IBOutlet var webView: NSView!
}
