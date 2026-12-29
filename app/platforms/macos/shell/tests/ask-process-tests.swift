// A stand-in behind two pipes. Nothing here looks for an AI or needs an account.
import Foundation

func askProcessTests() {
    func until(_ condition: () -> Bool) -> Bool {
        let limit = Date().addingTimeInterval(6)
        while !condition() && Date() < limit { RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
        return condition()
    }
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("ask-\(UUID().uuidString)/Margin")
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: dir.deletingLastPathComponent()) }
    var printed = "", said = "", code: Int?
    func run(_ script: String) -> AskProcess? {
        printed = ""
        said = ""
        code = nil
        return AskProcess(program: "/bin/sh", args: ["-c", script], env: ["MARK": "test"], dir: dir.path,
                          printed: { printed += $0 }, ended: { code = $0; said = $1 })
    }

    var parts: [String] = []
    let text = AskText { parts.append($0) }
    for byte in "aü文🪟".utf8 { text.append(Data([byte])); text.flush() }
    check("Ask: a letter split at every byte comes whole", parts == ["a", "ü", "文", "🪟"])

    let slow = run(#"""
        test "$MARK" = test && test -z "$HOME" && test "${PWD##*/}" = Margin || exit 4
        printf 'first\360\237'
        read more
        printf '\252\237%s' "$more"
        exit 7
        """#)
    check("Ask: its own surroundings, a slow answer arrives without a newline", until { printed == "first" })
    slow?.write("last\n")
    check("Ask: the rest arrives whole before its exit", until { code != nil } && printed == "first🪟last" && code == 7, printed)

    let noisy = run(#"""
        /usr/bin/yes noise | /usr/bin/head -c 500000 >&2
        printf 'the end' >&2
        printf done
        """#)
    check("Ask: noisy errors never fill a pipe, only the tail comes back",
          until { code != nil } && code == 0 && said.count == 8192 && said.hasSuffix("the end") && printed == "done")
    noisy?.end()

    let silent = run("trap '' TERM; printf ready; exec /bin/sleep 600")
    check("Ask: a silent program started", until { printed == "ready" })
    silent?.write(String(repeating: "x", count: 1_000_000))
    silent?.end()
    check("Ask: even a full input pipe doesn't hold Stop up", until { code == -1 })

    let parent = run("trap '' TERM; /bin/sleep 600 & printf %d $!; wait")
    check("Ask: the program started a child", until { Int32(printed) != nil })
    parent?.end()
    check("Ask: Stop ends even a child ignoring termination", until { code == -1 } && until {
        guard let child = Int32(printed), child > 1 else { return false }
        return kill(child, 0) < 0 && errno == ESRCH
    })
}
