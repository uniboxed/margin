# Summarize selected material and list recently shown apps (`feat/smart-intelligence`, 2026-12-12)

Continues 2026-12-11-smart-intelligence-chat.md. The Brief now has two independent sources on Mac.

- A person can enable app activity in the Brief for a space until quit. Use Margin's existing hosting
  events to remember a native app's name, bundle identifier and last display time. Keep at most 128
  entries across spaces and show the eight most recent in that space. A window appearing says nothing
  about editing a document. Avoid recording window titles, watching keystrokes, polling Accessibility
  or running a model in the background. Stopping clears that space's app list.
- The native chat panel can ask for the beginning of the focused editor in the hosted window. Only a
  bounded Accessibility range read is allowed for this action. Selection and website excerpt remain
  separate choices. A person requests a one-sentence summary of the attachment on this Mac, checks it,
  then chooses whether to add it. The summary request excludes chat history. Only the reviewed text,
  its label and the save time enter the Brief. Themes cannot supply a summary. Keep up to eight per
  space and 32 across spaces, in memory, with a separate clear button. Forget deleted spaces.

The tests cover space isolation, limits, clearing, explicit saves, a hosted app, the Brief page and
the five bundled themes. The opt-in live test uses a synthetic attachment. A real Safari session and
the range and selection support of individual third-party editors still need hands-on checks. No
Automation permissions, service connections or screen capture are needed for these additions.
