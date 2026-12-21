// One full-screen Space per Margin window. A guest keeps its native
// full-screen window while parked. Only selection changes its focus.
import AppKit
import MarginCore

final class FullScreenGroup {
    // Only the minimum width is cancelled by the negative gap. The rest
    // of the transparent base fills the inset to the left of the page.
    static let baseWidth: CGFloat = 1

    struct Companion {
        let number: Int
        let close: () -> Void
    }

    struct Operations {
        let capacity: (Int, UInt64) -> Bool
        let position: (CGPoint, UInt64, Int?) -> Bool
        let detach: (UInt64, UInt64) -> Bool
        let companion: (Int, UInt64?) -> Companion?
        // Match a window and the tile generation in the same server reply.
        // A nil window is used when reading the Space itself.
        let identity: (UInt64, Int?) -> String?
        let hit: (Int, CGRect) -> Int
        // The Dock's add-tile (DockTiles.swift): a window asked to join a one-tile Space as its second tile, the new
        // tile or nil (refused). Nil: not available (the old way only).
        var dockTile: ((UInt64, Int) -> UInt64?)? = nil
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
        }, dockTile: DockTiles().map { dock in { parent, window in dock.add(window: window, to: parent) } })
    }

    struct Plan: Equatable {
        let edges: SlotEdges
        let spacing: CGSize
        let divider: CGPoint
        // A split's pane's (`split` given, its page not the pane's): the order of its writes decided (`reservationFirst`).
        let pane: Bool

        // `split`: the split's own page while the placement's page is one of its panes (decisions/2026-12-19-split-
        // panes-as-tiles.md): the divider kept where that page puts it, so the base never changes width, the pane's
        // left given by the gap and the right reservation giving back what the gap takes from every other tile
        // (core host/layout.rs `group_pane`). Nil, or the page itself: the page's own layout, as before.
        init?(_ placement: HostPlacement, guests: Int, titleInset: CGFloat = 0, split: CGRect? = nil) {
            var layout = MarginGroupLayout()
            guard let count = UInt32(exactly: guests), count > 0 else { return nil }
            pane = split.map { $0 != placement.page } ?? false
            if let split, pane {
                var whole = HostPlacement(page: split, area: placement.area, display: placement.display).margin
                guard margin_layout_group_pane(&whole, placement.page.marginRect, count, Double(FullScreenGroup.baseWidth), &layout) else { return nil }
            } else {
                var input = placement.margin
                guard margin_layout_group(&input, count, Double(FullScreenGroup.baseWidth), &layout) else { return nil }
            }
            let e = layout.reserved
            // Reserving the leading inset moves the entire shell tile, including
            // its auxiliary windows. Keep its origin fixed and let the divider
            // alone supply this inset. Its coordinate includes the display origin.
            edges = SlotEdges(left: 0, right: e.right, top: max(0, e.top - titleInset), bottom: e.bottom)
            spacing = CGSize(width: layout.spacing, height: 0)
            divider = CGPoint(x: layout.base_first_x, y: placement.area.minY)
        }

        // (The two values the order of the writes is decided by: core `group_reservation_first`.)
        fileprivate var layout: MarginGroupLayout {
            var g = MarginGroupLayout()
            g.reserved = MarginEdges(left: edges.left, right: edges.right, top: edges.top, bottom: edges.bottom)
            g.spacing = spacing.width
            g.base_first_x = divider.x
            return g
        }

        // Whether the reservation is written before the gap, going from `now` (nil: nothing of a plan written yet) to
        // this plan: to or from a split's pane, whichever leaves the tile after the base more room in between, so no tile
        // is asked below its minimum on the way (WindowServer would take one out); else the gap first, as always.
        func reservationFirst(from now: Plan?, guests: Int) -> Bool {
            guard pane || now?.pane == true else { return false }
            guard let now, let count = UInt32(exactly: guests) else { return true }
            var a = now.layout, b = layout
            return margin_layout_group_reservation_first(&a, &b, count)
        }
    }

    struct Member {
        let launch: HostApp
        let window: Int
        let identity: String
        var titleInset: CGFloat = 0
    }

    static func titleInset(document: CGRect, area: CGRect) -> CGFloat {
        let extra = document.minY - area.minY
        guard (1...64).contains(extra), abs(document.maxY - area.maxY) <= 1 else { return 0 }
        return extra.rounded()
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
    // Tiles of members whose app quit or whose window closed, still in the Space. On 27.3, with three tiles or more,
    // macOS keeps such a tile with a placeholder window of the window server's, and nothing an app can send removes it
    // (decisions/2026-12-18-placeholder-tiles.md). Counted with the members, so every check and the layout stay true,
    // and out of sight like a parked document. Forgotten once macOS lists it no longer (a pair's: at once).
    private(set) var dead: Set<UInt64> = []
    var guests: Int { members.count + dead.count }
    private(set) var adjacent: UInt64?
    private(set) var applied: Plan?
    private var trackingTile: UInt64?

    // A divider write may be accepted without the document following it.
    // Repair only that outstanding edge, once, without moving any tile.
    func repairEdge(_ tile: UInt64, placement: HostPlacement, split: CGRect? = nil) {
        guard trackingTile == tile else { return }
        trackingTile = nil
        guard uses(placement, tile: tile, split: split), let plan = applied, ready(), adjacent == tile else { return }
        if !ops.position(plan.divider, space, nil) { adjacent = nil }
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

    // (Read from this group's Space: a placeholder no longer listed is gone for good.)
    func prune(_ tiles: [UInt64]) { dead.formIntersection(tiles) }

    func verified(_ tiles: [UInt64]) -> Bool {
        prune(tiles)
        guard tiles.first == base, tiles.count == guests + 1, ownsShell() else { return false }
        let owners = system.windowOwners(members.values.map(\.window))
        return members.allSatisfy { tile, member in
            tiles.contains(tile) && owners[member.window] == member.launch.pid &&
                member.launch.identifies(system.app(pid: member.launch.pid)) &&
                ops.identity(tile, member.window) == member.identity &&
                system.spaces(window: member.window) == [space]
        }
    }

    func ready() -> Bool {
        guard let tiles = system.tiles(of: space), verified(tiles) else { return false }
        guard system.reserved(space: space) == (applied?.edges ?? originalEdges) else { return false }
        adjacent = tiles.dropFirst().first
        return true
    }

    func uses(_ placement: HostPlacement, tile: UInt64, split: CGRect? = nil) -> Bool {
        guard let applied, let member = members[tile] else { return false }
        return Plan(placement, guests: guests, titleInset: member.titleInset, split: split) == applied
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

    // A member gone with its tile still listed: counted as a placeholder from now (`dead`).
    func bury(_ tile: UInt64) {
        guard members[tile] != nil else { return }
        remove(tile)
        dead.insert(tile)
    }

    func restore() -> Bool {
        guard members.isEmpty, let tiles = system.tiles(of: space) else { return false }
        prune(tiles)
        guard dead.isEmpty, tiles == [base], ownsShell() else { return false }
        return system.reserve(originalEdges, space: space) && system.setTileSpacing(originalSpacing, space: space) &&
            ops.capacity(2, space)
    }

    // Plan and verify the group before the first write. Reading other windows
    // in the middle can make WindowServer display a half-built row. Recheck
    // each move and the entire group before reporting success.
    func fitPanes(_ panes: [(tile: UInt64, window: Int, placement: HostPlacement, split: CGRect)],
                  beforeTransfer: () -> Void) -> [UInt64]? {
        guard !panes.isEmpty, ready() else { return nil }
        var changes: [(UInt64, Plan)] = []
        for p in panes {
            guard let m = members[p.tile], m.window == p.window,
                  let plan = Plan(p.placement, guests: guests, titleInset: m.titleInset, split: p.split),
                  let b = system.bounds(window: p.window) else { return nil }
            if b != p.placement.page { changes.append((p.tile, plan)) }
        }
        guard let (first, plan) = changes.first else { return [] }
        // No cover for a stationary group or a single edge of the adjacent
        // pane. Hold only when an intermediate layout could be exposed.
        let singleEdge = applied.map { previous in
            [previous.spacing != plan.spacing, previous.edges != plan.edges,
             previous.divider != plan.divider].filter { $0 }.count <= 1
        } ?? false
        if changes.count > 1 || first != adjacent || !singleEdge { beforeTransfer() }
        trackingTile = nil
        for (tile, plan) in changes {
            if adjacent != tile {
                adjacent = nil
                guard system.transferTile(tile, to: space, afterBase: true),
                      let tiles = system.tiles(of: space), tiles.count == guests + 1,
                      tiles.first == base, tiles[1] == tile,
                      let m = members[tile], ops.identity(tile, m.window) == m.identity else { return nil }
                adjacent = tile
            }
            guard write(plan, force: false, tracking: false) else { return nil }
        }
        guard let tiles = system.tiles(of: space), verified(tiles), tiles[1] == adjacent else {
            adjacent = nil
            return nil
        }
        return changes.map { $0.0 }
    }

    // A selection with identical geometry needs no transaction. Only the
    // divider next to the base can be dragged. Reorder once on the first
    // changed frame. A left drag changes just the divider. Other edges
    // still update the shared reservation.
    // A split's pane (`split`: the split's page) is laid out the same way, one at a time: moved next to the base, its own
    // gap and reservation written, every other tile keeping the rect it had there (decisions/2026-12-19-split-panes-as-
    // tiles.md). The two writes go in whichever order leaves the tile next to the base more room in between.
    func fit(_ placement: HostPlacement, tile: UInt64, force: Bool, tracking: Bool = false, split: CGRect? = nil) -> Bool {
        if !dead.isEmpty, let tiles = system.tiles(of: space) { prune(tiles) }
        guard let member = members[tile], let plan = Plan(placement, guests: guests, titleInset: member.titleInset, split: split) else { return false }
        // The reservation is shared. A parked document may still have a
        // frame from a previous drag, even when this plan is current.
        trackingTile = nil
        if !force, plan == applied, system.bounds(window: member.window) == placement.page { return true }
        // (A split's pane already at its rect stays as it is: every tile but the one next to the base keeps its rect, so
        // moving it in would only take it through the rect of the one before it and back (the real Mac, 2026-12-19: a
        // grid's bottom pane, unchanged by its top row's divider, moved in at every frame of that drag).)
        if !force, split != nil, let b = system.bounds(window: member.window),
           abs(b.minX - placement.page.minX) <= 1, abs(b.minY - placement.page.minY) <= 1,
           abs(b.width - placement.page.width) <= 1, abs(b.height - placement.page.height) <= 1 { return true }
        if adjacent != tile {
            guard ready() else { return false }
            adjacent = nil
            guard system.transferTile(tile, to: space, afterBase: true),
                  let tiles = system.tiles(of: space), verified(tiles), tiles[1] == tile else { return false }
            adjacent = tile
        }
        guard write(plan, force: force, tracking: tracking) else { return false }
        if tracking, split == nil { trackingTile = tile }
        return true
    }

    private func write(_ plan: Plan, force: Bool, tracking: Bool) -> Bool {
        // (The gap changes for a page past the area's left (a Library sliding it there with the sidebar on the right, the
        // base kept at the left; core host/layout.rs `group`) and for a split's pane, whose left it gives.)
        func writeSpacing() -> Bool {
            guard force || applied == nil || applied?.spacing != plan.spacing else { return true }
            return system.setTileSpacing(plan.spacing, space: space)
        }
        func writeEdges() -> Bool {
            guard force || applied?.edges != plan.edges else { return true }
            return system.reserve(plan.edges, space: space)
        }
        if plan.reservationFirst(from: applied, guests: guests) {
            guard writeEdges(), writeSpacing() else { return false }
        } else {
            guard writeSpacing(), writeEdges() else { return false }
        }
        applied = plan
        guard ops.position(plan.divider, space, tracking ? shell : nil) else { adjacent = nil; return false }
        return true
    }
}
