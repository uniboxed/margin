# Windows: links from other apps through Margin, Margin a browser Windows can choose (`feat/windows-link-routing`, 2026-12-03)

Parity with the Mac's link routing (docs/LINK-ROUTING.md): the rules are margin-core's (session/links.rs: `openLink`,
`linkHere`, the one question, links kept until a window opens); Windows adds the mechanism (MacPro's review, with its
changes):

- **Registered at every start, for this user:** the `MarginURL` class (`"<margin.exe>" --link %1`), Margin under
  `Clients\StartMenuInternet` with its capabilities (http and https only: HTML files stay the person's browser's) and
  its `RegisteredApplications` line. Written only where it differs (a moved margin.exe repointed); Windows told its
  associations changed only when something was written. No installer yet: nothing removes it.
- **The address is the rest of the command line** (args.rs `link_of`, Chrome's `--single-argument`): `%1` unquoted in
  the command, everything after `--link ` taken from `GetCommandLineW` whole, one pair of surrounding quotes taken off,
  never split, never read for flags. Margin never acts on an argument after `--link` (`mode` stops there): an address
  holding `"` can't add `--login` or `--watch`. `args_os`, so an argument that isn't valid Unicode can't panic.
- **Handed to the running Margin:** `WM_COPYDATA` to its message window, from a message-only window of the launch's own
  (its process' session checked by the receiver), Margin's tag (`MLNK`), at most 32 KiB of UTF-16 (more refused, said
  with its length); another tag or a sender outside the session dropped without a word. Copied out at once, opened in
  a turn of its own: Margin's window shown, the core's `openLink`. Addresses are never logged, on either side.
- **The start race:** a launch that finds Margin's mutex waits on its ready event (`Local\Margin-Ready-<SID>`, manual
  reset, made by whichever process comes first, set once the message window's handlers are in), at most 30 s, said
  if it runs out: never a second Margin, its link never dropped while Margin starts. The plain "show your window"
  launch waits the same way.
- **The default browser:** read as Windows says it (`AssocQueryStringW`, `https`'s class), at the start and when
  Margin comes to the front, drawn as `defaultBrowser`, never kept. Windows lets only the person set it (UserChoice is
  protected), so the switch on and the question's Use Margin open Margin's page in Settings
  (`ms-settings:defaultapps?registeredAppUser=Margin`); off opens Default apps. A test run never opens Settings, said.
- **The page:** `features.defaultBrowser` on in Margin's own window on Windows too; the switch's help by the OS
  (`settingsFields`' `ui.os`, the features stay flags); the question's words neutral ("email, chat"), its `{how}` by
  the OS (notices.ts `DEFAULT_BROWSER_HOW`).
- **Checked:** unit tests (the command line with `"`, blanks, flags and %-escapes; the registration's values; the
  copydata framing); the e2e under the run's own key (registration, hand-over, a quote and flags, refusals, a rule's
  link and Open Here Instead, two links while Margin starts). What only a real default browser shows:
  docs/windows/UNVERIFIED.md, "Links from other apps".
- **The link checks' own pages (the soak, 2026-12-04, 1 run in 15):** each link opens a page of its own
  (`/link/<name>`, titled "E2E Link <name>": the test server reads a page by its path, its query aside), so a check
  finds its link's own window, never an older "E2E One" one; and an address is compared decoded, since Edge reports a
  tab's address back encoded (`"` and blanks as %22 and %20) and the item takes it.
