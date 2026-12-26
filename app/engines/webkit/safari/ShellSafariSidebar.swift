import AppKit

// Safari's View › Tab Layout switched away and back, every window's toolbar made again (SafariAX `rebuildToolbars`,
// SafariBare.swift; a stand-in that doesn't play it: not done).
protocol SidebarMenu: AnyObject {
    func rebuildToolbars(pid: pid_t, done: @escaping @MainActor (Bool, String) -> Void)
    func showToolbars(pid: pid_t, done: @escaping @MainActor (Bool, String) -> Void)
    func hideToolbars(done: @escaping @MainActor (Bool, String) -> Void)
}
extension SidebarMenu {
    func rebuildToolbars(pid: pid_t, done: @escaping @MainActor (Bool, String) -> Void) { done(false, "not played") }
    func showToolbars(pid: pid_t, done: @escaping @MainActor (Bool, String) -> Void) { done(false, "not played") }
    func hideToolbars(done: @escaping @MainActor (Bool, String) -> Void) { done(false, "not played") }
}

extension SafariAX: SidebarMenu {}

extension Shell {
    var sidebarMenu: SidebarMenu? { options.sidebarMenu ?? (options.safariAX ? safariAX : nil) }
}
