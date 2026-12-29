//! A few tiny questions to an AI that's signed in on this Mac: the one test that isn't made up. By hand only, as each
//! question counts to somebody's plan; the library is invented, the app has another name, the model is the quick one, and
//! nothing lands in the tool's own list.
//!
//! `MARGIN_TRY_AI=claude cargo test -p margin-core --lib real_question -- --ignored --nocapture`

use std::io::{Read, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::time::{Duration, Instant};

use super::*;

/// What the shell does with a program, as small as it can be.
struct Shell {
    s: Stage,
    programs: HashMap<u64, (Child, ChildStdin)>,
    tell: Sender<Value>,
    told: Receiver<Value>,
    until: BTreeMap<String, Instant>,
    began: Instant,
}

impl Shell {
    fn take(&mut self, event: Value) {
        self.s.home.now.set(NOW + self.began.elapsed().as_millis() as f64);
        let mut events = VecDeque::from([event]);
        while let Some(e) = events.pop_front() {
            let outs = self.s.m.take(&object(e), &self.s.home.world());
            for o in outs {
                if let Some(did) = o["do"].as_str() {
                    let kind = o["type"].as_str().unwrap();
                    println!("  does {kind} {}", o["payload"]);
                    events.push_back(self.s.carry_out(did, kind, &o["payload"]));
                } else if let Some(id) = o["start"].as_u64() {
                    self.start(id, &o);
                } else if let Some(id) = o["write"].as_u64() {
                    let text =
                        o["line"].as_str().map_or_else(|| o["text"].as_str().unwrap().to_owned(), |l| format!("{l}\n"));
                    if let Some((_, to)) = self.programs.get_mut(&id) {
                        let _ = to.write_all(text.as_bytes()).and_then(|()| to.flush());
                    }
                } else if let Some(id) = o["end"].as_u64() {
                    self.end(id);
                } else if let Some(name) = o["timer"].as_str() {
                    match o["in"].as_u64().unwrap() {
                        0 => self.until.remove(name),
                        ms => self.until.insert(name.to_owned(), Instant::now() + Duration::from_millis(ms)),
                    };
                } else {
                    self.s.keep(o);
                }
            }
        }
    }

    fn start(&mut self, id: u64, o: &Value) {
        let mut child = Command::new(o["program"].as_str().unwrap())
            .args(o["args"].as_array().unwrap().iter().filter_map(Value::as_str))
            .env_clear()
            .envs(o["env"].as_object().unwrap().iter().map(|(k, v)| (k, v.as_str().unwrap())))
            .current_dir(o["dir"].as_str().unwrap())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        let to = child.stdin.take().unwrap();
        let (mut out, mut err, tell) = (child.stdout.take().unwrap(), child.stderr.take().unwrap(), self.tell.clone());
        std::thread::spawn(move || {
            // (As it comes: a message with its length before it has no end of a line. Never cut inside a letter.)
            let (mut had, mut more) = (Vec::new(), [0; 16 * 1024]);
            while let Ok(n @ 1..) = out.read(&mut more) {
                had.extend_from_slice(&more[..n]);
                let whole = std::str::from_utf8(&had).map_or_else(|e| e.valid_up_to(), str::len);
                let text = String::from_utf8_lossy(&had.drain(..whole).collect::<Vec<_>>()).into_owned();
                let _ = tell.send(json!({ "line": id, "text": text }));
            }
            let mut said = String::new();
            let _ = err.read_to_string(&mut said);
            let _ = tell.send(json!({ "ended": id, "said": said }));
        });
        self.programs.insert(id, (child, to));
    }

    fn end(&mut self, id: u64) {
        if let Some((mut child, to)) = self.programs.remove(&id) {
            drop(to);
            let _ = child.kill();
            let _ = child.wait();
        }
    }

    /// Until `over`, or two minutes.
    fn run(&mut self, over: impl Fn(&Shell) -> bool) {
        let began = Instant::now();
        while !over(self) && began.elapsed() < Duration::from_secs(120) {
            let next = self.until.iter().min_by_key(|t| t.1).map(|(n, t)| (n.clone(), *t));
            let wait =
                next.as_ref().map_or(Duration::from_secs(1), |(_, t)| t.saturating_duration_since(Instant::now()));
            match self.told.recv_timeout(wait.min(Duration::from_secs(1))) {
                Ok(mut event) => {
                    if let Some(id) = event["ended"].as_u64() {
                        let code =
                            self.programs.remove(&id).and_then(|(mut c, _)| c.wait().ok()).and_then(|s| s.code());
                        event["code"] = code.unwrap_or(-1).into();
                    }
                    self.take(event);
                }
                Err(_) => {
                    if let Some((name, _)) = next.filter(|(_, t)| *t <= Instant::now()) {
                        self.until.remove(&name);
                        self.take(json!({ "timer": name }));
                    }
                }
            }
        }
    }
}

#[test]
#[ignore = "asks an AI that's signed in on this Mac, and counts to its plan"]
fn real_question() {
    let Ok(ai) = std::env::var("MARGIN_TRY_AI") else { return };
    let ai: &'static str = provider(&ai).expect("one of the rows").id;
    let mut shell = ready(ai, None);
    for wish in [
        "Close the pull request and the train page.",
        "Why do my tabs disappear?",
        "Make a folder called Trips and put the letters in it.",
    ] {
        let began = Instant::now();
        println!("\n> {wish}");
        let before = shell.s.ends.len();
        shell.take(json!({ "page": "ask.send", "text": wish }));
        shell.run(|sh| sh.s.ends.len() > before);
        let (n, (end, note)) = shell.s.ends.last_key_value().expect("an end");
        println!("{}\n  {end} {note:?} after {:.1} s", shell.s.turns[n], began.elapsed().as_secs_f64());
    }
    for c in &shell.s.cards {
        println!("card {c}");
    }
    shell.take(json!({ "page": "ai.usage", "ai": ai }));
    shell.run(|sh| sh.s.m.stands[ai].usage.known != Known::NotAsked);
    println!("used: {:?}", shell.s.m.stands[ai].usage.bars.iter().map(|b| b.span.id()).collect::<Vec<_>>());
    shell.take(json!({ "quit": true }));
    assert!(shell.s.ends.values().all(|e| e.0 == "done"));
}

impl Drop for Shell {
    fn drop(&mut self) {
        for id in self.programs.keys().copied().collect::<Vec<_>>() {
            self.end(id);
        }
    }
}

fn ready(ai: &'static str, facts: Option<&crate::chat::facts::Facts>) -> Shell {
    let mut s = Stage::new(&[]);
    if let Some(facts) = facts {
        s.home.facts = facts.clone();
    }
    s.m.here.home = std::env::var("HOME").unwrap().into();
    s.m.here.user = std::env::var("USER").unwrap();
    s.m.here.folders = providers::FOLDERS.map(str::to_owned).to_vec();
    s.m.choice.now.ai = Some(ai.into());
    s.m.choice.now.agreed.push(ai.into());
    let (tell, told) = channel();
    let mut shell = Shell { s, programs: HashMap::new(), tell, told, until: BTreeMap::new(), began: Instant::now() };
    shell.take(json!({ "page": "ask.open" }));
    shell.run(|sh| !sh.s.m.stands[ai].at.is_busy());
    println!("{ai}: {}", shell.s.m.stands[ai].at.name());
    assert!(shell.s.m.stands[ai].at.can_answer());
    shell
}

// A person scores meaning. Counting words would reward "yes" and "no" equally for naming the right setting.
#[test]
#[ignore = "uses the selected plan, by hand only, through scripts/ask-try.ts"]
fn try_wishes_by_hand() {
    let Ok(file) = std::env::var("MARGIN_TRY_CASES") else { return };
    let ai = provider(&std::env::var("MARGIN_TRY_AI").unwrap()).expect("one of the rows");
    assert!(ai.on && ai.tool.is_some() && !ai.works_itself, "choose a connected plan with a text wire");
    let given = std::fs::read_to_string(file).unwrap();
    assert!(!given.to_lowercase().contains(&crate::chat::APP_NAME.to_lowercase()));
    let data: Value = serde_json::from_str(&given).unwrap();
    let facts = crate::chat::facts::Facts::from_json(data["facts"].as_object().unwrap());
    let mut counts = [0; 4];
    let mut seconds = 0.0;
    for (i, row) in data["rows"].as_array().unwrap().iter().enumerate() {
        let mut shell = ready(ai.id, Some(&facts));
        let wish = row["ask"].as_str().unwrap();
        println!("\n{}. {wish}", i + 1);
        let began = Instant::now();
        shell.take(json!({ "page": "ask.send", "text": wish }));
        shell.run(|sh| {
            !sh.s.ends.is_empty()
                || sh.s.cards.iter().any(|c| matches!(c["kind"].as_str(), Some("question" | "choice")))
        });
        let elapsed = began.elapsed().as_secs_f64();
        seconds += elapsed;
        shell.take(json!({ "quit": true }));
        if !shell.s.turns.is_empty() {
            println!("{}", shell.s.last_text());
        }
        for card in &shell.s.cards {
            println!("{card}");
        }
        if let Some(id) = row["fact"].as_str() {
            let fact = facts.all.iter().find(|f| f.id == id).expect(id);
            println!("Expected {}", fact.line(&Object::new()));
        } else {
            println!("Expected {} {}", row["step"], row["reply"].as_str().unwrap_or(""));
        }
        println!("{elapsed:.1}s. Right (r), asked back (a), wrong (w), wrong and sure (!), stop (q)");
        let mut grade = String::new();
        loop {
            grade.clear();
            if std::io::stdin().read_line(&mut grade).unwrap() == 0 || grade.trim() == "q" {
                return;
            }
            if let Some(n) = ["r", "a", "w", "!"].iter().position(|g| *g == grade.trim()) {
                counts[n] += 1;
                break;
            }
        }
        println!("Right | Asked back | Wrong | Wrong and sure | Seconds");
        println!("{} | {} | {} | {} | {seconds:.1}", counts[0], counts[1], counts[2], counts[3]);
    }
}
