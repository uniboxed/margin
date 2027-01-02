# Settings › Browser on the Mac: the browser web pages open in, and each browser's needs with a fix where Margin has one (`feat/chromium-browsers`, 2026-12-18)

Asked with Chrome's and Edge's hosting on the Mac (decisions/2026-12-18-mac-chromium-hosting.md): a Browser category in
Margin's Settings to choose the default browser (only installed ones), and for each browser whether it's installed, its
extension added and on, and Margin.app linked, with clear fixes.

## What was decided

- **Its own category, Margin.app on the Mac only** (`features.browserChoice`; Browser between Apps and Keyboard, with
  its own icon in every built-in theme). Elsewhere it isn't offered.
- **The choice, "Open web pages in":** Safari, Google Chrome, Microsoft Edge; one not installed is listed "(not
  installed)" and never saved (the page refuses it, the app checks again). Kept in the app's own defaults
  (`MarginDefaultBrowser`, the key Margin's start already read), never in the library's settings (`webBrowser` is
  never kept, as `defaultBrowser`). Choosing one moves every space whose new tabs opened in another browser to it (the
  library's `setSpaceProfile`, its profile none: the browser's first copy linked). Tabs the person has keep the browser
  they opened in: nothing of theirs is reopened elsewhere (their logins, their pages' state are that browser's).
- **Needs as one table** (settings-form.ts `BROWSER_NEEDS`), the same for every browser; a browser says only the facts
  it has (Safari: installed), so a need it doesn't have isn't shown. In order: installed; Margin.app registered with
  it (its native messaging host file names a connector that exists, this build's, and allows Margin's extension);
  Margin added and on (any profile in its `Local State` with Margin's extension and no reason to be off); its toolbar
  hidden in full screen (View › Always Show Toolbar in Full Screen off in the profiles Margin is on in); not open outside
  Margin; linked. Each row a ✓ or ✗ sentence; a fix only where Margin can make it:
  - **Register Margin.app with Chrome** writes the host files again (`margin-connector --install`).
  - **Open Chrome's Extensions page** opens `chrome://extensions` (`edge://extensions`) in that browser, where the person
    adds Margin (Load unpacked until the store listing) or turns it on. It runs outside Margin after that.
  - **Quit Chrome** asks a browser the person opened to quit, as its own Quit (its questions are the person's), so Margin
    can start it. Never the instance Margin started.
  - The toolbar setting has no button: it's the browser's own menu item, and Margin never writes its files.
- **Read, never written:** the browser's files are read when Margin comes in front, when a Chrome or Edge copy links
  or goes, and after a fix (1 s and 3 s on); the page draws what was read last (`browserSetup`, never kept).

## Where

`app/shared/ui/settings-form.ts` (the fields, `BROWSER_NEEDS`, `browserList`, `browserFixOf`), `actions.ts`,
`view-model.ts`, `host-app.ts` (`browser.fix`), `behaviors/settings.ts`, the five built-in themes' category icon;
`app/engines/chromium/mac/ChromiumSetup.swift` (the reads), `app/platforms/macos/shell/ShellBrowsers.swift` (the
choice, the facts, the fixes), `ShellHosted.swift` (the setting), `HostedSession.swift` (`browser.fix`).

## Left

The extension's store link once it's listed (the Extensions page and Load unpacked until then); an Edge row that tells
"Allow extensions from other stores" apart; per-space browser choice (the library has it; Settings sets them all).
