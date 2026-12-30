/** All GLSL. Shared blocks first, then one section per pass. */
const COMMON = `
uniform mat4 uVP; uniform vec3 uCam; uniform float uTime; uniform vec4 uWind; // xy direction, z strength, w rain
uniform vec3 uSunDir, uSunCol, uSkyTop, uSkyLow, uFogCol, uAmbUp, uAmbDn; uniform vec4 uFog; // density, height falloff, base height, inscatter
uniform float uNight, uExposure;
`
const NOISE = `
uniform sampler2D uNoise;
vec4 nz(vec2 p){return texture(uNoise,p);}
float tri(vec3 p,vec3 n,float s){vec3 w=abs(n);w/=w.x+w.y+w.z;return nz(p.zy*s).r*w.x+nz(p.xz*s).r*w.y+nz(p.xy*s).r*w.z;}
`
const FOG = `
vec3 fogged(vec3 c,vec3 wp){
  vec3 v=wp-uCam;float d=length(v);vec3 r=v/max(d,1e-4);
  float a=uFog.x*exp(-max(uCam.y-uFog.z,0.)*uFog.y),k=uFog.y*r.y*d;
  float o=a*d*(abs(k)>1e-3?(1.-exp(-k))/k:1.);
  float f=1.-exp(-min(o,8.)-pow(d*.00105,2.));
  float s=max(dot(r,uSunDir),0.);
  vec3 fc=mix(uFogCol,uSkyLow,clamp(r.y*3.,0.,1.)*.4)+uSunCol*uFog.w*(pow(s,6.)*.22+pow(s,32.)*.3);
  return mix(c,fc,clamp(f,0.,1.));
}`
const SHADOW = `
uniform sampler2DShadow uShadow; uniform mat4 uSM[2]; uniform float uShadowTex;
float shadow(vec3 wp,vec3 n,float nl){
  float d=distance(wp,uCam);
  if(d>150.)return 1.;
  int c=0;
  vec3 s=(uSM[0]*vec4(wp+n*.035*(1.6-nl),1.)).xyz*.5+.5;
  vec2 e=abs(s.xy-.5);
  if(max(e.x,e.y)>.485||s.z>1.){c=1;s=(uSM[1]*vec4(wp+n*.16*(1.6-nl),1.)).xyz*.5+.5;e=abs(s.xy-.5);if(max(e.x,e.y)>.495||s.z>1.)return 1.;}
  s.x=s.x*.5+float(c)*.5;
  float a=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))*6.283;
  vec2 r=vec2(cos(a),sin(a))*uShadowTex*(c==0?1.7:1.1);
  float o=0.;
  vec2 lo=vec2(float(c)*.5+uShadowTex,uShadowTex),hi=vec2(float(c)*.5+.5-uShadowTex,1.-uShadowTex);
  o+=texture(uShadow,vec3(clamp(s.xy,lo,hi),s.z));
  o+=texture(uShadow,vec3(clamp(s.xy+r*vec2(1.,.5),lo,hi),s.z));
  o+=texture(uShadow,vec3(clamp(s.xy+vec2(-r.y,r.x),lo,hi),s.z));
  o+=texture(uShadow,vec3(clamp(s.xy-r*vec2(1.,.6),lo,hi),s.z));
  o+=texture(uShadow,vec3(clamp(s.xy+vec2(r.y,-r.x)*1.3,lo,hi),s.z));
  o/=5.;
  return mix(o,1.,smoothstep(110.,150.,d));
}`
const LIGHTS = `
uniform vec4 uLP[12]; uniform vec3 uLC[12]; uniform int uLN;
vec3 points(vec3 wp,vec3 n,float wrap){
  vec3 o=vec3(0.);
  for(int i=0;i<uLN;i++){vec3 v=uLP[i].xyz-wp;float d=length(v),r=uLP[i].w;if(d<r){float a=1.-d/r;o+=uLC[i]*a*a*(max(dot(n,v/d),0.)*(1.-wrap)+wrap)/(.35+d*d*.08);}}
  return o;
}`
const WIND = `
vec3 sway(vec3 p,float w,float ph){
  float t=uTime*(1.1+uWind.z*.8);
  float g=sin(dot(p.xz,uWind.xy)*.09-t*1.1)*.5+.5;
  float a=(.25+g*uWind.z)*w;
  p.xz+=uWind.xy*a*.55+vec2(sin(t*2.1+ph+p.y*.6+p.x*.4),cos(t*1.7+ph*1.3+p.z*.5))*a*.16;
  p.y-=a*a*.1;
  return p;
}`
export const WORLD_VS = `
in vec3 aPos;in vec3 aNor;in vec4 aCol;in vec4 aExt;in vec2 aUv;
#ifdef SKIN
in vec4 aBone;in vec4 aWgt;uniform vec4 uBones[96];
#endif
#ifdef INST
in vec4 iA;in vec4 iB;in vec4 iC;uniform float uFar;
#else
uniform mat4 uModel;uniform vec4 uTint;
#endif
${COMMON}${WIND}
#ifdef DEPTH
uniform mat4 uLVP;
#endif
out vec3 vP,vN,vL;out vec4 vC;flat out vec4 vE;out vec2 vU;out float vFade;
void main(){
  vec3 p=aPos,n=aNor;vec4 col=aCol;vE=aExt;vU=aUv;vFade=1.;
#ifdef SKIN
  vec4 a=vec4(0.),b=vec4(0.),c=vec4(0.);
  for(int i=0;i<4;i++){int k=int(aBone[i])*3;float w=aWgt[i];a+=uBones[k]*w;b+=uBones[k+1]*w;c+=uBones[k+2]*w;}
  vec4 q=vec4(p,1.);p=vec3(dot(a,q),dot(b,q),dot(c,q));n=vec3(dot(a.xyz,n),dot(b.xyz,n),dot(c.xyz,n));
#endif
  vL=aPos;
#ifdef INST
  float s=iA.w,cy=cos(iB.x),sy=sin(iB.x);
  #ifdef GRASS
  float dc=distance(iA.xz,uCam.xz);vFade=1.-smoothstep(uFar*.6,uFar,dc);s*=vFade*smoothstep(.7,2.6,distance(iA.xyz+vec3(0.,.5,0.),uCam)); // blades shrink away from the lens
  #endif
  p*=vec3(s,s*iB.y,s);p=vec3(p.x*cy+p.z*sy,p.y,-p.x*sy+p.z*cy);n=vec3(n.x*cy+n.z*sy,n.y,-n.x*sy+n.z*cy);
  p+=iA.xyz;col.rgb*=iC.rgb;
  if(aExt.y>0.)p=sway(p,aExt.y/255.*s,iB.z);
#else
  p=(uModel*vec4(p,1.)).xyz;n=mat3(uModel)*n;col.rgb*=uTint.rgb;
  if(aExt.y>0.)p=sway(p,aExt.y/255.,p.x*.7+p.z);
#endif
  vP=p;vN=normalize(n);vC=vec4(col.rgb*col.rgb,col.a);
#ifdef DEPTH
  gl_Position=uLVP*vec4(p,1.);
#else
  gl_Position=uVP*vec4(p,1.);
#endif
}`
export const DEPTH_FS = `
in vec3 vP,vN,vL;in vec4 vC;flat in vec4 vE;in vec2 vU;in float vFade;uniform sampler2D uAtlas;
void main(){if(vE.x==8.&&texture(uAtlas,vU).a<.4)discard;}`

