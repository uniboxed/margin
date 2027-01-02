// The things scripts/airbnb-things.ts draws, each a few solids in GLSL: `map` says how far a point is from it and of what,
// `mat` what that is made of. They stand on the ground (y = 0), about 1.7 high, their front toward +z; `T` goes from 0 to 1
// through their one move and ends where it began. Margin's own drawings, all of them.
export interface Thing { yaw?: number, span?: number, middle?: number, large?: boolean, glsl: string }

export const THINGS: Readonly<Record<string, Thing>> = {
  // A front door: it opens on a lit hall.
  door: { yaw: 0.42, middle: 0.9, span: 1.14, large: true, glsl: `
float arch(vec2 q,float w,float h){ return q.y>h ? length(q-vec2(0.,h))-w : max(abs(q.x)-w,-q.y); }
Hit map(vec3 p){ Hit h=Hit(9.,0);
  float hole=arch(p.xy-vec2(0.,.12),.47,.92);
  U(h,max(slab(arch(p.xy-vec2(0.,.02),.64,1.02),p.z,.13,.035),-slab(hole,p.z-.06,.16,.01)),1);
  U(h,slab(hole+.01,p.z+.07,.03,.005),2);
  U(h,box(p-vec3(0.,.055,.22),vec3(.72,.055,.34),.03),3);
  vec3 q=p-vec3(-.45,0.,.09); q.xz*=rot(1.75*hill()); q.x-=.45;
  float leaf=slab(arch(q.xy-vec2(0.,.13),.45,.91),q.z,.045,.02);
  leaf=max(leaf,-(slab(box2(q.xy-vec2(0.,.44),vec2(.28,.20),.05),q.z-.06,.03,.01))); leaf=max(leaf,-(slab(arch(q.xy-vec2(0.,.76),.28,.26),q.z-.06,.03,.01)));
  U(h,leaf,4); U(h,length(q-vec3(.34,.70,.09))-.05,5); U(h,cyl((q-vec3(.34,.70,.055)).xzy,.012,.062,.006),5);
  return h; }
Mat mat(int m,vec3 p){ if(m==1) return clay(hex(0xf6efe4)); if(m==2) return Mat(vec3(1.,.72,.34),.6,0.,.75); if(m==3) return clay(hex(0xc9bfb2)); if(m==4) return gloss(hex(0xff385c)); return brass(); }` },

  // A suitcase that hops, its handle up.
  suitcase: { yaw: 0.5, middle: 0.8, span: 1.05, large: true, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); float j=hill(); p.y-=.20*j; p.xy-=vec2(0.,.1); p.xy*=rot(-.10*ring(1.5)); p.y+=.1;
  vec3 q=p-vec3(0.,.70,0.); float b=box(q,vec3(.74,.55,.27),.17);
  b=max(b,-(.022-abs(q.z))-0.*b); U(h,smax(box(q,vec3(.74,.55,.27),.17),.014-abs(q.z),.02),1); U(h,box(q,vec3(.725,.535,.2),.16),6);
  U(h,max(box(q,vec3(.755,.565,.285),.18),abs(abs(q.x)-.40)-.065),2);
  for(int i=0;i<2;i++){ float s=float(i)*2.-1.; U(h,box(q-vec3(s*.40,.16,.29),vec3(.05,.06,.018),.015),3); }
  float up2=.10+.16*j; vec3 g=q-vec3(0.,.55+up2,0.); U(h,smin(cap(g,vec3(-.20,0.,0.),vec3(.20,0.,0.),.045),min(cap(g,vec3(-.22,0.,0.),vec3(-.22,-.32,0.),.028),cap(g,vec3(.22,0.,0.),vec3(.22,-.32,0.),.028)),.04),4);
  for(int i=0;i<4;i++){ vec2 s=vec2(float(i/2)*2.-1.,float(i%2)*2.-1.); U(h,cyl((p-vec3(s.x*.52,.085,s.y*.16)).yxz,.035,.085,.02),5); }
  return h; }
Mat mat(int m,vec3 p){ if(m==1) return gloss(hex(0x2f7f86)); if(m==2) return clay(hex(0xb8743f)); if(m==3) return brass(); if(m==4) return clay(hex(0x8a4f2a)); if(m==5) return gloss(hex(0x2b2b2e)); return steel(); }` },

  // Three books; the top one lifts and settles.
  books: { yaw: 0.45, middle: 0.62, span: 1.02, glsl: `
void book(inout Hit h,vec3 q,vec3 b,int m){ float pages=box(q-vec3(.02,0.,0.),b-vec3(.045,.045,.045),.01);
  float cover=max(box(q,b,.045),-box(q-vec3(.12,0.,0.),b+vec3(.05,-.045,.2),.01)); U(h,cover,m); U(h,pages,9); }
