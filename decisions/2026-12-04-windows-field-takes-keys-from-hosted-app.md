# A field of Margin's takes the keyboard from a hosted app right after a key of Margin's own (`test/windows-unverified-hosted-mode`, 2026-12-04)

Found on the PC while checking docs/windows/UNVERIFIED.md's `--hosted` section: with a hosted app holding the keyboard,
Ctrl+T (one of Margin's keys, its hot key) opened the palette and the page focused its field, but Margin's window never
became the foreground. `SetForegroundWindow` was refused (read in the log: false). Windows gives the foreground only to
the process that had the last input, and a hot key pressed while another window is active is that window's input (its
key-ups go there too). So what the person typed next went to the hosted app, behind the palette.

The fix: when a field of Margin's wants the keys (the page's `keyboard` op) and the foreground is refused, Margin tries
once more, but only within a second of one of its own keys (`key_hit`). It first sends an input of its own (a mouse move
of nothing, `SendInput`), so it has the last input, then asks for the foreground again. It never does this without a key
of its own just pressed, so the page can't take the keyboard from another app by itself. A refusal either way is said in
the log ("a field of its wants the keys, the foreground refused"). `AttachThreadInput` to the hosted app's thread was
the other way, but it ties Margin's input to another process's (a hung app would hang Margin's keys), so it wasn't used.

Checked by the e2e: Ctrl+T with a hosted app holding the keyboard gives Margin's window the foreground, the palette's
field the focus, and the keys typed after it land in that field.
