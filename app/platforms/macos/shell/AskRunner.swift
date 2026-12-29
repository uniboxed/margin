// The work that can take time in chat/turn.rs. One call back for a piece of an answer, or when
// something ended. None of a process's words, an address, a key or a question goes to the log.
import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

final class AskRunner {
    private let steps = AskSteps()
    private var programs: [Int: AskProcess] = [:]
    private var calls: [Int: AskStream] = [:]
    private var lookup: AskStream?
    private var local: [Int: Task<Void, Never>] = [:]
    private var timers: [String: DispatchWorkItem] = [:]
    var tell: (JSONObject) -> Void = { _ in }
    var readKey: (String) -> String? = BriefKeys.read
    var askMac: (JSONObject) async -> JSONObject = { await BriefRunner.onDevice($0, timeout: 60) }

    static var mac: String {
        #if canImport(FoundationModels)
        if #available(macOS 26.0, *) {
            switch SystemLanguageModel.default.availability {
            case .available: return "ready"
            case .unavailable(.appleIntelligenceNotEnabled): return "off"
            case .unavailable(.modelNotReady): return "coming"
            default: break
            }
        }
        #endif
        return "cannot"
    }

    func take(_ out: JSONObject) {
        if let id = out["start"] as? Int {
            if out["steps"] as? Bool == true { steps.start(id, tell: tell) }
            start(id, out)
        } else if out["tool"] != nil {
            steps.answer(out)
        } else if let id = out["write"] as? Int {
            if let line = out["line"] as? String { programs[id]?.write(line + "\n") }
            else if let text = out["text"] as? String { programs[id]?.write(text) }
        } else if let id = out["end"] as? Int {
            steps.stop(id)
            programs.removeValue(forKey: id)?.end()
        } else if let ports = out["findLocal"] as? [Int] {
            findLocal(ports)
        } else if let id = out["http"] as? Int, let request = out["request"] as? JSONObject {
            send(id, request)
        } else if let id = out["apple"] as? Int, let ask = out["ask"] as? JSONObject {
            local[id] = Task { [weak self, askMac] in
                let result = await askMac(ask)
                guard !Task.isCancelled, let self else { return }
                local[id] = nil
                if let text = result["text"] as? String { tell(["apple": id, "answer": text]) }
                else { tell(["apple": id, "failed": result["why"] as? String ?? "unavailable"]) }
            }
        } else if let id = out["drop"] as? Int {
            calls.removeValue(forKey: id)?.cancel()
            local.removeValue(forKey: id)?.cancel()
        } else if let name = out["timer"] as? String, let ms = out["in"] as? NSNumber {
            timers.removeValue(forKey: name)?.cancel()
            guard ms.doubleValue > 0 else { return }
            let work = DispatchWorkItem { [weak self] in
                self?.timers[name] = nil
                self?.tell(["timer": name])
            }
            timers[name] = work
            DispatchQueue.main.asyncAfter(deadline: .now() + ms.doubleValue / 1000, execute: work)
        }
    }

    private func start(_ id: Int, _ out: JSONObject) {
        if let program = out["program"] as? String, let args = out["args"] as? [String],
           let env = out["env"] as? [String: String], let dir = out["dir"] as? String {
            programs[id] = AskProcess(program: program, args: args, env: env, dir: dir, signIn: out["signIn"] as? Bool == true, printed: { [weak self] text in
                guard self?.programs[id] != nil else { return }
                self?.tell(["line": id, "text": text])
            }, ended: { [weak self] code, said in
                // The core cleans the run folder once more after the last possible write.
                // Even an explicit end must report that its process group is gone.
                self?.programs[id] = nil
                self?.steps.stop(id)
                self?.tell(["ended": id, "code": code, "said": said])
            })
        }
        if programs[id] == nil { steps.stop(id); tell(["ended": id, "code": -1]) }
    }

    func send(_ id: Int, _ call: JSONObject, configuration: URLSessionConfiguration = .ephemeral) {
        guard let made = call["request"] as? JSONObject, let url = URL(string: made["url"] as? String ?? ""),
              let method = made["method"] as? String, let headers = made["headers"] as? [String: String],
              let body = Data(base64Encoded: made["body"] as? String ?? ""),
              method == "POST" || (method == "GET" && body.isEmpty && url.path.hasSuffix("/models")),
              url.scheme == "https" || (url.scheme == "http" && url.host == "127.0.0.1") else {
            return tell(["http": id, "failed": "request"])
        }
        let timeout = min(180, max(1, call["timeout"] as? Int ?? 60))
        var request = URLRequest(url: url, timeoutInterval: TimeInterval(timeout))
        request.httpMethod = method
        if method == "POST" { request.httpBody = body }
        request.allHTTPHeaderFields = headers
        if let account = call["key"] as? String {
            guard url.scheme == "https", let header = call["authHeader"] as? String, !header.isEmpty,
                  let key = readKey(account) else { return tell(["http": id, "failed": "no-key"]) }
            request.setValue((call["authPrefix"] as? String ?? "") + key, forHTTPHeaderField: header)
        }
        let stream = AskStream { [weak self] event in
            guard let self, calls[id] != nil else { return }
            if event["done"] != nil || event["failed"] != nil { calls[id] = nil }
            tell(event.merging(["http": id]) { _, n in n })
        }
        calls[id] = stream
        stream.start(request, configuration: configuration)
    }

    // Only the list of models, only on this Mac. No question goes along with a lookup.
    func findLocal(_ ports: [Int], configuration: URLSessionConfiguration = .ephemeral) {
        lookup?.cancel()
        lookup = nil
        guard let port = ports.first, [11434, 1234].contains(port),
              let url = URL(string: "http://127.0.0.1:\(port)/v1/models") else { return tell(["local": 0]) }
        var body = "", ok = false
        let stream = AskStream { [weak self] event in
            guard let self else { return }
            if let status = event["status"] as? Int { ok = status == 200 }
            if let piece = event["piece"] as? String { body += piece }
            guard event["done"] != nil || event["failed"] != nil else { return }
            lookup = nil
            if ok, event["done"] != nil,
               let list = try? JSONSerialization.jsonObject(with: Data(body.utf8)) as? JSONObject,
               let rows = list["data"] as? [JSONObject] {
                let models = rows.compactMap { $0["id"] as? String }.prefix(40)
                if !models.isEmpty { return tell(["local": port, "models": Array(models)]) }
            }
            findLocal(Array(ports.dropFirst()), configuration: configuration)
        }
        lookup = stream
        stream.start(URLRequest(url: url, timeoutInterval: 2), configuration: configuration, limit: 256 * 1024)
    }

    func stop() {
        lookup?.cancel()
        lookup = nil
        steps.stop()
        for work in timers.values { work.cancel() }
        for p in programs.values { p.end() }
        for stream in calls.values { stream.cancel() }
        for task in local.values { task.cancel() }
        timers.removeAll()
        programs.removeAll()
        calls.removeAll()
        local.removeAll()
    }
}

