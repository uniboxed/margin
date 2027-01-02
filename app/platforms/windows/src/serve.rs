//! What the overlay's web view may load (OS-neutral, tested on the Mac): the overlay page's own files, from
//! `https://margin.invalid/<file>`, answered by the app itself (webview.rs `WebResourceRequested`), with the
//! Mac's Content-Security-Policy (app/platforms/macos/shell/OverlayWebView.swift `OverlaySchemeHandler.policy`). Every other
//! request, of any host and any scheme the web view lets the app see, is answered 403: the network is blocked,
//! as on the Mac. One more: the pictures spaces' backgrounds name, at `margin-app://app/background/<id>` (Margin's own
//! scheme, the Mac's address for them, registered for the web view: webview.rs), served by id alone from margin-core's
//! `BackgroundStore`.
//!
//! The files are read once, when the app starts (`OverlayFiles::load`), so nothing is read from disk on the UI
//! thread later: a rebuilt `dist/app` is picked up at the next launch.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

/// The overlay's origin. `.invalid` never resolves (RFC 2606), and https makes the page a secure context.
pub const ORIGIN: &str = "https://margin.invalid";
pub const HOST: &str = "margin.invalid";
/// The page every overlay loads.
pub const PAGE: &str = "https://margin.invalid/overlay.html";

/// Copied from OverlayWebView.swift (PLAN.md §4): scripts only Margin's own, styles adopted or inline, images
/// and fonts from data and blobs (a theme's bundled files), no connections, no frames, nothing posted. Images from
/// Margin's own scheme too (the spaces' pictures): on the Mac it's the page's own (`'self'`), here another origin's.
pub const POLICY: &str = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: margin-app:; font-src 'self' data: blob:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";

/// Margin's own scheme, as the Mac's page has it (OverlayWebView.swift `OverlaySchemeHandler.scheme`): here only the
/// spaces' pictures, `margin-app://app/background/<id>`.
pub const APP_SCHEME: &str = "margin-app";

/// The picture a request asks for: a GET of `margin-app://app/background/<id>`, `<id>` 64 lowercase hex digits (its
/// bytes' SHA-256: margin-core's `BackgroundStore` looks it up by that alone); a query or fragment is ignored.
pub fn requested_picture(uri: &str, method: &str) -> Option<String> {
    if !method.eq_ignore_ascii_case("GET") {
        return None;
    }
    let rest = uri.strip_prefix("margin-app://app/background/")?;
    let id = rest.split(['#', '?']).next().unwrap_or("");
    (id.len() == 64 && id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))).then(|| id.to_string())
}

/// The content type for a file of the overlay's folder, by extension; `None`: not served.
pub fn content_type(name: &str) -> Option<&'static str> {
    match name.rsplit_once('.')?.1 {
        "html" => Some("text/html; charset=utf-8"),
        "js" => Some("text/javascript; charset=utf-8"),
        "css" => Some("text/css; charset=utf-8"),
        _ => None,
    }
}

/// The file a request asks for, if it's one Margin serves: a GET of `https://margin.invalid/<name>` (a query or
/// fragment is ignored), `<name>` one path segment, not starting with a dot, of a served type.
pub fn requested_file(uri: &str, method: &str) -> Option<String> {
    if !method.eq_ignore_ascii_case("GET") {
        return None;
    }
    let rest = uri.strip_prefix("https://")?;
    let rest = rest.split(['#', '?']).next().unwrap_or("");
    let (host, path) = rest.split_once('/')?;
    if !host.eq_ignore_ascii_case(HOST) {
        return None;
    }
    let name = path;
    let ok = !name.is_empty()
        && !name.starts_with('.')
        && name.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b))
        && content_type(name).is_some();
    ok.then(|| name.to_string())
}

/// The folder of the theme store's pictures in the overlay's folder (`dist/app/pictures/`).
pub const PICTURES_DIR: &str = "pictures";

/// The theme store's picture a request asks for: a GET of `https://margin.invalid/pictures/<name>.webp`, `<name>` as a
/// served file's. Streamed from the disk as it's shown (webview.rs), never among the files kept in memory.
pub fn requested_theme_picture(uri: &str, method: &str) -> Option<String> {
    if !method.eq_ignore_ascii_case("GET") {
        return None;
    }
    let name = uri.strip_prefix(ORIGIN)?.strip_prefix('/')?.strip_prefix(PICTURES_DIR)?.strip_prefix('/')?;
    let ok = name.ends_with(".webp")
        && !name.starts_with('.')
        && name.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b"-.".contains(&b));
    ok.then(|| name.to_string())
}

