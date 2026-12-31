// The sky far behind a single thing: thousands of faint stars, a band of the Milky Way and the dust in front of it.
// Drawn once for each sky and kept, so it can be as rich as it likes. P.x: how strong. P.y: which way the band runs. P.z: how far off the middle.
export const BEHIND = `
vec3 star(float t){return t<.30?vec3(.62,.76,1.):t<.62?vec3(.92,.95,1.):t<.86?vec3(1.,.86,.66):vec3(1.,.66,.42);}
void main(){vec2 p=(gl_FragCoord.xy-.5*R)/R.y;vec2 q=rot(P.y)*p;q.y-=P.z;vec3 X=vec3(q*.55,.37);
float w=fb(X*.8,5),w2=fb(X*2.1+vec3(w*.35,0.,.4),5),y=q.y+.16*w;
float band=exp(-y*y*11.),wide=exp(-y*y*2.6);
float d=fb(vec3(q*vec2(.8,1.25)+w*.12,.71)*1.15,7),d2=1.-abs(fb(vec3(q*vec2(1.3,1.9)+w2*.10,.19)*1.4,6))*2.6;
float dust=smoothstep(-.10,.95,d+.35*max(d2,0.)-.10+.45*exp(-y*y*60.))*wide;
float glow=(band*.85+wide*.30)*(.55+.75*w2+.35*w);glow=max(glow,0.);
vec3 c=mix(mix(vec3(.50,.60,.98),A,.30),vec3(1.,.80,.60),clamp(band*.9+.25*w,0.,1.))*glow*.036;
float veil=max(0.,fb(vec3(q*.7+4.,.9),6)+.05);c+=mix(A,vec3(.7,.75,1.),.35)*veil*veil*.026*(.3+wide);
c*=exp(-dust*vec3(1.7,2.1,2.6));
float px=1./R.y;for(int l=0;l<6;l++){float n=26.*exp2(float(l)*.72);if(n*px*2.6>1.)break;vec2 g=rot(float(l)*1.31+.4)*p*n+float(l)*17.3+S.xy*50.,i=floor(g);
for(int k=0;k<4;k++){vec2 j=i+vec2(k&1,k>>1)-step(fract(g),vec2(.5));vec4 h=h4(j+float(l)*61.);float want=(.16+.95*glow)*(1.-.75*min(dust,1.));if(h.w>want)continue;
vec2 e=(g-j-.15-.7*h.xy)/n/px;float m=pow(h.z,14.),s=.60+.85*m;c+=star(fract(h.w*37.7))*exp(-dot(e,e)/(s*s))*(.012+.11*pow(h.z,5.)+1.5*m)/(1.+float(l)*.16);}}
o=vec4(c*P.x,1.);}`;
