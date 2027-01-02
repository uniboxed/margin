//! A host's id as the session's log lines say it and the role it names (Host.swift `HostID`): the lines print
//! `\(id)`, so the form is ported exactly, with a vector (tests below).

use crate::browsers::{self, Browser, Pages};
use crate::hosted_browser::Role;

/// A role's suffix in an id (`card`, `pane1`…, after the last `#`); None: not a role.
fn role_of(suffix: &str) -> Option<Role> {
    if suffix == "card" {
        return Some(Role::Card);
    }
    // (Swift's `Int(_:)`: ASCII digits, an optional sign, within an Int64.)
    let n: i64 = suffix.strip_prefix("pane")?.parse().ok()?;
    u8::try_from(n).ok().filter(|n| *n > 0).map(Role::Pane)
}

/// What a host's id says after its browser's prefix (`chrome:`): an app's id has none.
fn after_prefix(raw: &str) -> Option<(&'static Browser, &str)> {
    browsers::ALL.iter().find_map(|b| Some((b, raw.strip_prefix(b.id)?.strip_prefix(':')?)))
}

/// A browser host's profile and role, after its prefix.
fn parts(rest: &str) -> (&str, Option<Role>) {
    match rest.rfind('#') {
        Some(hash) => match role_of(&rest[hash + 1..]) {
            Some(role) => (&rest[..hash], Some(role)),
            None => (rest, None),
        },
        None => (rest, None),
    }
}

fn suffix(role: Role) -> String {
    match role {
        Role::Main => String::new(),
        Role::Card => "#card".into(),
        Role::Pane(n) => format!("#pane{n}"),
    }
}

/// How the log says a host: an app's id as it is, a Safari window's `safari:default` (no profile) or
/// `safari:p<number>` (the djb2 hash of its profile's UTF-8, modulo 10000: never a profile's name), its role's
/// suffix after it. Chrome's, Edge's and Firefox's (`chrome:` …) the same way.
pub fn logged(raw: &str) -> String {
    let Some((browser, rest)) = after_prefix(raw) else { return raw.to_string() };
    let (name, tabbed) = (browser.id, browser.pages == Pages::Tabs);
    let (profile, role) = parts(rest);
    // (An item's own window, `<browser>:<profile>@<item>`: its profile hashed, its item's id said as it is.)
    let (profile, item) = match profile.split_once('@') {
        Some((p, i)) if !tabbed => (p, format!("@{i}")),
        _ => (profile, String::new()),
    };
    let suffix = role.map(suffix).unwrap_or_default() + &item;
    // (Chrome's and Edge's already as the log says them (`p` and 1 to 4 digits, or `default`: never a copy's id),
    // said again: as they are, never hashed twice. Safari's stays the Mac's `HostID` form.)
    let said_already = profile == "default"
        || profile
            .strip_prefix('p')
            .is_some_and(|d| (1..=4).contains(&d.len()) && d.bytes().all(|b| b.is_ascii_digit()));
    if !tabbed && said_already {
        return format!("{name}:{profile}{suffix}");
    }
    if profile.is_empty() {
        return format!("{name}:default{suffix}");
    }
    let hash = profile.bytes().fold(5381u32, |h, b| h.wrapping_mul(33).wrapping_add(u32::from(b)));
    format!("{name}:p{}{suffix}", hash % 10000)
}

