// The installation decides which service, if any, to use. No server or file path comes from a theme.
import AppKit
import CryptoKit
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
