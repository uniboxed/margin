//! Getting an AI and signing in, as states: where each one stands, the one short call that finds out more, and the row
//! and the card the page shows for it. Where it stands is always asked and never remembered: a sign-in seen yesterday may
//! be gone.
//!
//! What's run is the maker's own: its installer (loaded to a file, looked at, run as the person, never as an
//! administrator), its program's own sign-in on its maker's page, its own question whether it's signed in. Margin opens
//! nothing before a press, reads no sign-in, and signs nobody out.
//!
//! Every call ends by itself, and what it printed is read here ([`next`]). A line for the page can have `{until}` in it:
//! the page writes the moment (`until`, ms) there as the person's clock has it.

use std::path::Path;

use serde_json::{Value, json};

use crate::json;

use super::providers::{Provider, Speaks, System, Tool};
use super::usage::{Known, Usage};

/// "The sign-in wasn't finished": this long after its page opened (ms).
pub const SIGN_IN_FOR: f64 = 5.0 * 60_000.0;

/// Where an AI stands.
#[derive(Clone, Debug, Default, PartialEq)]
pub enum At {
    /// Nobody has looked since Margin started.
    #[default]
    Unknown,
    Looking,
    /// Its program isn't here.
    Missing,
    Getting,
    /// Getting it came to nothing.
    NotGot,
    /// It came, and isn't its maker's: never started.
    NotTheirs,
    /// Here, and not signed in; `before`: it was, a moment ago.
    SignedOut {
        before: bool,
    },
    /// On its maker's page.
    SigningIn,
    /// The sign-in wasn't finished.
    NotFinished,
    /// One small question, to be sure.
    Checking,
    Ready,
    /// The look failed: it may still work, and nobody is sent through a sign-in for that.
    Unsure,
    /// Even its version couldn't be checked. It may lack the switches that keep a chat private.
    NoVersion,
    NoPlan,
    TooOld,
    Offline,
    /// The Mac's own model: off, on its way, not on this Mac.
    Off,
    Coming,
    Cannot,
    /// A key is needed, or a server on this Mac.
    NoKey,
    NoServer,
}

impl At {
    /// A question can go to it.
    pub fn can_answer(&self) -> bool {
        matches!(self, At::Ready | At::Unsure)
    }

    /// Something is on its way.
    pub fn is_busy(&self) -> bool {
        matches!(self, At::Looking | At::Getting | At::SigningIn | At::Checking | At::Coming)
    }

    pub fn name(&self) -> &'static str {
        match self {
            At::Unknown => "unknown",
            At::Looking => "looking",
            At::Missing => "missing",
            At::Getting => "getting",
            At::NotGot => "not_got",
            At::NotTheirs => "not_theirs",
            At::SignedOut { .. } => "signed_out",
            At::SigningIn => "signing_in",
            At::NotFinished => "not_finished",
            At::Checking => "checking",
            At::Ready => "ready",
            At::Unsure => "unsure",
            At::NoVersion => "no_version",
            At::NoPlan => "no_plan",
            At::TooOld => "too_old",
            At::Offline => "offline",
            At::Off => "off",
            At::Coming => "coming",
            At::Cannot => "cannot",
            At::NoKey => "no_key",
            At::NoServer => "no_server",
        }
    }
}

/// One short call: a program that's started, prints, and ends.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Job {
    /// Its version.
    Version,
    /// Whether it's signed in.
    Status,
    /// The installer loaded to a file.
    Load,
    /// The installer run.
    Install,
    /// Whether what came is its maker's.
    Signer,
    /// Its maker's page, and the wait for it.
    SignIn,
    /// How much of the plan is used, for one that prints it.
    Usage,
}

impl Job {
    /// It asks something and ends: no download, no installer, no page a person has to finish.
    pub fn is_short(self) -> bool {
        matches!(self, Job::Version | Job::Status | Job::Signer | Job::Usage)
    }
}

/// What a call came to.
#[derive(Clone, Debug, PartialEq)]
pub enum Next {
    Run(Job),
    Is(At),
    /// Its program looked for again, now that the installer is through.
    Find,
    /// Only its own lines say whether it's signed in: opened without a question.
    Open,
}

