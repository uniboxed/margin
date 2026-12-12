# Give simulated picture-in-picture drags a steady clock (`ci/reuse-queue-checks`, 2026-12-12)

WebKit run 48934671111 missed both corner throws on separate attempts. The panel stopped at the release
point. A 145 ms delay before the last move reproduced the same position (348, 230) locally. When only one
pointer sample remains in the 100 ms velocity window, the real gesture logic correctly sees zero speed.

Use the panel's existing clock input for 60 Hz pointer samples and a 150 ms hold for a stationary release.
Resume elapsed time from the release for the real spring animation. Both engines passed with the extra
delay and without it. The delay was only in the temporary reproduction. The production code, velocity
threshold and checks of both corners and stationary positions are unchanged.