export const WORLD_FS = `
in vec3 vP,vN,vL;in vec4 vC;flat in vec4 vE;in vec2 vU;in float vFade;out vec4 o;
${COMMON}${NOISE}${FOG}${SHADOW}${LIGHTS}
uniform sampler2D uAtlas;uniform vec4 uGlow;uniform float uGhost;uniform vec2 uFace;
void main(){
  int m=int(vE.x+.5);vec3 n=normalize(vN),v=normalize(uCam-vP),alb=vC.rgb,emi=vec3(0.);
  float rough=.85,metal=0.,wrap=0.,trans=0.,ao=vC.a,alpha=1.;
  if(m!=8&&m!=14&&m!=18&&!gl_FrontFacing)n=-n;
  float d=distance(uCam,vP);
  if(uGhost>0.){float h=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));if(h<uGhost)discard;}
  if(m==8){
    vec4 t=texture(uAtlas,vU);
    float lod=max(0.,log2(length(fwidth(vU))*1024.));alpha=t.a*(1.+lod*.22);
    alpha=clamp((alpha-.45)/max(fwidth(alpha),.08)+.5,0.,1.);if(alpha<.05)discard;
    alb*=t.rgb*1.25;wrap=.35;trans=.75;rough=.7;
    if(dot(n,v)<0.)n=normalize(n+v*.8);
  }else if(m==14){
    alb*=mix(.42,1.25,vU.y);wrap=.4;trans=.6*vU.y;n=normalize(mix(n,vec3(0.,1.,0.),.75));ao=mix(.45,1.,vU.y);
  }else if(m==1){
    float g=nz(vec2(vU.x*1.3+floor(vU.x*4.)*.37,vU.y*.11)*vec2(1.,.6)).g,k=nz(vP.xz*.21+vP.y*.17).r;
    alb*=.62+g*.6+k*.16;float s=smoothstep(.9,1.,fract(vU.x*4.));alb*=1.-s*.4;rough=.72;
  }else if(m==10){
    float g=nz(vec2(vU.x*2.,vU.y*.22)).g,k=nz(vL.xy*.7).b;alb*=.5+g*.85;n=normalize(n+vec3(g-.5,0.,k-.5)*.7);
    alb=mix(alb,vec3(.09,.13,.05),smoothstep(.55,.8,k)*smoothstep(-.2,.6,n.y+.4)*.6);
  }else if(m==2){
    float k=tri(vP,n,.13),f=tri(vP,n,.9);alb*=.86+k*.22+f*.08;
    alb=mix(alb,alb*vec3(.55,.5,.42),smoothstep(1.1,0.,vL.y)*k*1.1);alb*=1.-smoothstep(.64,.75,k)*.16;rough=.95;
  }else if(m==3){
    float r=fract(vU.x*3.4),c=fract(vU.y*3.2),b=abs(r-.5)*2.;
    float id=nz(vec2(floor(vU.x*3.4),floor(vU.y*3.2))*.113).r,k=nz(vP.xz*.09).r;
    vec3 t=normalize(cross(vec3(0.,1.,0.),n)+1e-4);
    float far=clamp(1.-d/70.,0.,1.);
    n=normalize(n+t*(r-.5)*-1.5*far*step(b,.72));
    alb*=.68+id*.55;alb*=mix(1.,mix(.35,1.,smoothstep(1.,.7,b))*mix(.55,1.,smoothstep(0.,.2,c)),far);
    alb=mix(alb,vec3(.13,.17,.07),smoothstep(.56,.74,k)*.65);rough=.5;
  }else if(m==4||m==15){
    float a=tri(vP,n,.16),b=tri(vP+7.,n,.55),c=tri(vP,n,1.9);
    alb*=.52+a*.5+b*.35+c*.12;
    if(m==4){vec2 q=abs(n.y)>.6?vP.xz:vec2(vP.x+vP.z,vP.y);vec2 g=vec2(q.x*1.1+floor(q.y*2.2)*.43,q.y*2.2);vec2 e=abs(fract(g)-.5);float j=smoothstep(.5,.44,max(e.x*.99,e.y));alb*=mix(.5,1.,mix(1.,j,clamp(1.4-d/40.,0.,1.)));alb*=.86+nz(floor(g)*.137).r*.3;}
    else n=normalize(n+(vec3(a,b,c)-.5)*.9);
    float mo=smoothstep(.25,.85,n.y)*smoothstep(.44,.66,a+b*.25);alb=mix(alb,vec3(.085,.115,.035)*(.6+c),mo*.75);
    rough=mix(.9,.35,uWind.w*max(n.y,0.));
  }else if(m==5){
    float a=tri(vL*1.,n,.35),b=tri(vL,n,1.3);float g=smoothstep(.45,.72,a+b*.3-.1);
    alb=mix(alb,vec3(.085,.26,.21)*(.6+b),g*.85);metal=1.-g*.8;rough=mix(.32,.85,g);n=normalize(n+(vec3(a,b,a)-.5)*.16);
  }else if(m==6){
    float r=.75+.25*cos(vU.x*75.);emi=alb*vec3(1.,.72,.42)*(uNight*3.4+.12)*r*(.55+.45*sin(vU.y*3.14));
  }else if(m==7){
    float w=tri(vL,n,7.),q=tri(vL,n,1.6);alb*=.56+w*.42+q*.42;n=normalize(n+(vec3(w,q,w)-.5)*.22);rough=.92;wrap=.18;
    alb+=alb*pow(1.-max(dot(n,v),0.),3.)*.6;
  }else if(m==9){wrap=.3;rough=.6;alb*=.96+tri(vL,n,3.)*.07;emi=alb*pow(1.-max(dot(n,v),0.),3.)*vec3(.10,.035,.02);
  }else if(m==11){
    vec2 q=vU+vec2(0.,uFace.x*.25);vec4 t=texture(uAtlas,q);alb=mix(alb,t.rgb/max(t.a,.01),t.a);wrap=.3;rough=mix(.6,.25,t.a*step(t.r,.3));
  }else if(m==12){
    vec2 g=fract(vU*vec2(7.,7.));vec2 e=abs(g-.5);float lat=max(smoothstep(.36,.42,e.x),smoothstep(.36,.42,e.y));
    vec2 f=abs(vU-.5);lat=max(lat,smoothstep(.455,.47,max(f.x,f.y)));
    float glow=uNight*(.6+.4*nz(vP.xz*.01).r);alb=mix(vec3(.52,.46,.35),vec3(.055,.03,.02),lat);emi=(1.-lat)*vec3(1.,.55,.22)*glow*1.7;
  }else if(m==13){emi=alb*(1.+uGlow.w);alb=vec3(0.);
  }else if(m==16){float h=nz(vec2(vU.x*3.,vU.y*.3)).g;alb*=.6+h*.8;rough=.45;wrap=.1;
  }else if(m==17){float h=tri(vL*vec3(3.,3.,.7),n,3.4),k=tri(vL,n,1.7);alb*=.12+h*1.05+k*.62;n=normalize(n+(vec3(h,k,h)-.5)*1.3);wrap=.2;alb+=alb*pow(1.-max(dot(n,v),0.),2.)*.9;
  }else if(m==18){float h=tri(vP,n,.4);alb*=.8+h*.3;wrap=.45;trans=.5;if(dot(n,v)<0.)n=-n;
  }
  if(uWind.w>0.&&m!=8&&m!=14&&m!=6){alb*=1.-uWind.w*.22*max(n.y,0.);rough=mix(rough,.32,uWind.w*max(n.y,0.)*.7);}
  float nl=dot(n,uSunDir),dif=max((nl+wrap)/(1.+wrap),0.);
  float sh=shadow(vP,n,max(nl,0.));
  vec3 h=normalize(uSunDir+v);float nh=max(dot(n,h),0.),nv=max(dot(n,v),.05);
  float a2=rough*rough;a2*=a2;float D=a2/(3.14159*pow(nh*nh*(a2-1.)+1.,2.));
  vec3 F0=mix(vec3(.04),alb,metal),F=F0+(1.-F0)*pow(1.-max(dot(h,v),0.),5.);
  vec3 spec=F*D*.25/max(.25,nv+max(nl,0.));
  vec3 sky=mix(uAmbDn,uAmbUp,n.y*.5+.5);
  vec3 c=alb*(1.-metal)*(uSunCol*dif*sh*.3183*3.14+sky*ao)+spec*uSunCol*max(nl,0.)*sh*3.;
  c+=metal*F0*mix(uAmbDn,uSkyTop*.6+uSkyLow*.7,reflect(-v,n).y*.5+.5)*ao*1.4;
  if(trans>0.)c+=alb*vec3(1.25,1.05,.55)*uSunCol*pow(max(dot(-v,uSunDir),0.),3.)*trans*sh*.9;
  c+=alb*points(vP,n,max(wrap,.12));
  float rim=pow(1.-nv,3.);c+=uGlow.rgb*(rim*1.6+.12);
  c+=emi;
  o=vec4(fogged(c,vP),alpha);
}`

