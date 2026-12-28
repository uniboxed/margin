// history.rs: what's recorded and what isn't, one visit for repeated loads, the title filled in, the bounds (age and
// count), deleting and clearing, the file (appended, read back, written whole, a foreign or cut file), the search (the
// bar's rule with the history prior, the bar's own rows left out) and its speed with 50,000 visits; and the shared
// fixture the page's TypeScript checks itself against (tests/fixtures/history-pages.json).

use std::collections::HashSet;
use std::time::Instant;

use serde_json::{Value, json};

use super::*;

const NOW: f64 = 1_764_590_400_000.0; // 2025-12-01, 12:00 UTC
const MIN: f64 = 60_000.0;

fn load(url: &str, title: &str) -> Seen {
    Seen { url: url.into(), title: title.into(), item: Some("t-1".into()), space: Some("s-home".into()), load: true }
}

fn title(url: &str, title: &str) -> Seen {
    Seen { url: url.into(), title: title.into(), load: false, ..Seen::default() }
}

fn none() -> HashSet<String> {
    HashSet::new()
}

fn urls(hits: &[Hit]) -> Vec<&str> {
    hits.iter().map(|h| h.url.as_str()).collect()
}

#[test]
fn only_web_pages_are_recorded() {
    for (url, want) in [
        ("https://github.com/pulls", Some("https://github.com/pulls")),
        ("HTTP://Example.COM:80/a?b=1#frag", Some("http://example.com/a?b=1")),
        ("https://example.com", Some("https://example.com/")),
        ("https://café.example/menu", Some("https://xn--caf-dma.example/menu")),
        ("about:blank", None),
        ("about:srcdoc", None),
        ("data:text/html,<p>hi</p>", None),
        ("blob:https://example.com/0b6f", None),
        ("file:///Users/me/notes.html", None),
        ("javascript:alert(1)", None),
        ("safari-web-extension://ABCD-1234/newtab.html", None),
        ("chrome-extension://abcdefghijklmnop/sleep/sleep.html?u=x", None),
        ("margin://settings", None),
        ("ftp://example.com/file", None),
        ("https://user:secret@example.com/", None),
        ("https://user@example.com/", None),
        ("http:///nohost", Some("http://nohost/")),
        ("", None),
        ("not a url", None),
    ] {
        assert_eq!(address(url).as_deref(), want, "{url:?}");
    }
    let long = format!("https://example.com/{}", "a".repeat(URL_MAX));
    assert_eq!(address(&long), None, "too long");
    assert_eq!(page_key("https://example.com/").as_deref(), Some("https://example.com"));
    assert_eq!(page_key("https://example.com/a/").as_deref(), Some("https://example.com/a"));
    assert_eq!(page_key("https://example.com/a#x").as_deref(), Some("https://example.com/a"));

    let mut h = HistoryStore::in_memory();
    for url in ["about:blank", "data:,x", "blob:https://a.example/1", "file:///x", "margin://settings"] {
        assert_eq!(h.seen(&load(url, "T"), NOW), Recorded::Nothing, "{url}");
    }
    assert_eq!(h.counts(NOW), (0, 0));
    assert_eq!(h.seen(&load("https://a.example/x", "A"), NOW), Recorded::Visit);
    let (t, visits) = h.page("https://a.example/x", NOW).unwrap();
    assert_eq!(t, "A");
    assert_eq!(visits, vec![Visit { activity: 0, at: NOW, item: Some("t-1".into()), space: Some("s-home".into()) }]);
}

