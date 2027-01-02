// One socket per request from the step connector. Only the core may say which steps exist,
// when a pass is good, or what a press does. An argument can never become a page message.
import Foundation

final class AskSteps {
    private let hub: RelayHub
    private var waiting: [UInt64: Data] = [:]
    private var sent = Set<UInt64>()
    private var program: Int?

    init(hub: RelayHub = RelayHub(path: (RelayHub.defaultPath as NSString).deletingLastPathComponent + "/steps.sock")) {
        self.hub = hub
    }

    func start(_ id: Int, tell: @escaping (JSONObject) -> Void) {
        stop()
        program = id
        hub.onBytes = { [weak self] id, data in
            guard let self, !sent.contains(id) else { return }
            waiting[id, default: Data()].append(data)
            guard let bytes = waiting[id], bytes.count <= 512 * 1024 else { return hub.end(id) }
            guard let n = bytes.firstIndex(of: 10) else { return }
            guard let event = Self.request(id, bytes.prefix(upTo: n)) else { return hub.end(id) }
            sent.insert(id)
            waiting[id] = nil
            tell(event)
        }
        hub.onGone = { [weak self] id in
            self?.waiting[id] = nil
            self?.sent.remove(id)
        }
        hub.start()
    }

    static func request(_ id: UInt64, _ data: Data) -> JSONObject? {
        guard let message = try? JSONSerialization.jsonObject(with: data) as? JSONObject,
              let pass = message["pass"] as? String, pass.utf8.count == 24 else { return nil }
        if message["list"] as? Bool == true { return ["tool": id, "pass": pass, "list": true] }
        guard let name = message["name"] as? String, let args = message["args"] as? JSONObject else { return nil }
        return ["tool": id, "pass": pass, "name": name, "args": args]
    }

    func answer(_ out: JSONObject) {
        guard let id = (out["tool"] as? NSNumber)?.uint64Value, sent.contains(id),
              let json = jsonString(out) else { return }
        hub.write(id, Data((json + "\n").utf8))
    }

    func stop(_ id: Int? = nil) {
        guard let program, id == nil || id == program else { return }
        self.program = nil
        hub.stop()
        waiting.removeAll()
        sent.removeAll()
    }
}
