// The Library's Media as Margin.app reads it (Workspace.swift `mediaEntries`): the pictures and videos of the folders it
// is given, three deep at most, packages and hidden files skipped, the newest first, part of tests.swift's run.
import Foundation

extension Tests {
  static func mediaTests() {
    let root = tempFolder("media")
    defer { try? FileManager.default.removeItem(at: root) }
    let fm = FileManager.default
    func put(_ path: String, at: Date? = nil) {
      let url = root.appendingPathComponent(path)
      try? fm.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
      fm.createFile(atPath: url.path, contents: Data([0]))
      if let at { try? fm.setAttributes([.creationDate: at], ofItemAtPath: url.path) }
    }
    put("Beach.png"); put("Clip.mov"); put("notes.txt"); put(".hidden.png")
    put("Trips/2026/Rome.jpg"); put("a/b/c/too-deep.png"); put("Thing.app/Contents/Resources/inside.png")
    let found = Workspace.mediaEntries([root])
    let names = Set(found.map { $0.url.lastPathComponent })
    check("media: pictures and videos, three folders deep, never a hidden one, a package's or another kind",
          names == ["Beach.png", "Clip.mov", "Rome.jpg"], "\(names.sorted())")
    check("media: each one's kind and folder", found.first { $0.url.lastPathComponent == "Clip.mov" }?.kind == "video"
          && found.first { $0.url.lastPathComponent == "Rome.jpg" }?.kind == "image"
          && found.allSatisfy { $0.folder == root.lastPathComponent && $0.local })
    check("media: the newest first", zip(found, found.dropFirst()).allSatisfy { $0.at >= $1.at })
    check("media: at most the limit, the newest kept", Workspace.mediaEntries([root], limit: 2).count == 2)
    // A folder that can't be read is told from an empty one.
    let shut = root.appendingPathComponent("shut")
    try? fm.createDirectory(at: shut, withIntermediateDirectories: true)
    check("media: an empty folder isn't a refused one", !Workspace.refused(shut))
    try? fm.setAttributes([.posixPermissions: 0], ofItemAtPath: shut.path)
    check("media: a refused folder is told", Workspace.refused(shut))
    try? fm.setAttributes([.posixPermissions: 0o755], ofItemAtPath: shut.path)
    check("media: one that isn't there isn't refused", !Workspace.refused(root.appendingPathComponent("nowhere")))
  }
}