Hit map(vec3 p){ Hit h=Hit(9.,0); vec3 a=p-vec3(0.,.17,0.); book(h,a,vec3(.80,.17,.56),1);
  vec3 b=p-vec3(.03,.48,0.); b.xz*=rot(.30); book(h,b,vec3(.72,.14,.50),2);
  vec3 c=p-vec3(-.02,.75+.30*hill(),0.); c.xy*=rot(.20*hill()); c.xz*=rot(-.22+.5*hill()); book(h,c,vec3(.64,.13,.46),3); return h; }
Mat mat(int m,vec3 p){ if(m==1) return gloss(hex(0x2b5fb8)); if(m==2) return gloss(hex(0xffb400)); if(m==3) return gloss(hex(0xff385c)); return clay(hex(0xfbf4e6)); }` },

  // A table lamp that comes on.
  lamp: { yaw: 0.3, middle: 0.92, span: 1.16, large: true, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); U(h,cyl(p-vec3(0.,.05,0.),.05,.42,.03),1);
  U(h,ell(p-vec3(0.,.42,0.),vec3(.27,.34,.27)),2); U(h,cyl(p-vec3(0.,.80,0.),.14,.035,.01),1);
  vec3 s=p-vec3(0.,1.32,0.); float o=cone(s,.38,.70,.42,.02), i=cone(s,.44,.665,.385,.01); U(h,max(o,-i),3);
  U(h,length(p-vec3(0.,1.17,0.))-.17,4);
  U(h,cap(p,vec3(.30,.93+.0*T,.12),vec3(.30,.70-.10*sin(PI*up(0.,.35)),.12),.012),1); U(h,length(p-vec3(.30,.68-.10*sin(PI*up(0.,.35)),.12))-.035,1);
  return h; }
Mat mat(int m,vec3 p){ float on=up(.18,.3)*(1.-up(.86,1.)); if(m==1) return brass(); if(m==2) return gloss(hex(0x3a6fb0)); if(m==3) return Mat(mix(hex(0xf7e7cf),vec3(1.,.70,.30),on*.85),.7,0.,on*.55); return Mat(mix(vec3(.9,.87,.8),vec3(1.,.82,.45),on),.4,0.,on); }` },

  // A paper plane that takes off and lands.
  plane: { yaw: -0.62, middle: 0.80, span: 1.02, large: true, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); float j=hill(); p-=vec3(.16*ring(1.),.70+.34*j,0.); p.xy*=rot(.34+.36*sin(2.*PI*T)*(1.-T)); p.yz*=rot(-.62+.35*sin(2.*PI*T));
  vec3 n=vec3(1.04,-.02,0.), k=vec3(-.66,-.40,0.), l=vec3(-.88,.22,.82), r=vec3(-.88,.22,-.82), a=vec3(-.70,.06,.085), b=vec3(-.70,.06,-.085);
  U(h,min(tri(p,n,a,l,.022),tri(p,n,b,r,.022)),1); U(h,min(tri(p,n,a,k,.020),tri(p,n,b,k,.020)),2); return h; }
Mat mat(int m,vec3 p){ if(m==1) return clay(hex(0x58b6f5)); return clay(hex(0xdff1ff)); }` },

  // Headphones.
  headphones: { yaw: 0.52, middle: 0.80, span: 1.02, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); float w=ring(2.); p.y-=.10*hill(); p.xy-=vec2(0.,.1); p.xy*=rot(.10*w); p.y+=.1;
  vec3 q=p-vec3(0.,.80,0.); float arc=length(vec2(length(q.xy)-.66,q.z)); float band=box2(vec2(length(q.xy)-.66,q.z),vec2(.045,.10),.04); band=max(band,-q.y-.05); U(h,band,1);
  U(h,max(box2(vec2(length(q.xy)-.60,q.z),vec2(.035,.12),.03),.38-q.y),2);
  for(int i=0;i<2;i++){ float s=float(i)*2.-1.; vec3 e=p-vec3(s*.66,.50,0.); e.xy*=rot(-s*.10); U(h,cap(e,vec3(0.,.10,0.),vec3(0.,.36,0.),.045),3); U(h,cyl(e.yxz,.10,.34,.07),1); U(h,cyl((e+vec3(s*.14,0.,0.)).yxz,.075,.31,.07),2); U(h,cyl((e-vec3(s*.10,0.,0.)).yxz,.014,.20,.01),3); }
  return h; }
Mat mat(int m,vec3 p){ if(m==1) return gloss(hex(0xf4ede2)); if(m==2) return clay(hex(0xd9774b)); return brass(); }` },

  // A kettle: it tips to pour.
  kettle: { yaw: 0.35, middle: 0.78, span: 1.16, large: true, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); float j=hill(); p-=vec3(-.10*j,.12*j,0.); p.y-=.3; p.xy*=rot(-.42*j); p.y+=.3;
  float b=smax(ell(p-vec3(0.,.42,0.),vec3(.66,.60,.66)),.03-p.y,.12); 
  float sp=length(p.xy-vec2(.52,.40)); vec3 a=vec3(.46,.40,0.), c=vec3(.98,.88,0.); float k=clamp(dot(p-a,c-a)/dot(c-a,c-a),0.,1.); float s=length(p-a-(c-a)*k)-mix(.17,.075,k); b=smin(b,s*.8,.14); U(h,b,1);
  U(h,cyl(p-vec3(0.,.035,0.),.035,.46,.02),3);
  vec3 l=p-vec3(0.,.98+.10*sin(PI*up(.3,.8)),0.); U(h,smax(ell(l+vec3(0.,.06,0.),vec3(.36,.15,.36)),-l.y-.04,.03),1); U(h,length(l-vec3(0.,.15,0.))-.075,2);
  vec3 g=p-vec3(0.,.78,0.); float t=length(vec2(length(g.xy)-.60,g.z)); U(h,max(t-.032,-g.y+.10),3); U(h,max(t-.062,-g.y+.42),2);
  return h; }
