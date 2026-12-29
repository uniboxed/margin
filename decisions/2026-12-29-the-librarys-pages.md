# The Library's pages are one page in six places (`fix/library-pages`, 2026-12-29)

Media, Downloads, Easels, Link Routing, Boosts and Archived Tabs were made one after another, and each had a head, a field, an empty
page and keys of its own. Somebody who opens the Library wants to find one thing, so what is learnt on one page holds on the others,
in all 31 themes (`tests/theme/library-pages.test.ts`; the drawings: `node scripts/theme-sheet.ts --across library-media`, and so on).

- **One field for all of them.** The theme's own (`m-input="library-search"`), over every section but Spaces: the same element in the same place, so
  it never comes, goes or moves as another section is chosen, and what was typed goes with the section. Margin's panels had one each before, drawn a
  little otherwise and there only once the section was read. Link Routing's finds a rule and adds one ("Find or add a site…"); what else a rule needs is the
  panel's form under it. A theme says nothing of a panel's title or field any more: `library-panels` has `form`, `list`, `status` and `foot`.
- **Rows where the archive's are.** A picture, a title, a day's words and a row's height are the same on every page of a theme, to a pixel or two: a theme
  draws its archive, and its panels follow it. Not the pictures' grid, nor NeXTSTEP's easels, which are an icon view.
- **The keys first.** The field has them as a page opens; ↓ and ↑ go from it into the rows and back; Enter opens the row, or the first one found
  once something is typed; ⌫ takes an archived tab or a rule out and offers it back; Escape goes back. One
  list of keys for all (`behaviors/list-keys.ts`). A file is never deleted from here (it's in
  a folder of the Mac's), nor an easel or a boost, which have no undo.
- **A removed rule comes back too.** The undo was there for every collection already, only a rule's removal never said its words.
- **No Refresh in the Library.** Media and Downloads read their folder again by themselves as they open and as files come. What the folder can still be asked
  for (another one, Finder, none) is behind "•••" at the foot, and coming up it moves nothing beside it.
- **Days, not "Today at".** Files are under the day's name as archived tabs are, with their size and time in one line. A day is the calendar's: a tab
  archived at eleven last night was "Today" until eleven this evening.
- **A folder read again takes nothing from the hand.** Downloads and Media are read again as Margin's window comes to the front: the row with the keys keeps them, the
  list stays where it was scrolled to, and a picture that has gone since says so after the reading, not before it.
- **One picture where there is nothing**, the section's own as the rail has it, in the middle (or where the theme sets its words: Metro, Carbon, Blocks), with
  what to do next as a button where there is something to do.
- **From a hidden sidebar the Library slides in too.** It used to be there from one frame to the next, the page beside it, since a slide needs a docked sidebar.
  Now the page goes from its own place to its place beside the Library, as wide all the way (its window is only moved, placed once at the end), and back;
  `m-library-over`, `--m-library-home` and `--m-library-more` on the root say it to a
  theme (themes/README.md); `tests/theme/library-slide.test.ts` holds it for every theme, docked, brought out and hidden at the right.
- **Closing onto a sidebar that's out.** With the pointer where the sidebar is (it is there after a press on the Library's back arrow), the sidebar
  stands in its place from the first frame and the Library slides off it (`m-library-over="back"`): it came in by a motion of its own once the Library had
  gone, two motions for one press. With the pointer anywhere else it's put away as the Library begins to go, and nothing comes after it.
- **Asked back while it slides, it turns round.** The back arrow and Escape did nothing until the Library had come all the way.
- **A page moves under its bars too.** Where the Library brings bars with it, their height used to be taken out of the page in one
  frame, and given back in one. Now the page keeps its size and slides down under them as they appear, and back as they go.
  A hosted window gets the same movement on both axes. The values that change on each frame stop above the lists so that a
  window full of tabs costs no more to move than a short one (`tests/theme/slide-cost.test.ts`).
- **Left as it was:** the Spaces page and the Library's width (`fix/library-spaces`). A download that failed has no state of its own: the browsers don't tell
  Margin of one, the file is just not there.