#[test]
fn repeated_loads_in_a_short_span_are_one_visit() {
    let mut h = HistoryStore::in_memory();
    assert_eq!(h.seen(&load("https://a.example/", "A"), NOW), Recorded::Visit);
    // A reload, a same-page address change and its load, a fragment, a last slash: the same visit, its time moved.
    assert_eq!(h.seen(&load("https://a.example/", "A"), NOW + 1.0), Recorded::Again);
    assert_eq!(h.seen(&load("https://a.example/#top", "A"), NOW + 2.0 * MIN), Recorded::Again);
    assert_eq!(h.seen(&load("https://a.example", "A"), NOW + 5.0 * MIN), Recorded::Again);
    let mut other = load("https://a.example/", "A");
    other.item = Some("t-2".into());
    assert_eq!(h.seen(&other, NOW + 9.0 * MIN), Recorded::Again, "in any tab");
    assert_eq!(h.counts(NOW), (1, 1));
    let (_, v) = h.page("https://a.example/", NOW).unwrap();
    assert_eq!((v[0].at, v[0].item.as_deref()), (NOW + 9.0 * MIN, Some("t-2")), "the latest time and item");
    // Past SAME_VISIT since its last load: a new visit.
    assert_eq!(h.seen(&load("https://a.example/", "A"), NOW + 9.0 * MIN + SAME_VISIT + 1.0), Recorded::Visit);
    assert_eq!(h.counts(NOW), (2, 1));
    // Another page: its own.
    assert_eq!(h.seen(&load("https://a.example/b", "B"), NOW + 30.0 * MIN), Recorded::Visit);
    assert_eq!(h.counts(NOW), (3, 2));
}

#[test]
fn a_title_fills_in_only_as_the_page_loads() {
    let mut h = HistoryStore::in_memory();
    let u = "https://a.example/doc";
    assert_eq!(h.seen(&title(u, "Never loaded"), NOW), Recorded::Nothing, "a page never loaded");
    h.seen(&load(u, ""), NOW);
    assert_eq!(h.page(u, NOW).unwrap().0, "", "no title yet");
    assert_eq!(h.seen(&title(u, "  Doc  "), NOW + 2_000.0), Recorded::Title);
    assert_eq!(h.page(u, NOW).unwrap().0, "Doc", "trimmed");
    assert_eq!(h.seen(&title(u, "Doc"), NOW + 3_000.0), Recorded::Nothing, "the same");
    assert_eq!(h.seen(&title(u, ""), NOW + 4_000.0), Recorded::Nothing, "never emptied");
    assert_eq!(h.seen(&title(u, "(3) Doc"), NOW + TITLE_FILL + 1.0), Recorded::Nothing, "too late");
    assert_eq!(h.page(u, NOW).unwrap().0, "Doc");
    // A load with a title sets it; an empty one keeps it.
    h.seen(&load(u, "Doc v2"), NOW + SAME_VISIT * 3.0);
    h.seen(&load(u, ""), NOW + SAME_VISIT * 3.0 + 1.0);
    assert_eq!(h.page(u, NOW).unwrap().0, "Doc v2");
    let long = "x".repeat(TITLE_MAX + 50);
    h.seen(&load("https://a.example/long", &long), NOW);
    assert_eq!(h.page("https://a.example/long", NOW).unwrap().0.chars().count(), TITLE_MAX);
}

#[test]
fn old_visits_go_and_at_most_keep() {
    let dir = tempfile::tempdir().unwrap();
    let mut h = HistoryStore::beside(dir.path());
    let old = NOW - MAX_AGE - MIN;
    h.seen(&load("https://old.example/", "Old"), old);
    h.seen(&load("https://new.example/", "New"), NOW - MAX_AGE + 10.0 * MIN);
    assert_eq!(h.counts(NOW).0, 2, "not too old yet");
    // Now, a visit: the old one goes (past MAX_AGE), the file written whole without it.
    h.seen(&load("https://c.example/", "C"), NOW);
    assert_eq!(h.counts(NOW).0, 2);
    assert!(h.page("https://old.example/", NOW).is_none());
    h.flush();
    let text = fs::read_to_string(dir.path().join(FILE)).unwrap();
    assert!(!text.contains("old.example"), "gone from the file too");
    // As it's read: what's too old dropped.
    drop(h);
    let mut again = HistoryStore::beside(dir.path());
    assert_eq!(again.counts(NOW + MAX_AGE + MIN).0, 0, "read later: all too old");
    assert!(
        again.take_log().iter().any(|l| l.contains("3 old visit(s) dropped") || l.contains("2 old visit(s) dropped"))
    );

    // At most KEEP: the oldest go first, down to KEEP_AFTER.
    let mut h = HistoryStore::in_memory();
    for i in 0..KEEP {
        h.seen(&load(&format!("https://p{i}.example/"), "P"), NOW + i as f64);
    }
    assert_eq!(h.counts(NOW).0, KEEP);
    h.seen(&load("https://last.example/", "L"), NOW + KEEP as f64);
    assert_eq!(h.counts(NOW).0, KEEP_AFTER);
    assert!(
        h.page("https://p0.example/", NOW).is_none()
            && h.page(&format!("https://p{}.example/", KEEP - KEEP_AFTER), NOW).is_none()
    );
    assert!(h.page(&format!("https://p{}.example/", KEEP - KEEP_AFTER + 1), NOW).is_some(), "the next oldest kept");
    assert!(h.page("https://last.example/", NOW).is_some());
}

