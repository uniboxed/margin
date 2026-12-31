// Grows a nebula on the graphics card from its puffs of gas (puffs.mjs made the list). No picture is loaded.
// First the soft glow, then every puff laid on it, then grain finer than any puff. Drawn as sharp as the screen asks, and again for the part you zoom into.
const SIZES = [11, 7, 4.6, 3, 1.9, 1.2, .8], LONG = [1, 2, 3.6, 6.5, 13];
const CURVE = `vec4 curve(sampler2D t,vec2 u,float l){vec2 s=vec2(textureSize(t,int(l))),x=u*s-.5,f=fract(x);x-=f;vec2 f2=f*f,f3=f2*f,w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f2+3.*f3)/6.,w3=f3/6.,w2=1.-w0-w1-w3,a=w0+w1,b=w2+w3,p=(x-.5+w1/a)/s,q=(x+1.5+w3/b)/s;
return (textureLod(t,p,l)*a.x+textureLod(t,vec2(q.x,p.y),l)*b.x)*a.y+(textureLod(t,vec2(p.x,q.y),l)*a.x+textureLod(t,q,l)*b.x)*b.y;}`;
// win: the part being drawn, x y w h, 0 to 1 from the top left. The first row of a surface is the top of the nebula.
const GLOW = CURVE + `out vec4 o;uniform sampler2D B;uniform vec2 size;uniform vec4 win;void main(){o=vec4(curve(B,win.xy+gl_FragCoord.xy/size*win.zw,0.).rgb,1);}`;
const PUFF = [`uniform sampler2D L;uniform vec2 whole;uniform vec4 win;uniform float from;out vec2 e;out vec3 c;
void main(){int w=textureSize(L,0).x,i=(gl_InstanceID+int(from))*2;vec4 a=texelFetch(L,ivec2(i%w,i/w),0),b=texelFetch(L,ivec2(i%w+1,i/w),0);c=b.yzw;e=(vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.)*1.924;
vec2 l=e*1.41421*vec2(a.w*b.x,a.w),n=vec2(cos(a.z),sin(a.z)),q=(a.xy+.5+vec2(l.x*n.x-l.y*n.y,l.x*n.y+l.y*n.x))/whole;gl_Position=vec4((q-win.xy)/win.zw*2.-1.,0,1);}`,
  `in vec2 e;in vec3 c;out vec4 o;void main(){float r=dot(e,e);if(r>3.7)discard;o=vec4(c*exp(-r),0);}`];
const NOISE = `float h1(vec2 p){uvec2 q=uvec2(ivec2(p))*uvec2(1597334673u,3812015801u);uint n=(q.x^q.y)*1597334673u;n^=n>>15;n*=2246822519u;n^=n>>13;return float(n)/4294967295.;}
float ns(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*f*(f*(f*6.-15.)+10.);i+=4096.;return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y)*2.-1.;}
mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}vec2 bend(vec2 p){vec2 s=vec2(0);float a=.5;for(int i=0;i<4;i++){s+=a*vec2(ns(p),ns(p+vec2(51.7,19.3)));p=turn(1.1)*p*2.03+3.1;a*=.5;}return s;}`;
const GRAIN = NOISE + `out vec4 o;uniform vec2 size,whole;uniform vec4 win;uniform float field;
float dust(vec2 p,float k,float w){vec2 i=floor(p/k),f=p/k-i;float s=0.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 c=i+vec2(x,y)+4096.;float l=h1(c+.5);vec2 d=(f-vec2(x,y)-vec2(h1(c+vec2(911,37)),h1(c+vec2(71,503))))*k;s+=(.15+l*l*l*2.2)*exp(-dot(d,d)/w);}return s;}
void main(){vec2 p=(win.xy+gl_FragCoord.xy/size*win.zw)*whole;if(field>.5){o=vec4(dust(p,3.1,1.1)*1.5+dust(p+9.,1.9,.6)*.8,0,0,1);return;}vec2 q=p+bend(p/50.)*14.+bend(p/17.+9.)*4.;float s=0.,a=1.,w=1.;vec2 z=q/19.;
for(int i=0;i<6;i++){float n=1.-abs(ns(z))*1.7;n*=n*sign(n)*w;s+=n*a;w=clamp(n*1.7,0.,1.);a*=.7;z=turn(1.9)*z*1.93+7.7;}
o=vec4(s*.42+(ns(q/11.+20.)+.75*ns(q/5.3+3.)+.65*ns(q/2.6+8.)+.5*ns(q/1.4+1.)+.4*ns(q/.7+5.))*.62,0,0,1);}`;
const SPLIT = CURVE + `out vec4 o;uniform sampler2D A;uniform vec2 size;uniform float l;void main(){vec2 u=gl_FragCoord.xy/size;float a=texture(A,u).x,b=curve(A,u,floor(1.5+l)).x,c=curve(A,u,floor(3.5+l)).x;o=vec4((b-c)*2.6,(a-b)*3.2,0,0);}`;
const LAY = CURVE + NOISE + `out vec4 o;uniform sampler2D A,B,M,N;uniform vec2 size;uniform vec4 win;uniform float grain,dot_;void main(){vec2 u=gl_FragCoord.xy/size,q=win.xy+u*win.zw,e=dot_*1.3/size;vec3 c=texture(A,u).rgb;if(grain>0.)c+=clamp((c-.25*(texture(A,u+e).rgb+texture(A,u-e).rgb+texture(A,u+vec2(e.x,-e.y)).rgb+texture(A,u-vec2(e.x,-e.y)).rgb))*.5,-.025,.1);
if(grain>0.)c+=curve(N,q,0.).rgb*3.*dot(texture(B,u).xy,curve(M,q,0.).xy)*grain+(h1(gl_FragCoord.xy)-.5)/255.;c=clamp(c,0.,1.);o=vec4(mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)),1);}`;

