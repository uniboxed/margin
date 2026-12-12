# A local Brief tab with optional morning updates and Calendar (`feat/brief-local`, 2026-12-11)

Continues 2026-12-11-brief-space-recap.md and the Local milestone in docs/BRIEF.md. Settings › Brief keeps
its one-time actions. Open Brief uses a regular Margin tab so returning to the page works through the sidebar.
The five built-in themes show a dedicated view. It reuses the guarded Settings fields for actions and text.
Themes using the existing Settings tab can show the same fields there.

- Page titles give limited evidence. A second on-device request gets only the approved topics and their
  numbered titles. The core accepts a sentence in a fixed form with two verbatim excerpts, one per distinct
  source in the group. It checks word boundaries, requires the topic in the first excerpt and rejects excerpts
  shared with the other title. A failed check leaves the sources intact. The recap still uses measured visits.
- Calendar is a separate, explicit read. EventKit needs full event access to read events. Margin has no write
  path. The view receives up to eight titles, start times and all-day flags. They stay out of prompts and storage.
  The off-screen harness exercises denial, display and hiding with a stand-in.
- Automatic runs are off initially. The Mac remembers one enrolled space. A five-minute timer calls the shared
  scheduler when a window shows that space. It uses the same 72-hour window as a manual recap. A generation
  counter drops late completions after a change. A cached result must still match the space’s sources when
  shown again. The generated text and run times live in memory, so restarting may produce another run that day.
- Live on-device checks use synthetic titles. Real Safari use and the system Calendar permission flow remain
  manual checks. Longer stories from richer sources, a dated archive and the full theme part in section 6
  remain open.
