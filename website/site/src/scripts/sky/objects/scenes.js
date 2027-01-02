// What each object looks like. Each is GLSL: vec4 scene(vec2 p) gives its light, and in .a how much of what lies behind shows through.
// Pl: opening 0 to 1, turn, how long held, its own. Ms: mouse x, y, is it there, speed. Ev: six touches (x, y, age, strength). See objects.js.
import { BEHIND } from './behind.js';
import { DRIFTS, GIANT, SWIRL } from './swirl.js';
import { WINGS } from './wings.js';
import { GALAXY, MAP, SIZE_OF_MAP } from './islands.js';
const HEAD = `precision highp sampler3D;
uniform sampler3D N;uniform vec2 R;uniform float T;uniform vec4 P,Q,S,V,L,Go;uniform vec3 A,B,C,D,U4,U5,Old,Blue,Pink;uniform vec2 M;uniform vec4 Pl,Ms,Ev[6];uniform float Bend,Fr,As;uniform vec2 Jit;out vec4 o;
#define rot(a) mat2(cos(a),sin(a),-(sin(a)),cos(a))
#define sq(x) ((x)*(x))
vec4 tx(vec3 p){return textureLod(N,p+S.xyz,0.);}
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec4 h4(vec2 p){vec4 q=fract(vec4(p.xyxy)*vec4(.1031,.1030,.0973,.1099));q+=dot(q,q.wzxy+33.33);return fract((q.xxyz+q.yzzw)*q.zywx);}
float fb(vec3 p,int n){float s=0.,a=.62;for(int i=0;i<n;i++){s+=a*(tx(p).r*2.-1.);p=p*2.07+.13;a*=.52;}return s*1.5;}
float rg(vec3 p,int n){float s=0.,a=.55,w=1.;for(int i=0;i<n;i++){float v=1.-abs(tx(p).r*2.-1.)*1.9;v=max(v,0.);v*=v;s+=a*v*w;w=clamp(v*1.6,0.,1.);p=p*2.1+.31;a*=.55;}return s;}
// what a click does: a wave that runs out from it, moving things aside and lighting them
float wave(vec2 p,float v,float w){float s=0.;for(int i=0;i<6;i++){vec4 e=Ev[i];if(e.w>0.)s+=e.w*exp(-sq((length(p-e.xy)-e.z*v)/(w+e.z*.02)))*exp(-e.z*1.1);}return s;}
vec2 shove(vec2 p,float v,float w,float k){vec2 q=p;for(int i=0;i<6;i++){vec4 e=Ev[i];if(e.w>0.){vec2 d=p-e.xy;float r=length(d)+1e-4;q-=d/r*k*e.w*exp(-sq((r-e.z*v)/w))*exp(-e.z*1.1);}}return q;}
vec3 nova(vec2 p,float pa,float ci,vec3 h){vec3 c=vec3(0.);for(int i=0;i<6;i++){vec4 e=Ev[i];if(e.w<=0.)continue;vec2 d=p-e.xy;float r2=dot(d,d),k=smoothstep(0.,.08,e.z)*e.w;c+=vec3(1.,.96,.9)*(exp(-r2*2.4e4)*9.+exp(-sqrt(r2)*42.)*1.6)*exp(-e.z*1.1)*k;vec2 q=rot(pa)*d;q.y/=ci;float R0=.36*(1.-exp(-e.z*1.2));c+=h*exp(-sq((length(q)-R0)/(.007+.03*R0)))*exp(-e.z*1.3)*1.9*k;}return c;}
float md(vec2 p,float k){vec2 e=p-Ms.xy;return exp(-dot(e,e)*k)*Ms.z;}
float dith(){return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+.61803399*Fr);} // another grain every frame: steady() below evens it out
`;
const TAIL = `
void main(){vec2 p=(gl_FragCoord.xy+Jit-.5*R)/R.y;vec2 e=p-L.xy;float r2=dot(e,e);p=L.xy+e*(1.-L.z*L.z/(r2+1e-5));
p=rot(V.w)*(p-V.xy)/V.z;vec2 u=p-Ms.xy;float near=exp(-dot(u,u)*24.)*Ms.z*Bend;p-=u*.5*near;vec4 c=scene(p);c.rgb*=1.+.9*near; // the cursor is a soft lens and a lamp
o=vec4(max(c.rgb,0.),clamp(c.a,0.,1.));}`;
// Northern lights, seen from the ground. One unit is 100 km. Charged particles come down along thin, folded sheets; the air glows where they hit it.
// The sheets are drawn from above first (MAPS.aurora), then every line of sight is walked through the glow they leave, from 93 to 340 km up.
const GROUND = `vec3 look(vec2 p){const float a=.47;vec3 v=normalize(vec3(p,.95));return vec3(v.x,cos(a)*v.y+sin(a)*v.z,cos(a)*v.z-sin(a)*v.y);}
float far(float s,float h){s=max(s,-.02);return 2.*h/(s+sqrt(s*s+2.*h/63.7));} // the ground is round, so the lights sink behind it
vec2 sheet(vec2 q){return vec2(.5+q.x/(3.2+3.4*max(q.y,0.)),log(max(q.y,-.9)+1.)/2.7081);}
`;
// once: drawn a piece at a time when the sky opens, then kept.
const disc = { size: SIZE_OF_MAP, once: 1, code: HEAD + MAP };
export const MAPS = { galaxy: disc, lens: { ...disc, p: [0, 0, 2.6, 0] }, wormhole: { ...disc, p: [0, 0, 2.3, 0] }, aurora: { size: [2048, 768], code: HEAD + GROUND + `
vec2 two(vec3 p){return tx(p).ra*2.-1.;}
void main(){vec2 v=gl_FragCoord.xy/R;float z=exp(v.y*2.7081)-1.;vec2 q=vec2((v.x-.5)*(3.2+3.4*z),z);float lit=0.,k=T*.0065;
vec3 e=look(Ms.xy);vec2 m=e.xz*far(max(e.y,.03),1.2);float hand=exp(-dot(q-m,q-m)/(.12+.10*dot(m,m)))*Ms.z;
for(int i=0;i<6;i++){vec4 w=Ev[i];if(w.w<=0.)continue;vec3 g=look(w.xy);vec2 o1=q-g.xz*far(max(g.y,.03),1.2);float r=length(o1)+1e-3,s=exp(-sq((r-w.z*1.1)/(.16+.1*w.z)))*exp(-w.z*.55)*w.w;lit+=s;q-=o1/r*s*.16;}
float away=smoothstep(.8,4.5,length(q));q=rot(-.2)*(q-vec2(0.,1.2)); // the sheet overhead stays near the middle, those far off wander
q+=two(vec3(q*.045,k*.35))*mix(.7,2.4,away);q+=two(vec3(q*.12+3.1,k*.8))*mix(.75,1.25,away);q+=two(vec3(q*.36+7.7,k*1.7))*.42;q+=two(vec3(q*1.1+1.3,k*3.))*.10;
float I=0.,H=0.,low=0.;for(int i=0;i<5;i++){float n=float(i),y=q.y-(n<1.?.12:n<2.?1.1:n<3.?2.6:n<4.?4.8:7.6),x=q.x+n*3.7;
float on=smoothstep(.36,.68,tx(vec3(x*.05,n*.37,k*.5)).r);on=n<1.?.5+.5*on:on;float ray=tx(vec3(x*.9,n*.23,k*2.2)).r,fine=tx(vec3(x*3.4,n*.41,k*4.)).a;
float b=(.42+1.1*sq(ray)*1.5)*(.72+.56*fine);float s=exp(-abs(y)/(y>0.?.05:.016)/(.7+.3*n))*b+.05*exp(-abs(y)/.4);s*=on;I+=s;H+=s*(.16+.62*tx(vec3(x*.22,n*.19,k)).r*(.55+.9*ray));low+=s*smoothstep(.75,1.25,b)*on;}
float g=1.+.9*hand+1.5*lit;o=vec4(I*g,H*g*(1.+.55*hand+.5*lit),low/(I+1e-3),1.);}` } };
for (const [k, m] of Object.entries(DRIFTS)) MAPS[k] = { ...m, code: HEAD + m.code };
// A field of far stars, for what is seen through or reflected in something. w: how wide a dot is there.
export const FAR = `vec3 dots(vec2 p,float w){vec3 c=vec3(0.);for(int k=0;k<3;k++){float n=13.*exp2(float(k)*1.1);vec2 g=rot(float(k)*.8+.3)*p*n,i=floor(g);vec4 h=h4(i+float(k)*37.);if(h.w<.45)continue;vec2 d=g-i-.15-.7*h.xy;float x=max(w*n,.012)*(.55+.9*pow(h.z,6.));c+=mix(vec3(1.,.80,.6),vec3(.68,.82,1.),fract(h.w*7.))*exp(-dot(d,d)/(x*x))*(.10+2.6*pow(h.z,9.));}return c;}
`;
// An arch of glowing gas: three bundles of thin threads from one foot to the other, gas running along them.
// q: along the edge and up from it. span: half of how far apart the feet are.
export const LOOPS = `vec3 arch(vec2 q,float span,float tall,vec2 id,float t,float thin,vec3 cold,vec3 hot){vec3 s=vec3(0.);if(q.y<-.03||length(q/vec2(span*2.,span*tall*2.3))>1.)return s;vec2 wob=vec2(tx(vec3(q*.55/span,id.x+t*.4)).r,tx(vec3(q*.55/span+.5,id.y-t*.4)).r)-.5;
for(int k=0;k<18;k++){float n=float(k/6),m=float(k%6)-2.5;vec4 h=h4(id*7.3+n*vec2(1.7,2.9)),g=h4(id*3.1+float(k)*vec2(4.1,1.3)+5.);float a=span*(.40+.66*h.x)*(1.+.062*m+.05*(g.x-.5)),b=a*tall*(.72+.58*h.y)*(1.+.035*m+.05*(g.y-.5));vec2 d=q-vec2((h.z-.5)*span*.42,-b*.10);d.x-=d.y*((h.w-.5)*.80+(g.x-.5)*.10);d+=wob*span*.055*smoothstep(0.,.7,d.y/b);
float e=length(d/vec2(a,b));if(e>1.7||e<.3)continue;float y=abs((e-1.)*e/length(d/vec2(a*a,b*b))),w=thin*(.60+1.4*g.z*g.z),an=atan(d.y/b,d.x/a);float run=.22+1.75*pow(tx(vec3(an*.42*(g.w<.5?1.:-1.)-t*3.,h.x*9.,g.x)).r,2.2),foot=.62+1.1*exp(-max(d.y,0.)/(b*.20));
s+=mix(cold,hot,clamp(run*.75+g.y*.25-.15,0.,1.))*(exp(-sq(y/w))+.17*exp(-y/(w*5.)))*run*foot*(.25+.95*g.z);}return s;}
`;
const SCENES = {
  // a star like ours
  sun: LOOPS + `vec4 scene(vec2 p){float r=length(p),a=atan(p.y,p.x),Rs=P.x*mix(.55,1.,1.-pow(1.-Pl.x,3.)),m1=md(p,14.);vec3 c=vec3(0.);float e=(r-Rs);
if(r<Rs){float z=sqrt(Rs*Rs-r*r);vec3 X=vec3(p,z)/Rs;X.xz=rot(-Pl.y)*X.xz;float w=fb(X*.55+T*.003,3);float g=tx(X*1.6+w*.12+T*.004).g,g2=tx(X*3.3+w*.1-T*.005).g;float f=rg(X*.9+vec3(0.,T*.004,0.),4);float act=smoothstep(.25,.9,fb(X*.33+7.,3)+.2);float mu=z/Rs;float g3=tx(X*7.7+w*.15+T*.007).g,g4=tx(X*17.+g3*.05-T*.009).g;float hair=max(1.-abs(tx(X*6.3+(vec3(g,g2,.5)-.5)*.35+T*.002).r*2.-1.)*2.4,0.),hair2=max(1.-abs(tx(X*13.7+(vec3(g2,g3,.5)-.5)*.25).a*2.-1.)*2.2,0.),snake=smoothstep(.80,.97,1.-abs(tx(X*.62+vec3(w*.25)+.2).a*2.-1.))*smoothstep(.45,.62,tx(X*.9+5.).r);f=f*(.62+.45*g3)+act*.30*pow(hair,3.)+act*.22*pow(hair2,3.);float l=(.15+.55*g*g2*1.6*(.55+.62*g3+.62*g4)+.10*hair*hair2+act*f*2.2)*(1.-.62*snake*(1.-act))*mix(.45,1.,pow(mu,.6))*(1.+m1*.55)+wave(p,.16,.012)*.9;c=mix(A,C,clamp(l*.8,0.,1.))*l*1.5;c+=B*pow(max(l-.8,0.),2.)*1.3;c+=C*pow(1.-mu,5.)*1.1;}
else{float st=fb(vec3(cos(a)*.55,sin(a)*.55,r*.35-T*.006),4);float ra=pow(max(0.,.5+.6*st),2.);c+=A*exp(-e*5.5)*(.10+.75*ra)*.8+C*exp(-e*26.)*.8;c*=1.+1.6*m1;}
for(int i=0;i<9;i++){vec4 h=h4(vec2(float(i),S.w*77.));float t=(float(i)+.8*h.x)*.698+T*.004;vec2 b=vec2(cos(t),sin(t)),q=vec2(dot(p,vec2(-b.y,b.x)),dot(p,b)-Rs*.988);if(q.y<-.008||dot(p,b)<0.)continue;float W=.012+.036*h.y*h.y,H=.9+1.3*h.z;
c+=arch(q,W,H,h.xy*9.,T*.02,.00085,mix(A,C,.35),mix(C,B,.55))*(1.15+m1)*smoothstep(-.008,.002,q.y);c+=A*exp(-length(q/vec2(W,W*H))*2.2)*step(0.,q.y)*.30;}
for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w<=0.)continue;vec2 b=normalize(v.xy+1e-4);float dp=Rs*.985,g=1.-exp(-v.z*1.5),W=.03+.075*g,H=.02+.27*g;vec2 q=vec2(dot(p,vec2(-b.y,b.x)),dot(p,b)-dp);float f=fb(vec3(q*2.2+float(i),v.z*.05),4);q+=f*.035*g;float on=smoothstep(0.,.12,v.z)*exp(-v.z*.75);float d=abs(length(q/vec2(W,H))-1.)*min(W,H);c+=(mix(A,B,.45)*exp(-d*120.)*(1.1+f)*3.2+A*exp(-d*26.)*.6)*step(-.012,q.y)*on;vec2 u=q-vec2(0.,.05+v.z*.17);c+=mix(A,C,.6)*exp(-dot(u,u)*(130./(1.+v.z*3.)))*max(0.,.55+f*1.5)*on*1.8*step(0.,q.y);c+=B*exp(-dot(q,q)*900.)*exp(-v.z*2.6)*4.;}
return vec4(c*smoothstep(0.,.5,Pl.x),r<Rs?0.:1.-exp(-e*9.));}`,
  // a spinning magnetic star
  pulsar: `vec4 scene(vec2 p){float sp=Pl.y,fl=pow(.5+.5*cos(sp),22.);vec3 c=vec3(0.);float ax=P.x,I=smoothstep(0.,.5,Pl.x),j=dith();vec2 q=rot(ax)*p;float r=length(q);
vec2 e=vec2(q.x,q.y*2.5);float rl=length(e),a=atan(e.y,e.x);vec2 d=e/max(rl,1e-4);float go=T*.045;
float ws=0.;for(int m=0;m<2;m++){float ph=fract(go*.5+float(m)*.5);float x=rl*2.3-ph*.55;float n=rg(vec3(d*.42,x+float(m)*.37),4);ws+=n*(1.-abs(ph*2.-1.));}
float ring=exp(-sq((rl-.13)/.018))*1.1+exp(-sq((rl-.21)/.03))*.6+exp(-sq((rl-.34)/.10))*.55;float dop=pow(1.+.42*sin(a+3.6),2.2);c+=mix(B,A,smoothstep(.10,.42,rl))*(ring*(.10+1.15*ws)+.5*ws*ws*exp(-rl*4.5))*dop*1.45*smoothstep(.05,.11,rl);
for(int k=0;k<4;k++){float t=float(k)/4.*3.1416+sp*.5,ca=cos(t);vec2 u=rot(.42*sin(sp))*q;u.x/=max(abs(ca),.12);float R0=length(u),s=abs(u.x)/R0,Lf=R0/(s*s+.0005),g=log(Lf*3.)*3.1,f=abs(fract(g)-.5),lw=fwidth(g)*1.2+.012;c+=mix(B,C,smoothstep(.1,.5,Lf))*smoothstep(lw,0.,f)*exp(-Lf*6.)*smoothstep(.015,.05,R0)*.34*(.3+.7*abs(ca));}
float y=abs(q.y),bend=.05*sin(y*7.-T*.5)*y;float wd=.007+.045*y;float tex=.35+1.5*pow(tx(vec3(q.x*2.2,y*1.6-T*.09,.4)).r,1.5)*(.5+tx(vec3(q.x*6.,y*4.-T*.2,.1)).a);float bm=exp(-sq((q.x+bend*sign(q.y))/wd));c+=mix(vec3(1.),B,smoothstep(0.,.25,y))*bm*tex*exp(-y*4.2/(mix(.05,1.,Pl.x)*(1.+.6*Pl.w)))*1.25;
for(int n=0;n<13;n++){float z=.42*(2.*(float(n)+j)/13.-1.);vec3 X=vec3(p*vec2(.86,1.12),z);float R1=length(X);if(R1>.80||R1<.09)continue;float w=tx(X*.9+S.x).r-.5;float f=rg(X*1.15+w*.30+vec3(0.,0.,T*.0015),5),f2=tx(X*1.7+.4).a;float sh=smoothstep(.62,.40,R1+w*.30)*smoothstep(.10,.34,R1);f=pow(max(f*1.05,0.),5.);c+=mix(mix(D,U4,smoothstep(.3,.7,f2)),U5,smoothstep(.62,.80,tx(X*.8+.6).r)*.6)*f*sh*.42;c+=A*sh*.010*(.5+f2);}
c*=(1.+.8*Pl.w)*I;c+=vec3(.95,.97,1.)*(exp(-r*r*7e3)*8.+exp(-r*26.)*.8)*(1.+fl*1.2)+B*exp(-r*8.)*(.10+fl*.4);return vec4(c,.96);}`,
  // planets clearing their paths
  disc: `vec4 scene(vec2 p){float ci=cos(P.x),si=sin(P.x);vec3 c=vec3(0.);float through=1.,j=dith(),I=1.-pow(1.-Pl.x,3.);vec2 mq=vec2(Ms.x,Ms.y/ci);float mr=length(mq);if(length(vec2(p.x,max(abs(p.y)-.12*si,0.)/ci))>1.)return vec4(0.,0.,0.,1.);
vec3 gp[6];for(int i=0;i<6;i++)gp[i]=vec3(.13+float(i)*.105+(h1(vec2(i,S.w*9.))-.5)*.05,1./(.012+.020*h1(vec2(i,S.w*5.+3.))),(.55+.38*h1(vec2(i,7.)))*smoothstep(float(i)*.09,float(i)*.09+.4,Pl.x));
for(int n=0;n<22;n++){float k=1.-2.*(float(n)+j)/22.;vec2 q=vec2(p.x,p.y/ci);float h=.005+.022*pow(length(q)+.02,1.25);float y=k*h*2.1;q.y=(p.y-y*si)/ci;float r=length(q);if(r>.98||r<.012)continue;h=.005+.022*pow(r,1.25);vec2 d=q/r;
float x=r+.010*tx(vec3(d*.35,r*.5)).r-.005,gap=1.;for(int i=0;i<6;i++)gap*=1.-gp[i].z*exp(-sq((x-gp[i].x)*gp[i].y));
for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w>0.)gap*=1.-.93*exp(-sq((x-v.x)/(.006+.016*(1.-exp(-v.z*.5)))));}gap*=1.-.85*Ms.z*exp(-sq((x-mr)/.014))*smoothstep(.05,.1,mr);
float tur=0.;for(int m=0;m<2;m++){float ph=fract(T*.02+float(m)*.5);vec2 z=rot(-ph*.55/(pow(r,1.5)+.03))*q;tur+=(.62*tx(vec3(z*1.1,r*2.6+float(m)*.4)).r+.38*tx(vec3(z*4.6,r*11.+float(m)*.3)).a)*(1.-abs(ph*2.-1.));}
float lr=log(r),sp=atan(q.y,q.x)+lr*2.2-T*.02;vec3 lane=vec3(cos(sp)*.9,sin(sp)*.9,lr*3.4);float fine=tx(lane).r-.5,fin2=tx(lane.yxz*vec3(1.7,1.7,2.9)+.3).a-.5,fin3=tx(lane*vec3(3.3,3.3,7.1)+.6).r-.5,fin4=tx(lane*vec3(6.1,6.1,17.)+.1).a-.5,groove=tx(vec3(.3,.7,r*21.)).r-.5+.6*(tx(vec3(.6,.2,r*47.)).a-.5);float arm=clamp(.5+.5*sin(sp*2.+lr*3.)+1.5*fine+1.0*fin2+1.0*fin3+.75*fin4+1.5*groove,0.,2.1);float den=gap*(.16+2.2*sq(tur))*(.34+.95*arm)*smoothstep(.98,.5,r+.25*tur-.12)*smoothstep(.012,.05,r)*exp(-sq(y/h)*1.6);
float a=1.-pow(max(1.-min(den*(2.6/(.35+r))*.20,.95),.05),30./22.);float lit=(.12+.95*smoothstep(-.1,1.25,y/h+.55*tur-.2+.5*fin2))/(.30+r*1.1+r*r*1.6);
vec3 k3=mix(B,C,smoothstep(.03,.26,r));k3=mix(k3,A,smoothstep(.2,.6,r));k3=mix(k3,D,smoothstep(.5,1.,r)*.55);float side=1.+.35*d.y;c+=k3*lit*a*through*side*.42;through*=1.-a;if(through<.02)break;}
for(int i=0;i<8;i++){vec4 v=i<2?vec4(i==0?.235:.555,S.w*7.+float(i)*2.4,9.,1.):Ev[i-2];if(v.w<=0.)continue;float t=v.y+(i<2?T*.05/pow(v.x,1.5)*.3:v.z*.05/v.x);vec2 u=v.x*vec2(cos(t),sin(t)*ci);float l=length(p-u);c+=mix(B,vec3(1.),.4)*(exp(-l*l*3.e4)*4.+exp(-l*70.)*.5+exp(-l*20.)*.05)*smoothstep(0.,.2,i<2?Pl.x:v.z);}
float l=length(p);c+=vec3(1.,.95,.86)*(exp(-l*l*4500.)*7.+exp(-l*34.)*.7)+C*exp(-l*7.)*.05;return vec4(c*I,through);}`,
  // a dying star's shells
  ripple: `vec4 scene(vec2 p){vec3 c=vec3(0.);vec2 p0=p;float wv=wave(p,.42,.03);p=shove(p,.42,.07,.045);{vec2 e=p-Ms.xy;p+=e*.55*exp(-dot(e,e)*38.)*Ms.z;}float a=atan(p.y,p.x),r=length(p),px=1./(R.y*V.z);vec2 u=p/(r+1e-5);
// every shell was thrown out in one go, and kept the shape the two stars gave it
float form=1.+.10*cos(a*2.+P.y)+.05*cos(a*3.-1.)+.016*(tx(vec3(u*.55,.3)).r-.5),lean=pow(.5+.5*cos(a-P.y-.35*sin(a*2.)),1.5)*.95+.13,far=r/form;
float n1=tx(vec3(u*1.6,far*1.1)).r,n2=tx(vec3(u*5.2,far*3.1)).a,n3=tx(vec3(p*9.,.4)).r,n4=tx(vec3(p*23.,.7)).a;
for(int i=0;i<15;i++){float n=float(i),R0=(n+fract(T*.09))*P.x+.03,d=far-R0;if(d>.05||d<-.09)continue;vec4 h=h4(vec2(n-floor(T*.09),S.w*9.));d+=.0030*R0*(tx(vec3(u*1.1,n*.31)).r-.5)*4.;
float w=.0016+.0062*R0+px*.8,front=exp(-sq(d/(d>0.?w:w*1.7))),trail=d<0.?exp(d/(.007+.014*R0)):0.,dust=.30+1.15*pow(tx(vec3(u*3.1,n*.37+.2)).r,1.7)+.55*(tx(vec3(u*11.,n*.53)).a-.4),wisp=.25+1.5*pow(n3,2.)*(.5+n4);
float f=exp(-R0*2.35)*smoothstep(0.,.05,R0)*(.75+.5*h.x)*smoothstep(R0*1.1,R0*1.1+.15,Pl.x*1.4);vec3 k=mix(mix(B,C,smoothstep(.04,.26,R0)),A,smoothstep(.24,.72,R0));
c+=k*lean*f*(front*dust*(.75+.5*wisp)*1.15+trail*(.14+.62*n1*n1)*wisp*.80);c+=k*exp(-abs(d)*42.)*lean*f*.045;}
c*=1.+wv*2.2;c+=vec3(1.)*(exp(-r*r*2.4e4)*9.+exp(-r*42.)*.85)+B*exp(-r*11.)*.10;
for(int i=0;i<3;i++){vec2 q=rot(float(i)*1.0472+.52)*p0;float x=abs(q.x);c+=mix(B,vec3(1.),.4)*(exp(-abs(q.y)/(px*1.3+.0004))*exp(-x*9.)*1.5+exp(-abs(q.y)*150.)*exp(-x*16.)*.28)*(.82+.18*sin(x*160.));}c+=mix(B,vec3(1.),.4)*exp(-abs(p0.y)/(px*1.3))*exp(-abs(p0.x)*24.)*.8;
return vec4(c,.92*exp(-dot(c,vec3(3.)))*mix(1.,smoothstep(.1,.5,r),.35));}`,
  // a comet
  comet: `vec4 scene(vec2 p){p=rot(P.x+Pl.y)*(p-Ms.xy);float u=max(-p.x,0.),r=length(p)+1e-5,I=Pl.x;vec3 c=vec3(0.);
// dust: heavy, slow, left behind along the way it came. Grains thrown out together stay together, so it's made of bands.
float bend=.17+Pl.w,yd=p.y+u*u*bend+u*.035,wd=.0055+.150*pow(u,.93),x=yd/wd,edge=exp(-sq(x>0.?x*1.35:x*.92));
if(p.x<.02&&abs(x)<3.){float s1=tx(vec3(x*.42,u*.34-T*.016,.3)).r,s2=tx(vec3(x*1.35+u*.2,u*.55-T*.022,.7)).a,s3=tx(vec3(x*4.1,u*.8-T*.03,.1)).r,q=u*1.9-x*.30*(.4+u);float band=pow(max(1.-abs(tx(vec3(q*1.15,x*.05,.5)).r*2.-1.)*1.7,0.),2.)*smoothstep(.12,.55,u);
float dn=edge*exp(-u*1.25)*smoothstep(.02,-.03,p.x)*(.20+.75*s1+.42*s2+.26*s3+.55*band*s1);c+=mix(A,vec3(1.),.12)*dn*(.52+.55*exp(-u*7.));}
// gas: light, blown straight back by the sun's wind in thin streamers that kink as the wind changes
float ax=p.y-u*.085+u*u*Pl.w*.6;for(int i=0;i<16;i++){vec4 h=h4(vec2(float(i)*3.7+1.,S.x*47.));float a=(float(i)-7.5)*.0098+(h.x-.5)*.014,kink=(tx(vec3(u*.95-T*.045,h.y*.35,.2)).r-.5)*.070*u+(tx(vec3(u*2.3-T*.08,h.z*3.,.6)).a-.5)*.007*u,y=ax-a*u-kink,w=.0008+.0058*u*(.3+h.w),far=.35+1.1*h.z*h.z;
float knot=.30+1.25*pow(tx(vec3(u*.95-T*.06,h.w*5.,h.x)).r,1.6);c+=mix(B,vec3(1.),.10)*(exp(-sq(y/w))*.62*(.35+h.w)+exp(-sq(y/(w*4.5+.002)))*.085)*exp(-u/far)*knot*smoothstep(.004,-.02,p.x);}
// the head: gas streaming off towards the sun, turned round and swept back
float q=r+p.x*.62,shell=0.;for(int k=0;k<3;k++){float e=.021+.022*float(k)+.022*fract(T*.05);shell+=exp(-sq((q-e)/(.0022+.05*e)))*(1.-float(k)*.28)*smoothstep(-.8,.7,p.x/r);}
float fan=.65+.7*tx(vec3(p/r*.55,r*2.2-T*.05)).r;c+=C*(exp(-q*34.)*.62+exp(-r*r*620.)*.34+exp(-r*7.5)*.062)*fan+mix(C,vec3(1.),.35)*shell*.075;
c+=mix(vec3(1.,.96,.88),C,.15)*(exp(-r*r*5.5e4)*7.+exp(-r*125.)*1.5+exp(-r*48.)*.42);
return vec4(c*smoothstep(0.,.25,I),1.-min(.75,dot(c,vec3(.34))));}`,
  // threads of a star that blew up
  veil: `vec4 scene(vec2 p){vec3 c=vec3(0.);float I=1.-pow(1.-Pl.x,3.),wv=wave(p,.5,.05);vec2 e=p-Ms.xy;p=Ms.xy+rot(Pl.w*exp(-dot(e,e)*13.))*e;p=shove(p,.5,.09,.07);p/=mix(.12,1.,I);p=rot(P.x)*p;for(int i=0;i<16;i++){float z=float(i)/16.;vec3 X=vec3(p*(.42+z*.16),z*.42+T*.009);vec2 w=vec2(fb(X*.7,3),fb(X*.7+4.,3))*.16;X.xy+=w;float n=1.-abs(tx(X*vec3(1.,.55,1.)).r*2.-1.)*1.7;float n2=1.-abs(tx(X*vec3(2.3,1.1,1.)+.3).r*2.-1.)*1.5;float n3=1.-abs(tx(X*vec3(5.6,2.7,1.)+w.x*1.5+.6).a*2.-1.)*1.6;float f=pow(max(n,0.),P.y)*(.22+.9*max(n2,0.)*max(n2,0.)+.85*pow(max(n3,0.),4.));float side=smoothstep(.62,.1,abs(p.x+.18*sin(p.y*2.4+S.w*5.)+w.x-(z-.5)*.35));vec3 h=mix(B,C,smoothstep(.3,.7,z+w.y*2.));h=mix(h,A,smoothstep(.75,1.,z));c+=h*f*side*.17;}c*=(1.+wv*2.6)*mix(2.6,1.,I)*smoothstep(0.,.1,Pl.x);return vec4(c,1.);}`,
  // young stars in blue mist
  reflect: `vec4 scene(vec2 p){vec3 c=vec3(0.);float w=fb(vec3(p*.35+T*.003,.1+T*.004),4),m1=md(p,16.);float LS=0.;for(int i=0;i<8;i++){vec4 h=h4(vec2(float(i),S.w*53.+2.));vec2 s=(h.xy-.5)*vec2(1.05,.62)+.012*vec2(sin(T*.21+h.w*6.),cos(T*.17+h.z*9.));float mg=(.35+h.z)*smoothstep(float(i)*.09,float(i)*.09+.35,Pl.x)*(1.+.10*sin(T*.9+h.w*20.))+1e-3;vec2 q=p-s;float r=length(q);vec2 u=rot(-.5+w*.7)*p;float st=rg(vec3(u*vec2(.35,1.9),.3+float(i)*.21+T*.004),4),f=fb(vec3(p*.7,float(i)*.37),4);c+=mix(B,A,smoothstep(0.,.32,r))*exp(-r*7./mg)*(.22+.85*st+.25*f)*mg*(1.+m1*1.3);LS+=st/8.;c+=vec3(.9,.95,1.)*(exp(-r*r*2.2e4/mg)*7.+exp(-r*70.)*.7*mg);float X=exp(-abs(q.x)*650.)*exp(-abs(q.y)*20./mg)+exp(-abs(q.y)*650.)*exp(-abs(q.x)*20./mg);c+=B*X*1.6*mg;}for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w<=0.)continue;vec2 q=p-v.xy;float r=length(q),mg=1.05*(1.-exp(-v.z*2.2))*(1.+2.2*exp(-v.z*2.6));c+=mix(B,A,smoothstep(0.,.32,r))*exp(-r*7./mg)*(.2+1.25*LS)*mg;c+=vec3(.95,.97,1.)*(exp(-r*r*2.2e4/mg)*7.+exp(-r*70.)*.7*mg);float X=exp(-abs(q.x)*650.)*exp(-abs(q.y)*20./mg)+exp(-abs(q.y)*650.)*exp(-abs(q.x)*20./mg);c+=B*X*1.6*mg;}c+=C*.05*max(0.,w+.4);return vec4(c,1.-min(.7,dot(c,vec3(.3))));}`,
  // a young star throwing out gas both ways
  jet: `vec4 scene(vec2 p){p=rot(Pl.w)*p;float gr=mix(.1,1.+.35*Pl.z,1.-pow(1.-Pl.x,3.));p.x/=gr;vec3 c=vec3(0.);float j=dith(),sg=sign(p.x),au=abs(p.x);float lim=.30;
for(int n=0;n<26;n++){float z=lim*(2.*(float(n)+j)/26.-1.);vec3 X=vec3(p,z);vec3 Y=vec3(X.x*.9-sg*T*.012,X.yz*1.1)+S.x;float w=tx(Y).r-.5,w2=tx(Y*2.3+.3).a-.5;float ro=length(X.yz+vec2(w,w2)*.05*smoothstep(.0,.3,au)),f=1.-abs(tx(Y*vec3(2.6,3.4,3.4)+vec3(w*.35,w2*.3,.1)).r*2.-1.)*1.9;f=max(f,0.);f=f*f*(.4+1.3*tx(Y*6.1+w*.3).a);
for(int i=0;i<3;i++){float fi=float(i),X0=(sg>0.?.27+.20*fi+.035*fi*fi:.33+.245*fi-.012*fi*fi)+.012*sin(T*.25+fi*2.+sg),K=8.-fi*2.2,dd=X0-K*ro*ro-au+w*.16+w2*.07;float on=smoothstep(-.012,.004,dd)*exp(-max(dd,0.)*(24.-fi*4.))*exp(-ro*ro*(95.-fi*26.))*(.45+.4*fi);c+=mix(mix(mix(vec3(1.),C,.22),C,smoothstep(0.,.035,dd+ro*.25)),A,smoothstep(.03,.17,ro+.4*dd))*on*(.03+2.1*f)*.46;}
float wall=exp(-sq((ro-.045-.27*sqrt(au)*.55)/(.012+.03*au)))*exp(-au*4.2)*smoothstep(.0,.05,au);c+=mix(C,A,.6)*wall*(.08+1.1*f)*.36;
float in1=exp(-ro*ro/(.0009+.05*au*au))*exp(-au*7.5);c+=mix(B,C,.35)*in1*(.4+w)*.22;}
float wob=.008*sin(au*17.-T*.4)*au*2.,b=exp(-sq((p.y+wob)/(.0035+.014*au)));float kn=pow(.5+.5*tx(vec3(au*2.2-T*.035,.3,sg*.4)).r+.25*sin(au*46.-T*1.1),3.);c+=mix(B,mix(vec3(1.),C,.15),smoothstep(.1,.5,au))*b*(.12+1.5*kn)*smoothstep(.78,.35,au)*smoothstep(.015,.06,au)*(1.+1.2*Pl.z)*1.5;
float cl=max(0.,fb(vec3(p*.7,.4),5)+.32);c+=A*cl*exp(-dot(p,p)*3.2)*.085;float l=length(p);float dk=exp(-sq(p.x/(.007+.10*abs(p.y)))-sq(p.y/.055))*2.2;c+=mix(vec3(1.),C,.4)*(exp(-l*l*1800.)*3.+exp(-l*20.)*.55)*exp(-dk*.6);c*=1.-.75*(1.-exp(-dk))*smoothstep(.006,.03,abs(p.y));return vec4(c*smoothstep(0.,.3,Pl.x),exp(-cl*1.2*exp(-dot(p,p)*3.)));}`,
  // a planet with rings. The cursor is its sun, and a small moon that clears a path in the rings
  rings: SWIRL + `float ice(float r){float x=r/P.y;float d=smoothstep(1.22,1.3,x)*smoothstep(2.32,2.26,x);d*=mix(.35,1.,smoothstep(1.48,1.56,x));d*=1.-.93*smoothstep(.035,.02,abs(x-1.98));return d*(.35+.9*tx(vec3(x*1.7,.2,.3)).r*tx(vec3(x*5.3,.7,.1)).r*2.2)*(.72+.56*tx(vec3(x*19.,.4,.6)).r)*(.8+.4*tx(vec3(x*43.,.1,.8)).r);}
vec4 scene(vec2 p){float R0=P.y,a=P.x;vec3 n=vec3(0.,cos(a),sin(a));vec3 l=normalize(mix(vec3(-.75,.42,.55),vec3(Ms.xy*3.,.75),Ms.z));float r=length(p),zs=r<R0?sqrt(R0*R0-r*r):-9.;vec3 c=vec3(0.);float through=1.;
if(r<R0){vec3 X=vec3(p,zs),N0=X/R0;{vec3 Z=n,Xx=vec3(1.,0.,0.),Yy=cross(Z,Xx);vec3 q0=vec3(dot(N0,Xx),dot(N0,Z),dot(N0,Yy));for(int i=0;i<12;i++)q0=normalize(q0-wind(q0,T*.006,.42,min(float(i)*.16,1.))*.05);N0=normalize(Xx*q0.x+Z*q0.y+Yy*q0.z);}float w3=fb(N0*vec3(1.3,5.,1.3)+vec3(T*.004,0.,0.),5);float la=dot(N0,n)+.022*w3+.018*(tx(N0*vec3(1.1,2.4,1.1)).r-.5);
// stripes by latitude: a few wide, many fine ones, a haze of blue-grey over the pole
float s0=tx(vec3(la*.9,.21,.55)).r-.5,s1=tx(vec3(la*2.4,.43,.15)).a-.5,s2=tx(vec3(la*6.3,.13,.35)).r-.5,s3=tx(vec3(la*17.,.63,.75)).a-.5,s4=tx(vec3(la*41.,.33,.25)).r-.5;float bd=clamp(.55+.34*sin(la*15.+.8)+1.1*s0+.9*s1+.5*s2,0.,1.);vec3 k=mix(A,B,.18+.72*bd);k=mix(k,C,clamp(.22+1.1*s2-.9*s1,0.,.5));k*=1.+.13*w3+.34*s3+.20*s4;float pole=smoothstep(.70,.96,abs(la));k=mix(k,mix(C,vec3(.50,.56,.62),.5)*(.8+.5*bd),pole*.55);
N0=X/R0;float mu=zs/R0,d=dot(N0,l),lit=smoothstep(-.08,.98,d);lit*=1.45-.45*lit;float t=-dot(n,X)/dot(n,l);if(t>0.)lit*=1.-.82*min(1.,ice(length(X+l*t)));lit*=smoothstep(-.06,.12,d);
c=k*lit*1.30*mix(vec3(.52,.46,.42),vec3(1.),pow(mu,.5))+mix(B,vec3(.7,.8,1.),.5)*pow(1.-mu,4.)*lit*.30;float cov=smoothstep(R0,R0-1.6/(R.y*V.z),r);through=1.-cov;c*=cov;}
float z=-p.y*n.y/n.z;vec3 X=vec3(p,z);float q=length(X);vec2 e=p-Ms.xy;float gap=exp(-dot(e,e)*420.)*Ms.z;q+=.006*sin(q*420.-T*4.)*exp(-dot(e,e)*60.)*Ms.z;float d=ice(q)*(1.-.92*gap);float wv=wave(p,.34,.03);d*=smoothstep(0.,1.,Pl.x*2.6-q/R0*.7);if(d>.001&&z>zs){float b=dot(X,l),s=length(X-l*b);float lit=b<0.?smoothstep(R0*.97,R0*1.03,s):1.;float back=dot(n,l)*n.z>0.?1.:.45;vec3 k=mix(C,B,tx(vec3(q*9.,.1,.5)).r)*((.11+.89*lit)*back*.95+.02)*(1.+2.*wv);float o=min(1.,d);c=mix(c,k,o);through*=pow(1.-o,3.);}
{float q=length(e)/.0125,w=1.5/(R.y*V.z*.0125),m=smoothstep(1.+w,1.-w,q)*Ms.z;if(m>0.){vec3 Y=vec3(e/.0125,sqrt(max(1.-q*q,0.)));vec3 k=vec3(.80,.78,.74)*(.62+.7*tx(Y*.9+3.).r)*(1.-.35*smoothstep(.55,.75,tx(Y*2.1).g));c=mix(c,k*pow(max(dot(Y,normalize(vec3(-.75,.42,.55))),0.),.8)*1.5+.004,m);through*=1.-m;}}return vec4(c*smoothstep(0.,.25,Pl.x),through);}`,
  galaxy: GALAXY,
  wings: WINGS,
  // a giant planet of clouds. The cursor stirs storms into it
  giant: GIANT,
  // the Moon in front of the Sun. The cursor moves the Moon
  eclipse: `vec4 scene(vec2 p){float Rs=.150,Rm=.157;vec2 idle=.012*vec2(sin(T*.13),cos(T*.17));vec2 m=mix(idle,Ms.xy/max(length(Ms.xy),.2)*.0135,Ms.z);m+=vec2(.45,.2)*(1.-Pl.x)*(1.-Pl.x);m+=P.yz;float r=length(p),e=length(p-m);vec2 u=p/max(r,1e-4);float a=atan(p.y,p.x);vec3 c=vec3(0.);
float o0=max(r-Rs,0.),turn=(tx(vec3(u*.42,.5)).r-.5)*2.6+(tx(vec3(u*1.1,.2)).a-.5)*1.1;vec2 u2=rot(turn*o0*(1.-.7*min(o0*1.6,1.)))*u;float st=rg(vec3(u2*1.15,r*.22-T*.006),4),fi=rg(vec3(u2*3.6,r*.12-T*.01),3),hair=pow(tx(vec3(u2*9.5,r*.5-T*.012)).r,2.)*1.7+.55*pow(tx(vec3(u2*21.,r*.8-T*.015)).a,2.);float lobe=.55+.45*pow(abs(cos(a*1.+.25+.35*sin(a*2.))),1.5);float o=max(r-Rs,0.);float wv=0.;for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w>0.)wv+=exp(-sq((o-v.z*.22)/(.03+.03*v.z)))*exp(-v.z*.8)*pow(max(0.,dot(u,normalize(v.xy+1e-4))),3.);}
float to=pow(max(0.,dot(u,normalize(Ms.xy+1e-4))),5.)*Ms.z*smoothstep(.05,.3,length(Ms.xy));lobe+=.75*to;c+=mix(B,A,smoothstep(0.,.4,o))*(exp(-o*mix(19.,5.4,lobe*st*1.25))*(.10+.62*st+.42*fi)*(.42+.62*hair)*1.02+exp(-o*44.)*(.35+.5*hair+.35*fi)*.85+exp(-o*260.)*.9)*(1.+3.*wv);c+=C*exp(-sq((r-Rs-.004)/.005))*pow(max(0.,fb(vec3(u*1.9,.3+T*.004),4)+.12),1.3)*3.4;
float sun=smoothstep(Rs+.001,Rs-.001,r);c=mix(c,vec3(1.,.97,.9)*26.,sun);float moon=smoothstep(Rm+.0012,Rm-.0012,e);vec3 dark;{vec3 Y=vec3((p-m)/Rm,sqrt(max(1.-e*e/Rm/Rm,0.)));float sea=smoothstep(-.05,.45,fb(Y*.62+2.,6));dark=vec3(.0058,.0066,.0090)*(1.25-.62*sea+.22*fb(Y*2.4,5))*mix(.55,1.,Y.z);}c=mix(c,dark,moon);
float open=max(0.,length(m)+Rs-Rm);vec2 g=-normalize(m+1e-5)*Rs;vec2 q=p-g;float gl=smoothstep(0.,.03,open);c+=vec3(1.,.95,.86)*gl*(exp(-length(q)*24.)*1.6+(exp(-abs(q.y)*330.)*exp(-abs(q.x)*22.)+exp(-abs(q.x)*330.)*exp(-abs(q.y)*22.))*.7);return vec4(c,(1.-moon)*(1.-sun)*exp(-exp(-o*9.)*2.));}`,
  // a heavy galaxy bending the light of the ones behind it. It goes where the cursor goes
  lens: `uniform sampler2D F;vec3 gx(vec2 q,vec4 h,vec4 g,float sz,float px){q=rot(g.x*6.28)*q;q.y/=mix(.22,1.,g.y);float r=length(q)/sz;vec3 c=h.w<.4?A:h.w<.75?B:C;if(g.z<.4)return c*(exp(-r*3.2)*.75+exp(-r*r*60.)*1.6+exp(-r*11.)*.9);if(r>2.3)return vec3(0.);vec4 m=textureLod(F,rot(h.x*6.)*q/(sz*4.7)+.5,clamp(log2(px*2048./(sz*4.7)),0.,8.));vec3 l=m.rgb*exp(-m.a*vec3(.35,.55,.8));return (l*mix(vec3(1.),c*1.5,.55)*1.5+vec3(1.,.80,.55)*(exp(-r*r*46.)*1.3+exp(-r*9.)*.30));}
vec4 scene(vec2 p){vec2 m=mix(vec2(.035*sin(T*.21),.03*cos(T*.27)),Ms.xy,Ms.z);float E0=P.x*smoothstep(0.,1.,Pl.x)*(1.+.35*Pl.z);vec2 e=p-m,b=p-e*E0*E0/(dot(e,e)+.0009);for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w<=0.)continue;vec2 d=p-v.xy;b-=d*.012*smoothstep(0.,.5,v.z)*smoothstep(9.,6.,v.z)/(dot(d,d)+.0006);}
float px=length(vec2(dFdx(b.x),dFdy(b.x)))*.7+length(vec2(dFdx(b.y),dFdy(b.y)))*.7;px=min(px,.05);vec3 c=gx(b,vec4(0.,0.,1.,.6),vec4(.1,.70,.9,1.),.115,px)*1.6;for(int l=0;l<2;l++){float s=l==0?5.5:11.;vec2 q=b*s+float(l)*9.3+S.xy*30.,i=floor(q);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 j=i+vec2(x,y);vec4 h=h4(j+float(l)*51.),g=h4(j+71.3);if(h.z>.3)c+=gx(q-j-.5-(h.xy-.5)*.7,h,g,mix(.05,.26,pow(h.z,5.)),px*s)*(.25+1.1*g.w*g.w)*(l==0?1.:.6);}}
float r=length(e*vec2(1.,1.12));c+=vec3(1.,.80,.52)*(exp(-r*30.)*1.15+exp(-r*9.)*.13+exp(-r*r*5e3)*1.4);for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w>0.){float q=length(p-v.xy);c+=vec3(1.,.8,.52)*exp(-q*70.)*1.2*smoothstep(0.,.5,v.z)*smoothstep(9.,6.,v.z);}}return vec4(c,1.);}`,
  // northern lights. They reach for the cursor, a click sends a wave through them
  aurora: `${GROUND}uniform sampler2D F;
vec4 scene(vec2 p){vec3 d=look(p);float el=d.y;vec3 c=vec3(0.);const int N=60;float j=dith(),was=0.;
for(int i=0;i<N;i++){float u=(float(i)+j)/float(N),h=.93+2.5*u*u*(.55+.45*u),t=far(el,h);if(i==0)was=far(el,.93);float ds=t-was;was=t;vec2 q=d.xz*t;if(q.y<-.9)continue;
vec4 m=textureLod(F,sheet(q),clamp(log2(ds*60.),0.,4.));float tall=max(m.g/(m.r+1e-4),.06),up=max(h-1.03,0.);
vec3 k=mix(A,B,.35*exp(-up*9.))*smoothstep(.955,1.04,h)*exp(-up/tall)*(1.-.35*exp(-up*14.));
k+=C*smoothstep(1.15,2.1,h)*exp(-up/(tall*2.3))*.34;k+=vec3(1.,.27,.52)*exp(-sq((h-.968)/.030))*m.b*.34;c+=k*m.r*ds;}
float air=exp(-.055/(max(el,0.)+.035));c*=6.5*air;
c+=D*(.16+.5*exp(-max(el,0.)*5.))+A*.018*exp(-max(el,0.)*7.);
c*=1.-.92*smoothstep(.004,-.05,el);return vec4(c*smoothstep(0.,.6,Pl.x),exp(-dot(c,vec3(1.1)))*air*smoothstep(-.01,.03,el));}`,
  // A planet at night from a low orbit, the sun just coming over its edge. The planet's radius is 1.
  // The colours of the air come from how air scatters light: every line of sight is walked through it, and the sun's own way in is worked out at each step.
  dawn: `const float HI=.27,PI=3.14159265;const vec3 BM=vec3(11.);const vec2 HH=vec2(.0056,.0018);
#define BR (Q.xyz*1.42)

vec3 look(vec2 p){float a=.90;return normalize(vec3(p.x,cos(a)*p.y-sin(a)*1.05,cos(a)*1.05+sin(a)*p.y));}
float way(float X,float h,float c){float k=sqrt(PI*.5*X);if(c>=0.)return k/((k-1.)*c+1.)*exp(-h);float x0=sqrt(max(1.-c*c,0.))*X;return 2.*sqrt(PI*.5*x0)*exp(min(X-h-x0,30.))-k/((k-1.)*-c+1.)*exp(-h);}
vec3 sunlight(vec3 X,vec3 s){float r=length(X),c=dot(X/r,s),h=max(r-1.,0.);vec2 q=vec2(way(r/HH.x,h/HH.x,c),way(r/HH.y,h/HH.y,c))*HH;if(c<0.){float low=r*sqrt(1.-c*c);q+=vec2(1.)*smoothstep(1.0005,.9985,low);}return exp(-min(BR*q.x+BM*q.y*1.1+vec3(1.2,2.4,.2)*q.x*4.,60.));}
float cloud(vec3 Y,int n){vec3 w=vec3(tx(Y*.8).r,tx(Y*.8+.4).a,tx(Y*.7+.7).r)-.5;return fb(Y*vec3(1.5,1.5,1.5)+w*1.1,n)+.35*fb(Y*.55+4.,2);}
// what the sun does to a lens: a wide glow and thin rays. It fades as the sun goes behind the edge.
vec3 glare(vec2 p,vec3 s,vec3 tr){float a=.90,z=s.z*cos(a)-s.y*sin(a);vec2 q=p-vec2(s.x,s.y*cos(a)+s.z*sin(a))/max(z,.1)*1.05;float l=length(q),t=atan(q.y,q.x);vec3 O=vec3(0.,1.+HI,0.);float up=sqrt(max(dot(O,O)-sq(dot(O,s)),0.))-1.,on=smoothstep(-.012,.012,up);
float ray=pow(.5+.5*cos(t*6.+.3),46.)+.55*pow(.5+.5*cos(t*6.+3.44),70.)+.25*pow(tx(vec3(cos(t)*1.4,sin(t)*1.4,.3)).r,5.)*3.;
return mix(vec3(1.,.46,.16),vec3(1.,.90,.74),on)*(.0028/(l*l+.0022)*.42+.035*exp(-l*5.)+ray*.0085/(l+.02)*exp(-l*4.2))*(.06+.94*on)*smoothstep(-.03,.0,up);}
vec4 scene(vec2 p){float asp=R.x/R.y,I=smoothstep(0.,.45,Pl.x);vec3 d=look(p),O=vec3(0.,1.+HI,0.);
float dip=acos(1./(1.+HI));vec2 hand=mix(vec2(.21*asp,.15),Ms.xy,Ms.z);vec3 sd=look(vec2(hand.x,.15));float az=atan(sd.x,sd.z),rise=mix(-.055,.010+.006*sin(T*.21)+.055*clamp((hand.y-.12)*2.2,-.18,1.),smoothstep(.1,1.,Pl.x)),el=-dip+rise;vec3 s=vec3(sin(az)*cos(el),sin(el),cos(az)*cos(el));
float b=dot(O,d),low=sqrt(max(dot(O,O)-b*b,0.)),c1=dot(O,O)-1.,D1=b*b-c1;bool hit=b<0.&&D1>0.;float top=1.042,D2=b*b-dot(O,O)+top*top;vec3 c=vec3(0.),tr=vec3(1.);float end=hit?-b-sqrt(D1):-b+sqrt(max(D2,0.));
if(D2>0.&&b<0.){float t0=-b-sqrt(D2);const int N=22;float j=dith();vec3 sum=vec3(0.),mie=vec3(0.);vec2 q=vec2(0.);float ds=(end-t0)/float(N);
for(int i=0;i<N;i++){vec3 X=O+d*(t0+ds*(float(i)+j));float h=max(length(X)-1.,0.);vec2 e=exp(-h/HH)*ds;q+=e*.5;vec3 a=exp(-(BR*q.x+BM*q.y))*(sunlight(X,s)+vec3(.0009,.0014,.0026));q+=e*.5;sum+=a*e.x;mie+=a*e.y;}
float mu=dot(d,s),g=.78;sum*=BR*(.0597*(1.+mu*mu)+.012);mie*=BM*.119*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));tr=exp(-(BR*q.x+BM*q.y));c=(sum+mie)*22.;}
// a faint green line where the high air glows by itself
float hm=low-1.;if(!hit)c+=B*.62*.030*exp(-sq((hm-.020)/.0032))+vec3(.45,.16,.10)*.010*exp(-sq((hm-.034)/.007));
float seen=smoothstep(.9988,1.0012,sqrt(max(dot(O,O)-sq(dot(O,s)),0.)));
if(hit){vec3 X=O+d*end,n=X;vec3 Y=X;Y.yz=rot(-Pl.y-1.3)*Y.yz;Y.xy=rot(.5)*Y.xy;float cv=max(-dot(d,n),.02),foot=end/R.y/cv;
float land=fb(Y*1.05+2.3,6),ground=smoothstep(-.02,.05,land),shore=exp(-sq((land-.05)/.09));
float far1=smoothstep(.010,.002,foot),far2=smoothstep(.0045,.0009,foot);
float pop=smoothstep(.02,.62,fb(Y*2.1+5.7,4)+.30*shore)*ground;
vec3 r1=Y*4.3+.2,r2=Y.zxy*9.7+.6,r3=Y.yzx*23.+.1;float g1=tx(r1+(tx(Y*9.).r-.5)*.10).g,g2=tx(r2).g,g3=tx(r3).g,g4=tx(Y*51.).g;
float grain=.35+1.9*g4*g4*far2,town=pow(g1,9.)*7.*(.25+1.5*g3*g3*grain)+pow(g2,8.)*2.2*(.3+grain*.8)+pow(g3,7.)*1.1*far1;
float way1=1.-abs(tx(Y*3.1+.5).r*2.-1.)*9.,way2=1.-abs(tx(Y*6.7+.9).a*2.-1.)*8.;town+=(pow(max(way1,0.),5.)*.55+pow(max(way2,0.),5.)*.30)*(.25+g3*g3*2.2);
float cl=cloud(Y,6),k=smoothstep(.0,.85,cl),thin=smoothstep(-.45,.5,cl)*.26;
vec3 Z=n*dot(n,s),to=normalize(s-Z);to.xy=rot(.0)*to.xy;vec3 T1=to;T1.yz=rot(-Pl.y-1.3)*T1.yz;T1.xy=rot(.5)*T1.xy;float ridge=cl-cloud(Y+T1*.016,5);
vec3 sun=sunlight(X*1.0012,s);float lit=max(dot(n,s)+.012,0.);
vec3 soil=mix(vec3(.010,.022,.045),vec3(.030,.032,.030)*(.45+1.1*tx(Y*3.).r),ground);
vec3 day=soil*sun*lit*22.;vec3 hv=normalize(s-d);day+=sun*(1.-ground)*pow(max(dot(n,hv),0.),160.)*5.*smoothstep(-.01,.05,dot(n,s));
vec3 moon=A*.092*(1.+2.2*exp(-sq((dot(n,s)+.02)/.10)));vec3 night=soil*moon*14.;
float near=1.+1.5*md(p,26.);vec3 gold=mix(C,mix(C,vec3(1.),.42),clamp(town*.35,0.,1.));
vec3 g=day+night+gold*town*pop*(1.-.96*k)*.85*near*smoothstep(.10,-.02,dot(n,s));
g+=C*pop*k*(.05+.09*g1)*near; // light coming up through cloud
float relief=clamp(.55+ridge*5.5,0.,2.4);vec3 cloudc=moon*(.55+1.25*clamp(.5+2.4*(cl-cloud(Y+vec3(.012,.004,0.),5)),0.,1.6))*1.3+sun*(lit*20.+.5*smoothstep(-.03,.03,dot(n,s)))*relief;
g=mix(g,cloudc,clamp(k*.93+thin,0.,.95));
// lightning, inside the clouds
float bolt=0.;for(int i=0;i<3;i++){float n1=float(i),e=T*.37+n1*.37,f=fract(e),id=floor(e)+n1*31.;vec4 h=h4(vec2(id,n1*7.+S.w*9.));vec2 at=vec2((h.x-.5)*asp*.9,-.42+.46*h.y);vec2 q=(p-at)*vec2(1.,1.9);bolt+=exp(-dot(q,q)*420.)*step(.35,h.z)*exp(-f*26.)*(.6+.4*sin(f*190.))*1.2+exp(-dot(q,q)*420.)*step(.6,h.w)*exp(-max(f-.16,0.)*30.)*step(.16,f);}
for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w<=0.)continue;vec2 q=(p-v.xy)*vec2(1.,1.8);float r2=dot(q,q),f=v.z;bolt+=(exp(-r2*160.)*(exp(-f*7.)+.8*exp(-abs(f-.22)*24.)+.6*exp(-abs(f-.5)*20.))+.5*exp(-sq((sqrt(r2)-f*.30)/.05))*exp(-f*2.)*smoothstep(.45,.75,tx(vec3(p*3.,floor(f*14.)*.37)).r))*1.9;}
g+=vec3(.62,.72,1.)*bolt*(.16+2.1*k*(.4+1.2*clamp(.5+cl-.4,0.,1.)));
c+=g*tr;return vec4((c+glare(p,s,tr))*I,0.);}
// above the edge: the sun itself, its glare, and the Milky Way
float a=acos(clamp(dot(d,s),-1.,1.));c+=vec3(1.,.93,.82)*tr*(smoothstep(.0150,.0125,a)*70.)*seen;
vec3 w=d;w.yz=rot(.5)*w.yz;float band=dot(w,normalize(vec3(.62,.70,-.35))),mw=exp(-sq((band-.04)*5.))*(.35+.9*smoothstep(-.3,.7,fb(w*1.7,5)))*(1.-.75*smoothstep(.05,.6,fb(w*2.6+3.,5))*exp(-sq(band*9.)));c+=mix(vec3(.55,.62,1.),vec3(1.,.82,.66),.45)*mw*.020*tr;
return vec4((c+glare(p,s,tr))*I,clamp(dot(tr,vec3(.3333)),0.,1.)*exp(-dot(c,vec3(.6)))*(hm<0.?0.:1.));}`,
  // our own nebula: a hollow of gas and dust, lit and carved by the young stars inside it
  nest: `uniform sampler3D Gd;${FAR}float gas(vec3 X,float far){{vec3 g=(textureLod(Gd,X*.62+S.zxy,0.).xyz*2.-1.),g2=(textureLod(Gd,X*1.5+S.yzx,0.).xyz*2.-1.);X+=cross(g,vec3(.35,.45,.82))*.026+cross(g2,vec3(-.5,.3,.8))*.012;}float R1=length(X*vec3(.72,1.12,.34));vec3 u=vec3(X.xy/max(length(X.xy),.03),X.z*1.5);vec2 w0=tx(X*.72+S.w).ra-.5;float w=w0.x,w2=w0.y;float cone=tx(u*vec3(.46,.46,.5)+vec3(w*.30,w2*.2,R1*.20)).r,c2=tx(u*vec3(1.05,1.05,.8)+vec3(R1*.25,w*.5,w2*.3)).a;float d=(R1-.40)*3.4+((cone-.5)*3.0+(c2-.5)*1.5)*smoothstep(.10,.34,R1)+w*.7-max(X.z,0.)*1.6;if(far<.5||d<-.75)return d;float f=tx(X*3.1+vec3(w2,w,0.)*.6).r-.5,g=tx(X*7.3+f*.5).a-.5;float t2=1.-abs(tx(X*vec3(5.2)+vec3(w2,w,f)*.5+.2).r*2.-1.)*1.7;vec2 n4=tx(X*15.+g).ra-.5;return d+f*.70+g*.42-abs(n4.y)*.10+n4.x*.20+max(t2,0.)*.26-.08;}
vec4 scene(vec2 p){float I=1.-pow(1.-Pl.x,3.);vec2 par=Ms.xy*Ms.z*.05;p=shove(p,.42,.08,.03);vec3 c=vec3(0.);float thr=1.,j=dith();vec3 Lp=vec3(.02,.015,-.02),mL=vec3(Ms.xy,.10);
for(int n=0;n<24;n++){float z=.26-.62*(float(n)+j)/24.;vec3 X=vec3(p*(1.-z*.16)+par*z*2.,z);float d=gas(X,1.);vec3 to=Lp-X;float R1=length(to);
if(R1<.75){float fw=tx(X*vec3(1.1,1.1,.6)+vec3(0.,0.,T*.002)).r,fv=max(0.,1.-abs(tx(X*vec3(2.3,2.3,.7)+fw*.45).a*2.-1.)*2.2);float fill=exp(-R1*4.2)*(.10+.95*fw*fw+1.1*fv*fv*fv);c+=thr*1.25*(B*fill*.035+mix(C,B,.5)*exp(-R1*2.4)*.0042)*smoothstep(.75,.42,R1);}
if(d>0.){float den=min(d*3.2,1.);vec3 k=to/R1;float e1=gas(X+k*.020,1.),e0=d,rim=clamp((e0-e1)*3.0+.10,0.,1.);if(rim>.02)rim*=clamp(1.-gas(X+k*.075,0.)*.85,0.,1.);vec2 f2_=tx(X*23.).ra;float fi=f2_.x*.6+f2_.y*.4;float light=(.03+.95*rim*rim+.12*rim)/(.13+R1*R1*2.2)*(.30+1.42*fi);vec3 h=mix(C*.75,C*1.5,smoothstep(.04,.3,rim));h=mix(h,A,smoothstep(.25,.85,rim));h=mix(h,B*1.5,.55*smoothstep(.45,.05,R1)*smoothstep(.0,.5,rim));h=mix(h,vec3(1.,.86,.70),smoothstep(.85,1.,rim)*.35);
vec3 toM=mL-X;float mm=dot(toM,toM);float torch=max(Ms.z*.05/(.012+mm)-.05,0.);if(torch>0.)torch*=clamp(1.-gas(X+toM*.35,0.),0.,1.);float al=1.-exp(-den*.775);c+=thr*al*(h*light*.62+D*.06+mix(A,vec3(1.),.4)*torch*.30);thr*=1.-al;if(thr<.02)break;}}
vec3 st=dots(p*1.25+par*.3+5.,1.05/(R.y*V.z))*.6;for(int i=0;i<84;i++){vec4 h=h4(vec2(float(i),S.w*31.+2.));float r=.30*pow(h.x,1.6)+.004,a=h.y*6.2832;vec2 q=Lp.xy+r*vec2(cos(a)*1.15,sin(a)*.85)+par*(h.z-.5)*.4;vec2 e=p-q;float l=dot(e,e),m=pow(h.w,3.5);if(l>.004+.05*m)continue;float tw=.9+.1*sin(T*(1.+h.z*2.)+h.x*40.);st+=smoothstep(.004+.05*m,.002+.02*m,l)*mix(vec3(.62,.78,1.),vec3(1.,.93,.84),step(.86,h.z))*tw*(exp(-l*mix(3.2e5,4.5e4,m))*(.55+4.5*m)+exp(-sqrt(l)*mix(120.,40.,m))*(.05+.30*m)+m*m*(exp(-abs(e.x)*1100.)*exp(-abs(e.y)*34.)+exp(-abs(e.y)*1100.)*exp(-abs(e.x)*34.))*1.1);}
c+=st*(.25+.75*thr)*I;for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w<=0.)continue;vec2 e=p-v.xy;float l=dot(e,e),on=smoothstep(0.,.1,v.z)*exp(-v.z*.45);c+=vec3(.75,.86,1.)*(exp(-l*3.e4)*6.+exp(-sqrt(l)*30.)*.8)*on;}
c*=1.+wave(p,.42,.05)*1.3;return vec4(c*smoothstep(0.,.6,Pl.x)*1.25,thr*smoothstep(0.,.5,Pl.x));}`,
  // two black holes closing in, and the waves they send through space. The cursor presses a dent
  waves: `${FAR}float H(vec2 q){float r=length(q)+1e-3,a=atan(q.y,q.x);float h=.034*cos(2.*a+r*17.-Pl.y*2.)*smoothstep(.10,.34,r)*exp(-r*1.25);float sp=.105;vec2 w=sp*vec2(cos(Pl.y),sin(Pl.y));h-=.034*(exp(-dot(q-w,q-w)*70.)+exp(-dot(q+w,q+w)*70.));vec2 d=q-vec2(Ms.x,Ms.y/.46);h-=.085*exp(-dot(d,d)*9.)*Ms.z;for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w>0.){float x=length(q-vec2(v.x,v.y/.46))-v.z*.55;h+=.024*sin(x*18.)*exp(-x*x*40.)*exp(-v.z*.8)*smoothstep(0.,.35,v.z);}}return h*smoothstep(0.,.7,Pl.x);}
vec3 above(vec3 d){vec2 u=d.xz/(abs(d.y)+.35);float n=tx(vec3(u*.16,.3)).r-.5,b=u.y*.7-u.x*.4+.2*n;return mix(A,B,.22+.5*exp(-b*b*2.))*(.045+.25*exp(-b*b*2.6)*(1.+n));}
vec4 scene(vec2 p){vec2 q=vec2(p.x,p.y/.46);float h=0.;for(int i=0;i<6;i++){h=mix(h,H(q),.75);q.y=(p.y-h*.9)/.46;}float E=.012;float hx=H(q+vec2(E,0.))-H(q-vec2(E,0.)),hy=H(q+vec2(0.,E))-H(q-vec2(0.,E));vec3 N0=normalize(vec3(-hx*1.5,2.*E,-hy*1.5)),e=normalize(vec3(p.x*.55,-.62,1.));vec3 f=reflect(e,N0);float fr=.10+.90*pow(1.-max(0.,dot(-e,N0)),3.);
vec3 c=above(f)*fr*2.6;vec2 u=f.xz/(f.y+.4);c+=dots(u*.62,1.1*fwidth(u.x)*.62+.0008)*fr*2.2/(1.+pow(fwidth(u.x)*R.y*.28,2.));vec3 L0=normalize(vec3(-.35,.42,.85));c+=C*pow(max(0.,dot(f,L0)),70.)*.30+B*pow(max(0.,dot(f,L0)),7.)*.10;float pass=exp(-dot(q,q)*.35);c*=.35+.9*pass;
for(int s=-1;s<2;s+=2){vec2 k=.105*float(s)*vec2(cos(Pl.y),sin(Pl.y));vec3 g=vec3(k.x,.06,k.y)-vec3(q.x,h,q.y);float gl=max(0.,dot(normalize(g),N0))/(1.+dot(g,g)*70.);c+=mix(B,C,.6)*gl*.55;}
for(int s=-1;s<2;s+=2){vec2 k=.105*float(s)*vec2(cos(Pl.y),sin(Pl.y));vec2 d=(p-vec2(k.x,k.y*.46+.018))/1.55;float r=length(d);vec2 z=rot(.25*float(s))*d;float di=length(vec2(z.x,z.y*4.2)),hot=exp(-sq((di-.047)/.013))*(1.+.75*z.x/.05)*(.6+.8*tx(vec3(z*9.,T*.05)).r);c*=smoothstep(.0195,.023,r);float front=step(z.y,0.);c+=mix(vec3(1.,.72,.42),C,.4)*(hot*(r<.021?front:1.)*1.25+exp(-sq((r-.0237)/.0011))*1.5+exp(-sq((r-.0275)/.0026))*step(0.,z.y)*.85+exp(-max(r-.023,0.)*60.)*.10*step(.0225,r));}
return vec4(c*smoothstep(0.,.5,Pl.x),0.);}`,
  // The real constellations, with the Milky Way where it runs behind them. Those near the cursor light up, a click lights them all. See chart.js.
  links: `uniform vec4 St[80],Ln[80];
vec4 scene(vec2 p){float I=Pl.x,go=.035*sin(T*.021);mat2 m=rot(go);p=m*p;vec2 h=m*Ms.xy;vec3 c=vec3(0.);float px=1./(R.y*V.z);
// which way we look, then where that lies in the Milky Way: x towards its middle, z off its plane
float ro=length(p)*P.w,a=2.*atan(ro*.5);vec3 d=vec3(p/max(length(p),1e-5)*sin(a),cos(a)),G=vec3(dot(d,P.xyz),dot(d,cross(Q.xyz,P.xyz)),dot(d,Q.xyz));
float w=fb(G*.95+.3,5),w2=fb(G*2.6+vec3(w*.3),6),b=G.z+.055*w,mid=smoothstep(-.4,1.,G.x),band=exp(-sq(b*(7.5-2.6*mid))),wide=exp(-sq(b*3.));
float rift=smoothstep(-.02,.62,fb(G*vec3(2.1,2.1,4.6)+vec3(0.,0.,w*.5),7)+.62*exp(-sq((b-.012)*22.))*(.35+.65*mid)-.16),clump=max(.62+.95*w2+.25*w,0.);
vec3 mw=(mix(A,B,.35)*wide*.30+mix(mix(B,vec3(1.),.4),C,.30+.45*mid)*band*(.55+1.25*mid))*clump*exp(-rift*wide*vec3(2.0,2.5,3.1)*(.6+.8*mid));c+=mw*.085;
{vec3 Y=G*46.;float g=pow(tx(Y).g,14.)*3.+pow(tx(Y*2.3+.4).g,12.)*1.6;c+=mix(B,vec3(1.),.6)*g*(band*(.3+mid)+.12*wide)*clump*exp(-rift*wide*2.6)*.20;}
c+=D*.10*(1.+.8*w);
// the figures: thin lines that stop short of every star
float lit=min(1.,wave(p,.55,.16)*1.6);for(int i=0;i<80;i++){vec4 l=Ln[i];if(l==vec4(0.))break;vec2 u=l.zw-l.xy,q=p-l.xy;float L=length(u);u/=L;float t=dot(q,u),y=abs(dot(q,vec2(-u.y,u.x)));if(y>.03||t<-.02||t>L+.02)continue;
float gap=min(.011,L*.22),from=smoothstep(.10+.45*fract(float(i)*.618),.45+.55*fract(float(i)*.618),I)*L;vec2 e=(l.xy+l.zw)*.5-h;float on=max(exp(-dot(e,e)*9.)*Ms.z,lit),in_=smoothstep(gap,gap+.004,t)*smoothstep(L-gap,L-gap-.004,t)*smoothstep(from+.004,from-.004,t);
c+=mix(A,B,.55+.45*on)*(exp(-sq(y/(px*.95)))*(.42+.95*on)+exp(-y*190.)*(.05+.22*on))*in_;}
for(int i=0;i<80;i++){vec4 s=St[i];if(s.w<.5)break;vec2 e=p-s.xy;float r2=dot(e,e);if(r2>.02)continue;float soft=sq(1.-r2*50.);vec2 k=s.xy-h;float on=max(exp(-dot(k,k)*9.)*Ms.z,lit),mg=pow(s.z,.62),tw=.92+.08*sin(T*(1.3+fract(float(i)*.37)*2.)+float(i)*7.),r=sqrt(r2),sz=px*(1.05+.62*min(mg,3.2));vec3 col=s.w>1.5?mix(C,vec3(1.,.55,.28),.35):mix(B,vec3(.86,.92,1.),.6);
float show=smoothstep(.0,.35,I*1.3-.3*fract(float(i)*.618));c+=(mix(col,vec3(1.),.55)*exp(-r2/(sz*sz))*(1.3+2.6*mg)+col*(exp(-r/(px*(3.2+3.*mg)))*.40*min(mg,3.)+exp(-r/(px*(13.+9.*min(mg,3.))))*.050*min(mg,3.)*soft))*tw*show*(1.+.8*on);}
return vec4(c*smoothstep(0.,.4,I),1.);}`,
  // a way through to another sky. It follows the cursor
  wormhole: `uniform sampler2D F;${FAR}vec3 one(vec2 p,float w){float n=fb(vec3(p*.7,.2),6),n2=fb(vec3(p*1.9+n*.4,.7),7),b=p.y*.9+p.x*.42+.22*n,band=exp(-b*b*5.),d=fb(vec3(p*vec2(1.2,1.9)+n*.2,.6),7)+.6*exp(-b*b*40.)-.12,lane=.30*log(1.+exp(d*5.));
vec3 c=mix(A,vec3(1.,.80,.62),band*.6)*max((band*.095+.020)*(.60+.95*n2+.5*n),0.)*exp(-lane*(.35+band)*vec3(1.6,2.1,2.7));return c*.70*(1.-P.y)+(dots(p,w)*(.55+1.5*band)*(1.-.5*min(lane,1.)*band)+dots(rot(1.)*p*2.3+4.,w*2.3)*.35*(.4+band))*(1.-P.y);}
vec3 two(vec2 p,float w){vec2 q=rot(.5)*(p-vec2(.03,.02));q.y*=1.55;float r=length(q)+1e-4;vec2 u=rot(-T*.012)*q/1.02;vec4 m=textureLod(F,u/2.24+.5,clamp(log2(w*2048./2.24),0.,8.));vec3 c=m.rgb*exp(-m.a*vec3(.40,.62,.90))*1.35*smoothstep(1.05,.9,length(u))+C*(exp(-r*17.)*1.9+exp(-r*6.5)*.22);return c+dots(p*1.1+3.,w*1.1)*.9+D*.3;}
vec4 scene(vec2 p){float Rw=P.x*(1.-pow(1.-Pl.x,3.))*(1.+.30*Pl.z)+1e-3;vec2 m=mix(vec2(.02*sin(T*.2),.02*cos(T*.26)),clamp(Ms.xy,-.6,.6)*.55,Ms.z);for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w>0.)Rw*=1.+.10*sin(v.z*11.)*exp(-v.z*2.2);}vec2 e=p-m;float r=length(e),px=1.3/(R.y*V.z);vec3 c;
if(r>Rw){float k=Rw/r;c=one(m+e*(1.-1.55*k*k)+vec2(Pl.y*.01,0.),px*(1.+k*k));}else{float x=r/Rw,z=sqrt(max(1.-x*x,1e-4));vec2 u=e/max(r,1e-4)*tan(min(asin(x)*.86,1.45))*.62;float far=smoothstep(.80,1.,x);c=mix(two(u*.78+m*.25+vec2(T*.0015,0.),px*(1.2+1.5*x*x)),one(rot(2.)*u*.5+1.7,px*3.),far*.75);c*=mix(1.,.72,far);}
float q=(r-Rw)/Rw;c+=mix(B,vec3(1.,.95,.88),.5)*(exp(-abs(q)*95.)*.42+exp(-abs(q)*14.)*.05);return vec4(c*smoothstep(0.,.3,Pl.x),0.);}`,
  // a world of rock and fire. The cursor melts it, a click is an impact
  lava: `vec4 scene(vec2 p){float R0=P.x,r=length(p);float I=smoothstep(0.,.5,Pl.x);if(r>R0){float e=r-R0;return vec4(mix(A,C,.35)*(exp(-e*17.)*.10+exp(-e*70.)*.22)*I,1.);}vec3 X=vec3(p,sqrt(R0*R0-r*r))/R0,N0=X;X.xz=rot(-Pl.y*.5)*X.xz;float w=fb(X*.8,4);vec3 Y=X*1.25*(1.+P.y)+w*.16;float a=1.-abs(tx(Y).r*2.-1.)*1.8,b=1.-abs(tx(Y*2.3+.4).a*2.-1.)*1.9,g=tx(X*5.).g;float hot=smoothstep(.25,1.1,fb(X*.5+3.,3)+.55);float cr=pow(max(a,0.),7.)*1.3+pow(max(b,0.),9.)*.7*hot+P.z*smoothstep(.10,.55,fb(X*.75+5.,5))*(.35+.9*g);vec2 e=p-Ms.xy;float melt=exp(-dot(e,e)*46.)*Ms.z,im=0.,rim=0.;for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w<=0.||length(v.xy)>R0)continue;float d=length(p-v.xy)*(1.+.25*w),s=.10*(1.-exp(-v.z*3.));im+=smoothstep(s,s*.3,d)*exp(-v.z*.33);rim+=exp(-sq((d-v.z*.30)/.014))*exp(-v.z*1.3);}
float heat=cr*(.55+1.3*melt)+melt*(.25+.55*g+.35*w)+im*(1.1+.5*g)+rim*1.1;float fl=.85+.15*sin(T*1.3+w*20.);heat*=fl;vec3 c=mix(A,C,smoothstep(.15,.8,heat))*heat*1.7+B*pow(max(heat-.7,0.),1.6)*2.;float d=max(0.,dot(normalize(N0+(vec3(g,tx(X*5.+.3).g,.5)-.5)*.5),normalize(vec3(-.6,.55,.4))));c+=D*(.25+.9*tx(X*3.).r)*(d*.8+.015);c+=mix(A,C,.35)*pow(1.-N0.z,3.)*.32;return vec4(mix(mix(A,C,.35)*.32,c,smoothstep(R0,R0-.0016,r))*I,0.);}`,
};
// The newer ones come from files of their own, each fetched when it's first needed.
const worlds = () => import('./worlds.js'), suns = () => import('./suns.js'), things = () => import('./things.js'), clash = () => import('./clash.js'), LATER = { earth: worlds, mars: worlds, ice: worlds, volcano: worlds, rise: worlds, twins: suns, nova: suns, arches: suns, belt: things, parade: things, mirror: things, crash: clash, moons: clash, pair: clash };
export const scene = async n => { if (!SCENES[n]) Object.assign(SCENES, (await LATER[n]()).default); return HEAD + SCENES[n] + TAIL; };
// The stars behind. In: which one. Out: a point, sometimes with rays.
export const STARS = [`uniform sampler2D I;uniform vec2 R;uniform float T,Z;uniform vec4 V,L,Y;uniform vec3 A,B,C;uniform vec4 Pl,Ms;uniform vec2 O;uniform float seed;out vec3 vc;flat out float vs,vk;
uint h(uint x){x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;x^=x>>16;return x;}
float r(inout uint s){s=h(s+0x9e3779b9u);return float(s>>8)/16777216.;}
void main(){uint s=h(uint(gl_VertexID)*7u+uint(seed*9973.));float a=r(s),b=r(s),c=r(s),d=r(s),e=r(s),g=r(s);vec2 p;float dim=1.;
if(Y.y>.5){float q=.075*Y.z*pow(pow(a*.985+1e-4,-.6667)-1.,-.5);float u=b*2.-1.,f=c*6.2832+T*.012/(q*3.+.25);vec3 X=q*vec3(sqrt(1.-u*u)*cos(f),u,sqrt(1.-u*u)*sin(f));float I=1.-pow(1.-Pl.x,4.);X*=I;X=mix(X,X*mix(.35,.9,g),Pl.w);vec2 g0=X.xy,e2=g0-Ms.xy;float d2=dot(e2,e2);g0+=e2*(.010/(d2+.02))*Ms.z*(1.-Pl.w)*exp(-d2*20.)*2.;g0=mix(g0,Ms.xy+X.xy*(.55+.5*sin(e*9.+T*.3)),Pl.w*(.6+.4*g));p=V.xy+g0*V.z;dim=mix(3.,1.,I);}
else{dim=smoothstep(c*.8,c*.8+.2,Pl.x);p=(fract(vec2(a,b)+O)-.5)*vec2(R.x/R.y,1.)*1.06;}
vec2 m=p-L.xy;float l=length(m)+1e-5;p=L.xy+m/l*(l+sqrt(l*l+4.*L.z*L.z))*.5;float mag=pow(d,Y.w);
vec3 k=e<.42?mix(vec3(.62,.76,1.),vec3(1.),g):e<.8?mix(vec3(1.),vec3(1.,.86,.62),g):mix(vec3(1.,.72,.42),vec3(1.,.5,.32),g);if(Y.y>.5&&d>.985)k=g<.6?vec3(1.,.55,.3):vec3(.5,.72,1.);
float tw=.88+.12*sin(T*(1.2+3.*g)+e*40.);float br=.10+3.4*mag;float px=1.25+3.*pow(mag,1.6);bool big=Y.y<.5&&uint(gl_VertexID)<uint(Y.x);vs=0.;if(big){px=(34.+110.*c*c);br=1.1+1.9*c;vs=1.;}
vk=Z;vec2 q=p*vec2(R.y/R.x,1.)*2.;float tr=textureLod(I,q*.5+.5,0.).a;if(big)tr=smoothstep(.25,.75,tr);gl_Position=vec4(q,0.,1.);gl_PointSize=px*R.y/900.*(big?1.:1.15);vc=k*br*dim*tw*tr;}`, `in vec3 vc;flat in float vs,vk;out vec4 o;void main(){vec2 p=gl_PointCoord*2.-1.;float r=dot(p,p);if(vs<.5){o=vec4(vc*exp(-r*3.2)*smoothstep(1.,.7,r),0.);return;}float a=exp(-r*420.)*7.+exp(-sqrt(r)*17.)*.55;int n=vk>5.?3:2;float t=vk>5.?1.0472:1.5708,z=vk>5.?.5236:.0;for(int i=0;i<n;i++){float w=z+t*float(i);vec2 q=vec2(cos(w)*p.x+sin(w)*p.y,cos(w)*p.y-sin(w)*p.x);a+=exp(-abs(q.y)*85.)*exp(-abs(q.x)*4.6)*1.5;}o=vec4(vc*a*smoothstep(1.,.6,r),0.);}`];
export const FAR_SKY = HEAD + BEHIND;
// The thing itself, with the far sky where it lets light through. The far sky moves a little with the mouse, being further away.
export const COPY = `uniform sampler2D I,J;uniform vec2 R,by;uniform float far;out vec4 o;void main(){vec2 u=gl_FragCoord.xy/R;vec4 c=textureLod(I,u,0.);
if(far>0.)c.rgb+=textureLod(J,.5+(u-.5)/1.04+by,0.).rgb*c.a*far;o=vec4(c.rgb,1.);}`;
// Every frame looks from a hair's breadth further along, and this adds the frames up: fine lines come out whole, grain disappears,
// and what's worked out for fewer dots than the screen has still ends up as sharp as the screen. What was there before only counts where it still fits.
export const STEADY = `uniform sampler2D I,K;uniform vec2 R,Z,Jit;uniform float mixin;out vec4 o;
vec4 dim(vec4 c){return vec4(c.rgb/(1.+max(c.r,max(c.g,c.b))),c.a);}vec4 back(vec4 c){return vec4(c.rgb/max(1.-max(c.r,max(c.g,c.b)),2e-3),c.a);}
void main(){vec2 u=gl_FragCoord.xy/R,x=u*Z-Jit,k=R/Z;ivec2 c=ivec2(floor(x)),m=ivec2(Z)-1;vec4 s=vec4(0.),a=s,b=s;float W=0.,best=0.;
for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){ivec2 q=c+ivec2(i,j);vec4 t=dim(texelFetch(I,clamp(q,ivec2(0),m),0));vec2 d=vec2(q)+.5-x,e=d*k;float w=exp(-dot(d,d)*3.);s+=t*w;W+=w;vec2 n=abs(d);n=mix(.75-n*n,.5*(1.5-n)*(1.5-n),step(.5,n));float g=max(n.x*n.y,0.);a+=t*g;b+=t*t*g;best=max(best,exp(-dot(e,e)*1.1));} // a, b: what's usual here, without steps from dot to dot
s/=W;if(mixin>=1.){o=back(s);return;}b=sqrt(max(b-a*a,0.))*1.5;vec4 h=clamp(dim(textureLod(K,u,0.)),min(a-b,s),max(a+b,s));o=back(mix(h,s,clamp(mixin*best,mixin*.32,1.)));}`;
