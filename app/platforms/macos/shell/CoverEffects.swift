// The ways the old theme's picture goes as a switch to a space with another theme draws the new one under it, besides
// ThemeCover's own circle (Settings › Appearance, "Space transition"; the page says which with the cover's `reveal`:
// app/shared/ui/space-transitions.ts). Each one is the picture itself taken apart, drawn by Metal in a layer over the
// page where the picture was: its first frame the picture as it is (nothing jumps), its last nothing left of it.
// - snap: turned to dust, blown off from the left;
// - cloth: a sheet a hand from the camera (the notch, else the top's middle) pinches and pulls up into it;
// - shatter: glass cracking from the card, its shards falling;
// - burn: paper burning away from the card, its edge glowing;
// - melt: running down off the window;
// - genie: sucked up into the camera, as macOS minimizes a window into the Dock;
// - curl: peeled off from the bottom right corner, as a page turned;
// - pixels: in blocks that grow, then go one by one;
// - ripple: a drop's rings running out from the card, the picture dissolving behind them.
// A mechanism only, as ThemeCover is: which one and when, the page's. Its cost while it runs: the picture as a texture
// (~24 MB at 1512 × 982) and its layer's two drawables, all let go of as it ends; the GPU's work a few hundred
// thousand vertices a frame at most (snap's). Nothing where Metal isn't there: the circle then.
import AppKit
import Metal
import QuartzCore
import simd

enum CoverStyle: String, CaseIterable {
    case snap, cloth, shatter, burn, melt, genie, curl, pixels, ripple

    // How long each takes (s): long enough to see what it is, never so long a switch feels slow.
    var seconds: Double {
        switch self {
        case .snap: return 1.9
        case .cloth: return 1.75
        case .shatter: return 1.45
        case .burn: return 1.5
        case .melt: return 1.35
        case .genie: return 0.85
        case .curl: return 1.15
        case .pixels: return 1.05
        case .ripple: return 1.2
        }
    }

    // When (0 to 1 of `seconds`) about half the picture has come apart, the page's card moves then (ThemeCover
    // `whenUnderway`): after the effect has visibly started, its move (0.32 s) over well before the effect ends. Read
    // off each effect's own frames (a 1440 × 900 window's picture with a sidebar and the card cut out, the share of it
    // changed at each 0.05, the least of 12 runs: each run's seed is its own, and snap's and melt's differ most): snap
    // 74% at 0.25, the cloth 79% at 0.3 (its hand comes first), shatter 56% at 0.3, burn 53% at 0.55, melt 50% at 0.25,
    // genie 50% at 0.2, curl 37% at 0.6 (it holds, then peels fast; later leaves too little time), pixels 58% at 0.45,
    // ripple 60% at 0.5. The app's checks hold each to it (tests/theme-cover-tests.swift).
    var movesFrom: Double {
        switch self {
        case .snap: return 0.25
        case .cloth: return 0.3
        case .shatter: return 0.3
        case .burn: return 0.55
        case .melt: return 0.25
        case .genie: return 0.2
        case .curl: return 0.6
        case .pixels: return 0.45
        case .ripple: return 0.5
        }
    }
}

// What the shaders are told each frame (their `U`): points, top left.
struct CoverUniforms {
    var size: SIMD2<Float>
    var origin: SIMD2<Float>
    var notch: SIMD2<Float>
    var t: Float
    var seed: Float
    var scale: Float
    var cell: Float
    var cols: Int32
    var rows: Int32
    var inner: Float
}

// A vertex of a mesh (cloth, genie): its place (x, y in points, z toward the viewer, its shade) and its picture's spot.
struct CoverMeshVertex {
    var p: SIMD4<Float>
    var uv: SIMD2<Float>
    var pad: SIMD2<Float> = .zero
}

// A vertex of a shard (shatter): its place at rest, its shard's middle, the shard's own random numbers, its corner.
struct CoverShardVertex {
    var pos: SIMD2<Float>
    var centroid: SIMD2<Float>
    var rnd: SIMD4<Float>
    var bary: SIMD4<Float>
}

// A rectangle drawn over everything (the cloth's hand, its sleeve): where (points), its texture's or a colour.
struct CoverSprite {
    var rect: SIMD4<Float>
    var color: SIMD4<Float>
    var solid: Float
    var pad: SIMD3<Float> = .zero
}

@MainActor
final class CoverEffect: NSObject {
    let style: CoverStyle
    let layer = CAMetalLayer()
    private let gpu: CoverGPU
    private let picture: MTLTexture
    private let size: CGSize
    private let scale: CGFloat
    private let origin: CGPoint
    private let inner: CGFloat
    private let notch: CGPoint
    private let seed = Float.random(in: 0..<97)
    private var link: CADisplayLink?
    private var clock = CoverClock()
    private var last: CFTimeInterval = 0
    private var done: ((Bool) -> Void)?
    // Told once, as it reaches `style.movesFrom` (or ends first).
    private var underway: (() -> Void)?
    private var depth: MTLTexture?
    private var mesh: (vertices: MTLBuffer, indices: MTLBuffer, count: Int)?
    private var shards: (buffer: MTLBuffer, count: Int)?
    private var cloth: CoverCloth?
    private var hand: MTLTexture?
    private var ticked = false
    private let haptic: () -> Void
    private(set) var frames = 0

