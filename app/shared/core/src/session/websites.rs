//! Offline homepages for the command bar. See scripts/build-websites.py and websites/NOTICE.txt.
//! Read straight from the executable's read-only pages. No loading pass, cache or per-window table.

use std::cmp::Ordering;

static INDEX: &[u8] = include_bytes!("../../websites/domains.bin");
const SUFFIXES: &str = include_str!("../../websites/suffixes.txt");
const RADIX: usize = 37;

fn digit(c: u8) -> usize {
    match c {
        b'a'..=b'z' => usize::from(c - b'a'),
        b'0'..=b'9' => usize::from(c - b'0') + 26,
        _ => 36, // hyphen
    }
}

fn offset(i: usize) -> Option<usize> {
    Some(u32::from_le_bytes(INDEX.get(i * 4..i * 4 + 4)?.try_into().ok()?) as usize)
}

// First two bytes select a bucket. Inside it the remaining bytes are in
// lexical order. Each high-bit terminator also encodes the suffix and www.
// Bisect by byte offset, moving the bounds only at whole record boundaries.
fn code(name: &[u8]) -> Option<u8> {
    let i = digit(name[0]) * RADIX + digit(name[1]);
    let mut bucket = INDEX.get(offset(i)?..offset(i + 1)?)?;
    while !bucket.is_empty() {
        let mid = bucket.len() / 2;
        let start = bucket[..mid].iter().rposition(|&c| c >= 128).map_or(0, |n| n + 1);
        let end = mid + bucket[mid..].iter().position(|&c| c >= 128)?;
        match name[2..].cmp(&bucket[start..end]) {
            Ordering::Less => bucket = &bucket[..start],
            Ordering::Greater => bucket = &bucket[end + 1..],
            Ordering::Equal => return Some(bucket[end]),
        }
    }
    None
}

pub(super) fn homepage(query: &str) -> Option<String> {
    if !(3..=63).contains(&query.len()) || !query.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-') {
        return None;
    }
    let mut buf = [0; 63];
    let name = &mut buf[..query.len()];
    name.copy_from_slice(query.as_bytes());
    name.make_ascii_lowercase();
    let tag = code(name)?;
    let suffix = SUFFIXES.split_ascii_whitespace().nth(usize::from(tag & 63))?;
    let www = if tag & 64 == 0 { "" } else { "www." };
    let mut host = String::with_capacity(www.len() + name.len() + 1 + suffix.len());
    host.push_str(www);
    host.push_str(std::str::from_utf8(name).ok()?);
    host.push('.');
    host.push_str(suffix);
    Some(host)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bare_names_only() {
        for (name, host) in [("JUPYTER", "jupyter.org"), ("tesla", "www.tesla.com"), ("mit", "www.mit.edu")] {
            assert_eq!(homepage(name).as_deref(), Some(host));
        }
        for input in [
            "",
            "ab",
            "gith",
            "github.com",
            "https://github.com",
            "more words",
            "tésla",
            "a/b",
            "localhost",
            "jupyterx",
            "not-a-real-site-93274",
            &"a".repeat(64),
        ] {
            assert_eq!(homepage(input), None, "{input}");
        }
    }

    #[test]
    fn every_compressed_entry_is_reachable_and_unique() {
        let alphabet = b"abcdefghijklmnopqrstuvwxyz0123456789-";
        let suffixes: Vec<_> = SUFFIXES.split_ascii_whitespace().collect();
        assert!(suffixes.len() <= 64);
        assert_eq!(offset(0), Some((RADIX * RADIX + 1) * 4));
        assert_eq!(offset(RADIX * RADIX), Some(INDEX.len()));
        let mut count = 0;
        for i in 0..RADIX * RADIX {
            let mut data = &INDEX[offset(i).unwrap()..offset(i + 1).unwrap()];
            let mut prev = &[][..];
            while !data.is_empty() {
                let end = data.iter().position(|&c| c >= 128).unwrap();
                let (tail, tag) = (&data[..end], data[end]);
                assert!(prev < tail && tail.iter().all(|c| alphabet.contains(c)));
                let mut key = vec![alphabet[i / RADIX], alphabet[i % RADIX]];
                key.extend_from_slice(tail);
                let name = std::str::from_utf8(&key).unwrap();
                assert_ne!(name, "www");
                assert!(key.iter().any(u8::is_ascii_alphabetic));
                let suffix = suffixes[usize::from(tag & 63)];
                let www = if tag & 64 == 0 { "" } else { "www." };
                assert_eq!(homepage(name), Some(format!("{www}{name}.{suffix}")));
                prev = tail;
                data = &data[end + 1..];
                count += 1;
            }
        }
        assert!(count >= 100_000);
    }
}
