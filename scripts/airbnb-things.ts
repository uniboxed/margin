// The little 3D things of the Airbnb theme (app/shared/ui/themes/airbnb/images/): each modelled here for Margin as a few
// solids (a signed distance each, in GLSL), lit by one soft light from the upper left, and drawn frame by frame with no
// screen. A thing is a strip of FRAMES square pictures side by side, its short move from beginning to end (a lid opens, a
// kite climbs), the first and the last the same: the theme shows the first and slides the strip through once.
//   node scripts/airbnb-things.ts                 all of them
//   node scripts/airbnb-things.ts kite door       these
//   node scripts/airbnb-things.ts --look <folder> also a sheet to look at: the first frame of each, large, and its strip
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { THINGS } from './airbnb-things-models.ts';

const OUT = new URL('../app/shared/ui/themes/airbnb/images/', import.meta.url).pathname;
const FRAMES = 18, SIZE = 96, FINE = 5; // (a frame's side in px: 48 pt on a Retina screen; FINE x FINE rays a px)
const LARGE = 256; // (the ones an empty place shows large)

const HEAD = `#version 300 es
precision highp float;
uniform float T; uniform float RES; uniform vec2 AT;
out vec4 pixel;
struct Hit { float d; int m; };
#define PI 3.14159265
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float smax(float a,float b,float k){ return -smin(-a,-b,k); }
float box(vec3 p,vec3 b,float r){ vec3 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r; }
float box2(vec2 p,vec2 b,float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
float cyl(vec3 p,float h,float r,float e){ vec2 d=abs(vec2(length(p.xz),p.y))-vec2(r,h)+e; return min(max(d.x,d.y),0.)+length(max(d,0.))-e; }
float cap(vec3 p,vec3 a,vec3 b,float r){ vec3 pa=p-a, ba=b-a; return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.))-r; }
float tor(vec3 p,float R,float r){ return length(vec2(length(p.xz)-R,p.y))-r; }
float cone(vec3 p,float h,float r1,float r2,float e){ // (r1 below, r2 above; h half its height)
  vec2 q=vec2(length(p.xz),p.y); float R1=r1-e, R2=r2-e, H=h-e; vec2 k1=vec2(R2,H), k2=vec2(R2-R1,2.*H);
  vec2 ca=vec2(q.x-min(q.x,(q.y<0.)?R1:R2),abs(q.y)-H), cb=q-k1+k2*clamp(dot(k1-q,k2)/dot(k2,k2),0.,1.);
  float s=(cb.x<0.&&ca.y<0.)?-1.:1.; return s*sqrt(min(dot(ca,ca),dot(cb,cb)))-e; }
float ell(vec3 p,vec3 r){ float k0=length(p/r), k1=length(p/(r*r)); return k0*(k0-1.)/k1; }
float tri(vec3 p,vec3 a,vec3 b,vec3 c,float r){ vec3 ba=b-a,pa=p-a,cb=c-b,pb=p-b,ac=a-c,pc=p-c,n=cross(ba,ac);
  return sqrt((sign(dot(cross(ba,n),pa))+sign(dot(cross(cb,n),pb))+sign(dot(cross(ac,n),pc))<2.)
    ? min(min(dot(ba*clamp(dot(ba,pa)/dot(ba,ba),0.,1.)-pa,ba*clamp(dot(ba,pa)/dot(ba,ba),0.,1.)-pa),dot(cb*clamp(dot(cb,pb)/dot(cb,cb),0.,1.)-pb,cb*clamp(dot(cb,pb)/dot(cb,cb),0.,1.)-pb)),dot(ac*clamp(dot(ac,pc)/dot(ac,ac),0.,1.)-pc,ac*clamp(dot(ac,pc)/dot(ac,ac),0.,1.)-pc))
    : dot(n,pa)*dot(n,pa)/dot(n,n))-r; }
float slab(float d2,float z,float h,float e){ vec2 w=vec2(d2,abs(z)-h)+e; return min(max(w.x,w.y),0.)+length(max(w,0.))-e; }
void U(inout Hit h,float d,int m){ if(d<h.d){ h.d=d; h.m=m; } }
float up(float a,float b){ return smoothstep(a,b,T); }
float hill(){ return sin(PI*smoothstep(0.,1.,T)); }                      // there and back
float ring(float n){ return sin(2.*PI*n*T)*(1.-T)*smoothstep(0.,.12,T); } // a swing that dies away
struct Mat { vec3 c; float rough; float metal; float glow; };
Mat clay(vec3 c){ return Mat(c,.55,0.,0.); }
Mat gloss(vec3 c){ return Mat(c,.22,0.,0.); }
Mat brass(){ return Mat(vec3(.95,.68,.28),.26,1.,0.); }
Mat steel(){ return Mat(vec3(.78,.80,.84),.24,1.,0.); }
vec3 hex(int h){ vec3 c=vec3(float((h>>16)&255),float((h>>8)&255),float(h&255))/255.; return pow(c,vec3(2.2)); }
`;
const TAIL = `
vec3 turned(vec3 p){ p.xz*=rot(YAW); return p; }
Hit world(vec3 p){ return map(turned(p)); }
vec3 normal(vec3 p){ vec2 e=vec2(.0012,0.); return normalize(vec3(world(p+e.xyy).d-world(p-e.xyy).d,world(p+e.yxy).d-world(p-e.yxy).d,world(p+e.yyx).d-world(p-e.yyx).d)); }
float shade(vec3 p,vec3 l,float soft){ float s=1., t=.02; for(int i=0;i<44;i++){ float d=world(p+l*t).d; s=min(s,.5+.5*d/(soft*t)); if(s<0.) break; t+=clamp(d,.012,.12); if(t>3.5) break; } s=max(s,0.); return s*s*(3.-2.*s); }
float hollow(vec3 p,vec3 n){ float o=0., w=1.; for(int i=1;i<=5;i++){ float h=.05*float(i)*float(i)*.45+.015; o+=(h-world(p+n*h).d)*w; w*=.72; } return clamp(1.-1.35*o,0.,1.); }
vec3 studio(vec3 r){ // what a shiny thing sees: a big soft light up at the left, a strip at the right, a warm floor
  vec3 c=mix(vec3(.55,.52,.50),vec3(.92,.95,1.),smoothstep(-.3,.7,r.y));
  c+=2.6*smoothstep(.62,.95,dot(r,normalize(vec3(-.55,.75,.55)))); c+=.9*smoothstep(.86,.97,dot(r,normalize(vec3(.9,.25,.35)))); return c; }
void main(){
  vec4 sum=vec4(0.);
  vec3 fw=normalize(vec3(0.,-.34,-1.)), rt=vec3(1.,0.,0.), uq=cross(rt,fw); // (seen from a little above)
  vec3 L=normalize(vec3(-.52,.86,.62));
  for(int sx=0;sx<${FINE};sx++) for(int sy=0;sy<${FINE};sy++){
    vec2 uv=(gl_FragCoord.xy-AT+(vec2(float(sx),float(sy))+.5)/${FINE}.-.5)/RES*2.-1.;
    vec3 ro=vec3(0.,MIDDLE,0.)+rt*uv.x*SPAN+uq*uv.y*SPAN-fw*6.;
    vec3 rd=normalize(fw+(rt*uv.x+uq*uv.y)*.06); // (hardly any perspective: a thing on a shelf)
    float t=3.; Hit h; bool on=false;
    for(int i=0;i<170;i++){ h=world(ro+rd*t); if(h.d<.0008){ on=true; break; } t+=h.d*.82; if(t>9.) break; }
    vec4 c=vec4(0.);
    if(on){
      vec3 p=ro+rd*t, n=normal(p), v=-rd; Mat m=mat(h.m,turned(p));
      float key=max(dot(n,L)*.86+.14,0.)*shade(p+n*.012,L,.17), ao=hollow(p,n), sky=.5+.5*n.y;
      vec3 hv=normalize(L+v); float gl=pow(max(dot(n,hv),0.),mix(220.,14.,m.rough))*mix(1.5,.10,m.rough), fr=pow(1.-max(dot(n,v),0.),4.);
      vec3 dif=m.c*(key*vec3(2.35,2.24,2.08)+mix(vec3(.46,.40,.38),vec3(.80,.86,.98),sky)*ao*.78);
      dif+=m.c*m.c*.18*ao;                                        // (light that has been in the clay)
      vec3 ref=studio(reflect(rd,n))*mix(.35,1.,ao);
      vec3 col=mix(dif+ref*fr*mix(.5,.12,m.rough),m.c*ref*1.25+m.c*key*.4,m.metal)+gl*key*vec3(1.,.97,.92);
      col=mix(col,m.c*3.1,m.glow);
      col=col*(1.+col*.09)/(1.+col*.62);                          // (bright, never burnt)
      c=vec4(pow(clamp(col,0.,1.),vec3(1./2.2)),1.);
    } else if(rd.y<0.){
      float g=-ro.y/rd.y; vec3 p=ro+rd*g;
      float near=max(world(p+vec3(0.,.02,0.)).d,0.), far=1.-shade(p+vec3(0.,.02,0.),normalize(vec3(-.42,1.,.30)),.34);
      float a=.46*exp(-near*9.)+.24*far*exp(-near*1.1); c=vec4(vec3(.10,.07,.07)*a,a)*smoothstep(1.,.82,max(abs(uv.x),-uv.y));
    }
    sum+=c;
  }
  pixel=sum/${FINE * FINE}.;
}`;

