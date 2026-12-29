//! An emoji for the drawings other browsers have as a space's or folder's icon: none of their pictures come over, only
//! what the drawing's name says. Made by hand. A name that isn't here is looked at word by word (`star-outline`,
//! `bookShelf`); none known: no emoji, and Margin shows the name's first letter.

/// The drawing's words, each with its emoji, by the letters.
const MARKS: [(&str, &str); 152] = [
    ("airplane", "✈️"),
    ("alarm", "⏰"),
    ("american", "🏈"),
    ("archive", "🗄️"),
    ("at", "📧"),
    ("baby", "🍼"),
    ("baseball", "⚾"),
    ("basket", "🧺"),
    ("basketball", "🏀"),
    ("battery", "🔋"),
    ("beaker", "🧪"),
    ("bed", "🛏️"),
    ("beer", "🍺"),
    ("bell", "🔔"),
    ("bicycle", "🚲"),
    ("boat", "⛵"),
    ("bolt", "⚡"),
    ("book", "📖"),
    ("bookmark", "🔖"),
    ("books", "📚"),
    ("box", "📦"),
    ("briefcase", "💼"),
    ("brush", "🖌️"),
    ("bug", "🐞"),
    ("build", "🛠️"),
    ("building", "🏢"),
    ("bulb", "💡"),
    ("bus", "🚌"),
    ("business", "🏢"),
    ("cafe", "☕"),
    ("cake", "🍰"),
    ("calculator", "🧮"),
    ("calendar", "📅"),
    ("call", "📞"),
    ("camera", "📷"),
    ("car", "🚗"),
    ("card", "💳"),
    ("cart", "🛒"),
    ("cash", "💵"),
    ("chart", "📊"),
    ("chat", "💬"),
    ("checkmark", "✅"),
    ("circle", "🔵"),
    ("clipboard", "📋"),
    ("clock", "🕐"),
    ("cloud", "☁️"),
    ("code", "💻"),
    ("coffee", "☕"),
    ("cog", "⚙️"),
    ("color", "🎨"),
    ("compass", "🧭"),
    ("construct", "🛠️"),
    ("cube", "🧊"),
    ("desktop", "🖥️"),
    ("diamond", "💎"),
    ("document", "📄"),
    ("download", "📥"),
    ("earth", "🌍"),
    ("egg", "🥚"),
    ("exclamation", "❗"),
    ("eye", "👁️"),
    ("film", "🎞️"),
    ("fire", "🔥"),
    ("fish", "🐟"),
    ("fitness", "💪"),
    ("flag", "🚩"),
    ("flame", "🔥"),
    ("flash", "⚡"),
    ("flask", "🧪"),
    ("flower", "🌸"),
    ("folder", "📁"),
    ("football", "⚽"),
    ("game", "🎮"),
    ("gift", "🎁"),
    ("glasses", "👓"),
    ("globe", "🌐"),
    ("golf", "⛳"),
    ("grid", "🔲"),
    ("hammer", "🔨"),
    ("happy", "😊"),
    ("headphones", "🎧"),
    ("heart", "❤️"),
    ("home", "🏠"),
    ("hourglass", "⏳"),
    ("house", "🏠"),
    ("ice", "🍦"),
    ("image", "🖼️"),
    ("inbox", "📥"),
    ("key", "🔑"),
    ("laptop", "💻"),
    ("layers", "🗂️"),
    ("leaf", "🍃"),
    ("library", "📚"),
    ("lightbulb", "💡"),
    ("lightning", "⚡"),
    ("link", "🔗"),
    ("list", "📝"),
    ("location", "📍"),
    ("lock", "🔒"),
    ("logo", "🌐"),
    ("magnet", "🧲"),
    ("mail", "✉️"),
    ("map", "🗺️"),
    ("medal", "🏅"),
    ("megaphone", "📣"),
    ("message", "💬"),
    ("microphone", "🎤"),
    ("money", "💰"),
    ("moon", "🌙"),
    ("music", "🎵"),
    ("musical", "🎵"),
    ("newspaper", "📰"),
    ("nutrition", "🍎"),
    ("page", "📄"),
    ("palette", "🎨"),
    ("paw", "🐾"),
    ("pencil", "✏️"),
    ("people", "👥"),
    ("person", "👤"),
    ("phone", "📱"),
    ("pin", "📌"),
    ("pizza", "🍕"),
    ("planet", "🪐"),
    ("play", "▶️"),
    ("present", "🎁"),
    ("prism", "🔺"),
    ("pulse", "📈"),
    ("rainbow", "🌈"),
    ("receipt", "🧾"),
    ("restaurant", "🍴"),
    ("ribbon", "🎗️"),
    ("rocket", "🚀"),
    ("rose", "🌹"),
    ("school", "🎓"),
    ("search", "🔍"),
    ("shapes", "🔶"),
    ("shield", "🛡️"),
    ("shirt", "👕"),
    ("skull", "💀"),
    ("snow", "❄️"),
    ("sparkles", "✨"),
    ("square", "🟦"),
    ("star", "⭐"),
    ("stats", "📊"),
    ("sun", "☀️"),
    ("terminal", "💻"),
    ("ticket", "🎫"),
    ("train", "🚆"),
    ("trophy", "🏆"),
    ("umbrella", "☂️"),
    ("video", "📹"),
    ("water", "💧"),
];

/// The emoji for a drawing's name. (Only the first of its words that's known counts.)
pub fn emoji_for(drawing: &str) -> Option<&'static str> {
    let find = |word: &str| MARKS.binary_search_by(|(w, _)| (*w).cmp(word)).ok().map(|i| MARKS[i].1);
    let words = words(drawing);
    let known = |w: &String| find(w).or_else(|| find(w.strip_suffix('s')?));
    find(&words.concat()).or_else(|| words.iter().find_map(known))
}

/// `bookShelf2-outline` → `book`, `shelf`, `outline`.
fn words(name: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut small = false;
    // (A drawing's name is short: anything longer isn't one.)
    for c in name.chars().take(64) {
        if !c.is_ascii_alphabetic() {
            small = false;
            out.push(String::new());
            continue;
        }
        if out.is_empty() || (small && c.is_ascii_uppercase()) {
            out.push(String::new());
        }
        small = c.is_ascii_lowercase();
        if let Some(word) = out.last_mut() {
            word.push(c.to_ascii_lowercase());
        }
    }
    out.retain(|w| !w.is_empty());
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bring::plan;
    use crate::library::state::folder_icon;

    #[test]
    fn every_mark_is_found_and_is_an_emoji_the_library_takes() {
        for pair in MARKS.windows(2) {
            assert!(pair[0].0 < pair[1].0, "by the letters, each once: {}", pair[1].0);
        }
        for (word, emoji) in MARKS {
            assert_eq!(emoji_for(word), Some(emoji));
            assert_eq!(plan::emoji(emoji).as_deref(), Some(emoji), "{word}");
            assert!(folder_icon(emoji), "{word}");
        }
    }

    #[test]
    fn a_name_is_read_whole_first_then_by_its_words() {
        assert_eq!(emoji_for("bookmark"), Some("🔖"), "not a book");
        assert_eq!(emoji_for("star-outline"), Some("⭐"));
        assert_eq!(emoji_for("bookShelf2"), Some("📖"));
        assert_eq!(emoji_for("Planets"), Some("🪐"));
        assert_eq!(emoji_for("LIGHTBULB"), Some("💡"));
        for none in ["", "-", "xyzzy", "1234", "🏠"] {
            assert_eq!(emoji_for(none), None, "{none:?}");
        }
        assert_eq!(emoji_for(&"a".repeat(100_000)), None);
    }
}
