// Where the keyboard layout in use has the letters macOS's own keys go by. A menu's ⌘W is the key that types a W with ⌘
// held, wherever that is: on a French keyboard where a US one has Z, on Dvorak where it has the comma. The guards over a
// hosted app's ⌘W, ⌘M, ⌘H, ⌃⌘F and Margin's ⌘Q are hot keys, which macOS takes by a key's place, so they're told the
// places (margin-core `AppShortcuts::set_letters`), and again as the layout changes. Margin's own keys go by the place
// they were recorded at.

import AppKit
import Carbon

enum KeyboardLetters {
    // The letters the guards hold, as the core names their keys ("KeyW").
    static let names = KeysCore.constants["letters"] as? [String] ?? []
    static let edits = ["KeyZ", "KeyX", "KeyC", "KeyV", "KeyA"] // (Edit's keys, sent to the page shown: MarginWindows `sendsKey`)
    // Each one's key code now (none yet, or not on that keyboard: its place on a US one).
    private(set) static var now: [String: Int] = [:]
    static func keyCode(_ name: String, us: Int) -> UInt16 { UInt16(now[name] ?? us) }

    // Read now, and at each change of layout; `changed` is told when a letter moved.
    static func follow(_ changed: @escaping ([String: Int]) -> Void) {
        told = changed
        read()
        // (At once with another app in front too: that's when the guards are held.)
        CFNotificationCenterAddObserver(CFNotificationCenterGetDistributedCenter(), nil, { _, _, _, _, _ in
            DispatchQueue.main.async { MainActor.assumeIsolated { KeyboardLetters.read() } }
        }, kTISNotifySelectedKeyboardInputSourceChanged, nil, .deliverImmediately)
    }
    private static var told: ([String: Int]) -> Void = { _ in }
    private static func read() {
        // (An input method's own layout; and for one without these letters, Greek or Hebrew, the Latin one macOS turns to.)
        let next = places([TISCopyCurrentKeyboardLayoutInputSource(), TISCopyCurrentASCIICapableKeyboardLayoutInputSource()].compactMap { $0?.takeRetainedValue() }.compactMap(layout), names + edits)
        guard next != now else { return }
        now = next
        told(next.filter { names.contains($0.key) })
    }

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
                guard let typed = typed(code, layout), let name = names.first(where: { $0.hasSuffix(typed) && typed.count == 1 }), its[name] == nil else { continue }
                its[name] = code
            }
            out.merge(its) { first, _ in first }
        }
        return out
    }
    private static func typed(_ code: Int, _ layout: Data) -> String? {
        layout.withUnsafeBytes { bytes in
            guard let keys = bytes.baseAddress?.assumingMemoryBound(to: UCKeyboardLayout.self) else { return nil }
            var dead: UInt32 = 0, count = 0
            var chars = [UniChar](repeating: 0, count: 4)
            let status = UCKeyTranslate(keys, UInt16(code), UInt16(kUCKeyActionDisplay), UInt32(cmdKey >> 8) & 0xFF, UInt32(LMGetKbdType()),
                                        OptionBits(kUCKeyTranslateNoDeadKeysMask), &dead, chars.count, &count, &chars)
            guard status == noErr, count > 0 else { return nil }
            return String(utf16CodeUnits: chars, count: count).uppercased()
        }
    }
}
