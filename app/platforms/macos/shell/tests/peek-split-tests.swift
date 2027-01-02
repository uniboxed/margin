// The preview card over a split (docs/PEEK-SPLIT.md §2 and §4 together), part of tests.swift's run, on split-tests.swift's
// rig with peek-session-tests.swift's hands. The split stays as it is under it, whichever of its panes had the keys and
// whichever one's link was pressed.
import AppKit
import Foundation

func peekSplitTests() {
    let echo = Diagnostics.echo
    Diagnostics.echo = { _ in }
    defer { Diagnostics.echo = echo }
    let s = SplitRig()
    defer { s.ends() }
    s.window.cardRect = CGRect(x: 400, y: 160, width: 900, height: 650)
    s.opens("e")
    s.previews("https://d.example/")
    s.asks("peek.split")
    s.shows("peek: Open in Split View: its page beside the one it was over, the card gone", "d", "e")
    s.opens("TextEdit", "a")
    s.splits("a", "TextEdit")
    s.previews("https://docs.example/")
    s.shows("peek over a split: the card over both panes, with the keys, each in its part", "card", "TextEdit", "a")
    let did = s.during { s.asks("closeTab") }
    s.shows("peek over a split: ⌘W: the split as it was, the keys with the pane that had them", "TextEdit", "a")
    check("peek over a split: ...nothing of the split closed", asks(did, "hostClose").isEmpty && s.panes("a") == ["a", "TextEdit"], "\(did.asked) \(s.panes("a"))")
    s.previews("https://docs.example/")
    s.window.layout = PageLayout(left: 320, top: 8, right: 8, bottom: 8, radius: 6, radii: [6, 6, 6, 6], width: 1512, height: 949, mode: "fullscreen")
    s.window.cardRect = CGRect(x: 440, y: 160, width: 860, height: 650)
    s.r.run { s.r.session.pageRectChanged(s.window) }
    s.shows("peek over a split: the sidebar made wider: all three in their new places, the keys with the card", "card", "TextEdit", "a")
    s.pressesAround()
    s.shows("peek over a split: a press on the dimmed page: the split as it was", "TextEdit", "a")

    // Its window made anew, and by Safari behind its other one (as on a Mac, 2026-11-21: the page's own window lay over the
    // card's upper half).
    s.picks("a")
    s.w.clock += HostedSession.cardIdle + 1
    s.r.run { s.r.session.sweepRestoredSafariWindows() }
    let made = s.r.links.onNewWindow, page = s.number("a")
    s.r.links.onNewWindow = { id, asked in made?(id, asked); s.w.orderIn(page) }
    s.previews("https://docs.example/")
    s.r.links.onNewWindow = made
    s.shows("peek over a split: its window made behind the page's own: in front of both panes, with the keys", "card", "a", "TextEdit")
    s.opens("b")
    s.shows("peek over a split: another tab: neither the split nor its card", "b")
    s.picks("a")
    s.shows("peek over a split: ...the split again, its card over it", "card", "a", "TextEdit")
    s.pressesAround()

    // A link in the split's second page, which has a Safari window of its own (refused on 2026-11-21 as not Margin's).
    s.joins("b", "a")
    let second = s.r.session.safariWindows[SafariKey("s-default", .pane(1))] ?? 0
    let answer = s.previews("https://docs.example/", in: second)
    s.shows("peek over a split: a link of its second page: the card over the split", "card", "b", "a", "TextEdit")
    check("peek over a split: ...taken as that page's",
          answer == true && second != 90 && s.r.session.cards["s-default"]?.opener == s.item("b"), "\(String(describing: answer)) \(second) \(s.r.session.cards)")
    s.cardGoes(to: "https://d.example/", "Page D")
    s.cardKey("expand")
    s.shows("peek over a split: expanded: its page alone, whole", "d")
    check("peek over a split: ...the split kept", s.panes("a") == ["a", "TextEdit", "b"], "\(s.panes("a"))")
    s.picks("b")
    s.shows("peek over a split: ...and there again, no card over it", "b", "a", "TextEdit")
}
