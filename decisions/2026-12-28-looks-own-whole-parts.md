# A look can own whole parts of Arcadia's window (`feat/looks-own-parts`, 2026-12-28)

The sixteen looks were Arcadia with other colours, type and corners, so they felt like one theme. Each is to have a design of its own for every
part, with the same functions underneath. A look now owns a part by having `<id>/parts/<part>.html`, `<part>.css` or both
(`scripts/look-parts.ts`; the guide is `app/shared/ui/themes/README.md` "Margin's looks").

- **Replaced, not laid over.** Its HTML goes in Arcadia's place, and Arcadia's and the shared looks' rules for the part are left out of its sheet. A
  look with rules over rules had 5 % of its 256 KB left, and had to undo each of Arcadia's before drawing its own.
- **HTML is marked** (`<!-- part: rows -->` in Arcadia's template, taken out of what's built), **CSS isn't**: a rule is a part's when its selector names
  a class or an element only that part has. Marks in the style sheet were the first plan. They'd have meant moving most of 200 KB about, a clash
  with every branch that touches it, and nothing to do about the rules for several parts at once (`:is(.tab, .chip)`), of which now only the
  one branch goes. A new class in a part is that part's with nothing more to do; one Margin draws itself is named in `LOOK_PARTS`, and a test says so.
- **What only sets variables stays,** whatever it names: it's how a look's tokens reach every part, over a space's background too.
- **`looks/bar.css` isn't a part.** It's a shape of the window that a look asks for with `bar`.
- **Nothing gets lost quietly.** An owned part's HTML is read for everything Arcadia's does (actions with their arguments, lists, fields, drags,
  roles, `aria-*`, what it shows) and its CSS for the states Arcadia's knows. What's missing fails `tests/looks-parts.test.ts` with its name and
  place. A look may leave something out with a reason in its own `parts/left-out.json`: one list for all would have had sixteen branches on it.
- **Turned down:** a whole package for each look. Every later fix of Arcadia's would have to be made seventeen times.

Checked: the packages of Arcadia and the sixteen looks, which own nothing yet, are byte for byte what they were. With every part of a look owned and
given back exactly the rules that were cut, no element of its window is drawn differently in WebKit (four of the looks), but for one icon's opacity where two
equal rules changed order.
