// shaders of the flat: light is baked by a path tracer, reflections come from cubes captured in every room
const PAL=`uniform highp sampler2D tPal;`;
export const VS=`precision highp float;precision highp int;
in vec4 position;in vec4 normal;in vec2 uv;
#ifdef LMAP
in vec2 uv1;centroid out vec2 vL;
#endif
#ifdef VLIT
in vec4 aL;centroid out vec3 vL;
#endif
uniform mat4 viewMatrix,projectionMatrix;uniform vec4 uUS;uniform vec4 uPQ;${PAL}
out vec3 vP;out vec3 vN;out vec2 vU;flat out vec4 vA;flat out vec4 vB;
void main(){vP=position.xyz*uPQ.w+uPQ.xyz;vN=normal.xyz;vU=uv*uUS.xy+uUS.zw;int i=int(position.w+.5);vA=texelFetch(tPal,ivec2(i,0),0);vB=texelFetch(tPal,ivec2(i,1),0);
#ifdef LMAP
vL=uv1;
#endif
#ifdef VLIT
vL=exp2(aL.rgb*14.-9.);
#endif
gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`;
const CUT=`
#ifdef OVER
uniform vec4 uCut;uniform float uTop,uKid;uniform vec3 uCap;
void cut(){float c=uTop;if(vP.x>3.99&&vP.x<8.12&&vP.z>3.01&&vP.z<6.47)c=max(c,uKid);if(vP.x<.385)c=min(c,uCut.x);if(vP.x>8.12&&vP.x<8.95)c=min(c,uCut.y);if(vP.z<.115)c=min(c,uCut.z);if(vP.z>10.05)c=min(c,uCut.w);if(vP.y>c)discard;}
#endif
`;
export const FS=`precision highp float;precision highp int;precision highp sampler2D;precision highp samplerCube;
in vec3 vP;in vec3 vN;in vec2 vU;flat in vec4 vA;flat in vec4 vB;
#ifdef LMAP
centroid in vec2 vL;uniform sampler2D tLM;
#endif
#ifdef VLIT
centroid in vec3 vL;
#endif
uniform sampler2D tD,tN;uniform samplerCube tPr;uniform vec3 uB0,uB1,uPc,cameraPosition,uEm;uniform float uHas,uSpec,uDet,uSheen,uGain;
layout(location=0) out vec4 o;
${CUT}
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec3 bx(vec3 d){vec3 a=(uB1-vP)/d,b=(uB0-vP)/d,m=max(a,b);return vP+d*max(min(min(m.x,m.y),m.z),.02)-uPc;}
vec3 bump(vec3 n,float k){vec3 px=dFdx(vP),py=dFdy(vP);vec2 ux=dFdx(vU),uy=dFdy(vU);vec3 a=cross(py,n),b=cross(n,px);vec3 T=a*ux.x+b*uy.x,B=a*ux.y+b*uy.y;float d=max(dot(T,T),dot(B,B));if(d<=0.)return n;float s=inversesqrt(d);
 vec3 t=texture(tN,vU).xyz*2.-1.;t.xy*=k;return normalize(T*(t.x*s)+B*(t.y*s)+n*t.z);}
void main(){
#ifdef OVER
cut();
#endif
vec4 t=texture(tD,vU);
#ifdef TWO
if(t.a<.42)discard;
#endif
vec3 n=normalize(vN);
if(!gl_FrontFacing){
#ifdef TWO
n=-n;
#else
#ifdef OVER
o=vec4(uCap,1.);return;
#else
n=-n;
#endif
#endif
}
vec3 al=vA.rgb*t.rgb*uDet;float ro=vA.a,me=vB.x;vec3 V=normalize(cameraPosition-vP),nb=n;
#ifdef NM
if(vB.y>0.)nb=bump(n,vB.y);
#endif
#ifdef LMAP
vec3 E=texture(tLM,vL).rgb;
#else
vec3 E=max(vL,0.);
#endif
E*=uGain;
#ifdef NM
if(uHas>0.){float a=lum(textureLod(tPr,nb,5.).rgb),b=lum(textureLod(tPr,n,5.).rgb);E*=clamp((a+.03)/(b+.03),.6,1.45);}
#endif
float nv=clamp(dot(nb,V),0.,1.);vec3 c;
if(uSpec>0.){vec3 F=mix(vec3(.04),al,me);
 vec4 r=ro*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04);float a4=min(r.x*r.x,exp2(-9.28*nv))*r.x+r.y;vec2 ab=vec2(-1.04,1.04)*a4+r.zw;
 vec3 P=E;float oc=1.;
 if(uHas>0.){P=textureLod(tPr,bx(reflect(-V,nb)),clamp(6.1+1.23*log2(max(ro,.03)),0.,7.)).rgb;oc=clamp(lum(E)*1.3/(lum(textureLod(tPr,n,6.).rgb)+.004),0.,1.);}
 c=al*(1.-me)*E+P*(F*ab.x+ab.y)*mix(mix(.55,.12,smoothstep(.05,.45,ro)),1.,oc);
}else c=al*E;
c+=al*E*uSheen*pow(1.-nv,3.);
c+=vB.z*uEm*(.55+.45*nv);
#ifdef OVER
#ifdef LMAP
if(n.y>.7)c=mix(uCap,c,smoothstep(.006,.03,lum(E)));
#endif
#endif
o=vec4(c,1.);}`;
export const FS_CAP=`precision highp float;uniform vec3 uCap;layout(location=0) out vec4 o;void main(){o=vec4(uCap,1.);}`;
export const FS_GLASS=`precision highp float;precision highp samplerCube;
in vec3 vP;in vec3 vN;in vec2 vU;flat in vec4 vA;flat in vec4 vB;uniform samplerCube tPr;uniform vec3 uB0,uB1,uPc,cameraPosition;uniform float uHas,uFlat;layout(location=0) out vec4 o;
${CUT}
vec3 bx(vec3 d){vec3 a=(uB1-vP)/d,b=(uB0-vP)/d,m=max(a,b);return vP+d*max(min(min(m.x,m.y),m.z),.02)-uPc;}
void main(){
#ifdef OVER
cut();
#endif
vec3 n=normalize(vN),V=normalize(cameraPosition-vP);if(dot(n,V)<0.)n=-n;float nv=dot(n,V),f=.04+.96*pow(1.-nv,5.);
vec3 r=uHas>0.?textureLod(tPr,bx(reflect(-V,n)),1.6).rgb*.6:vec3(.2);
#ifdef OVER
o=vec4(vec3(.55,.68,.72)*.16,.20);
#else
o=vec4(min(r,vec3(6.))*f,.03+f*.5);
#endif
}`;
export const FS_LINE=`precision highp float;in vec3 vP;in vec3 vN;in vec2 vU;flat in vec4 vA;flat in vec4 vB;uniform vec3 uCol;layout(location=0) out vec4 o;
${CUT}
void main(){
#ifdef OVER
cut();
#endif
o=vec4(uCol,1.);}`;
export const FS_MIRROR=`precision highp float;precision highp samplerCube;in vec3 vP;in vec3 vN;in vec2 vU;flat in vec4 vA;flat in vec4 vB;uniform samplerCube tPr;uniform sampler2D tMir;uniform mat4 uMV;uniform vec3 uB0,uB1,uPc,cameraPosition,uAx;uniform float uHas,uPlan;layout(location=0) out vec4 o;
${CUT}
vec3 bx(vec3 d){vec3 a=(uB1-vP)/d,b=(uB0-vP)/d,m=max(a,b);return vP+d*max(min(min(m.x,m.y),m.z),.02)-uPc;}
void main(){
#ifdef OVER
cut();
#endif
vec3 n=normalize(vN),V=normalize(cameraPosition-vP);
if(uPlan>.5&&dot(n,uAx)>.9){vec4 q=uMV*vec4(vP,1.);o=vec4(texture(tMir,q.xy/q.w*.5+.5).rgb*vec3(.90,.92,.91),1.);}
else o=vec4((uHas>0.?textureLod(tPr,bx(reflect(-V,n)),0.).rgb:vec3(.4))*.9,1.);}`;
// panorama behind the windows
export const VS_SKY=`precision highp float;in vec3 position;uniform mat4 viewMatrix,projectionMatrix;out vec3 d;void main(){d=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}`;
export const FS_SKY=`precision highp float;in vec3 d;uniform sampler2D tS;uniform float uK;layout(location=0) out vec4 o;void main(){vec3 n=normalize(d);vec2 u=vec2(atan(n.z,n.x)/6.2831853+.5,asin(n.y)/3.14159265+.5);o=vec4(pow(textureGrad(tS,u,dFdx(u),dFdy(u)).rgb,vec3(2.4))*6.*uK,1.);}`;
// full-screen passes
export const VSQ=`in vec3 position;out vec2 v;void main(){v=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`;
export const FS_DEC=`precision highp float;precision highp sampler2D;in vec2 v;uniform sampler2D t;layout(location=0) out vec4 o;
void main(){ivec2 p=ivec2(gl_FragCoord.xy),z=textureSize(t,0)-1;vec3 c=texelFetch(t,p,0).rgb,s=vec3(0.);vec3 w=vec3(0.);
for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){vec3 q=texelFetch(t,clamp(p+ivec2(x,y),ivec2(0),z),0).rgb;vec3 k=step(abs(q-c),vec3(2.6/255.));s+=q*k;w+=k;}
o=vec4(exp2(s/w*14.-9.),1.);}`;
export const FS_COPY=`precision highp float;in vec2 v;uniform sampler2D t;uniform float k;layout(location=0) out vec4 o;void main(){vec4 c=texture(t,v);o=vec4(min(c.rgb,vec3(60.)),c.a)*k;}`;
export const FS_DOWN=`precision highp float;in vec2 v;uniform sampler2D t;uniform float uF;layout(location=0) out vec4 o;void main(){vec2 p=1./vec2(textureSize(t,0));vec3 s=texture(t,v).rgb*4.;s+=texture(t,v+p).rgb+texture(t,v-p).rgb+texture(t,v+vec2(p.x,-p.y)).rgb+texture(t,v+vec2(-p.x,p.y)).rgb;s/=8.;
if(uF>.5){float l=max(max(s.r,s.g),s.b);s=min(s,vec3(24.))*smoothstep(1.1,3.2,l);}o=vec4(s,1.);}`;
export const FS_UP=`precision highp float;in vec2 v;uniform sampler2D t;layout(location=0) out vec4 o;void main(){vec2 p=1./vec2(textureSize(t,0));vec3 s=vec3(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)s+=texture(t,v+vec2(x,y)*p).rgb*float((2-abs(x))*(2-abs(y)));o=vec4(s/16.,1.);}`;
export const FS_OUT=`precision highp float;in vec2 v;uniform sampler2D t,tB;uniform vec3 uWB,uBg;uniform float uEx,uBl,uCon,uSat,uVig;layout(location=0) out vec4 o;
const mat3 IN=mat3(.856627153315983,.137318972929847,.11189821299995,.0951212405381588,.761241990602591,.0767994186031903,.0482516061458583,.101439036467562,.811302368396859);
const mat3 OUT=mat3(1.1271005818144368,-.1413297634984383,-.14132976349843826,-.11060664309660323,1.157823702216272,-.11060664309660294,-.016493938717834573,-.016493938717834257,1.2519364065950405);
const mat3 A=mat3(.6274,.0691,.0164,.3293,.9195,.0880,.0433,.0113,.8956),Z=mat3(1.6605,-.1246,-.0182,-.5876,1.1329,-.1006,-.0728,-.0083,1.1187);
vec3 agx(vec3 c){c=A*c;c=IN*c;c=log2(max(c,1e-10));c=clamp((c+12.47393)/(4.026069+12.47393),0.,1.);vec3 x=c,x2=x*x,x4=x2*x2;c=15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;
 c=pow(max(c,0.),vec3(uCon));float l=dot(c,vec3(.2126,.7152,.0722));c=l+uSat*(c-l);c=OUT*c;c=pow(max(vec3(0.),c),vec3(2.2));return clamp(Z*c,0.,1.);}
void main(){vec4 q=texture(t,v);vec3 c=q.rgb+texture(tB,v).rgb*uBl;c=agx(c*uWB*uEx);vec2 e=v-.5;c*=1.-uVig*dot(e,e);c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));c=mix(uBg,c,clamp(q.a,0.,1.));
float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);o=vec4(c+(n-.5)/255.,1.);}`;
export const FS_SHADOW=`precision highp float;in vec2 vX;layout(location=0) out vec4 o;void main(){vec2 c=vec2(4.4,5.1),h=vec2(4.4,5.1),q=abs(vX-c)-h;float d=length(max(q,0.));o=vec4(0.,0.,0.,.34*pow(max(0.,1.-d/2.6),2.4));}`;
export const VS_FLAT=`precision highp float;in vec3 position;uniform mat4 modelMatrix,viewMatrix,projectionMatrix;out vec2 vX;void main(){vec4 p=modelMatrix*vec4(position,1.);vX=p.xz;gl_Position=projectionMatrix*viewMatrix*p;}`;
export const FS_RING=`precision highp float;in vec2 vX;uniform vec3 uC;uniform float uA;layout(location=0) out vec4 o;void main(){float d=distance(vX,uC.xz),w=fwidth(d);float r=smoothstep(.150-w,.150,d)*(1.-smoothstep(.172,.172+w,d)),f=(1.-smoothstep(.150,.150+w,d))*.22;float a=(r*.95+f)*uA;if(a<.004)discard;o=vec4(vec3(1.1)*a,a);}`;
