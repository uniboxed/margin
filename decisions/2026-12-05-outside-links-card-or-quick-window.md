# An outside link opens in the preview card while the person is in Margin, else in a quick window where they are (`feat/quick-window`, 2026-12-05)

Tirth (2026-12-05): "quick window should work when someone clicks on a link from outside of Margin, but let's say if an
app is open inside Margin, we should just show peek instead." Design: docs/LINK-ROUTING.md "Where an outside link
opens"; the rule is margin-core's (session/links.rs `link_way`, session/quick.rs), the Mac's part mechanism only.

- **In Margin** (one of its windows on the active Space, Margin or an app it shows there the one the person was in):
  the preview card over the item shown, its Expand into the space the link's rules choose. Nothing hosted (the
  launcher): a new item, as before.
- **Elsewhere:** a quick window where the person is, matching Little Arc as measured on this Mac (Arc 1.174.3): an
  ordinary window (never kept above other apps), on the current Space, focused, 78.4% × 86.3% of the visible area at a
  third of the spare width and 20 pt under the menu bar, each further one 30 right and 25 down.
- **Its page is a real Safari window of the space's profile** (its logins), made by that profile's copy; only the copy
  knows it (its tagged tab), never one of Margin's hosted windows, so the engine never touches it.
- **Its chrome is Safari's own toolbar** plus Margin's toolbar button, enabled only there: "Open in ⟨space⟩ (⌘↩)";
  and ⌘↩ in its page. Safari can't hide its toolbar in a window outside Margin's Space, and a window of Margin's laid
  over it would come apart from it on every raise and move (different processes' windows can't be grouped). Little
  Arc's ⌘O is Safari's Open File…, so the card's ⌘↩ is used.
- **Open in Margin** moves its tab into the profile's main window (`tabs.move`, no reload) as a new item of the space,
  shows it in Margin's window and makes Margin active; with no main window of that profile yet, the item opens at its
  address (a load) and the quick window closes.
- **Where a part can't work, as before:** the copy not linked or refusing, Windows (it passes neither where the person
  was nor a display area yet), a link that starts Margin: a new item in Margin's window, shown.
- **Seen on the real Mac (2026-12-05, Stage Manager on):** Finder in front, a link: a quick window in front on the
  desktop (Safari at x 221, right of Stage Manager's strip, 1185×764), its keys the page's; ⌘↩ in it: an item of its
  space shown in Margin, its page loaded once (the same "loaded at" before and after); with no main window of its
  profile yet, the item opened at its address (a load) and the quick window closed. Margin in front showing an item, a
  link: the preview card over it. Safari 27.2 started the extension's background again as Margin became the active app
  (three asks in four before the fix): asked once more, and the copy keeps its quick windows in the session's storage.
- **Open for Tirth:** Margin's own bar over the quick window instead of Safari's toolbar (needs a window of Margin's
  kept in step with Safari's, or the full-screen-member window of memory "floating-pane-windowed"); the other spaces'
  menu beside Open in Margin; a setting to turn quick windows off; the quick window when Margin isn't running (start
  Safari hidden first).
