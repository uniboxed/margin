# The chat's steps come as one block with a random opening (`feat/ask-core`, 2026-12-29)

An AI that helps inside Margin has to say two things at once: a sentence for the person, and what should be done. It writes both in one
answer: plain words, then one block with a step as JSON on each line. Every AI can do that, on a plan, with a key or on a server of one's own;
tools of their own would have been five different ways.

- **The block's opening holds a word nobody can guess**, made anew for each process and told only to the AI. A web page that holds such a
  block, quoted or not, does nothing. Openings, and signs nobody sees, are taken out of all an AI is given to read.
- **The list of steps is closed** (`core/src/chat/steps.rs`). A step does nothing a person's own press couldn't, and becomes the very
  requests that press makes. Every action Margin has is in one table with the step that reaches it, or "by hand only", or "never"; a test
  fails when a new action isn't.
- **Nothing is done before the block is whole.** Half an answer does nothing. What an answer did is one group with one Undo, in the library
  (`undo { group }`) and by each step's own way back in themes and settings.
- **Margin asks, not the AI**: before deleting a space, before twelve pages at once, before an address nobody typed (what an AI has read could
  be carried out in it), before reading a page other than the one in front. The question names what it's about in Margin's words.
- One that can't be read is asked for again once, then said in plain words.
- Antigravity's terms want its own program to do the work, so it's given the same steps as tools. The list, the questions and the undo are
  the same.
