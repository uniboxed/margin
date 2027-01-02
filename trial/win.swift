// A window on the Desktop shown as it starts, as Margin's are: it fills its display, and says where it is.
import Cocoa
let app = NSApplication.shared; app.setActivationPolicy(.regular)
let s = NSScreen.main!.frame
let w = NSWindow(contentRect: NSRect(x: s.minX, y: s.minY, width: s.width, height: s.height - 30), styleMask: [.titled, .resizable], backing: .buffered, defer: false)
w.backgroundColor = .systemOrange; w.title = "here"; w.orderFrontRegardless(); app.activate(ignoringOtherApps: true)
NotificationCenter.default.addObserver(forName: NSWindow.didChangeScreenNotification, object: w, queue: .main) { _ in print("WIN screen \(w.screen.map { "\($0.frame)" } ?? "none") frame \(w.frame)"); fflush(stdout) }
NotificationCenter.default.addObserver(forName: NSWindow.didMoveNotification, object: w, queue: .main) { _ in print("WIN moved \(w.frame)"); fflush(stdout) }
NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.activeSpaceDidChangeNotification, object: nil, queue: .main) { _ in print("WIN space changed, on active \(w.isOnActiveSpace) screen \(w.screen.map { "\($0.frame)" } ?? "none")"); fflush(stdout) }
print("WIN \(w.windowNumber) \(w.frame)"); fflush(stdout)
app.run()
