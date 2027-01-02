# Personal add-ons

This page describes a design in development. Personal add-ons and outside tools are unavailable on both systems. See [availability](../decisions/2026-12-29-add-ons-availability.md).

## Proposed controls

Type **New Add-on** in the command bar. Give it a name, choose a page, a search, a space or an action on the page, and save it. **Add Action** adds another. The up arrow moves a step earlier. For mail and a calendar side by side, choose **Go to Work**, **Open page** with the mail address, then **Beside** with the calendar address.

The add-on appears at the foot of the sidebar in every space and theme. Type its name in the command bar to run it there too. **Commands only** leaves it out of the sidebar. A shortcut uses Control, Option and Shift with the letter you choose (Control, Alt and Shift on Windows) while Margin has the keys. Fields keep their own keys.

Right-click the add-on or press its menu button to rename, change, turn off or remove it. For one that appears only in the command bar, type its name followed by **Menu**. Turned-off add-ons keep their menu. Choose **Undo** to take a change back.

With Ask on you can also say “Add a Work button that opens my mail and calendar side by side in Work” or “Add a button to translate this page.” To change one, name it in Ask. A change can keep the same add-on and shortcut even when what it does changes.

Actions run in order without AI. A saved question uses your AI each time, which Margin tells you when you make it. If you haven't connected one, Ask helps you choose. The small bar shows progress and has **Stop**. A question starts a fresh talk. Margin treats page text as reading material and refuses actions after reading it.

Only a press starts work. A second press while it's running doesn't start it twice. Stop leaves completed changes in place. Undo takes back the changes that can be undone together. Margin still asks before a large change or an unfamiliar address. A missing item can't be replaced by a different one. Change the add-on to choose another. Add-ons don't run in private windows.

## Keeping and running an add-on

The library keeps up to 24 records in `addOns`. Each has an id, revision, name of up to 40 characters, icon, placement, on/off switch and optional shortcut letter. Only these display fields and the kind go into a window's state. Bodies are mutually exclusive. An action list holds 1–8 steps and at most 16 KiB, a saved request up to 2,000 characters. The separate code feature supplies its own checker, permissions and card inside this same list. Without that feature the two other forms still work.

`chat/steps.rs` is the only action table. The `add_on` step accepts a name and steps, or a request. An edit or removal names the existing id. The core binds temporary names in item fields to the original library ids. Every press checks the revision and targets again. The hand editor reads page actions from the same table. More complex saved actions can be kept, moved, replaced or removed by hand.

The page starts an action list with `addOn.run`. The core returns one request or confirmation at a time. Each answer to `addOn.next` names its run and window, plus the request or question it answers. The same machinery that handles a talk checks these steps and builds one Undo. This path has no provider. A saved question instead sends `ask.send` with an id and revision. The core retrieves the original text and binds the page in front. A saved action or question can't create another add-on.
