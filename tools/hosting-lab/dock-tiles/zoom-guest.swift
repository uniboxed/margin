// Experiment 1 guest: a regular app whose window enters native full screen, then leaves it.
// Usage: guest <enterAt> <exitAt> <quitAt>
import AppKit
let a = CommandLine.arguments.dropFirst().map { Double($0)! }
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let w = NSWindow(contentRect: NSRect(x: 300, y: 200, width: 900, height: 600), styleMask: [.titled, .closable, .resizable, .miniaturizable], backing: .buffered, defer: false)
w.collectionBehavior = [.fullScreenPrimary]
w.backgroundColor = NSColor(red: 0, green: 0.8, blue: 0, alpha: 1)
w.title = "Experiment guest"
w.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps: true)
func t(_ s: String) { print(String(format: "%.3f", CACurrentMediaTime()), s) }
DispatchQueue.main.asyncAfter(deadline: .now() + a[0]) { t("enter"); app.activate(ignoringOtherApps: true); w.toggleFullScreen(nil) }
DispatchQueue.main.asyncAfter(deadline: .now() + a[1]) { t("exit (in full screen \(w.styleMask.contains(.fullScreen)))"); w.toggleFullScreen(nil) }
DispatchQueue.main.asyncAfter(deadline: .now() + a[2]) { t("quit"); exit(0) }
app.run()
