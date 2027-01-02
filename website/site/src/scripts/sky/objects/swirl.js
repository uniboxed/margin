// Clouds that really flow. Every dot of a planet asks where its gas came from: it's carried back through the winds, step by step,
// and takes the colour the gas had there. Stripes that the winds drag out, fold and curl up are what makes a giant planet look like one.
export const SWIRL = `uniform sampler3D Gd;
vec3 slope(vec3 p,vec3 f){return (textureLod(Gd,p*f+S.zxy,0.).xyz*2.-1.)*f;}
float jet(float y){return sin(y*23.+1.1*sin(y*7.+1.))*.62+.38*sin(y*41.+2.);}
// two lasting storms and the small ones along one band. xyz: where. w: how big
const vec4 OVAL[8]=vec4[8](vec4(0.43182,-0.37013,0.82252,.150),vec4(-0.62324,0.22852,0.74789,.055),vec4(-0.15235,-0.62971,0.76175,.050),vec4(0.20463,-0.64457,0.73665,.046),vec4(0.65408,0.48529,0.58023,.060),vec4(-0.73283,-0.38677,-0.55980,.10),vec4(0.10102,0.40406,-0.90914,.08),vec4(-0.52557,-0.61654,0.58622,.044));
// late: 0 at the first steps, 1 further back. Small eddies met only just now would cut every edge into even teeth; those met long ago are drawn out by now.
vec3 wind(vec3 X,float t,float rough,float late){float y=X.y,J=jet(y),q=smoothstep(.55,.95,abs(y));vec3 v=vec3(X.z,0.,-X.x)*J*.42*(1.-q);
float edge=.45+.9*sq(1.-abs(J))+1.1*q;vec3 g=slope(X+vec3(0.,t*.25,0.),vec3(.50,.95,.50))*.27+slope(X+vec3(t*.4),vec3(1.40,2.6,1.40))*.125*(.45+.55*late)+slope(X.zxy+vec3(t*.7),vec3(3.4,3.9,3.4)).yzx*.055*late*late;v+=cross(X,g)*edge*rough;return v;}
`;
// Where on the ball a dot lies, before any wind. BALL: how big it is, MID: where its middle is. A click stirs what's under it.
const BALL_ = `
vec3 front(vec2 p){vec3 X=normalize(vec3(p,sqrt(max(BALL*BALL-dot(p,p),0.))));X.xy=rot(-.12)*X.xy;X.xz=rot(-Pl.y*.35)*X.xz;return X;}
vec2 stir(vec2 p,out float spot){spot=0.;for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w<=0.)continue;vec2 m=v.xy-MID,d=(p-m)*vec2(1.,1.45);float k=exp(-dot(d,d)*(260.-90.*min(v.z*.6,1.)))*smoothstep(0.,.5,v.z)*smoothstep(9.,6.5,v.z);p=m+rot(k*5.5)*(p-m);spot+=k;}return p;}
const vec3 SUN=vec3(-.6263,.4041,.6667);
`;
// Going back through the winds takes many small steps, or edges get teeth. So it's done once for a smaller picture (MAPS): how far each bit of gas has come.
// The ball itself is then drawn sharp from that. box: which part of the ball the picture holds, middle and half size.
export const DRIFT = (ball, mid, box) => SWIRL + `#define BALL ${ball}
#define MID ${mid}
` + BALL_ + `void main(){vec2 p=((gl_FragCoord.xy/R*2.-1.)*vec2(${box[2]},${box[3]})+vec2(${box[0]},${box[1]}))*BALL;float r=length(p)/BALL,spot;vec3 n0=vec3(p/BALL,sqrt(max(1.-r*r,0.)));o=vec4(0.);if(r>1.03||dot(n0,SUN)<-.16)return;
vec3 X0=front(p),X=front(stir(p,spot)),H0=front(Ms.xy-MID);float hand=Pl.w*Ms.z*step(length(Ms.xy-MID),BALL),t=T*.010;
const int ST=40;const float dt=.0275;for(int i=0;i<ST;i++){vec3 v=wind(X,t,1.,min(float(i)*dt*2.2,1.));
for(int k=0;k<8;k++){vec4 C0=OVAL[k];vec3 d=X-C0.xyz;d.y*=1.55;float e=dot(d,d)/(C0.w*C0.w);if(e>7.)continue;float s=exp(-e*.85);v=mix(v,cross(X,d)*(k==0?-3.6:-4.6)*(1.+.5*e),min(1.,s*1.6));}
if(abs(hand)>.01){vec3 d=X-H0;v+=cross(X,d)*hand*1.5*exp(-dot(d,d)*26.);}X=normalize(X-v*dt);}
o=vec4(X-X0,1.);}`;
export const GAS = (ball, mid, box) => SWIRL + `uniform sampler2D F;
#define BALL ${ball}
#define MID ${mid}
` + BALL_ + `// The picture, read smoothly. It's redrawn a strip at a time (Go: how far the ball had turned by then), so look where this gas was at that moment.
vec3 come(vec2 p){float late=(Pl.y-Go[int(clamp((p.y/BALL-float(${box[1]}))/float(${box[3]})*2.+2.,0.,3.))])*.35;if(late!=0.){vec3 n=normalize(vec3(p,sqrt(max(BALL*BALL-dot(p,p),0.))));n.xy=rot(-.12)*n.xy;n.xz=rot(-late)*n.xz;n.xy=rot(.12)*n.xy;p=n.xy*BALL;}
vec2 z=vec2(textureSize(F,0)),x=((p/BALL-vec2(${box[0]},${box[1]}))/vec2(${box[2]},${box[3]})*.5+.5)*z-.5,i=floor(x),t=x-i,w0=(1.-t)*(1.-t)*(1.-t)/6.,w1=(4.-6.*t*t+3.*t*t*t)/6.,w3=t*t*t/6.,w2=1.-w0-w1-w3,g0=w0+w1,g1=w2+w3,a=(i-.5+w1/g0)/z,b=(i+1.5+w3/g1)/z;
return textureLod(F,a,0.).xyz*g0.x*g0.y+textureLod(F,vec2(b.x,a.y),0.).xyz*g1.x*g0.y+textureLod(F,vec2(a.x,b.y),0.).xyz*g0.x*g1.y+textureLod(F,b,0.).xyz*g1.x*g1.y;}
// the colour the gas had there, and in t: light or dark, and how streaky
vec3 gas(vec3 X,out vec3 t){float y=X.y,f1=tx(X*vec3(1.1,3.4,1.1)).r-.5,f2=tx(X*vec3(2.7,8.5,2.7)+f1*.5).a-.5,f3=tx(X*vec3(6.1,17.,6.1)+f2*.4).r-.5,f4=tx(X*vec3(13.,31.,13.)).a-.5;
float la=y+.045*f1+.026*f2+.014*f3;float b0=tx(vec3(la*1.05,.21,.55)).r-.5,b1=tx(vec3(la*2.6,.43,.15)).a-.5,b2=tx(vec3(la*7.1,.13,.35)).r-.5,b3=tx(vec3(la*17.,.63,.75)).a-.5;
float belt=smoothstep(-.42,.42,.52*sin(la*17.5+.9*sin(la*6.+P.y))+1.5*b0+.9*b1+.55*b2);float pole=smoothstep(.50,.92,abs(y+.10*f1));
vec3 k=mix(A,B,belt);k=mix(k,C,clamp(.55*(1.-belt)*(.5+2.4*b1)+.9*b2*belt+.35*max(f1,0.),0.,.75));
k=mix(k,A*.42,clamp((-b1-b2*.8-.10)*1.7,0.,.7)*(1.-.6*belt));k=mix(k,vec3(.42,.47,.55),clamp(b3*1.6+f2*1.2-.12,0.,.42)*(1.-belt)*.8);
k*=1.+.62*f2*(1.-.45*belt)+.55*f3*(1.-.4*belt)+.40*f4*(1.-.3*belt)+.35*b3;k=mix(k,mix(A,vec3(.40,.44,.50),.50)*(.85+.9*f2+.8*f3),pole*.80);t=vec3(belt,f2,f3);return k;}
vec4 big(vec2 p){const vec3 L0=SUN;float R0=BALL,r=length(p),I=smoothstep(0.,.5,Pl.x);
if(r>R0){float e=r-R0;return vec4(mix(B,vec3(.7,.82,1.),.5)*(exp(-e*60.)*.10+exp(-e*420.)*.40)*I*smoothstep(-.35,.8,dot(p/r,normalize(L0.xy))),1.);}
vec2 g=p;float spot,red=0.,white=0.;stir(p,spot);vec3 X=normalize(front(p)+come(p));
for(int k=0;k<8;k++){vec4 C0=OVAL[k];vec3 d=X-C0.xyz;d.y*=1.55;float e=sqrt(dot(d,d))/C0.w;if(k==0||k==5)red=max(red,smoothstep(1.15,.55,e));else white=max(white,smoothstep(1.05,.35,e));}
// four looks inside every dot, or thin streaks turn to stairs
vec3 dx=dFdx(X)*.375,dy=dFdy(X)*.375,t1,t2,t3,t4;float far_=min(1.,.06/(length(dx)+length(dy)+1e-5));dx*=far_;dy*=far_;vec3 k=(gas(X+dx*.33+dy,t1)+gas(X+dx-dy*.33,t2)+gas(X-dx*.33-dy,t3)+gas(X-dx+dy*.33,t4))*.25;const vec3 W=vec3(1.,.8,.5);vec2 sl=vec2(dot(t2-t4,W),dot(t1-t3,W))/.75;sl=vec2(sl.x+.33*sl.y,sl.y-.33*sl.x)*.9*R.y*V.z*R0;sl*=.10/(length(sl)+9.);t1=(t1+t2+t3+t4)*.25;float belt=t1.x,f2=t1.y,f3=t1.z;
k=mix(k,D*(1.05+.8*f2+.7*f3),clamp(red*.92+spot*1.2,0.,.92));k=mix(k,B*(1.12+.3*f3),white*.85);k=max(k,vec3(.004));
vec3 n0=vec3(g,sqrt(max(0.,R0*R0-dot(g,g))))/R0;
float mu=max(n0.z,0.),d=dot(normalize(n0-vec3(sl,0.)),L0),lit=smoothstep(-.10,.95,d);lit*=lit*(1.6-.6*lit);
vec3 c=k*lit*1.75*mix(vec3(.50,.44,.42),vec3(1.),pow(mu,.55));c+=mix(B,vec3(.6,.75,1.),.6)*pow(1.-mu,4.)*lit*.30;c+=k*vec3(1.,.42,.2)*smoothstep(.0,.16,d)*smoothstep(.34,.12,d)*.10;
return vec4(mix(mix(B,vec3(.7,.82,1.),.5)*.50*smoothstep(-.35,.8,dot(normalize(g+1e-5),normalize(L0.xy))),c,smoothstep(R0,R0-.0016,length(g)))*I,0.);}`;
// one ball in the sky, and one so close that it fills the view (see clash.js)
const ONE = ['P.x', 'vec2(0.)', [0, 0, 1.01, 1.01]];
export const NEAR = ['1.02', 'vec2(P.x*min(1.,As/1.6),P.y)', [0, .5, 1.01, .51]];
export const GIANT = GAS(...ONE) + `vec4 scene(vec2 p){return big(p);}`;
export const DRIFTS = { giant: { size: [1280, 1280], flat: 1, code: DRIFT(...ONE) }, moons: { size: [1600, 808], flat: 1, code: DRIFT(...NEAR) } };
