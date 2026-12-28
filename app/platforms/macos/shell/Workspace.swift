// The installation decides which service, if any, to use. No server or file path comes from a theme.
import AppKit
import CryptoKit
import QuickLookThumbnailing
import UniformTypeIdentifiers

private final class WorkspaceTransport: NSObject, URLSessionTaskDelegate {
    nonisolated func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                               newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

final class Workspace {
    static func origin(_ value: String?) -> URL? {
        guard let value, let u = URL(string: value), let host = u.host, !host.isEmpty,
              u.scheme == "https" || (u.scheme == "http" && host == "127.0.0.1"),
              u.user == nil, u.password == nil, u.query == nil, u.fragment == nil,
              u.path == "" || u.path == "/" else { return nil }
        return u
    }
    private let origin: URL?
    init(server: String? = ProcessInfo.processInfo.environment["MARGIN_WORKSPACE_URL"] ?? "https://margin-workspace.margin-1f0.workers.dev") {
        origin = Self.origin(server)
    }
    private static let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.httpCookieStorage = nil
        c.httpShouldSetCookies = false
        c.urlCredentialStorage = nil
        c.urlCache = nil
        c.timeoutIntervalForRequest = 12
        c.timeoutIntervalForResource = 25
        return URLSession(configuration: c, delegate: WorkspaceTransport(), delegateQueue: nil)
    }()

