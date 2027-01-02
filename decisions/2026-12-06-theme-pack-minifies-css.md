# A packed theme's style sheet is minified, so comments don't count against its size limit (`feat/pack-theme-minified`, 2026-12-06)

Arcadia's readable theme.css was 12 bytes under the sanitizer's 256 KB (`LIMITS.cssBytes`) after the preview card's
grow. Margin ships its built-ins minified (2026-12-01, `scripts/build.ts` `builtinThemeCss`), but `npm run theme:pack`
and the checks that pack a built-in (the theme store's cheap check, the reader's round trip, the security suite)
measured the source as written. One more rule in Arcadia would have failed all of them. So the CSS is minified at
packing, rather than Arcadia's comments cut (2026-12-06).

- **`npm run theme:pack`** (`scripts/pack-theme.ts`) packs theme.css minified with the build's minifier
  (`minifyThemeCss`). The folder keeps its copy as written, and the command says the sizes.
- **The check that keeps it the same style sheet** (`scripts/build.ts` `sameStyleSheet`), run on every pack, whoever's
  theme it is: the same tokens in the same order. Only comments, a block's last `;`, whitespace no token needs, and an
  attribute selector's quotes around a plain name may go. Anything else (a descendant combinator's space, a changed
  token, esbuild failing) packs the file as written and says why.
- **The tests read built-ins as Margin ships them:** the security suite (`tests/security/packages.ts`) and the round
  trip check the minified copy. `tests/theme-minify.test.ts` compares rule for rule only while the source fits the
  limit, and always checks `sameStyleSheet`.
- **Not changed:** a folder imported in Settings, or a zip made by hand, is measured as written (the sanitizer's limit
  is on what it's given). The theme guide says so.
- Probed: a 400-byte rule added to Arcadia's source (over the limit by 400 bytes) passes every theme check; it failed
  four before.