#[test]
fn clearing_a_range_and_deleting_a_page() {
    let dir = tempfile::tempdir().unwrap();
    let mut h = HistoryStore::beside(dir.path());
    h.seen(&load("https://a.example/", "A"), NOW - 3.0 * HOUR);
    h.seen(&load("https://b.example/", "B"), NOW - 30.0 * MIN);
    h.seen(&load("https://a.example/", "A"), NOW - 20.0 * MIN);
    assert_eq!(h.counts(NOW), (3, 2));
    // The last hour: two visits; a.example's older visit stays.
    assert_eq!(h.clear(Some(NOW - HOUR), NOW), 2);
    assert_eq!(h.counts(NOW), (1, 1));
    assert_eq!(h.page("https://a.example/", NOW).unwrap().1.len(), 1);
    h.flush();
    let text = fs::read_to_string(dir.path().join(FILE)).unwrap();
    assert!(!text.contains("b.example"), "written whole: what was cleared isn't in the file");
    // A page deleted (its ✕): every visit of it.
    h.seen(&load("https://c.example/x#y", "C"), NOW);
    assert_eq!(h.delete("https://c.example/x/", NOW), 1);
    assert_eq!(h.delete("https://none.example/", NOW), 0);
    assert_eq!(h.delete("about:blank", NOW), 0);
    // All: none left, the file removed.
    assert_eq!(h.clear(None, NOW), 1);
    assert_eq!(h.counts(NOW), (0, 0));
    h.flush();
    assert!(!dir.path().join(FILE).exists());
    let log = h.take_log();
    assert!(log.iter().all(|l| !l.contains("example")), "counts only: {log:?}");
}

#[test]
fn written_as_it_goes_and_read_back() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(FILE);
    let mut h = HistoryStore::beside(dir.path());
    h.seen(&load("https://a.example/", ""), NOW);
    h.seen(&title("https://a.example/", "A"), NOW + 1_000.0);
    h.seen(&load("https://a.example/", "A"), NOW + MIN);
    h.seen(&load("https://b.example/", "B"), NOW + 2.0 * MIN);
    h.flush();
    let text = fs::read_to_string(&path).unwrap();
    let lines: Vec<&str> = text.lines().collect();
    assert_eq!(lines[0], HEADER);
    assert_eq!(lines.len(), 5, "appended: a visit, a title, the same visit again, another: {text}");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(fs::metadata(&path).unwrap().permissions().mode() & 0o777, 0o600, "its user's only");
    }
    drop(h);
    let mut back = HistoryStore::beside(dir.path());
    assert_eq!(back.counts(NOW), (2, 2));
    let (t, v) = back.page("https://a.example/", NOW).unwrap();
    assert_eq!((t.as_str(), v.len(), v[0].at), ("A", 1, NOW + MIN));
    // A line cut short as Margin stopped: skipped, and the file written whole without it.
    drop(back);
    let mut f = OpenOptions::new().append(true).open(&path).unwrap();
    f.write_all(b"[\"v\",\"https://c.example/\",17").unwrap();
    drop(f);
    let mut cut = HistoryStore::beside(dir.path());
    assert_eq!(cut.counts(NOW), (2, 2));
    cut.flush();
    let text = fs::read_to_string(&path).unwrap();
    assert!(text.lines().all(|l| serde_json::from_str::<Value>(l).is_ok()), "{text}");
    assert_eq!(text.lines().count(), 3, "a line per page");
    assert!(cut.take_log().iter().any(|l| l.contains("1 line(s) not read")));
    // A file that isn't Margin's: left unread, set aside, a new one started.
    drop(cut);
    fs::write(&path, "{\"something\":\"else\"}\n").unwrap();
    let mut foreign = HistoryStore::beside(dir.path());
    assert_eq!(foreign.counts(NOW), (0, 0));
    assert!(path.with_extension("jsonl.unread").exists());
    foreign.seen(&load("https://d.example/", "D"), NOW);
    foreign.flush();
    assert!(fs::read_to_string(&path).unwrap().starts_with(HEADER));
}