/** Drawn in the page: every frame of one thing at one size, as WebP (and as PNG for the sheet). */
async function draw({ source, frames, size, columns }: { source: string, frames: number, size: number, columns: number }) {
  const g = Object.assign(document.createElement('canvas'), { width: size, height: size }).getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true })!;
  const program = g.createProgram()!;
  for (const [kind, text] of [[g.VERTEX_SHADER, '#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'], [g.FRAGMENT_SHADER, source]] as const) {
    const s = g.createShader(kind)!;
    g.shaderSource(s, text); g.compileShader(s);
    if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s) ?? 'a shader that does not compile');
    g.attachShader(program, s);
  }
  g.linkProgram(program); g.useProgram(program);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
  const set = (name: string, ...v: number[]) => (v.length > 1 ? g.uniform2f(g.getUniformLocation(program, name), v[0], v[1]) : g.uniform1f(g.getUniformLocation(program, name), v[0]));
  const strip = Object.assign(document.createElement('canvas'), { width: size * columns, height: size * Math.ceil(frames / columns) });
  const to = strip.getContext('2d')!;
  set('RES', size); set('AT', 0, 0);
  for (let i = 0; i < frames; i++) {
    set('T', frames > 1 ? i / (frames - 1) : 0);
    // (In tiles: one long draw would be taken for a hung page.)
    g.enable(g.SCISSOR_TEST);
    const step = size > 128 ? 64 : size;
    for (let y = 0; y < size; y += step) for (let x = 0; x < size; x += step) { g.scissor(x, y, step, step); g.drawArrays(g.TRIANGLES, 0, 3); g.finish(); }
    to.drawImage(g.canvas, (i % columns) * size, Math.floor(i / columns) * size);
  }
  return { webp: strip.toDataURL('image/webp', 0.86), png: strip.toDataURL('image/png') };
}

