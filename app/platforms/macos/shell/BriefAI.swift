// The Brief's AI on the Mac (docs/BRIEF.md §5 "The AI backends"): margin-core's brief::ai (through margin-ffi's
// brief_ai.rs) makes every call and reads every answer; this side only does what a call says:
//   http       URLSession (ephemeral: no cookies, no cache), the key read from the Keychain and put in its header here
//   cli        Claude Code or Codex, found where the person's tools are, run in a new folder of its own (0700, removed
//              after), the material on stdin, killed at its time limit
//   on-device  Apple's on-device model (macOS 26 and later, where it's there), held to the schema
// Keys live in the login keychain (BriefKeys: service "Margin Brief AI", one account per provider), this Mac only, never
// in a file or the log. What a CLI prints may hold the person's material: it goes to the core and nowhere else. The log says
// which backend, what came of it and how long it took, never the material, a key or an answer.

import Foundation
import MarginCore
import Security
#if canImport(FoundationModels)
import FoundationModels
#endif

final class BriefAI {
    // The app's data folder (data/app), where brief/ai.json is kept.
    static var root: URL { DataSets.appRoot.appendingPathComponent("app", isDirectory: true) }

    private var core: OpaquePointer?
    let perform: (JSONObject) async -> JSONObject

    init(root: URL = BriefAI.root, perform: ((JSONObject) async -> JSONObject)? = nil) {
        core = KeysCore.bytes(root.path) { p, n in margin_brief_ai_new(p, n) }
        self.perform = perform ?? BriefRunner.perform
    }

    deinit { margin_brief_ai_free(core) }

    func call(_ request: JSONObject) -> JSONObject {
        let answer = KeysCore.bytes(KeysCore.json(request)) { p, n in KeysCore.answer { margin_brief_ai_call(core, p, n, $0) } } as? JSONObject ?? [:]
        if let error = answer["error"] as? String { Diagnostics.warn("brief ai: \(error)") }
        return answer
    }

    // Settings' Test for a tier: the choice as Settings has it (or the kept one), asked the test question, its answer read
    // by the core: `{ ok, value, seconds }` or `{ ok: false, trouble, message, again }`.
    func test(tier: String, choice: JSONObject?) async -> JSONObject {
        var request: JSONObject = ["type": "test.call", "tier": tier]
        if let choice { request["choice"] = choice }
        let made = call(request)
        guard made["ok"] as? Bool == true, let c = made["call"] as? JSONObject else { return made }
        let start = Date()
        let answer = await perform(c)
        let seconds = (Date().timeIntervalSince(start) * 10).rounded() / 10
        request["type"] = "test.read"
        request["answer"] = answer
        var read = call(request)
        read["seconds"] = seconds
        Diagnostics.warn("brief ai: test \(c["kind"] as? String ?? "?") \(read["ok"] as? Bool == true ? "ok" : (read["trouble"] as? String ?? "failed")) in \(seconds) s")
        return read
    }
}

// ---- keys ----

enum BriefKeys {
    nonisolated static let service = "Margin Brief AI"

    private nonisolated static func query(_ account: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: service,
         kSecAttrAccount as String: account]
    }

    nonisolated static func read(_ account: String) -> String? {
        var q = query(account)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        let key = String(decoding: data, as: UTF8.self)
        return key.isEmpty ? nil : key
    }

    // Whether one is kept, its attributes only: the key itself isn't read (nor any access to it asked for).
    nonisolated static func has(_ account: String) -> Bool {
        var q = query(account)
        q[kSecReturnAttributes as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        return SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess
    }

    // Kept in the login keychain, on this Mac only (never synced): Margin.app isn't signed with a keychain group, so the
    // data-protection keychain isn't open to it.
    @discardableResult
    nonisolated static func save(_ account: String, _ key: String) -> Bool {
        let trimmed = key.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, trimmed.count <= 4096, !trimmed.contains(where: { $0.isNewline }) else { return false }
        // A refused replacement must leave the previous key usable.
        let data = Data(trimmed.utf8)
        var q = query(account)
        let status = SecItemUpdate(q as CFDictionary, [kSecValueData as String: data] as CFDictionary)
        guard status == errSecItemNotFound else { return status == errSecSuccess }
        q[kSecValueData as String] = data
        q[kSecAttrLabel as String] = "Margin Brief AI (\(account))"
        return SecItemAdd(q as CFDictionary, nil) == errSecSuccess
    }

    nonisolated static func remove(_ account: String) -> Bool {
        let status = SecItemDelete(query(account) as CFDictionary)
        return status == errSecSuccess || status == errSecItemNotFound
    }
}