#[test]
fn the_file_written_whole_once_it_has_grown_past_twice_its_visits() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(FILE);
    let mut h = HistoryStore::beside(dir.path());
    h.seen(&load("https://a.example/", "A"), NOW);
    // A page reloaded often: a line each time, one visit.
    for i in 1..=1100 {
        h.seen(&load("https://a.example/", "A"), NOW + f64::from(i) * 1_000.0);
    }
    h.flush();
    let lines = fs::read_to_string(&path).unwrap().lines().count();
    assert!(lines < 1100, "written whole on the way: {lines}");
    assert_eq!(h.counts(NOW), (1, 1));
}

#[test]
fn searching_by_the_bars_rule_with_the_history_prior() {
    let mut h = HistoryStore::in_memory();
    // github.com visited often and lately; gitlab.com once, long ago; a search's results; a page with no title.
    for d in 0..6 {
        h.seen(&load("https://github.com/", "GitHub"), NOW - f64::from(d) * DAY);
    }
    h.seen(&load("https://gitlab.com/", "GitLab"), NOW - 40.0 * DAY);
    h.seen(&load("https://www.google.com/search?q=git", "git - Google Search"), NOW - HOUR);
    h.seen(&load("https://git-scm.com/book", ""), NOW - 2.0 * DAY);
    h.seen(&load("https://news.example/", "News"), NOW);
    // (Its domain's first label typed: Arc's exact domain boost.)
    let exact = h.search("github", NOW, &none(), &Learned::default(), ANSWER);
    let w = &ranking::WEIGHTS;
    let m6 = 160.0 + 2.0 * 6.0 - 0.01 * 6.0;
    assert!((exact[0].score - (m6 + w.history + w.visits * 6.0 / 9.0 + w.recency + w.exact_domain)).abs() < 1e-9);
    let hits = h.search("git", NOW, &none(), &Learned::default(), ANSWER);
    assert_eq!(
        urls(&hits),
        [
            "https://github.com/",
            "https://gitlab.com/",
            "https://git-scm.com/book",
            "https://www.google.com/search?q=git"
        ]
    );
    let gh = &hits[0];
    assert_eq!((gh.visits, gh.last, gh.title.as_str()), (6, NOW, "GitHub"));
    assert_eq!(gh.key, pick_key("https://github.com"));
    assert!(gh.key.starts_with("hist:") && gh.key.len() == 21 && !gh.key.contains("github"));
    assert!(hits[3].search_page, "a search's results lowered");
    // The score is the rule's: match + history prior + visits + recency.
    let m = 160.0 + 2.0 * 3.0 - 0.01 * 6.0;
    let want = m + w.history + w.visits * 6.0 / 9.0 + w.recency;
    assert!((gh.score - want).abs() < 1e-9, "{} ≠ {want}", gh.score);
    // Fewer asked; none typed; too long; nothing matches.
    assert_eq!(h.search("git", NOW, &none(), &Learned::default(), 2).len(), 2);
    assert!(h.search("  ", NOW, &none(), &Learned::default(), ANSWER).is_empty());
    assert!(h.search(&"g".repeat(QUERY_MAX + 1), NOW, &none(), &Learned::default(), ANSWER).is_empty());
    assert!(h.search("zzz", NOW, &none(), &Learned::default(), ANSWER).is_empty());
    // Never by scattered letters (thousands of pages); inside a word from three letters.
    assert!(h.search("gb", NOW, &none(), &Learned::default(), ANSWER).is_empty());
    assert_eq!(urls(&h.search("hub", NOW, &none(), &Learned::default(), ANSWER)), ["https://github.com/"]);
    // Two words: each in the title or address.
    assert_eq!(urls(&h.search("git book", NOW, &none(), &Learned::default(), ANSWER)), ["https://git-scm.com/book"]);
    // What was learned for the text lifts a page.
    let learned =
        Learned { picks: vec![("git".into(), pick_key("https://gitlab.com"), 1.0)], often: Default::default() };
    assert_eq!(h.search("git", NOW, &none(), &learned, ANSWER)[0].url, "https://gitlab.com/");
}

