//! A drawing is a round trip to the page that owns the template. Only that page can say what fits.
//! Its answer is tied to this turn, window and theme. The model can't supply the verdict.
use super::*;
pub(super) const LEFT: &str = "I couldn’t make that part work, so I left it as it was.";

/// Answers for one design. The window holds the last ones only to what must work (theme-code/try.ts `easy`).
const TRIES: u8 = 5;

#[derive(Default)]
pub(super) struct Drawing {
    pub(super) theme: String,
    pub(super) waiting: Option<Trial>,
    pub(super) part: Option<String>,
    pub(super) failures: u8,
    /// The AI asked for it, having seen the wish as a plain question.
    pub(super) asked: bool,
    /// The names of the themes there are.
    pub(super) themes: Vec<String>,
    /// The person's words the window checks a removal against, as kept with it.
    pub(super) wish: String,
    /// A big change that fits, while the AI looks over how it came out. It's worn whatever comes of that.
    pub(super) kept: Option<Checked>,
    /// It looked once.
    pub(super) looked: bool,
}

pub(super) struct Trial {
    id: String,
    window: i64,
    step: Checked,
    todo: Todo,
}

impl Machine {
    pub(super) fn drawing_question(&self) -> Option<Question> {
        let now = self.now.as_ref()?;
        let drawing = now.drawing.as_ref()?;
        let wish = self.open.as_ref()?.opening.clean(&now.wish);
        let whole = format!(
            "Theme design only. The current theme is {}. \
             First see whether it is a setting or a plain step, and then give only that, alone, now: \
             the sidebar with its tabs on the right or left side is change_setting with setting sidebarSide and value right or left; opening, closing, moving or finding something has its own step. Start a new theme with make_theme and its fields. \
             A copy of a theme, or one like it with changes, is make_theme with that theme in from: it starts as that one is now, and a draw_theme after it changes the copy. Otherwise omit from so all fields work. Use foot for scenery along the bottom. If it also needs a drawing, include a draw_theme request in the same answer. For an edit use change_theme if the fields suffice. \
             For anything else, including a new shape, button or layout, ask draw_theme for the current template first, then give draw_theme the replacement. \
             Parts include window, sidebar, top, address, favorites, title, rows, tabs, tab, player, bottom, spaces. \
             Use \"window sidebar top rows\" to open several parts together, and open only those you need: a smaller part is done sooner. Never write code outside a step. Do only what the person asks. \
             You have the whole template: move, rearrange, resize, restyle or rebuild any of it, the page's place too. Give a big wish a complete, finished design, not one small touch: its colors, shapes, spacing and the page's frame. \
             Colors, font and corners for the whole window are change_theme fields: give that step beside draw_theme when both are needed. \
             To take something away, give its action or part in remove, or hide what has no action with display:none. If you can't tell which thing they mean, ask with a few choices named by what is in the template. People name what they see: the address shows the open page's name, such as Themes or Settings. \
             A template shows what Margin has. It can't count, fetch or run anything, so for a timer, the weather or the like use offer, with why. Never offer for something that can be hidden, moved, resized or restyled.{}{}\nThe person says\n{wish}",
            drawing.theme,
            self.names_of_themes(),
            self.asked_before()
        );
        Some(Question { whole, wish, ..Question::default() })
    }

    /// What they asked, these words first: "yes, that one" alone doesn't say that something may go.
    fn wished(&self) -> String {
        let now = self.now.as_ref().map_or("", |n| n.wish.as_str());
        let mut words = vec![cut(now, 160)];
        words.extend(self.earlier());
        words.join(". ").chars().take(280).collect()
    }

    /// The person's own words just before these ("can you just hide it?" says nothing alone), the last first. Theirs
    /// only: no answer, and nothing that came with a page or a tab.
    fn earlier(&self) -> Vec<String> {
        let Some(open) = self.open.as_ref() else { return vec![] };
        let turns = &self.talk.turns;
        let own = turns[..turns.len().saturating_sub(2)].iter().rev().filter(|t| t.who == "person").take(3);
        own.take_while(|t| t.about.is_empty()).map(|t| cut(&open.opening.clean(&t.text), 300)).collect()
    }

    /// Those a new one can start from.
    fn names_of_themes(&self) -> String {
        let names = &self.now.as_ref().and_then(|n| n.drawing.as_ref()).map(|d| d.themes.clone()).unwrap_or_default();
        if names.is_empty() { String::new() } else { format!(" The themes: {}.", names.join(", ")) }
    }

