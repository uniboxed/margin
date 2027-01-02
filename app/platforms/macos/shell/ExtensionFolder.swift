// A browser keeps the path it was given. Exchange complete folders at that path, never
// rewrite a live worker or leave a mixture of files after an interrupted update.
import Foundation
import Darwin

enum ExtensionFolder {
    static let package = Bundle.main.resourceURL?.appendingPathComponent("Browser")
    static var signedFile: URL? {
        guard let file = package?.appendingPathComponent("Margin.xpi"),
              FileManager.default.isReadableFile(atPath: file.path) else { return nil }
        return file
    }

    struct Copy {
        let url: URL
        let build: Int
    }
    static let current: Copy? = {
        guard let source = package?.appendingPathComponent("Margin"),
              let root = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else { return nil }
        return install(source: source, into: root.appendingPathComponent("Margin/Extension"))
    }()

    static func install(source: URL, into directory: URL) -> Copy? {
        let files = FileManager.default
        func number(_ url: URL) -> Int? {
            guard let value = try? String(contentsOf: url.appendingPathComponent("margin-build.txt"), encoding: .utf8),
                  files.isReadableFile(atPath: url.appendingPathComponent("manifest.json").path),
                  files.isReadableFile(atPath: url.appendingPathComponent("background.bundle.js").path) else { return nil }
            return Int(value.trimmingCharacters(in: .whitespacesAndNewlines))
        }
        let target = directory.appendingPathComponent("Margin")
        guard let next = number(source), next > 0 else { return nil }
        let previous = number(target)
        if let previous, previous >= next { return Copy(url: target, build: previous) }
        let pending = directory.appendingPathComponent(UUID().uuidString)
        do {
            try files.createDirectory(at: directory, withIntermediateDirectories: true)
            defer { try? files.removeItem(at: pending) }
            try files.copyItem(at: source, to: pending)
            if files.fileExists(atPath: target.path) {
                guard previous != nil, renameatx_np(AT_FDCWD, pending.path, AT_FDCWD, target.path, UInt32(RENAME_SWAP)) == 0
                else { return previous.map { Copy(url: target, build: $0) } }
            } else {
                try files.moveItem(at: pending, to: target)
            }
            return Copy(url: target, build: next)
        } catch {
            return previous.map { Copy(url: target, build: $0) }
        }
    }
}
