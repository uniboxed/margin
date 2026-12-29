//! A bookmarks file as every browser writes one ("Export Bookmarks"): the old Netscape shape. It never was proper HTML,
//! so it's read as a row of `<H3>`, `<A>`, `<DL>` and `</DL>`; everything else in it is passed over.

use std::borrow::Cow;

use super::{Bookmarks, ONLY};
use crate::bring::plan::{Maker, Part, Plan, clean};
use crate::bring::{FILE_MAX, Why};

/// The first line of every one of them, somewhere at the top.
const MARK: &str = "netscape-bookmark-file-1";
/// The Reading List in Safari's: a list to read once, not bookmarks.
const READING_LIST: &str = "com.apple.ReadingList";
/// The bar's folder in Safari's export, which doesn't mark it (known from its English one).
const SAFARI_BAR: &str = "Favorites";
const SAFARI_MENU: &str = "Bookmarks Menu";

/// A bookmarks file's plan. `app`: the source's id if the person said which browser it's from, else
/// [`crate::bring::FROM_FILE`]. [`Why::NoBookmarks`]: it isn't one.
pub fn read(app: &str, bytes: &[u8]) -> Result<Plan, Why> {
    if bytes.len() > FILE_MAX {
        return Err(Why::Broken);
    }
    let html = String::from_utf8_lossy(bytes);
    if !has(&html.as_bytes()[..html.len().min(4_096)], MARK) {
        return Err(Why::NoBookmarks);
    }
    let marked = has(html.as_bytes(), "personal_toolbar_folder=\"true\"");
    let mut bar = marked;
    let mut maker = Maker::new();
    let mut all = Bookmarks::new(ONLY);
    // Where each open list's things go (None: nowhere), and whether it's a folder of its own there.
    let mut open: Vec<(Option<Part>, bool)> = Vec::new();
    let mut next: Option<Folder> = None;
    let mut tags = Tags { html: &html, at: 0 };
    while let Some(tag) = tags.next() {
        match tag.name.as_str() {
            "h3" => {
                let name = tags.text_until("h3");
                next = Some(Folder {
                    name,
                    bar: tag.is("personal_toolbar_folder"),
                    unfiled: tag.is("unfiled_bookmarks_folder"),
                    reading: tag.value("id").is_some_and(|v| v == READING_LIST),
                });
            }
            "dl" => {
                let top = open.len() <= 1;
                let into = open.last().map_or(Some(Part::Other), |(part, _)| *part);
                let list = match next.take() {
                    None => (into, false),
                    Some(f) if f.reading => (None, false),
                    Some(f) if f.bar || (!marked && top && f.name == SAFARI_BAR) => {
                        bar = true;
                        (Some(Part::Bar), false)
                    }
                    // (The others' own folder is what "other" says already.)
                    Some(f) if f.unfiled || (!marked && top && f.name == SAFARI_MENU) => (Some(Part::Other), false),
                    Some(f) => {
                        if let Some(part) = into {
                            all.part(&mut maker, part).open("", &f.name, None);
                        }
                        (into, into.is_some())
                    }
                };
                open.push(list);
            }
            "/dl" => {
                if let Some((Some(part), true)) = open.pop() {
                    all.part(&mut maker, part).close();
                }
            }
            "a" => {
                let title = tags.text_until("a");
                // (Safari has no list around those at the top.)
                let part = open.last().map_or(Some(Part::Other), |(part, _)| *part);
                if let (Some(part), Some(url)) = (part, tag.value("href")) {
                    maker.part(part);
                    let link = maker.link("", &url, &title, None);
                    all.part(&mut maker, part).link(link);
                }
            }
            _ => {}
        }
    }
    let mut plan = Plan::new(app);
    plan.spaces.extend(all.space(None, None, bar, &mut maker));
    let plan = super::bookmarks(maker, plan);
    if plan.is_empty() { Err(Why::NoBookmarks) } else { Ok(plan) }
}

/// Small embedded pictures kept apart from the plan. The app uses only addresses actually brought.
pub fn icons(bytes: &[u8]) -> std::collections::BTreeMap<String, String> {
    let mut out = std::collections::BTreeMap::new();
    let html = String::from_utf8_lossy(bytes);
    let mut tags = Tags { html: &html, at: 0 };
    let mut size = 0;
    while let Some(tag) = tags.next() {
        if tag.name == "a"
            && let Some(icon) = tag.value("icon")
            && let Some(encoded) = icon.strip_prefix("data:image/png;base64,")
            && encoded.len() <= 32 * 1024
            && let Some(url) = tag.value("href")
            && url.len() <= 2048
        {
            size += encoded.len() + url.len();
            if size > 4 << 20 {
                break;
            }
            out.insert(url, encoded.to_owned());
        }
    }
    out
}

struct Folder {
    name: String,
    bar: bool,
    unfiled: bool,
    reading: bool,
}

/// Whether a word (in lowercase) is in a text, whatever case it's written in there.
fn has(text: &[u8], word: &str) -> bool {
    text.windows(word.len()).any(|w| w.eq_ignore_ascii_case(word.as_bytes()))
}

