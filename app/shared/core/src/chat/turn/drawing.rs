//! A drawing is a round trip to the page that owns the template. Only that page can say what fits.
//! Its answer is tied to this turn, window and theme. The model can't supply the verdict.
use super::*;
pub(super) const LEFT: &str = "I couldn’t make that part work, so I left it as it was.";

#[derive(Default)]
pub(super) struct Drawing {
    pub(super) theme: String,
    pub(super) waiting: Option<Trial>,
    pub(super) part: Option<String>,
    pub(super) failures: u8,
}

pub(super) struct Trial {
    id: String,
    window: i64,
    step: Checked,
    todo: Todo,
}

// The choice and its limits belong to models. Only a design can open a template, not an add-on
// or a question about the page that happens to use a large model.
pub(super) fn requested(text: &str) -> bool {
    let lower = text.to_lowercase();
    if lower.contains("add-on") || lower.contains("add on") {
        return false;
    }
    let mut words = lower.split(|c: char| !c.is_alphanumeric());
    !words.any(|w| matches!(w, "addon" | "extension" | "plugin")) && models::tier(text) == crate::brief::ai::Tier::Large
}

impl Machine {
    pub(super) fn drawing_question(&self) -> Option<Question> {
        let now = self.now.as_ref()?;
        let drawing = now.drawing.as_ref()?;
        let wish = self.open.as_ref()?.opening.clean(&now.wish);
        let whole = format!(
            "Theme design only. The current theme is {}. Start a new theme with make_theme and its fields. If it also needs a drawing, include a draw_theme request in the same answer. For an edit use change_theme if the fields suffice. \
             For anything else, including a new shape, button or layout, ask draw_theme for the current template first, then give draw_theme the replacement. \
             Parts include window, sidebar, top, address, favorites, title, rows, tabs, tab, player, bottom, spaces. \
             Use \"window sidebar top rows\" to open several parts together. Never write code outside a step. Do only what the person asks.\nThe person says\n{wish}",
            drawing.theme
        );
        Some(Question { whole, wish, ..Question::default() })
    }

    pub(super) fn can_draw(&self) -> bool {
        self.open.as_ref().is_some_and(|o| o.pick.limits.full_theme)
    }

    pub(super) fn draw(&mut self, todo: Todo, step: Checked, w: &World, out: &mut Outs) {
        let Some(now) = self.now.as_mut() else { return };
        let Some(drawing) = now.drawing.as_mut() else {
            return self.no_drawing(&todo, w, out);
        };
        let writing = step.text("css").is_some() || step.text("html").is_some();
        if writing
            && (step.text("part") != drawing.part.as_deref()
                || step.text("name").is_none_or(|name| name.contains(['<', '>', '{', '}', '\n', '`'])))
        {
            return self.no_drawing(&todo, w, out);
        }
        let id = format!("d-{}", random_word(20));
        out.push(json!({ "page": { "type":"ask.draw", "id": id, "theme": drawing.theme,
            "wish": now.wish, "piece": step.args } }));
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
        let writing = step.text("css").is_some() || step.text("html").is_some();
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
            if drawing.failures >= 3 {
                return self.no_drawing(&todo, w, out);
            }
            self.told(&todo, format!("Not worn. Fix and try again: {}", cut(why, 800)), w, out);
        } else if !writing && let Some(text) = json::string(answer.get("guide")).filter(|s| s.len() <= 96 * 1024) {
            drawing.part = step.text("part").map(str::to_owned);
            self.told(&todo, text.to_owned(), w, out);
        } else if writing && answer.get("fits") == Some(&Value::Bool(true)) {
            // Save exactly the checked answer, not a value a process or the page could substitute in the reply.
            let mut piece = step.args.clone();
            let name = piece.remove("name").unwrap_or_default();
            if piece.get("remove").and_then(Value::as_array).is_some_and(|a| !a.is_empty()) {
                piece.insert("wish".into(), now.wish.chars().take(280).collect::<String>().into());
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
            drawing.failures = 0;
            drawing.part = None;
            let n = now.n;
            return self.carry_out(
                n,
                plan.requests.clone(),
                What::Step { step: Box::new(checked), plan: Box::new(plan), tool: todo.tool },
                out,
            );
        } else {
            return self.no_drawing(&todo, w, out);
        }
        self.proceed(w, out);
    }

    pub(super) fn no_drawing(&mut self, todo: &Todo, w: &World, out: &mut Outs) {
        self.reply(todo, "The drawing was not used.", w, out);
        self.give_up(LEFT, w, out);
    }
}
