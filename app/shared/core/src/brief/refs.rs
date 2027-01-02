//! What an event is about, named the same way whatever app mentions it, so a PR's link in Slack, its GitHub
//! notification and the mail about it meet (threads.rs). Worked out in code from addresses and words, never asked of a
//! model.
//!
//! | Thing | Ref |
//! |---|---|
//! | GitHub PR or issue (one number space per repo) | `github:<owner>/<repo>#<n>` |
//! | GitHub commit | `github:<owner>/<repo>@<sha>` |
//! | Linear issue | `linear:<KEY-n>` |
//! | Jira issue | `jira:<site>:<KEY-n>` |
//! | Confluence page | `confluence:<site>:<id>` |
//! | Google doc, sheet, slide deck, form, Drive file | `google:<id>` |
//! | Notion page | `notion:<32 hex>` |
//! | Figma file | `figma:<key>` |
//! | Slack message (a thread's reply: the thread) | `slack:<channel>/<ts>` |
//! | any other page | `url:<its page key, tracking parameters dropped>` |
//!
//! A site's home (no path) names nothing. Case: owners, repos and hosts in lower case, ticket keys in upper case.
//! A plain `owner/repo#123` in text is a GitHub ref; a bare `ABC-123` is only a candidate ([`keys_in`]), joined only
//! when the same key is already known as a Linear or Jira ref (threads.rs), since `ISO-8601` looks the same.

use crate::library::history;

/// The refs an event keeps, at most.
pub const REFS_MAX: usize = 32;
/// The longest ref (bytes).
pub const REF_MAX: usize = 300;

/// The ref an address names, or None (not an http or https page, a site's home, too long).
pub fn of_address(url: &str) -> Option<String> {
    let addr = history::address(url)?;
    let u = url::Url::parse(&addr).ok()?;
    let host = u.host_str()?.trim_start_matches("www.").to_string();
    let segs: Vec<&str> = u.path_segments().map(|s| s.filter(|p| !p.is_empty()).collect()).unwrap_or_default();
    let query = |name: &str| u.query_pairs().find(|(k, _)| k == name).map(|(_, v)| v.into_owned());
    let r = match host.as_str() {
        "github.com" => github(&segs),
        "linear.app" => match segs.as_slice() {
            [_, "issue", key, ..] => ticket_key(key).map(|k| format!("linear:{k}")),
            _ => None,
        },
        "docs.google.com" => match segs.as_slice() {
            [kind, "d", id, ..] if matches!(*kind, "document" | "spreadsheets" | "presentation" | "forms") => {
                google(id)
            }
            _ => None,
        },
        "drive.google.com" => match segs.as_slice() {
            ["file", "d", id, ..] => google(id),
            ["open"] => query("id").and_then(|id| google(&id)),
            _ => None,
        },
        "notion.so" => notion(&segs, query("p")),
        "figma.com" => match segs.as_slice() {
            [kind, key, ..] if matches!(*kind, "file" | "design" | "board" | "proto" | "slides") && id_ok(key) => {
                Some(format!("figma:{key}"))
            }
            _ => None,
        },
        h if h.ends_with(".notion.site") => notion(&segs, query("p")),
        h if h.ends_with(".atlassian.net") => {
            let site = h.trim_end_matches(".atlassian.net");
            atlassian(site, &segs, query("selectedIssue"))
        }
        h if h.ends_with(".slack.com") => match segs.as_slice() {
            ["archives", channel, p] if id_ok(channel) => {
                let ts = query("thread_ts").or_else(|| slack_ts(p));
                ts.filter(|t| t.len() <= 20).map(|t| format!("slack:{}/{t}", channel.to_uppercase()))
            }
            _ => None,
        },
        _ => None,
    };
    match r {
        Some(r) => Some(r),
        None if segs.is_empty() => None,
        None => generic(u),
    }
    .filter(|r| r.len() <= REF_MAX)
}

/// The refs in text: every address in it, and every `owner/repo#123`, in order, each once.
pub fn in_text(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for word in text.split(|c: char| c.is_whitespace() || matches!(c, '<' | '>' | '"' | '\'' | '`' | '|' | '(' | '[')) {
        let word = word.trim_end_matches(['.', ',', ';', ':', '!', '?', ')', ']', '}', '*', '_']);
        let r = if word.starts_with("https://") || word.starts_with("http://") {
            of_address(word)
        } else {
            github_short(word)
        };
        if let Some(r) = r
            && !out.contains(&r)
        {
            out.push(r);
        }
    }
    out
}

/// Bare ticket keys in text (`ENG-142`): two to ten capital letters or digits starting with a letter, a dash,
/// one to six digits. Candidates only (see the module's note).
pub fn keys_in(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for word in text.split(|c: char| !(c.is_ascii_alphanumeric() || c == '-')) {
        if let Some(k) = ticket_key(word)
            && word.chars().all(|c| !c.is_ascii_lowercase())
            && !out.contains(&k)
        {
            out.push(k);
        }
    }
    out
}

/// An event's refs: its own address's first, then what its title and words name; each once, at most REFS_MAX.
pub fn of_event(url: Option<&str>, title: &str, text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let own = url.and_then(of_address);
    for r in own.into_iter().chain(in_text(title)).chain(in_text(text)) {
        if out.len() >= REFS_MAX {
            break;
        }
        if !out.contains(&r) {
            out.push(r);
        }
    }
    out
}

