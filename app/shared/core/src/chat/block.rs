//! An AI's answer, read as it arrives: a few plain sentences, then at most one block of steps, one JSON object a line,
//! and nothing after it that counts.
//!
//! - **The block's opening has a random word**, made for each process ([`Opening`]) and told only to the AI. A page that
//!   holds a block of its own, quoted by the AI or not, doesn't know it. And whatever the AI is given to read has every
//!   such opening taken out ([`Opening::clean`]).
//! - **Steps count when the block is whole**: nothing is done while it's still being written, so half an answer (Stop, a
//!   lost line) does nothing.
//! - Wherever the answer is cut on its way, the same comes out: only what can't change any more is given on.

use serde_json::{Map, Value};

use super::random_word;

/// How much of an answer is read; the rest is dropped, and its steps with it.
pub const ANSWER_MAX: usize = 200 * 1024;
/// A block's steps read at most (the machine has its own, smaller limit: this one only bounds the work).
const LINES_MAX: usize = 64;

/// How this process's block begins: "```margin-" and its word.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Opening {
    /// Without the word: what a block of anybody else's begins with.
    plain: String,
    whole: String,
}

impl Opening {
    pub fn new(app: &str) -> Opening {
        Opening::with(app, &random_word(6))
    }

    /// (With a word of the caller's: tests.)
    pub fn with(app: &str, word: &str) -> Opening {
        let name: String = app.chars().filter(char::is_ascii_alphanumeric).collect::<String>().to_ascii_lowercase();
        let plain = format!("```{}", if name.is_empty() { "app" } else { &name });
        Opening { whole: format!("{plain}-{word}"), plain }
    }

    pub fn text(&self) -> &str {
        &self.whole
    }

    /// A text the AI is given to read, with nothing in it that could begin or end a block: no fence of three backticks,
    /// however it's broken up by signs nobody sees.
    pub fn clean(&self, text: &str) -> String {
        let seen: String = text.chars().filter(|c| !invisible(*c)).collect();
        let mut out = String::with_capacity(seen.len());
        let mut ticks = 0;
        for c in seen.chars() {
            if c == '`' {
                ticks += 1;
                continue;
            }
            put_ticks(&mut out, ticks);
            ticks = 0;
            out.push(c);
        }
        put_ticks(&mut out, ticks);
        let word = &self.whole[self.plain.len()..];
        while let Some(at) = out.find(word) {
            out.replace_range(at..at + word.len(), "");
        }
        out
    }
}

fn put_ticks(out: &mut String, n: usize) {
    if n < 3 {
        out.extend(std::iter::repeat_n('`', n));
    }
}

/// Signs that take no room: joiners, marks of direction, the ones of the "tags" block a hidden text can be written in.
pub fn invisible(c: char) -> bool {
    matches!(c, '\u{00AD}' | '\u{034F}' | '\u{061C}' | '\u{115F}' | '\u{1160}' | '\u{17B4}' | '\u{17B5}' | '\u{180B}'..='\u{180F}'
        | '\u{200B}'..='\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2060}'..='\u{206F}' | '\u{FEFF}' | '\u{FFF9}'..='\u{FFFB}'
        | '\u{E0000}'..='\u{E0FFF}')
}

/// What a reader gives on, as it becomes certain.
#[derive(Clone, Debug, PartialEq)]
pub enum Piece {
    /// More of its sentences.
    Words(String),
    /// A block has begun: from here on steps are being written.
    Begun,
    /// The block is whole.
    Steps(Vec<Line>),
}

/// One thing in a block: a step (an object), or what couldn't be read (its first signs).
#[derive(Clone, Debug, PartialEq)]
pub enum Line {
    Step(Map<String, Value>),
    Bad(String),
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum At {
    Words,
    Block,
    Done,
}

/// One answer being read.
pub struct Reader {
    opening: Opening,
    at: At,
    /// What came and isn't certain yet: the last line of the words, or the block so far.
    held: String,
    /// Whether what's held begins a line, and how much of a block was looked through for its end.
    fresh: bool,
    looked: usize,
    /// Spaces and empty lines after the last word: they count once another word follows.
    gap: String,
    said: bool,
    size: usize,
    stranger: bool,
    more: bool,
    long: bool,
}

impl Reader {
    pub fn new(opening: &Opening) -> Reader {
        Reader {
            opening: opening.clone(),
            at: At::Words,
            held: String::new(),
            fresh: true,
            looked: 0,
            gap: String::new(),
            said: false,
            size: 0,
            stranger: false,
            more: false,
            long: false,
        }
    }

    /// More of the answer.
    pub fn push(&mut self, text: &str) -> Vec<Piece> {
        let mut out = Vec::new();
        let mut text = text;
        if self.size + text.len() > ANSWER_MAX {
            let mut room = ANSWER_MAX.saturating_sub(self.size);
            while !text.is_char_boundary(room) {
                room -= 1;
            }
            text = &text[..room];
            self.long = true;
        }
        self.size += text.len();
        self.held.push_str(text);
        self.read(&mut out);
        out
    }

    /// The answer is at its end; `whole`: the AI ended it itself (not Stop, not a trouble). A block left open by an AI
    /// that had nothing more to say is whole; one that was cut isn't.
    pub fn end(&mut self, whole: bool) -> Vec<Piece> {
        let mut out = Vec::new();
        let rest = std::mem::take(&mut self.held);
        match self.at {
            // (An opening and nothing after it, or the beginning of one: no words.)
            At::Words
                if self.fresh && rest.trim().starts_with("```") && self.opening.text().starts_with(rest.trim()) => {}
            At::Words => self.say(&rest, &mut out),
            At::Block if whole && !self.long => {
                self.close(rest.trim_end().trim_end_matches('`'), &mut out);
            }
            _ => {}
        }
        self.at = At::Done;
        out
    }

