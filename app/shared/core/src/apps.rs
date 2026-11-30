//! The apps Margin offers in its palette (AppCatalog.swift's `scan` and `json`, moved here 2026-11-30 so Windows lists
//! them by the same rule): what the OS found, in its order of preference, made one list. Finding apps and judging
//! which can be hosted are each OS's (the Mac's folders and Info.plist flags; Windows' AppsFolder and package flags);
//! the rule is here: an app is listed when hostable, or when it's Margin itself (`own`, offered so that opening it
//! does something of Margin's own); one entry per id, the first found (ids compared lowercased); sorted by name as the
//! OS's file browser sorts (`by_name`: Finder's `localizedStandardCompare`, Explorer's), ties kept in the order found;
//! and the list's JSON for the page (docs/PROTOCOL.md "Installed apps"): `[{ bundleId, icon, name }]`, its keys sorted,
//! `/` not escaped (JSONSerialization's `.sortedKeys` and `.withoutEscapingSlashes`), `icon` a data URL or null.
//!
//! The Mac's AppCatalog makes these in Swift until it switches (MacPro, after this merges).

use std::cmp::Ordering;
use std::collections::HashSet;

/// An app the OS found: its id (the Mac's bundle id; Windows' AppUserModelID), its name as the OS shows it, and
/// whether Margin can host it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Found {
    pub id: String,
    pub name: String,
    pub hostable: bool,
}

/// The apps listed, in the palette's order.
pub fn list<'a>(found: &'a [Found], own: &str, by_name: &dyn Fn(&str, &str) -> Ordering) -> Vec<&'a Found> {
    let own = own.to_lowercase();
    let mut ids = HashSet::new();
    let mut out: Vec<&Found> = found
        .iter()
        .filter(|f| f.hostable || f.id.to_lowercase() == own)
        .filter(|f| ids.insert(f.id.to_lowercase()))
        .collect();
    // (A stable sort: two names the OS's order calls the same stay as found.)
    out.sort_by(|a, b| by_name(&a.name, &b.name));
    out
}

/// The palette's list as the page reads it, in one call: `list`, then `json`.
pub fn catalog(
    found: &[Found],
    own: &str,
    by_name: &dyn Fn(&str, &str) -> Ordering,
    icon: &dyn Fn(&str) -> Option<String>,
) -> String {
    json(&list(found, own, by_name), icon)
}

/// The page's JSON for the apps listed, each one's icon (a data URL) when it has one.
pub fn json(apps: &[&Found], icon: &dyn Fn(&str) -> Option<String>) -> String {
    let mut o = String::with_capacity(apps.len() * 96 + 2);
    o.push('[');
    for (i, a) in apps.iter().enumerate() {
        if i > 0 {
            o.push(',');
        }
        o.push_str("{\"bundleId\":");
        string(&mut o, &a.id);
        o.push_str(",\"icon\":");
        match icon(&a.id) {
            Some(url) => string(&mut o, &url),
            None => o.push_str("null"),
        }
        o.push_str(",\"name\":");
        string(&mut o, &a.name);
        o.push('}');
    }
    o.push(']');
    o
}

/// A string as JSONSerialization writes it with `.withoutEscapingSlashes`: page/hello.rs `ns_string`'s escapes, `/` as
/// it is.
fn string(out: &mut String, s: &str) {
    use std::fmt::Write;
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\u{8}' => out.push_str("\\b"),
            '\t' => out.push_str("\\t"),
            '\n' => out.push_str("\\n"),
            '\u{c}' => out.push_str("\\f"),
            '\r' => out.push_str("\\r"),
            c if (c as u32) < 0x20 => {
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
}

#[cfg(test)]
mod tests {
    use super::*;

    fn found(id: &str, name: &str, hostable: bool) -> Found {
        Found { id: id.into(), name: name.into(), hostable }
    }

    /// Finder's order for these names: case aside, then digits as numbers (`localizedStandardCompare`).
    fn finder(a: &str, b: &str) -> Ordering {
        let key = |s: &str| {
            let lower = s.to_lowercase();
            let digits: String = lower.chars().filter(char::is_ascii_digit).collect();
            let letters: String = lower.chars().filter(|c| !c.is_ascii_digit()).collect();
            (letters, digits.parse::<u64>().unwrap_or(0))
        };
        key(a).cmp(&key(b))
    }

    const OWN: &str = "com.unibox.margin";

    #[test]
    fn the_hostable_ones_and_margin_itself_one_per_id_the_first_found_sorted_by_name() {
        // (apps-tests.swift's scan: Editor in two folders, the first's kept; a non-hostable one left out; Margin kept.)
        let all = [
            found("com.example.writer", "Writer", true),
            found("com.example.editor", "Editor", true),
            found("com.example.agent", "Agent", false),
            found("com.unibox.margin", "Margin", false),
            found("com.example.zed", "Zed Notes", true),
            found("COM.EXAMPLE.EDITOR", "Editor Copy", true),
            found("com.example.atlas", "Atlas", true),
        ];
        let names: Vec<&str> = list(&all, OWN, &finder).iter().map(|f| f.name.as_str()).collect();
        assert_eq!(names, ["Atlas", "Editor", "Margin", "Writer", "Zed Notes"]);
        // (Margin's own id compared lowercased, as `isOwnApp` does.)
        let upper = [found("COM.UNIBOX.MARGIN", "Margin", false)];
        assert_eq!(list(&upper, OWN, &finder).len(), 1);
    }

    #[test]
    fn sorted_by_the_oss_order_ties_in_the_order_found() {
        let all = [
            found("a.2", "App 10", true),
            found("a.1", "App 9", true),
            found("b.1", "same", true),
            found("b.2", "Same", true),
        ];
        let ids: Vec<&str> = list(&all, OWN, &finder).iter().map(|f| f.id.as_str()).collect();
        assert_eq!(ids, ["a.1", "a.2", "b.1", "b.2"], "9 before 10 by the OS's order; a tie kept as found");
    }

    #[test]
    fn the_json_as_json_serialization_writes_it_sorted_keys_slashes_kept() {
        let all =
            [found("com.example.editor", "Editor", true), found("com.example.atlas", "Atlas/Maps \"Pro\" é", true)];
        let listed = list(&all, OWN, &finder);
        let icon = |id: &str| (id == "com.example.editor").then(|| "data:image/png;base64,AA/B+==".to_string());
        assert_eq!(
            json(&listed, &icon),
            r#"[{"bundleId":"com.example.atlas","icon":null,"name":"Atlas/Maps \"Pro\" é"},{"bundleId":"com.example.editor","icon":"data:image/png;base64,AA/B+==","name":"Editor"}]"#
        );
        assert_eq!(json(&[], &icon), "[]");
        assert_eq!(catalog(&all, OWN, &finder, &icon), json(&listed, &icon), "the one call is the two");
        // (A control character as JSONSerialization writes it.)
        let odd = [found("x.y", "a\tb\u{1}", true)];
        assert_eq!(
            json(&list(&odd, OWN, &finder), &|_| None),
            r#"[{"bundleId":"x.y","icon":null,"name":"a\tb\u0001"}]"#
        );
    }
}