export const TERRAIN_FS = `
in vec3 vP,vN,vL;in vec4 vC;flat in vec4 vE;in vec2 vU;in float vFade;out vec4 o;
${COMMON}${NOISE}${FOG}${SHADOW}${LIGHTS}
void main(){
  vec3 n=normalize(vN),v=normalize(uCam-vP);float d=distance(uCam,vP);
  vec4 a=nz(vP.xz*.013),b=nz(vP.xz*.071),c=nz(vP.xz*.43),e=nz(vP.xz*1.9);
  float path=vC.r,wet=vC.b,yard=vC.g,slope=n.y;
  float near=clamp(1.-d/45.,0.,1.);
  vec3 grass=mix(vec3(.105,.115,.035),vec3(.20,.155,.045),smoothstep(.35,.7,a.r+b.g*.25-.1));
  grass=mix(grass,vec3(.075,.10,.04),smoothstep(.5,.75,b.r)*.7);
  grass*=.72+c.g*.5+(e.r-.5)*.4*near;
  // Fallen leaves gather in drifts.
  float leaf=smoothstep(.6,.8,c.b*.6+b.b*.55)*step(.3,e.b);grass=mix(grass,mix(vec3(.34,.10,.02),vec3(.42,.24,.035),e.g),leaf*.55);
  vec3 dirt=mix(vec3(.17,.125,.078),vec3(.255,.20,.135),c.r)*(.75+e.r*.4+b.r*.15);
  vec3 rock=mix(vec3(.10,.105,.10),vec3(.235,.225,.20),nz(vec2(vP.x+vP.z,vP.y*2.2)*.035).r*.6+nz(vec2(vP.x-vP.z,vP.y)*.12).g*.5);
  float strata=nz(vec2((vP.x+vP.z)*.02,vP.y*.16)).b;rock*=.65+strata*.6;rock=mix(rock,vec3(.09,.12,.045),smoothstep(.55,.75,b.r+n.y*.2)*.55);
  // Paved yard: irregular flagstones with moss in the joints.
  vec2 q=vP.xz*.62+vec2(0.,floor(vP.x*.62)*.37);vec2 id=floor(q),f=abs(fract(q)-.5);float joint=smoothstep(.5,.43,max(f.x,f.y)+(c.r-.5)*.07);
  vec3 flag=mix(vec3(.05,.065,.028),vec3(.225,.215,.19)*(.7+nz(id*.173).r*.55)*(.8+c.g*.3+(e.r-.5)*.25),joint);
  float rk=smoothstep(.80,.66,slope+(b.g-.5)*.16-smoothstep(38.,85.,vP.y)*.13);
  vec3 alb=mix(grass,dirt,smoothstep(.25,.7,path+(c.r-.5)*.5));
  alb=mix(alb,rock,rk);alb=mix(alb,flag,smoothstep(.35,.65,yard+(b.r-.5)*.5)*(1.-rk));
  alb*=mix(1.,.42,wet);
  vec2 g=(vec2(nz(vP.xz*.43+vec2(.004,0.)).g-c.g,nz(vP.xz*.43+vec2(0.,.004)).g-c.g))*4.+(vec2(nz(vP.xz*1.9+vec2(.006,0.)).r-e.r,nz(vP.xz*1.9+vec2(0.,.006)).r-e.r))*1.6*near;
  n=normalize(n+vec3(-g.x,0.,-g.y)*(rk>.5?1.3:.65));
  float nl=dot(n,uSunDir),sh=shadow(vP,normalize(vN),max(nl,0.)),ao=vC.a*(.8+c.g*.3);
  float rough=mix(.95,.28,max(wet,uWind.w*.75));
  vec3 h=normalize(uSunDir+v);float a2=rough*rough;a2*=a2;float nh=max(dot(n,h),0.),D=a2/(3.14159*pow(nh*nh*(a2-1.)+1.,2.));
  alb*=1.-uWind.w*.28;
  vec3 col=alb*(uSunCol*max(nl,0.)*sh+mix(uAmbDn,uAmbUp,n.y*.5+.5)*ao)+uSunCol*sh*max(nl,0.)*min(D,8.)*.035;
  col+=max(wet,uWind.w*.6)*uSkyLow*pow(1.-max(dot(n,v),0.),4.)*.35;
  col+=alb*points(vP,n,.1);
  o=vec4(fogged(col,vP),1.);
}`

