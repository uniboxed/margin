// The library in the shell (Library.swift): the app's own spaces, pins, folders and items, opened at launch from
// data/app beside the profiles' sets (margin-core's library object: its rules and its store), and every profile's set
// imported into it the first time (Library.importOnce: once, its marker kept, the profiles' files never written).
// Margin's own window draws it (the session's `stateText` over the library's snapshot, `library.perform(_:_:)`,
// `library.observe`), and the hosting shows what it asks for (the session made over it is its requests' sink).

import AppKit

extension Shell {
    static func openLibrary(dataRoot: URL, data: DataSets, harness: Bool) -> Library {
        var library = Library.open(dataRoot: dataRoot, background: !harness)
        while !harness {
            let status = library.bring("readable")
            if status["ok"] as? Bool == true { break }
            let newer = status["different"] as? Bool == true
            let alert = NSAlert()
            alert.messageText = newer ? "Your spaces were saved by a newer Margin." : "Margin couldn’t read your spaces."
            alert.informativeText = newer ? "Get that one to see them." : "They’re still on this Mac, and nothing was changed."
            alert.addButton(withTitle: newer ? "Get Margin" : "Try Again")
            alert.addButton(withTitle: "Show the File")
            alert.addButton(withTitle: "Quit")
            switch alert.runModal() {
            case .alertFirstButtonReturn where newer:
                if let url = URL(string: "https://github.com/uniboxed/margin/releases/latest") { NSWorkspace.shared.open(url) }
                exit(EXIT_FAILURE)
            case .alertFirstButtonReturn: library = Library.open(dataRoot: dataRoot)
            case .alertSecondButtonReturn: NSWorkspace.shared.activateFileViewerSelecting([Library.folder(in: dataRoot)])
            default: exit(EXIT_FAILURE)
            }
        }
        library.importOnce(from: data)
        Diagnostics.note("hosted: the library has \(library.spaces().count) space(s), \(library.items().count) item(s) (\(Library.folder(in: dataRoot).path))")
        return library
    }
}
