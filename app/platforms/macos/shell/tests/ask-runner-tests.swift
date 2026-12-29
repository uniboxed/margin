import Foundation

// A streaming reply without a network, a key or a running server.
private nonisolated final class AskReply: URLProtocol, @unchecked Sendable {
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        guard let url = request.url, let reply = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil) else { return }
        client?.urlProtocol(self, didReceive: reply, cacheStoragePolicy: .notAllowed)
        if url.host == "example.invalid", url.path == "/v1/models" {
            let ok = request.httpMethod == "GET" && request.httpBody == nil && url.query == "pageToken=next" &&
                request.value(forHTTPHeaderField: "Authorization") == "Bearer sample" && request.timeoutInterval == 180
            client?.urlProtocol(self, didLoad: Data((ok ? "list" : "bad request").utf8))
        } else if url.host == "127.0.0.1" {
            let ok = request.httpMethod == "GET" && url.port == 1234 && url.path == "/v1/models" && request.httpBody == nil
            client?.urlProtocol(self, didLoad: Data((ok ? #"{"data":[{"id":"example:small"}]}"# : "{}").utf8))
        } else {
            for byte in "data: 🪟\n\n".utf8 { client?.urlProtocol(self, didLoad: Data([byte])) }
        }
        client?.urlProtocolDidFinishLoading(self)
    }
    override func stopLoading() {}
}

func askRunnerTests() {
    func until(_ condition: () -> Bool) -> Bool {
        let limit = Date().addingTimeInterval(6)
        while !condition() && Date() < limit { RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
        return condition()
    }
    var heard: [JSONObject] = []
    let runner = AskRunner()
    defer { runner.stop() }
    runner.tell = { heard.append($0) }
    runner.take(["timer": "quiet", "in": 1])
    runner.take(["timer": "quiet", "in": 0])
    runner.take(["timer": "turn", "in": 1])
    runner.take(["timer": "turn", "in": 3])
    check("Ask: replacing a timer or ending it leaves one wake", until { heard.last?["timer"] as? String == "turn" } && heard.count == 1)
    runner.take(["start": 1, "program": "untrusted", "dir": "/", "args": [String](), "env": [String: String]()])
    check("Ask: a relative program is never looked up on the shell's path", heard.last?["ended"] as? Int == 1 && heard.last?["code"] as? Int == -1)

    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("ask-\(UUID().uuidString)")
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: folder) }
    heard = []
    runner.take(["start": 2, "program": "/bin/sh", "args": ["-c", "read a; read b; printf '%s:%s' \"$a\" \"$b\""],
                 "env": ["TERM": "dumb"], "dir": folder.path])
    runner.take(["write": 2, "line": "one"])
    runner.take(["write": 2, "text": "tw"])
    runner.take(["write": 2, "text": "o\n"])
    check("Ask: a line has one newline, framed messages none added",
          until { heard.last?["ended"] as? Int == 2 } && heard.compactMap { $0["text"] as? String }.joined() == "one:two")

    heard = []
    runner.take(["start": 7, "program": "/bin/sh", "args": ["-c", "printf 'sign in here' >&2; read done"],
                 "env": ["TERM": "dumb"], "dir": folder.path, "signIn": true])
    check("Ask: a sign-in prompt on the error pipe arrives while the program waits",
          until { heard.last?["text"] as? String == "sign in here" })
    runner.take(["end": 7])
    check("Ask: even an explicit Stop reports the final exit for cleanup", until { heard.last?["ended"] as? Int == 7 })

    heard = []
    runner.askMac = { ["text": $0["prompt"] ?? ""] }
    runner.take(["apple": 3, "ask": ["prompt": "an answer"]])
    runner.take(["drop": 3])
    runner.take(["apple": 4, "ask": ["prompt": "another answer"]])
    check("Ask: a dropped answer from the Mac never arrives",
          until { heard.last?["apple"] as? Int == 4 } && heard.count == 1 && heard[0]["answer"] as? String == "another answer")

    var asked = 0
    runner.readKey = { _ in asked += 1; return nil }
    let request: JSONObject = ["method": "POST", "headers": [String: String](), "body": "", "url": "https://example.invalid/"]
    runner.take(["http": 5, "request": ["request": request, "key": "missing", "authHeader": "Authorization"] as JSONObject])
    check("Ask: the key is asked for here alone, a missing one stops the request", asked == 1 && heard.last?["failed"] as? String == "no-key")
    let local = request.merging(["url": "http://127.0.0.1/"]) { _, new in new }
    runner.take(["http": 6, "request": ["request": local, "key": "anything", "authHeader": "Authorization"] as JSONObject])
    check("Ask: never even read a key for a local server", asked == 1 && heard.last?["http"] as? Int == 6 && heard.last?["failed"] as? String == "no-key")

    heard = []
    let stream = AskStream { heard.append($0) }
    let config = URLSessionConfiguration.ephemeral
    config.protocolClasses = [AskReply.self]
    stream.start(URLRequest(url: URL(string: "https://example.invalid/")!), configuration: config)
    check("Ask: the status before the words and the last words before done",
          until { heard.last?["done"] as? Bool == true } && heard.first?["status"] as? Int == 200 &&
          heard.compactMap { $0["piece"] as? String }.joined() == "data: 🪟\n\n")

    heard = []
    runner.findLocal([11434, 1234], configuration: config)
    check("Ask: a model list at the second address, without a question or key",
          until { heard.last?["local"] as? Int == 1234 } && heard.last?["models"] as? [String] == ["example:small"] && asked == 1)
    runner.findLocal([80], configuration: config)
    check("Ask: never look on other ports", heard.last?["local"] as? Int == 0)

    heard = []
    let list: JSONObject = ["method": "GET", "url": "https://example.invalid/v1/models?pageToken=next", "headers": [String: String](), "body": ""]
    runner.readKey = { _ in asked += 1; return "sample" }
    runner.send(8, ["request": list, "key": "test", "authHeader": "Authorization", "authPrefix": "Bearer ", "timeout": 180], configuration: config)
    check("Ask: a model list with its page token and header but no question",
          until { heard.last?["done"] as? Bool == true } && heard.last?["http"] as? Int == 8 && asked == 2 &&
          heard.compactMap { $0["piece"] as? String }.joined() == "list")
    for change in [["url": "https://example.invalid/v1/else"], ["body": "eA=="]] {
        runner.send(9, ["request": list.merging(change) { _, after in after }, "key": "test", "authHeader": "Authorization"], configuration: config)
        check("Ask: a GET can only ask for a model list and carry no body", heard.last?["failed"] as? String == "request" && asked == 2)
    }

    let forged = Data(#"{"pass":"012345678901234567890123","name":"open","args":{},"page":"ai.setup","tool":4}"#.utf8)
    let call = AskSteps.request(8, forged)
    check("Ask: the connector can't give orders as a page or choose whose reply it gets",
          call?["page"] == nil && call?["name"] as? String == "open" && call?["tool"] as? UInt64 == 8)
}