#[test]
fn the_bars_own_rows_are_left_out() {
    let mut h = HistoryStore::in_memory();
    h.seen(&load("https://github.com/pulls", "Pull requests"), NOW);
    h.seen(&load("https://github.com/", "GitHub"), NOW);
    // An open tab at github.com/ (its key: no last slash): its row, not the history's.
    let offered: HashSet<String> = [page_key("https://github.com/").unwrap()].into_iter().collect();
    assert_eq!(urls(&h.search("git", NOW, &offered, &Learned::default(), ANSWER)), ["https://github.com/pulls"]);
}

/// The page's TypeScript leaves out its own rows' pages and lowers search pages by the same keys and rule
/// (tests/history-search.test.ts): the core's answers for each address, written by this test
/// (`MARGIN_WRITE_FIXTURES=1`) and checked by it.
#[test]
fn the_shared_page_keys_are_the_cores() {
    let list = [
        "https://github.com/",
        "https://github.com",
        "HTTPS://GitHub.com/pulls/",
        "https://github.com/pulls#files",
        "http://example.com:80/a?b=1",
        "https://example.com:8443/x",
        "https://café.example/menu",
        "https://user:pw@example.com/",
        "about:blank",
        "data:text/plain,x",
        "file:///tmp/x.html",
        "safari-web-extension://abc/newtab.html",
        "margin://settings",
        "https://www.google.com/search?q=x",
        "https://www.google.co.uk/search?q=x",
        "https://www.google.com/maps",
        "https://google.com/search?q=x",
        "https://www.bing.com/search?q=x",
        "https://duckduckgo.com/?q=x",
        "https://duckduckgo.com/about",
        "https://www.ecosia.org/search?q=x",
        "https://search.yahoo.com/search?p=x",
        "https://uk.search.yahoo.com/search;_ylt=abc?p=x",
        "https://search.yahoo.com/search/x",
    ];
    let cases: Vec<Value> = list
        .iter()
        .map(|u| json!({ "url": u, "key": page_key(u), "searchPage": address(u).is_some() && search_page(u) }))
        .collect();
    let fixture = json!({
        "about": "margin-core library/history.rs: a page's key (the bar's own rows left out by it) and whether it's a search's results. Written by its test (MARGIN_WRITE_FIXTURES=1); shared/search.ts must say the same.",
        "cases": cases,
    });
    let path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../tests/fixtures/history-pages.json");
    if std::env::var("MARGIN_WRITE_FIXTURES").as_deref() == Ok("1") {
        fs::write(&path, format!("{}\n", serde_json::to_string_pretty(&fixture).unwrap())).unwrap();
    }
    let read: Value = serde_json::from_str(&fs::read_to_string(&path).expect("the shared fixture")).unwrap();
    assert_eq!(read, fixture, "tests/fixtures/history-pages.json is what the core answers (MARGIN_WRITE_FIXTURES=1)");
}

