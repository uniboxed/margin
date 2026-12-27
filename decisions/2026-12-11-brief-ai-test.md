# A Brief test must answer correctly for the current settings (`feat/brief-core`, 2026-12-11)

This extends [the AI backends decision](2026-12-11-brief-ai-backends.md), step 2 of [the Brief](../docs/BRIEF.md).

The schema alone accepted a negative answer and any short word. The core now checks both expected values for Test.
A provider’s normal answers still use the schema of the question asked.

- Two presses while a test is in flight share one request. A change to a tier clears its result in every window.
  A key change does the same for both tiers using that provider. A detached request may still finish at the provider,
  but its result cannot reappear, even after switching back. Only windows that asked get a test’s answer.
- A failed settings write leaves the last saved choice in use. Replacing a key updates its Keychain item in place
  so a failed replacement does not first delete the old key. The app reports a refused deletion.
- On this Mac, the real off-screen Settings page passed with Apple’s model and with a loopback HTTP fixture that
  checked the selected model and schema. A temporary Keychain item passed save, replace, refusal of a multiline
  replacement and removal. No personal browsing data or API credentials were used.
- The ordinary tests use stand-ins. The live checks and remaining provider checks are in [the test guide](../docs/BRIEF.md#checking-the-ai).
  A passing test says nothing about the accuracy of a daily Brief. Its sources and writing pipeline are still ahead.
