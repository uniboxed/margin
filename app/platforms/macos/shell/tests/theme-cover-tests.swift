// The theme cover's geometry (ThemeCover.swift), part of tests.swift's run, nothing on screen: the page's boxes read
// from its message, and the masks' paths in the view's layer (bottom left) from the page's top-left coordinates.
import AppKit
import Foundation

@MainActor
func themeCoverTests() {
    let size = CGSize(width: 1000, height: 600)
    let card = ThemeCover.Box(left: 300, top: 100, width: 400, height: 300, radii: [10, 10, 10, 10])
    let cut = ThemeCover.cutPath(card, in: size)
    // (Even-odd: the picture shown outside the card, cut out inside it.)
    let shown = { (path: CGPath, x: CGFloat, yTop: CGFloat) in path.contains(CGPoint(x: x, y: size.height - yTop), using: .evenOdd) }
    check("theme cover: the cut shows the picture outside the card, not inside it",
          shown(cut, 20, 20) && shown(cut, 299, 250) && !shown(cut, 500, 250) && !shown(cut, 301, 101 + 9) && shown(cut, 701, 250))
    check("theme cover: the cut from the page's top (a card near the top cut near the layer's top)",
          !shown(cut, 500, 105) && shown(cut, 500, 95) && !shown(cut, 500, 395) && shown(cut, 500, 405))
    check("theme cover: the card's corners rounded (the corner's very point shows the picture)", shown(cut, 300.5, 100.5) && shown(cut, 699.5, 399.5))
    let big = ThemeCover.cutPath(ThemeCover.Box(left: 0, top: 0, width: 40, height: 20, radii: [100, 100, 100, 100]), in: size)
    check("theme cover: a radius too big for its box at most half its shorter side", !shown(big, 20, 10) && shown(big, 0.5, 0.5))
    check("theme cover: an empty box cuts nothing", shown(ThemeCover.cutPath(ThemeCover.Box(left: 10, top: 10, width: 0, height: 50, radii: []), in: size), 10, 30))

    let circle = ThemeCover.circlePath(x: 500, y: 100, r: 50, in: size)
    check("theme cover: the circle shows the picture outside it, from the page's top",
          !shown(circle, 500, 100) && !shown(circle, 540, 100) && shown(circle, 560, 100) && shown(circle, 500, 160) && shown(circle, 20, 580))
    check("theme cover: a circle of 0 hides nothing", shown(ThemeCover.circlePath(x: 500, y: 300, r: 0, in: size), 500, 300.5))

    let read = ThemeCover.box(["left": 1.5, "top": 2, "width": 30, "height": 40, "radii": [1, 2, 3, 4]] as [String: Any])
    check("theme cover: a box read from the page", read == ThemeCover.Box(left: 1.5, top: 2, width: 30, height: 40, radii: [1, 2, 3, 4]), "\(String(describing: read))")
    check("theme cover: not a box: none", ThemeCover.box(nil) == nil && ThemeCover.box(["left": 1, "top": 2, "width": 3] as [String: Any]) == nil
          && ThemeCover.box(["left": "1", "top": 2, "width": 3, "height": 4] as [String: Any]) == nil && ThemeCover.box(NSNull()) == nil)
    check("theme cover: a box's negative size taken as none, its missing corners as square",
          ThemeCover.box(["left": 0, "top": 0, "width": -5, "height": 4] as [String: Any]) == ThemeCover.Box(left: 0, top: 0, width: 0, height: 4, radii: []))
}