// One ephemeral conversation with a fixed address. Never follow a redirect with the person's
// words or their key, even for a server on this Mac.
final class AskStream: NSObject, URLSessionDataDelegate {
    private var session: URLSession?
    private var count = 0, limit = 0
    private let tell: (JSONObject) -> Void
    private lazy var text = AskText { [weak self] in self?.tell(["piece": $0]) }

    init(_ tell: @escaping (JSONObject) -> Void) { self.tell = tell }

    func start(_ request: URLRequest, configuration: URLSessionConfiguration = .ephemeral, limit: Int = 8 * 1024 * 1024) {
        self.limit = limit
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.urlCredentialStorage = nil
        configuration.urlCache = nil
        configuration.timeoutIntervalForResource = request.httpMethod == "GET" ? request.timeoutInterval : 600
        session = URLSession(configuration: configuration, delegate: self, delegateQueue: .main)
        session?.dataTask(with: request).resume()
    }

    func cancel() {
        session?.invalidateAndCancel()
        session = nil
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        guard self.session === session else { return completionHandler(.cancel) }
        tell(["status": (response as? HTTPURLResponse)?.statusCode ?? 0])
        completionHandler(.allow)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        guard self.session === session else { return }
        count += data.count
        if count > limit { dataTask.cancel() }
        else { text.append(data) }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard self.session === session else { return }
        cancel()
        text.flush(last: true)
        tell(error == nil ? ["done": true] : ["failed": "network"])
    }
}