Mat mat(int m,vec3 p){ if(m==1) return gloss(hex(0xffb81c)); if(m==2) return clay(hex(0x7a4526)); return steel(); }` },

  // A plant that stretches.
  plant: { yaw: 0.2, middle: 0.90, span: 1.14, large: true, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); U(h,max(cone(p-vec3(0.,.29,0.),.29,.30,.43,.03),-cyl(p-vec3(0.,.62,0.),.12,.36,.01)),1); U(h,cyl(p-vec3(0.,.54,0.),.055,.47,.03),1); U(h,cyl(p-vec3(0.,.50,0.),.03,.40,.01),2);
  float j=hill();
  for(int i=0;i<7;i++){ float f=float(i), a=f*2.4+.12*ring(2.), tall=.62+.30*mod(f*.618,1.)+.08*j, lean=(i==0?.08:.52)-.10*j+.06*ring(2.+.2*f);
    vec3 d=normalize(vec3(cos(a)*lean,1.,sin(a)*lean)), q=p-vec3(0.,.52,0.); U(h,cap(q,vec3(0.),d*tall*.7,.018),4);
    vec3 e=q-d*tall*.86; vec3 z=normalize(cross(d,vec3(-sin(a),.0,cos(a)))), x=cross(d,z); e=vec3(dot(e,x),dot(e,d),dot(e,z)); e.z-=.35*e.x*e.x; U(h,ell(e,vec3(.17,.36,.045))*.8,3); }
  return h; }
Mat mat(int m,vec3 p){ if(m==1) return clay(hex(0xe2734a)); if(m==2) return clay(hex(0x4a3024)); if(m==3) return gloss(hex(0x3f9e5a)); return clay(hex(0x2f7a45)); }` },

  // A camera: its lens comes out, its light goes off.
  camera: { yaw: 0.42, middle: 0.66, span: 1.04, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); p.y-=.06*hill(); vec3 q=p-vec3(0.,.56,0.); U(h,box(q,vec3(.84,.50,.26),.13),1); U(h,box(q-vec3(0.,-.06,0.),vec3(.85,.30,.268),.10),2);
  U(h,box(q-vec3(.02,.52,0.),vec3(.27,.13,.18),.06),1); U(h,cyl(q-vec3(-.56,.53,0.),.06,.10,.02),4); U(h,cyl(q-vec3(.58,.52,0.),.045,.14,.02),3);
  float o=.10*hill(); vec3 l=(q-vec3(0.,-.04,.32+o)).xzy; U(h,max(cyl(l,.14+o,.38,.03),-cyl(l-vec3(0.,.17+o,0.),.05,.29,.01)),3); U(h,cyl(l-vec3(0.,.04+o,0.),.05,.40,.02),4); U(h,ell(l-vec3(0.,.06+o,0.),vec3(.28,.09,.28)),5);
  U(h,box(q-vec3(.02,.53,.18),vec3(.17,.075,.02),.02),6); return h; }
