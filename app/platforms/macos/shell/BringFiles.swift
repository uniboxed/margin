// Only files requested by the reader. All of this runs on the file worker, after the person's press.
import Foundation
import Darwin
import SQLite3
import MarginCore

nonisolated enum BringIssue: String, Error {
    case blocked, broken, wrongFolder, stopped
}

nonisolated struct BringFiles: Sendable {
    struct Wanted: Sendable {
        let path, how, sql: String
        let spare: Bool
    }
    let root: URL
    let wanted: [Wanted]
    let icons: String
    let html: Bool
    static let limit = 64 << 20
    /// A database also has the person's whole history in it: big, and only copied, never read into memory.
    static let databaseLimit = 4 << 30

    init(root: URL, source: JSONObject, html: Bool = false) {
        self.root = root
        self.html = html
        icons = html ? "" : source["icons"] as? String ?? ""
        wanted = html ? [Wanted(path: root.lastPathComponent, how: "bytes", sql: "", spare: false)]
            : (source["files"] as? [JSONObject] ?? []).compactMap {
                guard let path = $0["path"] as? String, let how = $0["how"] as? String else { return nil }
                return Wanted(path: path, how: how, sql: $0["sql"] as? String ?? "", spare: $0["spare"] as? Bool == true)
            }
    }

    // Open relative to a directory descriptor at every step. A link, even one exchanged during a read, can't escape.
    private func handle(_ path: String, dir: Bool = false) throws -> Int32? {
        let base = html ? root.deletingLastPathComponent() : root
        var fd = Darwin.open(base.path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW_ANY | O_CLOEXEC)
        guard fd >= 0 else {
            if errno == ENOENT { return nil }
            throw BringIssue.blocked
        }
        let parts = path.split(separator: "/")
        for (i, part) in parts.enumerated() {
            guard part != ".", part != ".." else { close(fd); throw BringIssue.wrongFolder }
            let flags = O_NOFOLLOW | O_CLOEXEC | O_RDONLY | O_NONBLOCK | (dir || i < parts.count - 1 ? O_DIRECTORY : 0)
            let child = openat(fd, String(part), flags)
            let error = errno
            close(fd)
            if child < 0 {
                if error == EACCES || error == EPERM { throw BringIssue.blocked }
                return nil
            }
            fd = child
        }
        return fd
    }

    func paths(_ template: String) throws -> [String] {
        guard !html, let star = template.firstIndex(of: "*") else { return [template] }
        let left = template[..<star], right = template[template.index(after: star)...]
        let folder = left.lastIndex(of: "/").map { String(left[...$0]) } ?? ""
        let prefix = left.dropFirst(folder.count)
        let suffix = right.prefix { $0 != "/" }
        guard let fd = try handle(folder, dir: true) else { return [] }
        guard let stream = fdopendir(fd) else { close(fd); throw BringIssue.blocked }
        defer { closedir(stream) }
        var list: [String] = []
        while let entry = readdir(stream) {
            let name = withUnsafeBytes(of: &entry.pointee.d_name) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
            if name == "." || name == ".." || !name.hasPrefix(prefix) || !name.hasSuffix(suffix) { continue }
            list.append(folder + name + right.dropFirst(suffix.count))
            if list.count > 1024 { throw BringIssue.broken }
        }
        return list.sorted()
    }

    /// A regular file of the folder's own, open, with its size and when it last changed. (The caller closes it.)
    private func opened(_ path: String) throws -> (fd: Int32, size: Int64, at: Double)? {
        try Task.checkCancellation()
        guard let fd = try handle(path) else { return nil }
        var info = stat()
        guard fstat(fd, &info) == 0, info.st_mode & S_IFMT == S_IFREG, info.st_nlink == 1 else { close(fd); return nil }
        return (fd, info.st_size, Double(info.st_mtimespec.tv_sec) * 1000 + Double(info.st_mtimespec.tv_nsec) / 1e6)
    }

    private static func blocks(of fd: Int32, limit: Int, each: (Data) throws -> Void) throws {
        let input = FileHandle(fileDescriptor: fd, closeOnDealloc: false)
        var total = 0
        while let block = try input.read(upToCount: 1 << 20), !block.isEmpty {
            try Task.checkCancellation()
            total += block.count
            guard total <= limit else { throw BringIssue.broken }
            try each(block)
        }
    }

    func file(_ path: String) throws -> (Data, Double)? {
        guard let (fd, size, at) = try opened(path) else { return nil }
        defer { close(fd) }
        guard size <= Self.limit else { throw BringIssue.broken }
        var bytes = Data()
        try Self.blocks(of: fd, limit: Self.limit) { bytes.append($0) }
        return (bytes, at)
    }

    /// A file put into a folder of Margin's own, as it is at that moment.
    private func copy(_ path: String, to url: URL) throws -> (size: Int64, at: Double)? {
        guard let (fd, size, at) = try opened(path) else { return nil }
        defer { close(fd) }
        guard size <= Self.databaseLimit else { throw BringIssue.broken }
        if fclonefileat(fd, AT_FDCWD, url.path, 0) == 0 { chmod(url.path, 0o600) } else {
            guard FileManager.default.createFile(atPath: url.path, contents: nil, attributes: [.posixPermissions: 0o600]) else { throw BringIssue.broken }
            let output = try FileHandle(forWritingTo: url)
            defer { try? output.close() }
            try Self.blocks(of: fd, limit: Self.databaseLimit) { try output.write(contentsOf: $0) }
        }
        return (size, at)
    }

    /// What the reader asked for of one file. None: it isn't there (or, a database, has nothing in it yet).
    func given(_ path: String, _ w: Wanted) throws -> (Data, Double)? {
        switch w.how {
        case "sql": return try database(path) { try Self.rows($0, w.sql) }
        case "facts":
            guard let (fd, size, at) = try opened(path) else { return nil }
            close(fd)
            return (Data(String(size).utf8), at)
        case "plist": return try file(path).map { (try Self.plist($0.0), $0.1) }
        default: return try file(path)
        }
    }

    func read(_ id: String) throws -> BringReading {
        let reading = BringReading()
        for spare in [false, true] {
            for w in wanted where w.spare == spare {
                for path in try paths(w.path) {
                    do {
                        guard let (bytes, at) = try given(path, w) else { continue }
                        try reading.add(path, bytes: bytes, at: at)
                    } catch {
                        // One file that can't be read (a profile that was never finished) is that part's trouble, not the
                        // others': it's handed over with nothing in it, and the reader says so.
                        try Task.checkCancellation()
                        if let issue = error as? BringIssue, issue != .broken || html { throw issue }
                        try reading.add(path, bytes: Data(), at: 0)
                    }
                }
            }
            try Task.checkCancellation()
            reading.plan(id, html: html)
            if reading.why != "broken" || !wanted.contains(where: \.spare) { break }
        }
        return reading
    }

    static func plist(_ bytes: Data) throws -> Data {
        func clean(_ v: Any, depth: Int) throws -> Any? {
            guard depth < 128 else { throw BringIssue.broken }
            if let dict = v as? JSONObject { return try dict.compactMapValues { try clean($0, depth: depth + 1) } }
            if let array = v as? [Any] { return try array.compactMap { try clean($0, depth: depth + 1) } }
            return v is String || v is NSNumber ? v : nil
        }
        let value = try PropertyListSerialization.propertyList(from: bytes, format: nil)
        guard let plain = try clean(value, depth: 0), JSONSerialization.isValidJSONObject(plain) else { throw BringIssue.broken }
        return try JSONSerialization.data(withJSONObject: plain)
    }

    static var temporary: URL { FileManager.default.temporaryDirectory.appendingPathComponent("Margin-Reading", isDirectory: true) }
    static func sweep() {
        // Only stale folders, so another running copy can finish its read.
        let fm = FileManager.default
        for file in (try? fm.contentsOfDirectory(at: temporary, includingPropertiesForKeys: [.creationDateKey])) ?? [] {
            if UUID(uuidString: file.lastPathComponent) != nil,
               let date = try? file.resourceValues(forKeys: [.creationDateKey]).creationDate, date.timeIntervalSinceNow < -600 {
                try? fm.removeItem(at: file)
            }
        }
    }

    /// A question to a copy of a database, with when that last changed. None: it isn't there, or is empty.
    func database<T>(_ path: String, run: (OpaquePointer) throws -> T) throws -> (T, Double)? {
        let fm = FileManager.default
        let folder = Self.temporary.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try fm.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        defer { try? fm.removeItem(at: folder) }
        let copy = folder.appendingPathComponent("read.db")
        guard let (size, at) = try self.copy(path, to: copy), size > 0 else { return nil }
        let log = folder.appendingPathComponent("read.db-wal")
        // A browser that has quit leaves no log beside its database, and SQLite won't open one that had a log for reading
        // only without it. An empty one says that nothing waits in it.
        if try self.copy(path + "-wal", to: log) == nil { try Data().write(to: log) }
        var ptr: OpaquePointer?
        defer { sqlite3_close_v2(ptr) }
        guard sqlite3_open_v2(copy.path, &ptr, SQLITE_OPEN_READONLY, nil) == SQLITE_OK, let db = ptr else { throw BringIssue.broken }
        sqlite3_limit(db, SQLITE_LIMIT_LENGTH, 4 << 20)
        sqlite3_exec(db, "PRAGMA trusted_schema=OFF", nil, nil, nil)
        sqlite3_progress_handler(db, 10000, { _ in Task.isCancelled ? 1 : 0 }, nil)
        return (try run(db), at)
    }

    static func rows(_ db: OpaquePointer, _ sql: String) throws -> Data {
        var statement: OpaquePointer?
        defer { sqlite3_finalize(statement) }
        guard sqlite3_prepare_v2(db, sql, -1, &statement, nil) == SQLITE_OK else { throw BringIssue.broken }
        var all = [JSONObject](), total = 0
        while true {
            try Task.checkCancellation()
            let step = sqlite3_step(statement)
            if step == SQLITE_DONE { break }
            guard step == SQLITE_ROW, all.count < 100_000 else { throw BringIssue.broken }
            var row = JSONObject()
            for i in 0..<sqlite3_column_count(statement) {
                let key = String(cString: sqlite3_column_name(statement, i))
                let type = sqlite3_column_type(statement, i)
                total += Int(sqlite3_column_bytes(statement, i))
                guard total <= limit else { throw BringIssue.broken }
                switch type {
                case SQLITE_INTEGER: row[key] = sqlite3_column_int64(statement, i)
                case SQLITE_TEXT: row[key] = String(cString: sqlite3_column_text(statement, i))
                default: break
                }
            }
            all.append(row)
        }
        return try JSONSerialization.data(withJSONObject: all)
    }
}

