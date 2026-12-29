//! The AIs somebody can choose, a row each: what they're called, how they're spoken to, where their program is looked for,
//! how it's got and signed in, and what's said before the first question. What differs from one AI to the next stands
//! here or in its file under `wire/`, nowhere else.
//!
//! - A program is the person's own, as its maker ships it, and signed in on its maker's page, as the maker documents it.
//!   Margin never reads its sign-in, never signs it out, never changes its settings.
//! - It's started with clean surroundings ([`environment`]): a key found in the person's own could be used before their
//!   plan, and that costs money, so none is passed on.
//! - Nothing it's asked here lands in its own lists of chats: each tool's own switch for that is in its row or its wire.

use std::path::Path;

use serde_json::{Value, json};

/// The system this runs on: the shell says which, the core has no code of its own for one. What differs between them for
/// a program that's got, looked for and started stands here and in [`super::setup`].
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum System {
    #[default]
    Mac,
    Windows,
}

/// The way an AI is spoken to.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Speaks {
    Claude,
    Codex,
    /// The open protocol for such programs: Antigravity's, Grok's.
    Agent,
    Copilot,
    /// A key of the person's, or a server on this Mac.
    Http,
    /// The system's own model.
    Apple,
}

/// The program an AI on a plan is spoken to through.
#[derive(Clone, Copy, Debug)]
pub struct Tool {
    pub name: &'static str,
    pub program: &'static str,
    /// Looked for after the folders every tool lands in ([`FOLDERS`]), under the person's own folder.
    pub folder: Option<&'static str>,
    /// The first version whose lines are the ones in its wire.
    pub least: (u32, u32, u32),
    /// The maker's own installer: loaded to a file first, run then, never as an administrator.
    pub mac: Get,
    pub windows: Get,
    /// The team its maker signs its program as (the Mac's `codesign`), looked at once Margin has got it.
    pub signed_by: &'static str,
    /// Asks whether it's signed in, without a question to the AI. None: its wire asks.
    pub status: &'static [&'static str],
    /// Signs in: it opens its maker's page by itself and ends when that's done. None: the wire gives the page.
    pub sign_in: &'static [&'static str],
    /// The same with a code to type on the page, when the page can't come back.
    pub sign_in_code: &'static [&'static str],
    /// The switches it always gets, as surroundings.
    pub quiet: &'static [(&'static str, &'static str)],
    /// What's said beside Get, when its installer does more than put a program there.
    pub also: Option<&'static str>,
}

#[derive(Clone, Copy, Debug)]
pub struct Get {
    pub url: &'static str,
    pub shell: &'static str,
    /// About how much is loaded (MB); 0: not known.
    pub mb: u32,
}

pub struct Provider {
    pub id: &'static str,
    /// What people call it.
    pub name: &'static str,
    pub maker: &'static str,
    /// Its account or plan, as its maker calls it ("a Claude plan").
    pub plan: &'static str,
    /// The row's line before it's set up.
    pub with: &'static str,
    pub speaks: Speaks,
    pub tool: Option<Tool>,
    /// The model a question gets when the person chose none: a quick one.
    pub quick: &'static str,
    /// Where a plan and what's used of it is looked at.
    pub plan_page: &'static str,
    /// A sentence of its maker's terms that a person should know before.
    pub before: Option<&'static str>,
    /// Shown under More.
    pub more: bool,
    /// It can be chosen. (Off: its maker's answer is waited for, or something it needs isn't built.)
    pub on: bool,
    /// Its maker wants its program to do the job itself: it gets the steps as tools, never a block to write
    /// ([`super::tools`]).
    pub works_itself: bool,
}

/// Where a program is looked for on a Mac, in this order; `~` is the person's folder.
pub const FOLDERS: [&str; 3] = ["~/.local/bin", "/opt/homebrew/bin", "/usr/local/bin"];
/// The short path a program gets.
const PATH: &str = "/usr/bin:/bin:/usr/sbin:/sbin";
const WINDOWS_PATH: &str = "C:\\Windows\\System32;C:\\Windows;C:\\Windows\\System32\\WindowsPowerShell\\v1.0";