Mat mat(int m,vec3 p){ float f=up(.42,.5)*(1.-up(.55,.75)); if(m==1) return gloss(hex(0xf3ece0)); if(m==2) return clay(hex(0xd8462f)); if(m==3) return steel(); if(m==4) return gloss(hex(0x26262a)); if(m==5) return gloss(hex(0x24406e)); return Mat(vec3(1.,.97,.88),.3,0.,.25+f); }` },

  // A shopping bag that swings.
  bag: { yaw: 0.45, middle: 0.84, span: 1.06, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); p.y-=.10*hill(); p.y-=1.4; p.xy*=rot(.16*ring(1.5)); p.y+=1.4; vec3 q=p-vec3(0.,.56,0.); float k=1.+.10*q.y; vec3 e=vec3(q.x/k,q.y,q.z/k);
  U(h,max(box(e,vec3(.58,.56,.30),.04),-box(e-vec3(0.,.35,0.),vec3(.54,.40,.26),.02))*.85,1); U(h,box(e-vec3(0.,.42,0.),vec3(.53,.06,.25),.02),2);
  U(h,slab(length(e.xy-vec2(0.,-.02))-.20,e.z-.30,.012,.004),4);
  for(int i=0;i<2;i++){ float s=float(i)*2.-1.; vec3 g=q-vec3(0.,.52,s*.29); U(h,max(length(vec2(length(g.xy*vec2(1.,.72))-.27,g.z))-.028,-g.y-.10)*.8,3); }
  return h; }
Mat mat(int m,vec3 p){ if(m==1) return clay(hex(0xf2638a)); if(m==2) return clay(hex(0xfff6ea)); if(m==3) return clay(hex(0xfbeee0)); return clay(hex(0xffffff)); }` },

  // A cardboard box: its flaps open.
  parcel: { yaw: 0.62, middle: 0.70, span: 1.18, large: true, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); float a=hill(); p.y-=.05*a; vec3 q=p-vec3(0.,.48,0.); U(h,max(box(q,vec3(.66,.48,.56),.03),-box(q-vec3(0.,.10,0.),vec3(.62,.46,.52),.01)),1);
  U(h,max(box(q,vec3(.668,.488,.568),.03),abs(q.x)-.11)+max(0.,q.y-.44)*2.,2);
  U(h,box(q-vec3(0.,.10+.28*a,0.),vec3(.40,.22,.34),.08),4);
  for(int i=0;i<2;i++){ float s=float(i)*2.-1.; vec3 f=q-vec3(0.,.485,s*.55); f.z*=s; f.yz*=rot(2.1*a); U(h,box(f-vec3(0.,0.,-.275),vec3(.655,.017,.278),.012),1); U(h,box(f-vec3(0.,.004,-.275),vec3(.11,.019,.28),.01),2); }
  return h; }
Mat mat(int m,vec3 p){ if(m==1) return clay(hex(0xd9a066)); if(m==2) return gloss(hex(0xff385c)); return clay(hex(0x6cc3d5)); }` },

  // A chest of drawers: the middle one slides out.
  drawer: { yaw: 0.52, middle: 0.80, span: 1.16, large: true, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); vec3 q=p-vec3(0.,.86,0.); float body=box(q,vec3(.62,.68,.42),.05); for(int i=0;i<3;i++) body=max(body,-box(q-vec3(0.,.42-.42*float(i),.10),vec3(.545,.180,.40),.02)); U(h,body,1); U(h,box(q-vec3(0.,.70,0.),vec3(.68,.035,.47),.025),1);
  for(int i=0;i<4;i++){ vec2 s=vec2(float(i/2)*2.-1.,float(i%2)*2.-1.); U(h,cone(p-vec3(s.x*.50,.09,s.y*.30),.10,.035,.06,.01),4); }
  for(int i=0;i<3;i++){ float o=i==0?.46*hill():0.; vec3 d=q-vec3(0.,.42-.42*float(i),.02+o); U(h,max(box(d,vec3(.53,.165,.39),.02),-box(d-vec3(0.,.10,0.),vec3(.49,.18,.34),.01)),i==0?2:i==1?5:6); U(h,length(d-vec3(0.,0.,.43))-.055,3);
    if(i==0) for(int j=0;j<3;j++) U(h,box(d-vec3(-.05+.08*float(j),.10,-.16+.16*float(j)),vec3(.36,.17,.012),.008),7+j); }
  return h; }
Mat mat(int m,vec3 p){ if(m==1) return clay(hex(0xf4e6d2)); if(m==2) return gloss(hex(0xff6b81)); if(m==5) return gloss(hex(0xffb81c)); if(m==6) return gloss(hex(0x3aa6a0)); if(m==3) return brass(); if(m==4) return clay(hex(0xa8703f)); if(m==7) return clay(hex(0xffffff)); if(m==8) return clay(hex(0x9fd0ff)); return clay(hex(0xffe08a)); }` },

  // An easel with a picture on it.
  easel: { yaw: 0.35, middle: 0.92, span: 1.16, large: true, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); vec3 q=p; q.y-=0.; float w=.05*ring(2.);
  U(h,cap(q,vec3(-.62,.04,.22),vec3(-.10,1.72,-.06),.04),1); U(h,cap(q,vec3(.62,.04,.22),vec3(.10,1.72,-.06),.04),1); U(h,cap(q,vec3(0.,.04,-.52),vec3(0.,1.60,-.08),.04),1); U(h,box(q-vec3(0.,.52,.18),vec3(.62,.035,.10),.02),1);
  vec3 b=q-vec3(0.,1.02+.10*hill(),.17); b.yz*=rot(-.16); b.xy*=rot(w); U(h,box(b,vec3(.60,.46,.035),.02),2); U(h,box(b-vec3(0.,0.,.03),vec3(.54,.40,.012),.006),3); return h; }
