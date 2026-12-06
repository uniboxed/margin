# Arc's sidebar: no spinner in a loading row, a search's tab named by its words (`fix/arc-tab-loading-title`, 2026-12-06)

Tirth, 2026-12-06, comparing Margin with Arc in a screen recording: in Arc a search doesn't put a round loader in the
sidebar's row, and its tab says "text", where Margin's said "text - Google Search" with a spinner in the icon's place.

**Decided:**
- Arcadia's loading rows keep their icons: the small spinner in the icon's place is gone. The row still carries
  `busy` (a theme may use it), and the page's own load still shows as the pill in the frame's top strip. The other
  themes keep their own marks (Neubrutalism's blinking icon box, Pixel's, Material's spinner): they aren't Arc's look.
- A page of an engine's search results (Safari's engines: Google, Bing, DuckDuckGo, Ecosia, Yahoo: the hosts and paths
  `searchEngineOf` knows) is named in the sidebar by what was searched for (`searchQueryOf`: `q`, Yahoo's `p`, spaces
  trimmed). It's the view model's rule, so every theme's tab, pin and favourite rows get it. A name the person gave
  still comes first; any other page, or a results page with no words, keeps its title. The tab's own title and address
  are unchanged everywhere else (history, the palette's rows, the address).
