# Margin's add-on for Firefox finds its next version at `updates.margin.style` (`feat/firefox-updates-itself`, 2026-12-31)

Firefox updates an add-on from Mozilla's store, or from the address in its own manifest. Margin's isn't in the store
(it's signed, not listed), so without an address every new version would have to be added by hand, by everyone.

- **The address goes in before the first signed one is given out.** A copy only ever looks where its own manifest says: one signed
  without it could never be reached.
- **Our own address, beside the Mac's feed,** for the same reason as there: it can't change, and a repository can move.
  The same small server hands the list on, writes nothing down and passes on nothing about who asks.
- **The list is made from the releases on GitHub,** by the workflow that makes the Mac's feed. Nobody edits it, and only a release
  whose add-on Mozilla signed is offered. Something wrong there never holds back the Mac's feed.
- **Nothing more is told than has to be.** Firefox can fill the add-on's version, the system and the language into such an address, if it
  asks for them (`%ITEM_VERSION%` and others). Margin's asks for none. The privacy page says what Firefox sends anyway.
- **Tried** with a stand-in add-on in Playwright's Firefox 159, windowless, with the address answered on this Mac by the site's own code
  and Mozilla's signature not asked for: the next version came in by itself. A file with another hash, one for a newer Firefox and an older version
  were left alone. Not tried: a signed one, in everyday Firefox, from the site itself. That takes two signed versions, so the first
  release after 0.2.0 is the first real one.
- **Mozilla's checker** takes the address for an add-on given out by its maker (`--self-hosted`). The signing script stops if a signed one
  comes back without it.

Not chosen: Mozilla's store, which would update it too, but shows the add-on to people who don't have Margin.app yet, and has its own review
for each version. It stays open for later.
