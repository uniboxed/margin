// ranking.rs: the command bar's rule (its features, boosts, learned picks and order), and the shared vectors
// (tests/fixtures/ranking.json) the page's TypeScript ranker must answer the same way.

use serde_json::{Value, json};

use super::*;

const NOW: f64 = 1_764_590_400_000.0; // 2025-12-01, 12:00 UTC
const HOUR: f64 = 3_600_000.0;
const DAY: f64 = 24.0 * HOUR;

/// A window's rows (its space Home): tabs open and not, pins, archived pages (one a search's), a search page open,
/// apps and commands (one greyed), as the page makes them.
fn rows() -> Value {
    json!([
        { "key": "tab:t-gh", "kind": "tab", "title": "GitHub Pull Requests", "address": "https://github.com/pulls", "host": "github.com", "open": true, "used": NOW - 2.0 * HOUR },
        { "key": "tab:t-gm", "kind": "tab", "title": "Gmail Inbox", "address": "https://mail.google.com/mail/u/0/", "host": "mail.google.com", "here": true, "open": true, "used": NOW - HOUR },
        { "key": "tab:t-cur", "kind": "tab", "title": "Current page", "address": "https://current.example/", "host": "current.example", "here": true, "open": true, "current": true, "used": NOW },
        { "key": "tab:t-kept", "kind": "tab", "title": "Getting Started · Docs", "address": "https://docs.example/guide", "host": "docs.example", "here": true, "used": NOW - 3.0 * DAY },
        { "key": "tab:t-ddg", "kind": "tab", "title": "docs at DuckDuckGo", "address": "https://duckduckgo.com/?q=docs&t=osx", "host": "duckduckgo.com", "here": true, "open": true, "searchPage": true, "used": NOW - 5.0 * HOUR },
        { "key": "tab:t-cafe", "kind": "tab", "title": "Café Déjà Vu — Menu", "address": "https://café.example/menu", "host": "café.example", "here": true, "open": true, "used": NOW - 6.0 * HOUR },
        { "key": "tab:t-tokyo", "kind": "tab", "title": "東京 Tokyo travel 🍣", "address": "https://travel.example/tokyo", "host": "travel.example", "open": true, "used": NOW - 7.0 * HOUR },
        { "key": "pin:p-cal", "kind": "pin", "title": "Calendar", "address": "https://calendar.example/", "host": "calendar.example", "here": true },
        { "key": "pin:p-lab", "kind": "pin", "title": "GitLab", "address": "https://gitlab.com/", "host": "gitlab.com" },
        { "key": "archive:a-1", "kind": "archive", "title": "Old GitHub issue", "address": "https://github.com/x/y/issues/1", "host": "github.com", "used": NOW - 5.0 * DAY },
        { "key": "archive:a-s", "kind": "archive", "title": "github - Google Search", "address": "https://www.google.com/search?q=github", "host": "google.com", "searchPage": true, "used": NOW - 4.0 * DAY },
        { "key": "app:com:apple:mail", "kind": "app", "title": "Mail" },
        { "key": "app:com:microsoft:VSCode", "kind": "app", "title": "Visual Studio Code" },
        { "key": "app:com:apple:dt:Xcode", "kind": "app", "title": "Xcode" },
        { "key": "cmd:focus-space:work", "kind": "command", "title": "Focus on Work", "of": "work", "words": ["focus on work", "switch to work", "go to work", "open work", "work space"] },
        { "key": "cmd:pin", "kind": "command", "title": "Pin Tab", "words": ["pin tab", "pin", "pin current tab", "save"] },
        { "key": "cmd:flip-split", "kind": "command", "title": "Flip Split View", "disabled": true, "words": ["flip split view", "rotate split view", "horizontal split", "vertical split", "change split direction"] },
        { "key": "cmd:new-window", "kind": "command", "title": "New Window", "words": ["new window", "open new window", "window", "new margin window"] },
        { "key": "cmd:quick-tab", "kind": "command", "title": "New Quick Tab", "words": ["new quick tab", "quick tab", "quick lookup", "mini window", "floating window"] },
        { "key": "cmd:close-tab", "kind": "command", "title": "Close Tab", "closes": true, "words": ["close tab", "close", "archive tab", "close current tab", "exit tab"] },
        { "key": "cmd:clear-today", "kind": "command", "title": "Clear Unpinned Tabs", "closes": true, "words": ["clear unpinned tabs", "close unpinned tabs", "clear tabs", "clear today"] },
        { "key": "cmd:settings", "kind": "command", "title": "Settings", "words": ["settings", "preferences", "options", "open settings"] },
    ])
}