/// The file's tags, one after the other.
struct Tags<'a> {
    html: &'a str,
    at: usize,
}

struct Tag<'a> {
    /// In lowercase, `/` before an end's.
    name: String,
    /// What's between the name and the `>`.
    rest: &'a str,
}

impl<'a> Tags<'a> {
    fn next(&mut self) -> Option<Tag<'a>> {
        let bytes = self.html.as_bytes();
        loop {
            let from = self.at + self.html.get(self.at..)?.find('<')? + 1;
            let slash = usize::from(bytes.get(from) == Some(&b'/'));
            let name = from + slash;
            let len = bytes[name..].iter().take(16).take_while(|c| c.is_ascii_alphanumeric()).count();
            if len == 0 {
                self.at = from; // (a bare `<`, `<!DOCTYPE`, a comment)
                continue;
            }
            // To its `>`, over quoted values.
            let mut i = name + len;
            let mut quote = None;
            while let Some(&c) = bytes.get(i) {
                match quote {
                    Some(q) if c == q => quote = None,
                    None if c == b'>' => break,
                    None if c == b'"' || c == b'\'' => quote = Some(c),
                    _ => {}
                }
                i += 1;
            }
            self.at = (i + 1).min(bytes.len());
            return Some(Tag {
                name: self.html[from..name + len].to_ascii_lowercase(),
                rest: &self.html[name + len..i],
            });
        }
    }

    /// The text up to that tag's end (or the next list or link, if the end is missing), as words.
    fn text_until(&mut self, tag: &str) -> String {
        let rest = &self.html[self.at..];
        let mut end = rest.len();
        let mut from = 0;
        while let Some(i) = rest[from..].find('<').map(|i| from + i) {
            let after = &rest[i + 1..];
            let is = |name: &str| {
                let n = name.len();
                after.get(..n).is_some_and(|s| s.eq_ignore_ascii_case(name))
                    && !after.as_bytes().get(n).is_some_and(u8::is_ascii_alphanumeric)
            };
            if is(&format!("/{tag}")) || ["a", "h3", "dl", "/dl", "dt"].iter().any(|t| is(t)) {
                end = i;
                break;
            }
            from = i + 1;
        }
        self.at += end;
        clean(&plain(&rest[..end]), 300)
    }
}

impl Tag<'_> {
    /// An attribute's value, its marks undone.
    fn value(&self, name: &str) -> Option<String> {
        let bytes = self.rest.as_bytes();
        let mut i = 0;
        while i < bytes.len() {
            if bytes[i].is_ascii_whitespace() || bytes[i] == b'/' {
                i += 1;
                continue;
            }
            let from = i;
            while i < bytes.len() && !bytes[i].is_ascii_whitespace() && bytes[i] != b'=' {
                i += 1;
            }
            let said = &self.rest[from..i];
            while bytes.get(i).is_some_and(u8::is_ascii_whitespace) {
                i += 1;
            }
            let mut value = "";
            if bytes.get(i) == Some(&b'=') {
                i += 1;
                while bytes.get(i).is_some_and(u8::is_ascii_whitespace) {
                    i += 1;
                }
                let quote = bytes.get(i).copied().filter(|c| *c == b'"' || *c == b'\'');
                let from = i + usize::from(quote.is_some());
                let ends = |c: &u8| quote.map_or(c.is_ascii_whitespace(), |q| *c == q);
                let len = bytes[from.min(bytes.len())..].iter().take_while(|c| !ends(c)).count();
                value = self.rest.get(from..from + len).unwrap_or_default();
                i = from + len + usize::from(quote.is_some());
            }
            if said.eq_ignore_ascii_case(name) {
                return Some(plain(value).into_owned());
            }
        }
        None
    }

    fn is(&self, name: &str) -> bool {
        self.value(name).is_some_and(|v| v.eq_ignore_ascii_case("true"))
    }
}

/// A text without HTML's marks for letters (`&amp;`, `&#39;`).
fn plain(text: &str) -> Cow<'_, str> {
    if !text.contains('&') {
        return Cow::Borrowed(text);
    }
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        rest = &rest[i..];
        let end = rest.bytes().take(12).position(|c| c == b';');
        let letter = end.and_then(|end| letter(&rest[1..end]).map(|c| (c, end + 1)));
        let (c, len) = letter.unwrap_or(('&', 1));
        out.push(c);
        rest = &rest[len..];
    }
    out.push_str(rest);
    Cow::Owned(out)
}

fn letter(name: &str) -> Option<char> {
    if let Some(n) = name.strip_prefix('#') {
        let n = match n.strip_prefix(['x', 'X']) {
            Some(hex) => u32::from_str_radix(hex, 16).ok()?,
            None => n.parse().ok()?,
        };
        return char::from_u32(n);
    }
    Some(match name {
        "amp" => '&',
        "lt" => '<',
        "gt" => '>',
        "quot" => '"',
        "apos" => '\'',
        "nbsp" => ' ',
        _ => return None,
    })
}
