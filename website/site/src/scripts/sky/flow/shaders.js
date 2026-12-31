// 1. Which way things drift, for a block of places. Near a river they go along it, further off they fall in; the nearest river decides.
export const BLOCK = `uniform sampler2D I;uniform float z,size;out vec4 o;
void main(){vec3 x=(vec3(floor(gl_FragCoord.xy),z)/(size-1.)-.5)*3.;vec3 v=vec3(0.);float sum=0.,which=0.,end=9.;int n=textureSize(I,0).y;
for(int i=0;i<n;i++){vec4 a=texelFetch(I,ivec2(0,i),0),b=texelFetch(I,ivec2(1,i),0);vec3 e=b.xyz-a.xyz;float l=length(e),t=clamp(dot(x-a.xyz,e)/(l*l),0.,1.);vec3 q=a.xyz+e*t-x;float d=length(q)+1e-4,k=a.w/pow(d*d+.004,1.75);
v+=k*(e/l*(.30+.9*a.w/(a.w+d*.55))+q/d*smoothstep(a.w*.9,a.w*4.2,d)*.95);sum+=k;which+=k*b.w;}
which/=sum;float stop=min(length(x-vec3(.22,-.02,0.)),length(x-vec3(-.74,.20,-.12)));o=vec4(normalize(v)*smoothstep(.05,.34,stop),which);}`;
// 2. Every point of a thread becomes where the point before it drifts to.
export const MOVE = `precision highp sampler3D;
uniform sampler2D I;uniform sampler3D F;uniform float links,time,first;uniform vec4 hand,hit[4];out vec4 o;
uint H(uint x){x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;x^=x>>16;return x;}uint st;float R(){st=H(st+0x9e3779b9u);return float(st>>8)/16777216.;}
void main(){ivec2 g=ivec2(gl_FragCoord.xy);int L=int(links),j=g.x%L;st=H(uint(g.y*64+g.x/L)*7u+11u);
float a=R()*6.2831853,c=R()*2.-1.,r=1.34*pow(R(),.42),f=R()*6.28;vec3 e=vec3(sqrt(1.-c*c)*vec2(cos(a),sin(a)),c);vec3 at=e*r*vec3(1.12,.86,.80)+vec3(-.12,.04,0.);at+=.025*vec3(sin(time*.21+f),cos(time*.17+f*2.),sin(time*.19+f*3.));
if(j==0||first>0.){o=vec4(at,texture(F,at/3.+.5).w);return;}
vec4 p=texelFetch(I,g-ivec2(1,0),0);vec3 x=p.xyz;vec4 k=texture(F,x/3.+.5);vec3 v=k.xyz;
vec3 h=hand.xyz-x;float d2=dot(h,h);v+=h/(sqrt(d2)+.05)*hand.w*1.35*exp(-d2*9.)*min(1.,length(k.xyz)*2.);
v+=.16*length(k.xyz)*vec3(sin(x.y*5.+time*.31+x.z*3.),sin(x.z*5.+time*.27+x.x*3.),sin(x.x*5.+time*.23+x.y*3.));
for(int i=0;i<4;i++)if(hit[i].w>0.){vec3 q=x-hit[i].xyz;float l=length(q)+1e-3,s=(l-hit[i].w*.62)/.13;v+=q/l*2.3*exp(-s*s)*exp(-hit[i].w*.8);}
o=vec4(x+v*.0245,k.w);}`;
const CAM = `uniform sampler2D T;uniform float links,side,time,open;uniform vec4 cam,hand,hit[4];uniform vec2 centre,size;uniform vec4 hues[8];
uint H(uint x){x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;x^=x>>16;return x;}float rnd(int i,int k){return float(H(uint(i)*13u+uint(k)*7919u)>>8)/16777216.;}
vec4 at(int i,int j){int s=int(side);return texelFetch(T,ivec2((i%s)*int(links)+j,i/s),0);}
vec3 see(vec3 p){float c=cos(cam.x),s=sin(cam.x);p.xz=vec2(p.x*c-p.z*s,p.x*s+p.z*c);c=cos(cam.y);s=sin(cam.y);p.yz=vec2(p.y*c-p.z*s,p.y*s+p.z*c);float w=cam.z-p.z;return vec3(p.xy*cam.w/max(w,.2)+centre,w);}
vec3 hue(float which,float r,float n){vec3 far=mix(hues[0],hues[1],which).rgb,mid=mix(hues[2],hues[3],which).rgb,core=mix(hues[4],hues[5],which).rgb;far=mix(far,mix(hues[6],hues[7],which).rgb,n);return mix(core,mix(mid,far,smoothstep(.16,.85,r)),smoothstep(.0,.42,r));}
float lamp(vec3 p){vec3 e=p-hand.xyz;float s=1.5*hand.w*exp(-dot(e,e)*11.);for(int i=0;i<4;i++)if(hit[i].w>0.){float q=(length(p-hit[i].xyz)-hit[i].w*.62)/.075;s+=11.*exp(-q*q)*exp(-hit[i].w*.7);}return s;}
float root(vec3 p,float which){return length(p-mix(vec3(.22,-.02,0.),vec3(-.74,.20,-.12),which));}
`;
export const BACK = `uniform sampler2D I;uniform vec2 size,centre;uniform float open,zoom;uniform vec4 hues[8];out vec4 o;void main(){vec2 p=(gl_FragCoord.xy*2.-size)/size.y-centre;p/=max(zoom,.3);float a=exp(-dot(p-vec2(.2,0.),p-vec2(.2,0.))*.9),b=exp(-dot(p+vec2(1.1,-.3),p+vec2(1.1,-.3))*1.4);o=vec4(vec3(.0022,.0030,.0068)+open*(hues[0].rgb*.035*a+hues[1].rgb*.024*b),1.);
// thousands of threads on one spot would only be white: hold the brightest back, so you still see them
vec3 c=texelFetch(I,ivec2(gl_FragCoord.xy),0).rgb;o.rgb+=c*1.25/(1.+.62*max(c.r,max(c.g,c.b)));}`;
// 3. A thread: a soft ribbon a pixel or two wide, wider and fainter when it's out of focus.
export const LINE = [CAM + `out vec3 c;out float e;flat out float w_;
void main(){int L=int(links),j=gl_VertexID/2,i=gl_InstanceID;float up=float(gl_VertexID&1)*2.-1.,s=float(j)/(links-1.);vec4 p=at(i,j),a=at(i,max(j-1,0)),b=at(i,min(j+1,L-1));float which=smoothstep(.3,.7,at(i,L-1).w);
vec3 q=see(p.xyz),A=see(a.xyz),B=see(b.xyz);vec2 t=B.xy-A.xy;float l=length(t);t=l>1e-6?t/l:vec2(1.,0.);
float px=size.y*.5,off=abs(q.z-cam.z+.05),w=(.85+.5*rnd(i,3))*size.y/1300.*(cam.z/q.z)*(1.+5.5*off*off);float half_=w+1.;q.xy+=vec2(-t.y,t.x)*up*half_/px;e=up*half_;w_=w;
float r=root(p.xyz,which),n=rnd(i,5),glow=smoothstep(0.,.22,s)*(.22+.78*smoothstep(.05,.45,r));glow*=smoothstep(s-.10,s+.02,open*1.15);
float run=fract(s*1.3-time*(.05+.05*n)+rnd(i,7)),bead=exp(-pow((run-.5)/.055,2.));glow*=.42+.9*n*n+1.7*bead;glow*=1.+lamp(p.xyz);
c=hue(which,r,rnd(i,9))*glow*.20/(.6+.4*w)*smoothstep(.35,1.1,q.z)*mix(1.25,.42,smoothstep(2.4,4.3,q.z));gl_Position=vec4(q.x*size.y/size.x,q.y,0.,1.);}`,
`in vec3 c;in float e;flat in float w_;out vec4 o;void main(){float d=abs(e)/max(w_,.5);o=vec4(c*exp(-d*d*1.6),0.);}`];
// 4. The galaxies: points of light carried along the threads, and some that only watch from far behind.
export const DOT = [CAM + `out vec3 c;out float s;void main(){int n=textureSize(T,0).y*int(side),i=gl_VertexID%n;float f=fract(rnd(gl_VertexID,21)+time*(.010+.014*rnd(gl_VertexID,22)))*(links-1.);int j=int(f);vec4 a=at(i,j),b=at(i,min(j+1,int(links)-1));vec3 p=mix(a.xyz,b.xyz,fract(f));float which=smoothstep(.3,.7,at(i,int(links)-1).w),m=pow(rnd(gl_VertexID,23),14.);
vec3 q=see(p);s=size.y/1000.*(1.+4.2*m)*cam.z/q.z;gl_PointSize=s*1.7+3.;float r=root(p,which),t=f/(links-1.);c=mix(hue(which,r,0.),vec3(1.),.55)*(.10+2.6*m)*smoothstep(0.,.08,t)*smoothstep(1.,.9,t)*smoothstep(t-.1,t+.02,open*1.15)*(1.+.8*lamp(p))*smoothstep(.02,.12,r)*smoothstep(.35,1.1,q.z);gl_Position=vec4(q.x*size.y/size.x,q.y,0.,1.);}`,
`in vec3 c;in float s;out vec4 o;void main(){float r=length(gl_PointCoord-.5),d=r*(s*1.7+3.)/(s*.5+.4);o=vec4(c*exp(-d*d*1.7)*smoothstep(.5,.40,r),0.);}`];