// ---- doing a call ----

// What a call is answered with when it couldn't be done: the core puts it in words.
private nonisolated func failed(_ why: String, _ detail: String = "") -> JSONObject {
    ["kind": "failed", "why": why, "detail": detail]
}

// A value shared by the threads of one run (the time limit's flag).
private final class Flag: @unchecked Sendable {
    private let lock = NSLock()
    private var value = false
    func set() { lock.lock(); value = true; lock.unlock() }
    var isSet: Bool { lock.lock(); defer { lock.unlock() }; return value }
}

private final class Bytes: @unchecked Sendable {
    var data = Data()
}

enum BriefRunner {
    // The most read of a body or of what a tool prints.
    nonisolated static let maxRead = 8 * 1024 * 1024

    nonisolated static func perform(_ call: JSONObject) async -> JSONObject {
        let timeout = TimeInterval(call["timeout"] as? Int ?? 180)
        switch call["kind"] as? String {
        case "http": return await http(call, timeout: timeout)
        case "cli": return await cli(call, timeout: timeout)
        case "on-device": return await onDevice(call, timeout: timeout)
        default: return failed("other", "not a call")
        }
    }

    // ---- http ----

    private nonisolated static let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.httpCookieAcceptPolicy = .never
        c.httpShouldSetCookies = false
        c.urlCache = nil
        c.timeoutIntervalForResource = 900
        return URLSession(configuration: c)
    }()

    nonisolated static func http(_ call: JSONObject, timeout: TimeInterval) async -> JSONObject {
        guard let made = call["request"] as? JSONObject, let method = made["method"] as? String,
              let url = URL(string: made["url"] as? String ?? ""), let headers = made["headers"] as? [String: String],
              let body = Data(base64Encoded: made["body"] as? String ?? "") else { return failed("other", "not a request") }
        var req = URLRequest(url: url, timeoutInterval: timeout)
        req.httpMethod = method
        for (k, v) in headers { req.setValue(v, forHTTPHeaderField: k) }
        if let account = call["key"] as? String {
            guard let key = BriefKeys.read(account), let header = call["authHeader"] as? String, !header.isEmpty else { return failed("no-key") }
            req.setValue((call["authPrefix"] as? String ?? "") + key, forHTTPHeaderField: header)
        }
        if !body.isEmpty { req.httpBody = body }
        do {
            let (data, response) = try await session.data(for: req)
            guard let h = response as? HTTPURLResponse else { return failed("network") }
            return ["kind": "http", "status": h.statusCode, "body": (data.count <= maxRead ? data : Data()).base64EncodedString()]
        } catch let e as URLError where e.code == .timedOut {
            return failed("timeout")
        } catch {
            return failed("network", "\((error as? URLError)?.code.rawValue ?? 0)")
        }
    }

    // ---- cli ----

    // Where the person's tools are: the app's own PATH has few of them.
    nonisolated static func searchPath() -> [String] {
        let home = NSHomeDirectory()
        let mine = ["\(home)/.local/bin", "\(home)/.claude/local", "/opt/homebrew/bin", "/usr/local/bin", "\(home)/.npm-global/bin",
                    "\(home)/.bun/bin", "\(home)/.volta/bin", "\(home)/bin"]
        let env = (ProcessInfo.processInfo.environment["PATH"] ?? "/usr/bin:/bin").split(separator: ":").map(String.init)
        var seen = Set<String>()
        return (mine + env + ["/usr/bin", "/bin"]).filter { !$0.isEmpty && seen.insert($0).inserted }
    }

    nonisolated static func find(_ program: String) -> URL? {
        guard ["claude", "codex"].contains(program) else { return nil }
        for dir in searchPath() {
            let path = (dir as NSString).appendingPathComponent(program)
            if FileManager.default.isExecutableFile(atPath: path) { return URL(fileURLWithPath: path) }
        }
        return nil
    }

    nonisolated static func cli(_ call: JSONObject, timeout: TimeInterval) async -> JSONObject {
        guard let program = call["program"] as? String, let args = call["args"] as? [String] else { return failed("other", "not a run") }
        guard let exe = find(program) else { return failed("not-installed") }
        let fm = FileManager.default
        let dir = fm.temporaryDirectory.appendingPathComponent("margin-brief-\(UUID().uuidString)", isDirectory: true)
        do {
            try fm.createDirectory(at: dir, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
        } catch { return failed("other", "no folder") }
        defer { try? fm.removeItem(at: dir) }
        for f in call["files"] as? [JSONObject] ?? [] {
            guard let name = f["name"] as? String, !name.contains("/"), !name.hasPrefix("."), let text = f["text"] as? String else { continue }
            fm.createFile(atPath: dir.appendingPathComponent(name).path, contents: Data(text.utf8), attributes: [.posixPermissions: 0o600])
        }
        var env = ProcessInfo.processInfo.environment
        env["PATH"] = searchPath().joined(separator: ":")
        env["HOME"] = NSHomeDirectory()
        env["NO_COLOR"] = "1"
        let run = await runProcess(exe, args: args.map { $0.replacingOccurrences(of: "{dir}", with: dir.path) },
                                   stdin: Data((call["stdin"] as? String ?? "").utf8), dir: dir, env: env, timeout: timeout)
        guard run.launched else { return failed("not-installed", "didn't start") }
        if run.timedOut { return failed("timeout") }
        var out: JSONObject = ["kind": "cli", "exit": Int(run.exit), "stdout": run.out.base64EncodedString(), "stderr": run.err.base64EncodedString()]
        if let name = call["output"] as? String, !name.contains("/"),
           let data = fm.contents(atPath: dir.appendingPathComponent(name).path), data.count <= maxRead {
            out["output"] = data.base64EncodedString()
        }
        return out
    }

    struct Run { let exit: Int32; let out: Data; let err: Data; let timedOut: Bool; let launched: Bool }

    // A program run to its end (or its time limit), what it prints read as it comes (never blocking on a full pipe), its
    // stdin written and closed (a program that never reads it can't stop Margin: no SIGPIPE).
    nonisolated static func runProcess(_ exe: URL, args: [String], stdin: Data, dir: URL, env: [String: String], timeout: TimeInterval) async -> Run {
        await withCheckedContinuation { (done: CheckedContinuation<Run, Never>) in
            DispatchQueue.global(qos: .utility).async {
                let p = Process()
                p.executableURL = exe
                p.arguments = args
                p.currentDirectoryURL = dir
                p.environment = env
                let input = Pipe(), output = Pipe(), errors = Pipe()
                p.standardInput = input
                p.standardOutput = output
                p.standardError = errors
                _ = fcntl(input.fileHandleForWriting.fileDescriptor, F_SETNOSIGPIPE, 1)
                do { try p.run() } catch {
                    done.resume(returning: Run(exit: -1, out: Data(), err: Data(), timedOut: false, launched: false))
                    return
                }
                let group = DispatchGroup()
                let out = Bytes(), err = Bytes()
                for (pipe, into) in [(output, out), (errors, err)] {
                    group.enter()
                    DispatchQueue.global(qos: .utility).async {
                        var all = Data()
                        while true {
                            let chunk = pipe.fileHandleForReading.availableData
                            if chunk.isEmpty { break }
                            if all.count < maxRead { all.append(chunk.prefix(maxRead - all.count)) }
                        }
                        into.data = all
                        group.leave()
                    }
                }
                DispatchQueue.global(qos: .utility).async {
                    try? input.fileHandleForWriting.write(contentsOf: stdin)
                    try? input.fileHandleForWriting.close()
                }
                let timedOut = Flag()
                let limit = DispatchWorkItem {
                    timedOut.set()
                    p.terminate()
                    // One that won't stop is stopped.
                    DispatchQueue.global().asyncAfter(deadline: .now() + 5) { if p.isRunning { kill(p.processIdentifier, SIGKILL) } }
                }
                DispatchQueue.global().asyncAfter(deadline: .now() + timeout, execute: limit)
                p.waitUntilExit()
                limit.cancel()
                group.wait()
                done.resume(returning: Run(exit: p.terminationStatus, out: out.data, err: err.data, timedOut: timedOut.isSet, launched: true))
            }
        }
    }

    // ---- on-device ----

    nonisolated static func onDevice(_ call: JSONObject, timeout: TimeInterval) async -> JSONObject {
        #if canImport(FoundationModels)
        if #available(macOS 26.0, *) {
            return await OnDeviceModel.ask(call, timeout: timeout)
        }
        #endif
        return failed("not-installed")
    }
}

