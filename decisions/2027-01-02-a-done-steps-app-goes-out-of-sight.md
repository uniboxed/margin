# An app Margin opened for a step goes out of sight once the step is done (`fix/chrome-wakes-margin`, 2027-01-02)

On a Mac that never had Margin, its first steps send the person to Safari's settings and to System Settings. Safari starts for
that with a window of its own, and both stayed: Margin is an ordinary window until it may place windows
(`2027-01-01-an-ordinary-window-until-allowed.md`), so they were seen behind it for the rest of the steps.

- **Once a step is done, its app is hidden** (`NSRunningApplication.hide`, a public call that takes no permission), after Margin
  is in front again. Nothing in it is closed: its Dock icon brings it back, and so does Margin for the next step or a page.
- **Only an app that Margin opened for it:** it didn't run before the step's button was pressed, or was hidden. A person's own
  Safari with its windows in view stays as it is.
- **Not for a step that isn't done.** Somebody who looks at Margin again in between finds the settings where they left them.
- **The menu bar stays macOS's own until the permission is given:** see-through over the person's picture, as above any ordinary
  window. Making it plain then would take a window of Margin's over their Desktop, which the ordinary window did away with.