    // Nil: no Metal here, or the picture can't be read (the page's circle then).
    // `origin`: where it starts (the new card's middle), `inner`: the biggest circle there inside the card (nothing of
    // the picture inside it: what starts from the card starts at its edge), `notch`: the camera, at the window's top.
    static func make(style: CoverStyle, image: CGImage, size: CGSize, scale: CGFloat, origin: CGPoint, inner: CGFloat = 0, notch: CGPoint,
                     haptic: @escaping () -> Void = {}) -> CoverEffect? {
        guard size.width > 0, size.height > 0, let gpu = CoverGPU.shared, let texture = gpu.texture(of: image) else { return nil }
        return CoverEffect(style: style, gpu: gpu, picture: texture, colorSpace: image.colorSpace, size: size, scale: scale, origin: origin, inner: inner, notch: notch, haptic: haptic)
    }

    private init(style: CoverStyle, gpu: CoverGPU, picture: MTLTexture, colorSpace: CGColorSpace?, size: CGSize, scale: CGFloat,
                 origin: CGPoint, inner: CGFloat, notch: CGPoint, haptic: @escaping () -> Void) {
        self.style = style
        self.gpu = gpu
        self.picture = picture
        self.size = size
        self.scale = scale
        self.origin = origin
        self.inner = max(0, inner)
        self.notch = notch
        self.haptic = haptic
        super.init()
        layer.device = gpu.device
        layer.pixelFormat = .bgra8Unorm
        layer.framebufferOnly = true
        layer.isOpaque = false
        layer.maximumDrawableCount = 2
        layer.presentsWithTransaction = true
        layer.colorspace = colorSpace ?? CGColorSpace(name: CGColorSpace.sRGB)
        layer.contentsScale = scale
        layer.actions = ["bounds": NSNull(), "position": NSNull(), "frame": NSNull(), "contents": NSNull(), "hidden": NSNull()]
        layer.frame = CGRect(origin: .zero, size: size)
        layer.drawableSize = CGSize(width: picture.width, height: picture.height)
        prepare()
    }

    // The style's own parts, made once: its mesh, its shards, its cloth and hand.
    private func prepare() {
        switch style {
        case .genie:
            mesh = gpu.grid(cols: 24, rows: 72, size: size)
        case .cloth:
            let sim = CoverCloth(size: size, notch: notch)
            cloth = sim
            mesh = gpu.grid(cols: sim.cols - 1, rows: sim.rows - 1, size: size)
            hand = gpu.handTexture(scale: scale)
            depth = gpu.depthTexture(width: picture.width, height: picture.height)
        case .shatter:
            shards = gpu.shards(size: size, seed: seed)
        default:
            break
        }
    }

