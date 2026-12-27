# A press in an overlapped pane is given with the lowest number (`fix/press-under-a-neighbour`, 2026-12-27)

HostsMachine lies partly under Warp in a split. Each click in it brought all of it over Warp for 0.15 s, and Margin put it back.
`fce7bb00` was meant to end that and was tested with presses a program posts, which never showed it: a real mouse's press has an event
number, a posted one has none.

**What it is (27.3.1, read from the window server's own log):** the window server remembers the number of the last press it routed
itself. At a press with a higher one AppKit asks for its window to be put in front ("deferredActivation … order: true"). A press Margin
gives to a pane's window is never routed, so to the app it's always a newer one. With a number no higher than the remembered one nothing
is asked.

**Decided:**

- **The press, its drags and its release are given with the lowest number there is** (-32768). Not 0: the numbers are 16 bits, and after
  32767 presses the remembered one is below zero. The event itself keeps its number: Margin's own bookkeeping goes by it.
- **The changed copy is kept till its record is sent.** The record points into its event. Freed before, the send crashed at the second
  press (the trial, the same night).
- **Test presses have a number.** The screen suite's `post` gives each one its own, as a mouse does.

**Checked** with presses sent through the HID system, which the window server numbers as a mouse's: 12 of 12 leave the window where it is
(4 of 4 raised it before), with the remembered number above and below zero. Single and double clicks, a drag and drop and a right click's
menu arrive as before. A right click whose menu opens still raises the window for as long as the app takes to open it (known).
