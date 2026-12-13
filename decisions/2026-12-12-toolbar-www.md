# Shorten the website address in the normal toolbar (`feat/arcadia-library`, 2026-12-12)

The normal toolbar drops one leading `www.` from the displayed host across themes.
Keep other subdomains, ports and any visible path or query. Leave a domain like
`www.com` intact. Developer Mode and the tooltip show the full address without
credentials. Copy URL, address editing, site settings and color matching still use
the original address.
