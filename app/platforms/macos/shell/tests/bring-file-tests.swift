// No browser folder, installed application, live link, window or system permission.
import Foundation
import SQLite3

func bringFileTests() {
    for (major, minor, expected) in [(26, 0, "Accessibility"), (27, 0, "Device Control and Data Access"),
                                    (27, 2, "Device Control and Data Access"), (27, 3, "System & App Protection Override"),
                                    (28, 0, "System & App Protection Override")] {
        let version = OperatingSystemVersion(majorVersion: major, minorVersion: minor, patchVersion: 0)
        check("Set Up uses the name of this version’s page", SystemSettings.name(for: version) == expected)
    }
    let fm = FileManager.default
    // Foundation can shorten /private/var to /var, a link the reader rightly refuses.
    guard let path = realpath(fm.temporaryDirectory.path, nil) else {
        check("The temporary folder has a physical path", false)
        return
    }
    defer { free(path) }
    let temp = URL(fileURLWithPath: String(cString: path), isDirectory: true).appendingPathComponent(UUID().uuidString)
    defer { try? fm.removeItem(at: temp) }
    do {
        let root = temp.appendingPathComponent("Example")
        let inside = root.appendingPathComponent("Profile")
        try fm.createDirectory(at: inside, withIntermediateDirectories: true)
        let html = temp.appendingPathComponent("Saved.html")
        let body = """
        <!DOCTYPE NETSCAPE-Bookmark-file-1>
        <DL><DT><H3 PERSONAL_TOOLBAR_FOLDER="true">Bar</H3>
        <DL><DT><A HREF="https://only.invalid/" ICON="data:image/png;base64,iVBORw0KGgo=">Test</A></DL></DL>
        """
        try Data(body.utf8).write(to: html)
        try fm.createSymbolicLink(at: root.appendingPathComponent("linked"), withDestinationURL: temp)
        try fm.createSymbolicLink(at: inside.appendingPathComponent("Bookmarks"), withDestinationURL: html)
        let reader = BringFiles(root: root, source: [:])
        let paths = try reader.paths("*/Bookmarks")
        check("Bring lists only matching paths, never follows a link", paths.contains("Profile/Bookmarks"))
        let direct = try reader.file("Profile/Bookmarks"), parent = try reader.file("linked/Saved.html")
        check("Bring rejects links in the file or any parent", direct == nil && parent == nil)
        let picked = BringFiles(root: html, source: [:], html: true)
        let plan = try picked.read("file")
        check("Bring reads a picked bookmarks file and its picture", plan.why == nil && plan.embedded["https://only.invalid/"] == "iVBORw0KGgo=")
        check("No picture for an address not brought", picked.pictures(["https://other.invalid/"], embedded: plan.embedded).isEmpty)

        // Through the app's bridge, with a new library and an actual (made-up) file.
        let data = temp.appendingPathComponent("Data")
        let library = Library.open(dataRoot: data, background: false)
        let waiting = library.bring("begin", ["background": true, "app": "1"])
        check("A login gets no welcome tab", waiting["is"] as? String == "waiting" && library.items().isEmpty)
        let first = library.bring("begin", ["background": false, "app": "1"])
        check("A later start by hand opens Set Up", first["is"] as? String == "open" &&
              first["asked"] as? Bool == false && library.items().first?.value["url"] as? String == "margin://start")
        let list = library.bring("catalog")
        check("Before a choice the app sends names and counts, never a plan", list["first"] as? Bool == true && library.liveValues("pins").isEmpty)
        let here = library.bring("finish", ["from": "file", "first": true, "opensIn": "safari"], reading: plan)
        guard let run = here["run"] as? String, here["step"] as? String == "here" else { throw BringIssue.broken }
        check("The picked file brings its one pin", library.liveValues("pins").count == 1)
        check("Only the brought address can supply a picture", library.bring("addresses", ["run": run])["urls"] as? [String] == ["https://only.invalid/"])
        library.bring("mark", ["action": "here", "from": "file"])
        check("The sidebar docks after bringing", library.settings()["sidebarPinnedOpen"] as? Bool == true)
        let later = Library.open(dataRoot: data, background: false)
        let undo = later.bring("import.undo", ["run": run])
        check("Take Out works after the reading and the app are gone", undo["step"] as? String == "undone" && later.liveValues("pins").isEmpty)
        check("No site pictures after Take Out", later.bring("addresses", ["run": run])["urls"] == nil)
        let plist = try PropertyListSerialization.data(fromPropertyList: ["Title": "Example", "ignored": Date()] as JSONObject, format: .binary, options: 0)
        let converted = try BringFiles.plist(plist)
        check("Unknown property list data stays out", same(object(converted), ["Title": "Example"]))
        let raw = inside.appendingPathComponent("Pictures")
        var db: OpaquePointer?
        guard sqlite3_open(raw.path, &db) == SQLITE_OK else { throw BringIssue.broken }
        let seed = """
        CREATE TABLE icon_mapping(page_url TEXT, icon_id INTEGER);
        CREATE TABLE favicon_bitmaps(icon_id INTEGER, image_data BLOB);
        INSERT INTO icon_mapping VALUES('https://only.invalid/seen',1),('https://only.invalid/exact',2),('https://another.invalid/',3);
        INSERT INTO favicon_bitmaps VALUES(1,X'89504E470D0A1A0A01'),(2,X'89504E470D0A1A0A02'),(3,X'89504E470D0A1A0A03');
        """
        let code = sqlite3_exec(db, seed, nil, nil, nil)
        sqlite3_close(db)
        guard code == SQLITE_OK else { throw BringIssue.broken }
        let before = Set((try? fm.contentsOfDirectory(atPath: BringFiles.temporary.path)) ?? [])
        let asked: Void? = try reader.database("Profile/Pictures") { copied in
            let site = "https://only.invalid"
            let exact = try BringFiles.picture(copied, gecko: false, url: site + "/exact", origin: site)
            let sameSite = try BringFiles.picture(copied, gecko: false, url: site + "/missing", origin: site)
            let absent = try BringFiles.picture(copied, gecko: false, url: "https://other.invalid/", origin: "https://other.invalid")
            check("Pictures only for the exact address, then its own site", exact?.last == 2 && sameSite?.last == 1 && absent == nil)
            check("The copied database is read only", sqlite3_db_readonly(copied, "main") == 1)
        }.map { $0.0 }
        check("A database is asked once it's there", asked != nil)
        do { _ = try reader.database("Profile/Pictures") { _ in throw BringIssue.stopped } }
        catch BringIssue.stopped {}
        let after = Set((try? fm.contentsOfDirectory(atPath: BringFiles.temporary.path)) ?? [])
        check("Temporary copies go after success and interruption", before == after)
        try bringEveryProfile(in: temp)
    } catch { check("Made-up files can be brought", false, "\(error)") }
}

