# Show Toolbar and Hide Toolbar mean the same in every theme (`feat/arcadia-library`, 2026-12-30)

Tirth, of "Show toolbar above the page": "most theme don't chang much when chose toolbar above page on/off", then "we might have
to chnge our option to be more undertandable like show toolbar hide toolbar", and of the plan below "yes, build it this way for all
themes properly". Until now the switch put Margin's own bar over the page, so in a theme whose window has an address bar already it
did next to nothing, or gave it a second one.

- **Two words, one meaning.** Shown: the address, Back, Forward and Reload are above the page. Hidden: they're in the sidebar and the
  page has the height. As Arc has it: Show Toolbar and Hide Toolbar in the View menu, its command bar and the site's menu, ⇧⌘D.
- **Never two bars.** A theme with a bar of its own (`OWN_TOOLBAR`, 20 of 31) shows that one, the others Margin's. Hidden, the
  whole of the theme's bar goes, its title bar with it, and what was in it is laid out in the sidebar as it is while that's out over the
  page (`m-bar-away`). A taskbar or a dock isn't the toolbar: it stays.
- **One UI has one bar now.** Its page's window had Back, Forward and Reload in a bar and the address low in the sidebar, so shown it
  had two bars and hidden still one. The address is in that bar; hidden, it's low in the sidebar as before.
- **Each theme keeps its own.** It starts as it was drawn (Arcadia hidden, Windows 95 shown) and remembers what was chosen in it
  (`settings.themes[id].marginToolbar`). The one switch there was before counts where a theme has no choice yet.
- **The sidebar hidden, the toolbar stays.** In a theme with its own bar, which is part of its sidebar, Margin's slim one stands in for
  it, until the toolbar is hidden too. Before, hiding the sidebar took both.
- **Split View.** A theme's one bar is for the page in use. Margin's bar is still one over each page.
- **Pinned extensions beside the address** in the sidebar of a theme with its own bar only where the row is 196 px or more: narrower, the
  site's name had a letter or two left. They're in the site's panel then, which says so.
- **MS-DOS** has the address on its command line at the foot of the window, shown or hidden, as before.
- **One place decides.** The page (`ui/toolbar-shown.ts`), for the menu, the shortcut, the command bar, Settings and what the engine
  is told; the core has the same rule for Ask alone (`library/toolbar.rs`). A private window follows the same choice and may change it.

Set aside: one choice for every theme (a theme would lose how it was drawn at the first change), and hiding the bar while its title
bar stays (a strip over the page with nothing in it, and the page none the taller).