/// Its Safari role (`HostID.safariRole`): main for an app's and for a main window's.
pub fn safari_role(raw: &str) -> Role {
    match after_prefix(raw) {
        Some((browser, rest)) if browser.pages == Pages::Tabs => parts(rest).1.unwrap_or(Role::Main),
        _ => Role::Main,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn logged_as_the_swift_says_it() {
        // (Each line's Swift answer: HostID(raw:).description and .safariRole, Swift 6.4, 2026-11-23. A `#` or the
        // `:` joined to a combining mark after it is one Character in Swift, so not a `#` or `safari:`: the one
        // difference, ids that never have one, as step 1's caps counted scalars.)
        let vector: &[(&str, &str, Role)] = &[
            ("app:com.apple.Notes", "app:com.apple.Notes", Role::Main),
            ("safari:", "safari:default", Role::Main),
            ("safari:#card", "safari:default#card", Role::Card),
            ("safari:s-default", "safari:p8010", Role::Main),
            ("safari:s-default#card", "safari:p8010#card", Role::Card),
            ("safari:s-default#pane1", "safari:p8010#pane1", Role::Pane(1)),
            ("safari:s-default#pane3", "safari:p8010#pane3", Role::Pane(3)),
            ("safari:s-default#pane4", "safari:p8010#pane4", Role::Pane(4)),
            ("safari:s-default#pane0", "safari:p3329", Role::Main),
            ("safari:s-default#pane+2", "safari:p8010#pane2", Role::Pane(2)),
            ("safari:s-default#pane02", "safari:p8010#pane2", Role::Pane(2)),
            ("safari:s-default#pane", "safari:p2097", Role::Main),
            ("safari:a#b#card", "safari:p3883#card", Role::Card),
            ("safari:a#card#x", "safari:p4078", Role::Main),
            ("safari:é", "safari:p6513", Role::Main),
            ("safari:6F1C0D1E-8B53-4F8A-9C1D-2B7C1E9A0F11", "safari:p5311", Role::Main),
            ("safarix:s", "safarix:s", Role::Main),
            ("", "", Role::Main),
            ("safari:s#pane-1", "safari:p9389", Role::Main),
            ("safari:s#pane9223372036854775807", "safari:p2599", Role::Main),
            ("safari:s#pane99999999999999999999", "safari:p5171", Role::Main),
            ("safari:s#pane 1", "safari:p8960", Role::Main),
            ("safari:s#PANE1", "safari:p3296", Role::Main),
        ];
        for (raw, said, role) in vector {
            assert_eq!(logged(raw), *said, "{raw}");
            assert_eq!(safari_role(raw), *role, "{raw}");
        }
    }

    #[test]
    fn chrome_and_edge_windows_logged_as_safaris_are_never_their_profiles_id() {
        for (raw, said) in [
            ("edge:s-default", "edge:p8010"),
            ("chrome:s-default#card", "chrome:p8010#card"),
            ("edge:s-default#pane2", "edge:p8010#pane2"),
            ("edge:", "edge:default"),
            ("edgex:s", "edgex:s"),
            ("edge:s-default@t-abc", "edge:p8010@t-abc"),
        ] {
            assert_eq!(logged(raw), said, "{raw}");
        }
    }

    // A line that names a host already as the log says it, said again (the Windows shell's `said` over the engine's own
    // words): the same, never hashed twice (seen: `edge:p2586@t-…` said as `edge:p1850@t-…` in one open's lines). A copy's
    // id is never in that form (`p-` and 20 letters; Safari's `s-…`). Chrome's and Edge's only: Safari's stays the Mac's
    // `HostID` form exactly (the vector above).
    #[test]
    fn a_chrome_or_edge_host_already_said_as_the_log_says_it_is_never_hashed_again() {
        for raw in
            ["edge:p-abcdef0123456789abcd@t-xyz", "chrome:s-default#card", "edge:s-default#pane2", "edge:", "edge:p-x"]
        {
            let once = logged(raw);
            assert_eq!(logged(&once), once, "{raw} → {once}");
        }
        assert_eq!(logged("edge:p8010@t-abc"), "edge:p8010@t-abc");
        assert_eq!(logged("chrome:default#card"), "chrome:default#card");
        assert_ne!(logged("edge:p12345"), "edge:p12345", "more than 4 digits: not a hash's form, hashed");
        assert_eq!(logged("edge:p-1234"), logged("edge:p-1234"), "a raw id: hashed");
        assert_ne!(logged("edge:p-1234"), "edge:p-1234");
        assert_ne!(
            logged("safari:p8010"),
            "safari:p8010",
            "Safari's: the Mac's form, unchanged (hashed as Swift does)"
        );
    }
}