    // Its first frame (the picture as it is) presented with `firstShown` in the same transaction (the picture's own layer
    // hidden there), then frame by frame to its end: `done(true)`; stopped first: `done(false)`.
    func start(in view: NSView, firstShown: @escaping () -> Void, underway: @escaping () -> Void = {}, done: @escaping (Bool) -> Void) {
        self.done = done
        self.underway = underway
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        let drew = draw(t: 0)
        if drew { firstShown() }
        CATransaction.commit()
        guard drew else { return finish(false) }
        last = CACurrentMediaTime()
        clock.start(at: last)
        let link = view.displayLink(target: self, selector: #selector(tick(_:)))
        link.add(to: .main, forMode: .common)
        self.link = link
    }

    // Held (ThemeCover `hold`: the screen held still by a freeze): no frame drawn and its clock stopped meanwhile; let go,
    // it goes on from where it was.
    var held: Bool {
        get { clock.held }
        set { if newValue { clock.hold(at: CACurrentMediaTime()) } else { clock.letGo(at: CACurrentMediaTime()) } }
    }

    @objc private func tick(_ link: CADisplayLink) {
        let now = link.targetTimestamp
        if clock.held { last = now; return }
        let dt = min(1.0 / 30, max(1.0 / 240, now - last))
        last = now
        let t = min(1, clock.elapsed(at: now) / style.seconds)
        cloth?.step(t: t, dt: dt, duration: style.seconds)
        if !ticked, haptics(at: t) { ticked = true; haptic() }
        if t >= style.movesFrom, let told = underway { underway = nil; told() }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        _ = draw(t: Float(t))
        CATransaction.commit()
        if t >= 1 { finish(true) }
    }

    // The moment one plays a tick on the trackpad: the cloth's pinch, the snap of fingers, glass cracking.
    private func haptics(at t: Double) -> Bool {
        switch style {
        case .cloth: return t >= CoverCloth.pinchAt
        case .snap, .shatter: return t >= 0.02
        default: return false
        }
    }

    func stop() { finish(false) }

    private func finish(_ ok: Bool) {
        link?.invalidate()
        link = nil
        if let told = underway { underway = nil; told() }
        guard let done else { return }
        self.done = nil
        done(ok)
    }

    // One frame at `t` (0 to 1) on screen. False: nothing drawn (no drawable, no pipeline).
    private func draw(t: Float) -> Bool {
        guard let drawable = layer.nextDrawable(), let buffer = gpu.queue.makeCommandBuffer() else { return false }
        guard encode(t: t, into: drawable.texture, buffer: buffer) else { return false }
        buffer.commit()
        buffer.waitUntilScheduled()
        drawable.present()
        frames += 1
        return true
    }

    // A frame at `t` off screen, as a picture (the tests'; the cloth run on to `t` at 60 frames a second first).
    func snapshot(at t: Double) -> CGImage? {
        if let cloth {
            while cloth.time < t - 1e-9 {
                let next = min(t, cloth.time + 1.0 / 60 / style.seconds)
                cloth.step(t: next, dt: 1.0 / 60, duration: style.seconds)
            }
        }
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: picture.width, height: picture.height, mipmapped: false)
        d.usage = [.renderTarget, .shaderRead]
        d.storageMode = .shared
        guard let target = gpu.device.makeTexture(descriptor: d), let buffer = gpu.queue.makeCommandBuffer(),
              encode(t: Float(t), into: target, buffer: buffer) else { return nil }
        buffer.commit()
        buffer.waitUntilCompleted()
        let w = target.width, h = target.height
        var bytes = [UInt8](repeating: 0, count: w * h * 4)
        target.getBytes(&bytes, bytesPerRow: w * 4, from: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0)
        guard let space = layer.colorspace,
              let ctx = CGContext(data: &bytes, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: space,
                                  bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else { return nil }
        return ctx.makeImage()
    }

    private func encode(t: Float, into target: MTLTexture, buffer: MTLCommandBuffer) -> Bool {
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = target
        pass.colorAttachments[0].loadAction = .clear
        pass.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        pass.colorAttachments[0].storeAction = .store
        if let depth {
            pass.depthAttachment.texture = depth
            pass.depthAttachment.loadAction = .clear
            pass.depthAttachment.clearDepth = 1
            pass.depthAttachment.storeAction = .dontCare
        }
        guard let encoder = buffer.makeRenderCommandEncoder(descriptor: pass) else { return false }
        let cell: Float = 3
        let cols = Int32((size.width / CGFloat(cell)).rounded(.up)), rows = Int32((size.height / CGFloat(cell)).rounded(.up))
        var u = CoverUniforms(size: SIMD2(Float(size.width), Float(size.height)), origin: SIMD2(Float(origin.x), Float(origin.y)),
                              notch: SIMD2(Float(notch.x), Float(notch.y)), t: t, seed: seed, scale: Float(scale), cell: cell, cols: cols, rows: rows, inner: Float(inner))
        encoder.setVertexBytes(&u, length: MemoryLayout<CoverUniforms>.stride, index: 0)
        encoder.setFragmentBytes(&u, length: MemoryLayout<CoverUniforms>.stride, index: 0)
        encoder.setVertexTexture(picture, index: 0)
        encoder.setFragmentTexture(picture, index: 0)
        var ok = true
        switch style {
        case .burn, .melt, .ripple, .pixels, .curl:
            guard let pipe = gpu.pipeline("f_\(style.rawValue)", vertex: "v_full") else { ok = false; break }
            encoder.setRenderPipelineState(pipe)
            encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        case .snap:
            guard let pipe = gpu.pipeline("f_dust", vertex: "v_dust") else { ok = false; break }
            encoder.setRenderPipelineState(pipe)
            encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 6, instanceCount: Int(cols * rows))
        case .shatter:
            guard let pipe = gpu.pipeline("f_shard", vertex: "v_shard"), let shards else { ok = false; break }
            encoder.setRenderPipelineState(pipe)
            encoder.setVertexBuffer(shards.buffer, offset: 0, index: 1)
            encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: shards.count)
        case .genie:
            guard let pipe = gpu.pipeline("f_mesh", vertex: "v_genie"), let mesh else { ok = false; break }
            encoder.setRenderPipelineState(pipe)
            encoder.setVertexBuffer(mesh.vertices, offset: 0, index: 1)
            encoder.drawIndexedPrimitives(type: .triangle, indexCount: mesh.count, indexType: .uint32, indexBuffer: mesh.indices, indexBufferOffset: 0)
        case .cloth:
            guard let pipe = gpu.pipeline("f_mesh", vertex: "v_cloth", depth: true), let mesh, let cloth, let sprite = gpu.pipeline("f_sprite", vertex: "v_sprite", depth: true) else { ok = false; break }
            cloth.write(into: mesh.vertices)
            encoder.setRenderPipelineState(pipe)
            encoder.setDepthStencilState(gpu.depthState)
            encoder.setVertexBuffer(mesh.vertices, offset: 0, index: 1)
            encoder.drawIndexedPrimitives(type: .triangle, indexCount: mesh.count, indexType: .uint32, indexBuffer: mesh.indices, indexBufferOffset: 0)
            // The hand and its sleeve over the cloth, always.
            encoder.setRenderPipelineState(sprite)
            encoder.setDepthStencilState(gpu.overState)
            for var s in cloth.sprites() {
                encoder.setVertexBytes(&s, length: MemoryLayout<CoverSprite>.stride, index: 1)
                encoder.setFragmentBytes(&s, length: MemoryLayout<CoverSprite>.stride, index: 1)
                if let hand { encoder.setFragmentTexture(hand, index: 1) }
                encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 6)
            }
        }
        encoder.endEncoding()
        return ok
    }
}

