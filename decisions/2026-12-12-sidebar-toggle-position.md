# Keep the sidebar toggle in its header (`feat/arcadia-library`, 2026-12-12)

This updates `2026-12-11-page-toolbar.md`. Turning on the page toolbar used to hide the sidebar
toggle and put a replacement on the page. Keep the original control in all five built-in themes.
Only the address and navigation leave the sidebar. Keep the height of the Liquid Glass header
when its navigation capsule goes away so the toggle stays at exactly the same height.

Imported themes can mark their own `sidebar.toggle` button with `m-toolbar-toggle`. If Margin
cannot find a bound header control, it still provides a toggle on the page toolbar.

WebKit and Chromium checks cover both sides, Developer Mode, pinning from a floating sidebar
and the imported theme fallback. Review on a Mac with native window controls remains manual.
