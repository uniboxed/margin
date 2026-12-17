// One full-screen Space per Margin window. A guest keeps its native
// full-screen window while parked. Only selection changes its focus.
import AppKit
import MarginCore

final class FullScreenGroup {
    // The base and the negative gap must cancel exactly, even on a narrow display.
    static let baseWidth: CGFloat = 1

    struct Companion {
        let number: Int
        let close: () -> Void
    }

    struct Operations {
        let capacity: (Int, UInt64) -> Bool
        let position: (CGPoint, UInt64) -> Bool
        let detach: (UInt64, UInt64) -> Bool
        let companion: (Int, UInt64?) -> Companion?
        let constraint: (Int, Bool) -> Void
        // Match a window and the tile generation in the same server reply.
        // A nil window is used when reading the Space itself.
        let identity: (UInt64, Int?) -> String?
        let hit: (Int, CGRect) -> Int
    }

    // A stationary pointer over the sidebar keeps the full-display panel
    // interactive. Look below that exact panel only through a page opening
    // that the normal press router would pass to the hosted application.
    static func pageHit(_ point: CGPoint, panel: () -> PaneClickScene.Panel?, below: (Int) -> Int) -> Int {
        let top = below(0)
        guard top > 0, let panel = panel(), panel.window == top,
              PanelPress.way(point, panel) == .through else { return top }
        return below(top)
    }

    static func operations(_ calls: GroupCalls, host: HostPrivate,
                           panel: @escaping (Int) -> PaneClickScene.Panel?) -> Operations {
        Operations(capacity: calls.capacity, position: calls.position, detach: calls.detach, companion: { shell, source in
            guard let window = calls.companion(shell: shell, joining: source) else { return nil }
            return Companion(number: window.windowNumber, close: { window.close() })
        }, constraint: { shell, narrow in
            guard let window = NSApp.window(withWindowNumber: shell) as? MarginWindow, let screen = window.screen else { return }
            window.maxFullScreenContentSize = CGSize(width: narrow ? baseWidth : screen.frame.width, height: screen.frame.height)
        }, identity: { tile, window in
            guard let values = host.values(of: tile) else { return nil }
            if let window, (values["TileWindowID"] as? NSNumber)?.intValue != window { return nil }
            return values["uuid"] as? String
        }, hit: { shell, page in
            let rect = ScreenGeometry.appKitRect(page)
            let location = CGPoint(x: rect.midX, y: rect.midY)
            return pageHit(CGPoint(x: page.midX, y: page.midY), panel: { panel(shell) }) {
                NSWindow.windowNumber(at: location, belowWindowWithWindowNumber: $0)
            }
        })
    }

    struct Plan: Equatable {
        let edges: SlotEdges
        let spacing: CGSize
        let divider: CGPoint

        init?(_ placement: HostPlacement, guests: Int) {
            var input = placement.margin, layout = MarginGroupLayout()
            guard let count = UInt32(exactly: guests), count > 0,
                  margin_layout_group(&input, count, Double(FullScreenGroup.baseWidth), &layout) else { return nil }
            let e = layout.reserved
            edges = SlotEdges(left: e.left, right: e.right, top: e.top, bottom: e.bottom)
            spacing = CGSize(width: layout.spacing, height: 0)
            divider = CGPoint(x: layout.base_first_x, y: placement.area.minY)
        }
    }

    struct Member {
        let launch: HostApp
        let window: Int
        let identity: String
    }

    let space: UInt64
    let shell: Int
    let base: UInt64
    let originalSpacing: CGSize
    let originalEdges: SlotEdges
    let ops: Operations
    private let system: HostSystem
    private let baseID: String
    private let spaceID: String
    // The native pair already has room for the first document. Retain
    // verified headroom across removals until the last document leaves.
    private(set) var capacity = 2

    func confirmCapacity(_ count: Int) -> Bool {
        guard count >= capacity, system.maxTiles(of: space) == count else { return false }
        capacity = count
        return true
    }

    private(set) var members: [UInt64: Member] = [:]
    private(set) var adjacent: UInt64?
    private(set) var applied: Plan?
    private var trackingTile: UInt64?