// ---- the cloth: a sheet over the window, pinched by a hand from the camera and pulled up into it ----

// Verlet, in points (y down): particles on a grid, each pinned to the window until the pull's tension reaches it (a
// constraint of its stretched past `peel`); constraints that only keep it from stretching (it bunches freely: its folds
// drawn from how much, `write`). The hand: down from the camera to the sheet's top middle, a pinch, then up into the
// camera, faster and faster, the sheet after it; near the top it's drawn in toward the camera.
@MainActor
final class CoverCloth {
    static let downUntil = 0.2, pinchAt = 0.22, pullFrom = 0.28
    let cols = 40, rows = 27
    private let size: CGSize
    private let notch: CGPoint
    private var pos: [SIMD2<Float>]
    private var prev: [SIMD2<Float>]
    private let rest: [SIMD2<Float>]
    private var pinned: [Bool]
    private var grabbed: [Int] = []
    private var grabOffsets: [SIMD2<Float>] = []
    private let links: [(Int, Int, Float)]
    private let grab: SIMD2<Float>
    private(set) var handAt: SIMD2<Float>
    private var t: Double = 0
    var time: Double { t }
    // The hand's art (HandArt): its size in points, its pinch's spot in it.
    static let handSize = SIMD2<Float>(105, 157.5)
    static let pinchIn = SIMD2<Float>(52, 141)

    init(size: CGSize, notch: CGPoint) {
        self.size = size
        self.notch = notch
        let w = Float(size.width), h = Float(size.height)
        var r: [SIMD2<Float>] = []
        for j in 0..<rows { for i in 0..<cols { r.append(SIMD2(Float(i) / Float(cols - 1) * w, Float(j) / Float(rows - 1) * h)) } }
        rest = r
        pos = r
        prev = r
        // (The sheet hangs from its top edge; the rest of it free under it.)
        let topRow = cols
        pinned = (0..<r.count).map { $0 < topRow }
        var l: [(Int, Int, Float)] = []
        let width = cols
        let at = { (i: Int, j: Int) in j * width + i }
        for j in 0..<rows {
            for i in 0..<cols {
                let a = at(i, j)
                for (di, dj) in [(1, 0), (0, 1), (1, 1), (-1, 1), (2, 0), (0, 2)] {
                    let (ni, nj) = (i + di, j + dj)
                    guard ni >= 0, ni < cols, nj < rows else { continue }
                    let b = at(ni, nj)
                    l.append((a, b, simd_distance(r[a], r[b])))
                }
            }
        }
        links = l
        grab = SIMD2(Float(notch.x), min(h * 0.12, 70))
        handAt = SIMD2(Float(notch.x), -CoverCloth.handSize.y)
    }

    private static func ease(_ x: Double) -> Double { x * x * (3 - 2 * x) }

    // Where the hand's pinch is at `t`.
    private func hand(at t: Double) -> SIMD2<Float> {
        let top = SIMD2<Float>(Float(notch.x), Float(notch.y) - 24)
        if t < CoverCloth.downUntil {
            let k = Float(CoverCloth.ease(t / CoverCloth.downUntil))
            return top + (grab - top) * k
        }
        if t < CoverCloth.pullFrom { return grab }
        // Up, faster and faster, far enough that the sheet's bottom follows it out of the window.
        let k = Float(min(1, (t - CoverCloth.pullFrom) / (1 - CoverCloth.pullFrom)))
        let far = Float(size.height) * 1.5 + 220
        return SIMD2(grab.x, grab.y - far * pow(k, 2.1))
    }