    fn asked_before(&self) -> String {
        let words = self.earlier();
        if words.is_empty() {
            return String::new();
        }
        let list: Vec<String> = words.into_iter().rev().map(|t| format!("- {t}")).collect();
        format!("\nThey asked before, to know what is meant now\n{}", list.join("\n"))
    }

    pub(super) fn can_draw(&self) -> bool {
        self.open.as_ref().is_some_and(|o| o.pick.limits.full_theme)
    }

    pub(super) fn draw(&mut self, todo: Todo, mut step: Checked, w: &World, out: &mut Outs) {
        let wished = self.wished();
        let Some(now) = self.now.as_mut() else { return };
        let Some(drawing) = now.drawing.as_mut() else {
            return self.no_drawing(&todo, w, out);
        };
        now.searched = true;
        let removes = |step: &Checked| step.args.get("remove").and_then(Value::as_array).is_some_and(|a| !a.is_empty());
        let mut writing = step.text("css").is_some() || step.text("html").is_some();
        if writing && step.text("part") != drawing.part.as_deref() {
            // Written blind, before it saw this part: it gets the part first.
            for field in ["css", "html", "name", "remove"] {
                step.args.remove(field);
            }
            writing = false;
        }
        // (What may go is named by its action or its part: no template to write.)
        writing |= removes(&step);
        if writing && step.text("name").is_none_or(|name| name.contains(['<', '>', '{', '}', '\n', '`'])) {
            return self.wrong_drawing(&todo, "Give the change a short plain name.", w, out);
        }
        let id = format!("d-{}", random_word(20));
        drawing.wish.clone_from(&wished);
        out.push(json!({ "page": { "type":"ask.draw", "id": id, "theme": drawing.theme,
            "wish": wished, "tries": drawing.failures, "piece": step.args } }));
        drawing.waiting = Some(Trial { id, window: w.window, step, todo });
        self.doing_words(Some(if writing { "Checking the theme…" } else { "Looking at the theme…" }));
        out.push(timer("drawing", 8000.0));
    }

    pub(super) fn checked_drawing(&mut self, answer: &Object, w: &World, out: &mut Outs) {
        let Some(now) = self.now.as_mut() else { return };
        let Some(drawing) = now.drawing.as_mut() else { return };
        let Some(Trial { step, todo, .. }) =
            drawing.waiting.take_if(|t| Some(t.id.as_str()) == json::string(answer.get("id")) && t.window == w.window)
        else {
            return;
        };
        out.push(timer("drawing", 0.0));
        let writing = step.text("css").is_some()
            || step.text("html").is_some()
            || step.args.get("remove").and_then(Value::as_array).is_some_and(|a| !a.is_empty());
        if json::string(answer.get("fault")).is_some() && drawing.kept.is_some() {
            // (Its second look made it worse: the first one fits.)
            self.reply(&todo, "Not worn. The one before is kept.", w, out);
            self.wear_kept(w, out);
            return;
        }
        if let Some(why) = json::string(answer.get("fault")) {
            drawing.failures += 1;
            if why.contains("unknown action") {
                let n = now.n;
                let action = why
                    .split_once("unknown action")
                    .map_or("", |(_, rest)| rest)
                    .trim_start_matches([' ', ':', '"'])
                    .split(|c: char| !c.is_ascii_alphanumeric() && !".-_".contains(c))
                    .next()
                    .unwrap_or("");
                let action = cut(action, 60);
                let title = if action.is_empty() {
                    "A new theme button".into()
                } else {
                    format!("Add {action} to theme buttons")
                };
                self.card(
                    n,
                    cards::offer(&format!("offer-{n}"), false, &title, "Let me use this action in a theme."),
                    Some(Waits::Offer { problem: false }),
                );
                self.reply(&todo, "There is no such action.", w, out);
                return self.give_up("That button needs an action that isn’t available yet.", w, out);
            }
            if drawing.failures >= TRIES {
                return self.no_drawing(&todo, w, out);
            }
            self.told(&todo, format!("Not worn. Fix and try again: {}", cut(why, 800)), w, out);
        } else if !writing && let Some(text) = json::string(answer.get("guide")).filter(|s| s.len() <= 96 * 1024) {
            drawing.part = step.text("part").map(str::to_owned);
            self.told(&todo, text.to_owned(), w, out);
        } else if writing && answer.get("fits") == Some(&Value::Bool(true)) {
            let seen = json::string(answer.get("seen")).filter(|s| s.len() <= 32 * 1024);
            if let Some(seen) = seen.filter(|_| !drawing.looked && now.rounds + 3 < now.pick.limits.rounds) {
                (drawing.looked, drawing.kept) = (true, Some(step));
                let text = format!(
                    "It fits and will be worn. This is how it came out, measured in the sample window:\n{seen}\n\
                     Compare it with what they asked: is anything squeezed, cut, on top of something else, shown that shouldn't be, hidden that should show, in a color that vanishes on what is behind it (icons too), or missing? \
                     If so, give draw_theme once more for the same part with the whole corrected change, not only the difference. If it is right, answer with one short sentence about what is new and no step."
                );
                self.told(&todo, text, w, out);
                self.doing_words(Some("Looking it over…"));
                return self.proceed(w, out);
            }
            drawing.kept = None;
            self.wear(todo, step, w, out);
            return;
        } else {
            return self.no_drawing(&todo, w, out);
        }
        self.proceed(w, out);
    }