/// A search typed with a space and a folder of two words among the rows (commands.rs makes them so).
fn named(query: &str) -> Value {
    let mut v = search(query);
    let mut all = rows().as_array().cloned().unwrap_or_default();
    all.extend([
        json!({ "key": "cmd:focus-space:ny", "kind": "command", "title": "Focus on New York", "of": "new york", "words": ["focus on new york", "switch to new york", "go to new york", "open new york", "new york space"] }),
        json!({ "key": "cmd:move-to-space:ny", "kind": "command", "title": "Move to New York", "of": "new york", "words": ["move to new york", "move tab to new york", "send to new york"] }),
        json!({ "key": "cmd:pin-to-folder:ml", "kind": "command", "title": "Pin to Machine learning", "of": "machine learning", "words": ["pin to machine learning", "move to machine learning", "add to machine learning", "pin in machine learning"] }),
    ]);
    v["candidates"] = Value::Array(all);
    v
}

/// Pages of Margin's own history the core answered for what's typed (library/history.rs: never one the bar already
/// offers), as the page makes them rows.
fn history_rows() -> Value {
    json!([
        { "key": "hist:00000000000000a1", "kind": "history", "title": "GitHub", "address": "https://github.com/", "host": "github.com", "visits": 12, "used": NOW - HOUR },
        { "key": "hist:00000000000000a2", "kind": "history", "title": "std - Rust", "address": "https://doc.rust-lang.org/std/", "host": "doc.rust-lang.org", "visits": 3, "used": NOW - 2.0 * DAY },
        { "key": "hist:00000000000000a3", "kind": "history", "title": "", "address": "https://gitlab.com/explore", "host": "gitlab.com", "visits": 1, "used": NOW - 30.0 * DAY },
        { "key": "hist:00000000000000a4", "kind": "history", "title": "github - Google Search", "address": "https://www.google.com/search?q=github", "host": "google.com", "searchPage": true, "visits": 2, "used": NOW - HOUR },
    ])
}

/// The window's rows and the history's.
fn with_history(query: &str, extra: Value) -> Value {
    let mut v = input(query, extra);
    let mut all = rows().as_array().cloned().unwrap_or_default();
    all.extend(history_rows().as_array().cloned().unwrap_or_default());
    v["candidates"] = Value::Array(all);
    v
}

fn input(query: &str, extra: Value) -> Value {
    let mut v =
        json!({ "query": query, "now": NOW, "go": null, "suggestions": 0, "learned": null, "candidates": rows() });
    for (k, x) in extra.as_object().cloned().unwrap_or_default() {
        v[k] = x;
    }
    v
}

fn run(v: &Value) -> Vec<Ranked> {
    rank(&Input::from_json(v).expect("an input"), &WEIGHTS)
}

fn keys(rows: &[Ranked]) -> Vec<&str> {
    rows.iter().map(|r| r.key.as_str()).collect()
}

fn score_of(rows: &[Ranked], key: &str) -> f64 {
    rows.iter().find(|r| r.key == key).and_then(|r| r.score).unwrap_or_else(|| panic!("no {key}"))
}

fn search(query: &str) -> Value {
    input(query, json!({ "go": "search" }))
}

fn one(q: &str, title: &str) -> f64 {
    let v = json!({ "query": q, "now": NOW, "candidates": [{ "key": "tab:x", "kind": "tab", "title": title, "open": true }] });
    run(&v).first().and_then(|r| r.score).unwrap_or(f64::NEG_INFINITY)
}