// Profiles as they're found on a real Mac: one with bookmarks a running browser hasn't put into the file itself yet, one
// whose browser has quit, one that was never opened (an empty file) and one that isn't a database at all.
private func bringEveryProfile(in temp: URL) throws {
    let fm = FileManager.default
    let root = temp.appendingPathComponent("Profiles example")
    func profile(_ name: String) throws -> URL {
        let folder = root.appendingPathComponent("Profiles/" + name)
        try fm.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder.appendingPathComponent("places.sqlite")
    }
    let library = Library.open(dataRoot: temp.appendingPathComponent("More data"), background: false)
    library.bring("begin", ["background": false, "app": "1"])
    let rows = library.bring("catalog")["rows"] as? [JSONObject] ?? []
    guard let source = rows.first(where: { ($0["folder"] as? String)?.hasSuffix("/Waterfox") == true }),
          let id = (source["row"] as? JSONObject)?["id"] as? String else { throw BringIssue.broken }
    func seed(_ url: URL, _ address: String) throws -> OpaquePointer? {
        var db: OpaquePointer?
        guard sqlite3_open(url.path, &db) == SQLITE_OK else { throw BringIssue.broken }
        let seed = """
        PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0;
        CREATE TABLE moz_places(id INTEGER PRIMARY KEY, url TEXT);
        CREATE TABLE moz_bookmarks(id INTEGER PRIMARY KEY, type INTEGER, fk INTEGER, parent INTEGER, position INTEGER, title TEXT, guid TEXT);
        INSERT INTO moz_places VALUES(1,'\(address)'),(2,'https://visited.invalid/');
        INSERT INTO moz_bookmarks VALUES(1,2,NULL,0,0,'','root________'),(3,2,NULL,1,0,'toolbar','toolbar_____'),(4,1,1,3,0,'Test','g4');
        """
        guard sqlite3_exec(db, seed, nil, nil, nil) == SQLITE_OK else { throw BringIssue.broken }
        return db
    }
    let running = try seed(profile("a.running"), "https://only.invalid/")
    defer { sqlite3_close(running) }
    try Data().write(to: profile("b.never"))
    let alone = try BringFiles(root: root, source: source).read(id)
    check("Bookmarks a running browser holds beside its file come, and an empty profile stops nothing", alone.why == nil)
    let quit = try profile("c.quit")
    sqlite3_close(try seed(quit, "https://quit.invalid/"))
    // (macOS's SQLite leaves the emptied log there; a browser's own takes it away.)
    for end in ["-wal", "-shm"] { try? fm.removeItem(atPath: quit.path + end) }
    try Data("no database".utf8).write(to: profile("d.broken"))
    let reading = try BringFiles(root: root, source: source).read(id)
    let found = library.bring("finish", ["from": id, "first": true, "opensIn": "safari"], reading: reading)
    check("One profile that can't be read is counted, the others come", (found["left"] as? JSONObject)?["unreadable"] as? Int == 1
          && library.liveValues("pins").count == 2, "\(found)")
    // The size of a file that isn't opened, for the reader to compare.
    let packed = root.appendingPathComponent("Packed")
    try Data(count: 1234).write(to: packed)
    let facts: JSONObject = ["files": [["path": "Packed", "how": "facts", "sql": "", "spare": false] as JSONObject]]
    let reader = BringFiles(root: root, source: facts)
    check("A locked file gives its size and nothing in it", try reader.given("Packed", reader.wanted[0])?.0 == Data("1234".utf8))
}
