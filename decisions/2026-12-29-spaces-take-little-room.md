# Spaces and names take little room (`fix/spaces-room-a`, `fix/spaces-room-b`, 2026-12-29)

A sidebar is for the tabs. In some of the 31 themes the spaces, their names, the favorites and the player left them half of it: NeXT's
shelf stood three rows high with a name under every space, MS-DOS and Ubuntu said the front space's name two and three times.

- **The rule** (`themes/README.md` "How much room the spaces take"): all spaces in one row of 40 px or a rail of 44, icons alone; the name
  of the one in front once, on one line of 32; playing costs 56 px; the list has 70% of the height, 66% in a narrow sidebar or out
  over the page.
- **The name's one place is the list's title.** It's the one that's there in every state of the sidebar, and where a space is renamed. So a
  taskbar's front button has its picture alone (Windows 7, Plasma, Windows 11, Mac OS 9) or its page's title, as those systems had it
  (Windows XP, Windows 95).
- **The other names stay only in a bar across the window** (Windows XP, Windows 95, Mac OS 9). Everywhere else they're in the tooltip and
  what VoiceOver says.
- **More than fit: down to 20 px each, then the row scrolls**, the one in front brought into view (`behaviors/fit.ts`), rather than strips
  without a picture. At 200 px seven stand a little closer (16 at least), as Arc's do. Themes whose others turn to dots, as Arc's, keep that.
- **The player is one row: what plays and the key that stops it.** The other keys come in a row over it with the pointer or the keys on it,
  so nothing under the pointer moves and the list doesn't jump. A theme whose row has all its keys already (Windows XP, Windows 95, Mac OS X,
  Macintosh) shows the title that way instead, or keeps both in 56.
- **NeXT's menu folds to its title out over the page**, as it did in a low window: the list goes from 49% to 78%. New, Find and the rest
  are one move away in it. Ubuntu's dock has 28 px pictures in 44, one of the sizes its own setting offers.
- Not done: names under the spaces from 300 px on. No theme asked for it, and the tooltip has them.
- Checked by `tests/theme/spaces-room.test.ts`, in every theme, at 264 and 200 px and out over the page.