export function grower(S) {
  const { gl, P, draw, target } = S;
  const ready = () => S.compile({ g_glow: GLOW, g_puff: PUFF, g_grain: GRAIN, g_split: SPLIT, g_lay: LAY }), showing = () => S.sim && !S.still, rest = () => showing() && new Promise(r => { setTimeout(r, 60); requestAnimationFrame(() => r()); }); // one bite a frame while another sky is showing, as fast as it can before the first
  const edges = (t, near, far) => { for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, far], [gl.TEXTURE_MAG_FILTER, near], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); return t; };
  function table(w, h, data) { // numbers for the shaders: whole ones exactly, soft ones (bytes) in between too
    const t = gl.createTexture(), exact = data instanceof Float32Array, f = exact ? gl.NEAREST : gl.LINEAR; gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, exact ? gl.RGBA32F : gl.RGBA8, w, h);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, exact ? gl.FLOAT : gl.UNSIGNED_BYTE, data); return edges(t, f, f);
  }
  // A finished surface the rest reads like any picture: 8 bits, light stored evenly.
  function plate(w, h, mips) {
    const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, gl.SRGB8_ALPHA8, w, h); edges(t, gl.LINEAR, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h, mip() { if (mips) { gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); } } };
  }
  const open = q => Math.sign(q) * (q / 127) ** 2 * 2.2, signed = v => v << 24 >> 24;
  async function fetched(url) {
    const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); let raw = new Uint8Array(await r.arrayBuffer());
    if (raw[0] === 31 && raw[1] === 139) raw = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); // some servers open it on the way
    const [kind, w, h, GW, GH, n, sw, sh, m, count, ZW, ZH] = new Uint32Array(raw.buffer.slice(0, 48)); let at = 48; const take = k => raw.subarray(at, at += k);
    const weave = (k, len) => { const o = new Uint8Array(len * 4).fill(255); for (let j = 0; j < k; j++) { const p = take(len); for (let i = 0; i < len; i++) o[i * 4 + j] = p[i]; } return o; };
    const puffs = async len => {
      const b = Array.from({ length: 9 }, () => take(len)), W = 2048, H = Math.max(1, Math.ceil(len * 2 / W)), o = new Float32Array(W * H * 4); let y = 0, was = -1;
      for (let i = 0; i < len; i++) { if (i % 16384 === 16383) await rest(); const c = b[4][i]; if (c !== was) { y = 0; was = c; } y += b[0][i] | b[1][i] << 8; const red = signed(b[6][i]), green = signed(red + b[7][i]), blue = signed(green + b[8][i]); const k = i * 8; o[k] = (b[2][i] | b[3][i] << 8) / 2; o[k + 1] = y / 2; o[k + 2] = b[5][i] * Math.PI / 128; o[k + 3] = SIZES[c >> 3]; o[k + 4] = LONG[c & 7]; o[k + 5] = open(red); o[k + 6] = open(green); o[k + 7] = open(blue); }
      return { len, W, H, o };
    };
    const g = GW * GH, body = weave(3, g), amp = weave(2, g), tint = weave(3, g), deep = weave(2, ZW * ZH), gas = await puffs(n), dots = await puffs(m), stars = Array.from({ length: 6 }, () => { const b = take(count * 2), o = new Uint16Array(count); for (let i = 0; i < count; i++) o[i] = b[i] | b[count + i] << 8; return o; });
    // Small dark puffs right behind a star are only the hole it left when the puffs were measured: leave them out.
    const by = new Set(), W = Math.ceil(w / 3); for (let i = 0; i < count; i++) { const x = Math.floor((stars[0][i] / 65535 * w + stars[2][i] / 2) / 3), y = Math.floor((stars[1][i] / 65535 * h + stars[3][i] / 2) / 3); for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) by.add((y + b) * W + x + a); }
    for (let i = 0, o = gas.o; i < n; i++) { const k = i * 8; if (o[k + 3] < 3.1 && o[k + 4] < 3 && o[k + 5] + o[k + 6] + o[k + 7] < 0 && by.has(Math.floor(o[k + 1] / 3) * W + Math.floor(o[k] / 3))) o[k + 5] = o[k + 6] = o[k + 7] = 0; }
    return { field: kind === 2 ? 1 : 0, w, h, GW, GH, body, amp, tint, deep, ZW, ZH, gas, dots, sw, sh, stars, count };
  }
  // The steps that lay the part `win` of the nebula on `out`, `some` puffs at a time, so the page never waits long.
  function* stages(G, out, win, some, grain = 1) {
    const { w, h } = out, size = [w, h], whole = [G.w, G.h], held = []; const make = o => { const t = target(w, h, 1, o); held.push(t); return t; }; let A, B, C;
    const bands = function* (pass, k = Math.min(some < 1e9 ? 8 : 1, 8)) { for (let i = 0; i < k; i++) yield () => { const y = Math.floor(h * i / k); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y, w, Math.ceil(h / k) + 1); pass(); gl.disable(gl.SCISSOR_TEST); }; };
    try {
      yield () => { A = make(); if (G.body) draw(P.g_glow, A, { B: G.body, size, win }); else S.clear(A); };
      for (let i = 0; i < G.gas.len; i += some) yield () => draw(P.g_puff, A, { L: G.gas.t, whole, win, from: i }, -Math.min(some, G.gas.len - i));
      if (grain) { yield () => { B = make({ mips: true }); }; yield* bands(() => draw(P.g_grain, B, { size, win, whole, field: G.field })); yield () => { B.mip(); C = make(); }; yield* bands(() => draw(P.g_split, C, { A: B.tex[0], size, l: Math.max(0, Math.log2(w / win[2] / G.w)) })); }
      yield* bands(() => draw(P.g_lay, out, grain ? { A: A.tex[0], B: C.tex[0], M: G.amp, N: G.tint, dot_: w / win[2] / G.w, size, win, grain: grain * (G.field ? .2 : .05) } : { A: A.tex[0], size, win, grain })); yield () => { out.mip(); };
    } finally { held.forEach(t => t.free()); }
  }
  return {
    // near: how many dots across the whole nebula the screen wants.
    async grow(url, near) {
      const [G] = await Promise.all([fetched(url), ready()]); await rest();
      for (const p of [G.gas, G.dots]) { p.t = table(p.W, p.H, p.o); delete p.o; await rest(); }
      for (const k of ['body', 'amp', 'tint']) G[k] = table(G.GW, G.GH, G[k]); G.deep = table(G.ZW, G.ZH, G.deep);
      const big = Math.min(1.35, Math.max(.6, near / G.w), Math.sqrt(8e6 / G.w / G.h), gl.getParameter(gl.MAX_TEXTURE_SIZE) / Math.max(G.w, G.h)), gas = plate(Math.round(G.w * big), Math.round(G.h * big), true), whole = [0, 0, 1, 1];
      for (const s of stages(G, gas, whole, showing() ? 12000 : 1e9)) { s(); await rest(); }
      const dots = plate(G.sw * 2, G.sh * 2); for (const s of stages({ w: G.sw, h: G.sh, gas: G.dots }, dots, whole, 1e9, 0)) s(); gl.deleteFramebuffer(gas.f); gl.deleteFramebuffer(dots.f); gl.deleteTexture(G.dots.t);
      const W = 256, H = Math.ceil(G.count * 2 / W), o = new Float32Array(W * H * 4), s = G.stars; for (let i = 0; i < G.count; i++) o.set([s[0][i] / 65535, s[1][i] / 65535, s[2][i], s[3][i], s[4][i], s[5][i], 0, 0], i * 8);
      const list = table(W, H, o); return { full: [G.w, G.h], flat: [1, G.h / G.w], count: G.count, gas: gas.t, sheet: dots.t, sheets: [G.sw, G.sh], depth: G.deep, list, G, free() { [gas.t, dots.t, G.deep, list, G.gas.t, G.body, G.amp, G.tint].forEach(t => gl.deleteTexture(t)); } };
    },
    // The part in view, drawn afresh as sharp as the screen when you're zoomed in, and kept until you leave it or zoom on.
    closer() {
      let has = null, next = null, on = null; const toss = p => { if (p) { p.steps?.return(); gl.deleteTexture(p.out.t); gl.deleteFramebuffer(p.out.f); } };
      const inside = (v, mid, span) => mid.every((m, i) => (m - span[i] / 2 > v[i] - .001 || v[i] <= 0) && (m + span[i] / 2 < v[i] + v[i + 2] + .001 || v[i] + v[i + 2] >= 1));
      return {
        drop() { toss(has); toss(next); has = next = on = null; },
        cover(now, mid, span, size) {
          if (on !== now) { this.drop(); on = now; }
          if (!next && !(has && inside(has.win, mid, span) && has.win[2] / span[0] < 1.75)) { const grow = 1.3, out = plate(Math.min(4096, Math.round(size[0] * grow)), Math.min(4096, Math.round(size[1] * grow))), win = [mid[0] - span[0] * grow / 2, mid[1] - span[1] * grow / 2, span[0] * grow, span[1] * grow]; next = { out, win, steps: stages(now.G, out, win, S.still ? 1e9 : 24000, .6) }; }
          for (let i = 0; next && i < (S.still ? 99 : 1); i++) { const s = next.steps.next(); if (!s.done) { s.value(); } else { toss(has); has = next; has.steps = null; next = null; } }
          return has && { tex: has.out.t, win: has.win };
        },
      };
    },
  };
}
