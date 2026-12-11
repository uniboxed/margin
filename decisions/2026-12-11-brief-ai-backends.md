# The Brief's AI: the person's own, requests made and answers read in the core (`feat/brief-core`, 2026-12-11)

docs/BRIEF.md §5, step 2. margin-core's `brief/ai/` makes every call and reads every answer; the platform only sends.
- **Backends:** Claude Code and Codex (the installed CLIs, their own sign-in: Margin never reads it), the Anthropic,
  OpenAI, Google and OpenRouter APIs (a key in the Keychain, put into the request by the platform: a key never crosses
  into the core or a file), a server on this machine (Ollama, LM Studio: `http://127.0.0.1:<port>` only, never another
  host), and the on-device model. Each tier (small, large) picks one; `brief/ai.json` keeps the choice, never a key.
  Nothing is chosen at first: no Brief runs without the person picking.
- **One schema subset for all:** every schema is the strict shape every backend takes (each object closed, every
  property required, null where one may be missing; `schema::strict_ok`). Margin's bounds (`maxLength`, `maxItems`,
  `minimum`, `maximum`) live in the same schema but are taken out of what's sent, since most backends refuse them in an
  output format, and the answer is held to them here. An answer that doesn't fit is refused with the place it went
  wrong, never patched; JSON is read whole or from one fence, never dug out of prose.
- **Requests, as each provider documents them (2026-12):** Anthropic's Messages API with `output_config.format`,
  `anthropic-version: 2026-10-21` (no sampling fields: that version refuses them); OpenAI's Responses API, strict
  `json_schema`, `store: false` (nothing kept on their side); Gemini's `generateContent` with
  `generationConfig.responseFormat` (the model's id checked before it goes into the address); OpenRouter's and a local
  server's Chat Completions with `response_format`. Default models, each changeable in Settings: `claude-haiku-5-5` and
  `claude-opus-5-5`; `gpt-6-luna` and `gpt-6.3-astra`; `gemini-3.5-flash-lite` and `gemini-3.8-flash`; OpenRouter and a
  local server take the person's.
- **The CLIs, told to use no tools where they can be:** Claude Code with `--tools ""`, `--strict-mcp-config`,
  `--setting-sources ""`, `--no-session-persistence` and `--json-schema`; Codex in its read-only sandbox, its user
  config and rules not loaded, web search off, no session kept, `--output-schema` in a file. Codex can't be told to
  have no shell: a read-only sandbox in an empty folder is the bound, and the verifier (step 3) keeps any answer to its
  sources. What a CLI prints may echo the material (Codex prints the prompt): only the answer and an `Error` line are
  read, and the platform logs none of it. Unknown `--disable` feature names stop Codex, so none are passed.
- **Errors in the provider's own words**, capped, controls removed, and anything shaped like a key cut out
  (`sk-…`, `AIza…`, long tokens with digits). Each failure has a kind (`sign-in`, `no-key`, `rate-limited`,
  `refused`, `too-long`, `shape`…) and whether asking once more can help.
- **Seen by hand (2026-12-11):** Codex 0.172.0 answered in its schema in an empty folder. Claude Code 2.1.334's sign-in
  on this Mac had ended, so its answer's shape (`is_error`, `result`, `structured_output`) is from that run and from the
  tool itself; seen whole once it's signed in again. The APIs need the person's keys and aren't run here; Settings'
  Test runs each. Gemini CLI isn't installed here: left out until it can be run by hand.
- **Tests:** `ai/fake.rs` answers as each backend does, so every later stage's tests also run the real request builder
  and reader.
- **The Mac's side (BriefAI.swift):** it does what a call says and nothing else. HTTP through an ephemeral URLSession,
  the key read from the login keychain (service "Margin Brief AI", one account per provider, this Mac only; Margin.app
  has no keychain group, so the data-protection keychain isn't open to it) and put into its header there. A CLI is found
  where the person's tools are (`~/.local/bin`, Homebrew's, `/usr/local/bin`, npm's, bun's, volta's, then the app's
  PATH; only `claude` and `codex`), run in a new 0700 folder removed after, stdin written and closed with SIGPIPE off
  (a tool that never reads it can't stop Margin), output read as it comes, killed at its time limit (SIGKILL 5 s
  later if it won't stop). The on-device model (macOS 26+) gets Margin's schema as its own (`DynamicGenerationSchema`,
  properties in `required`'s order); a field it leaves out where null is allowed reads as null in the core's check.
- **Seen by hand through the real runner (2026-12-11, `MARGIN_BRIEF_AI_LIVE=codex,on-device,claude-code
  tools/app-tests/run.sh unit`):** Codex and the on-device model answered the Test in its schema (the on-device one in
  about 2.5 s); Claude Code was found and run, and its ended sign-in came back as "Claude Code isn't signed in: run
  claude in Terminal to sign in (…)". The keychain's save, replace, refusal of an empty or multi-line key, read and
  remove were run with a throwaway account. The unit checks never ask an AI and never touch the keychain.
- **Settings › Brief:** a category of its own, in Margin.app's window on the Mac only (`features.briefAi`;
  ui/brief-settings.ts), each theme drawing its icon. A choice per tier ("Quick work", "Writing the Brief"; "Not
  chosen" at first), the model line under it, Choose the model…, Choose the port… (a local server), and Test, whose
  line says what came of it in the provider's words. Keys, for the providers chosen or with one kept: Add, Replace,
  Remove. Every request the page makes carries ids only (`brief.ai.*`, the core's `brief` route to ShellBrief.swift):
  a model's name, a port and a key are typed in Margin.app's own prompt (a key in a secure field), so a key never
  passes through a page. Choosing OpenRouter or a local server asks for the model first; cancelled, nothing changes.
  Whether a key is kept is read from its Keychain item's attributes, never the key itself. Windows' window offers no
  Brief settings yet (its route answers nothing).