    /// The AI wrote a block that begins as ours but without this process's word: it does nothing.
    pub fn stranger(&self) -> bool {
        self.stranger
    }

    /// It went on after its block.
    pub fn more_after(&self) -> bool {
        self.more
    }

    /// It was longer than anything Margin reads.
    pub fn too_long(&self) -> bool {
        self.long
    }

    pub fn in_block(&self) -> bool {
        self.at == At::Block
    }

    fn read(&mut self, out: &mut Vec<Piece>) {
        while self.at == At::Words {
            // (Only a line's beginning can open a block, and its opening is read whole.)
            let Some(end) = self.held.find('\n') else {
                self.unfinished(out);
                break;
            };
            let line: String = self.held.drain(..=end).collect();
            if self.fresh && line.trim_start().starts_with(&self.opening.plain) {
                self.begin(line.trim(), out);
            } else {
                self.fresh = true;
                self.say(&line, out);
            }
        }
        if self.at == At::Block {
            self.block(out);
        }
        if self.at == At::Done && !self.held.is_empty() {
            self.more |= !self.held.trim().is_empty();
            self.held.clear();
        }
    }

    /// The last line, not at its end yet: given on unless it can still turn out to open a block.
    fn unfinished(&mut self, out: &mut Vec<Piece>) {
        let start = self.held.trim_start();
        if self.fresh && (self.opening.plain.starts_with(start) || start.starts_with(&self.opening.plain)) {
            return;
        }
        let words = std::mem::take(&mut self.held);
        self.fresh = false;
        self.say(&words, out);
    }

    fn begin(&mut self, line: &str, out: &mut Vec<Piece>) {
        self.at = At::Block;
        self.looked = 0;
        out.push(Piece::Begun);
        match line.strip_prefix(self.opening.whole.as_str()) {
            // (A step on the opening's own line counts.)
            Some(rest) if rest.trim_start().starts_with('{') => self.held.insert_str(0, &format!("{rest}\n")),
            Some(rest) if rest.is_empty() || rest.starts_with(char::is_whitespace) => {}
            _ => self.stranger = true,
        }
    }

    fn say(&mut self, words: &str, out: &mut Vec<Piece>) {
        let body = words.trim_end();
        if body.is_empty() {
            if self.said {
                self.gap.push_str(words);
            }
            return;
        }
        let mut text = std::mem::take(&mut self.gap);
        text.push_str(if self.said { body } else { body.trim_start() });
        self.gap.push_str(&words[body.len()..]);
        self.said = true;
        match out.last_mut() {
            Some(Piece::Words(last)) => last.push_str(&text),
            _ => out.push(Piece::Words(text)),
        }
    }

    /// The block's end looked for: a line that begins with three backticks, or one step's line that ends with them.
    fn block(&mut self, out: &mut Vec<Piece>) {
        loop {
            let rest = &self.held[self.looked..];
            let line = rest.trim_start_matches([' ', '\t']);
            if let Some(after) = line.strip_prefix("```") {
                let after = after.to_owned();
                let body = self.held[..self.looked].to_owned();
                self.held = after;
                self.close(&body, out);
                self.at = At::Done;
                return;
            }
            let Some(end) = rest.find('\n') else { return };
            let whole = rest[..end].trim_end();
            if let Some(last) = whole.strip_suffix("```") {
                let body = format!("{}{}", &self.held[..self.looked], last.trim_end_matches('`'));
                self.held.drain(..self.looked + end + 1);
                self.close(&body, out);
                self.at = At::Done;
                return;
            }
            self.looked += end + 1;
        }
    }

    fn close(&mut self, body: &str, out: &mut Vec<Piece>) {
        if !self.stranger {
            out.push(Piece::Steps(lines(body)));
        }
    }
}

/// A block's steps: objects, one a line as asked, or however else they're set out (several lines each, a list, commas
/// between them). A line that's none is kept as bad and the ones after it are read all the same: what they do together is
/// the machine's to say.
fn lines(body: &str) -> Vec<Line> {
    let mut out = Vec::new();
    let mut rest = body;
    while out.len() < LINES_MAX {
        rest = rest.trim_start_matches(|c: char| c.is_whitespace() || c == ',');
        if rest.is_empty() {
            break;
        }
        let mut read = serde_json::Deserializer::from_str(rest).into_iter::<Value>();
        match read.next() {
            Some(Ok(Value::Object(step))) => out.push(Line::Step(step)),
            Some(Ok(Value::Array(list))) if list.iter().all(Value::is_object) => {
                out.extend(list.into_iter().filter_map(|v| match v {
                    Value::Object(step) => Some(Line::Step(step)),
                    _ => None,
                }));
            }
            _ => {
                let end = rest.find('\n').unwrap_or(rest.len());
                out.push(Line::Bad(super::cut(rest[..end].trim(), 80)));
                rest = &rest[end..];
                continue;
            }
        }
        rest = &rest[read.byte_offset()..];
    }
    out.truncate(LINES_MAX);
    out
}

#[cfg(test)]
#[path = "block_tests.rs"]
mod tests;
