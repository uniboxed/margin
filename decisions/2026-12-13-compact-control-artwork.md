# Share drawings across the compact controls and render one icon per Library section (`feat/arcadia-library`, 2026-12-13)

The compact toolbar, action menus and command bar share a 24-point set of line and solid drawings. The artwork
is original SVG, informed by the supplied captures and the local visual study. The other themes keep their own
marks. Only commands in use produce an image, cached by name, ink and artwork. The toolbar chooses the incoming
theme's set when a Space changes. Website results have a globe and the field reserves the same width for a
favicon and a search symbol. Media actions unavailable for a source occupy disabled slots without a binding.

The Library used to instantiate several drawings for each section and hide all but one with CSS. Section flags
let the template instantiate just that button's SVG. Under the same headless WebKit fixture, the rail went
from 27 SVGs and 412 descendant elements to 7 SVGs and 100 descendants. This counts elements, not process memory.

The installed 1.177.0 drawing-board motion data agrees with the earlier 1.176.1 study. Its tilt peaks 10 and
17 frames into a 34-frame movement at 60 fps. The sketch compresses on the first tilt. Drive this and Link Routing
from the rail's existing CSS selection clock, respecting reduced motion. Button feedback moves only the symbol
on press and release. Selection timing comes from the animation data. Button feedback and routing are design
choices. Static metadata cannot establish a live app's input latency or when it triggers every effect.

Checked the rendered controls and motion in isolated WebKit and Chromium, including reduced motion and unsupported
media actions. The command tests verify both inks, the theme boundary, shared drawings and the unknown-icon fallback.