Mat mat(int m,vec3 p){ if(m==1) return clay(hex(0xc98a52)); if(m==2) return clay(hex(0xffffff)); vec2 q=vec2(p.x,p.y-1.02-.10*hill());
  vec3 c=mix(hex(0xffd9a8),hex(0x9fd8f0),smoothstep(-.15,.35,q.y)); c=mix(c,hex(0xff6b5c),smoothstep(.115,.105,length(q-vec2(.20,.14)))); c=mix(c,hex(0x4aa37a),smoothstep(.01,-.01,q.y+.10-.09*sin(q.x*6.+.6))); c=mix(c,hex(0x2b7f8c),smoothstep(.01,-.01,q.y+.22-.05*sin(q.x*8.))); return clay(c); }` },

  // A signpost whose arms swing.
  signpost: { yaw: 0.25, middle: 0.92, span: 1.16, large: true, glsl: `
void arm(inout Hit h,vec3 q,float s,int m){ q.x*=s; float d=max(abs(q.y)-.17,max(-q.x-.30,(q.x-.56)*.76+abs(q.y)*.65)); U(h,slab(d,q.z-.10,.045,.025),m); }
Hit map(vec3 p){ Hit h=Hit(9.,0); U(h,cyl(p-vec3(0.,.92,0.),.88,.06,.02),1); U(h,length(p-vec3(0.,1.84,0.))-.095,4); U(h,cyl(p-vec3(0.,.05,0.),.05,.34,.03),5);
  vec3 a=p-vec3(0.,1.46,0.); a.xz*=rot(.55*ring(1.5)); arm(h,a,1.,2); vec3 b=p-vec3(0.,1.04,0.); b.xz*=rot(-.55*ring(1.5)); arm(h,b,-1.,3); return h; }
Mat mat(int m,vec3 p){ if(m==1) return clay(hex(0xf4ead9)); if(m==2) return gloss(hex(0xff385c)); if(m==3) return gloss(hex(0x2f7f86)); if(m==4) return brass(); return clay(hex(0xbfb4a6)); }` },

  // A small radio that bounces to what's on.
  radio: { yaw: 0.42, middle: 0.72, span: 1.06, large: true, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); float b=abs(sin(3.*PI*T))*(1.-T*.6)*.12*step(T,.999); p.y-=b; p.xy*=rot(.05*ring(3.)); vec3 q=p-vec3(0.,.56,0.); U(h,box(q,vec3(.80,.46,.27),.15),1);
  float sp=length(q.xy-vec2(-.33,-.02))-.29; U(h,slab(sp,q.z-.27,.025,.02),2); if(sp<.05){ vec2 g=mod(q.xy-vec2(-.33,-.02)+.045,.09)-.045; if(length(q.xy-vec2(-.33,-.02))<.24) h.d=max(h.d,-max(length(g)-.026,.27-q.z)); }
  U(h,box(q-vec3(.38,.17,.27),vec3(.27,.10,.022),.03),3); U(h,box(q-vec3(.30+.16*hill(),.17,.29),vec3(.012,.075,.012),.006),5);
  for(int i=0;i<2;i++) U(h,cyl((q-vec3(.25+.27*float(i),-.16,.30)).xzy,.05,.095,.025),4);
  vec3 g=q-vec3(0.,.44,0.); U(h,max(length(vec2(length(g.xy*vec2(.62,1.))-.30,g.z))-.035,-g.y)*.7,4); U(h,cap(q,vec3(.62,.42,-.12),vec3(.86,1.06,-.12),.016),6); U(h,length(q-vec3(.86,1.06,-.12))-.034,6); return h; }
Mat mat(int m,vec3 p){ if(m==1) return gloss(hex(0x46a9a0)); if(m==2) return clay(hex(0xf7eedd)); if(m==3) return Mat(hex(0xfff3d6),.4,0.,.22); if(m==4) return gloss(hex(0xf7eedd)); if(m==5) return clay(hex(0xff385c)); return steel(); }` },

  // A paint roller at work.
  roller: { yaw: 0.30, middle: 0.86, span: 1.14, large: true, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); p.y-=.26*sin(2.*PI*T)*(1.-T)+.0; p-=vec3(0.,.95,0.); p.xy*=rot(-.30); vec3 r=p-vec3(0.,.46,0.); U(h,cyl(r.yxz,.60,.215,.05),1); U(h,cyl(r.yxz,.625,.09,.02),3);
  float w=.026; U(h,cap(p,vec3(.60,.46,0.),vec3(.76,.46,0.),w),3); U(h,cap(p,vec3(.76,.46,0.),vec3(.76,.12,0.),w),3); U(h,cap(p,vec3(.76,.12,0.),vec3(0.,.02,0.),w),3); U(h,cap(p,vec3(0.,.02,0.),vec3(0.,-.18,0.),w),3);
  U(h,cone(p-vec3(0.,-.52,0.),.36,.12,.085,.05),2); return h; }
