// Worlds with ground: a living planet, a red one, an icy moon, a volcanic one, and the living one seen from its moon.
// All are balls of the same rolling noise. Its slope is known everywhere (the block Gd), so hills, craters and clouds catch the light as they should.
export const GROUND = `uniform sampler3D Gd;
vec3 slope(vec3 p){return textureLod(Gd,p+S.xyz,0.).xyz*2.-1.;}
vec3 up(vec3 p,int n){vec3 g=vec3(0.);float a=1.;for(int i=0;i<n;i++){g+=a*slope(p);p=p*2.07+.13;a*=.94;}return g;} // uphill, for fb()
// Land: how high, and uphill in g. Only the two largest shapes are bent (H); what's finer lies straight (X), or it smears into wood grain.
// Every layer is turned a little further, so none of them line up. b: how much rougher it gets as it gets finer
const mat3 TURN=mat3(.36,.48,-.8,-.8,.6,0.,.48,.64,.6);
float land(vec3 H,vec3 X,float f,int n,float b,out vec3 g){float s=0.,a=.62,w=1.;mat3 K=mat3(1.);g=vec3(0.);for(int i=0;i<n;i++){vec3 p=K*(i<2?H:X)*f+float(i)*.37;s+=a*(tx(p).r*2.-1.);g+=w*(slope(p)*K);K=TURN*K;f*=2.07;a*=.52;w*=b;}return s*1.5;}
// the same without the slope, and with folds: sharp crests
float fine(vec3 X,float f,int n){float s=0.,a=.62;mat3 K=mat3(1.);for(int i=0;i<n;i++){s+=a*(tx(K*X*f+float(i)*.29).r*2.-1.);K=TURN*K;f*=2.07;a*=.56;}return s*1.4;}
float crest(vec3 X,float f,int n){float s=0.,a=.55,w=1.;mat3 K=mat3(1.);for(int i=0;i<n;i++){float v=max(1.-abs(tx(K*X*f+float(i)*.41).r*2.-1.)*2.1,0.);v*=v;s+=a*v*w;w=clamp(v*1.7,0.,1.);K=TURN*K;f*=2.1;a*=.58;}return s;}
vec3 way(vec3 v,float lean,float go){v.xy=rot(lean)*v.xy;v.xz=rot(go)*v.xz;return v;}
vec3 lift(vec3 X,vec3 g){return normalize(X-(g-X*dot(g,X)));}
vec3 lamp(vec3 l,float R0){return normalize(mix(l,vec3(Ms.xy/R0*1.1,.30),Ms.z*.34));} // the mouse carries the sun
// craters: how steep, where. big: the largest
// a flat floor, steep walls, a round rim that runs out softly; no two are quite round
float bowl(float q){return (1.25*q+1.15*q*q*q)*smoothstep(1.05,.90,q)-1.05*smoothstep(.93,1.08,q)*exp(-(q-1.)*3.6)*smoothstep(1.7,1.35,q);}
vec3 pit(vec3 X,float f,float big,float s){vec3 g=vec3(0.),x=X*f+S.xyz*17.+s,i=floor(x);float odd=1.+.30*(tx(X*f*1.1+s).r-.5)+.14*(tx(X*f*3.3+s).r-.5);for(int a=-1;a<2;a++)for(int b=-1;b<2;b++)for(int k=-1;k<2;k++){vec3 j=i+vec3(a,b,k);vec4 h=h4(j.xy+j.z*37.+s);vec3 d=x-j-h.xyz;float r0=.13+big*h.w*h.w,l0=length(d),q=l0/r0*odd;if(q<1.7)g+=d/(l0+1e-3)*bowl(q)*(.45+.55*h.z);}return g;}
// a click hits the ground: a new crater that glows and cools. Its slope, and its heat in w
vec4 hits(vec2 p,vec3 n,float R0){vec4 o=vec4(0.);for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w<=0.||length(v.xy)>R0*.98)continue;vec3 c=vec3(v.xy,sqrt(R0*R0-dot(v.xy,v.xy)))/R0,d=n-c;float s=.10*(1.-exp(-v.z*5.)),q=length(d)/max(s,1e-3),fade=smoothstep(9.,6.,v.z);if(q<1.7)o.xyz+=d/(length(d)+1e-4)*bowl(q)*1.1*fade;o.w+=exp(-q*q*.9)*exp(-v.z*.9)+exp(-sq((length(d)-v.z*.35)/.02))*exp(-v.z*2.)*.6;}return o;}
`;
const EARTH = `
// Clouds are carried by the winds: round a few storms first, then along slow bends, so they draw out into the wisps and hooks weather makes.
vec3 wind(vec3 X){for(int i=0;i<6;i++){vec4 h=h4(vec2(float(i)*3.7,S.x*50.));float y=(i<4?1.:-1.)*(.22+.5*h.x),a=h.y*6.283;vec3 c=vec3(sqrt(1.-y*y)*vec2(cos(a),sin(a)),y).xzy;float e=1.-dot(X,c);if(e>.12)continue;float w=(i<4?-1.:1.)*4.2*exp(-e*(44.+50.*h.z))*(.5+.5*h.w);X=X*cos(w)+cross(c,X)*sin(w)+c*dot(c,X)*(1.-cos(w));}
for(int i=0;i<4;i++){vec3 g=slope(X*vec3(.42,.62,.42)+T*.0008)*.60+slope(X*vec3(1.2,1.7,1.2)+.3)*.24;X=normalize(X-cross(X,g)*.085);}return X;}
// Large fields follow the wind (Y). What's in them only half (H), or it draws out into marble: streaks, then small heaps with gaps between.
float cloud(vec3 Y,vec3 X,int n){float y=abs(Y.y);vec3 H=normalize(mix(X,Y,.55));float b=fine(Y*vec3(1.,1.55,1.),.62,3),veil=tx(Y*vec3(.45,.9,.45)+5.).a,st=fine(H*vec3(1.,1.7,1.),3.3,n),heap=tx(H*13.).g-.45;
b+=.95*(veil-.5)+.13*exp(-sq(Y.y*8.))-.15*exp(-sq((y-.38)*5.5))+.13*smoothstep(.5,.8,y);return smoothstep(-.10,.86,b+.46*st+.20*heap*smoothstep(-.3,.25,b)-.10);}
// n: the ground as you see it. l: where the sun is. sea: how high the water stands
vec3 living(vec3 n,vec3 l,float lean,float go,float sea,vec2 p,float R0){vec3 X=way(n,lean,go),s=way(l,lean,go),e=way(vec3(0.,0.,1.),lean,go);vec3 Z=way(n,lean,go*1.12),sz=way(l,lean,go*1.12);
vec3 w=vec3(tx(X*.9).r,tx(X*.9+.37).r,tx(X*.9+.71).r)-.5,g;float h=land(X+w*.36,X,.33,9,.80,g)-sea,y=abs(X.y+.10*w.x),mu=dot(X,s);
float dry=tx(X*1.15+.5).a+.30*fine(X,3.7,4),peak=crest(X+w*.2,1.5,6)*smoothstep(-.02,.22,h),coast=smoothstep(-.0035,.0045,h),ice=smoothstep(.80,.85,y+.14*w.y+.04*coast+.07*fine(X,2.6,5)),spot=fine(X+w*.1,5.1,5);
float desert=clamp(smoothstep(.42,.66,dry+.40*exp(-sq((y-.36)*5.5))-.42*exp(-sq(y*5.5)))*1.05,0.,1.),cold=smoothstep(.50,.80,y+.06*spot);
vec3 k=mix(B*(.80+.55*spot),D*(.92+.30*spot),desert);k=mix(k,mix(B,D,.45)*.55+vec3(.05),cold*.75);k=mix(k,mix(D*.48,vec3(.34,.31,.29),.45),smoothstep(.16,.62,peak)*.72);k=mix(k,vec3(.80,.85,.90),smoothstep(.42,.72,peak+.35*cold)*smoothstep(.25,.60,h*1.2+.7*cold)*.85);k*=.86+.22*tx(X*23.).r;
vec3 N0=lift(X,g*.20*coast);
float deep=exp(min(h,0.)*26.);vec3 water=mix(A*.34,mix(A,C,.42)*.80,deep*deep*.85)*(.90+.18*tx(X*2.2).r);k=mix(water,k,coast);k=mix(k,vec3(.82,.88,.94)*(.90+.18*spot),ice);
vec3 Y=wind(Z);float c=cloud(Y,Z,7),c1=cloud(normalize(Y+sz*.016),Z+sz*.016,5),sh=cloud(normalize(Y+sz*.030),Z+sz*.03,4);
float d=max(dot(N0,s),0.)*smoothstep(-.06,.14,mu),day=smoothstep(-.10,.30,mu);
vec3 half_=normalize(s+e);float hx=max(dot(X,half_),0.),gl=pow(hx,520.)*.38+pow(hx,90.)*.20+pow(hx,16.)*.035;
vec3 col=k*d*1.75*(1.-.55*sh*(1.-c));col+=vec3(1.,.92,.78)*gl*(1.-coast)*(1.-c)*(1.-ice)*day*1.05*(.75+.5*tx(X*6.).r);
float cd=pow(max(0.,mu),.85)*clamp(.90+1.1*(c-c1),.45,1.35);col=mix(col,vec3(.95,.97,1.)*(cd*1.45+.010*day),c*(.62+.34*c));
col*=mix(vec3(1.),vec3(1.22,.62,.36),smoothstep(.30,.02,mu)*.75*day); // sunset runs all round the edge of the night
// towns: thick on the coasts and rivers, thin elsewhere, with roads between them
float pop=smoothstep(.02,.62,fine(X+w*.1,1.5,5)+.30*exp(-sq(h/.05)))*coast*(1.-ice)*(1.-.6*desert);vec3 t0=X*4.3+.2;float g1=tx(t0+(tx(X*9.).r-.5)*.10).g,g2=tx(X.zxy*9.7+.6).g,g3=tx(X.yzx*23.+.1).g,g4=tx(X*51.).g,gr=.35+1.9*g4*g4;
float town=pow(g1,9.)*7.*(.25+1.5*g3*g3*gr)+pow(g2,8.)*2.2*(.3+gr*.8)+pow(g3,7.)*1.1,way1=1.-abs(tx(X*3.1+.5).r*2.-1.)*9.,way2=1.-abs(tx(X*6.7+.9).a*2.-1.)*8.;town+=(pow(max(way1,0.),5.)*.55+pow(max(way2,0.),5.)*.30)*(.25+g3*g3*2.2);
col+=mix(U4,vec3(1.,.90,.72),clamp(town*.4,0.,.6))*town*pop*smoothstep(.05,-.12,mu)*(1.-.85*c)*.62;
for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w<=0.||length(v.xy)>R0)continue;float r=length(p-v.xy);col+=vec3(.75,.82,1.)*(exp(-r*r*900./R0/R0*.13)*c*step(.55,fract(sin(floor(v.z*13.)*91.7)*43.7))*exp(-v.z*.7)*2.4);} // a click: lightning in the clouds
float rim=1.-max(n.z,0.);col=mix(col,mix(C,vec3(1.),.16)*(.10+1.05*smoothstep(-.18,.55,mu)),clamp(pow(rim,2.6)*.88+.035*day,0.,.95)*smoothstep(-.25,.25,mu));col+=vec3(1.,.5,.25)*pow(rim,5.)*smoothstep(-.22,.0,mu)*smoothstep(.28,.02,mu)*.7;return col;}
// the air above the edge. r: from the middle, in radii
vec3 air(vec2 u,float r,vec3 l){float e=max(r-1.,0.),m=dot(normalize(vec3(u,.0)),l);return mix(C,vec3(1.),.16)*(exp(-e*62.)*1.0+exp(-e*13.)*.09)*smoothstep(-.30,.65,m)+vec3(1.,.5,.25)*exp(-e*80.)*smoothstep(-.34,-.05,m)*smoothstep(.30,.0,m)*.5;}
`;
export default {
  // a living planet
  earth: GROUND + EARTH + `
vec4 scene(vec2 p){float R0=P.x,r=length(p),I=smoothstep(0.,.5,Pl.x);vec3 l=lamp(normalize(vec3(-.70,.42,.46)),R0);if(r>R0)return vec4(air(p/r,r/R0,l)*I,1.);
vec3 n=vec3(p,sqrt(R0*R0-r*r))/R0;return vec4(mix(air(p/r,1.,l),living(n,l,.30,-Pl.y,P.y,p,R0),smoothstep(R0,R0-.0016,r))*I,0.);}`,
  // a dry red one: old seas, a canyon as long as a continent, ice at the pole
  mars: GROUND + `
// the great canyon: three troughs side by side, wide in the middle and running out at the ends. 0 on the plain, 1 on its floor
float trough(vec3 X,float bend){float l=atan(X.x,X.z)+.1+P.w,c=X.y+.12-.07*sin(l*2.3+.77)-P.z-bend+(tx(X*2.6+.4).r-.5)*.045,n=(tx(X*4.7).r-.5)*.052+(tx(X*13.).a-.5)*.007;
float w0=.066*smoothstep(1.05,.15,abs(l))*(.45+1.1*tx(vec3(l*1.5,.3,.7)).r)-.016,w1=.046*smoothstep(.62,.12,abs(l+.22))-.016,w2=.040*smoothstep(.50,.10,abs(l-.20))-.016,s=min(abs(c)-w0,min(abs(c-.098-.018*sin(l*5.))-w1,abs(c+.090+.014*sin(l*6.+1.))-w2))+n;s=clamp((.010-s)/.040,0.,1.);return s*s*(3.-2.*s);}
vec4 scene(vec2 p){float R0=P.x,r=length(p),I=smoothstep(0.,.5,Pl.x);vec3 l=lamp(normalize(vec3(-.72,.44,.44)),R0);float e0=max(r/R0-1.,0.),m0=dot(p/max(r,1e-4),l.xy);vec3 haze=mix(B,U4,.55)*(exp(-e0*85.)*.50+exp(-e0*18.)*.045)*smoothstep(-.3,.7,m0);
if(r>R0)return vec4(haze*I,1.);
vec3 n=vec3(p,sqrt(R0*R0-r*r))/R0,X=way(n,.38,-Pl.y),s=way(l,.38,-Pl.y);float mu=dot(X,s),y=X.y;
vec3 w=vec3(tx(X*1.3).r,tx(X*1.3+.37).r,tx(X*1.3+.71).r)-.5,g,g2;float h=land(X+w*.22,X,.42,9,.82,g),f=fine(X+w*.08,2.4,7),old=smoothstep(-.30,.35,-h+.35*y);
// how deep the canyon is here and how steep its walls are
float lon=atan(X.x,X.z),can=0.;vec3 gc=vec3(0.);if(abs(y+.12-P.z)<.34&&abs(lon+.1+P.w)<1.1){float bd=.05*w.x;vec2 E=vec2(.006,0.);can=trough(X,bd);gc=(vec3(trough(X+E.xyy,bd),trough(X+E.yxy,bd),trough(X+E.yyx,bd))-can)/E.x;}float wall=can*(1.-can)*4.;
g=g*.17;g+=(pit(X,2.3,.34,3.)*.26+pit(X,5.3,.34,8.)*.26+pit(X,11.,.34,13.)*.24+pit(X,24.,.33,17.)*.20+pit(X,52.,.32,19.)*.14)*(.18+.82*old)*(1.-can);vec4 hit=hits(p,n,R0);
g+=way(hit.xyz,.38,-Pl.y)-gc*.022+slope(X*13.)*can*.16;vec3 N0=lift(X,g);
// bright dust, dark rock laid bare by the wind, streaks behind the craters
vec3 k=mix(A*.95,B,.30+.42*smoothstep(-.55,.75,h*.9+.20*f));float dark=smoothstep(-.02,.42,fine(X+w*.30,.42,8)*vec3(1.).x+.10*f),streak=fine(X*vec3(1.,3.6,1.)+w*.05,1.9,5);k=mix(k,mix(C,A,.22),dark*.78);k=mix(k,mix(A,B,.6)*1.02,smoothstep(.15,.7,streak)*dark*.40);
k*=.92+.20*f+.20*(tx(X*17.).a-.5)+.18*(tx(TURN*X*37.).r-.5);k=mix(k,mix(mix(A,C,.62),mix(A,B,.25),smoothstep(.42,.66,tx(X*5.1).r)*.55),can*.86);k*=1.-wall*.05*(1.+sin(can*19.+tx(X*5.).r*3.));
float cap=smoothstep(.885,.900,y+.035*f+.03*w.x-.012*sin(lon*2.+f*6.)*smoothstep(.95,.88,y)*2.)+smoothstep(.940,.955,-y+.03*f);cap=min(cap,1.);k=mix(k,D*(.94+.10*f),cap*(.90+.10*f));
float d=max(dot(N0,s),0.)*smoothstep(-.05,.12,mu);vec3 c=k*d*1.72;
float dust=smoothstep(.10,.80,fine(X*vec3(1.,1.8,1.)+w*.3+vec3(T*.002,3.,0.),.62,5)+.05)*.28;c=mix(c,mix(B,vec3(1.),.20)*max(mu,0.)*1.15,dust); // dust in the wind
float wisp=smoothstep(.05,1.0,fine(X*vec3(1.,1.7,1.)+w*.25+7.,.85,7)+.55*smoothstep(.50,.92,abs(y))-.22)*.42;c=mix(c,mix(B,vec3(.92,.95,1.),.72)*pow(max(mu,0.),.8)*1.1,wisp); // thin ice clouds, mostly near the poles
c+=vec3(1.,.42,.12)*hit.w*1.6;float rim=1.-n.z;c=mix(c,mix(B,U4,.5)*(.05+.60*smoothstep(-.12,.6,mu)),pow(rim,3.)*.62*smoothstep(-.2,.3,mu));
return vec4(mix(haze,c,smoothstep(R0,R0-.0016,r))*I,0.);}`,
  // a moon of ice over a warm sea: long cracks, and water that shoots into space
  ice: GROUND + `
vec4 scene(vec2 p){float R0=P.x,r=length(p),I=smoothstep(0.,.5,Pl.x);vec3 l=lamp(normalize(vec3(-.74,.50,.34)),R0);float t=T;
// fine jets from the cracks at the south, each opening into mist, and the veil they make together
vec3 jets=vec3(0.);float da=atan(p.x,-p.y),v0=r-R0,deep=max(-v0,0.);if(P.y<.5&&abs(da)<1.25&&v0>-.03){float v=max(v0,0.),sp=da/(1.+v*1.6);
float veil=exp(-sq(sp/.33))*exp(-v*8.)*(.10+1.1*pow(tx(vec3(sp*4.5,v*.9-t*.035,.2)).r,1.6)+.55*pow(tx(vec3(sp*15.,v*1.7-t*.06,.6)).a,2.))*.34*smoothstep(-.004,.035,v0);
for(int i=0;i<22;i++){vec4 h=h4(vec2(float(i)*7.3,S.x*31.));float grp=float(i%4)-1.5,a=grp*.21+(h.x-.5)*.17,lean=a*.35+(h.y-.5)*.9;vec2 b=R0*vec2(sin(a),-cos(a)),d=p-b,o1=vec2(sin(a+lean*.5),-cos(a+lean*.5));float vv=dot(d,o1),u=dot(d,vec2(-o1.y,o1.x));if(vv<-.01)continue;vv=max(vv,0.);
u-=vv*vv*(h.w-.5)*1.6;float len=.016+.085*h.z*h.z,W=.0009+.062*vv+.5*vv*vv,x=u/W;veil+=exp(-x*x*(1.+.5*x*x))*exp(-vv/len)*.0019/(W+.0021)*(.30+.70*h.w)*(.25+1.4*tx(vec3(x*.20+h.x*4.,vv*3.6-t*.07,h.y*5.)).r);}
jets=mix(vec3(.80,.90,1.),D,.30)*veil*(1.+.8*Pl.z)*smoothstep(-.03,0.,v0);}
float m0=dot(p/max(r,1e-4),l.xy);vec3 rimlight=D*exp(-max(v0,0.)*220.)*.16*smoothstep(-.2,.8,m0);
if(r>R0)return vec4((jets+rimlight)*I,1.-min(dot(jets,vec3(.3)),.7));
vec3 n=vec3(p,sqrt(R0*R0-r*r))/R0,X=way(n,.25,-Pl.y),s=way(l,.25,-Pl.y);float mu=dot(X,s);vec3 w=vec3(tx(X*1.7).r,tx(X*1.7+.37).r,tx(X*1.7+.71).r)-.5,g0;
float h0=land(X+w*.12,X,.62,8,.84,g0),f=fine(X+w*.10,1.25,7),torn=smoothstep(.02,.50,fine(X+w*.2+3.,.72,6)),rust=0.,snow=0.;vec3 g=g0*(.075+.12*torn);
// each crack is a piece of a great circle: a dark trough between two ridges, stained by what came up
vec3 bend=w*.10+(vec3(tx(X*6.).r,tx(X*6.+.3).r,tx(X*6.+.6).r)-.5)*.022+(vec3(tx(X*19.).r,tx(X*19.+.3).r,tx(X*19.+.6).r)-.5)*.006;
for(int i=0;i<72;i++){vec4 h=h4(vec2(float(i)*5.1+.5,S.y*41.)),h2=h4(vec2(float(i)*2.7+9.,S.z*23.));bool main_=i<20;float z=h.x*2.-1.,a=h.y*6.283;vec3 c=vec3(sqrt(1.-z*z)*vec2(cos(a),sin(a)),z);float wd=main_?.0036+.0125*h.w*h.w*h.w:.0013+.0022*h.w,x=dot(X+bend*(main_?1.:.6),c)-(h.z-.5)*(main_?1.1:1.5);if(abs(x)>wd*6.)continue;
vec3 along=normalize(cross(c,vec3(.3,.8,.5)));float on=smoothstep(main_?.38:.50,main_?.56:.62,tx(vec3(dot(X,along)*(main_?.5:1.3)+h2.x,h2.y,h2.z)).r+.10),q=x/wd,e=abs(q)-1.25,rd=exp(-e*e*3.2);
rust=max(rust,(exp(-q*q*.8)*.85+exp(-q*q*.10)*.30*tx(X*9.+h2.xyz).r)*on*(.30+.70*h2.w)*(main_?1.:.6));snow=max(snow,rd*on*(main_?.6:.3));g+=c*sign(q)*(-e)*rd*on*(main_?1.9:.9);}
vec4 hit=vec4(0.);for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w<=0.||length(v.xy)>R0*.98)continue;vec2 d=p-v.xy;float q=length(d),b=atan(d.y,d.x),star=pow(abs(sin(b*3.5+6.*tx(vec3(q*2.,v.xy)).r)),40.),far=.26*(1.-exp(-v.z*1.6));hit.w+=star*smoothstep(far,far*.6,q)*smoothstep(.0,.02,q)*exp(-v.z*.4)*1.2+exp(-q*q*900.)*exp(-v.z*1.2)*1.6;}
vec3 k=mix(B,A,smoothstep(-.42,.48,f*.8+.5*h0)*.62);k=mix(k,mix(C,A,.35),torn*(.20+.34*smoothstep(-.2,.5,fine(X,4.6,5))));k=mix(k,C,clamp(rust,0.,.92));k=mix(k,B*1.12,snow);
g+=(pit(X,3.4,.20,4.)+pit(X,9.,.22,9.))*.10;k*=.90+.12*f+.16*(tx(X*21.).a-.5)+.12*(tx(TURN*X*43.).r-.5);
vec3 N0=lift(X,g);float d=max(dot(N0,s),0.)*smoothstep(-.05,.12,mu);vec3 c=k*d*1.22;c+=D*.012*(1.-n.z*.5)*k*2.;c+=mix(A,vec3(.7,.86,1.),.5)*pow(1.-n.z,3.)*.20*smoothstep(-.1,.6,mu);c+=mix(D,vec3(.6,.85,1.),.5)*hit.w*1.3;
return vec4((mix(rimlight,c,smoothstep(R0,R0-.0016,r))+jets*smoothstep(.03,.0,deep))*I,0.);}`,
  // a moon squeezed by its planet until it boils over
  volcano: GROUND + `
vec4 scene(vec2 p){float R0=P.x,r=length(p),I=smoothstep(0.,.5,Pl.x);vec3 l=lamp(normalize(vec3(-.70,.40,.50)),R0);vec3 smoke=vec3(0.);
// what the largest throw out rises and falls back in a dome: thickest at its skin, where it turns round
if(P.z<.5)for(int i=0;i<2;i++){vec4 h=h4(vec2(float(i)*3.1+S.x*9.,7.));float a=(i==0?.70:2.05)+P.y+(h.x-.5)*.6;vec2 o1=vec2(cos(a),sin(a)),d=p-R0*.997*o1;float v=dot(d,o1),u=dot(d,vec2(-o1.y,o1.x)),W=(.078+.03*h.y)*(i==0?1.15:.62),Hh=W*(i==0?1.05:.85);if(v<-.02||abs(u)>W*1.4||v>Hh*1.6)continue;
float x=u/W,y=max(v,0.)/Hh,q=y+x*x,fan=u/(v+Hh*.10),side=smoothstep(1.15,.35,abs(x)),ray=.45+.8*tx(vec3(fan*.55+h.z,T*.02,.4)).r+.5*tx(vec3(fan*2.1+h.z*5.,q*.4-T*.05,h.w*3.)).r;
q+=.10*(tx(vec3(x*.6,y*.7-T*.02,h.y*3.)).r-.5);float fil=pow(max(1.-abs(tx(vec3(fan*1.35+h.z,q*.25-T*.03,h.y*2.)).r*2.-1.)*1.6,0.),3.),skin=exp(-sq(max(.74-q,0.)/.26)-sq(max(q-.74,0.)/.20))*(.20+.42*y)*(.55+.9*fil)+smoothstep(1.,.2,q)*(.035+.16*fil),stem=exp(-sq(u/(.0016+.10*max(v,0.)+.5*v*v)))*exp(-max(v,0.)*42.);
smoke+=(mix(U4,vec3(1.),.45)*skin*ray*side*.46+mix(C,vec3(1.,.8,.5),.4)*stem*.75)*(.7+.5*h.w)*smoothstep(-.012,.008,v);}
float m0=dot(p/max(r,1e-4),l.xy);vec3 glow=B*exp(-max(r/R0-1.,0.)*150.)*.13*smoothstep(-.2,.8,m0);
if(r>R0)return vec4((smoke+glow)*I,1.-min(dot(smoke,vec3(.35)),.75));
vec3 n=vec3(p,sqrt(R0*R0-r*r))/R0,X=way(n,.22,-Pl.y),s=way(l,.22,-Pl.y);float mu=dot(X,s);vec3 w=vec3(tx(X*1.5).r,tx(X*1.5+.37).r,tx(X*1.5+.71).r)-.5,g0;float h0=land(X+w*.16,X,.62,8,.82,g0),f=fine(X+w*.08,1.5,7),big=fine(X+w*.22,.50,7),y=abs(X.y+.1*w.x),grit=tx(X*23.).r-.5,grit2=tx(TURN*X*47.).a-.5;
// frost of sulphur: pale plains, yellow, orange, and dull red towards the poles
vec3 k=mix(A,B,smoothstep(-.30,.45,big+.22*f)*.80);k=mix(k,mix(C,A,.35),smoothstep(.06,.50,fine(X+w*.2+9.,.62,7)+.10*f)*.62);k=mix(k,mix(C,D,.25),smoothstep(.55,.92,y+.10*f)*.62);k=mix(k,B*1.08,smoothstep(.18,.60,fine(X+6.,1.1,7))*.55);k=mix(k,mix(A,vec3(.36,.38,.12),.50),smoothstep(.16,.52,fine(X+w*.1+11.,.95,7))*.42);
float peak=crest(X+w*.1,2.2,5)*smoothstep(.10,.45,h0);k=mix(k,mix(B,C,.4)*.75,smoothstep(.35,.8,peak)*.5);
vec3 g=g0*(.085+.10*smoothstep(.2,.7,peak));float hot=0.;
float rag=.55*(tx(X*5.).r-.5)+.36*(tx(X*12.).r-.5)+.20*(tx(X*29.).r-.5);
for(int i=0;i<64;i++){vec4 h=h4(vec2(float(i)*4.3+1.,S.y*37.)),h2=h4(vec2(float(i)*1.9+5.,S.z*29.));float z=h.x*2.-1.,a=h.y*6.283;vec3 c=vec3(sqrt(1.-z*z)*vec2(cos(a),sin(a)),z).xzy;float R1=i<3?.085:.014+.052*h.z*h.z*h.z;vec3 d=X-c;float l0=length(d);if(l0>R1*4.6)continue;
// a sunk floor with a ragged edge, tongues of old lava round it, a ring of fallout further off
vec3 dir=d/(l0+1e-4);float q=l0/R1*(1.+.18*dot(dir,h2.xyz*2.-1.))+rag,hole=smoothstep(1.,.90,q),run=1.05+2.9*pow(tx(dir*.40+h2.xyz).r,2.),flow=smoothstep(run,run*.55-.2,q+1.7*rag)*(1.-hole)*step(.45,h2.x),far=i<3?exp(-sq((l0/R1-2.7+rag*.5)/.75)):exp(-sq(l0/R1/1.9));
k=mix(k,i<3?mix(C,vec3(.62,.13,.05),.45):h.w>.55?B*1.15:mix(C,A,.35),far*(i<3?.72:.50)*(.65+.7*tx(X*7.).r));k=mix(k,mix(D,C,.45)*(.7+1.2*(tx(X*17.).r)),flow*.55);k=mix(k,D*(.45+.8*tx(X*13.).r),hole*.94);
float skin_=pow(max(1.-abs(tx(X*15.+h.w*3.).r*2.-1.)*4.2,0.),2.),lake=hole*(smoothstep(.62,.90,q)*(.35+.9*tx(X*21.).r)*.8+skin_*.8)+exp(-sq(l0/R1*3.4))*.22*step(.5,h.w);hot+=lake*(.70+.30*sin(T*(.4+h.w)+h.x*9.))*(h.w>.30?1.:.12);g+=dir*(hole*smoothstep(.55,1.,q)*2.6-exp(-sq((q-1.12)/.16))*.55);}
vec4 hit=hits(p,n,R0);g+=way(hit.xyz,.22,-Pl.y);k*=.94+.14*f+.24*grit+.20*grit2;vec3 N0=lift(X,g);float d=max(dot(N0,s),0.)*smoothstep(-.05,.12,mu);vec3 c=k*d*1.42+k*.008;
c+=(vec3(1.,.30,.05)*hot*1.9+vec3(1.,.72,.36)*hot*hot*1.2)*mix(1.,.40,smoothstep(-.05,.4,mu));c+=vec3(1.,.38,.08)*hit.w*2.2;c+=B*pow(1.-n.z,3.)*.12*smoothstep(-.1,.6,mu);
return vec4((mix(glow,c,smoothstep(R0,R0-.0016,r))+smoke*.8)*I,0.);}`,
  // the living planet over its moon's horizon. Our eye is a few steps above the ground.
  rise: GROUND + EARTH + `
float hill(vec3 X){return (fb(X*1.7,3)*.0105+fb(X*7.,2)*.0014)*P.w;}
vec4 scene(vec2 p){float I=smoothstep(0.,.6,Pl.x),as=min(1.,R.x/R.y/1.5);const float HI=.044;vec3 l=normalize(vec3(-.80,.30,.10)+vec3(Ms.xy*vec2(1.1,.35),0.)*Ms.z*.6);
vec2 c0=vec2(P.x*as,P.y+.02*sin(T*.02)),q=p-c0;float R0=P.z,r=length(q);vec4 o=vec4(0.,0.,0.,1.);
vec3 le=normalize(vec3(-.78,.42,.30)+vec3(Ms.xy*.8,0.)*Ms.z*.5);
if(r>R0)o.rgb+=air(q/r,r/R0,le);else{vec3 n=vec3(q,sqrt(R0*R0-r*r))/R0;o=vec4(mix(air(q/r,1.,le),living(n,le,.32,-T*.012-.4,Q.x,p,9.),smoothstep(R0,R0-.0014,r)),0.);}
// the ground: a ball of radius 1, with hills on its edge
vec3 E=vec3(0.,1.+HI,0.),d=normalize(vec3(p.x,p.y+.02,1.35));d.yz=rot(.225)*d.yz;d=normalize(d);
// walk down through the layer the hills are in until we're under one, then halve the last step
float go=T*.0012+Pl.y,b=dot(E,d),t=-1.,top=.0125*P.w,D0=b*b-dot(E,E)+sq(1.+top);vec3 X;mat2 roll=rot(go);
if(D0>0.&&b<0.){float D1=b*b-dot(E,E)+sq(1.-top),t0=-b-sqrt(D0),t1=D1>0.?-b-sqrt(D1):-b+sqrt(D0),dt=(t1-t0)/20.,q1=t0;for(int i=0;i<20;i++){q1+=dt;X=E+d*q1;float h=length(X);vec3 Z=X/h;Z.yz=roll*Z.yz;if(h<1.+hill(Z)){t=q1;break;}}
if(t>0.){float lo=t-dt;for(int i=0;i<5;i++){float m=.5*(lo+t);X=E+d*m;float h=length(X);vec3 Z=X/h;Z.yz=roll*Z.yz;if(h<1.+hill(Z))t=m;else lo=m;}X=normalize(E+d*t);}}
if(t>0.){{vec3 Z=X,s=l;Z.yz=rot(go)*Z.yz;s.yz=rot(go)*s.yz;float px=t/R.y;
vec3 g=up(Z*1.7,3)*.16*P.w,g1;land(Z,Z,5.2,8,.92,g1);g+=g1*.075;g+=pit(Z,5.,.34,2.)*.55*P.w;g+=pit(Z,13.,.34,5.)*.62;g+=pit(Z,34.,.33,9.)*.55*smoothstep(.010,.002,px*2.);g+=pit(Z,88.,.33,12.)*.45*smoothstep(.0028,.0006,px*2.);float n1=smoothstep(.0016,.0003,px*2.),n2=smoothstep(.0007,.00016,px*2.);if(n1>0.)g+=pit(Z,215.,.33,17.)*.40*n1+up(Z*41.,3)*.10*n1;if(n2>0.)g+=pit(Z,520.,.30,21.)*.34*n2+up(Z*190.,3)*.05*n2;
float mu=dot(Z,s);vec3 N0=lift(Z,g);float li=max(dot(N0,s),0.),mare=smoothstep(-.2,.4,fb(Z*1.1+3.,4));vec3 k=mix(U5,mix(U5,A,.18)*.55,mare)*(.72+.6*tx(Z*21.).r);
vec3 c=k*li*1.9;for(int i=0;i<6;i++){vec4 v=Ev[i];if(v.w<=0.)continue;c+=vec3(1.,.9,.75)*exp(-dot(p-v.xy,p-v.xy)*400.)*exp(-v.z*2.)*.8;}
c+=k*C*max(dot(N0,normalize(vec3(c0.x,.5,1.2))),0.)*.030;c*=mix(1.,.72,smoothstep(.0,.35,t*0.));o=vec4(c,0.);}}
return vec4(o.rgb*I,o.a);}`,
};