const QUAD_VS = `out vec2 vQ;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vQ=p;gl_Position=vec4(p*2.-1.,0.,1.);}`
export { QUAD_VS }
export const SKY_VS = `out vec2 vQ;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vQ=p*2.-1.;gl_Position=vec4(vQ,.99999,1.);}`
export const SKY_FS = `
in vec2 vQ;out vec4 o;uniform mat4 uInv;uniform float uIndoor;
${COMMON}${NOISE}
float cl(vec2 p){return nz(p).r*.55+nz(p*2.3+.31).g*.3+nz(p*5.1+.7).r*.15;}
void main(){
  vec4 a=uInv*vec4(vQ,1.,1.);vec3 r=normalize(a.xyz/a.w-uCam);
  if(uIndoor>.5){o=vec4(uFogCol,1.);return;}
  float y=max(r.y,0.),s=max(dot(r,uSunDir),0.);
  vec3 c=mix(uSkyLow,uSkyTop,pow(smoothstep(-.02,.75,r.y),.55));
  c+=uSunCol*(pow(s,8.)*.10+pow(s,90.)*.35)*uFog.w*1.6;
  c+=uSunCol*smoothstep(.99925,.9996,s)*14.;
  if(uNight>.05){
    vec3 g=floor(r*190.);float h=fract(sin(dot(g,vec3(12.98,78.23,37.71)))*43758.5);
    vec3 f=fract(r*190.)-.5;c+=step(.9968,h)*smoothstep(.35,.0,length(f))*uNight*(.5+.5*sin(uTime*2.+h*900.))*vec3(.8,.9,1.1)*smoothstep(.02,.25,r.y);
    vec3 md=normalize(vec3(-uSunDir.x,max(.35,.8-abs(uSunDir.y)),-uSunDir.z));float mm=dot(r,md);
    c+=vec3(.75,.82,.95)*(smoothstep(.9993,.99945,mm)*1.6+pow(max(mm,0.),300.)*.25)*uNight;
  }
  if(r.y>.0){
    vec2 p=r.xz/(r.y+.16)*.055+uTime*.00045;float k=cl(p),e=cl(p+uSunDir.xz*.012);
    float m=smoothstep(.47,.74,k)*smoothstep(0.,.14,r.y);
    vec3 cc=mix(uSkyLow*1.05+uSunCol*.10,uSkyTop*.8,.35)+uSunCol*max(k-e,-.02)*2.2+uSunCol*pow(s,12.)*.35;
    c=mix(c,cc,m*.72);
  }
  // Two cold ranges of ink-wash mountains beyond the rim.
  float az=atan(r.x,r.z);
  for(int i=0;i<3;i++){
    float fi=float(i),q=az*(1.4+fi*.5)+fi*2.1;
    float hh=.05+.055*(2.-fi)*.7+(nz(vec2(q*.11,.13+fi*.2)).r-.5)*.24+(nz(vec2(q*.53,.4)).g-.5)*.06+(nz(vec2(q*2.1,.7)).r-.5)*.012;
    float mk=smoothstep(hh+.0025,hh-.0025,r.y);
    float mist=smoothstep(hh-.14,hh+.02,r.y);
    vec3 mc=mix(uFogCol*1.02,mix(uSkyTop,uFogCol,.35+.22*(2.-fi))*mix(.55,.78,(2.-fi)*.5),mist*.85);
    c=mix(c,mc+uSunCol*pow(s,8.)*.05,mk*.94);
  }
  c=mix(uFogCol+uSunCol*uFog.w*pow(s,6.)*.22,c,smoothstep(-.06,.07,r.y));
  o=vec4(c,1.);
}`