/// The headers of a served file, as WebView2's `CreateWebResourceResponse` takes them (`\r\n` between).
pub fn headers_ok(content_type: &str, length: usize) -> String {
    format!(
        "Content-Type: {content_type}\r\nContent-Length: {length}\r\nContent-Security-Policy: {POLICY}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff"
    )
}

/// The headers of a refusal.
pub fn headers_refused() -> String {
    format!("Content-Security-Policy: {POLICY}\r\nCache-Control: no-store")
}

/// The overlay's files, in memory.
#[derive(Clone, Debug, Default)]
pub struct OverlayFiles {
    files: HashMap<String, Vec<u8>>,
    /// Where the theme store's pictures are.
    pictures: Option<PathBuf>,
}

impl OverlayFiles {
    /// Reads every served file directly in `dir` (not its subfolders). Files of other types are left out.
    pub fn load(dir: &Path) -> std::io::Result<Self> {
        let mut files = HashMap::new();
        for entry in std::fs::read_dir(dir)? {
            let entry = entry?;
            let Some(name) = entry.file_name().to_str().map(str::to_string) else { continue };
            if requested_file(&format!("{ORIGIN}/{name}"), "GET").is_none() || !entry.file_type()?.is_file() {
                continue;
            }
            files.insert(name, std::fs::read(entry.path())?);
        }
        Ok(Self { files, pictures: Some(dir.join(PICTURES_DIR)) })
    }

    pub fn from_map(files: HashMap<String, Vec<u8>>) -> Self {
        Self { files, pictures: None }
    }

    pub fn get(&self, name: &str) -> Option<&[u8]> {
        self.files.get(name).map(Vec::as_slice)
    }

    /// Where a theme's picture is (`name`: `requested_theme_picture`'s).
    pub fn theme_picture(&self, name: &str) -> Option<PathBuf> {
        self.pictures.as_ref().map(|dir| dir.join(name))
    }

    pub fn has_page(&self) -> bool {
        self.files.contains_key("overlay.html")
    }

    pub fn names(&self) -> Vec<&str> {
        let mut v: Vec<&str> = self.files.keys().map(String::as_str).collect();
        v.sort();
        v
    }
}

/// How one request is answered.
#[derive(Debug, PartialEq, Eq)]
pub enum Answer<'a> {
    File {
        body: &'a [u8],
        content_type: &'static str,
    },
    /// A space's picture, by its id: the store's file, streamed (webview.rs).
    Picture(String),
    /// One of the theme store's pictures, by its name: the overlay's folder's file, streamed (webview.rs).
    ThemePicture(String),
    Refused,
}

