# Arc's sidebar: no spinner in a loading row, a search's tab named by its words (`fix/arc-tab-loading-title`, 2026-12-06)

Tirth, 2026-12-06, comparing Margin with Arc in a screen recording: in Arc a search doesn't put a round loader in the
sidebar's row, and its tab says "text", where Margin's said "text - Google Search" with a spinner in the icon's place.

**Decided:**
- Arcadia's loading rows keep their icons: the small spinner in the icon's place is gone. The row still carries
  `busy` (a theme may use it), and the page's own load still shows as the pill in the frame's top strip.
- A loading row with no icon yet (a search just made, a site never seen) shows Arc's placeholder in place of its
  letter: a still rounded square (14 px, 3.5 px corners) in the space's colour at 40% over the row, until its icon
  comes. Read from his second recording (frames at 50 ms): Arc's square is 14 pt, doesn't pulse, and stays about
  1.7 s until Google's icon replaces it. Arc shows it even when the site's icon is known from before; Margin shows a
  known icon at once (its icons are kept per site, not per page load).
- Arcadia's CSS is near its size limit (262144 bytes, theme-guard): about 95 bytes are left. The other
  themes keep their own marks (Neubrutalism's blinking icon box, Pixel's, Material's spinner): they aren't Arc's look.
- A page of an engine's search results (Safari's engines: Google, Bing, DuckDuckGo, Ecosia, Yahoo: the hosts and paths
  `searchEngineOf` knows) is named in the sidebar by what was searched for (`searchQueryOf`: `q`, Yahoo's `p`, spaces
  trimmed). It's the view model's rule, so every theme's tab, pin and favourite rows get it. A name the person gave
  still comes first; any other page, or a results page with no words, keeps its title. The tab's own title and address
  are unchanged everywhere else (history, the palette's rows, the address).
