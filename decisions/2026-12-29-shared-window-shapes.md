# Leave unused window shapes out of a look’s style sheet (`fix/spaces-room-b`, 2026-12-29)

Aero reached 256,251 characters. A look needs five percent of the sheet free for changes to the shared window.
The build now uses the same selector reader that separates the parts to leave out shared layout rules for
shapes the look never takes. It keeps the other branches of a selector list and leaves negative conditions
alone. A window made at run time keeps the shapes it can be given.

Aero also shares the glass, button and spinner paints that several of its parts repeated. Its shorter color
values have the same channels, including alpha. The docked and pulled-out windows matched pixel for pixel
in light and dark in the headless check.