/// 50,000 visits (KEEP) over 20,000 pages with real-looking titles and addresses: each answer well under 20 ms (in a
/// release build, as Margin.app runs it; a debug build is given ten times that).
#[test]
fn fifty_thousand_visits_answered_fast() {
    const WORDS: [&str; 40] = [
        "github",
        "pull",
        "request",
        "issue",
        "docs",
        "guide",
        "rust",
        "swift",
        "safari",
        "margin",
        "news",
        "world",
        "weather",
        "mail",
        "inbox",
        "calendar",
        "photos",
        "music",
        "video",
        "watch",
        "shop",
        "cart",
        "order",
        "travel",
        "tokyo",
        "paris",
        "recipe",
        "pasta",
        "bread",
        "garden",
        "review",
        "release",
        "notes",
        "api",
        "reference",
        "forum",
        "thread",
        "blog",
        "post",
        "settings",
    ];
    const HOSTS: [&str; 12] = [
        "github.com",
        "docs.rs",
        "developer.apple.com",
        "news.example.com",
        "mail.example.com",
        "www.youtube.com",
        "shop.example.org",
        "travel.example.net",
        "recipes.example.com",
        "forum.example.io",
        "blog.example.dev",
        "www.wikipedia.org",
    ];
    let mut h = HistoryStore::in_memory();
    let pages = 20_000u64;
    let start = NOW - 80.0 * DAY;
    for i in 0..KEEP as u64 {
        // (Every page once, then again in a shuffled order: never twice within SAME_VISIT.)
        let p = if i < pages { i } else { i.wrapping_mul(7919) % pages };
        let r = p.wrapping_mul(2_654_435_761);
        let host = HOSTS[(r % 12) as usize];
        let (a, b, c) = (WORDS[(r >> 4) as usize % 40], WORDS[(r >> 10) as usize % 40], WORDS[(r >> 16) as usize % 40]);
        let url = format!("https://{host}/{a}/{b}-{p}?ref={c}");
        let title = format!("{} {b} {c} — {p}", a[..1].to_uppercase() + &a[1..]);
        // (Each a new visit: an hour and more apart.)
        h.seen(&load(&url, &title), start + i as f64 * 2.0 * MIN);
    }
    let now = start + KEEP as f64 * 2.0 * MIN;
    assert_eq!(h.counts(now).0, KEEP);
    let budget = if cfg!(debug_assertions) { 200.0 } else { 20.0 };
    let mut worst: f64 = 0.0;
    for q in ["g", "gi", "git", "github pull", "docs rust", "e", "news world", "tok", "zzzz", "settings", "a", "ex"] {
        // (Its fastest of up to five, asked again only while it's over: a search keeps nothing for the next one, and on
        // a busy Mac one answer took anything from 51 to 491 ms, 2026-12-28. Slow code is over all five times.)
        let mut ms = f64::INFINITY;
        for _ in 0..5 {
            let t = Instant::now();
            let hits = h.search(q, now, &none(), &Learned::default(), ANSWER);
            let took = t.elapsed().as_secs_f64() * 1000.0;
            eprintln!("history: {q:?}: {} page(s), {took:.2} ms", hits.len());
            assert!(hits.len() <= ANSWER);
            ms = ms.min(took);
            if ms < budget {
                break;
            }
        }
        worst = worst.max(ms);
        assert!(ms < budget, "{q:?}: {ms:.2} ms (budget {budget} ms)");
    }
    eprintln!("history: 50,000 visits, 20,000 pages: the slowest answer {worst:.2} ms");
}

/// Privacy: the log says counts only. Every line Margin's history and the session's visits put in the log (history.rs
/// `log.push`, the writer's `fail`; visits.rs `note`) is read from the source and checked for an address, a title,
/// what was typed or a page's key among what it prints.
#[test]
fn the_log_says_counts_only() {
    let sources = [
        ("history.rs", include_str!("history.rs")),
        ("session/visits.rs", include_str!("../session/visits.rs")),
        ("library/object.rs", include_str!("object.rs")),
    ];
    let mut seen = 0;
    for (file, text) in sources {
        for call in ["log.push(", "fail(\"", ".note(", "Note::note("] {
            for (at, _) in text.match_indices(call) {
                let end = text[at..].find(");").map_or(text.len(), |e| at + e);
                let said = &text[at..end];
                seen += 1;
                for word in ["url", "title", "query", "key", "address", "seen.", "payload"] {
                    let hit = said.match_indices(word).any(|(i, _)| {
                        let before = said[..i].chars().next_back().is_none_or(|c| !c.is_alphanumeric() && c != '_');
                        let after =
                            said[i + word.len()..].chars().next().is_none_or(|c| !c.is_alphanumeric() && c != '_');
                        before && after
                    });
                    assert!(!hit, "{file}: a log line with {word:?} in it: {said}");
                }
            }
        }
    }
    assert!(seen >= 8, "the log lines found: {seen}");
}