Mat mat(int m,vec3 p){ if(m==1) return gloss(hex(0xff385c)); if(m==2) return gloss(hex(0xffb81c)); return steel(); }` },

  // A key that turns.
  key: { yaw: 0.0, middle: 0.88, span: 1.02, large: true, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); p-=vec3(0.,.90+.06*hill(),0.); p.xy*=rot(-.62); p.xz*=rot(.50+2.*PI*smoothstep(0.,1.,T));
  float bow=max(slab(length(p.xy-vec2(0.,.48))-.36,p.z,.065,.04),-(length(p.xy-vec2(0.,.56))-.13)); float k=smin(bow,cyl(p-vec3(0.,-.30,0.),.54,.075,.03),.06);
  k=min(k,box(p-vec3(.15,-.70,0.),vec3(.13,.055,.045),.02)); k=min(k,box(p-vec3(.12,-.50,0.),vec3(.10,.055,.045),.02)); U(h,k,1); U(h,cyl(p-vec3(0.,.06,0.),.03,.115,.02),1); return h; }
Mat mat(int m,vec3 p){ return brass(); }` },

  // A kite that climbs on its string.
  kite: { yaw: 0.0, middle: 0.98, span: 1.06, large: true, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); float j=hill(); vec3 q=p-vec3(.10+.10*ring(1.),1.18+.22*j,0.); q.xy*=rot(-.20+.22*ring(1.5)); q.xz*=rot(.42); q.yz*=rot(-.16);
  float d=q.y>0.? dot(vec2(abs(q.x),q.y)-vec2(0.,.62),vec2(.72,.69)) : dot(vec2(abs(q.x),q.y)-vec2(0.,-.94),vec2(.845,-.535)); vec3 b=q; b.z+=.30*abs(q.x)*abs(q.x)+.05*q.y*q.y; U(h,slab(d+.02,b.z,.05,.035)*.85,1);
  U(h,cap(b,vec3(0.,.58,.055),vec3(0.,-.88,.055),.018),2); U(h,cap(b,vec3(-.52,.03,.06),vec3(.52,.03,.06),.018),2);
  float y=clamp((-.92-q.y)/.72,0.,1.); vec3 s=q-vec3(.10*sin(y*7.+6.*T)*y,-.92-.72*y,0.); U(h,length(s)-.016,3);
  for(int i=0;i<3;i++){ float f=.28+.30*float(i); vec3 t=q-vec3(.10*sin(f*7.+6.*T)*f,-.92-.72*f,.0); t.xy*=rot(.4*sin(f*9.+6.*T)); U(h,min(ell(t-vec3(.075,0.,0.),vec3(.085,.055,.03)),ell(t+vec3(.075,0.,0.),vec3(.085,.055,.03)))*.8,4+i); }
  return h; }
Mat mat(int m,vec3 p){ if(m==1){ float j=hill(); vec3 q=p-vec3(.10+.10*ring(1.),1.18+.22*j,0.); q.xy*=rot(-.20+.22*ring(1.5)); q.xz*=rot(.42); return gloss(q.x*q.y>0.?hex(0xff385c):hex(0xffb81c)); } if(m==2) return clay(hex(0xf4e6d2)); if(m==3) return clay(hex(0xcabfb2)); if(m==4) return gloss(hex(0x2f9fd0)); if(m==5) return gloss(hex(0xffb81c)); return gloss(hex(0xff385c)); }` },

  // A beach ball: it bounces, turning.
  ball: { yaw: 0.0, middle: 0.80, span: 1.00, large: true, glsl: `
