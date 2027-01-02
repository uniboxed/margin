// A download as the folder says it (Downloads.swift `DownloadsSeen`), each browser's own way of writing one, and the
// folder's own reading in a temporary folder: part of tests.swift's run.
import Foundation

private func spin(until test: () -> Bool, for seconds: TimeInterval = 5) -> Bool {
  let end = Date().addingTimeInterval(seconds)
  while !test() { if Date() > end { return false }; RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
  return true
}

extension Tests {
  static func downloadsTests() {
    typealias E = DownloadsSeen.Entry
    // What a run of listings says, each change in a word.
    func said(_ listings: [[E]]) -> [String] {
      var seen = DownloadsSeen(), n = 0
      return listings.flatMap { seen.take($0) { n += 1; return "\(n)" } }.map {
        switch $0 {
        case .started(let i): return "started \(i.name)"
        case .moved(let i): return "\(i.name) \(i.size)"
        case .finished(let i): return "finished \(i.name)"
        case .gone(let i): return "gone \(i.name)"
        }
      }
    }
    let old = E(name: "Old.pdf", size: 9)
    check("downloads: what's there at the first look isn't one, a paused one's file neither",
          said([[old, E(name: "Paused.zip.download", size: 5, folder: true)], [old, E(name: "Paused.zip.download", size: 5, folder: true)]]) == [])
    var got = said([[old], [old, E(name: "Report.pdf.download", size: 10, folder: true)], [old, E(name: "Report.pdf.download", size: 40, folder: true)], [old, E(name: "Report.pdf", size: 50)]])
    check("downloads: Safari's", got == ["started Report.pdf", "Report.pdf 40", "finished Report.pdf"], "\(got)")
    got = said([[], [E(name: "Photos.zip.download", size: 10, folder: true)], [E(name: "Photos", folder: true, fromBrowser: true)]])
    check("downloads: Safari's archive, opened by it", got == ["started Photos.zip", "finished Photos"], "\(got)")
    got = said([[], [E(name: "Report.pdf.download", size: 10, folder: true)], [E(name: "Report.pdf.download", size: 50, folder: true), E(name: "Report.pdf", size: 50, fromBrowser: true)], [E(name: "Report.pdf", size: 50, fromBrowser: true)]])
    check("downloads: both files there for a moment: one download", got == ["started Report.pdf", "Report.pdf 50", "finished Report.pdf"], "\(got)")
    got = said([[], [E(name: "Unconfirmed 482913.crdownload", size: 1)], [E(name: "Report (1).pdf.crdownload", size: 8)], [E(name: "Report (1).pdf", size: 9)]])
    check("downloads: Chrome's, named once it knows", got == ["started ", "Report (1).pdf 8", "finished Report (1).pdf"], "\(got)")
    let place = E(name: "Report.pdf", size: 0)
    got = said([[], [place, E(name: "Report.k3Jd_x9-.pdf.part", size: 4)], [E(name: "Report.pdf", size: 30)]])
    check("downloads: Firefox's, its empty file kept for it", got == ["started Report.pdf", "finished Report.pdf"], "\(got)")
    got = said([[], [place, E(name: "Report.k3Jd_x9-.pdf.part", size: 4)], []])
    check("downloads: one cancelled", got == ["started Report.pdf", "gone Report.pdf"], "\(got)")
    got = said([[old], [old, E(name: "Tiny.pdf", size: 3, fromBrowser: true), E(name: "Saved.txt", size: 3)]])
    check("downloads: one over before a look, by its browser's mark; another app's file is none", got == ["finished Tiny.pdf"], "\(got)")
    check("downloads: a version's number in a name isn't Firefox's mark", DownloadsSeen.final("app-1.2.3.dmg.part") == "app-1.2.3.dmg")

    // The folder itself: kept from start to start, told as files come, refused or gone said so.
    let root = tempFolder("downloads"), suite = "margin-tests-downloads-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suite)!
    defer { try? FileManager.default.removeItem(at: root); defaults.removePersistentDomain(forName: suite) }
    let fm = FileManager.default
    fm.createFile(atPath: root.appendingPathComponent("Old.pdf").path, contents: Data(count: 1200))
    let options = Downloads.Options(defaults: defaults, standard: root, progress: false, tick: 0.02)
    let downloads = Downloads(options: options)
    func ask(_ p: JSONObject, _ d: Downloads? = nil) -> JSONObject {
      var answer: JSONObject?
      Task { answer = await (d ?? downloads).request(p) }
      _ = spin(until: { answer != nil })
      return answer ?? [:]
    }
    func rows(_ a: JSONObject) -> [JSONObject] { a["rows"] as? [JSONObject] ?? [] }
    check("downloads: nothing read before a yes", ask([:])["allowed"] as? Bool == false && defaults.string(forKey: Downloads.folderKey) == nil)
    check("downloads: a link pressed: offered once", downloads.asked() && !downloads.asked())
    let first = ask(["allow": true])
    check("downloads: their own folder's files", first["allowed"] as? Bool == true && rows(first).map { $0["title"] as? String } == ["Old.pdf"] && rows(first).first?["size"] as? Int == 1200, "\(first)")
    check("downloads: a file's id is the same at every reading, and never a path", rows(ask([:])).first?["id"] as? String == rows(first).first?["id"] as? String && !"\(first)".contains(root.path))
    let again = Downloads(options: options)
    check("downloads: the folder kept for the next start", again.folder?.path == root.path && rows(ask([:], again)).count == 1)
    again.stop()

    var told: [String] = []
    downloads.tell = { m in if let i = m["item"] as? JSONObject { told.append("\(i["state"] ?? "") \(i["title"] ?? "")") } }
    let part = root.appendingPathComponent("New.zip.crdownload"), whole = root.appendingPathComponent("New.zip")
    fm.createFile(atPath: part.path, contents: Data(count: 10))
    check("downloads: one coming is told", spin(until: { told.contains("running New.zip") }), "\(told)")
    try? fm.moveItem(at: part, to: whole)
    check("downloads: and its end", spin(until: { told.contains("done New.zip") }), "\(told)")
    told = []
    downloads.inFront = { false }
    let aside = Downloads(options: options) // (no link pressed in it: `asked`)
    aside.inFront = { false }
    aside.tell = downloads.tell
    downloads.stop()
    aside.start()
    _ = spin(until: { rows(ask([:], aside)).count == 2 })
    fm.createFile(atPath: root.appendingPathComponent("Other.zip.crdownload").path, contents: Data(count: 10))
    _ = spin(until: { false }, for: 0.4)
    check("downloads: one that isn't Margin's isn't told", told.isEmpty, "\(told)")
    aside.stop()
    // A private page open: nothing told, not even of one that came before it; the names of what came meanwhile kept from Ask.
    do {
      told = []
      let secret = Downloads(options: options)
      var open = false
      secret.privateOpen = { open }
      secret.tell = downloads.tell
      secret.start()
      func names() -> [String] { secret.askRows.compactMap { $0["name"] }.sorted() }
      _ = ask([:], secret)
      _ = spin(until: { false }, for: 0.2)
      let mine = root.appendingPathComponent("Mine.zip.crdownload"), hers = root.appendingPathComponent("Hers.pdf.crdownload"), slow = root.appendingPathComponent("Slow.iso.crdownload")
      fm.createFile(atPath: mine.path, contents: Data(count: 10))
      check("downloads: private: one that came before is told", spin(until: { told.contains("running Mine.zip") }), "\(told)")
      open = true
      _ = spin(until: { false }, for: 0.1)
      told = []
      fm.createFile(atPath: hers.path, contents: Data(count: 10))
      fm.createFile(atPath: slow.path, contents: Data(count: 10))
      _ = secret.asked() // (a link pressed in a normal page a moment ago: silent all the same)
      _ = spin(until: { false }, for: 0.2)
      try? fm.moveItem(at: hers, to: root.appendingPathComponent("Hers.pdf"))
      try? fm.moveItem(at: mine, to: root.appendingPathComponent("Mine.zip"))
      _ = spin(until: { false }, for: 0.3)
      check("downloads: private: nothing told while a private page is open", told.isEmpty, "\(told)")
      open = false
      check("downloads: private: ...the end of the one from before said once it's closed, never the private one's", spin(until: { told.contains("done Mine.zip") }) && !told.contains { $0.contains("Hers") || $0.contains("Slow") }, "\(told)")
      try? fm.moveItem(at: slow, to: root.appendingPathComponent("Slow.iso"))
      _ = spin(until: { false }, for: 0.3)
      let listed = rows(ask([:], secret)).compactMap { $0["title"] as? String }
      check("downloads: private: ...the files are the person's, in the Library's list", ["Hers.pdf", "Slow.iso"].allSatisfy(listed.contains), "\(listed)")
      check("downloads: private: ...and their names never what Ask is told, one that ended after it closed too", names().contains("Old.pdf") && !names().contains { $0.contains("Hers") || $0.contains("Slow") } && !told.contains { $0.contains("Slow") }, "\(names()) \(told)")
      check("downloads: private: ...nor written down", !"\(defaults.dictionaryRepresentation())".contains("Hers"))
      // (So a Margin started again knows them as any other file of that folder: PRIVACY.md says it.)
      let again = Downloads(options: options)
      again.start()
      _ = ask([:], again)
      _ = spin(until: { false }, for: 0.2)
      check("downloads: private: ...a Margin started again doesn't know them from the others", again.askRows.contains { $0["name"] == "Hers.pdf" })
      again.stop()
      fm.createFile(atPath: root.appendingPathComponent("After.zip.crdownload").path, contents: Data(count: 10))
      check("downloads: private: one that comes after is told again", spin(until: { told.contains("running After.zip") }), "\(told)")
      secret.stop()
      try? fm.removeItem(at: root.appendingPathComponent("After.zip.crdownload"))
    }
    // Its folder renamed while one comes, another made in its place: that one gone, and the new folder watched.
    told = []
    downloads.inFront = { true }
    _ = ask([:])
    let moved = root.deletingLastPathComponent().appendingPathComponent(root.lastPathComponent + "-moved")
    defer { try? fm.removeItem(at: moved) }
    _ = spin(until: { false }, for: 0.2) // (its first look: what's there already isn't one)
    fm.createFile(atPath: root.appendingPathComponent("Late.zip.crdownload").path, contents: Data(count: 10))
    check("downloads: one coming before its folder is renamed", spin(until: { told.contains("running Late.zip") }), "\(told)")
    try? fm.moveItem(at: root, to: moved)
    check("downloads: a renamed folder's coming one is over", spin(until: { told.last == "gone Late.zip" }), "\(told)")
    try? fm.createDirectory(at: root, withIntermediateDirectories: true)
    _ = ask([:])
    _ = spin(until: { false }, for: 0.2)
    fm.createFile(atPath: root.appendingPathComponent("Fresh.zip.crdownload").path, contents: Data(count: 10))
    check("downloads: the folder made again is watched", spin(until: { told.contains("running Fresh.zip") }), "\(told)")
    try? fm.removeItem(at: root)
    check("downloads: a folder that went is said", ask([:])["error"] as? String == "missing")
    check("downloads: Stop Showing", ask(["forget": true])["allowed"] as? Bool == false && defaults.string(forKey: Downloads.folderKey) == nil)
  }
}
