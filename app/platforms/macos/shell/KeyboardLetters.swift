// Where the keyboard layout in use has the letters macOS's own keys go by. A menu's ⌘W is the key that types a W with ⌘
// held, wherever that is: on a French keyboard where a US one has Z, on Dvorak where it has the comma. The guards over a
// hosted app's ⌘W, ⌘M, ⌘H, ⌃⌘F and Margin's ⌘Q are hot keys, which macOS takes by a key's place, so they're told the
// places (margin-core `AppShortcuts::set_letters`), and again as the layout changes. Margin's own keys go by the place
// they were recorded at.
//
// And whether a key of Margin's with ⌥ is how that keyboard types a letter of its own language: ⌥S is Polish's ś and Turkish's
// ş. Where the person types, such a key is the keyboard's (`whileTyping`).

import AppKit
import Carbon

enum KeyboardLetters {
    // The letters the guards hold, as the core names their keys ("KeyW").
    static let names = KeysCore.constants["letters"] as? [String] ?? []
    static let edits = ["KeyZ", "KeyX", "KeyC", "KeyV", "KeyA"] // (Edit's keys, sent to the page shown: MarginWindows `sendsKey`)
    // Each one's key code now (none yet, or not on that keyboard: its place on a US one).
    private(set) static var now: [String: Int] = [:]
    static func keyCode(_ name: String, us: Int) -> UInt16 { UInt16(now[name] ?? us) }

    // Read now, and at each change of layout; `changed` is told then.
    static func follow(_ changed: @escaping ([String: Int]) -> Void) {
        told = changed
        read()
        // (At once with another app in front too: that's when the guards are held.)
        CFNotificationCenterAddObserver(CFNotificationCenterGetDistributedCenter(), nil, { _, _, _, _, _ in
            DispatchQueue.main.async { MainActor.assumeIsolated { KeyboardLetters.read() } }
        }, kTISNotifySelectedKeyboardInputSourceChanged, nil, .deliverImmediately)
    }
    private static var told: ([String: Int]) -> Void = { _ in }
    private static var own: Own?
    private static func read() {
        // (An input method's own layout; and for one without these letters, Greek or Hebrew, the Latin one macOS turns to.)
        let used = TISCopyCurrentKeyboardLayoutInputSource()?.takeRetainedValue()
        let next = places([used, TISCopyCurrentASCIICapableKeyboardLayoutInputSource()?.takeRetainedValue()].compactMap { $0.flatMap { layout($0) } }, names + edits)
        let its = used.flatMap { Own($0) }
        guard next != now || its != own else { return }
        (now, own) = (next, its)
        told(next.filter { names.contains($0.key) })
    }

    // A layout and the letters of the language it's for.
    struct Own: Equatable {
        let layout: Data, language: String, letters: CharacterSet
        init?(_ source: TISInputSource) {
            guard let layout = KeyboardLetters.layout(source), let list = TISGetInputSourceProperty(source, kTISPropertyInputSourceLanguages),
                  let language = (Unmanaged<CFArray>.fromOpaque(list).takeUnretainedValue() as? [String])?.first,
                  let letters = (Locale(identifier: language) as NSLocale).object(forKey: .exemplarCharacterSet) as? CharacterSet else { return nil }
            (self.layout, self.language, self.letters) = (layout, language, letters)
        }
        // (With ⌥ alone, or ⇧ too; and not what the key types without it: a Russian ⌥S is the ы it is anyway. A US ⌥S is a ß,
        // no letter of English.)
        func types(_ combo: Combo) -> Bool {
            let shift = combo.modifiers & UInt32(shiftKey)
            guard combo.modifiers == UInt32(optionKey) | shift else { return false }
            let code = Int(combo.keyCode)
            guard let typed = KeyboardLetters.typed(code, layout, optionKey | Int(shift)), typed != KeyboardLetters.typed(code, layout, Int(shift)) else { return false }
            return typed.lowercased().unicodeScalars.allSatisfy(letters.contains)
        }
    }
    // The keys of `bindings` Margin has over a page or an app, and with a field of its own open: all but those that type a letter there.
    static func whileTyping(_ bindings: [Combo: AppCommand]) -> [Combo: AppCommand] { own.map { o in bindings.filter { !o.types($0.key) } } ?? bindings }

    static func layout(_ source: TISInputSource) -> Data? {
        guard let data = TISGetInputSourceProperty(source, kTISPropertyUnicodeKeyLayoutData) else { return nil }
        return Unmanaged<CFData>.fromOpaque(data).takeUnretainedValue() as Data
    }

    // The key that types each letter with ⌘ held, by the first of `layouts` that has it.
    static func places(_ layouts: [Data], _ names: [String] = names) -> [String: Int] {
        var out: [String: Int] = [:]
        for layout in layouts {
            var its: [String: Int] = [:]
            for code in 0...50 { // (the keys that type; past them the keypad, the arrows and the F keys)
                guard let typed = typed(code, layout, cmdKey)?.uppercased(), let name = names.first(where: { $0.hasSuffix(typed) && typed.count == 1 }), its[name] == nil else { continue }
                its[name] = code
            }
            out.merge(its) { first, _ in first }
        }
        return out
    }
    private static func typed(_ code: Int, _ layout: Data, _ modifiers: Int) -> String? {
        layout.withUnsafeBytes { bytes in
            guard let keys = bytes.baseAddress?.assumingMemoryBound(to: UCKeyboardLayout.self) else { return nil }
            var dead: UInt32 = 0, count = 0
            var chars = [UniChar](repeating: 0, count: 4)
            let status = UCKeyTranslate(keys, UInt16(code), UInt16(kUCKeyActionDisplay), UInt32(modifiers >> 8) & 0xFF, UInt32(LMGetKbdType()),
                                        OptionBits(kUCKeyTranslateNoDeadKeysMask), &dead, chars.count, &count, &chars)
            guard status == noErr, count > 0 else { return nil }
            return String(utf16CodeUnits: chars, count: count)
        }
    }
}
