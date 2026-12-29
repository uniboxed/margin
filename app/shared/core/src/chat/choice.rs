//! Which AI answers, which model, what was agreed to: `ai.json` beside the Brief's, of its own. No step can read or write
//! it, and nothing of a tool's stands in it: no sign-in, no plan, no usage (those are asked for and kept in memory), no
//! key (the Keychain).

use std::collections::BTreeMap;
use std::io;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};

use crate::data::store::write_atomically;
use crate::json;

use super::providers::provider;

pub const FILE: &str = "ai.json";
const LARGEST: u64 = 256 * 1024;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Choice {
    /// The AI that answers; none: not chosen yet.
    pub ai: Option<String>,
    /// The model of each, where the person chose one.
    pub models: BTreeMap<String, String>,
    pub thinking: BTreeMap<String, String>,
    /// The AIs on the web it was agreed to send questions to.
    pub agreed: Vec<String>,
    /// The spaces kept from AIs.
    pub hidden: Vec<String>,
    /// The small line "answered on this Mac" was shown.
    pub told: bool,
    pub port: u16,
}

pub struct ChoiceStore {
    path: Option<PathBuf>,
    pub now: Choice,
}

impl ChoiceStore {
    /// The file under Margin's data folder; one that can't be read is as if there were none.
    pub fn beside(root: &Path) -> ChoiceStore {
        let path = root.join(FILE);
        let small = std::fs::metadata(&path).is_ok_and(|m| m.len() <= LARGEST);
        let text = if small { std::fs::read_to_string(&path).unwrap_or_default() } else { String::new() };
        ChoiceStore { now: Choice::from_text(&text), path: Some(path) }
    }

    pub fn in_memory() -> ChoiceStore {
        ChoiceStore { path: None, now: Choice::default() }
    }

    pub fn save(&self) -> io::Result<()> {
        let Some(path) = &self.path else { return Ok(()) };
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        write_atomically(self.now.to_json().to_string().as_bytes(), path)
    }
}

impl Choice {
    fn from_text(text: &str) -> Choice {
        let Ok(v) = serde_json::from_str::<Value>(text) else { return Choice::default() };
        let known = |id: &str| provider(id).is_some();
        let texts = |k: &str| -> Vec<String> {
            json::array(v.get(k)).into_iter().flatten().filter_map(Value::as_str).take(200).map(str::to_owned).collect()
        };
        Choice {
            ai: json::string(v.get("ai")).filter(|id| known(id)).map(str::to_owned),
            models: json::object(v.get("models"))
                .into_iter()
                .flatten()
                .filter(|(id, _)| known(id))
                .filter_map(|(id, m)| {
                    Some((id.clone(), m.as_str().filter(|m| crate::brief::ai::model_ok(m))?.to_owned()))
                })
                .collect(),
            thinking: json::object(v.get("thinking"))
                .into_iter()
                .flatten()
                .filter(|(id, _)| known(id))
                .filter_map(|(id, t)| {
                    Some((id.clone(), t.as_str().filter(|v| super::models::effort_ok(v))?.to_owned()))
                })
                .collect(),
            agreed: texts("agreed").into_iter().filter(|id| known(id)).collect(),
            hidden: texts("hidden"),
            told: json::boolean(v.get("told")) == Some(true),
            port: json::int(v.get("port")).and_then(|p| u16::try_from(p).ok()).unwrap_or(0),
        }
    }

    pub fn to_json(&self) -> Value {
        json!({
            "version": 1, "ai": self.ai, "models": self.models, "thinking": self.thinking, "agreed": self.agreed, "hidden": self.hidden, "told": self.told, "port": self.port,
        })
    }

    pub fn has_agreed(&self, ai: &str) -> bool {
        self.agreed.iter().any(|a| a == ai)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn its_kept_and_read_again() {
        let dir = tempfile::tempdir().unwrap();
        let mut store = ChoiceStore::beside(dir.path());
        assert_eq!(store.now, Choice::default());
        store.now.ai = Some("claude".into());
        store.now.models.insert("claude".into(), "sonnet".into());
        store.now.thinking.insert("claude".into(), "high".into());
        store.now.agreed.push("claude".into());
        store.save().unwrap();
        assert_eq!(ChoiceStore::beside(dir.path()).now, store.now);
        // (An AI nobody knows, a file that isn't one: as if there were none.)
        std::fs::write(
            dir.path().join(FILE),
            r#"{"ai":"nobody","agreed":["nobody","mac"],"models":{"claude":"a b;c"}}"#,
        )
        .unwrap();
        let read = ChoiceStore::beside(dir.path()).now;
        assert_eq!((read.ai, read.agreed, read.models.len()), (None, vec!["mac".to_owned()], 0));
        std::fs::write(dir.path().join(FILE), "{").unwrap();
        assert_eq!(ChoiceStore::beside(dir.path()).now, Choice::default());
    }
}
