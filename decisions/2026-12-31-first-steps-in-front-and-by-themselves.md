# Every first step comes in front, ticks itself off, and Safari's own settings are asked for too (`feat/arcadia-library`, 2026-12-31)

Tried on a second Mac as a new person would, then on this one with every browser. What was wrong had passed all the tests.

- **Allowed, and still not ticked off.** The copy in Safari asked for `<all_urls>`. Safari's "every website" gives `*://*/*`, so the
  answer stayed no for good. It asks for that now, looks again every two seconds until it's allowed and Margin has heard it, and says
  which profile it speaks for (each has its own permissions).
- **What a step opens came up behind Margin.** Margin's page takes a press without Margin being the active app, and macOS lets
  only the active app hand its turn on. Margin takes it first now, asks again until that app is in front, and leaves its window
  where the person is (`OpensOver.swift`). A browser Margin runs itself counted as Margin, so its settings were put under Margin's page:
  each is another app for as long as it's the person's (`browserForPerson`), and one that isn't running is started as Margin's own.
  Only the window that opened comes over Margin: the browser first, then that window, and Margin again within a frame or two of its
  closing. The same goes for System Settings, the browsers' extensions, a download opened or shown in Finder, and an address opened
  outside.
- **Firefox set to ask "Choose a profile" at each start** never got further: Margin starts it hidden, and nobody saw the question. It's
  started with the profile it was used with last (`GeckoSetup.profileArguments`, read from its `profiles.ini`). And its settings no
  longer wait half a minute for an add-on that isn't in it: 8 seconds, then its first window is used.
- **Safari's Compact tabs, and Margin for its new windows and tabs, weren't asked for.** They come on the same page once pages can
  open. A page never waits for them, and Skip leaves them. One press sets each, with Safari's own controls in its own settings, in
  front meanwhile. Where that doesn't work, the settings stay there with what to press beside them.
- **Chrome, Edge and Brave** use Margin's new tab page by themselves and ask about it later: the step says to keep it. Firefox has none.
- **A small card beside Safari's settings** says what to press, as beside System Settings, since Margin's page is behind them. It's
  only there with that window in front, goes where the window goes, and Margin comes back by itself once the step is done.

Turning Margin on, and allowing it on websites, stays the person's own press: those are Safari's questions to them, not Margin's to answer.
- **With a third app the active one** (Safari's settings still in front, Margin without its permission yet): macOS refuses both of the polite ways, Margin taking its turn and passing it on, so System Settings came up behind Safari's settings and Margin didn't come back once a step was done. Then by the window server: `OpensOver.fronts` after the first ask, `HostEngine.comesBack` for Margin itself. Seen on a Mac that never had Margin.
- **Started while another app stays in front**, macOS says nothing of the front app, and Margin's panel stayed a level over that app's windows: asked for once, 3 s after the start.
- **Compact and Margin's new tabs:** an app can only open Safari's settings on Extensions, and Safari goes back there a moment after another pane was chosen. So Margin waits for its answer, and presses the pane again until what it looks for is there; three tries, then the person does it with the card beside it.
- **Compact is looked for by its own identifier first.** The name it has in Safari's View menu was read before that, every item of every menu, and Safari 27.0 has no such item there: a second gone on a slow Mac, of the two it had. What was in the way is in the log now. Safari 27.0 also saves the choice under its older name alone (`ShowStandaloneTabBar`), read when the newer one (`TabBarStyle`) isn't there.
- **After the first step Margin still stayed behind** Safari's settings on a Mac that never had it. While they're on Extensions, the
  window server takes no ask for the front from an app without Accessibility (error -13066); with them closed it does. A small app of
  its own was told the same at that very moment, and got in front by opening itself. So does Margin then: `NSWorkspace`'s ordinary
  open, what a click on its Dock icon does, only once the person's step is done. It's looked at until Margin is in front, and the log
  names what was in the way. Hidden by the person, or another app in front by then: left so.
- **On a slow start the card and the way back were both lost** (2027-01-01, one of two runs on a clean Mac): the card was given up when
  Safari had no window within 15 s, or none for a moment, and with it went the look at whether the step is done. It waits two minutes
  for a first window now, and five seconds for one that's gone (the card itself goes at once). The log says when it gives up, and why.
