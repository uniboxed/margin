# Settings' search field stands in the theme's own column (`feat/arcadia-library`, 2026-12-30)

The front page's search field (2026-12-29) was centered at 640 px by inline styles, whatever the theme's page did: in a
wide window it stood up to 330 px right of its settings in about half the themes, and past their edge. It now sits in a
holder (`.settings-front`) that's a child of the settings pane, so it takes the column the theme gives its heading and
settings, 760 px at most. Themes whose cards have padding of their own place the holder in their `parts/settings.css`.
Transit Map's search icon, black on its dark field, takes the placeholder's color.