/// Whether a ref is a plain page's (`url:…`), which says less than a PR's or a ticket's.
pub fn is_generic(r: &str) -> bool {
    r.starts_with("url:")
}

/// The ticket key a Linear or Jira ref names (`ENG-142`), for joining bare keys.
pub fn key_of(r: &str) -> Option<&str> {
    if let Some(k) = r.strip_prefix("linear:") {
        return Some(k);
    }
    let rest = r.strip_prefix("jira:")?;
    rest.split_once(':').map(|(_, k)| k)
}

// ---- each service -------------------------------------------------------------------------------------------------

fn github(segs: &[&str]) -> Option<String> {
    let [owner, repo, rest @ ..] = segs else { return None };
    if !github_name(owner, 39) || !github_name(repo, 100) {
        return None;
    }
    let (owner, repo) = (owner.to_lowercase(), repo.to_lowercase());
    match rest {
        [kind, n, ..] if matches!(*kind, "pull" | "issues") && number(n) => Some(format!("github:{owner}/{repo}#{n}")),
        ["commit", sha, ..] if sha.len() >= 7 && sha.len() <= 40 && sha.bytes().all(|b| b.is_ascii_hexdigit()) => {
            Some(format!("github:{owner}/{repo}@{}", sha.to_lowercase()))
        }
        _ => None,
    }
}

/// `owner/repo#123` (a word of its own), as GitHub links it in text.
fn github_short(word: &str) -> Option<String> {
    let (path, n) = word.split_once('#')?;
    let (owner, repo) = path.split_once('/')?;
    if !number(n) || !github_name(owner, 39) || !github_name(repo, 100) || owner.contains('.') {
        return None;
    }
    Some(format!("github:{}/{}#{n}", owner.to_lowercase(), repo.to_lowercase()))
}

fn github_name(s: &str, max: usize) -> bool {
    !s.is_empty() && s.len() <= max && s.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
}

fn number(s: &str) -> bool {
    !s.is_empty() && s.len() <= 9 && s.bytes().all(|b| b.is_ascii_digit()) && !s.starts_with('0')
}

fn atlassian(site: &str, segs: &[&str], selected: Option<String>) -> Option<String> {
    if site.is_empty() || !id_ok(site) {
        return None;
    }
    let site = site.to_lowercase();
    match segs {
        ["browse", key, ..] => ticket_key(key).map(|k| format!("jira:{site}:{k}")),
        ["wiki", "spaces", _, "pages", id, ..] if id.bytes().all(|b| b.is_ascii_digit()) => {
            Some(format!("confluence:{site}:{id}"))
        }
        _ => selected.and_then(|k| ticket_key(&k)).map(|k| format!("jira:{site}:{k}")),
    }
}

fn google(id: &str) -> Option<String> {
    (id.len() >= 20 && id_ok(id)).then(|| format!("google:{id}"))
}

/// A Notion page: the 32 hex digits its address ends with (`Title-<id>`), or its `p` parameter's.
fn notion(segs: &[&str], p: Option<String>) -> Option<String> {
    let tail = |s: &str| -> Option<String> {
        let s = s.replace('-', "");
        let hex = s.get(s.len().checked_sub(32)?..)?;
        hex.bytes().all(|b| b.is_ascii_hexdigit()).then(|| hex.to_lowercase())
    };
    p.as_deref().and_then(tail).or_else(|| segs.last().and_then(|s| tail(s))).map(|id| format!("notion:{id}"))
}

/// A Slack permalink's message (`p1712345678000200` → `1712345678.000200`).
fn slack_ts(p: &str) -> Option<String> {
    let digits = p.strip_prefix('p')?;
    (digits.len() == 16 && digits.bytes().all(|b| b.is_ascii_digit()))
        .then(|| format!("{}.{}", &digits[..10], &digits[10..]))
}

/// A ticket key in upper case, when the word is one (`eng-142` from an address: `ENG-142`).
fn ticket_key(word: &str) -> Option<String> {
    let (letters, digits) = word.split_once('-')?;
    let ok = (2..=10).contains(&letters.len())
        && letters.starts_with(|c: char| c.is_ascii_alphabetic())
        && letters.bytes().all(|b| b.is_ascii_alphanumeric())
        && (1..=6).contains(&digits.len())
        && digits.bytes().all(|b| b.is_ascii_digit());
    ok.then(|| format!("{}-{digits}", letters.to_uppercase()))
}

/// Any other page: its page key with the parameters that only say where a click came from dropped.
fn generic(mut u: url::Url) -> Option<String> {
    let kept: Vec<(String, String)> =
        u.query_pairs().filter(|(k, _)| !tracking(k)).map(|(k, v)| (k.into_owned(), v.into_owned())).collect();
    if kept.is_empty() {
        u.set_query(None);
    } else {
        u.query_pairs_mut().clear().extend_pairs(kept);
    }
    history::page_key(u.as_str()).map(|k| format!("url:{k}"))
}

fn tracking(key: &str) -> bool {
    key.starts_with("utm_")
        || matches!(key, "fbclid" | "gclid" | "dclid" | "msclkid" | "mc_cid" | "mc_eid" | "ref_src" | "igshid" | "si")
}

fn id_ok(s: &str) -> bool {
    !s.is_empty() && s.len() <= 128 && s.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
}

#[cfg(test)]
#[path = "refs_tests.rs"]
mod tests;
