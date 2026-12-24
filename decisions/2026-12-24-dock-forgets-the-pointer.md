# The Dock goes with the swipe, and doesn't stay up over Margin (`feat/windowed-trial`, 2026-12-24)

Tirth, 2026-12-24: "i noticed at some point that somehow the dock stayes open while i was navigating smth an moving between windows".

**Found:** the Dock, hidden on Margin's Desktop, is up with the pointer in it (one of its icons clicked, or just passed) as another
Desktop comes. macOS takes the Dock away with the Desktop and never hears that the pointer left it. The next time Margin hides it, it
stays up until the pointer has been in it and gone again.

**Decided:** it's made to forget the pointer. Its list of icons given the keyboard's focus and robbed of it in one step, by
Accessibility, a public call, does that at once (`DockList.forgetsPointer`): 0.1 s after Margin's Desktop is left with the pointer
near the Dock in the last 3 s, and 0.4 s after Margin's Desktop is back if the Dock is still up and nobody is at it.

Tried and of no use: hiding on and off again, hiding later, the presentation option `.hideDock`, the list's selection.

**And sooner:** the Dock hid only once a swipe to Margin's Desktop had come to rest, 0.7 s over its page. It goes as that Desktop
slides into view (`comesInView`, the base window's occlusion), and comes back if the swipe is given up.

**With two pages of one browser, one cut under the other,** found with these: macOS puts an app's main window on top as its Desktop
comes in, 50 ms over the pane beside it. The one on top is made the main one while the person is away (`topIsMain`). The keys then go
back to the pane in use (`keysToUnder`), and are asked for again if the app kept them where they were (`keysStay`); that one's two
records are sent 2 ms apart, since both at once were heard 10 times of 16 and a millisecond or more apart 16 of 16.
