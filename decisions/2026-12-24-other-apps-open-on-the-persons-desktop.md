# Apps that aren't Margin's open on the person's Desktop (`feat/windowed-trial`, 2026-12-24)

Tirth, 2026-12-24: "sometimes when i click on notifications, apps from dock and if it's windowed app it opens on margin's desktop, it
shouldn't open there cuz we want to make it feel like a fullscreen app it should all open in the main desktop". macOS opens a new
window on whichever Desktop is shown, so one opened from Margin's lay over its page.

**Decided:** while Margin's own Desktop is shown, an app that isn't Margin's is told the person's Desktop as it's opened, and the
display goes there with its window (`HostOutside.swift`).

- **Told before it has a window.** macOS says of an app that it's about to start (`willLaunchApplicationNotification`). Assigned to the
  person's Desktop from then on (the call Margin keeps its own apps with, `docs/PRIVATE-APIS.md` row 56), its first window comes up
  there in 0.1 to 0.2 s and macOS slides to it by itself. Half a second after, the app is free again, kept to no Desktop.
- **One that runs already** and opens a window over Margin (Finder's icon, a notification) is told as its window is seen, and made the
  front app with it. If macOS isn't on its way there within 0.4 s (it never is from a web page), Mission Control does.
- **Where its other windows are**, if they're all on one other Desktop, else on the one the person came from. With windows on two or
  more Desktops none is moved.
- **The person asked for it** (a click by the Dock or on a notification): the display goes even if macOS has made Margin the front app
  again meanwhile, as it does some 30 ms after an app came in front. One that starts in the background (`open -g`) gets its window on
  the person's Desktop, and Margin stays where it is.
- **Left alone:** an app the person gave a Desktop or all of them (its Dock icon › Options), the system's own, helpers with no Dock
  icon, one that shows only a panel, and everything while Margin has no Desktop of its own.

Checked in Margin Trial on macOS 27.3.1 with a stand-in and with Finder: not running, running with no window, minimized, in the
background. Not checked: a click on a real notification.