#[test]
fn activity_follows_the_visit_across_reload_compaction_and_clear() {
    let mut h = HistoryStore::in_memory();
    let url = "https://example.org/movie";
    assert!(!h.mark_activity(url, "t-1", "video", NOW));
    h.seen(&load(url, "A movie"), NOW);
    assert!(!h.mark_activity(url, "t-other", "audio", NOW));
    assert!(h.mark_activity(url, "t-1", "video", NOW));
    assert!(h.mark_activity(url, "t-1", "download", NOW));
    assert!(!h.mark_activity(url, "t-1", "video", NOW));
    h.seen(&load(url, "A movie"), NOW + MIN);
    assert_eq!(h.activity("media", "MOVIE", NOW + MIN)[0]["kind"], "video");
    assert!(h.activity("media", "something else", NOW + MIN).is_empty());
    assert_eq!(h.activity("downloads", "", NOW + MIN)[0]["kind"], "request");
    let saved = h.book.text();
    let mut other = HistoryStore::in_memory();
    for line in saved.lines().skip(1) {
        assert!(other.book.replay(&serde_json::from_str(line).unwrap()));
    }
    assert_eq!(other.activity("downloads", "", NOW + MIN).len(), 1);
    other.clear(None, NOW + MIN);
    assert!(other.activity("media", "", NOW + MIN).is_empty());
    assert!(!other.mark_activity(url, "t-1", "video", NOW + MIN));
}

#[test]
fn every_page_visited_newest_first_for_view_history() {
    let mut h = HistoryStore::in_memory();
    h.seen(&load("https://docs.example/api", "The API reference"), NOW - 60.0 * MIN);
    h.seen(&load("https://news.example/", "News"), NOW - 30.0 * MIN);
    h.seen(&load("https://news.example/", "News"), NOW);
    h.seen(&load("https://a.example/", "A"), NOW - 20.0 * MIN);
    let urls = |rows: Vec<Value>| rows.iter().map(|r| r["url"].as_str().unwrap().to_string()).collect::<Vec<_>>();
    let all = h.activity("pages", "", NOW);
    assert_eq!(
        (all[0]["kind"].clone(), all[0]["at"].as_f64()),
        (json!("page"), Some(NOW)),
        "each once, its last visit"
    );
    assert_eq!(urls(all), ["https://news.example/", "https://a.example/", "https://docs.example/api"]);
    assert_eq!(urls(h.activity("pages", "reference docs", NOW)), ["https://docs.example/api"], "every word, any order");
    h.delete("https://news.example/", NOW);
    assert_eq!(h.activity("pages", "", NOW).len(), 2);
}

#[test]
fn preview_and_quick_visits_are_distinct_and_clear_with_history() {
    let mut h = HistoryStore::in_memory();
    let card = "https://preview.example/path";
    let quick = "https://quick.example/";
    h.seen_on(&load(card, "Page in a card"), NOW, "preview");
    h.seen_on(&load(quick, "Separate window"), NOW, "quick");
    h.seen_on(&load("file:///tmp/private", "Ignored"), NOW, "quick");
    h.seen(&load(card, "A later visit"), NOW + MIN);
    assert_eq!(h.activity("preview", "preview.example", NOW + MIN)[0]["url"], card);
    assert_eq!(h.activity("quick", "", NOW + MIN).len(), 1);
    assert!(h.activity("media", "", NOW + MIN).is_empty());
    let mut replay = HistoryStore::in_memory();
    for line in h.book.text().lines().skip(1) {
        assert!(replay.book.replay(&serde_json::from_str(line).unwrap()));
    }
    assert_eq!(replay.activity("quick", "separate", NOW + MIN)[0]["url"], quick);
    replay.delete(card, NOW + MIN);
    assert!(replay.activity("preview", "", NOW + MIN).is_empty());
    replay.clear(None, NOW + MIN);
    assert!(replay.activity("quick", "", NOW + MIN).is_empty());
}
