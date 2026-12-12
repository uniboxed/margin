# Start the prepared switch from a shown Safari tab (`feat/page-toolbar`, 2026-12-12)

Both Mac runs of 48937052929 saw the loader change to TextEdit and then disappear in the
prepared switch test. Delaying the fake extension's first tab reply by 180 ms reproduced the same
sequence locally. The log showed the still-pending Safari request cancelled by the switch back.

The fake reports `hostShow` before it replies. The session yields the queue during that request
(`session/requests.rs`, `ask_show`), so `idle()` can return while Safari is still loading. Wait for
the requested item and tab, the hosted Safari window and the open page area before measuring the
switch. Use the same precondition for the return and second tab before testing the mini player.
Keep the no-loader assertion, timing measurement and production switching logic unchanged.