vec3 at(vec3 p){ float b=abs(sin(2.*PI*T))*(T<.5?1.:.42); p.y-=.74+.42*b; p.xy*=rot(-.42); p.xz*=rot(.2+2.*PI*2./6.*smoothstep(0.,1.,T)*3.); return p; }
Hit map(vec3 p){ Hit h=Hit(9.,0); vec3 q=at(p); U(h,length(q)-.74,1); U(h,cyl(q-vec3(0.,.735,0.),.02,.14,.012),2); return h; }
Mat mat(int m,vec3 p){ if(m==2) return gloss(hex(0xffffff)); vec3 q=at(p); float a=floor(mod(atan(q.z,q.x)/PI*3.+6.,6.)); return gloss(a==0.?hex(0xff385c):a==1.?hex(0xffffff):a==2.?hex(0xffc21c):a==3.?hex(0xffffff):a==4.?hex(0x2f9fd0):hex(0xffffff)); }` },

  // A tent: its flap opens on a lit inside.
  tent: { yaw: 0.50, middle: 0.70, span: 1.18, large: true, glsl: `
float roof(vec2 q,float w,float t){ return max(dot(vec2(abs(q.x),q.y)-vec2(0.,t),normalize(vec2(t,w))),-q.y); }
Hit map(vec3 p){ Hit h=Hit(9.,0); float s=slab(roof(p.xy-vec2(0.,.04),.92,1.32)+.05*sin(PI*clamp(p.y/1.3,0.,1.)),p.z,.66,.03); float in2=slab(roof(p.xy-vec2(0.,.02),.84,1.20)+.05*sin(PI*clamp(p.y/1.3,0.,1.)),p.z-.10,.70,.01);
  float mouth=slab(roof(p.xy-vec2(0.,.02),.44,1.02),p.z-.60,.20,.005); U(h,max(s,-in2),1); vec3 q=p; float sheet=max(slab(roof(p.xy-vec2(0.,.04),.90,1.29),p.z-.63,.02,.01),-mouth); U(h,sheet,2);
  U(h,box(p-vec3(0.,.3,-.50),vec3(.52,.3,.02),.01),3); U(h,box(p-vec3(0.,.025,0.),vec3(.96,.025,.74),.02),4);
  float a=.35+1.15*hill(); for(int i=0;i<2;i++){ float k=float(i)*2.-1.; vec3 f=p-vec3(k*.40,.05,.655); f.x*=-k; f.xz*=rot(-a*.95); f.x-=.0; float d=max(roof(vec2(f.x-.40,f.y),.40,.96),f.x-.40); U(h,slab(d,f.z,.018,.012)*.8,5); }
  U(h,cyl(p-vec3(0.,1.40,.60),.10,.022,.01),6); U(h,length(p-vec3(0.,1.52,.60))-.045,6); return h; }
Mat mat(int m,vec3 p){ if(m==1) return clay(hex(0xf2a03d)); if(m==2) return clay(hex(0xfff1dc)); if(m==3) return Mat(vec3(1.,.66,.28),.6,0.,.75); if(m==4) return clay(hex(0x4f8f6b)); if(m==5) return clay(hex(0xe8603c)); return brass(); }` },

  // A heart that beats.
  heart: { yaw: 0.35, middle: 0.80, span: 1.0, glsl: `
float heart2(vec2 q){ q.x=abs(q.x); if(q.y+q.x>1.) return length(q-vec2(.25,.75))-.35355; vec2 a=q-vec2(0.,1.), b=q-.5*max(q.x+q.y,0.); return sqrt(min(dot(a,a),dot(b,b)))*sign(q.x-q.y); }
Hit map(vec3 p){ Hit h=Hit(9.,0); float k=1.+.11*sin(4.*PI*T)*(1.-T)*step(T,.999); vec3 q=(p-vec3(0.,.80,0.))/k; float s=1.42; float d=heart2(q.xy/s+vec2(0.,.56))*s;
  vec2 w=vec2(d+.30,abs(q.z)-.03); float o=min(max(w.x,w.y),0.)+length(max(w,0.))-.30; U(h,o*.8*k,1); return h; }
