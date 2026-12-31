// Things out in the open: a belt of rocks, a row of planets, a telescope made of gold.
// a small stone, flat towards us: how far from its middle (1 is the edge) and which way its rough face looks there
const CHIP = `float chip(vec2 d,vec4 h,float go,out vec3 n){float a=atan(d.y,d.x)+go,r=1.+.17*sin(a*2.+h.x*6.)+.12*sin(a*3.+h.y*6.)+.075*sin(a*5.+h.x*9.)+.05*sin(a*9.+h.z*9.);float q=length(d)/r;vec3 X=vec3(d/r,sqrt(max(1.-q*q,0.)));vec3 Y=X;Y.xy=rot(go)*Y.xy;vec3 g=textureLod(Gd,Y*.21+h.xyz*7.,0.).xyz*2.-1.+(textureLod(Gd,Y*.55+h.yzx*5.,0.).xyz*2.-1.)*.9;g.xy=rot(-go)*g.xy;n=normalize(X-(g-X*dot(g,X))*.62);return q;}
`;
const SOFT = `uniform sampler3D Gd;
vec3 slope(vec3 p){return textureLod(Gd,p+S.xyz,0.).xyz*2.-1.;}
vec3 up(vec3 p,int n){vec3 g=vec3(0.);float a=1.;for(int i=0;i<n;i++){g+=a*slope(p);p=p*2.07+.13;a*=.94;}return g;}
vec3 lift(vec3 X,vec3 g){return normalize(X-(g-X*dot(g,X)));}
vec3 lamp(vec3 l){return normalize(l+vec3(Ms.xy*1.6,0.)*Ms.z*.55);}
vec3 pit(vec3 X,float f,float big,float s){vec3 g=vec3(0.),x=X*f+s,i=floor(x);for(int a=-1;a<2;a++)for(int b=-1;b<2;b++)for(int k=-1;k<2;k++){vec3 j=i+vec3(a,b,k);vec4 h=h4(j.xy+j.z*37.+s);if(h.w<.35)continue;vec3 d=x-j-h.xyz;float r0=.14+big*h.w*h.w,q=length(d)/r0;if(q<1.7)g+=d/(q*r0+1e-3)*((1.25*q+1.05*q*q*q)*smoothstep(1.05,.90,q)-1.05*smoothstep(.93,1.08,q)*exp(-(q-1.)*3.6)*smoothstep(1.7,1.35,q))*.72;}return g;}
mat3 tumble(vec4 h,float t){float a=h.x*6.28+t*(.3+h.y),b=h.z*6.28+t*(.2+.5*h.w);mat2 u=rot(a),v=rot(b);return mat3(u[0].x,0.,u[0].y,0.,1.,0.,u[1].x,0.,u[1].y)*mat3(1.,0.,0.,0.,v[0].x,v[0].y,0.,v[1].x,v[1].y);}
`;
export { CHIP };
export default {
  belt: SOFT + CHIP + `
float bulk(vec3 u,float s){return min(.75+.20*fb(u*.21+s,2)+.020*fb(u*.85+s,2),.985);}
// one rock: how far it lies along the line of sight, its slope and what it's made of. d: from its middle, in its own size
bool rock(vec2 d,vec4 h,float t,vec3 l,float px,out vec3 col){float r=dot(d,d);col=vec3(0.);if(r>1.)return false;mat3 m=tumble(h,t);vec3 ax=vec3(1.,.66+.3*h.y,.72+.25*h.z);float z=sqrt(1.-r);vec3 u,Y;float s=h.x*9.+h.w*5.,R1=1.;bool hit=false;
for(int i=0;i<30;i++){Y=m*vec3(d,z)/ax;float q=length(Y);u=Y/q;R1=bulk(u,s);float e=q-R1;if(e<.004){hit=true;break;}z-=max(e*.56*ax.y,.005);if(z<-1.)break;}
if(!hit)return false;vec3 g=up(u*.21+s,2)*.30+up(u*1.1+s,4)*.17+up(u*7.+s,3)*.13*smoothstep(.03,.006,px);g+=pit(u,1.7,.36,s)*.75+pit(u,4.1,.34,s+3.)*.60*smoothstep(.08,.02,px)+pit(u,10.,.33,s+5.)*.48*smoothstep(.03,.006,px);
vec3 N0=lift(u,g)/ax,L0=m*l,E=m*vec3(0.,0.,1.);N0=normalize(N0);float mu=dot(normalize(u/ax),L0),li=max(dot(N0,L0),0.)*smoothstep(-.12,.16,mu);vec3 k=mix(A,B,smoothstep(.3,.7,tx(u*.7+s).r+.35*(tx(u*3.1+s).a-.5)))*(.62+.75*tx(u*4.3+s).r);k*=.8+.5*h.w;k=mix(k,D,smoothstep(.62,.72,tx(u*1.6+s+.4).a)*.35);
col=k*li*2.3+k*C*.05*max(dot(N0,E),0.)+C*pow(1.-max(dot(N0,E),0.),3.)*.05*smoothstep(-.6,.4,mu);return true;}
vec4 scene(vec2 p){float I=1.-pow(1.-Pl.x,3.);vec3 l=lamp(normalize(vec3(-.72,.52,.42)));float t=T*.10;vec3 c=vec3(0.);float a=1.,best=99.;
for(int i=0;i<30;i++){float n=float(i);vec4 h=h4(vec2(n*3.3+2.,S.x*71.)),h2=h4(vec2(n*1.9+8.,S.y*53.));float z=i==0?1.:i<4?mix(.55,.9,h2.x):mix(1.05,3.6,(n-3.)/27.);if(z>best)continue;float R1=i==0?.27:i<4?.035+.030*h2.y:(.030+.125*h2.y*h2.y)*1.35/z;
vec2 o0=vec2(0.);if(i>0){float x=mod(n*.618034*3.2+h.x*.3+T*.010*(.5+h.y)/z,3.2)-1.6;o0=vec2(x,x*P.x+(h.z-.5)*(.62-.10*z)*(1.+.5*abs(x))+.02);float q=length(o0);o0*=max(1.,(.30+R1)/(q+.02)*smoothstep(.75,.0,q-.30));}
vec2 d0=p-o0;if(I>.99&&dot(d0,d0)>sq(R1*1.25+.17/z))continue;o0+=normalize(o0-Ms.xy+1e-3)*exp(-dot(o0-Ms.xy,o0-Ms.xy)*14.)*Ms.z*(i==0?.012:.07)/z;for(int j=0;j<6;j++){vec4 v=Ev[j];if(v.w<=0.)continue;vec2 d=o0-v.xy;float r=length(d)+.02;o0+=d/r*.10*(1.-exp(-v.z*2.))*exp(-v.z*.45)*exp(-r*2.2)*(i==0?.25:1.)/z;}
o0=mix(o0*1.8+vec2(-.9,.1),o0,I);vec3 k;if(rock((p-o0)/(R1*1.25),h,t*(i==0?.35:1.+h.z),l,1.6/(R.y*V.z*R1),k)){best=z;float fog=smoothstep(1.,4.2,z);c=k*mix(1.,.42,fog)+C*.010*fog;a=0.;}}
if(a>0.){ // the rest of the belt: thousands of small ones and their dust
float y=(p.y-p.x*P.x-.02),band=exp(-sq(y*3.1));vec3 far_=vec3(0.);for(int k=0;k<4;k++){float n=9.*exp2(float(k)*.8);vec2 g=(p-vec2(T*.0030/(1.+float(k)*.5),0.))*n+float(k)*17.3,i=floor(g);vec4 h=h4(i+S.z*90.);if(h.w>.70*exp(-sq(y*(2.6-.2*float(k))))+.04)continue;vec2 d=(g-i-.25-.5*h.xy)*mix(vec2(1.),vec2(1.35,1.),h.y);float R1=.022+.155*pow(h.z,3.5),w=1.6*n/(R.y*V.z*R1);if(length(d)>R1*(1.45+w))continue;vec3 nn;float q=chip(d/R1,h,h.x*6.28+T*.06*(h.y-.5),nn);if(q>1.+w)continue;far_+=mix(A,B,h.x)*(pow(max(dot(nn,l),0.),1.2)*1.55+.006)*smoothstep(1.+w,1.-w,q)*(1.-.17*float(k));}
float n=fb(vec3(p*.9-vec2(T*.0012,0.),.4),5);c=far_+mix(B,C,.35)*band*(.040+.055*max(n+.25,0.));vec2 su=vec2(-1.02,.62);c+=vec3(1.,.9,.75)*exp(-length(p-su)*3.2)*.12;a=1.-min(dot(far_,vec3(3.)),1.);}
return vec4(c*I,a);}`,
  // Eight planets in a line, each its own world. The one you point at swells, as in a dock.
  parade: SOFT + `
// stripes along the latitudes, drawn out and curled by winds that blow the other way in each. f: how many. curl: how wild
vec3 bands(vec3 X,vec3 a,vec3 b,vec3 c,float f,float curl){vec3 Y=X;for(int i=0;i<7;i++){vec3 v=vec3(Y.z,0.,-Y.x)*sin(Y.y*f+1.)*.045;v+=cross(Y,slope(Y*vec3(.8,1.7,.8))*.55+slope(Y.zxy*2.1)*.32)*.050*(.35+.65*sq(cos(Y.y*f+1.)));Y=normalize(Y-v*curl);}
float y=Y.y+.010*(tx(Y*vec3(2.,7.,2.)).r-.5),n0=tx(vec3(y*1.05,.21,.55)).r-.5,n1=tx(vec3(y*2.7,.43,.15)).a-.5,n2=tx(vec3(y*7.3,.13,.35)).r-.5,n3=tx(vec3(y*19.,.63,.75)).a-.5,f1=tx(Y*vec3(2.7,8.5,2.7)).a-.5,f2=tx(Y*vec3(6.1,19.,6.1)).r-.5;
float s=smoothstep(-.40,.42,.46*sin(y*f+.9*sin(y*6.))+1.3*n0+.9*n1+.5*n2);vec3 k=mix(a,b,s);k=mix(k,c,clamp(.45*(1.-s)*(.4+2.*n1)+.8*n2*s+.3*max(f1,0.),0.,.7));return k*(1.+.42*f1*curl+.34*f2*curl+.40*n3);}
vec4 scene(vec2 p){float as=R.x/R.y,k0=min(1.,as/1.62),I=Pl.x;vec3 c=vec3(0.);float a=1.;p/=k0;vec3 l0=vec3(-.80,.30,.52);
vec2 su=vec2(-1.06,-.06-1.06*P.x+P.z);float ds=length(p-su),es=ds-.22;vec3 sk=mix(C,vec3(1.,.8,.45),.4);if(es<0.){float z=sqrt(max(1.-ds*ds/.0484,0.));vec3 X=vec3((p-su)*4.5,z);c+=sk*(1.2+1.5*tx(X*1.4+T*.004).g+.8*fb(X*1.1,4))*mix(.55,1.,z);a=0.;}else c+=sk*(exp(-es*60.)*1.1+exp(-es*13.)*.34+exp(-es*4.)*.075);
float R1[8]=float[8](.030,.052,.058,.038,.165,.112,.074,.068),x0[8]=float[8](-.765,-.655,-.520,-.405,-.170,.225,.545,.735);
for(int i=0;i<8;i++){float n=float(i);int j=int(mod(float(i)+P.y,8.));vec4 h=h4(vec2(n*2.1+3.,S.x*33.));vec2 o0=vec2(x0[i],(x0[i]-.05)*P.x+P.z*x0[i]*x0[i]+.012*sin(T*.12+n*1.7)+.02);float show=smoothstep(.10*n,.10*n+.30,I);vec2 m=o0-Ms.xy/k0;float r0=R1[i]*(1.+.38*exp(-dot(m,m)*30.)*Ms.z)*mix(.2,1.,show*(2.-show));for(int e=0;e<6;e++){vec4 v=Ev[e];if(v.w>0.)r0*=1.+.30*exp(-sq((length(o0-v.xy/k0)-v.z*.6)/.12))*exp(-v.z*.8);}
vec2 d=p-o0;float r=length(d);if(r>r0*3.)continue;vec3 l=normalize(l0+vec3(m.x*0.,0.,0.)),up_=vec3(0.);float px=1.5/(R.y*k0*r0);vec3 k=vec3(0.),airc=C;float rimk=.35;bool ring=j==5;
float lean=(h.x-.5)*.9,ck=ring?.30:1.;vec2 rq=rot(ring?.42:0.)*d/r0;vec2 fl=vec2(rq.x,rq.y/ck);float rr=length(fl);vec4 rg_=vec4(0.);
if(ring&&rr>1.25&&rr<2.32){float t=(rr-1.25)/1.07,g=tx(vec3(t*1.9,.2,.5)).r*.7+tx(vec3(t*7.,.6,.1)).a*.6;float o1=smoothstep(0.,.04,t)*smoothstep(1.,.97,t)*(.25+.9*g)*(1.-.92*smoothstep(.020,.0,abs(t-.66)))*mix(.45,1.,smoothstep(.0,.3,t));vec2 sd=normalize(vec2(.70,.71));float al=dot(fl,sd),sh=al>0.?smoothstep(.93-.05*al,.99+.055*al,abs(fl.x*sd.y-fl.y*sd.x)):1.;sh=.12+.88*sh;rg_=vec4(mix(B,vec3(1.,.93,.82),.5)*(.55+.7*g)*sh*1.15,min(o1,1.));}
bool front=rq.y<0.;if(ring&&!front){c=mix(c,rg_.rgb*show,rg_.a*show);a*=1.-rg_.a*show;}
if(r<r0*(1.+px)){float q=min(r/r0,.9999);vec3 n0=vec3(d/r0,sqrt(1.-q*q));if(r>=r0)n0=vec3(d/r,0.);vec3 X=n0;X.xy=rot(ring?.42:lean)*X.xy;vec3 L1=l;L1.xy=rot(ring?.42:lean)*L1.xy;float go=T*(.012+.02*h.y)+h.z*6.;X.xz=rot(go)*X.xz;L1.xz=rot(go)*L1.xz;vec3 N0=X;float y=X.y;vec3 s1=X*1.3+h.xyz*7.;
if(j==0){k=mix(vec3(.30,.28,.26),vec3(.52,.48,.44),tx(s1).r)*.9;N0=lift(X,pit(X,2.6,.35,3.)*.5+pit(X,6.5,.33,7.)*.45+up(X*2.,3)*.2);rimk=0.;}
else if(j==1){k=mix(D,mix(D,vec3(1.),.5),.5+.9*(fb(vec3(X.x,X.y*2.6-.5*abs(X.x),X.z)*.62+h.xyz,5)))*.96;airc=mix(D,vec3(1.),.4);rimk=.5;}
else if(j==2){float g=fb(s1*.35,5)-.05,cl=smoothstep(.02,.55,fb(X*vec3(.9,1.7,.9)+3.+T*.002,5)+.1),la=smoothstep(-.01,.03,g);k=mix(vec3(.012,.05,.19),mix(vec3(.10,.17,.05),vec3(.42,.28,.13),tx(s1*1.4).a),la);k=mix(k,vec3(.8,.88,.95),smoothstep(.80,.88,abs(y)+.1*(tx(s1*2.).r-.5)));k=mix(k,vec3(.95),cl*.9);N0=lift(X,up(s1*.35,5)*.3*la*(1.-cl));airc=vec3(.35,.62,1.);rimk=.9;}
else if(j==3){float g=fb(s1*.4,5);k=mix(vec3(.42,.13,.05),vec3(.78,.40,.20),smoothstep(-.4,.5,g));k=mix(k,vec3(.16,.08,.06),smoothstep(.1,.45,fb(s1*.7+3.,4))*.7);k=mix(k,vec3(.92),smoothstep(.90,.93,y+.05*g));N0=lift(X,up(s1*.4,5)*.35+pit(X,4.,.33,5.)*.3);airc=vec3(.9,.6,.45);rimk=.25;}
else if(j==4){k=bands(X,A,B,mix(A,vec3(.35,.12,.06),.5),19.,1.);vec3 sp=X-normalize(vec3(sin(go+.5),-.38,cos(go+.5)));sp.y*=1.7;float e=dot(sp,sp)*62.;k=mix(k,B*1.06,exp(-sq(e-1.15)*5.)*.55);k=mix(k,mix(vec3(.62,.22,.12),A,.25)*(.85+.5*tx(X*9.).r),exp(-e*e*1.4)*.92);airc=B;}
else if(j==5){k=bands(X,mix(B,A,.34),mix(B,vec3(1.,.9,.7),.5),mix(B,A,.55),13.,.45)*.95;airc=B;}
else if(j==6){k=mix(U4,mix(U4,vec3(1.),.42),smoothstep(.1,1.,y+.06*tx(X*2.).r))*(.95+.07*tx(vec3(y*3.1,.3,.6)).r);airc=mix(U4,vec3(1.),.4);rimk=.6;}
else{k=mix(U5*.82,U5*1.10,.5+.9*(tx(vec3(y*1.6+.05*tx(X*1.7).r,.3,.6)).r-.5))*(.94+.16*tx(X*vec3(2.,9.,2.)).r);vec3 Z=normalize(X+(vec3(tx(X*.9).r,.5+.22*(tx(X*.9+.4).r-.5),tx(X*.9+.7).r)-.5)*.5);float ci=smoothstep(.02,.95,fb(vec3(Z.x*.75,Z.y*7.5,Z.z*.75)+7.,3)+.9*(tx(X*.8+2.).a-.42))*(.95*exp(-sq((y+.42)*8.))+.7*exp(-sq((y-.36)*9.))+.06);k=mix(k,mix(U5,vec3(1.),.72),min(ci*1.25,.75));vec3 sp=X-normalize(vec3(sin(go),.3,cos(go)));sp.y*=1.8;k=mix(k,U5*.35,exp(-dot(sp,sp)*60.)*.7);airc=mix(U5,vec3(.7,.85,1.),.5);rimk=.8;}
float mu=dot(X,L1),li=max(dot(N0,L1),0.)*smoothstep(-.06,.12,mu);li=mix(li,li*(1.6-.6*li),.5);vec3 s=k*li*2.1+airc*pow(1.-n0.z,3.)*rimk*smoothstep(-.1,.7,mu);s+=k*.010;if(ring){float e=dot(n0.xy,vec2(.41,.91))+.10;s*=1.-.6*exp(-sq((e-.12)/.05))*step(0.,mu);}
float cov=smoothstep(1.+px,1.-px,r/r0)*show;c=mix(c,s,cov);a*=1.-cov;}
else if(rimk>.3){float e=r/r0-1.;c+=airc*exp(-e*26.)*.30*rimk*smoothstep(-.3,.8,dot(d/r,l.xy))*show;}
if(ring&&front){c=mix(c,rg_.rgb*show,rg_.a*show);a*=1.-rg_.a*show;}}
return vec4(c,a);}`,
  // Eighteen mirrors of gold that fold out, looking at a cloud of gas we only see in them.
  mirror: SOFT + `
vec3 bas0,bas1,bas2;const float F=2.4,DZ=3.6;
vec2 onto(vec3 v){vec3 w=bas0*v.x+bas1*v.y+bas2*v.z;return w.xy*F/(DZ-w.z);} // from the telescope's own space to the screen
float line(vec2 p,vec2 a,vec2 b,out float t){vec2 u=b-a,q=p-a;t=clamp(dot(q,u)/dot(u,u),0.,1.);return length(q-u*t);}
vec3 view(vec3 d){d.xz=rot(T*.010)*d.xz;float n=fb(d*.62+S.yzx,5),n2=fb(d*1.5+3.,4),v=1.-abs(tx(d*1.1+.4).r*2.-1.)*1.9;vec3 k=mix(A,B,smoothstep(-.30,.35,n));k=mix(k,C,smoothstep(.05,.5,n2+.4*n)*.8);float dn=smoothstep(-.45,.55,n+.35*n2);k*=.16+1.35*dn*dn+.55*pow(max(v,0.),4.);k*=1.-.75*smoothstep(.05,.45,fb(d*1.1+8.,4));
for(int i=0;i<2;i++){float f=i==0?9.:21.;vec3 x=d*f,j=floor(x);vec4 h=h4(j.xy+j.z*31.);vec3 e=x-j-.2-.6*h.xyz;k+=vec3(1.,.95,.9)*exp(-dot(e,e)*(i==0?500.:240.))*pow(h.w,5.)*(i==0?14.:7.);}return k;}
vec4 scene(vec2 p){float I=1.-pow(1.-Pl.x,3.);vec2 tilt=vec2(P.x,P.y)+vec2(Ms.x,-Ms.y)*Ms.z*.30+vec2(.04*sin(T*.10),.03*sin(T*.13));float ca=cos(tilt.x),sa=sin(tilt.x),cb=cos(tilt.y),sb=sin(tilt.y);
bas0=vec3(ca,0.,-sa);bas1=vec3(-sa*sb,cb,-ca*sb);bas2=vec3(sa*cb,sb,ca*cb);mat3 B0=mat3(bas0,bas1,bas2);vec3 e0=vec3(0.,0.,DZ)*B0,d0=normalize(vec3(p,-F)),d=d0*B0;vec3 c=vec3(0.);float a=1.;vec3 l=normalize(vec3(-.5,.75,.45))*B0;float px=1.6/(R.y*V.z);
// the sunshield: five thin sheets under it
for(int i=4;i>=0;i--){float y=-.62-.036*float(i),t=(y-e0.y)/d.y;if(t<=0.)continue;vec3 X=e0+d*t;X.z+=.10;float gx=1.10-.040*float(i),gz=.74-.026*float(i);vec2 q=abs(X.xz)/vec2(gx,gz);if(q.x>1.)continue;float e=1.-(q.x+q.y)-.16*q.x*(1.-q.x);float w=px*4.;float m=smoothstep(0.,w,e);if(m<=0.)continue;
vec2 x=X.xz/vec2(gx,gz);float fold=0.;for(int j=0;j<4;j++){vec2 co=j<2?vec2(j==0?1.:-1.,0.):vec2(0.,j==2?1.:-1.),v=x-co;float l=length(v),an=atan(v.y*co.x+v.x*co.y,abs(dot(v,co))+.02);fold+=(tx(vec3(an*2.3,float(j)*.31,.2)).r-.5+.7*(tx(vec3(an*6.1,float(j)*.31,.7)).a-.5))*exp(-l*1.5);} // drawn tight from its corners
vec3 rd=reflect(d,normalize(vec3(fold*.42*sign(x.x),1.,fold*.36)));float sky_=.5+.5*rd.y;vec3 k=mix(D,U4,.42+.5*sky_*sky_)*(.10+.40*smoothstep(-.9,1.,x.y*.6-x.x*.5+fold*1.5)+.24*pow(max(.5+fold*1.7,0.),3.));k+=vec3(1.,.75,.35)*exp(-dot(X.xz-vec2(0.,.1),X.xz-vec2(0.,.1))*6.)*.20*(i==0?1.:.4);k*=i==0?1.:.50;k+=mix(U4,vec3(1.),.6)*smoothstep(w*2.5,0.,e)*.8;c=mix(c,k,m);a*=1.-m;}
// the tower that holds the mirrors
{float t;vec2 b0=onto(vec3(0.,-.62,-.05)),b1=onto(vec3(0.,-.30,-.05));float q=line(p,b0,b1,t);float m=smoothstep(.030,.030-px*2.,q);c=mix(c,vec3(.05,.045,.05)*(1.+1.5*smoothstep(.03,-.03,(p-b0).x)),m);a*=1.-m;}
// the mirrors
float tz=-e0.z/d.z;vec3 X=e0+d*tz;float Q0=.155;vec2 q=X.xy/Q0;float open=smoothstep(0.,.8,Pl.x);
{// which of them: two sets of oblongs, whichever middle is nearer
vec2 s=vec2(1.,1.7320508),o0=s*.5,u=q.yx*.5+o0;vec4 hc=floor(vec4(u,u-o0)/s.xyxy)+.5;vec2 c1=u-hc.xy*s,c2=u-hc.zw*s-o0;bool one=dot(c1,c1)<dot(c2,c2);vec2 g=one?c1:c2,ce=one?hc.xy*s-o0:hc.zw*s;
vec2 ac=abs(ce);float ring=max(ac.x,ac.x*.5+ac.y*.8660254);ring=floor(ring+.5);vec2 ag=abs(g);float hx=max(ag.x,ag.x*.5+ag.y*.8660254);float edge=.5-hx,w=px*1.6/Q0*.5;vec4 h=h4(ce*7.3+S.x*50.);
float out_=smoothstep(3.,2.4,ring);if(ring<=2.5&&tz>0.){float m=smoothstep(-w,w,edge+.004);vec3 k=vec3(.020,.017,.016);float lit=smoothstep(.022-w,.022+w,edge);
if(ring>.5){vec2 cc=ce.yx*2.*Q0,gg=g.yx*2.*Q0;float wob=0.;for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w<=0.)continue;float r=length(onto(vec3(cc,0.))-v.xy);wob+=sin(r*30.-v.z*9.)*exp(-sq((r-v.z*.45)/.16))*exp(-v.z*.8)*.22;}
float late=smoothstep(.12*ring+.25*h.x,.45+.12*ring+.25*h.x,Pl.x);vec3 N0=normalize(vec3(-(cc*.32+gg*.55)+(h.xy-.5)*.105+wob*(h.zw-.5)*2.+(1.-late)*(h.yz-.5)*2.4,1.));vec3 rd=reflect(d,N0),rw=B0*rd;vec3 v=view(rw);
vec3 gold=mix(vec3(1.,.66,.22),vec3(1.,.80,.42),h.z);float fr=pow(1.-max(dot(-d,N0),0.),5.);k=v*mix(gold,vec3(1.),.12)*1.45+gold*(.13+.085*smoothstep(-.7,.9,rw.y)+.05*h.x);k+=vec3(1.,.93,.75)*pow(max(dot(rd,l),0.),60.)*1.5+vec3(1.,.9,.7)*fr*.4;
for(int i=0;i<3;i++){float an=i==0?1.5708:i==1?-1.05:-2.09;vec2 dv=vec2(cos(an),sin(an));float x=dot(X.xy,vec2(-dv.y,dv.x)),y=dot(X.xy,dv);k*=1.-.75*smoothstep(.010,.006,abs(x-.02*sin(y*3.)))*step(.05,y);}
k*=mix(.55,1.,smoothstep(.02,.07,edge));k+=gold*smoothstep(.030,.022,edge)*.35;k*=mix(.25,1.,late);}
else {float r=length(g);k=mix(k,vec3(.012),1.);k+=vec3(1.,.75,.4)*smoothstep(.02,.0,abs(r-.30))*.16+vec3(1.,.7,.3)*exp(-r*r*60.)*.10;}
k=mix(vec3(.018,.015,.014),k,lit);c=mix(c,k,m);a*=1.-m;}}
// the small mirror in front and the three arms that hold it
vec3 tip=vec3(0.,0.,.78);vec2 st=onto(tip);for(int i=0;i<3;i++){float t;vec3 f=i==0?vec3(0.,.765,.0):i==1?vec3(.268,-.612,.0):vec3(-.268,-.612,.0);f=mix(vec3(0.,f.y*.3,.0),f,open);float q2=line(p,onto(f),st,t),w=mix(.0048,.0062,t);float m=smoothstep(w+px,w-px*.5,q2);c=mix(c,vec3(.035,.03,.03)+vec3(1.,.85,.65)*smoothstep(w,0.,q2)*.10*(.5+t),m);a*=1.-m;}
{float r=length((p-st)*vec2(1.,1.02)),m=smoothstep(.040,.040-px*1.5,r);float r2=smoothstep(.034,.034-px*1.5,r);vec3 k=mix(vec3(.05,.045,.045),vec3(.03,.026,.024)+vec3(1.,.75,.35)*(.06+.12*smoothstep(-.04,.04,p.y-st.y)),r2);c=mix(c,k,m);a*=1.-m;}
return vec4(c*I,a);}`,
};