    // Codes stay in the invitation fragment. The service sees a derived room id and authenticated ciphertext.
    static func invitation(_ origin: URL, key: Data) -> String {
        origin.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + "/#easel=" + key.map { String(format: "%02x", $0) }.joined()
    }
    static func key(_ invite: String, origin: URL) -> Data? {
        let prefix = invitation(origin, key: Data())
        guard invite.hasPrefix(prefix), invite.utf8.count == prefix.utf8.count + 64 else { return nil }
        let hex = invite.suffix(64)
        guard hex.allSatisfy({ $0.isASCII && $0.isHexDigit }) else { return nil }
        let raw = Array(hex.utf8)
        return Data(stride(from: 0, to: 64, by: 2).compactMap { UInt8(String(decoding: raw[$0...($0+1)], as: UTF8.self), radix: 16) })
    }
    func request(_ p: JSONObject) async -> JSONObject {
        guard let origin else { return ["error": "disabled"] }
        let op = p["op"] as? String ?? ""
        if op == "info" { return ["origin": origin.absoluteString] }
        var body: JSONObject = ["op": op]
        var key: Data?
        let revision = p["revision"] as? Int ?? 0
        switch op {
        case "gallery": break
        case "publish":
            guard let style = p["style"] as? JSONObject else { return ["error": "invalid"] }
            body["style"] = style.filter { ["tone","font","size","still","hideImages"].contains($0.key) }
        case "create", "read", "write", "stop":
            if op == "create" { key = SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) } }
            else { key = Self.key(p["invite"] as? String ?? "", origin: origin) }
            guard let key, key.count == 32, revision >= 0, revision < Int.max else { return ["error": "invite"] }
            body["room"] = SHA256.hash(data: key).map { String(format: "%02x", $0) }.joined()
            body["revision"] = revision
            if op == "create" || op == "write" {
                guard let doc = p["document"] as? JSONObject, let plain = try? JSONSerialization.data(withJSONObject: doc, options: .withoutEscapingSlashes),
                      plain.count <= 4 * 1024 * 1024,
                      let box = try? AES.GCM.seal(plain, using: SymmetricKey(data: key), authenticating: Data(String(revision + 1).utf8)).combined
                else { return ["error": "invalid"] }
                body["box"] = box.base64EncodedString()
            }
        default: return ["error": "invalid"]
        }
        var req = URLRequest(url: origin.appendingPathComponent("v1/workspace"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: body, options: .withoutEscapingSlashes)
        guard let (data, response) = try? await Self.session.data(for: req),
              let http = response as? HTTPURLResponse, data.count <= 6 * 1024 * 1024,
              var result = (try? JSONSerialization.jsonObject(with: data)) as? JSONObject else { return ["error": "offline"] }
        guard http.statusCode == 200 else { return ["error": result["error"] as? String ?? "offline"] }
        if op == "gallery" { return ["rows": result["rows"] as? [JSONObject] ?? []] }
        if op == "publish" { return ["published": result["published"] as? Bool == true] }
        guard let key, let next = result["revision"] as? Int, next > 0 else { return ["error": "invalid"] }
        if op == "read", next != revision {
            guard next > revision, let encoded = result.removeValue(forKey: "box") as? String,
                  let bytes = Data(base64Encoded: encoded), let box = try? AES.GCM.SealedBox(combined: bytes),
                  let plain = try? AES.GCM.open(box, using: SymmetricKey(data: key), authenticating: Data(String(next).utf8)),
                  plain.count <= 4 * 1024 * 1024, let doc = (try? JSONSerialization.jsonObject(with: plain)) as? JSONObject
            else { return ["error": "invalid"] }
            return ["revision": next, "document": doc]
        }
        guard op == "read" || next == revision + 1 else { return ["error": "invalid"] }
        return ["revision": next, "invite": Self.invitation(origin, key: key)]
    }

    // Files are read on demand in one explicitly chosen directory. The UI receives opaque ids, never paths.
    private var directory: URL?
    private var files: [String: URL] = [:]
    private var reading = false
    func downloads(_ p: JSONObject) async -> JSONObject {
        if let id = p["reveal"] as? String {
            guard let file = files[id], FileManager.default.fileExists(atPath: file.path) else { return ["error": "missing"] }
            NSWorkspace.shared.activateFileViewerSelecting([file])
            return ["ok": true]
        }
        if p["forget"] as? Bool == true { directory = nil; files.removeAll(); return ["rows": []] }
        guard !reading else { return ["error": "busy"] }
        reading = true
        defer { reading = false }
        if p["choose"] as? Bool == true {
            let panel = NSOpenPanel()
            panel.title = "Choose a Downloads Folder"
            panel.directoryURL = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
            panel.canChooseDirectories = true
            panel.canChooseFiles = false
            panel.allowsMultipleSelection = false
            panel.overMargin()
            NSApp.activate()
            let response = await withCheckedContinuation { done in panel.begin { done.resume(returning: $0) } }
            if response == .OK { directory = panel.url }
        }
        guard let folder = directory else { return ["rows": []] }
        let entries = await Task.detached { Workspace.entries(folder) }.value
        guard folder == directory, let entries else { return ["error": "unavailable"] }
        files.removeAll()
        let rows: [JSONObject] = entries.map { entry in
            let id = UUID().uuidString
            files[id] = entry.url
            return ["id": id, "title": entry.url.lastPathComponent, "kind": entry.kind, "at": entry.at, "size": entry.size]
        }
        return ["rows": rows, "folder": folder.lastPathComponent]
    }

    // ---- Media, the Library's (Arc's: "Save media to your Documents, Desktop, and Download Folders to see them here") ----
    // The images and videos in those three folders, newest first, once the person has said yes in Media (kept until
    // they say stop); read when Media asks, never in the background. The UI receives opaque ids and small thumbnails,
    // never a path.
    static let mediaAllowedKey = "MarginLibraryMedia"
    private var media: [String: URL] = [:]
    private var scanning = false

    func media(_ p: JSONObject) async -> JSONObject {
        let defaults = UserDefaults.standard
        if p["forget"] as? Bool == true {
            defaults.set(false, forKey: Self.mediaAllowedKey)
            media.removeAll()
            return ["allowed": false, "rows": []]
        }
        if let id = (p["open"] ?? p["reveal"]) as? String {
            guard let url = media[id], FileManager.default.fileExists(atPath: url.path) else { return ["error": "missing"] }
            if p["open"] != nil { NSWorkspace.shared.open(url) } else { NSWorkspace.shared.activateFileViewerSelecting([url]) }
            return ["ok": true]
        }
        if let ids = p["thumbs"] as? [String] {
            let side = min(max(p["size"] as? Double ?? 120, 32), 400)
            let wanted = ids.prefix(60).compactMap { id in media[id].map { (id, $0) } }
            let made = await withTaskGroup(of: (String, String?).self) { group in
                for (id, url) in wanted { group.addTask { (id, await Workspace.thumbnail(url, side: side)) } }
                var out: JSONObject = [:]
                for await (id, data) in group { if let data { out[id] = data } }
                return out
            }
            return ["thumbs": made]
        }
        if p["allow"] as? Bool == true { defaults.set(true, forKey: Self.mediaAllowedKey) }
        guard defaults.bool(forKey: Self.mediaAllowedKey) else { return ["allowed": false, "rows": []] }
        guard !scanning else { return ["error": "busy"] }
        scanning = true
        defer { scanning = false }
        let folders = [FileManager.SearchPathDirectory.desktopDirectory, .documentDirectory, .downloadsDirectory]
            .compactMap { FileManager.default.urls(for: $0, in: .userDomainMask).first }
        let found = await Task.detached { Workspace.mediaEntries(folders) }.value
        media.removeAll()
        let rows: [JSONObject] = found.map { entry in
            let id = UUID().uuidString
            media[id] = entry.url
            return ["id": id, "title": entry.url.lastPathComponent, "kind": entry.kind, "at": entry.at, "size": entry.size,
                    "folder": entry.folder, "local": entry.local]
        }
        return ["allowed": true, "rows": rows]
    }

    struct MediaEntry: Sendable { let url: URL, at: Double, size: Int, kind: String, folder: String, local: Bool }
    // Each folder's images and videos, three folders deep at most, packages and hidden files skipped, at most 20,000
    // entries looked at in each; the newest 400 of them all. One in iCloud and not on this Mac is listed, never fetched.
    nonisolated static func mediaEntries(_ folders: [URL], depth: Int = 3, limit: Int = 400) -> [MediaEntry] {
        let keys: [URLResourceKey] = [.isRegularFileKey, .contentTypeKey, .addedToDirectoryDateKey, .creationDateKey, .fileSizeKey,
                                      .ubiquitousItemDownloadingStatusKey]
        var out: [MediaEntry] = []
        for folder in folders {
            guard let walk = FileManager.default.enumerator(at: folder, includingPropertiesForKeys: keys,
                                                            options: [.skipsHiddenFiles, .skipsPackageDescendants]) else { continue }
            var seen = 0
            while let url = walk.nextObject() as? URL, seen < 20_000 {
                seen += 1
                if walk.level >= depth { walk.skipDescendants() }
                guard let v = try? url.resourceValues(forKeys: Set(keys)), v.isRegularFile == true, let type = v.contentType else { continue }
                let kind = type.conforms(to: .image) ? "image" : type.conforms(to: .movie) ? "video" : nil
                guard let kind else { continue }
                let at = (v.addedToDirectoryDate ?? v.creationDate)?.timeIntervalSince1970 ?? 0
                let local = v.ubiquitousItemDownloadingStatus == nil || v.ubiquitousItemDownloadingStatus == .current
                out.append(MediaEntry(url: url, at: at * 1000, size: v.fileSize ?? 0, kind: kind, folder: folder.lastPathComponent, local: local))
            }
        }
        return Array(out.sorted { $0.at > $1.at }.prefix(limit))
    }

    // A file's thumbnail, `side` points square at most, as a data URL (JPEG, PNG where it has transparency); none for a
    // file not on this Mac (never fetched for a picture).
    nonisolated static func thumbnail(_ url: URL, side: Double) async -> String? {
        if let status = try? url.resourceValues(forKeys: [.ubiquitousItemDownloadingStatusKey]).ubiquitousItemDownloadingStatus,
           status != .current { return nil }
        let request = QLThumbnailGenerator.Request(fileAt: url, size: CGSize(width: side, height: side), scale: 2, representationTypes: .thumbnail)
        guard let image = try? await QLThumbnailGenerator.shared.generateBestRepresentation(for: request).cgImage else { return nil }
        let bitmap = NSBitmapImageRep(cgImage: image)
        let alpha = ![.none, .noneSkipFirst, .noneSkipLast].contains(image.alphaInfo)
        guard let data = alpha ? bitmap.representation(using: .png, properties: [:])
                : bitmap.representation(using: .jpeg, properties: [.compressionFactor: 0.75]) else { return nil }
        return (alpha ? "data:image/png;base64," : "data:image/jpeg;base64,") + data.base64EncodedString()
    }
    struct FileEntry: Sendable { let url: URL, at: Double, size: Int, kind: String }
    nonisolated static func entries(_ folder: URL) -> [FileEntry]? {
        let keys: Set<URLResourceKey> = [.isRegularFileKey, .isSymbolicLinkKey, .addedToDirectoryDateKey, .creationDateKey, .fileSizeKey, .contentTypeKey]
        guard let urls = try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: Array(keys), options: [.skipsHiddenFiles]) else { return nil }
        return Array(urls.compactMap { url -> FileEntry? in
            guard !["part","crdownload","download","tmp"].contains(url.pathExtension.lowercased()),
                  let v = try? url.resourceValues(forKeys: keys), v.isRegularFile == true, v.isSymbolicLink != true else { return nil }
            let kind = v.contentType?.conforms(to: .image) == true ? "image" : v.contentType?.conforms(to: .movie) == true ? "movie" : v.contentType?.conforms(to: .audio) == true ? "music" : "file"
            let at = (v.addedToDirectoryDate ?? v.creationDate)?.timeIntervalSince1970 ?? 0
            return FileEntry(url: url, at: at * 1000, size: v.fileSize ?? 0, kind: kind)
        }.sorted { $0.at > $1.at }.prefix(500))
    }
}
