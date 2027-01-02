import { STARS } from '../light.js';
// Units: the hole's mass is 1, so lengths are in GM/c² and times in GM/c³.

// 1. Where does the light in each pixel come from?
// Follows each ray backwards through the space around a spinning (Kerr) black hole. Kept as
// w = 1/r, a point n on the unit sphere with its speed v, and psi, the turn the spinning hole adds
// (frame dragging). In Mino time these are plain polynomials: no poles, no turning points to guess.
const RAY = `
uniform vec2 size,centre;uniform vec4 cam;uniform vec2 disc;uniform float spin;
// cam: distance, tilt from the axis, zoom, roll.
struct S{float w,dw;vec3 n,v;float psi;};
float a2,c,K,Lz;
S rate(S s){S d;float w=s.w,w2=w*w,u=s.n.z;d.w=s.dw;d.dw=2.*c*w*(1.+c*w2)-K*w*(1.-3.*w+2.*a2*w2);
d.n=s.v;d.v=-dot(s.v,s.v)*s.n+a2*u*(vec3(0,0,1)-u*s.n);d.psi=-spin*(2.*w-spin*Lz*w2)/(1.-2.*w+a2*w2);return d;}
S add(S s,S d,float h){return S(s.w+d.w*h,s.dw+d.dw*h,s.n+d.n*h,s.v+d.v*h,s.psi+d.psi*h);}
vec2 turn(vec2 p,float a){float x=cos(a),y=sin(a);return vec2(p.x*x-p.y*y,p.x*y+p.y*x);}
vec3 hit[3];vec3 away;bool lost;float L,E;
void follow(vec2 at){
vec2 p=(at-size*.5)/size.y*2.-centre;
p=turn(p,cam.w);vec3 look=normalize(vec3(p,cam.z));
float r=cam.x,st=sin(cam.y),ct=cos(cam.y);a2=spin*spin;
float sg=r*r+a2*ct*ct,dl=r*r-2.*r+a2,AA=(r*r+a2)*(r*r+a2)-dl*a2*st*st,gp=sqrt(AA/sg)*st,al=sqrt(sg*dl/AA),om=2.*spin*r/AA;
L=-look.x*gp;E=al+om*L;float pt=look.y*sqrt(sg)/E,pr=look.z*sqrt(sg/dl)/E;L/=E;Lz=L;
float Q=pt*pt+ct*ct*(L*L/(st*st)-a2);K=Q+(L-spin)*(L-spin);c=a2-spin*L;
S s;s.w=1./r;s.dw=dl*pr*s.w*s.w;s.n=vec3(st,0,ct);s.v=-(pt*vec3(ct,0,-st)+L/st*vec3(0,1,0));s.psi=0.;
float edge=1./(1.+sqrt(1.-a2)),h=.085/sqrt(K+3.);
hit[0]=hit[1]=hit[2]=vec3(0);int m=0;lost=true;away=vec3(0);
for(int i=0;i<150;i++){
S k1=rate(s),k2=rate(add(s,k1,h*.5)),k3=rate(add(s,k2,h*.5)),k4=rate(add(s,k3,h));
S e=add(add(add(add(s,k1,h/6.),k2,h/3.),k3,h/3.),k4,h/6.);
if(s.n.z*e.n.z<0.&&m<3){
float t=s.n.z/(s.n.z-e.n.z);
for(int j=0;j<2;j++){float t2=t*t,t3=t2*t,z=(2.*t3-3.*t2+1.)*s.n.z+(t3-2.*t2+t)*h*s.v.z+(3.*t2-2.*t3)*e.n.z+(t3-t2)*h*e.v.z,dz=(6.*t2-6.*t)*(s.n.z-e.n.z)+(3.*t2-4.*t+1.)*h*s.v.z+(3.*t2-2.*t)*h*e.v.z;t=clamp(t-z/dz,0.,1.);}
float t2=t*t,t3=t2*t;vec4 H=vec4(2.*t3-3.*t2+1.,(t3-2.*t2+t)*h,3.*t2-2.*t3,(t3-t2)*h);
float w=H.x*s.w+H.y*s.dw+H.z*e.w+H.w*e.dw,q=1./w;
if(w>0.&&q>disc.x&&q<disc.y){vec2 xy=normalize(H.x*s.n.xy+H.y*s.v.xy+H.z*e.n.xy+H.w*e.v.xy);hit[m++]=vec3(turn(xy,mix(s.psi,e.psi,t))*q,1);}
}
if(e.w<=0.){float t=s.w/(s.w-e.w);away=normalize(mix(s.n,e.n,t));away.xy=turn(away.xy,mix(s.psi,e.psi,t));lost=false;break;}
if(e.w>edge*.985)break;
s=e;}}`;
// A: the first two places the ray meets the disc. B: the third, then angular momentum and energy. C: the direction it leaves in, and whether it does.
export const TRACE = RAY + `
layout(location=0) out vec4 A;layout(location=1) out vec4 B;layout(location=2) out vec4 C;
void main(){follow(gl_FragCoord.xy);A=vec4(hit[0].xy,hit[1].xy);B=vec4(hit[2].xy,L,E);C=vec4(away,lost?0.:1.);}`;
// 2. The gas. A polar map of the disc: across is the angle, up is the distance (log).
// Every ring turns at its own Kepler speed, so clumps are pulled into streaks by the hole itself.
// x: gas, y: heat. blobs: angle, distance, width, strength. star: a clump thrown in by the visitor.
export const GAS = `
out vec4 o;uniform sampler2D old,hits;uniform vec2 disc,mouse;uniform float spin,dt,start,seed,star,spare,az;uniform vec4 blobs[10];
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p,float px){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);vec2 j=vec2(mod(i.x+1.,px),i.y+1.);i.x=mod(i.x,px);return mix(mix(hash(i),hash(vec2(j.x,i.y)),f.x),mix(hash(vec2(i.x,j.y)),hash(j),f.x),f.y);}
float ang(float d){return abs(fract(d/6.2831853+.5)-.5)*6.2831853;}
void main(){vec2 S=vec2(textureSize(old,0)),uv=gl_FragCoord.xy/S;float lr=log(disc.y/disc.x),r=disc.x*exp(uv.y*lr),ph=uv.x*6.2831853;
if(start>0.){float n=0.,k=.5;vec2 q=vec2(ph/6.2831853+3.*pow(r/disc.x,-1.5),uv.y);float px=3.,py=14.;for(int i=0;i<5;i++){n+=k*noise(vec2(q.x*px,q.y*py+seed+float(i)*17.),px);k*=.62;px*=2.;py*=2.1;}o=vec4(max(.12,1.+(n-.62)*3.2),0,0,1);return;}
float W=1./(pow(r,1.5)+spin),x=(uv.x-W*dt/6.2831853)*S.x-.5,f=fract(x);int ix=int(floor(x)),iy=int(gl_FragCoord.y),n=int(S.x);
vec2 g0=texelFetch(old,ivec2((ix-1+n)%n,iy),0).xy,g1=texelFetch(old,ivec2((ix+n)%n,iy),0).xy,g2=texelFetch(old,ivec2((ix+1+n)%n,iy),0).xy,g3=texelFetch(old,ivec2((ix+2+n)%n,iy),0).xy;
vec2 g=g1+.5*f*(g2-g0+f*(2.*g0-5.*g1+4.*g2-g3+f*(3.*(g1-g2)+g3-g0)));g=clamp(g,min(g1,g2),max(g1,g2));
// gas drifts slowly inwards as it loses speed
vec2 above=texture(old,vec2(uv.x-W*dt/6.2831853,uv.y+1./S.y)).xy;g=mix(g,above,clamp(.0009*dt*S.y/256.,0.,.5));
g.x+=(1.-g.x)*dt*.0028;g.y*=exp(-dt*.0065);
for(int i=0;i<10;i++){vec4 b=blobs[i];float dr=(uv.y-b.y)/(b.z*.32),da=ang(ph-b.x)/b.z;g.x+=b.w*exp(-dr*dr-da*da);}
vec4 a=star>0.?texelFetch(hits,ivec2(mouse*vec2(textureSize(hits,0))),0):vec4(0);if(star>0.&&(spare<50.||dot(a.xy,a.xy)>0.)){vec2 at=dot(a.xy,a.xy)>0.?a.xy:vec2(cos(spare),sin(spare))*disc.x*2.3;float ca=cos(az),sa=sin(az);at=vec2(at.x*ca-at.y*sa,at.x*sa+at.y*ca);
float R=length(at),dr=(r-R)/.62,da=ang(ph-atan(at.y,at.x))*R/.9,q=star*exp(-dr*dr-da*da);g+=vec2(2.4,7.)*q;}
o=vec4(clamp(g,0.,9.),0,1);}`;

