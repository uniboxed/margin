// Share and Capture Text, the page toolbar's site controls (ui/behaviors/toolbar.ts), of the page shown: macOS's own share
// menu under the button, and the words in the picture its browser takes of it, read by macOS on this Mac.

import AppKit
import Vision

final class PageShare: NSObject, NSSharingServicePickerDelegate, NSSharingServiceDelegate {
    private let picker: NSSharingServicePicker
    private let done: () -> Void

    // `done`: closed with nothing picked, or what was picked is through with it.
    init(_ url: URL, title: String, done: @escaping () -> Void) {
        // (With its title: macOS would load the page itself for one.)
        picker = NSSharingServicePicker(items: [NSPreviewRepresentingActivityItem(item: url as NSURL, title: title.isEmpty ? url.host() : title, image: nil, icon: nil)])
        self.done = done
        super.init()
        picker.delegate = self
    }

    // `box`: the button's, from the view's top left.
    func show(under box: CGRect, of view: NSView) {
        let rect = view.isFlipped ? box : CGRect(x: box.minX, y: view.bounds.height - box.maxY, width: box.width, height: box.height)
        picker.show(relativeTo: rect, of: view, preferredEdge: view.isFlipped ? .maxY : .minY)
    }

    // The page's word for a box: its left, top, width and height.
    nonisolated static func box(_ v: Any?) -> CGRect? {
        guard let n = (v as? [Any])?.compactMap({ ($0 as? NSNumber)?.doubleValue }), n.count == 4,
              n.allSatisfy({ $0.isFinite && abs($0) < 100_000 }), n[2] > 0, n[3] > 0 else { return nil }
        return CGRect(x: n[0], y: n[1], width: n[2], height: n[3])
    }

    func sharingServicePicker(_ picker: NSSharingServicePicker, delegateFor service: NSSharingService) -> NSSharingServiceDelegate? { self }
    func sharingServicePicker(_ picker: NSSharingServicePicker, didChoose service: NSSharingService?) { if service == nil { done() } }
    func sharingService(_ service: NSSharingService, didShareItems items: [Any]) { done() }
    func sharingService(_ service: NSSharingService, didFailToShareItems items: [Any], error: any Error) { done() }
}

nonisolated enum PageText {
    // Its lines, top to bottom; none: no words in it; nil: the picture can't be read.
    static func lines(in picture: Data) -> [String]? {
        // Vision's accurate recognizer can fail to create a compute operation
        // even for a valid image. A successful blank result is still final.
        recognize(picture, level: .accurate) ?? recognize(picture, level: .fast)
    }

    private static func recognize(_ picture: Data, level: VNRequestTextRecognitionLevel) -> [String]? {
        let words = VNRecognizeTextRequest()
        words.recognitionLevel = level
        words.usesLanguageCorrection = true
        words.automaticallyDetectsLanguage = level == .accurate
        guard (try? VNImageRequestHandler(data: picture).perform([words])) != nil else { return nil }
        return (words.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    }
}
