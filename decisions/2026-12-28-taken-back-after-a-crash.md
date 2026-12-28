# After Margin ends by itself, the next one takes back what it had open (`fix/shell`, 2026-12-28)

Margin's own apps and browsers run on when it ends without its quit. Until now the next Margin quit them all, Safari with its pages among
them, so a half-written form or a running command went too; and if a browser's helper had started it, no window came at all.

**Decided:**

- **Ordinary apps stay running** and are Margin's again, hidden until their row is picked (their windows would lie over Margin's).
- **A browser's pages stay in the windows they're in.** The record (`hosted.json`) now has each page's window: its number, its copy's own id
  of it, whose it is, and the items open in it (the library's ids, never an address or a title). The engine takes each window as it is
  (`HostSafari.takesBack`), and the session is told as if it had made them (margin-core `session/came_back.rs`). So a pick shows the page as it
  was left, and closing a row closes its tab. A copy that started again meanwhile finds its windows as after any restart (`relearn.rs`).
- **Safari's windows aren't swept then.** The sweep closes what Safari restored from its last session at a start of Margin's; one that ran
  on restored nothing. A link's small window left open stays too, without its bar.
- **Margin's window opens by itself** at a start that finds such an app running, however it was started. After a power cut none runs, so
  a start at login stays in the background.
- **Twice within two minutes, they quit**, as before: what's taken back may be what ends Margin, over and over.

Replaces "What happened next, left as it is for now" in 2026-12-27-never-ask-margin-about-itself.md.

**Checked** on the stand-in world (`engine-apps-tests.swift`, `hosted-tests.swift`: every browser, Stage Manager on and off, a pick as
Margin starts, a second end). Not on the real screen yet: TESTING.md "After Margin ends by itself".
