// The cover's effects' shaders (CoverEffects.swift), Metal Shading Language compiled as Margin.app starts (no Metal
// build step: a library of Swift files). Everything in points, top left, as the page says it; the picture's texture
// premultiplied, sampled with a 0-1 spot from its top left; each fragment premultiplied, over what's under it. At t = 0
// each draws the picture exactly as it is.
enum CoverShaders {
    static let source = #"""
#include <metal_stdlib>
using namespace metal;

struct U { float2 size; float2 origin; float2 notch; float t; float seed; float scale; float cell; int cols; int rows; float inner; };
struct MeshV { float4 p; float2 uv; float2 pad; };
struct ShardV { float2 pos; float2 centroid; float4 rnd; float4 bary; };
struct Sprite { float4 rect; float4 color; float solid; float3 pad; };

constexpr sampler smp(filter::linear, address::clamp_to_zero);

static float hash12(float2 p) { float3 p3 = fract(float3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
static float2 hash22(float2 p) { float3 p3 = fract(float3(p.xyx) * float3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
static float vnoise(float2 p) {
  float2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + float2(1, 0)), u.x), mix(hash12(i + float2(0, 1)), hash12(i + float2(1, 1)), u.x), u.y);
}
static float fbm(float2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
static float4 clipOf(float2 p, constant U& u) { return float4(p.x / u.size.x * 2.0 - 1.0, 1.0 - p.y / u.size.y * 2.0, 0.0, 1.0); }
// How far the window's farthest corner is from a point.
static float farFrom(float2 o, float2 s) { return max(max(length(o), length(o - float2(s.x, 0))), max(length(o - float2(0, s.y)), length(o - s))); }
// How far out a point is from the card (0 at its edge, about: the biggest circle in it, `inner`), 1 at the farthest corner.
static float outFrom(float2 p, constant U& u) { float far = farFrom(u.origin, u.size); return clamp((length(p - u.origin) - u.inner) / max(1.0, far - u.inner), 0.0, 1.0); }
static float4 over(float4 top, float4 under) { return top + under * (1.0 - top.a); }

// ---- a full-window triangle (burn, melt, ripple, pixels, curl) ----
struct FOut { float4 pos [[position]]; float2 uv; };
vertex FOut v_full(uint vid [[vertex_id]]) {
  float2 q = float2((vid << 1) & 2, vid & 2);
  FOut o; o.pos = float4(q * float2(2, -2) + float2(-1, 1), 0, 1); o.uv = q; return o;
}

// Paper burning away from the card: a charred band, then its glowing edge, a little glow past it on what's under.
fragment float4 f_burn(FOut in [[stage_in]], constant U& u [[buffer(0)]], texture2d<float> tex [[texture(0)]]) {
  float2 p = in.uv * u.size;
  float d = outFrom(p, u);
  float n = fbm(p / 85.0 + u.seed) - 0.5;
  float t = u.t;
  float front = -0.32 + t * 1.55;
  float x = d + n * 0.35 - front;
  float4 c = tex.sample(smp, in.uv);
  float flick = 0.7 + 0.3 * vnoise(p / 9.0 + float2(t * 40.0, u.seed));
  float3 ember = float3(1.0, 0.48, 0.1) * flick;
  if (x <= 0.0) {
    float glow = (1.0 - smoothstep(0.0, 0.02, -x)) * 0.55 * c.a;
    return float4(ember * glow, glow);
  }
  float charred = 1.0 - smoothstep(0.0, 0.075, x);
  float3 rgb = mix(c.rgb, float3(0.1, 0.055, 0.03) * c.a, charred * 0.9);
  float edge = 1.0 - smoothstep(0.0, 0.016, x);
  rgb = mix(rgb, ember * c.a, edge);
  return float4(rgb, c.a);
}

// Running down: each column its own speed (a few narrow drips faster), stretched as it goes, darker at its top.
fragment float4 f_melt(FOut in [[stage_in]], constant U& u [[buffer(0)]], texture2d<float> tex [[texture(0)]]) {
  float2 uv = in.uv;
  float col = vnoise(float2(uv.x * 13.0 + u.seed, 0.5));
  float drip = pow(vnoise(float2(uv.x * 64.0 + u.seed * 3.0, 1.7)), 3.0);
  float speed = 0.5 + 0.6 * col + 0.9 * drip;
  float delay = 0.22 * (1.0 - col);
  float s = clamp((u.t - delay) / (1.0 - delay), 0.0, 1.0);
  float off = s * s * (1.05 + 0.65 * speed);
  float y = (uv.y - off) / (1.0 + 0.5 * off * speed);
  if (y < 0.0) return float4(0);
  float wob = sin(uv.y * 40.0 + u.t * 9.0 + u.seed) * 0.0015 * off;
  float4 c = tex.sample(smp, float2(uv.x + wob, y));
  float wet = (1.0 - smoothstep(0.0, 0.05, y)) * smoothstep(0.0, 0.04, off);
  c.rgb *= 1.0 - 0.3 * wet;
  c.rgb += float3(0.18) * c.a * wet * (1.0 - smoothstep(0.0, 0.015, y));
  return c;
}

// A drop at the card: rings running out, the picture bent by them and dissolving behind them, their crests catching light.
fragment float4 f_ripple(FOut in [[stage_in]], constant U& u [[buffer(0)]], texture2d<float> tex [[texture(0)]]) {
  float2 p = in.uv * u.size;
  float2 dv = p - u.origin;
  float d = length(dv);
  float dn = outFrom(p, u);
  float t = u.t;
  float front = -0.18 + t * 1.4;
  float amp = 16.0 * sin(min(t, 1.0) * 3.14159);
  float wave = sin(max(0.0, d - u.inner) / 17.0 - t * 26.0) * exp(-abs(dn - front) * 5.0);
  float2 dir = d > 0.0 ? dv / d : float2(0);
  float4 c = tex.sample(smp, (p + dir * wave * amp) / u.size);
  float x = dn + (vnoise(p / 55.0 + u.seed) - 0.5) * 0.12 - front;
  float a = smoothstep(0.0, 0.06, x);
  c.rgb += float3(pow(max(0.0, wave), 6.0) * 0.4 * amp / 16.0) * c.a;
  return c * a;
}

// Pixels: the picture in blocks growing to 32 points, then each block shrinking away, from the card out.
fragment float4 f_pixels(FOut in [[stage_in]], constant U& u [[buffer(0)]], texture2d<float> tex [[texture(0)]]) {
  float2 p = in.uv * u.size;
  float t = u.t;
  float grow = smoothstep(0.0, 0.45, t);
  float b = max(1.0 / u.scale, 32.0 * grow * grow);
  if (b <= 1.0 / u.scale + 0.001) return tex.sample(smp, in.uv);
  float2 id = floor(p / b);
  float4 c = tex.sample(smp, (id + 0.5) * b / u.size);
  float2 fid = floor(p / 32.0);
  float2 local = fract(p / 32.0) - 0.5;
  float dn = outFrom((fid + 0.5) * 32.0, u);
  float go = 0.45 + 0.42 * (0.55 * hash12(fid + u.seed) + 0.45 * dn);
  float k = 1.0 - smoothstep(go, go + 0.12, t);
  if (t >= 0.45 && (abs(local.x) > 0.5 * k || abs(local.y) > 0.5 * k)) return float4(0);
  return c;
}

// The paper of the page at its own place s0 along the peel (its texture there; nothing past the window's edges).
static float4 curlAt(texture2d<float> tex, float2 q, float2 n, float s, float s0, float2 size) {
  float2 q0 = q + n * (s0 - s);
  if (q0.x < 0.0 || q0.y < 0.0 || q0.x > size.x || q0.y > size.y) return float4(0);
  return tex.sample(smp, q0 / size);
}

// A page peeled off from the bottom right corner: rolled over a cylinder whose axis runs across, then folded back flat;
// its back pale paper, a soft shadow on what's under.
fragment float4 f_curl(FOut in [[stage_in]], constant U& u [[buffer(0)]], texture2d<float> tex [[texture(0)]]) {
  float2 q = in.uv * u.size;
  float2 n = normalize(u.size);
  float smax = dot(u.size, n);
  float r = 0.075 * max(u.size.x, u.size.y);
  float t = u.t;
  float e = t * t * (3.0 - 2.0 * t);
  float L = mix(smax + 1.0, -3.14159 * r * 0.5 - 0.04 * smax, e);
  float s = dot(q, n);
  float d = s - L;
  float4 paper = float4(0.95, 0.95, 0.96, 1.0);
  float4 outc = d < 0.0 ? curlAt(tex, q, n, s, s, u.size) : float4(0);
  if (d < 0.0) outc.rgb *= 1.0 - 0.18 * (1.0 - smoothstep(0.0, r * 0.8, -d)) * smoothstep(0.0, 0.04, e);
  if (d >= 0.0 && d <= r) {
    float th1 = asin(d / r);
    float4 front = curlAt(tex, q, n, s, L + r * th1, u.size);
    front.rgb *= 0.78 + 0.22 * cos(th1);
    outc = over(front, outc);
    float th2 = 3.14159 - th1;
    float4 back = curlAt(tex, q, n, s, L + r * th2, u.size);
    back = float4(mix(back.rgb, paper.rgb * back.a, 0.8), back.a);
    back.rgb *= 0.72 + 0.28 * sin(th2);
    outc = over(back, outc);
  }
  if (d < 0.0) {
    float4 flap = curlAt(tex, q, n, s, L + 3.14159 * r - d, u.size);
    flap = float4(mix(flap.rgb, paper.rgb * flap.a, 0.8), flap.a);
    flap.rgb *= 0.9;
    outc = over(flap, outc);
  }
  if (d > 0.0) {
    float sh = 0.28 * exp(-max(0.0, d - r) / (r * 0.6)) * (1.0 - smoothstep(0.85, 1.0, t));
    outc = over(outc, float4(0, 0, 0, sh));
  }
  return outc;
}

// ---- snap: the picture in 3-point cells, each blown off as dust, left to right in blotches ----
struct DOut { float4 pos [[position]]; float2 uv; float fade; float dusty; };
vertex DOut v_dust(uint vid [[vertex_id]], uint iid [[instance_id]], constant U& u [[buffer(0)]], texture2d<float> tex [[texture(0)]]) {
  int cx = int(iid) % u.cols, cy = int(iid) / u.cols;
  float2 cell = float2(u.cell);
  float2 p0 = float2(cx, cy) * cell;
  float2 centre = p0 + cell * 0.5;
  float2 corner = float2((vid == 1 || vid == 4 || vid == 5) ? 1.0 : 0.0, (vid == 2 || vid == 3 || vid == 5) ? 1.0 : 0.0);
  DOut o;
  o.uv = (p0 + corner * cell) / u.size;
  float alpha = 0.0;
  for (int k = 0; k < 5; k++) {
    float2 sp = k == 0 ? centre : p0 + cell * float2((k & 1) ? 0.85 : 0.15, (k & 2) ? 0.85 : 0.15);
    alpha = max(alpha, tex.sample(smp, sp / u.size, level(0)).a);
  }
  if (alpha < 0.003) { o.pos = float4(2, 2, 2, 1); o.fade = 0; o.dusty = 0; return o; }
  float r = hash12(float2(cx, cy) + u.seed);
  float2 uvc = centre / u.size;
  float blot = fbm(centre / 150.0 + u.seed);
  float start = 0.03 + 0.5 * clamp(uvc.x * 0.6 + (1.0 - uvc.y) * 0.1 + blot * 0.45 + r * 0.06 - 0.12, 0.0, 1.0);
  float p = clamp((u.t - start) / 0.45, 0.0, 1.0);
  float e = p * p;
  float2 wind = float2(0.92, -0.5);
  float2 drift = (wind * (0.35 + 0.65 * r) + (hash22(float2(cy, cx) + u.seed) - 0.5) * 0.9) * e * 280.0;
  float swirl = sin(centre.y / 38.0 + u.t * 7.0 + r * 6.283) * 20.0 * e;
  drift += float2(swirl * 0.3, swirl);
  float shrink = mix(1.0, 0.3 + 0.45 * r, smoothstep(0.0, 0.6, p));
  float2 pos = centre + drift + (corner - 0.5) * cell * shrink;
  o.pos = clipOf(pos, u);
  o.fade = 1.0 - smoothstep(0.3, 1.0, p);
  o.dusty = smoothstep(0.0, 0.3, p);
  return o;
}
fragment float4 f_dust(DOut in [[stage_in]], texture2d<float> tex [[texture(0)]]) {
  float4 c = tex.sample(smp, in.uv);
  float lum = dot(c.rgb, float3(0.3, 0.59, 0.11)) / max(c.a, 0.001);
  float3 dust = float3(0.56, 0.47, 0.37) * (0.55 + 0.6 * lum) * c.a;
  c.rgb = mix(c.rgb, dust, in.dusty * 0.75);
  return c * in.fade;
}

// ---- shatter: shards cracking from the card, then thrown off and falling, turning ----
struct SOut { float4 pos [[position]]; float2 uv; float3 bary; float shade; float alpha; float crack; };
static float2 rot(float2 v, float a) { float c = cos(a), s = sin(a); return float2(c * v.x - s * v.y, s * v.x + c * v.y); }
vertex SOut v_shard(uint vid [[vertex_id]], constant U& u [[buffer(0)]], const device ShardV* vs [[buffer(1)]]) {
  ShardV v = vs[vid];
  float2 c = v.centroid;
  float dn = outFrom(c, u);
  float crack = smoothstep(0.0, 0.08, u.t - dn * 0.14);
  float2 local = v.pos - c;
  float len = length(local);
  local *= max(0.0, 1.0 - 1.3 * crack / max(len, 1.0));
  float start = 0.1 + dn * 0.32;
  float tt = max(0.0, u.t - start) * 1.7;
  float2 away = normalize(c - u.origin + float2(0.001, 0.0));
  float2 vel = away * (160.0 + 240.0 * v.rnd.x) * (1.25 - dn) + float2((v.rnd.y - 0.5) * 140.0, -150.0 - 140.0 * v.rnd.z);
  float2 pos = c + vel * tt + float2(0.0, 2100.0) * tt * tt * 0.5;
  float ang = (v.rnd.w - 0.5) * 8.0 * tt;
  float flip = cos((v.rnd.x * 2.0 - 1.0) * 6.0 * tt);
  local = rot(local, ang);
  local.x *= flip;
  pos += local * (1.0 + 0.3 * tt * (1.0 - dn));
  SOut o;
  o.pos = clipOf(pos, u);
  o.uv = v.pos / u.size;
  o.bary = v.bary.xyz;
  o.shade = 0.82 + 0.18 * abs(flip);
  o.alpha = 1.0 - smoothstep(0.78, 1.0, u.t);
  o.crack = crack;
  return o;
}
fragment float4 f_shard(SOut in [[stage_in]], texture2d<float> tex [[texture(0)]]) {
  float4 c = tex.sample(smp, in.uv);
  c.rgb *= in.shade;
  float edge = min(min(in.bary.x, in.bary.y), in.bary.z);
  float hl = (1.0 - smoothstep(0.0, 0.04, edge)) * in.crack * 0.55;
  c.rgb += float3(hl) * c.a;
  return c * in.alpha;
}

// ---- meshes: genie (into the camera) and cloth ----
struct MOut { float4 pos [[position]]; float2 uv; float shade; };
vertex MOut v_genie(uint vid [[vertex_id]], constant U& u [[buffer(0)]], const device MeshV* vs [[buffer(1)]]) {
  float2 rest = vs[vid].uv * u.size;
  float t = u.t;
  float squeeze = smoothstep(0.0, 0.42, t);
  float slide = smoothstep(0.28, 1.0, t);
  float y = rest.y - slide * slide * (u.size.y + 60.0);
  float f = 1.0 - smoothstep(-40.0, u.size.y * 0.9, y);
  f = f * f * (3.0 - 2.0 * f);
  float neck = 36.0;
  float target = u.notch.x + (rest.x - u.size.x * 0.5) * (neck / u.size.x);
  float x = mix(rest.x, target, f * squeeze);
  MOut o; o.pos = clipOf(float2(x, y), u); o.uv = vs[vid].uv; o.shade = 1.0 - 0.22 * f * squeeze; return o;
}
vertex MOut v_cloth(uint vid [[vertex_id]], constant U& u [[buffer(0)]], const device MeshV* vs [[buffer(1)]]) {
  MeshV v = vs[vid];
  // (Nearer as it stands out of the window: a little bigger, about the window's middle.)
  float2 mid = u.size * 0.5;
  float2 p = mid + (v.p.xy - mid) * (1.0 + v.p.z / 1600.0);
  MOut o; o.pos = clipOf(p, u); o.pos.z = clamp(0.5 - v.p.z / 400.0, 0.0, 1.0); o.uv = v.uv; o.shade = v.p.w; return o;
}
fragment float4 f_mesh(MOut in [[stage_in]], texture2d<float> tex [[texture(0)]]) {
  float4 c = tex.sample(smp, in.uv);
  c.rgb = min(c.rgb * in.shade, float3(c.a));
  return c;
}

// ---- sprites: the cloth's hand and sleeve ----
struct POut { float4 pos [[position]]; float2 uv; };
vertex POut v_sprite(uint vid [[vertex_id]], constant U& u [[buffer(0)]], constant Sprite& s [[buffer(1)]]) {
  float2 corner = float2((vid == 1 || vid == 4 || vid == 5) ? 1.0 : 0.0, (vid == 2 || vid == 3 || vid == 5) ? 1.0 : 0.0);
  POut o; o.pos = clipOf(s.rect.xy + corner * s.rect.zw, u); o.pos.z = 0.0; o.uv = corner; return o;
}
fragment float4 f_sprite(POut in [[stage_in]], constant Sprite& s [[buffer(1)]], texture2d<float> art [[texture(1)]]) {
  if (s.solid > 0.5) return float4(s.color.rgb * s.color.a, s.color.a);
  return art.sample(smp, in.uv);
}
"""#
}