#[test]
fn match_quality_title_then_address_then_letters() {
    // A title's start above another word's start, above inside a word, above letters in order.
    let start = one("git", "GitHub");
    let word = one("hub", "Git Hub");
    let inner = one("hub", "GitHub");
    let letters = one("ghb", "GitHub");
    assert!(
        start > word && word > inner && inner > letters && letters > f64::NEG_INFINITY,
        "{start} {word} {inner} {letters}"
    );
    assert_eq!(one("xyz", "GitHub"), f64::NEG_INFINITY, "no match: not offered");
    // Every typed word must match; an address counts, less than a title.
    let r = run(&input("git pull", json!({})));
    assert_eq!(keys(&r)[0], "tab:t-gh");
    assert!(!keys(&r).contains(&"tab:t-gm"));
    assert!(keys(&run(&input("pulls", json!({})))).contains(&"tab:t-gh"), "by its address");
    // Apps only by a word's start of their name; commands from three letters inside a word.
    assert!(!keys(&run(&input("ode", json!({})))).iter().any(|k| k.starts_with("app:")));
    assert!(keys(&run(&input("code", json!({})))).contains(&"app:com:microsoft:VSCode"));
    assert!(!keys(&run(&input("xcode", json!({})))).contains(&"app:com:microsoft:VSCode"));
    assert!(keys(&run(&input("ndow", json!({})))).contains(&"cmd:new-window"), "three letters inside a word");
    assert!(!keys(&run(&input("ow", json!({})))).contains(&"cmd:new-window"), "two: no");
    // Scattered letters: a command's only when each starts a word of it.
    assert!(keys(&run(&input("nqt", json!({})))).contains(&"cmd:quick-tab"));
    assert!(!keys(&run(&input("nwd", json!({})))).contains(&"cmd:new-window"), "letters inside its words: no");
    assert!(!keys(&run(&input("nq", json!({})))).contains(&"cmd:quick-tab"), "from three letters");
}

/// Return runs a command only for its own name. A word it's also known by, or the start of one, is searched: the command
/// comes right below, above the engine's suggestions, and first once it was picked for that word.
#[test]
fn an_everyday_word_is_searched_the_command_second() {
    for (q, second) in [
        ("save", "cmd:pin"),
        ("window", "cmd:new-window"),
        ("options", "cmd:settings"),
        ("mini", "cmd:quick-tab"),
        ("new tab", "cmd:quick-tab"),
        ("sett", "cmd:settings"),
    ] {
        let r = run(&input(q, json!({ "go": "search", "suggestions": 2 })));
        assert_eq!(keys(&r)[..3], ["go", second, "suggest:0"], "{q}: {:?}", keys(&r));
        assert_eq!(keys(&r).iter().filter(|k| **k == second).count(), 1, "{q}: once");
    }
    for (q, first) in [
        ("settings", "cmd:settings"),
        ("setti", "cmd:settings"),
        ("pin", "cmd:pin"),
        ("quick tab", "cmd:quick-tab"),
        ("new wind", "cmd:new-window"),
        ("open settings", "cmd:settings"),
    ] {
        assert_eq!(keys(&run(&search(q)))[..2], [first, "go"], "{q}");
    }
    let learned = json!({ "picks": [["options", "cmd:settings", 1.0]], "often": {} });
    assert_eq!(
        keys(&run(&input("options", json!({ "go": "search", "learned": learned }))))[..2],
        ["cmd:settings", "go"]
    );
}

/// A space's or folder's name alone, one word or more, is searched, its command right below: "machine learning" and
/// Return pinned the page in front into the folder of that name. With its verb ("go to new york"), it's the command.
#[test]
fn a_spaces_or_folders_name_alone_is_searched() {
    for (q, second) in [
        ("work", "cmd:focus-space:work"),
        ("new york", "cmd:focus-space:ny"),
        ("new yor", "cmd:focus-space:ny"),
        ("machine learning", "cmd:pin-to-folder:ml"),
        ("in machine learning", "cmd:pin-to-folder:ml"),
        ("new york spa", "cmd:focus-space:ny"),
    ] {
        assert_eq!(keys(&run(&named(q)))[..2], ["go", second], "{q}");
    }
    for (q, first) in [
        ("switch work", "cmd:focus-space:work"),
        ("work space", "cmd:focus-space:work"),
        ("go to new york", "cmd:focus-space:ny"),
        ("focus new york", "cmd:focus-space:ny"),
        ("new york space", "cmd:focus-space:ny"),
        ("move to new york", "cmd:move-to-space:ny"),
        ("pin to machine learning", "cmd:pin-to-folder:ml"),
        ("pin machine learning", "cmd:pin-to-folder:ml"),
    ] {
        assert_eq!(keys(&run(&named(q)))[..2], [first, "go"], "{q}");
    }
    let mut picked = named("new york");
    picked["learned"] = json!({ "picks": [["new york", "cmd:focus-space:ny", 1.0]], "often": {} });
    assert_eq!(keys(&run(&picked))[..2], ["cmd:focus-space:ny", "go"], "picked once for it");
}

