// Pictures as space backgrounds (M2.9 step 7, docs/SPACE-BACKGROUNDS.md Part B §7), kept beside Margin.app's library
// (`~/Library/Application Support/Margin/data/app/backgrounds/`). The rules are margin-core's `data::backgrounds`
// (app/shared/core/src/data/backgrounds.rs, the one copy, the Windows shell's too), through margin-ffi's backgrounds
// object: a picture kept by its bytes' SHA-256, checked again there (a JPEG or a PNG by its signature, its size and
// sides), served to Margin's page by id alone (OverlayWebView.swift's `/background/<id>`), and the ones no space names
// removed as the library opens (the library's rule: margin-core `Library::prune_pictures`). This keeps the Mac's side:
// - what the person chose, read within MAX_INPUT_BYTES, and made a picture Margin keeps by ImageIO (`prepare`):
//   decoded (JPEG, PNG, HEIC, WebP, TIFF), turned upright by its orientation, at most MAX_SIDE on its long side (never
//   made larger), and encoded again (JPEG; PNG when it has transparency), none of its metadata (EXIF, GPS) copied;
// - the file picker (`choose`), as a theme's import has it (ShellThemes.swift), and a test's stand-in for it (`pick`).
// Never logs names, paths or content.

import AppKit
import ImageIO
import MarginCore
import UniformTypeIdentifiers

final class BackgroundStore {
    let root: URL
    private let core: OpaquePointer?
    // The harness's stand-in for the picker: what the person "chose" (nil: cancelled).
    var pick: (() -> URL?)?
    private(set) var picking = false

    static func folder(in dataRoot: URL) -> URL { Library.folder(in: dataRoot).appendingPathComponent("backgrounds", isDirectory: true) }

    init(root: URL) {
        self.root = root
        let path = Array(root.path.utf8)
        core = path.withUnsafeBufferPointer { margin_backgrounds_new($0.baseAddress, $0.count) }
    }
    deinit { margin_backgrounds_free(core) }

    // One JSON call to the core's store.
    private func call(_ request: JSONObject) -> JSONObject {
        guard let core else { return ["error": "no store"] }
        return KeysCore.bytes(KeysCore.json(request)) { p, n in KeysCore.answer { margin_backgrounds_call(core, p, n, $0) } } as? JSONObject ?? [:]
    }
    lazy var constants = call(["type": "constants"])
    var maxBytes: Int { int(constants["maxBytes"]) ?? 10 * 1024 * 1024 }
    var maxSide: Int { int(constants["maxSide"]) ?? 3840 }
    var maxInputBytes: Int { int(constants["maxInputBytes"]) ?? 40 * 1024 * 1024 }
    // The tries, in turn until a picture fits maxBytes: its long side and the JPEG quality (the core's
    // `backgrounds::ATTEMPTS`, Windows' WIC the same). None read: nothing made.
    var attempts: [(side: Int, quality: Double)] {
        (constants["attempts"] as? [[Any]] ?? []).compactMap { a in
            guard a.count == 2, let side = int(a[0]), let quality = (a[1] as? NSNumber)?.doubleValue else { return nil }
            return (side, quality)
        }
    }

    /// Where a picture is and its type, for an id that's one and a file that's there.
    func file(id: String) -> (url: URL, mime: String)? {
        let answer = call(["type": "path", "id": id])
        guard let path = answer["path"] as? String, let mime = answer["mime"] as? String else { return nil }
        return (URL(fileURLWithPath: path), mime)
    }

    /// Every picture's id kept here.
    func ids() -> [String] { call(["type": "ids"])["ids"] as? [String] ?? [] }

    /// The cleanup as Margin opens, by the library's rule (margin-core `Library::prune_pictures`, which pictures its
    /// spaces name): how many files went, or why none did (`left`: the library can't say which; `refused`: the folder
    /// couldn't be cleaned).
    @discardableResult func pruneUnused(by library: Library) -> (removed: Int, left: String?, refused: String?) {
        guard let core else { return (0, "no store", nil) }
        let answer = KeysCore.answer { margin_backgrounds_prune_unused(core, library.corePointer, $0) } as? JSONObject ?? [:]
        return (int(answer["removed"]) ?? 0, answer["left"] as? String, (answer["refused"] ?? answer["error"]) as? String)
    }

    /// What the person chose, made a picture and kept: `{ id }`, or `{ refused }` with the words for the page. Decoded
    /// and encoded again here, on the caller's thread (the tests'); Margin's requests take `kept`, which does that off
    /// the main thread.
    func keep(_ data: Data) -> JSONObject { add(Self.made(data, attempts: attempts, maxBytes: maxBytes, maxInputBytes: maxInputBytes)) }

    /// A file the person chose, read within its cap and kept (on the caller's thread, as `keep(_:)`).
    func keep(file url: URL) -> JSONObject { add(Self.made(file: url, attempts: attempts, maxBytes: maxBytes, maxInputBytes: maxInputBytes)) }

    /// A picture dropped (`data`) or chosen (`file`), read, decoded and encoded again off the main thread (a large photo
    /// takes ImageIO a while: Margin's window keeps drawing), then kept by the core here: `{ id }` or `{ refused }`.
    func kept(_ data: Data? = nil, file url: URL? = nil) async -> JSONObject {
        let (tries, bytes, input) = (attempts.map { [$0.side, $0.quality] as [Double] }, maxBytes, maxInputBytes)
        let made = await Task.detached(priority: .userInitiated) { () -> Made in
            let attempts = tries.map { (side: Int($0[0]), quality: $0[1]) }
            if let url { return Self.made(file: url, attempts: attempts, maxBytes: bytes, maxInputBytes: input) }
            return Self.made(data ?? Data(), attempts: attempts, maxBytes: bytes, maxInputBytes: input)
        }.value
        return add(made)
    }