export const WATER_VS = `
in vec3 aPos;in vec3 aNor;in vec4 aCol;in vec2 aUv;${COMMON}out vec3 vP;out vec2 vU;out vec4 vC;
void main(){vP=aPos;vU=aUv;vC=aCol;gl_Position=uVP*vec4(aPos,1.);}`
export const WATER_FS = `
in vec3 vP;in vec2 vU;in vec4 vC;out vec4 o;${COMMON}${NOISE}${FOG}${SHADOW}${LIGHTS}
uniform sampler2D uScene,uDepth;uniform vec2 uRes;uniform mat4 uInv;
vec3 wpos(vec2 q){vec4 a=uInv*vec4(q*2.-1.,texture(uDepth,q).r*2.-1.,1.);return a.xyz/a.w;}
void main(){
  vec2 q=gl_FragCoord.xy/uRes;vec3 v=normalize(uCam-vP);
  if(vC.r>.5){ // falling sheet
    float t=uTime;vec2 u=vec2(vU.x*2.2,vU.y*.32);
    float a=nz(vec2(u.x*.9,u.y+t*.62)).g,b=nz(vec2(u.x*2.3+.3,u.y*1.6+t*.95)).r,c=nz(vec2(u.x*6.,u.y*2.+t*1.4)).g;
    float k=a*.5+b*.35+c*.25;float e=smoothstep(0.,.16,vU.x)*smoothstep(1.,.84,vU.x);
    float al=smoothstep(.36,.66,k*(.55+e*.55)+vC.g*.12)*e;
    vec3 col=mix(vec3(.30,.42,.43),vec3(.95),smoothstep(.4,.75,k))*(uAmbUp*1.15+uSunCol*.42);
    o=vec4(fogged(col,vP),al*.94);return;
  }
  vec2 fl=(vC.ba*2.-1.)*.22;float sp=length(fl);
  vec2 p=vP.xz*.11;float t=uTime*(.02+sp*.35),ph=fract(t),p2=fract(t+.5),w=abs(ph*2.-1.);
  vec2 f=fl/max(sp,.02)*.5;
  vec4 a=mix(nz(p-f*ph+uTime*.004),nz(p+.37-f*p2+uTime*.004),w),b=mix(nz(p*3.1-f*3.*ph),nz(p*3.1+.6-f*3.*p2),w);
  vec2 g=(a.rg-.5)*.32+(b.rg-.5)*.24;g*=.55+sp*3.;
  if(uWind.w>0.)g+=(nz(vP.xz*1.4+floor(uTime*9.)*.37).rg-.5)*uWind.w*.3;
  vec3 n=normalize(vec3(g.x,1.,g.y));
  float sd=distance(wpos(q),vP);vec2 rq=q+g*.10*clamp(sd,0.,1.);
  vec3 bw=wpos(rq);if(bw.y>vP.y+.05){rq=q;bw=wpos(q);}
  float depth=max(vP.y-bw.y,0.);sd=distance(bw,vP);
  vec3 under=texture(uScene,rq).rgb;
  vec3 deep=vec3(.030,.105,.098)*(uAmbUp*1.2+uSunCol*.35);
  vec3 col=mix(under*exp(-vec3(.75,.30,.34)*sd),deep,1.-exp(-sd*.34));
  vec3 r=reflect(-v,n);r.y=abs(r.y);
  vec3 sky=mix(uSkyLow,uSkyTop,pow(r.y,.6));float fr=.03+.97*pow(1.-max(dot(n,v),0.),5.);
  // Dark banks and trees reflected low on the surface.
  sky=mix(uFogCol*.42+vec3(.02,.03,.015),sky,smoothstep(.02,.34,r.y+(a.b-.5)*.2));
  float sh=shadow(vP,vec3(0.,1.,0.),1.);
  col=mix(col,sky,clamp(fr*1.05+.05,0.,1.));
  col+=uSunCol*pow(max(dot(n,normalize(uSunDir+v)),0.),260.)*sh*3.;
  float foam=smoothstep(.34,.0,depth+(b.b-.5)*.32)*.75+smoothstep(.60,.76,b.g*.7+a.r*.4)*clamp(sp*4.-.25,0.,1.)+vC.g*smoothstep(.3,.62,b.r);
  col=mix(col,vec3(.8,.86,.84)*(uAmbUp+uSunCol*.45*sh),clamp(foam,0.,.85));
  col+=points(vP,n,.4)*.12;
  o=vec4(fogged(col,vP),smoothstep(0.,.07,depth));
}`