/// A command that closes something is first only with its words typed in full; else it's below the search, whatever was
/// learned, and the best of the others is the top hit.
#[test]
fn closing_is_never_a_few_letters_and_return() {
    for q in ["cl", "clo", "cle", "clear", "exit", "archive"] {
        let r = run(&search(q));
        let at = |k: &str| keys(&r).iter().position(|x| *x == k);
        assert_eq!(keys(&r)[0], "go", "{q}: {:?}", keys(&r));
        assert!(at("cmd:close-tab").or(at("cmd:clear-today")).is_some_and(|i| i > 0), "{q}: still listed");
    }
    for (q, first) in [("close", "cmd:close-tab"), ("close tab", "cmd:close-tab"), ("clear tabs", "cmd:clear-today")] {
        assert_eq!(keys(&run(&search(q)))[0], first, "{q}: typed in full");
    }
    let learned = json!({ "picks": [["cle", "cmd:clear-today", 1.5]], "often": { "cmd:clear-today": 0.6 } });
    assert_eq!(keys(&run(&input("cle", json!({ "go": "search", "learned": learned }))))[0], "go", "nor learned");
    // The best of the others: a tab whose title starts so.
    let v = json!({ "query": "cl", "now": NOW, "go": "search", "learned": { "picks": [["cl", "cmd:close-tab", 1.5]], "often": {} }, "candidates": [
        { "key": "cmd:close-tab", "kind": "command", "title": "Close Tab", "closes": true, "words": ["close tab", "close"] },
        { "key": "tab:c", "kind": "tab", "title": "Cloud", "open": true },
    ] });
    assert_eq!(keys(&run(&v)), ["tab:c", "go", "cmd:close-tab"]);
    // …but no other command: "cl" is no more a wish for the archive.
    let v = json!({ "query": "cl", "now": NOW, "go": "search", "candidates": [
        { "key": "cmd:close-tab", "kind": "command", "title": "Close Tab", "closes": true, "words": ["close tab", "close"] },
        { "key": "cmd:archive", "kind": "command", "title": "Show Archive", "words": ["show archive", "recently closed tabs"] },
    ] });
    assert_eq!(keys(&run(&v)), ["go", "cmd:close-tab", "cmd:archive"]);
}

#[test]
fn the_space_recency_and_frequency() {
    // Gmail (this space) above GitHub (another), both typed from their start.
    let r = run(&input("g", json!({})));
    let at = |k: &str| keys(&r).iter().position(|x| *x == k).unwrap();
    assert!(at("tab:t-gm") < at("tab:t-gh"), "{:?}", keys(&r));
    // A row used a moment ago above the same row used last month.
    let recent = |used: f64| {
        let v = json!({ "query": "notes", "now": NOW, "candidates": [{ "key": "tab:n", "kind": "tab", "title": "Notes", "open": true, "used": used }] });
        score_of(&run(&v), "tab:n")
    };
    assert!(recent(NOW) > recent(NOW - DAY) && recent(NOW - DAY) > recent(NOW - 30.0 * DAY));
    assert!((recent(NOW) - recent(NOW - DAY) - WEIGHTS.recency / 2.0).abs() < 1e-9, "halved a day after");
    // Picked often: higher.
    let often = run(&input("get", json!({ "learned": { "picks": [], "often": { "tab:t-kept": 0.5 } } })));
    assert!(
        (score_of(&often, "tab:t-kept") - score_of(&run(&input("get", json!({}))), "tab:t-kept") - 10.0).abs() < 1e-9
    );
}

