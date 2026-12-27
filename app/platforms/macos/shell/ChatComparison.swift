import Foundation

// A single panel and source. Keep the first excerpt until the person resets it.
// Compare words to ignore formatting noise and keep a small amount of surrounding context.
struct ChatComparison {
    enum Mode: String { case page, editor }

    struct Change: Equatable {
        let before: String
        let after: String
        let shortened: Bool

        init?(_ original: String, _ current: String) {
            let a = original.split(whereSeparator: \.isWhitespace)
            let b = current.split(whereSeparator: \.isWhitespace)
            var first = 0, commonEnd = 0
            while first < min(a.count, b.count), a[first] == b[first] { first += 1 }
            if first == a.count && first == b.count { return nil }
            while commonEnd < min(a.count, b.count) - first,
                  a[a.count - 1 - commonEnd] == b[b.count - 1 - commonEnd] { commonEnd += 1 }

            // Keep the changed span and up to eight words either side. Never claim that the
            // end of the excerpt is the end of the document.
            func passage(_ words: [Substring]) -> String {
                words[max(0, first - 8)..<(words.count - max(0, commonEnd - 8))].joined(separator: " ")
            }
            let old = passage(a), new = passage(b)
            shortened = old.count > 850 || new.count > 850
            // A very long token (including text without word separators) can hide the
            // first actual difference beyond the cutoff. Keep it inside both previews.
            let common = shortened ? old.commonPrefix(with: new).count : 0
            let skip = max(0, common - 80)
            before = String(old.dropFirst(skip).prefix(850))
            after = String(new.dropFirst(skip).prefix(850))
        }
    }

    let mode: Mode
    let original: ChatSample
    let latest: ChatSample
    let change: Change?

    init(mode: Mode, original: ChatSample, latest: ChatSample) {
        self.mode = mode
        self.original = original
        self.latest = latest
        change = Change(original.text, latest.text)
    }
}
