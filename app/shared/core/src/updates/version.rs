//! A version of Margin, as every part of it carries one: the app, its extension in Safari, Chrome and Firefox, the feed.
//! Numbers with dots and nothing else, since a browser takes no letters (Chrome: up to four, each up to 65535).
//!
//! - `0.2.1`: a stable version.
//! - `0.2.0.14`: a nightly, the 14th change on `main` after 0.2.0. It comes after 0.2.0 and before whatever stable
//!   version follows, 0.2.1 or 0.3.0, however the four of them compare numbers (tests/update-versions.test.ts).

use std::cmp::Ordering;
use std::fmt;

/// What Chrome takes at most in one of a version's numbers.
const MOST: u32 = 65535;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Version {
    stable: [u32; 3],
    /// The changes since that stable version; 0: it's the stable one itself.
    nightly: u32,
}

impl Version {
    /// None for anything else than three or four plain numbers: a word, a sign, a leading zero, one number too many.
    pub fn read(text: &str) -> Option<Version> {
        let mut n = [0u32; 4];
        let mut count = 0;
        for part in text.split('.') {
            let plain = !part.is_empty() && part.len() <= 5 && part.bytes().all(|b| b.is_ascii_digit());
            if count == 4 || !plain || (part.len() > 1 && part.starts_with('0')) {
                return None;
            }
            n[count] = part.parse().ok().filter(|v| *v <= MOST)?;
            count += 1;
        }
        // (`0.2.0.0` would be a second name for 0.2.0.)
        (count == 3 || (count == 4 && n[3] > 0)).then_some(Version { stable: [n[0], n[1], n[2]], nightly: n[3] })
    }

    pub fn is_nightly(&self) -> bool {
        self.nightly > 0
    }
}

impl Ord for Version {
    fn cmp(&self, other: &Self) -> Ordering {
        (self.stable, self.nightly).cmp(&(other.stable, other.nightly))
    }
}

impl PartialOrd for Version {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

impl fmt::Display for Version {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let [a, b, c] = self.stable;
        write!(f, "{a}.{b}.{c}")?;
        if self.nightly > 0 { write!(f, ".{}", self.nightly) } else { Ok(()) }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn v(text: &str) -> Version {
        Version::read(text).unwrap_or_else(|| panic!("{text}"))
    }

    #[test]
    fn a_nightly_lies_between_its_stable_version_and_whatever_follows() {
        let order = [
            "0.1.0",
            "0.1.1",
            "0.2.0",
            "0.2.0.1",
            "0.2.0.2",
            "0.2.0.14",
            "0.2.0.140",
            "0.2.1",
            "0.2.1.3",
            "0.2.10",
            "0.3.0",
            "1.0.0",
        ];
        for pair in order.windows(2) {
            assert!(v(pair[0]) < v(pair[1]), "{pair:?}");
        }
        assert!(v("0.2.0.14").is_nightly() && !v("0.2.0").is_nightly());
        for text in order {
            assert_eq!(v(text).to_string(), text);
        }
    }

    #[test]
    fn nothing_else_is_a_version() {
        for text in [
            "",
            "0",
            "0.2",
            "0.2.0.0",
            "0.2.0.1.2",
            "v0.2.0",
            "0.2.0-nightly",
            "0.2.00",
            "0.02.0",
            "0..2",
            ".0.2.0",
            "0.2.0.",
            "0.2.-1",
            "0.2.+1",
            " 0.2.0",
            "0.2.70000",
            "0.2.0.123456",
            "0.2.٣",
        ] {
            assert_eq!(Version::read(text), None, "{text:?}");
        }
        assert!(Version::read("0.2.0.65535").is_some());
    }
}