pub const PROVIDERS: &[Provider] = &[
    Provider {
        id: "claude",
        name: "Claude",
        maker: "Anthropic",
        plan: "a Claude plan",
        with: "Through Claude Code",
        speaks: Speaks::Claude,
        tool: Some(Tool {
            name: "Claude Code",
            program: "claude",
            folder: None,
            least: (2, 1, 300),
            mac: Get { url: "https://claude.ai/install.sh", shell: "bash", mb: 324 },
            windows: Get { url: "https://claude.ai/install.ps1", shell: "powershell", mb: 324 },
            signed_by: "Q6L2SF6YDW",
            status: &["auth", "status", "--json"],
            sign_in: &["auth", "login"],
            sign_in_code: &[],
            quiet: &[("DISABLE_AUTOUPDATER", "1"), ("CLAUDE_CODE_SKIP_PROMPT_HISTORY", "1")],
            also: None,
        }),
        quick: "haiku",
        plan_page: "https://claude.ai/settings/usage",
        before: None,
        more: false,
        on: true,
        works_itself: false,
    },
    Provider {
        id: "chatgpt",
        name: "ChatGPT",
        maker: "OpenAI",
        plan: "a ChatGPT plan",
        with: "With your ChatGPT account",
        speaks: Speaks::Codex,
        tool: Some(Tool {
            name: "Codex",
            program: "codex",
            folder: None,
            least: (0, 170, 0),
            mac: Get { url: "https://chatgpt.com/codex/install.sh", shell: "sh", mb: 0 },
            windows: Get { url: "https://chatgpt.com/codex/install.ps1", shell: "powershell", mb: 0 },
            signed_by: "2DC432GLL2",
            status: &["login", "status"],
            sign_in: &[],
            sign_in_code: &[],
            quiet: &[],
            also: None,
        }),
        quick: "gpt-6-luna",
        plan_page: "https://chatgpt.com/codex/settings/usage",
        before: None,
        more: false,
        on: true,
        works_itself: false,
    },
    Provider {
        id: "mac",
        name: "On This Mac",
        maker: "Apple",
        plan: "",
        with: "Apple’s own. Private, works offline",
        speaks: Speaks::Apple,
        tool: None,
        quick: "",
        plan_page: "",
        before: None,
        more: false,
        on: true,
        works_itself: false,
    },
    Provider {
        id: "gemini",
        name: "Gemini",
        maker: "Google",
        plan: "a Google AI plan",
        with: "Free with a Google account",
        speaks: Speaks::Agent,
        tool: Some(Tool {
            name: "Antigravity",
            program: "agy",
            folder: None,
            least: (1, 6, 0),
            mac: Get { url: "https://antigravity.google/cli/install.sh", shell: "bash", mb: 107 },
            windows: Get { url: "https://antigravity.google/cli/install.ps1", shell: "powershell", mb: 107 },
            signed_by: "EQHXZ8M8AV",
            // (It prints a mail address: only its exit code is read.)
            status: &["login", "--status"],
            sign_in: &["login"],
            sign_in_code: &["login", "--no-browser"],
            quiet: &[("AGY_CLI_DISABLE_AUTO_UPDATE", "1")],
            also: Some("It also adds itself to the settings of your command line."),
        }),
        quick: "gemini-4-hydrogen-low",
        plan_page: "",
        before: Some("Google may use what you ask to improve its AI. You can turn that off in Antigravity."),
        more: false,
        on: true,
        works_itself: true,
    },
    Provider {
        id: "copilot",
        name: "Copilot",
        maker: "GitHub",
        plan: "a GitHub account",
        with: "Free with a GitHub account",
        speaks: Speaks::Copilot,
        tool: Some(Tool {
            name: "Copilot",
            program: "copilot",
            folder: None,
            least: (1, 0, 100),
            mac: Get { url: "https://gh.io/copilot-install", shell: "bash", mb: 164 },
            windows: Get { url: "https://gh.io/copilot-install.ps1", shell: "powershell", mb: 164 },
            signed_by: "VEKTX9H2N7",
            status: &[],
            sign_in: &["login"],
            sign_in_code: &["login", "--device-code"],
            quiet: &[
                ("COPILOT_TELEMETRY_DISABLED", "true"),
                ("COPILOT_DISABLE_LOGIN_SHELL_ENV", "1"),
                ("COPILOT_AUTO_UPDATE", "false"),
            ],
            also: None,
        }),
        quick: "",
        plan_page: "https://github.com/settings/copilot",
        before: None,
        more: true,
        on: true,
        works_itself: false,
    },
    Provider {
        id: "grok",
        name: "Grok",
        maker: "xAI",
        plan: "a Grok plan",
        with: "With a Grok plan",
        speaks: Speaks::Agent,
        tool: Some(Tool {
            name: "Grok",
            program: "grok",
            folder: Some("~/.grok/bin"),
            least: (0, 2, 100),
            mac: Get { url: "https://x.ai/cli/unified/install.sh", shell: "bash", mb: 0 },
            windows: Get { url: "https://x.ai/cli/unified/install.ps1", shell: "powershell", mb: 0 },
            signed_by: "5Y6N3AJ54S",
            status: &["models"],
            sign_in: &["login"],
            sign_in_code: &["login", "--device-auth"],
            quiet: &[
                ("GROK_STORAGE_MODE", "local"),
                ("GROK_DISABLE_AUTOUPDATER", "1"),
                ("GROK_TELEMETRY_ENABLED", "false"),
                ("GROK_FEEDBACK_ENABLED", "false"),
            ],
            also: None,
        }),
        quick: "",
        plan_page: "https://grok.com/?_s=billing",
        // (Its chats are kept apart in a folder of Margin's, and its sign-in lies in that folder too.)
        before: Some("You sign in to Grok once more, only for Margin, so your talks here stay out of Grok’s own list."),
        more: true,
        on: true,
        works_itself: false,
    },
    key("anthropic", "Claude, with a key", "Anthropic", "https://console.anthropic.com/settings/billing"),
    key("openai", "ChatGPT, with a key", "OpenAI", "https://platform.openai.com/usage"),
    key("google", "Gemini, with a key", "Google", "https://aistudio.google.com/usage"),
    key("openrouter", "OpenRouter", "OpenRouter", "https://openrouter.ai/activity"),
    Provider { with: "On this Mac", ..key("local", "A local AI", "", "") },
];

