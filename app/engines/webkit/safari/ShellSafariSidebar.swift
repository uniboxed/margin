// Safari's own sidebar, kept hidden in the windows Margin hosts (with it open, a hosted window doesn't take the page
// area's size: Host.swift HostSidebar). Read and pressed through its View › Show Sidebar item (SafariAX). Its title flips
// while Safari's sidebar is open ("Show Sidebar" → "Hide Sidebar").

import AppKit

// Safari's View › Show Sidebar item (SafariAX; a test's stand-in), and its View › Tab Layout switched away and back,
// every window's toolbar made again (SafariAX `rebuildToolbars`, SafariBare.swift; a stand-in that doesn't play it: not
// done).
protocol SidebarMenu: AnyObject {
    func title(pid: pid_t, done: @escaping @MainActor (String?) -> Void)
    func press(pid: pid_t, done: @escaping @MainActor (Bool) -> Void)
    func rebuildToolbars(pid: pid_t, done: @escaping @MainActor (Bool, String) -> Void)
}
extension SidebarMenu {
    func rebuildToolbars(pid: pid_t, done: @escaping @MainActor (Bool, String) -> Void) { done(false, "not played") }
}

extension SafariAX: SidebarMenu {
    func title(pid: pid_t, done: @escaping @MainActor (String?) -> Void) { sidebarMenuTitle(pid: pid, done: done) }
    func press(pid: pid_t, done: @escaping @MainActor (Bool) -> Void) { pressSidebarMenu(pid: pid, done: done) }
}

extension Shell {
    var sidebarMenu: SidebarMenu? { options.sidebarMenu ?? (options.safariAX ? safariAX : nil) }
}
