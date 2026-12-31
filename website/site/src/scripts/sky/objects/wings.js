// A star's last breath: two wings of gas thrown out at a million kilometres an hour through a ring of dust.
// Walked through in depth. The walls of the wings are made of threads that all run back to the star.
export const WINGS = `float threads(vec3 X,int n){float s=0.,a=.62,w=1.;for(int i=0;i<n;i++){float v=max(0.,1.-abs(tx(X).r*2.-1.)*2.2);v*=v;s+=a*v*w;w=clamp(v*1.9+.1,0.,1.);X=X.yzx*2.07+.31;a*=.6;}return s;}
vec4 scene(vec2 p){vec2 p0=p;float I=1.-pow(1.-Pl.x,4.);p=shove(p,.4,.07,.04);{vec2 e=p-Ms.xy;p+=e*.30*exp(-dot(e,e)*34.)*Ms.z;}p/=mix(.04,1.,I);
if(length(p)>.86)return vec4(0.,0.,0.,1.);vec3 col=vec3(0.),thr=vec3(1.);const int ST=34;float dt=1.24/float(ST),t=-.62+dt*dith();mat2 tip=rot(.30+Pl.w+M.y*.2),go=rot(Pl.y+M.x*.3);float br=1.+.010*sin(T*.35);
for(int i=0;i<ST;i++,t+=dt){vec3 X=vec3(p,t);X.yz=tip*X.yz;X.xz=go*X.xz;X/=br;float r=length(X)+1e-3,y=abs(X.y),a=length(X.xz)+1e-4;vec3 u=X/r;float sg=sign(X.y);
if(y>.80||(r>.2&&a>(.020+.44*pow(y,.66))*1.36+.034+.28*y))continue;float w=fb(vec3(X.xz*.7,X.y*.55+sg*.7),3),hh=(.020+.44*pow(y,.66))*(1.+.34*w);float out1=(a-hh)/(.010+.085*y);if(out1>3.2&&r>.2)continue;
float far=smoothstep(.60,.30,y+.16*w+.10*u.x*sg);float wall=exp(-sq(out1)*(out1>0.?1.1:.35)),in1=smoothstep(.4,-1.2,out1);
vec3 L0=vec3(u.x*1.25,sg*.8+log(r+.03)*.20,u.z*1.25)+w*.10;float f=0.,g=0.,k=0.;if(wall+in1>.012&&far>.004&&y>.010){f=threads(L0+T*.0012,5);g=threads(X*2.1+vec3(w*.35,0.,T*.002),4);k=tx(X*7.3).g;}
float d=wall*(.05+2.6*f*f*(.35+1.1*g))+in1*(.02+.55*pow(g,2.2)*(.3+f))*.75;d*=far*smoothstep(.012,.06,y);
float hot=exp(-r*5.2);vec3 c=mix(A,C,smoothstep(.55,.12,y+.10*w)*.75+.35*f);c=mix(c,vec3(1.,.90,.78),clamp(f*g*1.5,0.,.55));c=mix(c,B,clamp(hot*1.5+.35*in1*(1.-wall),0.,.92));
col+=thr*c*d*dt*(3.1+13.*hot);col+=thr*mix(A,C,.5)*pow(k,8.)*wall*far*dt*7.;col+=thr*B*exp(-r*r*16.)*dt*.20;
float ring=exp(-sq((a-.075-.02*w)/.030)-sq(X.y/(.016+.10*a)))*(.5+1.2*tx(X*5.).r);thr*=exp(-(ring*vec3(9.,13.,18.)+wall*f*far*vec3(.5,.8,1.1))*dt*2.6);}
col*=mix(3.2,1.,I);float r=length(p0);col+=B*(exp(-r*r*9e4)*5.+exp(-r*24.)*.30)*thr;col*=1.+1.1*wave(p0,.4,.05);return vec4(col*1.25,min(1.,dot(thr,vec3(.333)))*exp(-dot(col,vec3(1.1))));}`;