export const PART_VS = `
in vec4 iA;in vec4 iB;in vec4 iC;${COMMON}uniform vec3 uRight,uUp;out vec2 vU;out vec4 vC;out vec3 vP;flat out float vT;
void main(){
  vec2 c=vec2(gl_VertexID&1,(gl_VertexID>>1)&1)*2.-1.;float a=iB.y,s=iA.w;vec2 q=vec2(c.x*cos(a)-c.y*sin(a),c.x*sin(a)+c.y*cos(a));
  vec3 p=iA.xyz+uRight*q.x*s*iB.w+uUp*q.y*s;float cell=mod(iB.x,16.);
  vU=(vec2(mod(cell,4.),floor(cell/4.))+vec2(c.x*.5+.5,.5-c.y*.5)*.97+.015)*.25;vC=iC;vP=p;vT=iB.z;gl_Position=uVP*vec4(p,1.);
}`
export const PART_FS = `
in vec2 vU;in vec4 vC;in vec3 vP;flat in float vT;out vec4 o;${COMMON}${FOG}
uniform sampler2D uAtlas,uDepth;uniform vec2 uRes,uNF;
float lin(float z){return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-(z*2.-1.)*(uNF.y-uNF.x));}
void main(){
  vec4 t=texture(uAtlas,vU);float s=clamp((lin(texture(uDepth,gl_FragCoord.xy/uRes).r)-lin(gl_FragCoord.z))/(vT>1.5?1.6:.35),0.,1.);
  float a=t.a*vC.a*s;
  // vT: 0 lit, 1 additive glow, 2 mist
  if(vT>.5&&vT<1.5){o=vec4(vC.rgb*t.rgb*a,0.);return;}
  vec3 c=vC.rgb*t.rgb*(uAmbUp*1.1+uSunCol*.45);c=fogged(c,vP);o=vec4(c*a,a);
}`
/** Weather and drifting leaves: positions come entirely from the vertex id, so they cost no CPU. */
export const AMBI_VS = `
${COMMON}uniform vec3 uRight,uUp;uniform vec4 uKind;out vec2 vU;out vec4 vC;out vec3 vP;flat out float vT;
float h(float n){return fract(sin(n)*43758.5453);}
void main(){
  float i=float(gl_InstanceID);vec2 c=vec2(gl_VertexID&1,(gl_VertexID>>1)&1)*2.-1.;vec3 r=vec3(h(i*1.13),h(i*2.71),h(i*3.97)),p;float cell=9.;vec2 sz=vec2(.05);vC=vec4(1.);vT=0.;vec3 R=uRight,U=uUp;
  if(uKind.x<.5){ // leaves
    vec3 B=vec3(46.,17.,46.);p=r*B+vec3(uWind.x*uTime*(1.+uWind.z*2.),-uTime*(.55+r.x*.5),uWind.y*uTime*(1.+uWind.z*2.));p.xz+=vec2(sin(uTime*.9+i),cos(uTime*.7+i*1.7))*.9;
    p=mod(p-uCam,B)-B*vec3(.5,.42,.5)+uCam;float a=uTime*(1.5+r.y*2.)+i;R=normalize(vec3(cos(a),sin(a*.7)*.6,sin(a)));U=normalize(vec3(-sin(a)*.5,cos(a*.9),cos(a)*.6));
    cell=11.;sz=vec2(.055+r.y*.04);vC.rgb=r.z<.62?mix(vec3(.62,.13,.03),vec3(.75,.32,.05),r.x):vec3(.80,.55,.07);
  }else if(uKind.x<1.5){ // rain
    vec3 B=vec3(30.,18.,30.);p=r*B+vec3(uWind.x*uTime*2.,-uTime*(17.+r.x*5.),uWind.y*uTime*2.);p=mod(p-uCam,B)-B*.5+uCam;cell=13.;sz=vec2(.012,.36);U=normalize(vec3(-uWind.x*.12,1.,-uWind.y*.12));vC=vec4(.75,.82,.86,.34);
  }else if(uKind.x<2.5){ // fireflies
    vec3 B=vec3(50.,5.,50.);p=r*B+vec3(sin(uTime*.4+i*2.),sin(uTime*.7+i)*.5,cos(uTime*.33+i*1.3))*1.6;p=mod(p-uCam,B)-B*vec3(.5,.55,.5)+uCam;sz=vec2(.05);float k=pow(max(sin(uTime*1.3+i*7.),0.),6.);vC=vec4(vec3(.75,1.,.25)*3.,k);vT=1.;
  }else{ // dust motes in sun
    vec3 B=vec3(22.,10.,22.);p=r*B+vec3(uWind.x,.05,uWind.y)*uTime*.25+vec3(sin(uTime*.3+i),sin(uTime*.2+i*3.),0.)*.5;p=mod(p-uCam,B)-B*.5+uCam;sz=vec2(.014+r.x*.01);vC=vec4(uSunCol*.5,.5);vT=1.;
  }
  float d=distance(p,uCam);vC.a*=uKind.y*smoothstep(1.,2.5,d);
  p+=R*c.x*sz.x+U*c.y*sz.y;vU=(vec2(mod(cell,4.),floor(cell/4.))+vec2(c.x*.5+.5,.5-c.y*.5)*.97+.015)*.25;vP=p;gl_Position=uVP*vec4(p,1.);
}`
/** Effects painted onto whatever the depth buffer holds: rings, pools, telegraphs. */
export const DECAL_VS = `in vec3 aPos;${COMMON}uniform vec4 uBox;uniform vec4 uRot;void main(){vec3 p=aPos*uBox.w;p.y=aPos.y*uRot.z;p=vec3(p.x*uRot.x+p.z*uRot.y,p.y,-p.x*uRot.y+p.z*uRot.x)+uBox.xyz;gl_Position=uVP*vec4(p,1.);}`
export const DECAL_FS = `
out vec4 o;${COMMON}${NOISE}uniform sampler2D uDepth;uniform vec2 uRes;uniform mat4 uInv;uniform vec4 uBox,uRot,uTintA;uniform vec4 uShape; // kind, progress, extra
vec3 at(vec2 q){vec4 a=uInv*vec4(q*2.-1.,texture(uDepth,q).r*2.-1.,1.);return a.xyz/a.w;}
void main(){
  vec2 q=gl_FragCoord.xy/uRes;vec3 g=at(q),w=g-uBox.xyz;
  // Surface direction from the nearer neighbour on each side, so outlines do not speckle.
  vec2 e=2./uRes;vec3 r0=at(q+vec2(e.x,0.))-g,l0=g-at(q-vec2(e.x,0.)),u0=at(q+vec2(0.,e.y))-g,d0=g-at(q-vec2(0.,e.y));
  vec3 up=normalize(cross(dot(r0,r0)<dot(l0,l0)?r0:l0,dot(u0,u0)<dot(d0,d0)?u0:d0));
  if(abs(w.y)>uRot.z||abs(up.y)<.62)discard; // ground only, never painted up a person
  vec2 p=vec2(w.x*uRot.x-w.z*uRot.y,w.x*uRot.y+w.z*uRot.x)/uBox.w;float r=length(p),an=atan(p.x,p.y),k=0.;if(r>1.)discard;
  float n=nz(p*.4+uTime*.03).r;int m=int(uShape.x+.5);float t=uShape.y;
  if(m==0){float e=abs(r-t);k=smoothstep(.09,0.,e)*(1.-t*.6)+smoothstep(.22,0.,t-r)*step(r,t)*.35*n;}
  else if(m==1){float rip=.5+.5*sin(r*26.-uTime*4.);k=(smoothstep(1.,.9,r)*.22+smoothstep(.06,0.,abs(r-.94))*.9+rip*.16*smoothstep(1.,.2,r))*t;}
  else if(m==2){k=smoothstep(1.,.97,r)*(.55+.35*n)*t;o=vec4(vec3(.03,.035,.045)*k+uTintA.rgb*smoothstep(.05,0.,abs(r-.965))*t,k*.8);return;}
  else if(m==3){float hw=.11,x=abs(p.x)/hw,ch=fract(p.y*5.5-x*.32-uTime*1.6);k=step(x,1.)*step(.05,p.y)*(smoothstep(.86,.97,x)*.55+(.1+.38*step(p.y,t))*smoothstep(.55,.62,ch)*smoothstep(1.,.9,ch)+.05)*smoothstep(1.,.8,p.y);}
  else if(m==4){float h=uShape.z;k=step(abs(an),h)*(.18+.6*step(r,t)+smoothstep(.05,0.,abs(r-t)))*smoothstep(1.,.92,r);}
  else{k=(smoothstep(.12,0.,abs(r-.8))+smoothstep(.05,0.,abs(r-.62))*.6)*(.6+.4*sin(an*5.+uTime*2.))*t;}
  o=vec4(uTintA.rgb*k*uTintA.a,0.);
}`

