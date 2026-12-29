# Ask keeps one model and Thinking choice per connection (`feat/ask-core`, 2026-12-29)

This extends `2026-12-29-chat-is-a-machine-in-the-core.md`.

- The panel and Settings use the same choices in `ai.json`. The menu uses the connection's current
  list. Reading it sends no question or page. Only levels offered for that model can be chosen.
- Automatic prefers a quick model for ordinary questions. When the person asks to build a theme or
  add-on, it looks for a stronger model first. The same check in `chat::models` grants room for the
  full theme, checking it and correcting it. An unknown model gets the shorter request.
- A named choice stands for every kind of question. If that choice goes away, Ask says so and tries
  Automatic for this question alone. It can retry once before any words or steps. Repeating a step
  could carry out a change twice.
- A saved answer keeps its model and display name. A future change to the menu leaves the name on
  past answers alone. Tests use invented lists and replies. Real accounts can offer different lists.