    func step(t: Double, dt: Double, duration: Double) {
        self.t = t
        handAt = hand(at: t)
        guard t >= CoverCloth.pinchAt else { return }
        if grabbed.isEmpty {
            // The pinch: the sheet's particles near the hand taken (the nearest at least), drawn in to it.
            for k in pos.indices where simd_distance(rest[k], grab) < 46 { grabbed.append(k) }
            if grabbed.isEmpty, let k = pos.indices.min(by: { simd_distance(rest[$0], grab) < simd_distance(rest[$1], grab) }) { grabbed = [k] }
            grabOffsets = grabbed.map { rest[$0] - grab }
            for k in grabbed { pinned[k] = false }
        }
        let gather = Float(min(1, (t - CoverCloth.pinchAt) / 0.08))
        let steps = 3
        let h = Float(dt) / Float(steps)
        let gravity = SIMD2<Float>(0, 1500)
        let notchX = Float(notch.x)
        // The top edge unhooked out from the pinch once the pull starts, as fast as it pulls (anything left let go late:
        // the sheet always comes off by its end).
        let letAll = t > 0.8
        if t > CoverCloth.pullFrom {
            let reach = Float((t - CoverCloth.pullFrom) * duration) * 1900
            for k in 0..<cols where pinned[k] && abs(rest[k].x - grab.x) < reach { pinned[k] = false }
        }
        for _ in 0..<steps {
            for k in pos.indices where !pinned[k] || letAll {
                pinned[k] = false
                let v = (pos[k] - prev[k]) * 0.985
                prev[k] = pos[k]
                pos[k] += v + gravity * h * h
                // Into the camera: once above the window's top, drawn in toward it.
                let y = pos[k].y - Float(notch.y)
                if y < 0 { pos[k].x += (notchX - pos[k].x) * min(0.45, -y / 220) }
            }
            for (n, k) in grabbed.enumerated() {
                let p = handAt + grabOffsets[n] * (1 - 0.8 * gather)
                prev[k] = pos[k]
                pos[k] = p
            }
            for _ in 0..<14 {
                for (a, b, len) in links {
                    let d = pos[b] - pos[a]
                    let dist = simd_length(d)
                    guard dist > len, dist > 0 else { continue }
                    // (The top edge let go where the pull stretches it hard: the peel.)
                    if pinned[a] && dist > len * 1.35 { pinned[a] = false }
                    if pinned[b] && dist > len * 1.35 { pinned[b] = false }
                    let fa: Float = pinned[a] ? 0 : 1, fb: Float = pinned[b] ? 0 : 1
                    let total = fa + fb
                    guard total > 0 else { continue }
                    let corr = d * ((dist - len) / dist / total)
                    pos[a] += corr * fa
                    pos[b] -= corr * fb
                }
                for (n, k) in grabbed.enumerated() { pos[k] = handAt + grabOffsets[n] * (1 - 0.8 * gather) }
            }
        }
    }

    // The mesh's vertices: each particle's place, its height out of the window where the sheet bunches (its folds), its
    // shade from the light up and to the left; flat (as at the start) exactly the picture.
    func write(into buffer: MTLBuffer) {
        let v = buffer.contents().bindMemory(to: CoverMeshVertex.self, capacity: pos.count)
        let dx = Float(size.width) / Float(cols - 1), dy = Float(size.height) / Float(rows - 1)
        var z = [Float](repeating: 0, count: pos.count)
        for j in 0..<rows {
            for i in 0..<cols {
                let k = j * cols + i
                let l = pos[j * cols + max(0, i - 1)], r = pos[j * cols + min(cols - 1, i + 1)]
                let u = pos[max(0, j - 1) * cols + i], d = pos[min(rows - 1, j + 1) * cols + i]
                let sx = simd_distance(l, r) / (dx * Float(min(cols - 1, i + 1) - max(0, i - 1)))
                let sy = simd_distance(u, d) / (dy * Float(min(rows - 1, j + 1) - max(0, j - 1)))
                let bunch = max(0, 1 - sx) + max(0, 1 - sy)
                // Its folds: ridges across the sheet, standing up as far as it's bunched there.
                let ridge = 0.6 + 0.4 * sin(rest[k].x / 23 + rest[k].y / 37 + Float(i % 3))
                z[k] = min(160, bunch * 120 * ridge)
            }
        }
        let light = simd_normalize(SIMD3<Float>(-0.35, -0.5, 1))
        for j in 0..<rows {
            for i in 0..<cols {
                let k = j * cols + i
                let zl = z[j * cols + max(0, i - 1)], zr = z[j * cols + min(cols - 1, i + 1)]
                let zu = z[max(0, j - 1) * cols + i], zd = z[min(rows - 1, j + 1) * cols + i]
                let n = simd_normalize(SIMD3<Float>(-(zr - zl) / (2 * dx), -(zd - zu) / (2 * dy), 1))
                let shade = min(1.12, max(0.35, simd_dot(n, light) / light.z))
                v[k] = CoverMeshVertex(p: SIMD4(pos[k].x, pos[k].y, z[k], shade), uv: SIMD2(rest[k].x / Float(size.width), rest[k].y / Float(size.height)))
            }
        }
    }