    /// A picture made to keep, or the words for the page.
    enum Made: Sendable { case picture(Data), refused(String) }

    private func add(_ made: Made) -> JSONObject {
        guard case .picture(let picture) = made else {
            if case .refused(let words) = made { return ["refused": words] }
            return [:]
        }
        guard let core else { return ["refused": "Margin couldn’t keep that picture."] }
        let answer = picture.withUnsafeBytes { raw in
            KeysCore.answer { margin_backgrounds_add(core, raw.bindMemory(to: UInt8.self).baseAddress, raw.count, $0) } as? JSONObject ?? [:]
        }
        if let id = answer["id"] as? String { return ["id": id] }
        return ["refused": "Margin couldn’t keep that picture."]
    }

    nonisolated static func made(_ data: Data, attempts: [(side: Int, quality: Double)], maxBytes: Int, maxInputBytes: Int) -> Made {
        guard data.count <= maxInputBytes else { return .refused("That picture is too large (over \(maxInputBytes / 1_048_576) MB).") }
        guard let made = prepare(data, attempts: attempts, maxBytes: maxBytes) else { return .refused("Margin couldn’t read that picture.") }
        return .picture(made)
    }

    nonisolated static func made(file url: URL, attempts: [(side: Int, quality: Double)], maxBytes: Int, maxInputBytes: Int) -> Made {
        let size = (try? url.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
        guard size > 0 else { return .refused("Margin couldn’t read that picture.") }
        guard size <= maxInputBytes else { return .refused("That picture is too large (over \(maxInputBytes / 1_048_576) MB).") }
        guard let data = try? Data(contentsOf: url, options: .mappedIfSafe) else { return .refused("Margin couldn’t read that picture.") }
        return made(data, attempts: attempts, maxBytes: maxBytes, maxInputBytes: maxInputBytes)
    }

    // ImageIO's kinds read (what a camera, a phone or the web gives); anything else refused before it's decoded.
    nonisolated static let readable: Set<String> = [UTType.jpeg, .png, .heic, .heif, .webP, .tiff].map(\.identifier).reduce(into: []) { $0.insert($1) }

    /// A picture Margin keeps from what the person chose (nil: not one ImageIO reads, or nothing made of it): upright,
    /// at most each try's long side (smaller ones as they are: the core's `fitted`), encoded again with nothing of the
    /// original's metadata; the core's tries (`attempts`) in turn, until it fits `maxBytes`.
    nonisolated static func prepare(_ data: Data, attempts: [(side: Int, quality: Double)], maxBytes: Int) -> Data? {
        let options = [kCGImageSourceShouldCache: false] as CFDictionary
        guard let source = CGImageSourceCreateWithData(data as CFData, options), CGImageSourceGetCount(source) > 0,
              let type = CGImageSourceGetType(source) as String?, readable.contains(type),
              let props = CGImageSourceCopyPropertiesAtIndex(source, 0, options) as? [CFString: Any],
              let w = (props[kCGImagePropertyPixelWidth] as? NSNumber)?.intValue, let h = (props[kCGImagePropertyPixelHeight] as? NSNumber)?.intValue,
              w > 0, h > 0, w <= 65_535, h <= 65_535, w * h <= 200_000_000 else { return nil }
        for (side, quality) in attempts {
            let fitted = Self.fitted(w, h, side)
            let thumb: [CFString: Any] = [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: max(fitted.width, fitted.height),
                kCGImageSourceShouldCacheImmediately: true,
            ]
            guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, thumb as CFDictionary) else { return nil }
            // (Transparency as the file says it: a decoded HEIC has an alpha channel even when it's opaque.)
            let alpha = (props[kCGImagePropertyHasAlpha] as? Bool) == true
            let out = NSMutableData()
            guard let dest = CGImageDestinationCreateWithData(out, (alpha ? UTType.png : UTType.jpeg).identifier as CFString, 1, nil) else { return nil }
            CGImageDestinationAddImage(dest, image, alpha ? nil : [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
            guard CGImageDestinationFinalize(dest) else { return nil }
            if out.length <= maxBytes { return out as Data }
        }
        return nil
    }

    /// A long side brought within `max`, never larger: the core's (`backgrounds::fitted`), pure, any thread.
    nonisolated static func fitted(_ width: Int, _ height: Int, _ max: Int) -> (width: Int, height: Int) {
        var (w, h): (UInt32, UInt32) = (0, 0)
        margin_backgrounds_fitted(UInt32(clamping: width), UInt32(clamping: height), UInt32(clamping: max), &w, &h)
        return (Int(w), Int(h))
    }

    /// The file picker: a picture (`then` nil: cancelled). Margin is made active for it (its caller gives the keys back).
    func choose(then: @escaping (URL?) -> Void) {
        guard !picking else { return then(nil) }
        if let pick { return then(pick()) }
        picking = true
        let panel = NSOpenPanel()
        panel.title = "Choose a Picture"
        panel.message = "Choose a picture for this space’s background."
        panel.prompt = "Choose"
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        panel.allowedContentTypes = [.image]
        // Over Margin's full-screen window: the panel joins the active Space, above it.
        panel.collectionBehavior = [.fullScreenAuxiliary, .moveToActiveSpace]
        NSApp.activate()
        panel.begin { [weak self] answer in
            self?.picking = false
            then(answer == .OK ? panel.url : nil)
        }
    }
}
