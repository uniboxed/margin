// A grown nebula, given depth and set moving. Its places run 0 to 1 from the top left.
// Everything that measures distance uses "flat" units: 1 is the nebula's width, both ways.

// 1. The gas is a real flow on a coarse grid. xy: speed. Your mouse, new stars and slow eddies push it.
const NOISE = `float h1(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}
float eddy(vec3 p){return n3(p)+.5*n3(p*2.1+7.);}`;
export const PUSH = NOISE + `out vec4 o;uniform sampler2D V;uniform vec2 grid,flat_,hand,shove;uniform float dt,time,calm;uniform vec4 born[3];
void main(){vec2 u=gl_FragCoord.xy/grid,p=u*flat_;vec2 v=texture(V,u-texture(V,u).xy*dt/flat_).xy*exp(-dt*.9);
vec2 d=p-hand;v+=shove*exp(-dot(d,d)/.0060)*min(dt*14.,1.);
for(int i=0;i<3;i++){if(born[i].z<=0.)continue;vec2 q=p-born[i].xy*flat_;float r=length(q)+1e-4,ring=born[i].w*.16,w=(r-ring)/.028;v+=q/r*exp(-w*w)*dt*.5*exp(-born[i].w*1.6);}
float e=.02;vec3 s=vec3(p*5.,time*.06);v+=vec2(eddy(s+vec3(0,e,0))-eddy(s-vec3(0,e,0)),eddy(s-vec3(e,0,0))-eddy(s+vec3(e,0,0)))/e*dt*.0016*calm;
o=vec4(v,0,1);}`;
export const SPREAD = `out vec4 o;uniform sampler2D V;uniform vec2 grid;void main(){vec2 s=1./grid,u=gl_FragCoord.xy*s;o=vec4(.5*(texture(V,u+vec2(s.x,0)).x-texture(V,u-vec2(s.x,0)).x+texture(V,u+vec2(0,s.y)).y-texture(V,u-vec2(0,s.y)).y));}`;
export const PRESS = `out vec4 o;uniform sampler2D P,S;uniform vec2 grid;void main(){vec2 s=1./grid,u=gl_FragCoord.xy*s;o=vec4((texture(P,u+vec2(s.x,0)).x+texture(P,u-vec2(s.x,0)).x+texture(P,u+vec2(0,s.y)).x+texture(P,u-vec2(0,s.y)).x-texture(S,u).x)*.25);}`;
export const FLOW = `out vec4 o;uniform sampler2D V,P;uniform vec2 grid;void main(){vec2 s=1./grid,u=gl_FragCoord.xy*s;o=vec4(texture(V,u).xy-.5*vec2(texture(P,u+vec2(s.x,0)).x-texture(P,u-vec2(s.x,0)).x,texture(P,u+vec2(0,s.y)).x-texture(P,u-vec2(0,s.y)).x),0,1);}`;
// How far each bit of gas has been carried. It drifts back slowly, so the nebula heals.
export const CARRY = `out vec4 o;uniform sampler2D V,D;uniform vec2 grid,flat_;uniform float dt;void main(){vec2 u=gl_FragCoord.xy/grid,v=texture(V,u).xy;// Neighbours even each other out, so the gas is moved in one piece and the stars in it are never drawn into streaks.
vec2 s=2.5/grid,w=u-v*dt/flat_,d=(.6*texture(D,w).xy+.1*(texture(D,w+vec2(s.x,0)).xy+texture(D,w-vec2(s.x,0)).xy+texture(D,w+vec2(0,s.y)).xy+texture(D,w-vec2(0,s.y)).xy)+v*dt)*exp(-dt*.5);float l=length(d);o=vec4(l>1e-5?d/l*.013*tanh(l/.013):d,0,1);}`;