    // The hand (its pinch at `handAt`, a little closed as it pinches) and its sleeve back up to the camera.
    func sprites() -> [CoverSprite] {
        let s = CoverCloth.handSize
        let closing: Float = t >= CoverCloth.pinchAt ? 0.94 : 1
        let topLeft = handAt - CoverCloth.pinchIn * SIMD2(1, closing)
        let handRect = SIMD4<Float>(topLeft.x, topLeft.y, s.x, s.y * closing)
        // (The sleeve: from above the window down into the hand's own, its width.)
        let sleeveTop = Float(notch.y) - 400
        let sleeve = SIMD4<Float>(topLeft.x + 24, sleeveTop, s.x - 48, max(0, topLeft.y + 12 - sleeveTop))
        return [CoverSprite(rect: sleeve, color: SIMD4(0.05, 0.05, 0.06, 1), solid: 1), CoverSprite(rect: handRect, color: SIMD4(1, 1, 1, 1), solid: 0)]
    }
}

// ---- the GPU: one device, queue and shader library for Margin.app, made once (in the background as Margin starts) ----

@MainActor
final class CoverGPU {
    // Nil: no Metal device, or its shaders didn't compile (the circle every time).
    static let shared: CoverGPU? = CoverGPU()
    let device: MTLDevice
    let queue: MTLCommandQueue
    private let library: MTLLibrary
    private var pipelines: [String: MTLRenderPipelineState] = [:]
    let depthState: MTLDepthStencilState
    let overState: MTLDepthStencilState
    private var handArt: (scale: CGFloat, texture: MTLTexture)?
    private(set) static var compileError: String?

    private init?() {
        guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue() else { return nil }
        do {
            library = try device.makeLibrary(source: CoverShaders.source, options: nil)
        } catch {
            CoverGPU.compileError = "\(error)"
            return nil
        }
        self.device = device
        self.queue = queue
        let d = MTLDepthStencilDescriptor()
        d.depthCompareFunction = .lessEqual
        d.isDepthWriteEnabled = true
        guard let depthState = device.makeDepthStencilState(descriptor: d) else { return nil }
        let o = MTLDepthStencilDescriptor()
        o.depthCompareFunction = .always
        o.isDepthWriteEnabled = false
        guard let overState = device.makeDepthStencilState(descriptor: o) else { return nil }
        self.depthState = depthState
        self.overState = overState
    }

    // A render pipeline of the library's functions, premultiplied alpha over what's under it; made once each.
    func pipeline(_ fragment: String, vertex: String, depth: Bool = false) -> MTLRenderPipelineState? {
        let key = "\(vertex)/\(fragment)/\(depth)"
        if let p = pipelines[key] { return p }
        guard let v = library.makeFunction(name: vertex), let f = library.makeFunction(name: fragment) else { return nil }
        let d = MTLRenderPipelineDescriptor()
        d.vertexFunction = v
        d.fragmentFunction = f
        let c = d.colorAttachments[0]!
        c.pixelFormat = .bgra8Unorm
        c.isBlendingEnabled = true
        c.rgbBlendOperation = .add
        c.alphaBlendOperation = .add
        c.sourceRGBBlendFactor = .one
        c.sourceAlphaBlendFactor = .one
        c.destinationRGBBlendFactor = .oneMinusSourceAlpha
        c.destinationAlphaBlendFactor = .oneMinusSourceAlpha
        if depth { d.depthAttachmentPixelFormat = .depth16Unorm }
        guard let p = try? device.makeRenderPipelineState(descriptor: d) else { return nil }
        pipelines[key] = p
        return p
    }

    // Every style's pipeline made (Margin's start, in the background of its first switch: none made while one runs).
    func warm() {
        for style in CoverStyle.allCases {
            switch style {
            case .burn, .melt, .ripple, .pixels, .curl: _ = pipeline("f_\(style.rawValue)", vertex: "v_full")
            case .snap: _ = pipeline("f_dust", vertex: "v_dust")
            case .shatter: _ = pipeline("f_shard", vertex: "v_shard")
            case .genie: _ = pipeline("f_mesh", vertex: "v_genie")
            case .cloth: _ = pipeline("f_mesh", vertex: "v_cloth", depth: true); _ = pipeline("f_sprite", vertex: "v_sprite", depth: true)
            }
        }
    }

