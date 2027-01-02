// Stars that do something: two that circle each other, one that blows up, and the edge of one from close by.
import { LOOPS } from './scenes.js';
export default {
  // Two suns. The big one is pulled into a drop by the small, heavy one, and its gas runs over and winds round it.
  // All of it is drawn in the plane they turn in, seen from the side; the suns themselves stand up as balls.
  twins: `
vec4 star(vec2 q,float r0,vec3 cold,vec3 hot,float s,vec2 to,float pull){float a=atan(q.y,q.x),r=length(q),c=max(dot(q/(r+1e-5),to),0.);float R1=r0*(1.+pull*pow(c,5.)*.42+pull*.05*c);vec4 o=vec4(0.);float x=r/R1;
if(x<1.){float z=sqrt(1.-x*x);vec3 X=vec3(q/R1,z);X.xz=rot(T*.02+s)*X.xz;vec3 w=vec3(tx(X*2.1+T*.004).r,tx(X*2.1+.4).r,tx(X*2.1+.7-T*.003).r)-.5;float g=tx(X*5.+w*.5+T*.006).g,f=fb(X*1.1+w*.35,5),n=fb(X*4.+w,3);float v=.60+.42*g+.36*f+.22*n;v-=smoothstep(.62,.80,tx(X*.8+s).r)*.55*(.6+.6*g);
vec3 k=mix(cold*.45,cold,clamp(v*1.35,0.,1.));k=mix(k,hot,smoothstep(.62,1.35,v));k*=mix(.38,1.,pow(z,.55))*(.55+.95*v);k+=cold*pow(1.-z,3.)*.8;o=vec4(k*1.75,smoothstep(1.,1.-2.2/(R.y*V.z*R1),x));}
return o;}
vec3 halo(vec2 q,float r0,vec3 k,float s){float r=length(q),e=max(r-r0,0.),a=atan(q.y,q.x);float st=.55+.75*tx(vec3(cos(a)*.9,sin(a)*.9,e*1.4-T*.012+s)).r+.5*tx(vec3(cos(a)*2.4,sin(a)*2.4,e*2.-T*.02+s)).a;return k*(exp(-e/r0*3.4)*.36*st+exp(-e/r0*.95)*.055+exp(-e/r0*16.)*.55);}
vec4 scene(vec2 p){float I=1.-pow(1.-Pl.x,3.);p=shove(p,.45,.07,.02);float ci=P.y,a=Pl.y,sep=P.z;vec2 ax=vec2(cos(a),sin(a));vec3 c=vec3(0.);
vec2 b1=-ax*sep*.36,b2=ax*sep*.64;float d1=1.-.16*b1.y/sep,d2=1.-.16*b2.y/sep;vec2 s1=vec2(b1.x,b1.y*ci),s2=vec2(b2.x,b2.y*ci);float r1=P.x*d1,r2=P.x*P.w*d2;
vec2 to=normalize(s2-s1);bool near1=b1.y<b2.y;
c+=halo(p-s1,r1,A,1.)*I+halo(p-s2,r2,C,5.)*I*1.35;
// the gas, in their plane, turning with them
vec2 q=vec2(p.x,p.y/ci);vec2 u=rot(a)*q;u=vec2(dot(q,ax),dot(q,vec2(-ax.y,ax.x)));vec2 w=u-vec2(sep*.64,0.);float R1=length(w),th=atan(w.y,w.x);float disk=sep*.36;
float sp=R1/disk,lane=0.;vec3 gas=vec3(0.);float tau=0.;
if(sp<1.15){float t0=T*.5/pow(max(sp,.12),1.5);float n1=tx(vec3(vec2(cos(th+t0*.12-log(sp+.02)*3.),sin(th+t0*.12-log(sp+.02)*3.))*.35,sp*1.7)).r,n2=tx(vec3(vec2(cos(th-log(sp+.02)*2.2+T*.05),sin(th-log(sp+.02)*2.2+T*.05))*1.1,sp*3.2)).a;float m=smoothstep(1.08,.80,sp)*(.35+.9*n1)*(.45+1.1*n2)*(.75+.6*sin(sp*46.+n1*9.)*.35);
vec3 k=mix(A*1.1,mix(D,vec3(1.),.25),smoothstep(.85,.18,sp));gas+=k*m*(.55+.32/(sp+.10));tau+=m*1.4;gas+=mix(A,vec3(1.,.9,.7),.6)*exp(-sq((sp-.93)/.10))*exp((cos(th-2.95)-1.)*3.6)*1.8;}
// the stream: from the drop's tip, bent ahead of the small one, into the edge of the disc
float L0=-.36*sep+P.x*1.28,xe=sep*.64-disk*.88,f=(u.x-L0)/(xe-L0);if(f>-.15&&f<1.12){float yc=-disk*.62*pow(clamp(f,0.,1.2),1.7)*(1.-.35*f)+.005*sin(f*22.-T*1.8),wd=mix(.030,.012,clamp(f,0.,1.))*(1.+.35*(tx(vec3(f*2.-T*.10,.3,.2)).r-.5));float x=(u.y-yc)/wd,m=exp(-x*x)*smoothstep(-.15,.02,f)*smoothstep(1.12,.95,f);m*=.55+.9*tx(vec3(f*1.6-T*.16,x*.10,.6)).r+.5*tx(vec3(f*5.-T*.3,x*.3,.1)).a;gas+=mix(A,B,.45)*m*2.2;tau+=m*1.1;}
gas*=I*(1.+1.5*Pl.z);float th1=1.;
// who stands in front: the nearer one is painted last
vec4 S1=star(p-s1,r1,A,B,1.,to,1.),S2=star(p-s2,r2,C,mix(C,vec3(1.),.8),5.,-to,0.);
vec3 g2=gas;float front=step(p.y,s2.y);
if(near1){c=mix(c,S2.rgb*2.3,S2.a);c=c*exp(-tau*.5)+g2;c=mix(c,S1.rgb,S1.a);}else{c=mix(c,S1.rgb,S1.a);float hide=S2.a*(1.-front);c=mix(c,S2.rgb*2.3,S2.a);c=c*exp(-tau*.5*(1.-hide*1.))+g2*(1.-hide);}
vec2 e=p-s2;float r=length(e);c+=mix(C,vec3(1.),.45)*(exp(-abs(e.y)*150.)*exp(-abs(e.x)*13.)+exp(-abs(e.x)*150.)*exp(-abs(e.y)*17.))*.55*I*(near1&&S1.a>.5?0.:1.);
float w0=wave(p,.45,.03);c*=1.+1.4*w0;return vec4(c*mix(2.4,1.,I),1.-max(max(S1.a,S2.a),min(tau,.85)));}`,
  // A star that has just blown up: fingers of hot gas pushed out from the middle, the shock ahead of them.
  nova: `
vec4 scene(vec2 p){float I=1.-pow(1.-Pl.x,3.5),r0=length(p);vec3 c=vec3(0.);float tr=1.;const int ST=38;float RR=P.x*mix(.10,1.,I)*(1.+.01*sin(T*.3)),far=RR*1.12;vec4 o=vec4(0.);
float again=0.;for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w>0.)again+=v.w*exp(-v.z*1.4)*(1.-exp(-v.z*30.));}
if(r0<far){float L1=sqrt(far*far-r0*r0),dt=2.*L1/float(ST),t=-L1+dt*dith();
for(int i=0;i<ST;i++,t+=dt){vec3 X=vec3(p,-t);float r=length(X)/RR;vec3 u=X/(r*RR+1e-5);u.yz=rot(P.y+M.y*.2)*u.yz;u.xz=rot(Pl.y+M.x*.25)*u.xz;
if(r>1.10)continue;float lump=fb(u*.36,3),n=fb(u*.95+vec3(r*.22-T*.0022),4);float edge=.84+.24*lump+.13*n;float x=r/edge;if(x>1.18||tr<.02)continue;
float ray=1.-abs(tx(u*2.7+vec3(r*.16)).r*2.-1.)*2.1,ray2=1.-abs(tx(u*6.3+vec3(r*.45-T*.004)).a*2.-1.)*2.2;ray=max(ray,0.);ray2=max(ray2,0.);float fine=tx(u*15.+vec3(r*2.3)).r,knot=pow(tx(u*8.3+vec3(r*1.9-T*.003)).g,5.)*4.;ray*=.72+.56*fine;ray2*=.6+.8*fine;
float net=max(1.-abs(tx(u*1.5+vec3(r*1.1-T*.003)).r*2.-1.)*2.4,0.);float body=smoothstep(1.,.84,x)*(pow(ray,4.)*3.0*smoothstep(.10,.55,x)+pow(ray2,4.)*1.7*smoothstep(.3,.75,x)+pow(net,3.)*1.9*smoothstep(.35,.7,x)+.025+max(n,0.)*.20+knot*.55*smoothstep(.25,.7,x));float shock=exp(-sq((x-1.02)/.022))*(.10+.55*ray*ray+.5*pow(net,2.))+exp(-sq((x-1.10)/.05))*.05;
float heat=1.-smoothstep(.05,.92,x);vec3 k=mix(A,C,smoothstep(.0,.55,heat+.35*n));k=mix(k,vec3(1.,.95,.86),smoothstep(.55,1.,heat+.2*n)*.8);k=mix(k,D,smoothstep(.18,.50,fb(u*.8+7.,3)+.1)*smoothstep(.35,.8,x)*.75);
float dn=body*(.8+2.6*heat*heat);vec3 em=k*dn*4.2+B*shock*3.2;em*=1.+again*3.*exp(-sq((x-1.+again*.8)*3.));float smoke=smoothstep(.05,.42,fb(u*1.05+vec3(r*.4)+4.,3))*smoothstep(1.,.85,x)*smoothstep(.25,.6,x);em*=1.-.80*smoke;float ab=body*(1.-heat)*2.2+smoke*5.;c+=tr*em*dt/RR*.52;tr*=exp(-ab*dt/RR*1.3);}}
float a=atan(p.y,p.x),s=.5+.9*tx(vec3(cos(a)*1.5,sin(a)*1.5,T*.004)).r+.8*pow(tx(vec3(cos(a)*3.7,sin(a)*3.7,T*.006)).a,2.);
c+=mix(C,vec3(1.),.35)*(exp(-r0/RR*5.2)*.95*s+exp(-r0/RR*1.7)*.10*s)*(1.+2.*again);c+=vec3(1.,.97,.92)*(exp(-r0*r0/RR/RR*300.)*3.4+exp(-r0/RR*26.)*1.6);
vec2 e=rot(.3)*p;c+=mix(C,vec3(1.),.6)*(exp(-abs(e.y)*190.)*exp(-abs(e.x)*7.)+exp(-abs(e.x)*190.)*exp(-abs(e.y)*7.))*.85;
// the blast runs ahead of it as a thin ring
vec2 g=rot(P.z)*p;g.y/=.30;float q=length(g)/RR,ga=atan(g.y,g.x),w1=tx(vec3(cos(ga)*1.1,sin(ga)*1.1,.3+T*.002)).r,w2=tx(vec3(cos(ga)*4.,sin(ga)*4.,q*2.)).a,q0=1.55+.10*(w1-.5);q0+=.022*sin(ga*2.+1.3)+.013*sin(ga*5.+.4)+.007*sin(ga*9.+2.)-.10*(w1-.5);float w3=tx(vec3(cos(ga)*9.,sin(ga)*9.,q*3.)).r;float rg1=(exp(-sq((q-q0)/.016))*1.5+exp(-sq((q-q0+.10)/.10))*.26*smoothstep(q0+.05,q0-.05,q)*(.4+1.2*w3))*(.20+1.5*w2*(.45+w3));
c+=mix(B,vec3(1.),.25)*rg1*(g.y<0.?1.:tr)*(.62+again);
c*=mix(3.4,1.,I);return vec4(c,tr*(1.-min(dot(c,vec3(.25)),.7)));}`,
  // The edge of a sun: arches of glowing gas that follow its magnetism. All lines from one foot to the other are parts of circles, so one angle says which line a dot is on.
  arches: LOOPS + `
vec4 scene(vec2 p){float I=1.-pow(1.-Pl.x,2.5),as=R.x/R.y;const float RS=1.55;vec2 m0=vec2(0.,-RS-.20);p=shove(p,.5,.06,.02);vec2 q=p-m0;float r=length(q),h=(r-RS),an=atan(q.x,q.y);vec3 c=vec3(0.);float T1=T*.05;
// below the edge: boiling gas, brighter and darker nets
if(h<0.){float z=sqrt(max(1.-r*r/RS/RS,0.));vec3 X=vec3(q/RS,z);vec3 Y=X*3.;vec3 w=vec3(tx(Y*1.3+T1*.05).r,tx(Y*1.3+.4).r,tx(Y*1.3+.7-T1*.04).r)-.5;float g=tx(Y*4.6+w*.6+T1*.06).g,n=fb(Y*.9+w*.4,5),f=fb(Y*3.3+w*1.2,4),hair=1.-abs(tx(Y*vec3(3.,9.,3.)+w*2.).r*2.-1.)*1.8;
float v=.42+.42*g+.42*n+.34*f+.25*hair;v-=smoothstep(.60,.78,tx(Y*.55+.2).r)*.55;float hot=smoothstep(.58,.80,tx(Y*.62+.6).a)*(.5+g);vec3 k=mix(A*.22,A,clamp(v*1.1,0.,1.));k=mix(k,C,smoothstep(.70,1.35,v));k+=B*hot*hot*1.2;c+=k*(.32+1.1*v)*mix(.42,1.,pow(z,.6))*1.15;c+=A*exp(h*30.)*.7;}
else{float n=tx(vec3(an*5.,h*2.-T1*.12,T1*.05)).r,n2=tx(vec3(an*17.,h*5.-T1*.3,.4)).a;c+=A*(exp(-h*42.)*1.1+exp(-h*(9.+5.*n))*.24*(.4+1.2*n2)+exp(-h*2.6)*.07*(.5+n));float jag=.012+.030*tx(vec3(an*26.,T1*.2,.7)).r;c+=mix(A,C,.4)*smoothstep(jag,0.,h)*.9;}
// the arches
for(int i=0;i<9;i++){vec4 g=h4(vec2(float(i)*3.7+1.,S.x*61.)),g2=h4(vec2(float(i)*2.3+5.,S.y*47.));float x0=(float(i)-4.)*.23*min(as/1.6,1.2)+(g.x-.5)*.16,span=.055+.17*g.y*g.y;if(i==int(P.x))span=.17;float lean=(g.z-.5)*.7,tall=.75+1.1*g2.x;if(i==int(P.x))tall=1.25;
vec2 d=vec2(RS*an-x0,h);d.x-=lean*max(d.y,0.)*.5;if(length(d)>span*4.2)continue; // measured along the edge, so the ground is flat under every arch

float on=.40+.85*smoothstep(.25,.7,tx(vec3(T1*.02+g.w,g2.z,.3)).r)+1.5*exp(-dot(p-Ms.xy,p-Ms.xy)*16.)*Ms.z;vec3 hot=mix(C,B,.65),cold=mix(A,C,.45);if(g2.w>.72){cold=mix(cold,D,.55);hot=mix(hot,D,.35);}
vec3 k=arch(d,span,tall,g.xy*9.+3.,T1*.8,.0011+span*.009,cold,hot)+arch(d*vec2(1.18,1.05),span,tall*.86,g.zw*9.+7.,T1*.7,.0009+span*.006,cold,hot)*.7;float up=smoothstep(-.010,.003,h);c+=k*on*.80*up;c+=cold*exp(-length(d/vec2(span,span*tall))*2.4)*.12*on*up*smoothstep(4.2,2.6,length(d)/span);}
for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w<=0.)continue;vec2 d=p-v.xy;float R1=v.z*.30,q1=length(d);c+=(mix(C,vec3(1.),.5)*exp(-q1*q1*260.)*exp(-v.z*1.6)*4.+mix(A,C,.6)*exp(-sq((q1-R1)/(.012+.05*R1)))*(.5+tx(vec3(d*3.,.3)).r)*exp(-v.z*1.3)*1.6)*smoothstep(-.06,.02,h+.04);}
return vec4(c*mix(2.2,1.,I)*smoothstep(0.,.25,Pl.x),h<0.?0.:1.-min(dot(c,vec3(.4)),.95));}`,
};
