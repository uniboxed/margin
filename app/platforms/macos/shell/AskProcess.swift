// The program a turn talks to, or one short call (version, sign-in, Get). The core gives its whole
// environment. Inheriting the app's would let a key take precedence over the person's plan.
import Foundation

// A message can end without a newline, and a read can end in the middle of a letter.
final class AskText {
    private var bytes = Data()
    private var pending: DispatchWorkItem?
    private let tell: (String) -> Void

    init(_ tell: @escaping (String) -> Void) { self.tell = tell }

    func append(_ data: Data) {
        bytes.append(data)
        if bytes.count >= 256 * 1024 { return flush() }
        guard pending == nil else { return }
        let work = DispatchWorkItem { [weak self] in self?.flush() }
        pending = work
        DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(50), execute: work)
    }

    func flush(last: Bool = false) {
        pending?.cancel()
        pending = nil
        var n = bytes.count
        if !last {
            // Leave only an unfinished UTF-8 sequence, never a bad byte in front of a good one.
            for (offset, byte) in bytes.suffix(3).reversed().enumerated() {
                if byte & 0xc0 == 0x80 { continue }
                let size = byte >= 0xf0 ? 4 : byte >= 0xe0 ? 3 : byte >= 0xc2 ? 2 : 1
                if size > offset + 1 { n -= offset + 1 }
                break
            }
        }
        guard n > 0 else { return }
        let text = String(decoding: bytes.prefix(n), as: UTF8.self)
        bytes.removeFirst(n)
        tell(text)
    }
}

final class AskProcess {
    private var pid: pid_t = 0
    private let input = Pipe(), output = Pipe(), errors = Pipe()
    private var readers: [DispatchSourceRead] = []
    private var writer: DispatchSourceWrite?
    private var queued = Data(), said = Data()
    private let text: AskText
    private let ended: (Int, String) -> Void

    init?(program: String, args: [String], env: [String: String], dir: String, signIn: Bool = false,
          printed: @escaping (String) -> Void, ended: @escaping (Int, String) -> Void) {
        self.ended = ended
        text = AskText(printed)
        guard program.hasPrefix("/"), dir.hasPrefix("/") else { return nil }
        let stdin = input.fileHandleForReading, stdout = output.fileHandleForWriting, stderr = errors.fileHandleForWriting
        var actions: posix_spawn_file_actions_t?, attr: posix_spawnattr_t?
        guard posix_spawn_file_actions_init(&actions) == 0 else { return nil }
        defer { posix_spawn_file_actions_destroy(&actions) }
        guard posix_spawnattr_init(&attr) == 0 else { return nil }
        defer { posix_spawnattr_destroy(&attr) }
        let changed: Int32
        if #available(macOS 26.0, *) { changed = posix_spawn_file_actions_addchdir(&actions, dir) }
        else { changed = posix_spawn_file_actions_addchdir_np(&actions, dir) }
        // Make its group before the first instruction runs. No race with a child starting or the program exiting.
        guard posix_spawnattr_setflags(&attr, Int16(POSIX_SPAWN_SETPGROUP | POSIX_SPAWN_CLOEXEC_DEFAULT)) == 0,
              posix_spawnattr_setpgroup(&attr, 0) == 0,
              changed == 0,
              posix_spawn_file_actions_adddup2(&actions, stdin.fileDescriptor, STDIN_FILENO) == 0,
              posix_spawn_file_actions_adddup2(&actions, stdout.fileDescriptor, STDOUT_FILENO) == 0,
              // A sign-in prompt can come on either pipe, while a chat's errors must stay out of its messages.
              posix_spawn_file_actions_adddup2(&actions, (signIn ? stdout : stderr).fileDescriptor, STDERR_FILENO) == 0 else { return nil }
        var argv = ([program] + args).map { strdup($0) } + [nil]
        var envp = env.map { strdup("\($0.key)=\($0.value)") } + [nil]
        defer { for s in argv + envp { free(s) } }
        let send = input.fileHandleForWriting.fileDescriptor
        guard fcntl(send, F_SETNOSIGPIPE, 1) == 0 else { return nil }
        for fd in [send, output.fileHandleForReading.fileDescriptor, errors.fileHandleForReading.fileDescriptor] {
            guard fcntl(fd, F_SETFL, fcntl(fd, F_GETFL) | O_NONBLOCK) == 0 else { return nil }
        }
        guard posix_spawn(&pid, program, &actions, &attr, &argv, &envp) == 0 else { return nil }
        try? stdin.close()
        try? stdout.close()
        try? stderr.close()
        listen(output, error: false)
        listen(errors, error: true)

        // Leave its pid reserved until the whole group is gone, even if the parent went first.
        DispatchQueue.global(qos: .utility).async { [self, child = pid] in
            var info = siginfo_t()
            while waitid(P_PID, id_t(child), &info, WEXITED | WNOWAIT) < 0 && errno == EINTR {}
            DispatchQueue.main.async { self.finished() }
        }
    }

    private func listen(_ pipe: Pipe, error: Bool) {
        let source = DispatchSource.makeReadSource(fileDescriptor: pipe.fileHandleForReading.fileDescriptor, queue: .main)
        source.setEventHandler { [weak self] in
            MainActor.assumeIsolated { self?.readable(pipe, error: error, last: false) }
        }
        readers.append(source)
        source.resume()
    }

    private func readable(_ pipe: Pipe, error: Bool, last: Bool) {
        var buffer = [UInt8](repeating: 0, count: 32 * 1024)
        repeat {
            let n = Darwin.read(pipe.fileHandleForReading.fileDescriptor, &buffer, buffer.count)
            if n < 0 && errno == EINTR { continue }
            if n <= 0 {
                if n == 0 || errno != EAGAIN { readers[error ? 1 : 0].cancel() }
                return
            }
            if error {
                said.append(buffer, count: n)
                if said.count > 8192 { said.removeFirst(said.count - 8192) }
            } else {
                text.append(Data(buffer.prefix(n)))
            }
        } while last
    }

    func write(_ string: String) {
        guard pid > 0 else { return }
        queued.append(contentsOf: string.utf8)
        guard writer == nil else { return }
        let fd = input.fileHandleForWriting.fileDescriptor
        let source = DispatchSource.makeWriteSource(fileDescriptor: fd, queue: .main)
        source.setEventHandler { [weak self] in MainActor.assumeIsolated { self?.send(fd) } }
        writer = source
        source.resume()
    }

    private func send(_ fd: Int32) {
        while !queued.isEmpty {
            let n = queued.withUnsafeBytes { Darwin.write(fd, $0.baseAddress, $0.count) }
            if n > 0 { queued.removeFirst(n); continue }
            if n < 0 && (errno == EAGAIN || errno == EINTR) { return }
            queued.removeAll()
        }
        writer?.cancel()
        writer = nil
    }

    // The program's own Stop and the five seconds it gets to honour that are the core's.
    func end() {
        if pid > 0 { kill(-pid, SIGKILL) }
    }

    private func finished() {
        end()
        var status: Int32 = 0
        while waitpid(pid, &status, 0) < 0 && errno == EINTR {}
        pid = 0
        writer?.cancel()
        for source in readers { source.cancel() }
        readable(output, error: false, last: true)
        readable(errors, error: true, last: true)
        text.flush(last: true)
        ended(status & 0x7f == 0 ? Int(status >> 8) & 255 : -1, String(decoding: said, as: UTF8.self))
    }
}