    // A reservation may be accepted without the document following it.
    // Repair only that outstanding edge, once, without moving any tile.
    func repairEdge(_ tile: UInt64, placement: HostPlacement) {
        guard trackingTile == tile else { return }
        trackingTile = nil
        guard uses(placement), let plan = applied, ready(), adjacent == tile else { return }
        if !ops.position(plan.divider, space) { adjacent = nil }
    }

    init?(_ ops: Operations, system: HostSystem, space: UInt64, shell: Int, base: UInt64) {
        guard let spacing = system.tileSpacing(space), let edges = system.reserved(space: space), edges.isZero,
              let baseID = ops.identity(base, shell), let spaceID = ops.identity(space, nil),
              system.maxTiles(of: space) == 2 else { return nil }
        self.ops = ops
        self.system = system
        self.space = space
        self.shell = shell
        self.base = base
        self.baseID = baseID
        self.spaceID = spaceID
        originalSpacing = spacing
        originalEdges = edges
    }

    func ownsShell() -> Bool {
        system.spaces(window: shell) == [space] &&
            ops.identity(base, shell) == baseID && ops.identity(space, nil) == spaceID
    }

    func owns(_ tile: UInt64, _ member: Member, in place: UInt64) -> Bool {
        member.launch.identifies(system.app(pid: member.launch.pid)) &&
            system.windowOwner(member.window) == member.launch.pid &&
            ops.identity(tile, member.window) == member.identity &&
            system.spaces(window: member.window) == [place]
    }

    func verified(_ tiles: [UInt64]) -> Bool {
        guard tiles.first == base, tiles.count == members.count + 1, ownsShell() else { return false }
        return members.allSatisfy { tiles.contains($0.key) && owns($0.key, $0.value, in: space) }
    }

    func ready() -> Bool {
        guard let tiles = system.tiles(of: space), verified(tiles) else { return false }
        guard system.reserved(space: space) == (applied?.edges ?? originalEdges) else { return false }
        adjacent = tiles.dropFirst().first
        return true
    }

    func uses(_ placement: HostPlacement) -> Bool {
        guard let applied else { return false }
        return Plan(placement, guests: members.count) == applied
    }

    func add(_ member: Member, tile: UInt64) {
        trackingTile = nil
        members[tile] = member
        adjacent = tile
    }

    func remove(_ tile: UInt64) {
        trackingTile = nil
        members[tile] = nil
        adjacent = nil
    }

    func restore() -> Bool {
        guard members.isEmpty, system.tiles(of: space) == [base], ownsShell() else { return false }
        ops.constraint(shell, false)
        return system.reserve(originalEdges, space: space) && system.setTileSpacing(originalSpacing, space: space) &&
            ops.capacity(2, space)
    }

    // A selection with identical geometry needs no transaction. Only the
    // divider next to the base can be dragged. Reorder once on the first
    // changed frame. During a confirmed run the fixed-width base tracks
    // its left reservation without another divider transaction.
    func fit(_ placement: HostPlacement, tile: UInt64, force: Bool, tracking: Bool = false) -> Bool {
        guard let member = members[tile], let plan = Plan(placement, guests: members.count) else { return false }
        // The reservation is shared. A parked document may still have a
        // frame from a previous drag, even when this plan is current.
        trackingTile = nil
        let previous = applied
        let reserve = force || plan != previous
        let followsEdge = tracking && !force && adjacent == tile && previous?.edges.left != plan.edges.left &&
            previous?.edges.right == plan.edges.right && previous?.edges.top == plan.edges.top &&
            previous?.edges.bottom == plan.edges.bottom && previous?.divider.y == plan.divider.y
        if !reserve, let bounds = system.bounds(window: member.window), bounds == placement.page { return true }
        if adjacent != tile {
            guard ready() else { return false }
            adjacent = nil
            guard system.transferTile(tile, to: space, afterBase: true),
                  let tiles = system.tiles(of: space), verified(tiles), tiles[1] == tile else { return false }
            adjacent = tile
        }
        if force || applied == nil {
            guard system.setTileSpacing(plan.spacing, space: space) else { return false }
        }
        if reserve {
            guard system.reserve(plan.edges, space: space) else { return false }
            applied = plan
            if followsEdge {
                trackingTile = tile
                return true
            }
        }
        guard ops.position(plan.divider, space) else { adjacent = nil; return false }
        return true
    }
}
