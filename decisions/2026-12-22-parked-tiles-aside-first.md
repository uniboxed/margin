# Parked tiles go aside before a windowed app's Desktop is current, and a lost unhide is asked again (`feat/arcadia-library`, 2026-12-22)

A windowed app that was hidden comes back with its Desktop made the current Space for a moment, under the held screen
(`2026-12-21-windowed-apps-beneath.md`). Now and then that took 0.8 s where it takes 0.27, the screen still all along.

## The slow return

A tile parked over the page is laid out past the display's edge for the windowed app (`setMembersAside`). That was done
while the Desktop was the current Space, and Margin's Space was made current again right after. The window server then
sometimes waited out its 0.5 s for an app that didn't draw in time ("timed out fence" in its log), with every app on the
screen waiting too. In the real Mac's logs of the day, by what the switch did:

| Tile moved aside | Switches | Slow (767 to 784 ms) |
|---|---|---|
| while the Desktop was current | 33 | 5 |
| while Margin's Space was current | 15 | 0 |
| not at all | 49 | 0 |

So it's moved first, in Margin's Space, and what's asked for is checked again before the Desktop is made current
(`placeProcess`, `returnsOver`). Maps, Calculator, Phone, Maps, then back to Calculator, in a new Margin each time: 2 of 9
slow before (805 and 808 ms); none of 49 after (253 to 299 ms).

## The lost unhide

One more of those returns failed: "its window didn't come into Margin's Space", Maps shown again. Calculator's log has
nothing from the moment it was asked out of hiding, and macOS did the same up to then as in a good return. Asked once,
waited for 0.6 s, given up. Why that ask came to nothing isn't known: 160 hides and unhides of Calculator with no Margin
lost none, and it wasn't seen again in 30 more returns, so the moved tile may or may not have a part in it.

It's now asked again every 0.15 s in the same 0.6 s (`bringBack`; an app already back does nothing with it), each miss in
the log ("still hidden after ask"), the last also through its running application. Checked with the stand-in only, an ask
lost on purpose: the real screen hasn't lost one since. An app that hangs holds the screen for one more ask at most
(0.35 s).

An app that comes back without making itself the active one is remembered as such and skips the Desktop from then on
(`quietReturns`). Only a first ask's return tells that now; after a later one, Calculator could have been taken for one and
slid the screen to its Desktop at its next return.