#[test]
fn exact_domain_and_exact_alias_boosts() {
    // "github" is github.com's first label: GitHub's tab +40 over the same match without it.
    let v = json!({ "query": "github", "now": NOW, "candidates": [
        { "key": "tab:a", "kind": "tab", "title": "GitHub", "address": "https://github.com/", "host": "github.com", "open": true },
        { "key": "tab:b", "kind": "tab", "title": "GitHub", "address": "https://example.com/", "host": "example.com", "open": true },
    ] });
    let r = run(&v);
    assert!((score_of(&r, "tab:a") - score_of(&r, "tab:b") - WEIGHTS.exact_domain).abs() < 1e-6, "{r:?}");
    let v = json!({ "query": "gitlab.com", "now": NOW, "candidates": [
        { "key": "pin:a", "kind": "pin", "title": "GitLab", "address": "https://gitlab.com/", "host": "gitlab.com" },
        { "key": "pin:b", "kind": "pin", "title": "GitLab", "address": "https://gitlab.com/", "host": "lab.example" },
    ] });
    let r = run(&v);
    assert!(
        (score_of(&r, "pin:a") - score_of(&r, "pin:b") - WEIGHTS.exact_domain).abs() < 1e-6,
        "the whole domain too"
    );
    // An alias typed in full: first of all, above the tab its words start ("pin" is Pin Tab's alias).
    assert_eq!(keys(&run(&search("pin")))[0], "cmd:pin");
    // A greyed one, typed in full, never first.
    assert_ne!(keys(&run(&search("flip split view")))[0], "cmd:flip-split");
    // An app named in full: the top hit.
    assert_eq!(keys(&run(&search("mail")))[0], "app:com:apple:mail");
}

#[test]
fn the_tab_in_front_lowered_and_search_pages() {
    assert!(keys(&run(&input("page", json!({})))).contains(&"tab:t-cur"), "still offered");
    let v = json!({ "query": "page", "now": NOW, "candidates": [
        { "key": "tab:a", "kind": "tab", "title": "Current page", "here": true, "open": true, "current": true },
        { "key": "tab:b", "kind": "tab", "title": "Current page", "here": true, "open": true },
    ] });
    assert_eq!(keys(&run(&v)), ["tab:b", "tab:a"], "the one in front below");
    // Never the top hit: Return would change nothing.
    assert_eq!(keys(&run(&search("current")))[..2], ["go", "tab:t-cur"]);
    // Nothing typed: the tab in front left out, tabs before pins, no apps, commands or archived pages.
    let empty = run(&input("", json!({})));
    assert!(!keys(&empty).contains(&"tab:t-cur"));
    assert!(!keys(&empty).iter().any(|k| k.starts_with("cmd:") || k.starts_with("app:") || k.starts_with("archive:")));
    let first_pin = keys(&empty).iter().position(|k| k.starts_with("pin:")).unwrap();
    assert!(keys(&empty)[..first_pin].iter().all(|k| k.starts_with("tab:")));
    // A search page never the top hit, archived ones never offered.
    let docs = run(&search("docs"));
    assert_eq!(keys(&docs)[0], "tab:t-kept", "the docs' site typed from its start, not the search page");
    assert!(keys(&docs).iter().position(|k| *k == "tab:t-ddg") > keys(&docs).iter().position(|k| *k == "go"));
    assert!(!keys(&run(&search("github"))).contains(&"archive:a-s"));
}

#[test]
fn the_order_top_hit_search_suggestions_rest_archived() {
    let r = run(&input("github", json!({ "go": "search", "suggestions": 2 })));
    assert_eq!(keys(&r)[..4], ["tab:t-gh", "go", "suggest:0", "suggest:1"], "{:?}", keys(&r));
    assert_eq!(keys(&r).last(), Some(&"archive:a-1"));
    // One letter, or a word inside a title, or words of two titles: no top hit.
    assert_eq!(keys(&run(&search("g")))[0], "go");
    assert_eq!(keys(&run(&search("pull")))[0], "go");
    assert_eq!(keys(&run(&search("pull inbox")))[0], "go");
    // An address typed: Open first.
    assert_eq!(keys(&run(&input("gmail.com", json!({ "go": "url" }))))[0], "go");
    // A command's words, no tab a clear match: the top hit.
    assert_eq!(keys(&run(&search("switch work")))[0], "cmd:focus-space:work");
    assert_eq!(keys(&run(&search("new window")))[0], "cmd:new-window");
}