    /// The change that fits, when its second look brought nothing better. False without one.
    pub(super) fn wear_kept(&mut self, w: &World, out: &mut Outs) -> bool {
        let Some(step) = self.now.as_mut().and_then(|n| n.drawing.as_mut()).and_then(|d| d.kept.take()) else {
            return false;
        };
        if let Some(now) = self.now.as_mut() {
            (now.queue, now.again) = (Default::default(), false);
            now.wrong.clear();
            now.results.clear();
        }
        self.wear(Todo { raw: Object::new(), tool: None }, step, w, out);
        true
    }

    /// Save exactly the checked answer, not a value a process or the page could substitute in the reply.
    fn wear(&mut self, todo: Todo, step: Checked, w: &World, out: &mut Outs) {
        let Some(now) = self.now.as_mut() else { return };
        let Some(drawing) = now.drawing.as_mut() else { return };
        let mut piece = step.args.clone();
        let name = piece.remove("name").unwrap_or_default();
        if piece.get("remove").and_then(Value::as_array).is_some_and(|a| !a.is_empty()) {
            piece.insert("wish".into(), drawing.wish.clone().into());
        }
        let checked = Checked {
            name: "change_theme",
            args: Object::from_iter([("drawing".into(), Value::Object(piece).to_string().into())]),
        };
        let chat = format!("{}:{}", self.talk.id, now.n);
        let names = Names { ids: &self.ids, new: None };
        let Ok(mut plan) = carry::plan(&checked, &names, w, &now.wish, &chat) else {
            return self.no_drawing(&todo, w, out);
        };
        plan.requests[0].payload["theme"] = drawing.theme.clone().into();
        plan.requests[0].payload["name"] = name.clone();
        plan.back[0].payload["theme"] = drawing.theme.clone().into();
        plan.say = name.as_str().unwrap_or_default().to_owned();
        (drawing.failures, drawing.part) = (0, None);
        // (What they say next may go on from here: "a bit wider".)
        (self.designing, self.designed) = (None, Some(self.talk.id.clone()));
        let n = now.n;
        self.carry_out(
            n,
            plan.requests.clone(),
            What::Step { step: Box::new(checked), plan: Box::new(plan), tool: todo.tool },
            out,
        );
    }

    /// A step that isn't in order: told why, within the same few tries as a drawing that doesn't fit.
    pub(super) fn wrong_drawing(&mut self, todo: &Todo, why: &str, w: &World, out: &mut Outs) {
        let Some(drawing) = self.now.as_mut().and_then(|n| n.drawing.as_mut()) else { return };
        drawing.failures += 1;
        if drawing.failures >= TRIES || drawing.kept.is_some() {
            return self.no_drawing(todo, w, out);
        }
        self.told(todo, format!("Not worn. Fix and try again: {}", cut(why, 800)), w, out);
        self.proceed(w, out);
    }

    pub(super) fn no_drawing(&mut self, todo: &Todo, w: &World, out: &mut Outs) {
        self.reply(todo, "The drawing was not used.", w, out);
        if self.wear_kept(w, out) {
            return;
        }
        self.give_up(LEFT, w, out);
    }
}
