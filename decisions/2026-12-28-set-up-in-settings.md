# Margin is set up in Settings › Browser, and the hidden set-up window is gone (`fix/shell`, 2026-12-28)

The set-up window opened only with Option held, and nothing said so. It was from before Margin had a window of its own: Safari only, "Chrome
and Edge are coming later", nothing about the permission without which Margin shows nothing, and a button that opened the very Safari Margin
then had to quit.

**Decided:**

- **One page, Settings › Browser.** It had the browser and what each needs already. Its first row is now Margin's own permission from macOS,
  with a button to the page of System Settings that has it (another one from macOS 27.3: `SystemSettings.swift`). Safari's rows say whether
  Margin works on every website.
- **Opened at a new person's first start** when the permission is missing, beside their space's card, and by the app menu's **Set Up Margin…**
- **The window is removed** (`ViewController.swift` is a stand-in for the converter's), and Option does nothing as Margin opens. Its steps for
  Safari's own windows (new tabs, ⌘T, the tab bar, Karabiner) are about a Safari Margin doesn't use. Its folder question for Safari's
  profile names comes up by itself when a space needs a name (the `safari-profile` notice).

**Left:** the copy in Safari still reports ⌘T and new tabs (`onboarding.ts` `reportEvent`), which nobody reads now.