// 3. The picture: glowing gas, then the stars behind, both already bent by step 1.
const GLOW = RAY + `
out vec4 o;uniform sampler2D A,B,C,gas,sky;uniform float az,real,open,warm;uniform vec3 tint;uniform vec2 behind;
const float TAU=6.2831853;
// Change per pixel, taken from the smoother side, so the disc's outer edge isn't mistaken for a steep place.
vec2 calm(vec2 a,vec2 b,bool l,bool r){return l||(!r&&dot(a,a)<dot(b,b))?a:b;}
vec4 slope(sampler2D S,ivec2 i,ivec2 e){vec4 m=texelFetch(S,i,0);ivec2 M=textureSize(S,0)-1,p=clamp(i+e,ivec2(0),M),q=clamp(i-e,ivec2(0),M);vec4 a=texelFetch(S,p,0)-m,b=m-texelFetch(S,q,0);return vec4(calm(a.xy,b.xy,q==i,p==i),calm(a.zw,b.zw,q==i,p==i));}
vec3 hot(float t){t=clamp(t,1200.,16000.)/100.;vec3 c;c.r=t<66.?1.:1.2929*pow(t-60.,-.1332);c.g=t<66.?.39008*log(t)-.63184:1.12989*pow(t-60.,-.0755);c.b=t>=66.?1.:t<=19.?0.:.54321*log(t-10.)-1.19625;c=clamp(c,0.,1.);c*=c;return c/dot(c,vec3(.3,.59,.11));}
vec4 glow(vec2 P,float L,float E,vec2 dx,vec2 dy){float r=length(P);if(r<disc.x)return vec4(0);
float lr=log(disc.y/disc.x),v=log(r/disc.x)/lr,u=(atan(P.y,P.x)+az)/TAU;
vec2 gx=vec2((P.x*dx.y-P.y*dx.x)/(r*r*TAU),dot(P,dx)/(r*r*lr)),gy=vec2((P.x*dy.y-P.y*dy.x)/(r*r*TAU),dot(P,dy)/(r*r*lr));
gx=clamp(gx,-.04,.04);gy=clamp(gy,-.04,.04);
vec2 g=textureGrad(gas,vec2(u,v),gx,gy).xy;
// colour and brightness shift: the gas moves at up to half the speed of light and climbs out of deep gravity
float O=1./(pow(r,1.5)+spin),ut=(pow(r,1.5)+spin)/(pow(r,.75)*sqrt(pow(r,1.5)-3.*sqrt(r)+2.*spin)),z=1./(ut*(1.-O*L))/E;z=mix(1.,z,real);
float x=disc.x*.97/r,T=pow(x,mix(.42,.75,real))*pow(1.-sqrt(x),.25)*mix(1.62,2.05,real);
float body=mix(max(g.x,0.),1.,.16),in_=smoothstep(0.,.05,v),out_=(1.-smoothstep(.45,1.,v+.22*(1.-min(body,1.6))))*(1.-smoothstep(.72,.98,v));
float d=body*body*in_*out_*open;float tk=mix(1100.+3500.*T,7000.*T*z,real)*(1.+.3*min(g.y,3.));
float power=pow(T*z,mix(2.3,3.4,real))*mix(.86,1.5,real)*(1.+3.*g.y)*(.16+.84*body*mix(1.,body,.5));
return vec4(hot(tk*warm)*tint*power*(1.-exp(-d*1.5)),1.-exp(-d*2.1));}
`;
export const LIGHT = GLOW + STARS + `
vec3 back(vec3 d){d.xy=turn(d.xy,az);return textureLod(sky,vec2(atan(d.y,d.x)/TAU+.5,acos(clamp(d.z,-1.,1.))/3.14159265),0.).rgb*behind.y;}
bool fast(vec2 p,vec2 dx,vec2 dy){float r=length(p);return r>0.&&max(length(dx),length(dy))>.13*r;}
void main(){ivec2 i=ivec2(gl_FragCoord.xy);vec4 a=texelFetch(A,i,0),b=texelFetch(B,i,0),c=texelFetch(C,i,0);
ivec2 M=textureSize(A,0)-1,ix=ivec2(i.x<M.x?1:-1,0),iy=ivec2(0,i.y<M.y?1:-1);
const ivec2 X=ivec2(1,0),Y=ivec2(0,1);vec4 ax=slope(A,i,X),ay=slope(A,i,Y),bx=slope(B,i,X),by=slope(B,i,Y);
vec3 col=vec3(0);float t=1.;
// The thin ring is light that went right round the hole, finer than a pixel. Only there, follow 18 rays per pixel.
float lo=1.,hi=0.;for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){float w=texelFetch(C,clamp(i+ivec2(x,y),ivec2(0),M),0).w;lo=min(lo,w);hi=max(hi,w);}
if(lo!=hi||fast(a.xy,ax.xy,ay.xy)||fast(a.zw,ax.zw,ay.zw)||dot(b.xy,b.xy)>0.){
for(int k=0;k<18;k++){follow(gl_FragCoord.xy+(fract(vec2(.5+float(k)*.7548777,.5+float(k)*.5698403))-.5)*1.3);float u=1.;
for(int m=0;m<3;m++)if(hit[m].z>0.){vec4 g=glow(hit[m].xy,L,E,vec2(length(hit[m].xy)*.03,0),vec2(0,length(hit[m].xy)*.03));col+=g.rgb*u;u*=1.-g.a;}
if(!lost)col+=back(away)*u;}
o=vec4(min(col/18.,60.),1);return;}
vec4 g=glow(a.xy,b.z,b.w,ax.xy,ay.xy);col+=g.rgb;t*=1.-g.a;
if(dot(a.zw,a.zw)>0.){g=glow(a.zw,b.z,b.w,ax.zw,ay.zw);col+=g.rgb*t;t*=1.-g.a;}
if(dot(b.xy,b.xy)>0.){g=glow(b.xy,b.z,b.w,bx.xy,by.xy);col+=g.rgb*t;t*=1.-g.a;}
if(c.w>.5&&t>.01){vec4 cx=texelFetch(C,i+ix,0),cy=texelFetch(C,i+iy,0);float ca=cos(az),sa=sin(az);mat3 R=mat3(ca,sa,0,-sa,ca,0,0,0,1);vec3 d=R*c.xyz,dx=R*(cx.xyz-c.xyz)*float(ix.x),dy=R*(cy.xyz-c.xyz)*float(iy.y);
if(cx.w>.5&&cy.w>.5){vec3 s=stars(d,dx,dy,26.,.5)*2.2+stars(d,dx,dy,70.,.45)*.6+stars(d,dx,dy,150.,.5)*.2;
col+=(s*behind.x+back(c.xyz))*t;}}
o=vec4(min(col,60.),1);}`;

// The faint band of the galaxy behind it all, drawn once.
export const SKY = `
out vec4 o;uniform vec2 size;
float h(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float n(vec3 p){vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1)),f.x),f.y),f.z);}
float fbm(vec3 p){float s=0.,k=.5;for(int i=0;i<6;i++){s+=k*n(p);p=p*2.03+7.;k*=.52;}return s;}
void main(){vec2 u=gl_FragCoord.xy/size;float a=(u.x-.5)*6.2831853,t=u.y*3.14159265;vec3 d=vec3(sin(t)*cos(a),sin(t)*sin(a),cos(t));
float b=dot(d,normalize(vec3(.35,-.3,.88)))+.16*(fbm(d*3.)-.5),w=exp(-b*b*22.),f=fbm(d*7.+20.),dust=smoothstep(.42,.66,fbm(d*5.+50.))*exp(-b*b*90.);
vec3 c=mix(vec3(.035,.05,.10),vec3(.16,.115,.085),exp(-b*b*60.))*w*(.25+1.5*f*f)*(1.-.85*dust);o=vec4(c*.55+vec3(.0016,.002,.0034),1);}`;