// The pointer is passed from the worker to MainActor just once, when read() returns.
nonisolated final class BringReading: @unchecked Sendable {
    let pointer = margin_reading_new()
    private(set) var embedded = [String: String]()
    private(set) var why: String?
    deinit { margin_reading_free(pointer) }

    func add(_ path: String, bytes: Data, at: Double) throws {
        let ok = KeysCore.bytes(path) { p, n in
            bytes.withUnsafeBytes { margin_reading_add(pointer, p, n, $0.bindMemory(to: UInt8.self).baseAddress, bytes.count, at) }
        }
        if !ok { throw BringIssue.broken }
    }
    func plan(_ id: String, html: Bool) {
        let answer = KeysCore.bytes(id) { p, n in KeysCore.answer { margin_reading_plan(pointer, p, n, html, $0) } } as? JSONObject
        embedded = answer?["icons"] as? [String: String] ?? [:]
        why = answer == nil ? "broken" : answer?["why"] as? String
    }
}

nonisolated extension BringFiles {
    // The icon database can also contain visited pages. Ask by exact address, then by site. Return only PNG bytes.
    static func picture(_ db: OpaquePointer, gecko: Bool, url: String, origin: String) throws -> Data? {
        let query = gecko
            ? "SELECT i.data FROM moz_pages_w_icons p JOIN moz_icons_to_pages m ON m.page_id=p.id JOIN moz_icons i ON i.id=m.icon_id WHERE p.page_url "
            : "SELECT i.image_data FROM icon_mapping p JOIN favicon_bitmaps i ON i.icon_id=p.icon_id WHERE p.page_url "
        for (predicate, value) in [("= ?", url), ("GLOB ?", origin + "/*")] {
            try Task.checkCancellation()
            var stmt: OpaquePointer?
            defer { sqlite3_finalize(stmt) }
            let sql = query + predicate + " LIMIT 8"
            guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { throw BringIssue.broken }
            let transient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
            sqlite3_bind_text(stmt, 1, value, -1, transient)
            while sqlite3_step(stmt) == SQLITE_ROW {
                let n = Int(sqlite3_column_bytes(stmt, 0))
                if n > 0, n <= 24 * 1024, let ptr = sqlite3_column_blob(stmt, 0) {
                    let png = Data(bytes: ptr, count: n)
                    if Self.isPNG(png) { return png }
                }
            }
        }
        return nil
    }
    static func isPNG(_ data: Data) -> Bool {
        data.count <= 24 * 1024 && data.starts(with: [137, 80, 78, 71, 13, 10, 26, 10])
    }
    static func sites(_ urls: [String]) -> [String: String] {
        var sites = [String: String]()
        for address in urls {
            guard let url = URL(string: address), let scheme = url.scheme, ["https", "http"].contains(scheme),
                  let host = url.host, host.allSatisfy({ $0.isLetter || $0.isNumber || ".-".contains($0) }) else { continue }
            let origin = scheme + "://" + host + (url.port.map { ":\($0)" } ?? "")
            if sites[origin] == nil { sites[origin] = address }
        }
        return sites
    }
    func pictures(_ urls: [String], embedded: [String: String]) -> [String: String] {
        var pending = Self.sites(urls), out = [String: String]()
        if html {
            for (origin, url) in pending {
                if let encoded = embedded[url], let data = Data(base64Encoded: encoded), Self.isPNG(data) { out[origin] = encoded }
            }
            return out
        }
        guard !icons.isEmpty else { return [:] }
        var size = 0
        for path in (try? paths(icons)) ?? [] {
            if pending.isEmpty || Task.isCancelled { break }
            _ = try? database(path) { db in
                for (origin, url) in pending {
                    if size >= 4 << 20 || Task.isCancelled { return }
                    if let data = try Self.picture(db, gecko: path.hasSuffix(".sqlite"), url: url, origin: origin) {
                        let encoded = data.base64EncodedString()
                        size += encoded.count
                        out[origin] = encoded
                        pending.removeValue(forKey: origin)
                    }
                }
            }
        }
        return out
    }
}