const fn key(id: &'static str, name: &'static str, maker: &'static str, page: &'static str) -> Provider {
    Provider {
        id,
        name,
        maker,
        plan: "",
        with: "Use a key instead…",
        speaks: Speaks::Http,
        tool: None,
        quick: "",
        plan_page: page,
        before: None,
        more: true,
        on: true,
        works_itself: false,
    }
}

pub fn provider(id: &str) -> Option<&'static Provider> {
    PROVIDERS.iter().find(|p| p.id == id)
}

impl Provider {
    /// Whether what's asked leaves this Mac: agreed to once, before the first question.
    pub fn on_the_web(&self) -> bool {
        !matches!(self.id, "mac" | "local")
    }

    /// Whether it needs a key of the person's.
    pub fn takes_a_key(&self) -> bool {
        self.speaks == Speaks::Http && self.id != "local"
    }

    /// The backend of `brief/ai` a key's requests are built by.
    pub fn backend(&self) -> Option<crate::brief::ai::Backend> {
        if self.speaks == Speaks::Http { crate::brief::ai::Backend::of(self.id) } else { None }
    }

    /// The model asked when the person chose none.
    pub fn quick_model(&self) -> &str {
        match self.backend() {
            Some(b) => b.default_model(crate::brief::ai::Tier::Small).unwrap_or(""),
            None => self.quick,
        }
    }
}

impl Tool {
    fn file(&self, system: System) -> String {
        match system {
            System::Mac => self.program.to_owned(),
            System::Windows => format!("{}.exe", self.program),
        }
    }

    /// Its installer here.
    pub fn get(&self, system: System) -> &Get {
        match system {
            System::Mac => &self.mac,
            System::Windows => &self.windows,
        }
    }

    /// The files that may be its program, in the order they're looked for: in `folders` ([`FOLDERS`]), then its own.
    pub fn places(&self, home: &Path, folders: &[String], system: System) -> Vec<String> {
        folders
            .iter()
            .map(String::as_str)
            .chain(self.folder)
            .map(|f| match f.strip_prefix("~/") {
                Some(rest) => home.join(rest).join(self.file(system)).to_string_lossy().into_owned(),
                None => format!("{f}/{}", self.file(system)),
            })
            .collect()
    }

    /// Whether what `--version` printed is new enough; none: no version in it.
    pub fn is_new_enough(&self, printed: &str) -> Option<bool> {
        let version = printed
            .split(|c: char| !(c.is_ascii_digit() || c == '.'))
            .map(|w| w.trim_matches('.'))
            .find(|w| w.split('.').filter(|n| !n.is_empty()).count() >= 3)?;
        let mut numbers = version.split('.').map(|n| n.parse::<u32>().unwrap_or(0));
        let mut next = || numbers.next().unwrap_or(0);
        Some((next(), next(), next()) >= self.least)
    }
}

/// The surroundings a program is started with: who it is, a short path, that there's no terminal, the tool's own quiet
/// switches, and nothing else of the person's.
pub fn environment(tool: &Tool, home: &Path, user: &str, system: System) -> Vec<(String, String)> {
    let own = home.join(".local").join("bin").to_string_lossy().into_owned();
    let home = home.to_string_lossy().into_owned();
    let mut out: Vec<(String, String)> = if system == System::Windows {
        vec![
            ("USERPROFILE".into(), home.clone()),
            ("APPDATA".into(), format!("{home}\\AppData\\Roaming")),
            ("LOCALAPPDATA".into(), format!("{home}\\AppData\\Local")),
            ("TEMP".into(), format!("{home}\\AppData\\Local\\Temp")),
            ("USERNAME".into(), user.into()),
            ("SystemRoot".into(), "C:\\Windows".into()),
            ("PATH".into(), format!("{own};{WINDOWS_PATH}")),
        ]
    } else {
        vec![
            ("HOME".into(), home),
            ("USER".into(), user.into()),
            ("TERM".into(), "dumb".into()),
            ("PATH".into(), format!("{own}:/opt/homebrew/bin:/usr/local/bin:{PATH}")),
        ]
    };
    out.extend(tool.quiet.iter().map(|(k, v)| ((*k).to_owned(), (*v).to_owned())));
    out
}

/// A row as the page draws it, without its state.
pub fn row(p: &Provider) -> Value {
    json!({
        "id": p.id, "name": p.name, "maker": p.maker, "plan": p.plan, "more": p.more,
        "key": p.takes_a_key(), "web": p.on_the_web(), "page": p.plan_page,
        "tool": p.tool.map(|t| json!({ "name": t.name, "mb": t.mac.mb })),
        "before": p.before,
    })
}

#[cfg(test)]
#[path = "providers_tests.rs"]
mod tests;