pub fn answer<'a>(files: &'a OverlayFiles, uri: &str, method: &str) -> Answer<'a> {
    if let Some(id) = requested_picture(uri, method) {
        return Answer::Picture(id);
    }
    if let Some(name) = requested_theme_picture(uri, method) {
        return Answer::ThemePicture(name);
    }
    match requested_file(uri, method) {
        Some(name) => match (files.get(&name), content_type(&name)) {
            (Some(body), Some(content_type)) => Answer::File { body, content_type },
            _ => Answer::Refused,
        },
        None => Answer::Refused,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_spaces_picture_by_its_id_alone() {
        let id = "a".repeat(64);
        assert_eq!(requested_picture(&format!("margin-app://app/background/{id}"), "GET"), Some(id.clone()));
        assert_eq!(requested_picture(&format!("margin-app://app/background/{id}?x#y"), "get"), Some(id.clone()));
        for uri in [
            format!("margin-app://app/background/{}", "A".repeat(64)),
            format!("margin-app://app/background/{}", "a".repeat(63)),
            format!("margin-app://app/background/{id}/x"),
            format!("margin-app://app/background/../{id}"),
            format!("margin-app://evil/background/{id}"),
            "margin-app://app/overlay.html".to_string(),
            format!("https://margin.invalid/background/{id}"),
        ] {
            assert_eq!(requested_picture(&uri, "GET"), None, "{uri}");
        }
        assert_eq!(requested_picture(&format!("margin-app://app/background/{id}"), "POST"), None);
        let files = OverlayFiles::default();
        assert_eq!(answer(&files, &format!("margin-app://app/background/{id}"), "GET"), Answer::Picture(id));
        assert_eq!(
            answer(&files, "margin-app://app/overlay.html", "GET"),
            Answer::Refused,
            "nothing else of the scheme"
        );
        assert!(POLICY.contains("img-src 'self' data: blob: margin-app:;"));
    }

    #[test]
    fn a_themes_picture_by_its_name_alone() {
        let at = |rest: &str| format!("https://margin.invalid/{rest}");
        let name = "liquid-glass.card.light.webp";
        assert_eq!(requested_theme_picture(&at(&format!("pictures/{name}")), "GET").as_deref(), Some(name));
        for rest in [
            "pictures/",
            "pictures/.webp",
            "pictures/a.png",
            "pictures/../overlay.webp",
            "pictures/%2e%2e.webp",
            "pictures/a/b.webp",
            "pictures/a.webp?x=1",
            "a.webp",
        ] {
            assert_eq!(requested_theme_picture(&at(rest), "GET"), None, "{rest}");
        }
        assert_eq!(requested_theme_picture(&at("pictures/a.webp"), "POST"), None);
        assert_eq!(requested_theme_picture("https://margin.invalid.evil.test/pictures/a.webp", "GET"), None);
        let files = OverlayFiles::default();
        assert_eq!(answer(&files, &at("pictures/a.webp"), "GET"), Answer::ThemePicture("a.webp".to_string()));
    }

    #[test]
    fn only_margins_files() {
        assert_eq!(requested_file("https://margin.invalid/overlay.html", "GET").as_deref(), Some("overlay.html"));
        assert_eq!(requested_file("https://MARGIN.invalid/overlay.js?x=1#y", "get").as_deref(), Some("overlay.js"));
        assert_eq!(requested_file("https://margin.invalid/arcadia.js", "GET").as_deref(), Some("arcadia.js"));
        for (uri, method) in [
            ("https://margin.invalid/overlay.html", "POST"),
            ("http://margin.invalid/overlay.html", "GET"),
            ("https://margin.invalid.evil.test/overlay.html", "GET"),
            ("https://evil.test/overlay.html", "GET"),
            ("https://margin.invalid/sub/overlay.js", "GET"),
            ("https://margin.invalid/../overlay.js", "GET"),
            ("https://margin.invalid/.hidden.js", "GET"),
            ("https://margin.invalid/%2e%2e.js", "GET"),
            ("https://margin.invalid/image.png", "GET"),
            ("https://margin.invalid/", "GET"),
            ("https://margin.invalid", "GET"),
            ("file:///C:/overlay.html", "GET"),
            ("data:text/html,hi", "GET"),
            ("wss://margin.invalid/overlay.js", "GET"),
        ] {
            assert_eq!(requested_file(uri, method), None, "{uri}");
        }
    }

    #[test]
    fn answers() {
        let files = OverlayFiles::from_map(HashMap::from([("overlay.html".to_string(), b"<p>".to_vec())]));
        assert_eq!(
            answer(&files, PAGE, "GET"),
            Answer::File { body: b"<p>", content_type: "text/html; charset=utf-8" }
        );
        assert_eq!(answer(&files, "https://margin.invalid/overlay.js", "GET"), Answer::Refused);
        assert_eq!(answer(&files, "https://example.com/", "GET"), Answer::Refused);
    }

    #[test]
    fn headers_carry_the_policy() {
        let h = headers_ok("text/html; charset=utf-8", 3);
        assert!(h.contains("Content-Length: 3\r\n"));
        assert!(h.contains("connect-src 'none'"));
        assert!(!h.ends_with("\r\n"));
        assert!(headers_refused().starts_with("Content-Security-Policy: default-src 'none'"));
    }

    #[test]
    fn loads_the_folder() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("overlay.html"), "<html>").unwrap();
        std::fs::write(dir.path().join("overlay.js"), "1").unwrap();
        std::fs::write(dir.path().join("notes.txt"), "x").unwrap();
        std::fs::write(dir.path().join(".x.js"), "x").unwrap();
        std::fs::create_dir(dir.path().join("sub.js")).unwrap();
        let files = OverlayFiles::load(dir.path()).unwrap();
        assert_eq!(files.names(), vec!["overlay.html", "overlay.js"]);
        assert!(files.has_page());
    }
}