#[test]
fn learning_a_pick_puts_it_first_for_the_same_text_less_as_it_ages() {
    // Without learning, "gi": GitHub's title starts with it, the top hit.
    assert_eq!(keys(&run(&search("gi")))[..2], ["tab:t-gh", "go"]);
    // GitLab picked for "gi" a moment ago: first, above GitHub and the search.
    let learned = json!({ "picks": [["gi", "pin:p-lab", 1.0]], "often": { "pin:p-lab": 0.25 } });
    let after = run(&input("gi", json!({ "go": "search", "learned": learned })));
    assert_eq!(keys(&after)[0], "pin:p-lab", "{:?}", keys(&after));
    // Typed further than then ("git"): still first; typed less ("g"): higher than it was.
    assert_eq!(keys(&run(&input("git", json!({ "go": "search", "learned": learned }))))[0], "pin:p-lab");
    let less = run(&input("g", json!({ "go": "search", "learned": learned })));
    assert!(score_of(&less, "pin:p-lab") > score_of(&run(&search("g")), "pin:p-lab"));
    // Decayed (the core's weight months later): no longer first.
    let old = json!({ "picks": [["gi", "pin:p-lab", 0.05]], "often": {} });
    assert_eq!(keys(&run(&input("gi", json!({ "go": "search", "learned": old }))))[0], "tab:t-gh");
    // Another text's pick: nothing.
    let other = json!({ "picks": [["cal", "pin:p-lab", 1.0]], "often": {} });
    assert_eq!(keys(&run(&input("gi", json!({ "go": "search", "learned": other }))))[0], "tab:t-gh");
    // The search picked for "gmail": the search first, no top hit above it.
    assert_eq!(keys(&run(&search("gmail")))[0], "tab:t-gm");
    let searched = json!({ "picks": [["gmail", "go", 1.0]], "often": {} });
    assert_eq!(keys(&run(&input("gmail", json!({ "go": "search", "learned": searched }))))[0], "go");
    // In the Actions scope too.
    let scoped = |learned: Value| {
        keys(&run(&input("new", json!({ "scope": "actions", "learned": learned })))).first().map(|k| k.to_string())
    };
    assert_eq!(scoped(Value::Null).as_deref(), Some("cmd:new-window"));
    assert_eq!(scoped(json!({ "picks": [["new", "cmd:quick-tab", 1.0]] })).as_deref(), Some("cmd:quick-tab"));
}

#[test]
fn the_actions_scope_commands_only() {
    let all = run(&input("", json!({ "scope": "actions" })));
    assert_eq!(
        keys(&all),
        [
            "cmd:focus-space:work",
            "cmd:pin",
            "cmd:flip-split",
            "cmd:new-window",
            "cmd:quick-tab",
            "cmd:close-tab",
            "cmd:clear-today",
            "cmd:settings"
        ]
    );
    let f = run(&input("f", json!({ "scope": "actions" })));
    assert!(!f.is_empty() && f.iter().all(|r| r.key.starts_with("cmd:")), "one letter is enough there");
    assert!(run(&input("zzz", json!({ "scope": "actions" }))).is_empty());
}