// The camera. Nearer parts shift more when you move and grow more when you fly in.
const EYE = `uniform vec2 mid,span,eye,flat_,hand;uniform float dolly,time,lamp,mag,sharp;uniform vec4 born[3];
// Zoomed in, a sharper drawing of the part in view takes over. win: the part they cover. mag: lights shrink with the view.
uniform sampler2D F;uniform vec4 win;vec4 full_(vec2 q){vec2 w=(q-win.xy)/win.zw;if(sharp<=0.||w.x<0.||w.y<0.||w.x>1.||w.y>1.)return vec4(0);vec4 c=textureLod(F,w,0.);return vec4(c.rgb/max(c.a,1e-3),c.a*sharp);}
vec2 at(vec2 u,float h){return mid+(u-mid)*(1.-dolly*h)+eye*(h-.5);}`;
export const GAS = `out vec4 o;` + EYE + `uniform sampler2D I,Z,D;uniform vec2 size;
float lum(vec2 u){return dot(textureLod(I,u,2.5).rgb,vec3(.35,.45,.2));}
void main(){vec2 u=mid+(gl_FragCoord.xy/size-.5)*vec2(1,-1)*span;
// walk from the front to the back until the ray meets the cloud
const float N=18.;float h=1.,was=1.,H=0.,gap=0.;for(int i=0;i<18;i++){H=texture(Z,at(u,h)).r;if(H>=h)break;gap=h-H;was=h;h-=1./N;}
h=max(h,0.);float over=max(H-h,0.);h=mix(h,was,over/(over+gap+1e-4));
vec2 q=at(u,h);vec2 z=texture(Z,q).rg;q-=texture(D,q).xy/flat_*(1.-z.g)/(mag*mag);vec3 c=texture(I,q).rgb;vec4 fine=full_(q);c=mix(c,fine.rgb,fine.a);
// the cloud's own shape, so a light can fall across it
vec2 e=vec2(.0022)/flat_;vec2 g=vec2(lum(q+vec2(e.x,0))-lum(q-vec2(e.x,0)),lum(q+vec2(0,e.y))-lum(q-vec2(0,e.y)))/(lum(q)+.04)*.8
+vec2(texture(Z,q+vec2(e.x*3.,0)).r-texture(Z,q-vec2(e.x*3.,0)).r,texture(Z,q+vec2(0,e.y*3.)).r-texture(Z,q-vec2(0,e.y*3.)).r)*2.;vec3 n=normalize(vec3(-g,1.));
vec2 p=q*flat_;vec3 l=vec3((hand-p)*mag,.07);float f=.012/(.012+dot(l.xy,l.xy));c*=1.+lamp*f*(1.9*max(dot(n,normalize(l)),0.)-.55)*(1.-.85*smoothstep(.15,.7,dot(c,vec3(.35,.45,.2)))); // parts that shine by themselves keep their detail
vec3 add=vec3(0);for(int i=0;i<3;i++){if(born[i].z<=0.)continue;l=vec3((born[i].xy*flat_-p)*mag,.05);float r=length(l.xy),t=born[i].w,w=(r-t*.16)/.012;
vec3 blue=vec3(.62,.80,1.25);float k=born[i].z;add+=(c*1.9+.006)*blue*k*(.0045/(.0045+r*r))*max(dot(n,normalize(l)),0.);add+=c*vec3(1.1,1.2,1.5)*.9*exp(-w*w)*exp(-t*1.1);}
c=1.-(1.-min(c,1.))*exp(-add);
// the new star, with the six long rays and two short ones Webb's mirror gives
for(int i=0;i<3;i++){if(born[i].z<=0.)continue;vec2 s=(u-(mid+(born[i].xy-mid-eye*.3)/(1.-dolly*.8)))*flat_/span.x*1.4;float r=length(s),k=born[i].z,ray=0.;
for(int j=0;j<3;j++){float a=1.5708+float(j)*1.0472;vec2 d=vec2(cos(a),sin(a));ray+=exp(-abs(dot(s,vec2(-d.y,d.x)))*900.)*exp(-abs(dot(s,d))*(18.-6.*k));}
ray+=.5*exp(-abs(s.y)*1100.)*exp(-abs(s.x)*42.);c+=vec3(.66,.82,1.2)*k*(ray*.9+6.*exp(-r*r*32000.)+.10*exp(-r*46.));}
o=vec4(c,1);}`;
// 2. Every small star is a point of its own, at its own distance.
export const STAR = [EYE + `uniform sampler2D L;uniform vec2 size,full;uniform float count,show;out vec2 wh;out vec2 from;out float side,k;
float h1(float n){return fract(sin(n*12.9898)*43758.5453);}
void main(){int w=textureSize(L,0).x,i=gl_VertexID*2;vec4 a=texelFetch(L,ivec2(i%w,i/w),0);vec4 b=texelFetch(L,ivec2(i%w+1,i/w),0);wh=a.zw;from=b.xy;float m=float(gl_VertexID)/count,s=h1(float(gl_VertexID)+3.);
vec2 q=a.xy+wh*.5/full;float h=mix(mix(1.35,-.5,pow(m,.35))+(s-.5)*.9,.5,smoothstep(1.,2.2,mag));vec2 u=mid+(q-mid-eye*(h-.5))/(1.-dolly*h);vec2 r=(u-mid)/span*2.;gl_Position=vec4(r.x,-r.y,0,1);
float scale=size.x/(span.x*full.x);side=max(wh.x,wh.y);gl_PointSize=min(side*scale,250.);
vec2 p=(q*flat_-hand)*mag;k=1.+.16*sin(time*(.5+1.7*s)+s*60.)+lamp*1.1*exp(-dot(p,p)/.004);for(int j=0;j<3;j++)if(born[j].z>0.){float t=(length((q-born[j].xy)*flat_)*mag-born[j].w*.16)/.02;k+=2.*exp(-t*t)*exp(-born[j].w*.9);}k*=show;}`,
`in vec2 wh,from;in float side,k;out vec4 o;uniform sampler2D A;uniform vec2 sheet;void main(){vec2 p=gl_PointCoord*side-(vec2(side)-wh)*.5;if(p.x<.5||p.y<.5||p.x>wh.x-.5||p.y>wh.y-.5)discard;o=vec4(textureLod(A,(from+p)/sheet,0.).rgb*k,0);}`];