const bytes = (url: string) => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
const args = process.argv.slice(2), at = args.indexOf('--look');
const look = at < 0 ? null : resolve(args.splice(at, 2)[1]);
const names = args.length ? args : Object.keys(THINGS);
for (const n of names) if (!Object.hasOwn(THINGS, n)) throw new Error(`no thing is called ${n}: ${Object.keys(THINGS).join(', ')}`);
mkdirSync(OUT, { recursive: true });
if (look) mkdirSync(look, { recursive: true });
const browser = await chromium.launch({ args: ['--use-mock-keychain', '--use-angle=metal', '--ignore-gpu-blocklist'] });
let all = 0;
const queue = [...names];
await Promise.all([0, 1].map(async () => {
  const page = await browser.newPage();
  for (let n = queue.shift(); n; n = queue.shift()) {
    const { yaw = 0, span = 1.24, middle = 0.86, large = false, glsl } = THINGS[n];
    const source = `${HEAD}#define YAW ${yaw.toFixed(4)}\n#define SPAN ${span.toFixed(4)}\n#define MIDDLE ${middle.toFixed(4)}\n${glsl}${TAIL}`;
    const strip = await page.evaluate(draw, { source, frames: FRAMES, size: SIZE, columns: FRAMES }).catch((e) => { throw new Error(`${n}: ${(e as Error).message}`); });
    writeFileSync(join(OUT, `${n}.webp`), bytes(strip.webp));
    all += bytes(strip.webp).length;
    if (large) { const one = await page.evaluate(draw, { source, frames: 1, size: LARGE, columns: 1 }); writeFileSync(join(OUT, `${n}-large.webp`), bytes(one.webp)); all += bytes(one.webp).length; }
    if (look) {
      const one = await page.evaluate(draw, { source, frames: 1, size: LARGE, columns: 1 }), move = await page.evaluate(draw, { source, frames: 9, size: SIZE, columns: 9 });
      writeFileSync(join(look, `${n}.png`), bytes(one.png)); writeFileSync(join(look, `${n}.move.png`), bytes(move.png));
    }
  }
}));
if (look) {
  const page = await browser.newPage({ viewport: { width: 1500, height: 100 } });
  const img = (n: string, k: string) => `data:image/png;base64,${readFileSync(join(look, `${n}${k}.png`)).toString('base64')}`;
  await page.setContent(`<body style="margin:0;font:12px system-ui;background:#fff"><div style="display:flex;flex-wrap:wrap">${names.map((n) => `<figure style="margin:6px;width:200px;text-align:center"><img width="150" src="${img(n, '')}"><img width="44" src="${img(n, '')}"><img width="28" src="${img(n, '')}"><br>${n}<br><img width="198" src="${img(n, '.move')}"></figure>`).join('')}</div><div style="display:flex;flex-wrap:wrap;background:#111;color:#ccc">${names.map((n) => `<img width="56" style="margin:10px" src="${img(n, '')}">`).join('')}</div>`);
  await page.screenshot({ path: join(look, 'all.png'), fullPage: true });
}
await browser.close();
console.log(`${names.length} things, ${Math.round(all / 1024)} KB, in ${OUT}`);
