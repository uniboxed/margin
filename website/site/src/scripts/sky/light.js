// Light every simulation shares: stars behind, glow round bright parts, and film.
export const STARS = `
uniform float one,px;
float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
// Stars are points, so bending makes them brighter or fainter but never smears them.
vec3 stars(vec3 d,vec3 dx,vec3 dy,float n,float amt){vec3 a=abs(d),f=a.x>a.y&&a.x>a.z?vec3(d.yz,d.x):a.y>a.z?vec3(d.zx,d.y):vec3(d.xy,d.z);
vec3 q=a.x>a.y&&a.x>a.z?d.xyz:a.y>a.z?d.yzx:d.zxy;float face=(a.x>a.y&&a.x>a.z?0.:a.y>a.z?2.:4.)+(q.x>0.?1.:0.);
vec2 uv=q.yz/abs(q.x)*n,ce=floor(uv);vec3 sum=vec3(0);
for(int j=0;j<4;j++){vec2 c2=ce+vec2(j&1,j>>1)-step(.5,1.-(uv-ce));float h=hash(vec3(c2,face*7.+n));if(h>amt)continue;
vec2 sp=c2+.15+.7*vec2(hash(vec3(c2,face+31.)),hash(vec3(c2,face+57.)));vec3 s=vec3(sign(q.x),sp/n);s=normalize(face<2.?s:face<4.?s.zxy:s.yzx);
vec3 e=s-d;float aa=dot(dx,dx),bb=dot(dx,dy),cc=dot(dy,dy),D=aa*cc-bb*bb;if(D<1e-22)continue;vec2 k=vec2(dot(e,dx),dot(e,dy));vec2 w=vec2(k.x*cc-k.y*bb,k.y*aa-k.x*bb)/D;
float m=hash(vec3(c2,face+83.));sum+=mix(vec3(1.,.78,.6),vec3(.72,.84,1.),hash(vec3(c2,face+11.)))*exp(-dot(w,w)*1.1/(px*px))*(.05+1.5*pow(m,9.))*min(one*one/sqrt(D),5.);}return sum;}
`;
// Reads the full picture (level 0): its smaller copies are only refreshed for the drawn styles.
export const DOWN = `out vec4 o;uniform sampler2D I;uniform float first;void main(){vec2 s=1./vec2(textureSize(I,0)),u=gl_FragCoord.xy*s*2.;vec3 c=textureLod(I,u,0.).rgb*4.;
c+=textureLod(I,u+s,0.).rgb+textureLod(I,u-s,0.).rgb+textureLod(I,u+vec2(s.x,-s.y),0.).rgb+textureLod(I,u+vec2(-s.x,s.y),0.).rgb;c/=8.;if(first>0.)c*=smoothstep(.0,1.6,max(c.r,max(c.g,c.b)));o=vec4(c,1);}`;
export const UP = `out vec4 o;uniform sampler2D I,J;uniform vec2 size;uniform float mixin;void main(){vec2 u=gl_FragCoord.xy/size,s=.5/vec2(textureSize(I,0));vec3 c=vec3(0);
c+=texture(I,u+vec2(-2.*s.x,0)).rgb+texture(I,u+vec2(2.*s.x,0)).rgb+texture(I,u+vec2(0,2.*s.y)).rgb+texture(I,u-vec2(0,2.*s.y)).rgb;
c+=2.*(texture(I,u+s).rgb+texture(I,u-s).rgb+texture(I,u+vec2(s.x,-s.y)).rgb+texture(I,u+vec2(-s.x,s.y)).rgb);o=vec4(c/12.*mixin+texture(J,u).rgb,1);}`;
export const FILM = `out vec4 o;uniform sampler2D I,G;uniform vec2 size;uniform float ev,asis,flip,fade;uniform vec4 tone[3];void main(){vec2 u=gl_FragCoord.xy/size;if(flip>0.)u.x=1.-u.x;
// fade: how much of its height the picture takes to come up out of what's behind its canvas, from the top edge on
float a=fade>0.?smoothstep(0.,fade,1.-u.y):1.;
// asis: light measured from a telescope picture, so only tone may change it: which colour stands for which kind of light
if(asis>0.){vec3 c=texture(I,u).rgb+texture(G,u).rgb*.05;c=max(vec3(dot(c,tone[0].rgb),dot(c,tone[1].rgb),dot(c,tone[2].rgb)),0.);c=min(mix(12.92*c,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c)),1.);o=vec4(c+(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.,1)*a;return;}
vec3 c=(texture(I,u).rgb+texture(G,u).rgb*.16)*ev;
c=mat3(.5972,.076,.0284,.3546,.9083,.1338,.0482,.0157,.8378)*c;c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.432951)+.238081);c=mat3(1.6048,-.1021,-.0033,-.5311,1.1081,-.0728,-.0737,-.0060,1.0760)*c;
c=pow(clamp(c,0.,1.),vec3(1./2.2));float d=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));o=vec4(c+(d-.5)/255.,1)*a;}`;
// One sky becomes the next, and no one sees it happen: nothing moves, nothing slides over anything. What is lit in the old sky falls into its own night,
// from its dark side on; only then does the new light come up in its place. In the dark between them the stars simply change, a few here, a few there. t: 0 to 1.
export const DUSK = `out vec4 o;uniform sampler2D A,B;uniform vec2 R,mid,way;uniform float t,seed,reach;
float h(vec2 p){p=fract(p*vec2(.1031,.1030)+seed*.13);p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*7.13);}
float n(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float lum(vec3 c){return dot(c,vec3(.3,.59,.11));}
void main(){vec2 u=gl_FragCoord.xy/R,q=(u-.5)*vec2(R.x/R.y,1.),e=vec2(R.y/R.x,1.)*.028;vec3 a=textureLod(A,u,0.).rgb,b=textureLod(B,u,0.).rgb;if(t<=0.){o=vec4(a,1);return;}
float lit=0.;for(int i=0;i<8;i++){float w=float(i)*.7854;lit+=lum(textureLod(A,u+e*vec2(cos(w),sin(w))*(i%2==0?1.:.5),5.).rgb);}lit=smoothstep(.02,.2,lit/8.);
float c=n(q*2.3+seed)*.62+n(q*5.1-seed)*.27+n(q*11.+seed)*.11,s=mix(.5+.5*clamp(dot(q-mid,way)/(1.15*max(reach,.3)+.3),-1.,1.),c,.3);
float off=mix(c*.4,s*.32,lit),on=mix(c*.4,.2+s*.32,lit),wa=1.-smoothstep(off,off+mix(.6,.46,lit),t),wb=smoothstep(on,on+mix(.6,.48,lit),t);
o=vec4(a*wa+b*wb+(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.,1);}`;
