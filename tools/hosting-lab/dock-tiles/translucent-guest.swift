// Experiment 2 guest: a regular app with a normal (non-full-screen) window, kept in the background. Writes its window
// number, and reports every full-screen change it sees. Quits after <seconds>.
import AppKit
let secs = Double(CommandLine.arguments[1])!, out = CommandLine.arguments[2]
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let w = NSWindow(contentRect: NSRect(x: 200, y: 200, width: 800, height: 500), styleMask: [.titled, .closable, .resizable, .miniaturizable], backing: .buffered, defer: false)
w.collectionBehavior = [.fullScreenPrimary]
w.isOpaque = false; w.backgroundColor = NSColor(red: 0, green: 0.8, blue: 0, alpha: 0.4); w.title = "Experiment guest 3"
w.orderFrontRegardless()
func t(_ s: String) { print(String(format: "%.3f", CACurrentMediaTime()), "guest:", s); fflush(stdout) }
for n in [NSWindow.willEnterFullScreenNotification, NSWindow.didEnterFullScreenNotification, NSWindow.willExitFullScreenNotification, NSWindow.didExitFullScreenNotification] {
    NotificationCenter.default.addObserver(forName: n, object: w, queue: .main) { _ in t("\(n.rawValue) (frame \(w.frame), active \(NSApp.isActive))") }
}
NotificationCenter.default.addObserver(forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in t("became active") }
DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { try? "\(w.windowNumber)".write(toFile: out, atomically: true, encoding: .utf8); t("window \(w.windowNumber)") }
// (Clicked, as a person would: its app in front, its window ordered front, at 7.5 s.)
DispatchQueue.main.asyncAfter(deadline: .now() + 7.5) { t("front again"); NSApp.activate(ignoringOtherApps: true); w.makeKeyAndOrderFront(nil) }
DispatchQueue.main.asyncAfter(deadline: .now() + secs) { t("quit (full screen \(w.styleMask.contains(.fullScreen)))"); exit(0) }
app.run()