/// A page of Margin's history: its prior under the person's tabs and pins, lifted by its visits and its last visit; its
/// site's name typed makes it the top hit; its exact domain boosted; never by scattered letters; the same page as a
/// tab is the core's to leave out (history.rs), so both can't be here.
#[test]
fn history_pages_by_visits_and_recency() {
    let w = &WEIGHTS;
    let gh = |extra: Value| {
        let mut c = json!({ "key": "hist:1", "kind": "history", "title": "GitHub", "address": "https://github.com/", "host": "github.com" });
        for (k, v) in extra.as_object().cloned().unwrap_or_default() {
            c[k] = v;
        }
        c
    };
    let one = |c: Value, q: &str| score_of(&run(&json!({ "query": q, "now": NOW, "candidates": [c] })), "hist:1");
    let base = one(gh(json!({})), "gith");
    assert!((base - (160.0 + 8.0 - 0.06 + w.history)).abs() < 1e-9, "match + the history prior: {base}");
    let often = one(gh(json!({ "visits": 3 })), "gith");
    assert!((often - base - w.visits * 0.5).abs() < 1e-9, "3 visits: half its most");
    let lately = one(gh(json!({ "used": NOW - DAY })), "gith");
    assert!((lately - base - w.recency * 0.5).abs() < 1e-9, "a day since its last visit: half");
    assert!((one(gh(json!({})), "github") - (160.0 + 12.0 - 0.06 + w.history + w.exact_domain)).abs() < 1e-9);
    // Under a kept tab of this space with the same title; over an archived page.
    let kept = json!({ "key": "tab:k", "kind": "tab", "title": "GitHub", "address": "https://github.com/x", "host": "github.com", "here": true });
    let order = keys(&run(&json!({ "query": "gith", "now": NOW, "candidates": [gh(json!({})), kept] })))
        .into_iter()
        .map(str::to_string)
        .collect::<Vec<_>>();
    assert_eq!(order, ["tab:k", "hist:1"]);
    // Never by its letters in order; inside a word from three letters.
    assert!(run(&json!({ "query": "gtb", "now": NOW, "candidates": [gh(json!({}))] })).is_empty());
    assert!(run(&json!({ "query": "ub", "now": NOW, "candidates": [gh(json!({}))] })).is_empty());
    assert_eq!(keys(&run(&json!({ "query": "hub", "now": NOW, "candidates": [gh(json!({}))] }))), ["hist:1"]);
    // Its title typed from its start: the top hit, before the search.
    let r = run(&json!({ "query": "gith", "now": NOW, "go": "search", "candidates": [gh(json!({ "visits": 5 }))] }));
    assert_eq!(keys(&r), ["hist:1", "go"]);
}

/// The vectors' cases: what's typed, with what was learned, in and out of the Actions scope.
fn cases() -> Vec<(&'static str, Value)> {
    let gl = json!({ "picks": [["gi", "pin:p-lab", 1.0], ["gi", "tab:t-gh", 0.4]], "often": { "pin:p-lab": 0.25, "tab:t-gh": 0.4 } });
    vec![
        ("nothing typed", input("", json!({}))),
        ("one letter: no top hit, this space first", search("g")),
        ("two letters: a title's start, the top hit", search("gi")),
        ("a site's name: its domain's first label", input("github", json!({ "go": "search", "suggestions": 2 }))),
        ("two words, each a word's start of one title", search("git pull")),
        ("a word inside a title: no top hit", search("pull")),
        ("words of two titles: none", search("pull inbox")),
        ("a title typed from its start", search("gmail")),
        ("an address typed: Open first", input("gmail.com", json!({ "go": "url" }))),
        ("a pin", search("calen")),
        ("an app named in full, above a tab", search("mail")),
        ("an app from its name's start", search("ma")),
        ("an app by a word", search("code")),
        ("a search page open: not the top hit", search("docs")),
        ("an alias typed in full: first of all", search("pin")),
        (
            "an everyday word a command is also known by: the search first, the command second",
            input("save", json!({ "go": "search", "suggestions": 2 })),
        ),
        ("the start of one of its other names: the same", input("mini", json!({ "go": "search", "suggestions": 2 }))),
        ("some of a command's title: the same", search("new tab")),
        ("a few letters of a command's title: the same", search("sett")),
        ("most of a command's title: first", search("setti")),
        ("most of a name of several words: first", search("quick t")),
        ("a space's name alone: the search first, its command second", named("work")),
        ("a space's name of two words: the same", named("new york")),
        ("a folder's name of two words: the same", named("machine learning")),
        ("a space's name with a verb: its command first", named("go to new york")),
        ("a folder's name with a verb: the same", named("pin machine learning")),
        ("letters in order: a tab's, not a command's", search("pint")),
        ("each letter starts one of a command's words", search("nqt")),
        ("a command that closes: never first for a few letters", search("cl")),
        ("a command that closes: nor for a whole word of it", search("clear")),
        ("a command that closes: first with its alias in full", search("close")),
        (
            "a command that closes: nor learned",
            input(
                "cle",
                json!({ "go": "search", "learned": { "picks": [["cle", "cmd:clear-today", 1.5]], "often": {} } }),
            ),
        ),
        ("the tab in front: never the top hit", search("current")),
        ("Settings among the rows", search("set")),
        ("a command's alias with a space's name", search("switch work")),
        ("New Window", search("new window")),
        ("a greyed command never first", search("flip split")),
        ("the tab in front lowered", search("page")),
        ("upper case and spaces as typed", search("  GitHub   PULL ")),
        ("accents", search("déjà")),
        ("another script", search("東京")),
        ("an emoji in a title", search("tokyo 🍣")),
        ("nothing matches", search("xyz")),
        ("learned: the same text", input("gi", json!({ "go": "search", "learned": gl }))),
        ("learned: typed further", input("git", json!({ "go": "search", "learned": gl }))),
        ("learned: typed less", input("g", json!({ "go": "search", "learned": gl }))),
        (
            "learned: decayed",
            input("gi", json!({ "go": "search", "learned": { "picks": [["gi", "pin:p-lab", 0.05]], "often": {} } })),
        ),
        (
            "learned: the search picked for this text",
            input("gmail", json!({ "go": "search", "learned": { "picks": [["gmail", "go", 1.0]], "often": {} } })),
        ),
        (
            "learned: a command",
            input(
                "new",
                json!({ "go": "search", "learned": { "picks": [["new", "cmd:quick-tab", 1.2]], "often": { "cmd:quick-tab": 0.5 } } }),
            ),
        ),
        (
            "often picked",
            input("get", json!({ "go": "search", "learned": { "picks": [], "often": { "tab:t-kept": 0.5 } } })),
        ),
        ("history: nothing typed, none", with_history("", json!({}))),
        ("history: one letter", with_history("g", json!({ "go": "search" }))),
        (
            "history: a site visited often, the top hit",
            with_history("gith", json!({ "go": "search", "suggestions": 2 })),
        ),
        ("history: its exact domain", with_history("github", json!({ "go": "search" }))),
        ("history: by its address alone", with_history("explore", json!({ "go": "search" }))),
        ("history: inside a word from three letters", with_history("hub", json!({ "go": "search" }))),
        ("history: never by scattered letters", with_history("gtb", json!({ "go": "search" }))),
        ("history: two words", with_history("rust std", json!({ "go": "search" }))),
        ("history: a search's results lowered", with_history("google", json!({ "go": "search" }))),
        (
            "history: a page picked for the text",
            with_history(
                "ru",
                json!({ "go": "search", "learned": { "picks": [["ru", "hist:00000000000000a2", 1.0]], "often": { "hist:00000000000000a2": 0.25 } } }),
            ),
        ),
        ("Actions: nothing typed", input("", json!({ "scope": "actions" }))),
        ("Actions: one letter", input("f", json!({ "scope": "actions" }))),
        ("Actions: typed in full", input("window", json!({ "scope": "actions" }))),
        (
            "Actions: learned",
            input(
                "new",
                json!({ "scope": "actions", "learned": { "picks": [["new", "cmd:quick-tab", 1.0]], "often": {} } }),
            ),
        ),
    ]
}