    // The picture as a texture, premultiplied, in its own colour space (drawn into a bitmap of it: nothing converted).
    func texture(of image: CGImage) -> MTLTexture? {
        let w = image.width, h = image.height
        guard w > 0, h > 0 else { return nil }
        let space = image.colorSpace.flatMap { $0.model == .rgb ? $0 : nil } ?? CGColorSpace(name: CGColorSpace.sRGB)!
        guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: space,
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue) else { return nil }
        ctx.setBlendMode(.copy)
        ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        guard let data = ctx.data else { return nil }
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: w, height: h, mipmapped: false)
        d.usage = .shaderRead
        d.storageMode = .shared
        guard let t = device.makeTexture(descriptor: d) else { return nil }
        t.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0, withBytes: data, bytesPerRow: w * 4)
        return t
    }

    func depthTexture(width: Int, height: Int) -> MTLTexture? {
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .depth16Unorm, width: width, height: height, mipmapped: false)
        d.usage = .renderTarget
        d.storageMode = .private
        return device.makeTexture(descriptor: d)
    }

    // A grid mesh over the window: (cols + 1) × (rows + 1) vertices at rest, two triangles a cell.
    func grid(cols: Int, rows: Int, size: CGSize) -> (vertices: MTLBuffer, indices: MTLBuffer, count: Int)? {
        var v: [CoverMeshVertex] = []
        for j in 0...rows {
            for i in 0...cols {
                let uv = SIMD2<Float>(Float(i) / Float(cols), Float(j) / Float(rows))
                v.append(CoverMeshVertex(p: SIMD4(uv.x * Float(size.width), uv.y * Float(size.height), 0, 1), uv: uv))
            }
        }
        var idx: [UInt32] = []
        for j in 0..<rows {
            for i in 0..<cols {
                let a = UInt32(j * (cols + 1) + i), b = a + 1, c = a + UInt32(cols + 1), d = c + 1
                idx += [a, b, c, c, b, d]
            }
        }
        guard let vb = device.makeBuffer(bytes: v, length: v.count * MemoryLayout<CoverMeshVertex>.stride, options: .storageModeShared),
              let ib = device.makeBuffer(bytes: idx, length: idx.count * MemoryLayout<UInt32>.stride, options: .storageModeShared) else { return nil }
        return (vb, ib, idx.count)
    }

    // Glass shards: a grid's points moved about (inside), each cell two triangles split one way or the other.
    func shards(size: CGSize, seed: Float) -> (buffer: MTLBuffer, count: Int)? {
        let gx = 20, gy = 13
        let w = Float(size.width), h = Float(size.height)
        var rng = SplitMix(seed: UInt64(seed * 1000) + 7)
        var pts: [SIMD2<Float>] = []
        for j in 0...gy {
            for i in 0...gx {
                var p = SIMD2<Float>(Float(i) / Float(gx) * w, Float(j) / Float(gy) * h)
                if i > 0 && i < gx { p.x += (rng.unit() - 0.5) * 0.8 * w / Float(gx) }
                if j > 0 && j < gy { p.y += (rng.unit() - 0.5) * 0.8 * h / Float(gy) }
                pts.append(p)
            }
        }
        var out: [CoverShardVertex] = []
        let bary: [SIMD4<Float>] = [SIMD4(1, 0, 0, 0), SIMD4(0, 1, 0, 0), SIMD4(0, 0, 1, 0)]
        func tri(_ a: SIMD2<Float>, _ b: SIMD2<Float>, _ c: SIMD2<Float>) {
            let centroid = (a + b + c) / 3
            let rnd = SIMD4<Float>(rng.unit(), rng.unit(), rng.unit(), rng.unit())
            for (n, p) in [a, b, c].enumerated() { out.append(CoverShardVertex(pos: p, centroid: centroid, rnd: rnd, bary: bary[n])) }
        }
        for j in 0..<gy {
            for i in 0..<gx {
                let a = pts[j * (gx + 1) + i], b = pts[j * (gx + 1) + i + 1], c = pts[(j + 1) * (gx + 1) + i], d = pts[(j + 1) * (gx + 1) + i + 1]
                if rng.unit() < 0.5 { tri(a, b, c); tri(c, b, d) } else { tri(a, b, d); tri(a, d, c) }
            }
        }
        guard let buf = device.makeBuffer(bytes: out, length: out.count * MemoryLayout<CoverShardVertex>.stride, options: .storageModeShared) else { return nil }
        return (buf, out.count)
    }

    func handTexture(scale: CGFloat) -> MTLTexture? {
        if let art = handArt, art.scale == scale { return art.texture }
        guard let image = HandArt.image(scale: scale * 0.75), let t = texture(of: image) else { return nil }
        handArt = (scale, t)
        return t
    }
}

// A small seeded random source (the shards' layout differs each time, the same through one effect).
struct SplitMix {
    var state: UInt64
    init(seed: UInt64) { state = seed }
    mutating func next() -> UInt64 {
        state &+= 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return z ^ (z >> 31)
    }
    mutating func unit() -> Float { Float(next() >> 40) / Float(1 << 24) }
}