#if canImport(FoundationModels)
@available(macOS 26.0, *)
enum OnDeviceModel {
    nonisolated static var available: Bool {
        if case .available = SystemLanguageModel.default.availability { return true }
        return false
    }

    // A JSON schema of Margin's (the strict subset: brief/ai/schema.rs) as the on-device model's own; properties in the
    // order the schema's `required` lists them (its own order: JSON objects here have none). `name`: unique per place.
    nonisolated static func dynamic(_ s: JSONObject, name: String) -> (schema: DynamicGenerationSchema, nullable: Bool)? {
        let types: [String] = (s["type"] as? String).map { [$0] } ?? (s["type"] as? [String] ?? [])
        let nullable = types.contains("null")
        let description = s["description"] as? String
        switch types.first(where: { $0 != "null" }) {
        case "object":
            guard let props = s["properties"] as? JSONObject else { return nil }
            let order = (s["required"] as? [String] ?? []) + props.keys.sorted().filter { !((s["required"] as? [String] ?? []).contains($0)) }
            var list: [DynamicGenerationSchema.Property] = []
            for key in order {
                guard let p = props[key] as? JSONObject, let (schema, optional) = dynamic(p, name: "\(name).\(key)") else { return nil }
                list.append(DynamicGenerationSchema.Property(name: key, description: p["description"] as? String, schema: schema, isOptional: optional))
            }
            return (DynamicGenerationSchema(name: name, description: description, properties: list), nullable)
        case "array":
            guard let items = s["items"] as? JSONObject, let (item, _) = dynamic(items, name: "\(name)[]") else { return nil }
            return (DynamicGenerationSchema(arrayOf: item), nullable)
        case "string":
            if let choices = s["enum"] as? [String], !choices.isEmpty {
                return (DynamicGenerationSchema(name: name, description: description, anyOf: choices), nullable)
            }
            return (DynamicGenerationSchema(type: String.self), nullable)
        case "integer": return (DynamicGenerationSchema(type: Int.self), nullable)
        case "number": return (DynamicGenerationSchema(type: Double.self), nullable)
        case "boolean": return (DynamicGenerationSchema(type: Bool.self), nullable)
        default: return nil
        }
    }

    nonisolated static func ask(_ call: JSONObject, timeout: TimeInterval) async -> JSONObject {
        guard available else { return failed("not-installed") }
        guard let s = call["schema"] as? JSONObject, let (root, _) = dynamic(s, name: "answer"),
              let schema = try? GenerationSchema(root: root, dependencies: []) else { return failed("other", "schema") }
        let session = LanguageModelSession(instructions: call["system"] as? String ?? "")
        let prompt = call["prompt"] as? String ?? ""
        return await withTaskGroup(of: JSONObject.self) { group in
            group.addTask {
                do {
                    let r = try await session.respond(to: prompt, schema: schema)
                    return ["kind": "on-device", "text": r.content.jsonString]
                } catch {
                    return failed("unavailable", "\(type(of: error))")
                }
            }
            group.addTask {
                try? await Task.sleep(nanoseconds: UInt64(timeout * 1_000_000_000))
                return failed("timeout")
            }
            let first = await group.next() ?? failed("other")
            group.cancelAll()
            return first
        }
    }
}
#endif