/// The shared vectors (tests/fixtures/ranking.json): the weights and every case's answer, this file's. The page's
/// ranker (extension/shared/ranking.ts; tests/command-bar-ranking.test.ts) must give the same.
/// `MARGIN_WRITE_FIXTURES=1` writes it again.
#[test]
fn the_shared_vectors_are_the_cores() {
    let list: Vec<Value> = cases()
        .into_iter()
        .map(|(about, v)| {
            let expect = ranked_json(&run(&v));
            json!({ "about": about, "input": v, "expect": expect })
        })
        .collect();
    let n = list.len();
    let vectors = json!({
        "about": "margin-core library/ranking.rs: the command bar's ranking. Written by its test (MARGIN_WRITE_FIXTURES=1); extension/shared/ranking.ts must answer each case the same.",
        "weights": WEIGHTS.to_json(),
        "cases": list,
    });
    let path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../tests/fixtures/ranking.json");
    if std::env::var("MARGIN_WRITE_FIXTURES").as_deref() == Ok("1") {
        std::fs::write(&path, format!("{}\n", serde_json::to_string_pretty(&vectors).unwrap())).unwrap();
    }
    let fixture: Value =
        serde_json::from_str(&std::fs::read_to_string(&path).expect("the shared vectors")).expect("their JSON");
    assert_eq!(fixture, vectors, "tests/fixtures/ranking.json is what the core answers (MARGIN_WRITE_FIXTURES=1)");
    assert!(n >= 30, "every kind of row and order: {n}");
}
