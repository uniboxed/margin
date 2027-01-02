# Error reports say only where in Margin it went wrong, and go out only after a yes (`fix/chrome-wakes-margin`, 2027-01-02)

The maintainer asked for some way to learn of errors on other people's Macs, without any of their data and without anything that
says who they are. Until now a setup that went wrong on a friend's Mac was known only because the friend told it.

- **A report is a place in Margin's own code**, how often, and the versions of Margin and macOS: `HostEngine.swift:2121`, three
  times, 0.2.2, 27.3.1. The line of code says what went wrong well enough, and a place can't have anybody's words in it. The log's
  text stays on the Mac: it has ids and numbers, and now and then what macOS or a browser said.
- **Four kinds**: a warning in the log, the card that says a page or an app couldn't be shown, an error in the scripts of Margin's
  window, and a crash (the places in Margin's own file, out of macOS's report).
- **Checked twice.** The app can't make a report of anything else, and the server throws away a whole report with anything else in
  it. A test holds the two to the same rules.
- **No number for a Mac**, not even one that changes. So we can't say how many Macs an error is on, only how many reports it's in.
  That's the price, and it's fine.
- **Asked, not assumed.** Margin says it has no analytics, and its pages say what goes online. So nothing goes before **Send**, and
  the question comes only once something did go wrong, with the 24 hours after the first start left alone. Closing it is no answer,
  and the next version may ask again. On by default would bring more reports, and would be the one thing Margin sends that nobody
  asked for.
- **Our own small server** (`cloud/errors/`), which keeps counts by day for 180 days and no addresses. A service that collects
  crashes wants an id for each installation and takes the whole report, with the paths, names and device in it.
- **A build from somebody's own Mac** has no address to send to, and never asks.

Left out: errors inside the browser extension, which would need their own place in the store's privacy answers, and Windows, which
isn't out.
