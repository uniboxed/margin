//! Firefox's side of Margin's app (engines/README.md): its native-messaging host file, which names Margin's connector
//! and only Margin's extension, and where Firefox looks for it. Margin's connector writes it beside the Chromium
//! browsers' (`margin-connector --install`, app/shared/connector/). The Mac's for now: Windows (a registry key) and
//! Linux (`~/.mozilla/native-messaging-hosts`) come with their hosting of Firefox.

use std::path::{Path, PathBuf};

/// Margin's extension in Firefox: the id its manifest gives (extension/engines/gecko/manifest.json
/// `browser_specific_settings`; tests/build.test.ts checks the two agree).
pub const EXTENSION_IDS: &[&str] = &["margin@com.unibox.margin"];

/// The host file's text: the connector at `connector`, spoken to over stdio, by Margin's extension only. `name`: the
/// host's, the same in every browser.
pub fn manifest(name: &str, connector: &Path) -> String {
    let mut object = serde_json::Map::new();
    object.insert("allowed_extensions".into(), EXTENSION_IDS.into());
    object.insert("description".into(), "Margin.app's connector, for Margin's extension".into());
    object.insert("name".into(), name.into());
    object.insert("path".into(), connector.to_string_lossy().into_owned().into());
    object.insert("type".into(), "stdio".into());
    let mut text = serde_json::to_string_pretty(&serde_json::Value::Object(object)).unwrap_or_default();
    text.push('\n');
    text
}

/// The Mac's host file, under `root` (~/Library/Application Support): one folder (`Mozilla`) for every channel of
/// Firefox; none unless a Firefox has run here (its own folder is there).
pub fn host_files(root: &Path, name: &str) -> Vec<PathBuf> {
    if !root.join("Firefox").is_dir() {
        return Vec::new();
    }
    vec![root.join("Mozilla/NativeMessagingHosts").join(format!("{name}.json"))]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_host_file_names_the_connector_and_only_margins_extension() {
        let text =
            manifest("com.unibox.margin", Path::new("/Applications/Margin.app/Contents/Helpers/margin-connector"));
        let value: serde_json::Value = serde_json::from_str(&text).unwrap();
        assert_eq!(value["name"], "com.unibox.margin");
        assert_eq!(value["type"], "stdio");
        assert_eq!(value["path"], "/Applications/Margin.app/Contents/Helpers/margin-connector");
        assert_eq!(value["allowed_extensions"], serde_json::json!(["margin@com.unibox.margin"]));
    }

    #[test]
    fn only_where_firefox_has_run() {
        let root = tempfile::tempdir().unwrap();
        assert!(host_files(root.path(), "com.unibox.margin").is_empty());
        std::fs::create_dir_all(root.path().join("Firefox")).unwrap();
        assert_eq!(
            host_files(root.path(), "com.unibox.margin"),
            vec![root.path().join("Mozilla/NativeMessagingHosts/com.unibox.margin.json")]
        );
    }
}