Mat mat(int m,vec3 p){ return Mat(hex(0xff2f56),.16,0.,0.); }` },

  // A star that turns once.
  star: { yaw: 0.0, middle: 0.86, span: 0.98, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); vec3 q=p-vec3(0.,.86+.10*hill(),0.); q.xy*=rot(.12); q.xz*=rot(.42+2.*PI*smoothstep(0.,1.,T)); float a=mod(atan(q.x,q.y)+PI/5.,2.*PI/5.)-PI/5.; vec2 s=length(q.xy)*vec2(cos(a),abs(sin(a)));
  vec2 A=vec2(.74,0.), B=.44*vec2(cos(PI/5.),sin(PI/5.)), n=normalize(vec2(B.y-A.y,A.x-B.x)); float d=dot(s-A,n); float t=length(q.xy); vec2 w=vec2(d,abs(q.z)-.20*(1.-.75*smoothstep(0.,.8,t))); U(h,smax(w.x,w.y,.14)*.8-.05,1); return h; }
Mat mat(int m,vec3 p){ return Mat(hex(0xffbe1a),.2,0.,0.); }` },

  // A compass: its needle looks round.
  compass: { yaw: 0.35, middle: 0.80, span: 1.06, large: true, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); vec3 q=p-vec3(0.,.80,0.); q.yz*=rot(-.12); vec3 c=q.xzy; U(h,max(cyl(c,.14,.72,.06),-cyl(c-vec3(0.,.12,0.),.08,.60,.01)),1); U(h,cyl(c-vec3(0.,.03,0.),.02,.61,.005),2);
  U(h,max(length(vec2(length(q.xy-vec2(0.,.84))-.12,q.z))-.035,-1.),1); U(h,box(q-vec3(0.,.73,0.),vec3(.07,.05,.05),.02),1);
  for(int i=0;i<4;i++){ vec3 t=c; t.xz*=rot(float(i)*PI/2.); U(h,box(t-vec3(0.,.055,.50),vec3(.022,.01,.065),.005),5); }
  vec3 n=c-vec3(0.,.085,0.); n.xz*=rot(.55+1.9*ring(1.5)); float w=abs(n.x)*.965+abs(n.z)*.26-.115; float nd=max(w,abs(n.y)-.022)*.9; U(h,nd,n.z>0.?4:3); U(h,cyl(n,.045,.05,.01),1); return h; }
Mat mat(int m,vec3 p){ if(m==1) return brass(); if(m==2) return gloss(hex(0xfffaf0)); if(m==3) return gloss(hex(0xff385c)); if(m==4) return gloss(hex(0x2b3a55)); return clay(hex(0x2b3a55)); }` },

  // A cog that turns by a few teeth.
  cog: { yaw: 0.45, middle: 0.82, span: 1.02, large: true, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); vec3 q=p-vec3(0.,.80,0.); q.xy*=rot(2.*PI*3./8.*smoothstep(0.,1.,T)); float a=mod(atan(q.x,q.y)+PI/8.,PI/4.)-PI/8.; vec2 s=length(q.xy)*vec2(sin(a),cos(a)); float d=smin(length(q.xy)-.56,box2(s-vec2(0.,.62),vec2(.135,.16),.05),.06); d=max(d,-(length(q.xy)-.24)); U(h,slab(d,q.z,.17,.055)*.9,1);
  U(h,max(slab(length(q.xy)-.40,q.z,.20,.03),-(length(q.xy)-.24)),2); return h; }
Mat mat(int m,vec3 p){ if(m==1) return gloss(hex(0x7f8ea3)); return gloss(hex(0xffb81c)); }` },

  // A laptop: it shuts and opens.
  laptop: { yaw: 0.42, middle: 0.62, span: 1.06, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); p.y-=.04; U(h,box(p-vec3(0.,.045,.10),vec3(.86,.05,.56),.04),1); U(h,box(p-vec3(0.,.085,.0),vec3(.72,.018,.26),.02),2); U(h,box(p-vec3(0.,.09,.44),vec3(.22,.012,.12),.01),4);
  vec3 q=p-vec3(0.,.10,-.44); q.yz*=rot(-.30+1.55*hill()); q.y-=.52; U(h,box(q,vec3(.86,.54,.035),.035),1); U(h,box(q-vec3(0.,0.,.030),vec3(.78,.46,.012),.03),3); return h; }
Mat mat(int m,vec3 p){ if(m==1) return Mat(vec3(.74,.76,.80),.34,.55,0.); if(m==2) return clay(hex(0x2b2b30)); if(m==4) return clay(hex(0xb9bec8)); return Mat(mix(hex(0x2f6fe0),hex(0xff5f8a),clamp(p.x*.7+p.y*.4,0.,1.)),.25,0.,.42); }` },

  // A bell that rings.
  bell: { yaw: 0.2, middle: 0.86, span: 1.04, glsl: `
Hit map(vec3 p){ Hit h=Hit(9.,0); p.y-=1.66; p.xy*=rot(.42*ring(2.)); p.y+=1.66; float y=p.y; float r=.17+.32*smoothstep(1.42,.95,y)+.24*smoothstep(.72,.22,y); vec3 q=p; float d=max(length(q.xz)-r,max(y-1.42,.24-y)); d=smax(length(q.xz)-r,abs(y-.83)-.59,.10)*.72; U(h,d,1); U(h,tor(p-vec3(0.,.27,0.),.72,.05),1);
  U(h,length(p-vec3(.10*ring(2.),.17,0.))-.13,2); vec3 g=p-vec3(0.,1.52,0.); U(h,length(vec2(length(g.xy)-.12,g.z))-.04,2); return h; }
Mat mat(int m,vec3 p){ if(m==1) return brass(); return gloss(hex(0xff385c)); }` },
};