/// The program of a call and its arguments; none: this AI has no such call. `file`: where its installer is kept.
pub fn command(
    job: Job,
    p: &Provider,
    program: &str,
    file: &Path,
    code: bool,
    system: System,
) -> Option<(String, Vec<String>)> {
    let tool = p.tool.as_ref()?;
    let words = |l: &[&str]| l.iter().map(|w| (*w).to_owned()).collect::<Vec<_>>();
    let file = file.to_string_lossy().into_owned();
    let own = |args: &[&str]| (!args.is_empty()).then(|| (program.to_owned(), words(args)));
    match job {
        Job::Version => own(&["--version"]),
        Job::Status => own(tool.status),
        Job::SignIn if code && !tool.sign_in_code.is_empty() => own(tool.sign_in_code),
        Job::SignIn => own(tool.sign_in),
        Job::Usage => (p.id == "gemini").then(|| own(&["usage", "--json"])).flatten(),
        Job::Load => {
            let curl = match system {
                System::Mac => "/usr/bin/curl",
                System::Windows => "C:\\Windows\\System32\\curl.exe",
            };
            Some((
                curl.into(),
                words(&[
                    // Ignore personal options (including headers and extra addresses).
                    "--disable",
                    "--max-time",
                    "120",
                    "--max-filesize",
                    "4194304",
                    "--fail",
                    "--silent",
                    "--show-error",
                    "--location",
                    "--proto",
                    "=https",
                    "--proto-redir",
                    "=https",
                    "--output",
                    &file,
                    tool.get(system).url,
                ]),
            ))
        }
        Job::Install => Some(match tool.get(system).shell {
            "powershell" => {
                ("powershell.exe".into(), words(&["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", &file]))
            }
            shell => (format!("/bin/{shell}"), vec![file]),
        }),
        Job::Signer if system == System::Mac => Some(("/usr/bin/codesign".into(), {
            let team = format!("-R=anchor apple generic and certificate leaf[subject.OU] = \"{}\"", tool.signed_by);
            words(&["--verify", "--strict", &team, program])
        })),
        Job::Signer => None,
    }
}

/// What comes after a call that ended with `code` and printed `text`; `got`: Margin has just got the program itself.
pub fn next(p: &Provider, job: Job, code: i64, text: &str, got: bool) -> Next {
    let Some(tool) = p.tool.as_ref() else { return Next::Is(At::Unsure) };
    match job {
        Job::Version => match tool.is_new_enough(text).filter(|_| code == 0) {
            None => Next::Is(At::NoVersion),
            Some(false) => Next::Is(At::TooOld),
            Some(true) if tool.status.is_empty() && got => Next::Is(At::SignedOut { before: false }),
            Some(true) if tool.status.is_empty() => Next::Open,
            Some(true) => Next::Run(Job::Status),
        },
        Job::Status => match signed_in(p, code, text) {
            Some(true) => Next::Is(At::Ready),
            Some(false) => Next::Is(At::SignedOut { before: false }),
            None => Next::Is(At::Unsure),
        },
        Job::Load if code == 0 => Next::Run(Job::Install),
        Job::Install if code == 0 => Next::Find,
        Job::Load | Job::Install => Next::Is(At::NotGot),
        Job::Signer if code == 0 => Next::Run(Job::Version),
        Job::Signer => Next::Is(At::NotTheirs),
        Job::SignIn if code == 0 => Next::Is(At::Checking),
        Job::SignIn => Next::Is(At::NotFinished),
        Job::Usage => Next::Is(At::Ready),
    }
}

/// Whether what its own question printed says it's signed in with a plan; none: it can't be told. (Only that is read:
/// some print a mail address beside it.)
fn signed_in(p: &Provider, code: i64, text: &str) -> Option<bool> {
    let low = text.to_lowercase();
    match p.id {
        "claude" => {
            let v: Value = serde_json::from_str(text.get(text.find('{')?..)?.trim()).ok()?;
            // (A key set up in it costs money for each question: that isn't the plan.)
            Some(json::boolean(v.get("loggedIn"))? && json::string(v.get("authMethod")) == Some("claude.ai"))
        }
        "chatgpt" => match code {
            0 => Some(!low.contains("api key")),
            1 => Some(false),
            _ => None,
        },
        "grok" if low.contains("not authenticated") => Some(false),
        "grok" => (code == 0).then_some(true),
        _ => match code {
            0 => Some(true),
            1 => Some(false),
            _ => None,
        },
    }
}

/// What came as its installer is a script, and not a page that says something else.
pub fn is_script(file: &Path, system: System) -> bool {
    let Ok(text) = std::fs::read(file) else { return false };
    let start = String::from_utf8_lossy(&text[..text.len().min(400)])
        .trim_start_matches('\u{feff}')
        .trim_start()
        .to_lowercase();
    text.len() > 40 && !start.starts_with('<') && (system == System::Windows || start.starts_with("#!"))
}

