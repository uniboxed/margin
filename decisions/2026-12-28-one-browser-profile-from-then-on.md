# Chrome's pages open in the same profile each time (`fix/browsers`, 2026-12-28)

On the Mac a space names no profile of Chrome, Edge, Brave or Firefox, and its pages opened in the linked copy with the smallest id. With two profiles that have
Margin, which one it was depended on which were linked, so a page could be signed in to the other account.

- **The first profile used is the one from then on**, kept per browser in Margin's own defaults (`MarginBrowserProfiles`). One rule for both askers, the core and the
  shell: `BrowserCopyKept`, which the core asks for by `Ports::first_profile`.
- **Not linked while another is:** waited for 4 s, so neither a start nor its link down for a moment changes it. Then the other one is kept instead: that profile is
  gone, or not opened by its browser any more.

## Left

- Choosing a profile per space (`follow-ups.md`): it takes which folder each copy is in, starting that one, and a way to change a space's profile.
