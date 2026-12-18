// The screen cover's own Space (decisions/2026-12-17-dock-tile-admission.md): a private Space of Margin's, raised to
// an absolute level above the Spaces the Dock draws its transitions in (a window going into full screen, a Space
// sliding in: levels 1–3), with the cover's panel in it. A panel at any window level in the ordinary Spaces' tier
// (level 0) is drawn under those transitions; this one is drawn over them, with no freeze, so Margin's live page on
// the cover goes on moving. Measured on the real Mac (27.3, 26C62): at level 100 none of a window going into full
// screen and back showed in 600 frames, its spinner moving in all of them; at level 0, 96% of the screen showed it.
//
// The window server takes a level under 750 from any app for a Space of its own (`__CGXSpaceSetAbsoluteLevel`:
// 750 and up need Apple's entitlements). The Space goes with Margin's process if it ends.
import AppKit

final class CoverSpace {
    private typealias MainConnectionID = @convention(c) () -> UInt32
    private typealias SpaceCreate = @convention(c) (UInt32, Int32, CFDictionary?) -> UInt64
    private typealias SpaceDestroy = @convention(c) (UInt32, UInt64) -> Void
    private typealias SetAbsoluteLevel = @convention(c) (UInt32, UInt64, Int32) -> Int32
    private typealias ShowHide = @convention(c) (UInt32, CFArray) -> Int32
    private typealias AddWindows = @convention(c) (UInt32, UInt64, CFArray, Int32) -> Void
    static let level: Int32 = 100
    private let connection: MainConnectionID
    private let create: SpaceCreate
    private let destroy: SpaceDestroy
    private let setLevel: SetAbsoluteLevel
    private let show: ShowHide
    private let hide: ShowHide
    private let addWindows: AddWindows
    private var space: UInt64 = 0

    // Nil in the tests, off by `MarginCoverSpace` NO, or with any of its calls missing.
    init?(_ resolver: PrivateResolver) {
        guard !PrivateCalls.inTests, UserDefaults.standard.object(forKey: "MarginCoverSpace") as? Bool != false,
              let cid = resolver.function("SLSMainConnectionID", in: .skyLight),
              let create = resolver.function("SLSSpaceCreate", in: .skyLight),
              let destroy = resolver.function("SLSSpaceDestroy", in: .skyLight),
              let level = resolver.function("SLSSpaceSetAbsoluteLevel", in: .skyLight),
              let show = resolver.function("SLSShowSpaces", in: .skyLight),
              let hide = resolver.function("SLSHideSpaces", in: .skyLight),
              let add = resolver.function("SLSSpaceAddWindowsAndRemoveFromSpaces", in: .skyLight) else { return nil }
        connection = unsafeBitCast(cid, to: MainConnectionID.self)
        self.create = unsafeBitCast(create, to: SpaceCreate.self)
        self.destroy = unsafeBitCast(destroy, to: SpaceDestroy.self)
        setLevel = unsafeBitCast(level, to: SetAbsoluteLevel.self)
        self.show = unsafeBitCast(show, to: ShowHide.self)
        self.hide = unsafeBitCast(hide, to: ShowHide.self)
        addWindows = unsafeBitCast(add, to: AddWindows.self)
    }

    var isUp: Bool { space != 0 }

    // `window` (the cover's panel, ordered in) put in a new private Space raised over the transitions, shown. False:
    // nothing kept (the Space destroyed again), the panel where it was.
    func raise(_ window: Int) -> Bool {
        guard space == 0, window > 0 else { return false }
        let cid = connection()
        guard cid != 0 else { return false }
        let s = create(cid, 1, nil)
        guard s != 0 else { return false }
        guard setLevel(cid, s, Self.level) == 0 else {
            destroy(cid, s)
            return false
        }
        addWindows(cid, s, [NSNumber(value: window)] as CFArray, 7)
        _ = show(cid, [NSNumber(value: s)] as CFArray)
        space = s
        return true
    }

    // Hidden and destroyed (its panel goes with the window's close or order-out).
    func lower() {
        guard space != 0 else { return }
        let cid = connection(), s = space
        space = 0
        guard cid != 0 else { return }
        _ = hide(cid, [NSNumber(value: s)] as CFArray)
        destroy(cid, s)
    }
}
