# A split comes up before a press in it takes the keys (`feat/firefox`, 2026-12-27)

HostsMachine lies partly under Warp in a split. Clicked, all of it went pale for 0.12 s and was itself again. A press in a pane that
lies under another gives its app the keys with nothing raised; then Margin saw another app's window in front, and to raise the split
over it the app on top (Warp) has to be the front one for a moment. So the app pressed had the keys, lost them and had them again.

**Decided:**

- **Only a window where Margin is counts.** One off every display (a test browser's, at -10000) or on another display was counted too, and
  the split raised over it at the next press for nothing.
- **With one that is there, the split first, then the keys.** The press waits until all of it is up, with that pane's keys last: the app
  pressed becomes the front one once. The press waits about 0.15 s then, 0.4 s at most (an app that doesn't answer), after which it goes
  the way it did before. Without another app's window in front nothing waits.
- **The screen is held still for it**, as at a switch: Warp is in front for a moment, and through its window, which is see-through, the
  rest of HostsMachine's was seen for a frame.
