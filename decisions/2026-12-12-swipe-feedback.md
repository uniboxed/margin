# Make sidebar swipe feedback selectable and responsive to speed (`feat/arcadia-library`, 2026-12-12)

This updates the haptic behavior in 2026-12-09-sidebar-smooth-consistent.md. The existing
alignment tick at halfway was easy to miss on slow swipes. Keep it as Subtle. Offer Off
and default to Enhanced under Appearance on hosts with trackpad haptics. Use the same
preference for all themes that opt into swipe feedback. Leave the color picker and split
divider settings alone.

Enhanced uses the existing wheel samples and the displacement already used for drawing.
A slow swipe gives an alignment cue at a quarter of the width and a level change at halfway.
For a flick, request the level change early while fingers are down and consume the later
crossings. A reversal through 44% rearms the halfway cue. At a boundary without a neighbor,
use the same 24 pt of rubber-band travel that arms the new-space pull. Separate Enhanced
cues by at least 70 ms. No delayed pulses, recurring tasks, extra permissions or changes to
the switch decision.

Verify patterns in unit tests and the settings form and gesture path in WebKit and Chromium.
Start a slow swipe from rest when checking both cues. Catching a spring past the quarter mark
should skip that cue. The app requests native patterns through the existing bridge. Only
physical testing can establish how distinct the patterns feel. macOS controls their strength
and may suppress them, especially if a flick has ended before the request arrives.
