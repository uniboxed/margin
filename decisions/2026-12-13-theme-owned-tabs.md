# Let each theme lay out its tabs (`feat/arcadia-library`, 2026-12-13)

Supersedes `2026-12-13-independent-tab-placement.md`. After trying the four
positions on the Mac, the owner preferred the original tabs and swipes.
Restore the UI and theme contract from `86b338cd`, including the page toolbar
handoff from `2026-12-12-toolbar-space-switch.md`. A shared strip changed the
page's usable area, moved controls out of their theme and made the swipe
preview differ from the layout being shown. A theme author can still arrange
the tabs and page directly in the theme's own HTML and CSS.

No preferences or tabs are deleted. The old UI ignores any stored
`tabPosition`. Leave keyboard shortcuts and the toolbar preference as they
were. Check the built overlay and each bundled package against the prior
build and exercise the original switching and resizing paths off screen.

The Mac's log also showed repeated native window moves for Music, and
slow theme messages on both builds. Investigate those separately. Restoring
the previous UI alone cannot establish how smooth a physical swipe feels.