// The cloth's hand: a cartoon glove reaching down, thumb and finger pinching at its bottom, its black sleeve (the camera
// housing's) above it. Drawn by Core Graphics on a 140 × 210 canvas (y down), its pinch at (69, 188).
enum HandArt {
    static func image(scale: CGFloat) -> CGImage? {
        let w = 140.0, h = 210.0
        guard let space = CGColorSpace(name: CGColorSpace.sRGB),
              let ctx = CGContext(data: nil, width: Int(w * scale), height: Int(h * scale), bitsPerComponent: 8, bytesPerRow: 0, space: space,
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        ctx.scaleBy(x: scale, y: -scale)
        ctx.translateBy(x: 0, y: -h)
        func capsule(_ a: CGPoint, _ b: CGPoint, _ r: CGFloat) -> CGPath {
            let p = CGMutablePath()
            p.move(to: a)
            p.addLine(to: b)
            return p.copy(strokingWithWidth: r * 2, lineCap: .round, lineJoin: .round, miterLimit: 1)
        }
        let sleeve = CGPath(roundedRect: CGRect(x: 34, y: -40, width: 72, height: 70), cornerWidth: 10, cornerHeight: 10, transform: nil)
        let cuff = CGPath(roundedRect: CGRect(x: 26, y: 22, width: 88, height: 30), cornerWidth: 14, cornerHeight: 14, transform: nil)
        let palm = CGPath(roundedRect: CGRect(x: 30, y: 44, width: 82, height: 76), cornerWidth: 32, cornerHeight: 32, transform: nil)
        let curled = [capsule(CGPoint(x: 96, y: 92), CGPoint(x: 114, y: 96), 9.5), capsule(CGPoint(x: 96, y: 110), CGPoint(x: 112, y: 114), 9.5),
                      capsule(CGPoint(x: 94, y: 127), CGPoint(x: 106, y: 130), 9)]
        let index = capsule(CGPoint(x: 82, y: 112), CGPoint(x: 74, y: 180), 10)
        let thumb = capsule(CGPoint(x: 40, y: 98), CGPoint(x: 64, y: 176), 10.5)
        let ink = CGColor(srgbRed: 0.13, green: 0.12, blue: 0.16, alpha: 1)
        let white = CGColor(gray: 0.985, alpha: 1)
        guard let shade = CGGradient(colorsSpace: space, colors: [CGColor(srgbRed: 0.78, green: 0.8, blue: 0.86, alpha: 0), CGColor(srgbRed: 0.72, green: 0.74, blue: 0.82, alpha: 0.9)] as CFArray,
                                     locations: [0.45, 1]) else { return nil }
        ctx.setFillColor(CGColor(srgbRed: 0.05, green: 0.05, blue: 0.06, alpha: 1))
        ctx.addPath(sleeve)
        ctx.fillPath()
        ctx.setStrokeColor(ink)
        ctx.setLineWidth(6)
        ctx.setLineJoin(.round)
        for s in [palm, cuff] + curled { ctx.addPath(s); ctx.strokePath() }
        for s in [palm] + curled { ctx.addPath(s); ctx.setFillColor(white); ctx.fillPath() }
        ctx.saveGState()
        for s in [palm] + curled { ctx.addPath(s) }
        ctx.clip()
        ctx.drawLinearGradient(shade, start: CGPoint(x: 30, y: 60), end: CGPoint(x: 120, y: 150), options: [])
        ctx.restoreGState()
        ctx.setStrokeColor(ink.copy(alpha: 0.8) ?? ink)
        ctx.setLineWidth(3)
        ctx.setLineCap(.round)
        for s in curled { ctx.addPath(s); ctx.strokePath() }
        for s in [thumb, index] {
            ctx.setLineWidth(5)
            ctx.setStrokeColor(ink)
            ctx.addPath(s)
            ctx.strokePath()
            ctx.addPath(s)
            ctx.setFillColor(white)
            ctx.fillPath()
        }
        ctx.saveGState()
        ctx.addPath(index)
        ctx.addPath(thumb)
        ctx.clip()
        ctx.drawLinearGradient(shade, start: CGPoint(x: 40, y: 100), end: CGPoint(x: 100, y: 190), options: [])
        ctx.restoreGState()
        ctx.addPath(cuff)
        ctx.setFillColor(CGColor(gray: 0.95, alpha: 1))
        ctx.fillPath()
        ctx.setLineWidth(4.5)
        ctx.setStrokeColor(ink)
        ctx.addPath(cuff)
        ctx.strokePath()
        ctx.setLineWidth(2.5)
        for x in [52.0, 70, 88] { ctx.move(to: CGPoint(x: x, y: 27)); ctx.addLine(to: CGPoint(x: x, y: 47)) }
        ctx.setStrokeColor(ink.copy(alpha: 0.55) ?? ink)
        ctx.strokePath()
        return ctx.makeImage()
    }
}

// An effect's clock: started at a time, stopped while it's held (the screen held still by a freeze: nothing drawn then
// is seen) and going on from where it was once it's let go. Seconds on the display's clock.
struct CoverClock {
    private(set) var started: CFTimeInterval = 0
    private var heldAt: CFTimeInterval?
    var held: Bool { heldAt != nil }
    mutating func start(at t: CFTimeInterval) {
        started = t
        if heldAt != nil { heldAt = t }
    }
    mutating func hold(at t: CFTimeInterval) { if heldAt == nil { heldAt = t } }
    mutating func letGo(at t: CFTimeInterval) {
        guard let at = heldAt else { return }
        heldAt = nil
        started += max(0, t - at)
    }
    // The seconds it has run at `t`, those held not counted (as it stood, while held).
    func elapsed(at t: CFTimeInterval) -> CFTimeInterval { max(0, (heldAt ?? t) - started) }
}