/// The address a sign-in printed, for *Open Again*: its maker's own page and no other.
pub fn page_in(p: &Provider, text: &str) -> Option<String> {
    let hosts: &[&str] = match p.id {
        "claude" => &["claude.ai", "claude.com", "anthropic.com"],
        "chatgpt" => &["openai.com", "chatgpt.com"],
        "gemini" => &["google.com", "antigravity.google"],
        "copilot" => &["github.com"],
        "grok" => &["x.ai", "grok.com"],
        _ => &[],
    };
    text.split(|c: char| c.is_whitespace() || c.is_control() || "\"'<>".contains(c))
        // (A program that colors what it prints has marks right in front of it.)
        .filter_map(|w| Some(w.get(w.find("https://")?..)?.trim_end_matches(['.', ',', ')'])))
        .find_map(|w| {
            let parts = crate::library::js::url_parts(w)?;
            let host = parts.hostname;
            hosts.iter().any(|h| host == **h || host.ends_with(&format!(".{h}"))).then(|| w.to_owned())
        })
}

/// Whether a code a person typed can be one: it goes to the program's own question, as one line.
pub fn code_ok(code: &str) -> bool {
    (4..=600).contains(&code.len()) && code.bytes().all(|b| b.is_ascii_graphic())
}

/// Everything the page needs to draw a row in Settings and the card that sets the AI up: the same in the chat.
pub struct Stand<'a> {
    pub at: &'a At,
    pub usage: &'a Usage,
    pub now: f64,
    /// It was got or signed in from here, so it's said when it's ready.
    pub fresh: bool,
    pub system: System,
}

/// `{ words, does: { type: "ai.setup", ai, step } }`: the page sends `does` as it stands.
fn button(p: &Provider, words: &str, step: &str) -> Value {
    json!({ "words": words, "does": { "type": "ai.setup", "ai": p.id, "step": step } })
}

/// A row's line and its one button.
pub fn line(p: &Provider, s: &Stand) -> (String, Option<f64>, Value) {
    let none = Value::Null;
    let maker = if p.maker.is_empty() { p.name } else { p.maker };
    let plain = |t: &str, b: Value| (t.to_owned(), None, b);
    match s.at {
        At::Unknown | At::Looking => plain("", none),
        At::Missing => plain(p.with, button(p, "Set Up", "card")),
        At::Getting => plain(&format!("Getting it from {maker}…"), button(p, "Cancel", "cancel")),
        At::NotGot => plain("Couldn’t get it", button(p, "Try Again", "get")),
        At::NotTheirs => plain(&format!("What came isn’t signed by {maker}"), button(p, "Try Again", "get")),
        At::SignedOut { before: true } => plain("You’ve been signed out", button(p, "Sign In", "card")),
        At::SignedOut { .. } | At::NotFinished => plain("Not signed in", button(p, "Sign In", "card")),
        At::SigningIn => plain("Finish on that page", button(p, "Cancel", "cancel")),
        At::Checking => plain("One moment…", none),
        At::NoVersion => plain("Couldn’t check the version", button(p, "Try Again", "look")),
        At::Unsure if p.speaks != Speaks::Http => {
            plain("Couldn’t check. It may still work.", button(p, "Try Again", "look"))
        }
        At::NoPlan => plain("This account has no plan for this", button(p, "See Plans", "plans")),
        At::TooOld => plain("Needs an update", button(p, "Update", "get")),
        At::Offline => plain("Needs internet", none),
        At::Off => plain("Turn on Apple Intelligence", button(p, "Open System Settings", "system")),
        At::Coming => plain("macOS is still getting it ready", none),
        At::Cannot => plain("This Mac can’t run it", none),
        At::NoKey => plain(p.with, button(p, "Set Up", "key")),
        At::NoServer => plain("Isn’t running", button(p, "Try Again", "look")),
        At::Ready | At::Unsure => {
            if p.id == "mac" {
                return plain(p.with, none);
            }
            match s.usage.nearest(s.now) {
                Some(bar) if bar.used >= 100.0 && bar.resets.is_some() => {
                    ("Limit reached. Back {until}".into(), bar.resets, none)
                }
                Some(bar) if bar.used >= 100.0 => plain("Limit reached", none),
                Some(bar) if s.usage.known == Known::Yes => {
                    // ("38% used this week", "41% used of 5 hours")
                    plain(&format!("{}% used {}", bar.used.round() as i64, bar.span.said()), none)
                }
                _ => plain("Ready", none),
            }
        }
    }
}

