// The Dock stays away at the display's edge on Margin's Desktop (DockEdge.swift), part of tests.swift's run: where a move and its
// push go instead, on whichever side the Dock is, and where nothing is changed (another display beyond, a hot corner, elsewhere).
import AppKit
import Foundation

private let screen = CGRect(x: 0, y: 0, width: 1710, height: 1107)

func dockEdgeTests() {
    let edge = DockEdge(screen: screen)
    func goes(_ e: DockEdge, _ x: Double, _ y: Double, _ dx: Double = 0, _ dy: Double = 0) -> [Double]? {
        e.held(CGPoint(x: x, y: y), push: CGVector(dx: dx, dy: dy)).map { [$0.at.x, $0.at.y, $0.push.dx, $0.push.dy] }
    }
    check("the Dock's edge: a push into it is held 4 points off, with no push left", goes(edge, 700, 1106.98, 0, 9) == [700, 1103, 0, 0])
    check("the Dock's edge: along it, the pointer still goes along", goes(edge, 700, 1104, 3, 0) == [700, 1103, 3, 0])
    check("the Dock's edge: a push that would reach it is cut to what's left, the place as it was", goes(edge, 700, 1095, 0, 12) == [700, 1095, 0, 8])
    check("the Dock's edge: a move that stays off it is as it was", goes(edge, 700, 1095, 0, 6) == nil && goes(edge, 700, 1103, 0, 0) == nil)
    check("the Dock's edge: on the way out of it the push is as it was", goes(edge, 700, 1106, 0, -8) == [700, 1103, 0, -8])
    check("the Dock's edge: far from it, nothing", goes(edge, 700, 500, 0, 400) == nil)
    check("the Dock's edge: on another display, nothing", goes(edge, 700, 1200, 0, 9) == nil)

    var left = edge, right = edge
    left.side = .left
    right.side = .right
    check("the Dock at the left: held off that edge, and off no other", goes(left, 0, 500, -9, 2) == [4, 500, 0, 2] && goes(left, 700, 1106.9, 0, 9) == nil)
    check("the Dock at the right: held off that edge, and off no other", goes(right, 1709.9, 500, 9, 2) == [1706, 500, 0, 2] && goes(right, 0, 500, -9, 0) == nil)

    var stacked = edge
    stacked.beyond = [CGRect(x: 400, y: 1107, width: 800, height: 600)]
    check("the Dock's edge: another display below, the pointer goes on to it", goes(stacked, 700, 1106.9, 0, 9) == nil)
    check("the Dock's edge: beside that display it's held", goes(stacked, 100, 1106.9, 0, 9) == [100, 1103, 0, 0])

    var corners = edge
    corners.corners = ["bl"]
    check("the Dock's edge: a hot corner is reached", goes(corners, 1, 1106.9, -5, 9) == nil)
    check("the Dock's edge: a corner that does nothing isn't", goes(corners, 1709, 1106.9, 5, 9) == [1709, 1103, 5, 0])
    check("the Dock's edge: beside a hot corner it's held", goes(corners, 9, 1106.9, -5, 9) == [9, 1103, -5, 0])

    check("the Dock's edge: listened to only near it, on its own display", edge.isNear(CGPoint(x: 700, y: 900)) && !edge.isNear(CGPoint(x: 700, y: 800)) && !edge.isNear(CGPoint(x: 700, y: 1300)))
}
