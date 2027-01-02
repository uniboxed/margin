// Big things close together: two worlds that hit, moons in front of a giant, two black holes.
import { GAS, NEAR } from './swirl.js';
import { FAR } from './scenes.js';
import { CHIP } from './things.js';
import { GROUND } from './worlds.js';
// the ground of the other worlds; the giant has brought the block it reads already
const HELP = GROUND.replace('uniform sampler3D Gd;\n', '');
export default {
  crash: `uniform sampler3D Gd;
${CHIP}vec3 slope(vec3 p){return textureLod(Gd,p+S.xyz,0.).xyz*2.-1.;}
vec3 up(vec3 p,int n){vec3 g=vec3(0.);float a=1.;for(int i=0;i<n;i++){g+=a*slope(p);p=p*2.07+.13;a*=.94;}return g;}
vec3 lift(vec3 X,vec3 g){return normalize(X-(g-X*dot(g,X)));}
// one of the two worlds: burnt crust, and light from below wherever it cracks. hit: where the other one struck
vec4 world(vec2 d,float r0,vec3 hit,vec3 l,float s,float all){float r=length(d);if(r>r0)return vec4(0.);vec3 X=vec3(d,sqrt(r0*r0-r*r))/r0,Y=X;Y.xz=rot(T*.006+s)*Y.xz;float e=acos(clamp(dot(X,hit),-1.,1.)),n=fb(Y*.55+s,5),f=fb(Y*2.1+s,4),q=e+.34*n;
float a1=1.-abs(tx(Y*1.15+s+n*.12).r*2.-1.)*1.9,a2=1.-abs(tx(Y*2.6+s).a*2.-1.)*2.,a3=1.-abs(tx(Y*6.1+s).r*2.-1.)*2.1;float near=exp(-max(q-all,0.)*2.3);
float cr=pow(max(a1,0.),9.-5.*near)*(.25+2.*near)+pow(max(a2,0.),9.-4.*near)*1.5*near+pow(max(a3,0.),6.)*.9*near*near;float sea=smoothstep(all+.62,all+.18,q+.22*f);
float ring=0.;for(int i=0;i<3;i++){float w=fract(T*.030+float(i)/3.)*2.6;ring+=exp(-sq((q-w-all)/.045))*exp(-w*1.4)*.8;}for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w>0.)ring+=exp(-sq((q-all-v.z*.9)/.07))*exp(-v.z*1.1)*2.;}
float heat=cr*.95+sea*(1.05+.55*f+.35*a2)+ring*(.4+.8*max(a2,0.));vec3 g=up(Y*.55+s,5)*.34+up(Y*2.1+s,4)*.20;vec3 N0=lift(X,g);float mu=dot(X,l),li=max(dot(N0,l),0.)*smoothstep(-.06,.14,mu);
vec3 k=mix(D,D*2.1+.02,smoothstep(-.3,.5,n+.4*f))*(.6+.8*tx(Y*5.+s).r);vec3 c=k*li*2.6+k*A*2.4*pow(max(dot(N0,hit),0.),2.)*exp(-e*.7);
c+=mix(A*.55,A,smoothstep(.05,.45,heat))*min(heat,1.3)*1.5+C*pow(max(heat-.45,0.),1.4)*1.7+B*pow(max(heat-1.0,0.),1.5)*2.4;c+=A*pow(1.-X.z,3.)*(.05+.5*near);return vec4(c,smoothstep(1.,1.-2.5/(R.y*V.z*r0),r/r0));}
vec4 scene(vec2 p){float I=1.-pow(1.-Pl.x,3.);p=shove(p,.5,.06,.012);vec3 l=normalize(vec3(.55,.45,.40));float r1=P.x,r2=P.x*P.y,an=P.z;vec2 u=vec2(cos(an),sin(an)),o1=-u*r2*.55,gap=u*(r1+r2*.62+(1.-I)*.5),o2=o1+gap,at=o1+u*r1*.96;vec3 h1=normalize(vec3(u,.42)),h2=normalize(vec3(-u,.42));
vec3 c=vec3(0.);float a=1.;vec2 d=p-at;float r=length(d),v=dot(d,u),w=dot(d,vec2(-u.y,u.x)),th=atan(w,v),flow=T*.055;
// what is thrown out: a sheet to both sides, thinning into streaks and dust
float side=abs(sin(th)),fan=pow(side,5.)+.05;float L1=log(r+.012);float s1=tx(vec3(th*1.1,L1*.35-flow*.5,.2)).r,s2=1.-abs(tx(vec3(th*3.7,L1*.55-flow,.6)).r*2.-1.)*1.9,s3=1.-abs(tx(vec3(th*9.3,L1*.8-flow*1.3,.1)).a*2.-1.)*2.;
float len=.085+.13*sq(tx(vec3(th*.8,.4,.7)).r*1.5);float spray=fan*exp(-r/len)*(.22+1.5*s1*s1+1.7*pow(max(s2,0.),3.)+1.2*pow(max(s3,0.),4.));vec3 sp=mix(A,C,smoothstep(.35,.0,r))*spray*1.0+B*spray*exp(-r*22.)*1.2;
float dust=fan*.8*exp(-sq((r-.24)/.17))*smoothstep(.35,.8,fb(vec3(rot(flow*.2)*d*1.3,.3+T*.002),5)+.55);vec3 smoke=mix(D*1.5,A*.5,exp(-r*5.))*dust;
vec4 W1=world(p-o1,r1,h1,l,1.,.16),W2=world(p-o2,r2,h2,l,4.,.55);
c=mix(c,W1.rgb,W1.a);a*=1.-W1.a;c=mix(c,W2.rgb,W2.a);a*=1.-W2.a;
c=c*(1.-min(dust*.55,.6))+smoke*.75+sp*I*(1.+.8*Pl.z);a*=1.-min(dust*.8+spray*.6,.85);
// rocks on their way out
for(int k=0;k<3;k++){float n=k==0?5.:k==1?9.:15.;vec2 g=vec2(th*n/3.14159*1.6,L1*n*.42-T*.02*(1.+float(k)*.4));vec2 i=floor(g);vec4 h=h4(i+float(k)*31.+S.x*9.);if(h.w>.10+.55*fan)continue;vec2 e=(g-i-.3-.4*h.xy)*vec2(1.,1.+.5*h.y);float R1=.022+.150*pow(h.z,4.),px=1.6/(R.y*V.z)/(r*3.14159/n/1.6)/R1;if(length(e)>R1*(1.45+px))continue;vec3 nn;float q=chip(e/R1,h,h.x*6.28+T*.15*(h.y-.5),nn);if(q>1.+px)continue;float hot=exp(-r*3.4)*(.35+.9*h.y);vec2 dl=vec2(dot(l.xy,vec2(-sin(th),cos(th))),dot(l.xy,vec2(cos(th),sin(th))));
vec3 kk=D*3.*max(dot(nn,normalize(vec3(dl,.4))),0.)+A*max(-nn.y,0.)*.9*exp(-r*2.6)+mix(A,C,hot)*pow(max(1.-abs(tx(vec3(e/R1*.55,h.x)).r*2.-1.)*1.8,0.),2.)*hot*2.6+mix(C,vec3(1.),.2)*hot*hot*1.4*smoothstep(.06,.02,R1);float m=smoothstep(1.+px,1.-px,q)*smoothstep(.03,.08,r)*smoothstep(.85,.55,r)*I;c=mix(c,kk,m);a*=1.-m;}
c+=mix(C,vec3(1.),.45)*(exp(-r*r*2600.)*2.6+exp(-r*27.)*.95+exp(-r*5.)*.09)*mix(.2,1.,I)*(1.+.12*sin(T*1.7));c+=mix(C,vec3(1.),.4)*(exp(-abs(w)*260.)*exp(-abs(v)*14.)+exp(-abs(v)*260.)*exp(-abs(w)*9.))*.40*I;
return vec4(c*smoothstep(0.,.35,Pl.x),a);}`,
  moons: GAS(...NEAR) + `
${HELP}vec4 scene(vec2 p){float I=smoothstep(0.,.5,Pl.x),as=min(1.,As/1.6);vec2 O0=MID;vec3 L0=normalize(vec3(-.62,.40,.66));float t=T*.004+P.z;
vec2 m1=vec2(mod(.62+t,2.6)-1.3,.12+.05*sin(t*2.)),m2=vec2(mod(1.55+t*1.7,2.6)-1.3,-.13+.04*sin(t*3.));m1.x*=as;m2.x*=as;float r1=.098,r2=.046;
vec2 g=p-O0;vec4 o=big(g);float r=length(g);
// their shadows, long and soft at the edge, further from the sun than they are
if(r<1.02){for(int i=0;i<2;i++){vec2 m=i==0?m1:m2;float q=i==0?r1:r2;vec2 s=m+vec2(.62,-.40)*(i==0?.27:.20)-O0,e=p-O0-s;float z=sqrt(max(1.-dot(s,s)/1.04,.05));vec2 rd=s/(length(s)+1e-4);float x=dot(e,rd)/z;float y=dot(e,vec2(-rd.y,rd.x));float dd=length(vec2(x,y))/(q*.96);o.rgb*=mix(.03,1.,smoothstep(.86,1.10,dd));}}
for(int i=1;i>=0;i--){vec2 m=i==0?m1:m2;float q=i==0?r1:r2;vec2 e=p-m;float d=length(e);if(d>q)continue;vec3 X=vec3(e,sqrt(q*q-d*d))/q,Y=X;Y.xz=rot(T*.006+float(i)*2.)*Y.xz;vec3 l=L0;l.xz=rot(T*.006+float(i)*2.)*l.xz;vec3 k,N0;
vec3 g0,w_=vec3(tx(Y*1.6).r,tx(Y*1.6+.37).r,tx(Y*1.6+.71).r)-.5;float mu=dot(Y,l);
// one of sulphur, with dark vents and the rings of what they threw out; one of ice, crossed by long rusty cracks
if(i==0){float f=land(Y+w_*.25,Y,.55,8,.85,g0),f2=fine(Y+w_*.12,2.3,5);k=mix(U4*.92,mix(U4,vec3(1.),.62),smoothstep(-.35,.45,f+.35*f2));k=mix(k,U4*vec3(.80,.42,.22),smoothstep(.02,.55,fine(Y+w_*.4+4.,.62,6))*.75);k=mix(k,U4*vec3(.62,.36,.24),smoothstep(.62,.95,abs(Y.y)+.25*f2)*.7);
vec3 x=Y*2.05+S.xyz*9.,o1=floor(x);float vent=0.,halo=0.;for(int a=-1;a<2;a++)for(int b=-1;b<2;b++)for(int c=-1;c<2;c++){vec3 j=o1+vec3(a,b,c);vec4 h=h4(j.xy+j.z*37.);if(h.w<.45)continue;vec3 e1=x-j-h.xyz;float r0=.06+.15*h.w*h.w,q=length(e1)/r0*(1.+.55*(tx(Y*5.+h.xyz).r-.5));vent=max(vent,smoothstep(1.,.55,q));halo+=exp(-sq((q-2.4)/.9))*(.4+.6*h.x);}
k=mix(k,U4*vec3(.86,.34,.16),min(halo*.42,.6)*(.7+.6*f2));k=mix(k,U4*.13,vent*.9);k*=.94+.16*(tx(Y*9.).a-.5);N0=lift(Y,g0*.13);}
else{float f=land(Y+w_*.15,Y,.7,8,.85,g0),f2=fine(Y+w_*.1,1.9,6),cr=0.,st=0.;for(int j=0;j<16;j++){vec4 h=h4(vec2(float(j)*5.1,S.x*23.));vec3 n1=normalize(h.xyz-.5);float e1=abs(dot(Y+w_*.16,n1)-(h.w-.5)*1.1),wd=.006+.012*h.x*h.x,on1=smoothstep(.30,.62,tx(Y*.9+h.xyz*3.).r);cr=max(cr,smoothstep(wd,wd*.2,e1)*on1);st+=exp(-e1/(wd*3.2))*on1;}
k=mix(U5,mix(U5,vec3(1.),.62),smoothstep(-.35,.45,f+.3*f2));k=mix(k,U5*vec3(.72,.50,.38),clamp(st*.40+smoothstep(.15,.6,fine(Y+w_*.3+2.,.8,5))*.42,0.,.72));k=mix(k,U5*vec3(.42,.27,.21),cr*.75);N0=lift(Y,g0*.11);}
float li=max(dot(N0,l),0.)*smoothstep(-.05,.12,mu);vec3 s=k*li*2.1+k*B*.030*max(.4-mu,0.);float m0=smoothstep(q,q-2.2/R.y,d);o=mix(o,vec4(s*I,0.),m0);}
return o;}`,
  // Two black holes. Light is walked past both, step by step, and bent by each; every hole has a disc of its own.
  pair: FAR + `
vec4 scene(vec2 p){float I=1.-pow(1.-Pl.x,3.),in_=P.y+M.y*.25;const float D0=30.;p=shove(p,.45,.06,.02);vec3 ro=vec3(0.,0.,-D0),rd=normalize(vec3(p*P.x,1.));mat2 mt=rot(in_);ro.yz=mt*ro.yz;rd.yz=mt*rd.yz;ro.xz=rot(M.x*.4)*ro.xz;rd.xz=rot(M.x*.4)*rd.xz;
float a=Pl.y,sep=P.z*mix(1.7,1.,I);vec3 ax=vec3(cos(a),0.,sin(a));float r1=1.,r2=P.w;vec3 h1=-ax*sep*.44,h2=ax*sep*.56;
vec3 x=ro,v=rd;{float b=dot(x,v),q=dot(x,x)-150.;float d=b*b-q;if(d<0.)return vec4(0.,0.,0.,1.);x+=v*(-b-sqrt(d));}
vec3 c=vec3(0.);float tr=1.,dead=0.;float j=dith();x+=v*j*.35;
for(int i=0;i<110;i++){vec3 e1=x-h1,e2=x-h2;float q1=length(e1),q2=length(e2);if(q1<r1*1.0||q2<r2*1.0){dead=1.;break;}if(dot(x,x)>156.&&dot(x,v)>0.)break;
float dt=clamp(.16*min(q1/r1,q2/r2)*min(r1,1.),.05,1.1);dt=min(dt,max(.10,abs(x.y)*.75+.10));vec3 k1=cross(e1,v),k2=cross(e2,v);v+=-1.5*dt*(r1*dot(k1,k1)*e1/pow(q1,5.)+r2*dot(k2,k2)*e2/pow(q2,5.));v=normalize(v);vec3 y=x+v*dt;
if(x.y*y.y<0.){vec3 z=mix(x,y,x.y/(x.y-y.y));for(int k=0;k<2;k++){vec3 h=k==0?h1:h2;float m=k==0?r1:r2,out_=(k==0?5.0:4.6)*m;vec2 g=(z-h).xz;float q=length(g)/m;if(q<2.1||q*m>out_)continue;float an=atan(g.y,g.x),w=T*2.6/pow(q,1.5)/m,tw=log(q)*2.4;
float n1=tx(vec3(vec2(cos(an-w*.25+tw),sin(an-w*.25+tw))*.40,q*.55)).r,n2=tx(vec3(vec2(cos(an-w*.25+tw*1.3),sin(an-w*.25+tw*1.3))*1.1,q*1.5)).a,f=(q-2.1)/(out_/m-2.1);float dn=smoothstep(0.,.10,f)*smoothstep(1.,.45,f)*(.25+.95*n1)*(.40+1.1*n2)*1.35;
vec3 go=normalize(vec3(-g.y,0.,g.x));float dop=pow(clamp(1.+.62/sqrt(q)*1.35*dot(go,v),.25,2.),2.6);vec3 K1=k==0?A:C,K2=k==0?B:D;vec3 kk=mix(K2,K1,smoothstep(.0,.75,f));kk=mix(kk,vec3(1.),smoothstep(.28,.0,f)*.35);
float fl=0.;for(int e=0;e<6;e++){vec4 u=Ev[e];if(u.w>0.)fl+=exp(-sq((q-2.-u.z*2.)/.5))*exp(-u.z*.9);}c+=tr*kk*dn*dop*(.55+1.6*(1.-f)*(1.-f))*(1.5+3.*fl+1.2*Pl.z);tr*=1.-min(dn*.85,.92);}}
x=y;if(tr<.03)break;}
if(dead<.5&&tr>.03){vec2 s=v.xy/(1.+abs(v.z))*1.3;c+=tr*dots(s+3.,1.6/R.y*P.x*1.2)*.75;}
return vec4(c*I,dead>.5?0.:tr*.8);}`,
};
