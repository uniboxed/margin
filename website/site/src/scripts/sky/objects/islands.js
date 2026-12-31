// Galaxies as a big telescope sees them. The disc is drawn once from above (MAP): arms, dust, young blue stars, pink gas, clusters.
// Then every line of sight is walked through that disc, which has a thickness, so dust in front really hides what's behind it.
// P.x: 0 a spiral, 1 two that pull each other apart, 2 a ring. P.y: how far it's tipped. P.z: how open the arms are.
const SIDE = 2048;
export const MAP = `const float REACH=1.12;
float web(vec3 X,int n){float s=0.,a=.6,w=1.;for(int i=0;i<n;i++){float v=max(0.,1.-abs(tx(X).r*2.-1.)*2.3);v*=v;s+=a*v*w;w=clamp(v*1.7+.15,0.,1.);X=X.yzx*2.13+.37;a*=.62;}return s;}
vec3 lane(float sp,float lr,float a,float b){return vec3(cos(sp)*a,sin(sp)*a,lr*b);} // stretched along the arms, with no seam
void main(){vec2 q=(gl_FragCoord.xy/R-.5)*2.*REACH;float r=length(q)+1e-4,a=atan(q.y,q.x),lr=log(r);vec3 c=vec3(0.);float dust=0.;vec3 X=vec3(q,.3);
vec2 w=vec2(fb(X*.9,5),fb(X*.9+3.3,5));vec3 old=Old,blue=Blue,pink=Pink;
float cell=0.,c2=0.;{vec3 Y=vec3(q+w*.012,.1);cell=pow(max(tx(Y*2.9).g,0.),9.)*3.2+pow(tx(Y*6.1+.4).g,10.)*2.6;c2=pow(tx(Y*11.3+.2).g,9.)*1.8+pow(tx(Y*19.+.6).g,8.);}
float grain=.72+.56*tx(vec3(q*23.,.2)).r;
if(P.x<1.5){float W=P.z,sp=a+lr*W+.32*w.x+.12*fb(X*2.6,4);float t=sp*2.;
float arm=pow(.501+.499*cos(t),2.6),inner=pow(.501+.499*cos(t-.80+.5*w.y),9.),arm2=pow(.501+.499*cos(t*1.5+1.9+w.y*1.4),4.)*smoothstep(.28,.6,r);
float patchy=.35+1.05*smoothstep(-.45,.5,fb(lane(sp,lr,.55,.42),5));float A0=(arm*(1.-.15*arm2)+.42*arm2)*patchy;
float thin=web(lane(sp+.25*w.y,lr,1.35,.95),6),spur=web(lane(a+lr*W*.45+.4*w.x,lr,2.3,1.7),6),fine=web(vec3(q*2.3+w*.10,.5),6);
float disc=exp(-r*3.3)*smoothstep(1.10,.72,r+.10*w.x),far=smoothstep(1.06,.55,r+.16*w.y);
c+=old*disc*(.40+.55*A0)*1.15*grain+old*exp(-r*r*170.)*2.0;
float yb=A0*exp(-r*1.9)*smoothstep(.05,.24,r)*far;c+=blue*yb*(.22+1.9*pow(max(0.,fb(X*3.7,5)*.5+.5),2.)+1.8*c2)*1.5;
c+=mix(blue,vec3(1.),.45)*c2*A0*yb*2.2;float gas=cell*pow(A0,1.5)*smoothstep(.10,.26,r)*exp(-r*1.5)*far;c+=pink*gas*3.6+mix(pink,vec3(1.),.52)*pow(cell,2.2)*A0*.30*exp(-r*1.5)*far*smoothstep(.1,.25,r);
dust=(inner*(1.6+1.6*thin)+thin*(.55+.9*arm)*.85+spur*(.25+1.05*A0)*.75+fine*.38)*smoothstep(.02,.10,r)*exp(-r*1.35)*far*2.7;}
else{ // a small galaxy fell straight through: a wave of new stars runs outwards, spokes trail behind it
float off=.05*cos(a-.8),Rr=.78*(1.+.055*w.x+.03*sin(a*2.+1.))+off,x=(r-Rr)/.070,ring=exp(-x*x*(x>0.?1.8:.75)),inn=exp(-sq((r-.235-.4*off)/.035));
float clump=.25+1.5*pow(max(0.,fb(vec3(cos(a),sin(a),r*.5)*1.6,5)*.5+.5),2.2);float sp=a+lr*1.15+.5*w.x;float spoke=web(lane(sp,lr,2.4,.30),6),spoke2=pow(.501+.499*cos(sp*9.+3.*w.y),3.);
float mid=smoothstep(.22,.34,r)*smoothstep(.78,.55,r);c+=blue*ring*clump*(.30+1.9*c2)*1.15+mix(blue,vec3(1.),.5)*ring*c2*clump*1.0+pink*ring*cell*clump*3.4;
float soft=smoothstep(-.42,.62,fb(lane(sp,lr,1.25,.34),6)),wisp=smoothstep(-.1,.7,fb(vec3(q*1.9+w*.2,.4),6));c+=mix(old,blue,.45)*mid*(.016+.21*soft*soft*spoke2*(.35+.9*wisp)+.045*soft*wisp)*grain+old*exp(-sq((r-Rr)/.16))*.045;c+=old*(exp(-r*9.)*1.5+inn*.55*(.6+.8*tx(vec3(q*4.,.6)).r)+exp(-r*r*400.)*2.)*grain+pink*inn*cell*.9;
dust=(web(lane(a+lr*2.2,lr,1.2,.9),6)*exp(-sq((r-.17)/.09))*2.6+(.10+.55*spoke*soft)*wisp*mid*.42+ring*web(vec3(q*2.6,.2),6)*1.1);}
// clusters and single bright stars
for(int l=0;l<3;l++){float n=70.*exp2(float(l)*.9);vec2 g=q*n,i=floor(g);vec4 h=h4(i+float(l)*41.+S.w*90.);vec2 e=(g-i-.2-.6*h.xy)/n*R.x*.5/REACH;float near=dot(c,vec3(.33));float m=pow(h.z,6.);if(h.w<clamp(near*2.6-.01,0.,.8))c+=mix(mix(blue,vec3(1.),.7),old,step(.6,fract(h.w*31.)))*exp(-dot(e,e)/(.55+.9*m))*(.10+1.7*m)*(.25+near*1.4);}
c*=smoothstep(1.11,1.0,max(abs(q.x),abs(q.y)));o=vec4(max(c,0.),max(dust,0.)*smoothstep(1.11,1.,r));}`;
export const GALAXY = `uniform sampler2D F;const float REACH=1.12;
// one galaxy. i: how far it's tipped. az: how far it has turned. big: its size
vec3 isle(vec2 p,float i,float az,float big,float j,float bulge,float soft,inout vec3 thr){p/=big;float ci=cos(i),si=sin(i);vec3 c=vec3(0.);const float H=.05;
float z1=(H+p.y*si)/ci,z0=(-H+p.y*si)/ci;if(si>.02){float a=(1.12-p.y*ci)/si,b=(-1.12-p.y*ci)/si;z1=min(z1,a);z0=max(z0,b);}if(z1<=z0||abs(p.x)>1.12)return c;
const int N=30;float ds=(z1-z0)/float(N),px=float(${SIDE})/(2.*REACH)/(R.y*V.z*big),lod=log2(max(px,ds*si*float(${SIDE})/(2.*REACH)*.13))+soft;mat2 go=rot(az);float light=0.;
for(int n=0;n<N;n++){float z=z1-ds*(float(n)+j);vec3 Q=vec3(p.x,p.y*ci+z*si,z*ci-p.y*si);float r=length(Q.xy);
vec4 m=textureLod(F,(go*Q.xy)/(2.*REACH)+.5,lod);float az2=abs(Q.z),hs=.0045+.026*exp(-r*6.);vec3 e=m.rgb*exp(-az2/hs)/(2.*hs);
float rb=length(vec3(Q.xy,Q.z*1.35));e+=Old*1.02*bulge*(exp(-rb*17.)*22.+exp(-rb*46.)*150.)+mix(Old,vec3(1.),.33)*exp(-rb*6.)*.05;
float tau=m.a*exp(-az2/.0040)/.0080*1.25;vec3 k=exp(-tau*ds*vec3(.70,1.12,1.65));c+=thr*sqrt(k)*e*ds;thr*=k;}
return c;}
vec4 scene(vec2 p){float I=1.-pow(1.-Pl.x,3.),j=dith();vec3 thr=vec3(1.),c;float az=Pl.y*.5+2.2*(1.-I)*(1.-I);
vec2 e=p-Ms.xy;float l2=dot(e,e);p-=e*.16*exp(-l2*30.)*Ms.z*(1.+Pl.z);float wv=wave(p,.34,.030);p=shove(p,.34,.05,.030); // the cursor pulls stars towards it, a click sends a wave through
if(P.x>.5&&P.x<1.5){ // two galaxies: the big one's far arm is drawn out towards the small one
vec2 q=p-vec2(-.10,.09);float a=atan(q.y,q.x),r=length(q);float pull=smoothstep(.18,.62,r)*pow(max(0.,cos(a+.95)),2.);q-=vec2(.58,-.80)*pull*.26;q+=vec2(-.8,.35)*smoothstep(.25,.6,r)*pow(max(0.,cos(a-2.7)),3.)*.13;
float drawn=smoothstep(.02,.55,pull);c=isle(rot(.35)*q,P.y,az,.50,j,.8,drawn*3.6,thr); // where it's drawn out, its stars would turn to streaks: blurred there, with new ones on top
if(drawn>0.){float l0=dot(c,vec3(.33)),n1=fb(vec3(p*3.1,.6),6),n2=pow(tx(vec3(p*7.3,.2)).g,7.)*3.+pow(tx(vec3(p*15.,.7)).g,7.)*2.;c=mix(c,c*(.72+.75*n1)+(mix(Blue,vec3(1.),.4)*n2*1.1+Pink*pow(tx(vec3(p*5.1,.5)).g,10.)*3.)*l0,drawn);vec2 g=p*230.,i=floor(g);vec4 h=h4(i+S.w*70.);vec2 e2=(g-i-.2-.6*h.xy)/230.*R.y*V.z;if(h.w<min(l0*3.,.6))c+=mix(vec3(.75,.85,1.),Old,step(.5,h.x))*exp(-dot(e2,e2)/(.5+1.2*pow(h.z,6.)))*(.05+.7*pow(h.z,6.))*drawn;}
vec2 s=p-vec2(.33,-.31);float a2=atan(s.y,s.x),r2=length(s);s-=vec2(-.55,.83)*smoothstep(.06,.24,r2)*pow(max(0.,cos(a2-2.2)),2.)*.11;
vec3 th2=thr;c+=isle(rot(-.9)*s,1.12,az*1.6+2.,.235,j,1.5,smoothstep(.02,.6,pow(max(0.,cos(a2-2.2)),2.)*smoothstep(.06,.24,r2))*2.5,th2);thr=min(thr,th2);
float t=dot(p-vec2(-.10,.09),normalize(vec2(.43,-.40))),y=dot(p-vec2(-.10,.09),normalize(vec2(.40,.43)));float br=exp(-sq((y-.05*sin(t*7.))/(.045+.05*fb(vec3(p*1.4,.3),4))))*smoothstep(.10,.30,t)*smoothstep(.62,.42,t);c+=mix(vec3(.5,.68,1.),vec3(1.,.8,.6),.45)*br*(.05+.10*max(0.,fb(vec3(p*2.6,.7),5)+.3));}
else c=isle(p,P.y,az,.5,j,P.x>1.5?.35:P.w,0.,thr);
c*=1.+1.1*exp(-l2*26.)*Ms.z;c=c*(1.+1.2*wv)+vec3(.35,.6,1.)*wv*dot(c,vec3(.5));return vec4(c*smoothstep(0.,.45,Pl.x)*1.5,min(dot(thr,vec3(.333)),1.)*exp(-dot(c,vec3(1.6))));}`;
export const SIZE_OF_MAP = [SIDE, SIDE];
