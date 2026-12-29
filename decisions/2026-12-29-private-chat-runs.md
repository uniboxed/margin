# A chat waits for a private session and forgets its working files (`feat/ask-core`, 2026-12-29)

This clarifies `2026-12-29-chat-steps-in-one-block.md` and `2026-12-29-chat-is-a-machine-in-the-core.md`.

- A version check must succeed before the program can receive a question. Its first replies also have to accept
  the settings Margin needs for this session. A failed check leaves the person's words here for another try.
- A complete block needs its closing fence. An answer can end cleanly at a length limit while the next step is
  still missing. A broken line holds back the whole block for one repair.
- A program can write copies even with its usual history switched off. It works in a fresh folder under
  `Chat/runs`. Margin clears it on close, on the program's last write and at the next start after a crash.
  The separate sign-in in `Chat/grok/home` stays. Only its `sessions` folder goes.
- A talk keeps a flag when page text went to the AI. This keeps the question before a web search in force
  when somebody opens the talk again. An older talk without the flag gets the same protection.
- Tests use made-up program replies and folders, including a write after a request to quit. What each real
  program leaves behind on its next update still needs checking with a test account.