/// The card that sets it up, as it is now: `{ title, text, note?, main, other?, link?, field? }`; none: nothing to do.
pub fn card(p: &Provider, s: &Stand) -> Option<Value> {
    let maker = p.maker;
    let tool = p.tool.as_ref();
    let get = tool.map_or(String::new(), |t| format!("Get {}", t.name));
    let set_up = format!("Set up {}", p.name);
    let of = |title: &str, text: String, main: Value| json!({ "title": title, "text": text, "main": main });
    let mut card = match s.at {
        At::Missing | At::TooOld | At::NotGot | At::NotTheirs => {
            let tool = tool?;
            let size = match tool.get(s.system).mb {
                0 => String::new(),
                mb => format!(" About {} MB.", (f64::from(mb) / 10.0).round() as u32 * 10),
            };
            let (title, text, words) = match s.at {
                At::TooOld => (
                    format!("{} needs an update", tool.name),
                    format!("The one on this Mac is too old for Margin.{size}"),
                    "Update",
                ),
                At::NotGot => (set_up, "Couldn’t get it. Check your internet.".into(), "Try Again"),
                At::NotTheirs => {
                    (set_up, format!("What came isn’t signed by {maker}, so Margin won’t start it."), "Try Again")
                }
                _ => (set_up, format!("{maker}’s own app that Margin talks to.{size}"), get.as_str()),
            };
            let mut card = of(&title, text, button(p, words, "get"));
            if let Some(also) = tool.also {
                card["note"] = also.into();
            }
            card["what"] = what(p, tool, s.system);
            card
        }
        At::Getting => {
            of(&set_up, format!("Getting it from {maker}… You can go on meanwhile."), button(p, "Cancel", "cancel"))
        }
        At::SignedOut { .. } => of(
            &format!("Sign in to {}", p.name),
            format!("{maker}’s page opens. You sign in there, not in Margin."),
            button(p, "Open Sign-In Page", "sign_in"),
        ),
        At::NoVersion => of(&set_up, "Couldn’t check the version.".into(), button(p, "Try Again", "look")),
        At::NotFinished => of(
            &format!("Sign in to {}", p.name),
            "The sign-in wasn’t finished.".into(),
            button(p, "Open Sign-In Page", "sign_in"),
        ),
        At::SigningIn => {
            let mut card = of(
                &format!("Sign in to {}", p.name),
                "Finish on that page. Margin goes on by itself.".into(),
                button(p, "Open Again", "open_again"),
            );
            card["other"] = button(p, "I Have a Code", "code");
            card["link"] = button(p, "Cancel", "cancel");
            card
        }
        At::Checking => of(&set_up, "One moment…".into(), Value::Null),
        At::Ready if s.fresh => {
            let plan = s
                .usage
                .plan
                .as_deref()
                .filter(|p| !p.is_empty())
                .map_or(String::new(), |p| format!(" It uses your {p} plan."));
            of(&format!("{} is ready.{plan}", p.name), String::new(), Value::Null)
        }
        At::NoPlan => {
            let name = tool.map_or(p.name, |t| t.name);
            of(&set_up, format!("This account’s plan doesn’t include {name}."), button(p, "See Plans", "plans"))
        }
        At::Off => of(
            p.name,
            "Turn on Apple Intelligence to use the AI on this Mac.".into(),
            button(p, "Open System Settings", "system"),
        ),
        At::Coming => of(p.name, "macOS is still getting it ready.".into(), Value::Null),
        At::NoKey => of(
            &set_up,
            "Margin asks for your key in a window of its own and keeps it in the Keychain.".into(),
            button(p, "Add Your Key…", "key"),
        ),
        _ => return None,
    };
    if let Some(before) = p.before {
        card["before"] = before.into();
    }
    Some(card)
}

/// "What will be loaded?": the maker, the address, where it lands.
fn what(p: &Provider, tool: &Tool, system: System) -> Value {
    let get = tool.get(system);
    json!({ "maker": p.maker, "address": get.url, "command": format!("{} {}", get.shell, get.url), "folder": tool.folder.unwrap_or("~/.local/bin") })
}

/// Capital first, as its maker writes a plan's name ("max" → "Max").
pub fn plan_name(said: &str) -> String {
    let mut c = said.trim().chars();
    let name: String = c.next().map_or(String::new(), |f| f.to_uppercase().chain(c).collect());
    super::cut(&name.replace(['_', '-'], " "), 30)
}

#[cfg(test)]
#[path = "setup_tests.rs"]
mod tests;
