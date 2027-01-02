//! A look is chosen before a window is drawn. Save the whole recipe with the first change so each part shows in
//! Edit Theme and taking a change back never has to guess what used to be there. The recipes come from the page's
//! own maker at build time (scripts/theme-recipes.ts). An older facts file has none.

use std::collections::HashMap;

use serde::Deserialize;
use serde_json::Value;

use super::carry::color;
use crate::json::Object;

#[derive(Clone, Debug, Default, Deserialize)]
pub(super) struct Recipes {
    ready: Vec<Look>,
    defaults: HashMap<String, Object>,
    colors: HashMap<String, String>,
}

#[derive(Clone, Debug, Deserialize)]
struct Look {
    name: String,
    names: Vec<String>,
    values: Object,
}

fn plain(s: &str) -> String {
    s.to_lowercase()
        .replace(['’', '\''], "")
        .split(|c: char| !c.is_alphanumeric() && c != '#')
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

impl Recipes {
    /// The page knows more color names than the short list sent to the model.
    pub(super) fn color(&self, name: &str) -> Option<String> {
        self.colors.get(&plain(name)).cloned()
    }

    /// A ready look by name. A word like "library" alone could be about the app, so a nickname needs "theme".
    pub(super) fn named(&self, wish: &str) -> Option<&str> {
        fn without_article(s: &str) -> &str {
            ["a ", "an ", "the "].into_iter().find_map(|a| s.strip_prefix(a)).unwrap_or(s)
        }
        let said = plain(wish);
        let said = said.strip_prefix("please ").unwrap_or(&said);
        let said = said.strip_suffix(" please").unwrap_or(said);
        let request = ["make me ", "give me ", "make ", "i want ", "id like "]
            .into_iter()
            .find_map(|verb| said.strip_prefix(verb))
            .unwrap_or(said);
        let what = without_article(request);
        let wish = what
            .strip_prefix("theme like ")
            .or_else(|| what.strip_prefix("theme "))
            .or_else(|| what.strip_suffix(" theme"));
        let name = without_article(wish.unwrap_or(what));
        self.ready
            .iter()
            .find(|l| plain(&l.name) == name || wish.is_some() && l.names.iter().any(|n| plain(n) == name))
            .map(|l| l.name.as_str())
    }

    /// Fill just the missing fields of a new look. An explicit base keeps its own layout.
    pub(super) fn complete(&self, name: &str, wish: &str, values: &mut Object) {
        if self.ready.is_empty() {
            return;
        }
        let said = format!(" {} ", plain(wish));
        let named = self.ready.iter().find(|l| l.name.eq_ignore_ascii_case(name));
        let scene = named.or_else(|| {
            // Prefer "night train" to "night" or "train". A color named for a button isn't a whole look.
            self.ready
                .iter()
                .flat_map(|l| std::iter::once(&l.name).chain(&l.names).map(move |n| (l, plain(n))))
                .filter(|(_, n)| !self.colors.contains_key(n) && said.contains(&format!(" {n} ")))
                .max_by_key(|(_, n)| n.len())
                .map(|(l, _)| l)
        });
        if let Some(l) = scene {
            if values.is_empty() && self.named(wish) == Some(l.name.as_str()) {
                values.clone_from(&l.values);
                return;
            }
            for (k, v) in &l.values {
                values.entry(k).or_insert_with(|| v.clone());
            }
        }
        // The way a tab is drawn says more than a pattern, and a pattern more than a face.
        for k in ["tabs", "pattern", "font", "rows"] {
            if let Some(word) = values.get(k).and_then(Value::as_str)
                && let Some(given) = self.defaults.get(&format!("{k}.{word}"))
            {
                for (key, value) in given {
                    values.entry(key).or_insert_with(|| value.clone());
                }
            }
        }
        self.asked_colors(&said, values);
    }

    /// The person's own codes and named walls and buttons come before the model's guesses.
    fn asked_colors(&self, said: &str, values: &mut Object) {
        let words: Vec<_> = said.split_whitespace().collect();
        let role = |s: &str| match s {
            "ground" | "background" | "sidebar" | "wall" | "walls" => Some("ground"),
            "accent" | "accents" | "button" | "buttons" | "highlight" | "highlights" => Some("accent"),
            _ => None,
        };
        let mut asked = Object::new();
        let mut free = Vec::new();
        let mut i = 0;
        while i < words.len() {
            let before = &words[..i];
            let Some((end, hex)) = (i + 1..=(i + 3).min(words.len())).rev().find_map(|end| {
                let phrase = words[i..end].join(" ");
                let hex = if phrase.starts_with('#') { color(&phrase) } else { self.colors.get(&phrase).cloned() };
                hex.map(|hex| (end, hex))
            }) else {
                i += 1;
                continue;
            };
            let code = words[i].starts_with('#');
            i = end;
            let last = before.strip_suffix(&["any"]).unwrap_or(before).last();
            if matches!(last, Some(&("no" | "not" | "without" | "avoid" | "less" | "never"))) {
                continue;
            }
            let after = &words[end..];
            let key = match after {
                ["for", "the", what, ..] | ["for", what, ..] => role(what),
                ["on", ..] => Some("accent"),
                [what, ..] => role(what),
                [] => None,
            }
            .or_else(|| {
                before
                    .iter()
                    .rev()
                    .find(|s| !matches!(**s, "a" | "the" | "in" | "of" | "is" | "color" | "colour" | "to"))
                    .and_then(|s| role(s))
            });
            if let Some(key) = key {
                if code || !asked.contains_key(key) {
                    asked.insert(key.into(), hex.into());
                }
            } else {
                free.push((code, hex));
            }
        }
        // For "teal on cream" the first color is the accent. A single color without a role might be a
        // thing in the scene ("a forest", "ice cream"). Leave that choice to the model unless it's a code.
        free.sort_by_key(|(code, _)| !code);
        let pair = free.len() > 1 || !asked.is_empty();
        for (code, hex) in free {
            if (code || pair)
                && !asked.values().any(|v| v.as_str() == Some(&hex))
                && let Some(key) = ["ground", "accent"].into_iter().find(|k| !asked.contains_key(*k))
            {
                asked.insert(key.into(), hex.into());
            }
        }
        values.extend(asked);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chat::{
        carry::{Names, plan},
        facts::Facts,
        own::understood,
        state_text::Ids,
        steps::check,
        testing::{Home, object},
        wire::{Heard, Out, Question, Setup, Wire, apple::Apple},
    };
    use serde_json::json;
    use std::sync::Arc;

    fn home() -> Home {
        let mut home = Home::new();
        home.facts = Facts::from_json(&object(json!({
            "themeRecipes": {
                "ready": [
                    {"name":"Rainy Evening", "names":["rainy night"], "values":{"light":"dark","pattern":"rain","favorites":"drops","front":"glow","foot":"lights","ground":"denim","accent":"honey"}},
                    {"name":"Reading Room", "names":["library"], "values":{"ground":"forest","accent":"honey","tabs":"books"}}
                ],
                "defaults": {"pattern.rain":{"feel":"glass","front":"glow","foot":"lights","favorites":"drops"}},
                "colors": {"pale sand":"#fcfabd","teal":"#0f8584","dark green":"#1f4d35","cream":"#f6ecd4"}
            },
            "lines": [
                {"kind":"theme","id":"luna","name":"Windows XP"},
                {"kind":"field","id":"ground","form":"color"},
                {"kind":"field","id":"accent","form":"color"},
                {"kind":"field","id":"light","form":"choice","values":["auto","light","dark"]},
                {"kind":"field","id":"pattern","form":"choice","values":["none","rain"]},
                {"kind":"field","id":"tabs","form":"choice","values":["plain","tickets"]},
                {"kind":"field","id":"favorites","form":"choice","values":["tiles","jars","drops"]},
                {"kind":"field","id":"foot","form":"choice","values":["none","lights"]},
                {"kind":"field","id":"front","form":"choice","values":["own","glow"]}
            ]
        })));
        home
    }

    fn make(home: &Home, raw: &Object, wish: &str) -> Value {
        let ids = Ids::default();
        let world = home.world();
        let step = check(raw, &ids, &world).unwrap();
        let plan = plan(&step, &Names { ids: &ids, new: None }, &world, wish, "chat").unwrap();
        assert_eq!(plan.requests.len(), 1);
        assert_eq!(plan.requests[0].kind, "theme.make");
        plan.requests[0].payload.clone()
    }

    #[test]
    fn a_ready_look_is_one_change_without_a_model_and_only_when_named_in_full() {
        let h = home();
        for wish in [
            "Rainy Evening",
            "Make me a theme like a rainy evening",
            "a rainy night theme",
            "Please make me a rainy evening theme",
            "give me the rainy night theme please",
        ] {
            let steps = understood(wish, &h.facts).unwrap();
            let result = make(&h, &steps[0], wish);
            assert_eq!(result["name"], "Rainy Evening");
            assert_eq!(result["values"], Value::Object(h.facts.recipes.ready[0].values.clone()));
        }
        for wish in ["library", "open the library", "what is Rainy Evening?", "Rainy Evening but with pink buttons"] {
            assert!(understood(wish, &h.facts).is_none(), "{wish}");
        }
    }

    #[test]
    fn the_short_form_draws_the_whole_scene_and_keeps_the_persons_choices() {
        let h = home();
        let wish = "A storm over the lake, make the buttons teal and the background #183040";
        let mut wire = Apple::with(Setup::default(), Arc::new(h.facts.clone()));
        let mut out = wire.ask(&Question { wish: wish.into(), ..Question::default() });
        wire.heard(
            &json!({"answer":{"kind":"a whole new look: a mood, a place, a style, a film, a brand"}}).to_string(),
            &mut out,
        );
        let Out::Apple(form) = out.last().unwrap() else { panic!() };
        let options = &form["schema"]["properties"];
        for field in ["pattern", "tabs", "favorites", "foot", "front"] {
            assert!(options[field]["enum"].is_array(), "{field}");
        }
        let reply = json!({"answer":{"name":"Lake Storm","scene":"A veil of rain","ground":"slate","accent":"blue",
            "light":"always dark","pattern":"rain","tabs":"plain","favorites":"jars","foot":"any","front":"any"}});
        let got = wire.heard(&reply.to_string(), &mut out);
        let Heard::Words(words) = &got[0] else { panic!() };
        let raw: Object = serde_json::from_str(words.lines().nth(1).unwrap()).unwrap();
        let saved = make(&h, &raw, wish);
        let v = &saved["values"];
        assert_eq!(v["ground"], "#183040");
        assert_eq!(v["accent"], "#0f8584");
        assert_eq!(v["favorites"], "jars");
        assert_eq!(v["front"], "glow");
        assert_eq!(v["foot"], "lights");
        assert_eq!(v["feel"], "glass");
        assert_eq!(v["light"], "dark");
    }

    #[test]
    fn two_colors_in_either_order_go_where_the_person_asked() {
        let h = home();
        let step = object(json!({"do":"make_theme","name":"Quiet","ground":"blue","accent":"red"}));
        for wish in [
            "cream and teal",
            "teal on cream",
            "cream wall and teal for the buttons",
            "no teal wall, use cream with teal highlights",
        ] {
            let result = make(&h, &step, wish);
            assert_eq!(result["values"], json!({"ground":"#f6ecd4","accent":"#0f8584"}), "{wish}");
        }
        let simple = object(json!({"do":"make_theme","name":"Quiet","ground":"pale-sand"}));
        assert_eq!(make(&h, &simple, "quiet")["values"]["ground"], "#fcfabd");
    }

    #[test]
    fn a_long_wish_fills_in_a_short_answer_but_a_named_base_keeps_its_shape() {
        let h = home();
        let wish = "A quiet library with a dark green wall and cream buttons";
        let mut step = object(json!({"do":"make_theme","name":"Old Books","ground":"blue","accent":"red"}));
        let result = make(&h, &step, wish);
        assert_eq!(result["values"], json!({"ground":"#1f4d35","accent":"#f6ecd4","tabs":"books"}));
        step.insert("from".into(), "Windows XP".into());
        // (A copy of that one as it is now, and then only what was said.)
        let (ids, world) = (Ids::default(), h.world());
        let checked = check(&step, &ids, &world).unwrap();
        let based = plan(&checked, &Names { ids: &ids, new: None }, &world, wish, "chat").unwrap();
        let kinds: Vec<&str> = based.requests.iter().map(|r| r.kind.as_str()).collect();
        assert_eq!(kinds, ["theme.make", "theme.change"]);
        assert_eq!(based.requests[0].payload["copy"], "luna");
        let parts = based.requests[1].payload["parts"].to_string();
        assert!(parts.contains("ground") && !parts.contains("tabs"), "{parts}");
        // (One of their own, by its name.)
        assert!(crate::library::fields::set(crate::library::fields::tests::FIXTURE));
        let own = h.library.perform("theme.make", &json!({"name":"Cut Paper","base":"luna","values":{}})).outcome;
        assert!(own.ok, "{own:?}");
        let world = h.world();
        let id = world.theme_called("cut paper").expect("their own").0;
        assert!(id.starts_with("made-") && world.theme_names()[0] == "Cut Paper");
        step.insert("from".into(), "Windows 95".into());
        let why = check(&step, &ids, &world).err().unwrap();
        assert!(why.contains("no theme called Windows 95") && why.contains("Windows XP"), "{why}");
    }
}