export const AO_FS = `
in vec2 vQ;out vec4 o;uniform sampler2D uDepth;uniform vec2 uRes,uNF;uniform vec2 uTan;
float lin(vec2 q){return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-(texture(uDepth,q).r*2.-1.)*(uNF.y-uNF.x));}
vec3 vp(vec2 q){float z=lin(q);return vec3((q*2.-1.)*uTan*z,-z);}
void main(){
  vec3 p=vp(vQ);if(-p.z>120.){o=vec4(1.);return;}
  vec2 e=1./uRes;vec3 a=vp(vQ+vec2(e.x,0.))-p,b=p-vp(vQ-vec2(e.x,0.)),c=vp(vQ+vec2(0.,e.y))-p,d=p-vp(vQ-vec2(0.,e.y));
  vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
  float t=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))*6.283,s=0.,R=.9;
  for(int i=0;i<10;i++){float f=(float(i)+.5)/10.,g=t+float(i)*2.4;vec2 u=vec2(cos(g),sin(g))*f*R/(-p.z)/uTan*.5;vec3 w=vp(vQ+u)-p;float l=length(w);s+=max(0.,dot(n,w)/max(l,.001)-.12)*smoothstep(R*1.5,R*.2,l);}
  o=vec4(mix(clamp(1.-s*.24,0.,1.),1.,smoothstep(60.,120.,-p.z)));
}`
export const BLUR_FS = `in vec2 vQ;out vec4 o;uniform sampler2D uTex;uniform vec2 uDir;void main(){vec4 s=texture(uTex,vQ)*.28;for(int i=1;i<4;i++){float w=i==1?.2:i==2?.11:.05;s+=(texture(uTex,vQ+uDir*float(i))+texture(uTex,vQ-uDir*float(i)))*w;}o=s;}`
export const DOWN_FS = `
in vec2 vQ;out vec4 o;uniform sampler2D uTex;uniform vec2 uPx;uniform float uFirst;
void main(){vec3 c=vec3(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 s=min(texture(uTex,vQ+vec2(x,y)*uPx).rgb,vec3(30.));if(uFirst>.5){float l=max(s.r,max(s.g,s.b));s*=smoothstep(.85,2.2,l)/(1.+l*.12);}c+=s*(x==0?2.:1.)*(y==0?2.:1.);}o=vec4(c/16.,1.);}`
export const UP_FS = `in vec2 vQ;out vec4 o;uniform sampler2D uTex;uniform vec2 uPx;void main(){vec3 c=texture(uTex,vQ).rgb*4.;for(int i=0;i<4;i++){vec2 d=vec2(i<2?1.:-1.,i%2==0?1.:-1.);c+=texture(uTex,vQ+d*uPx).rgb*2.;c+=texture(uTex,vQ+(i==0?vec2(1.,0.):i==1?vec2(-1.,0.):i==2?vec2(0.,1.):vec2(0.,-1.))*uPx*1.5).rgb;}o=vec4(c/16.,1.);}`
export const RAYS_FS = `
in vec2 vQ;out vec4 o;uniform sampler2D uDepth;uniform vec2 uSun;uniform float uAmt;
void main(){vec2 d=(uSun-vQ)/26.;vec2 q=vQ+d*fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));float s=0.,w=1.;for(int i=0;i<26;i++){s+=step(.99998,texture(uDepth,clamp(q,0.,1.)).r)*w;w*=.95;q+=d;}o=vec4(vec3(s/26.*uAmt*smoothstep(1.15,.0,distance(vQ,uSun))),1.);}`
export const FINAL_FS = `
in vec2 vQ;out vec4 o;uniform sampler2D uTex,uBloom,uAO,uRays;uniform vec3 uSunTint;uniform vec4 uGrade;uniform vec4 uFx;uniform float uExp,uTime,uHasAO; // uGrade: warmth, contrast, saturation, vignette. uFx: hurt, hush, fade, insight
vec3 aces(vec3 x){x=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*x;vec3 a=x*(x+.0245786)-.000090537,b=x*(.983729*x+.4329510)+.238081;return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.);}
void main(){
  vec2 q=vQ,c=q-.5;vec3 h=texture(uTex,q).rgb;
  if(uHasAO>.5)h*=texture(uAO,q).r;
  h+=texture(uBloom,q).rgb*.16+texture(uRays,q).r*uSunTint*.55;
  h=aces(h*uExp*1.32);
  h=pow(h,vec3(1./2.2));
  float l=dot(h,vec3(.299,.587,.114));h=mix(vec3(l),h,uGrade.z);
  h=mix(h,h*h*(3.-2.*h),uGrade.y);
  h+=uGrade.x*vec3(.022,.004,-.020)*(1.-l)+vec3(-.010,.002,.012)*(1.-l)*(1.-uGrade.x);
  float vg=smoothstep(.95,.25,length(c*vec2(1.05,1.)));h*=mix(1.,vg,uGrade.w);
  h=mix(h,vec3(l)*vec3(.72,.78,.86),uFx.y*.75);
  h=mix(h,vec3(.42,.05,.03)*(l+.25),uFx.x*smoothstep(.2,.75,length(c)));
  h=mix(h,h*vec3(.62,.86,1.12)+vec3(.0,.02,.05),uFx.w*.6);
  h+=(fract(sin(dot(gl_FragCoord.xy+uTime,vec2(12.9898,78.233)))*43758.5)-.5)*.014;
  o=vec4(h*(1.-uFx.z),1.);
}`
