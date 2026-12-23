import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {MeshoptDecoder} from 'meshoptimizer/decoder';
import * as G from './shaders.js';

const $=s=>document.querySelector(s),clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),mix=(a,b,t)=>a+(b-a)*t,ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
const angle=(a,b)=>{let d=(b-a)%(2*Math.PI);if(d>Math.PI)d-=2*Math.PI;if(d<-Math.PI)d+=2*Math.PI;return d};
const V3=(x,y,z)=>new THREE.Vector3(x,y,z);
export const EYE=1.56,ZB=10.17;
/* rooms: name, area, box for the reflections, label point */
export const ROOMS={
  liv:{n:'Кухня-гостиная',a:24.3,b:[0,0,6.78,8.33,2.7,10.17],c:[3.55,1.35,8.2],l:[3.3,8.35]},
  kid:{n:'Детская',a:14.8,b:[3.98,0,3.0,8.33,2.7,6.5],c:[6.0,1.4,4.75],l:[5.9,4.7]},
  par:{n:'Спальня',a:14.4,b:[1.86,0,0,6.95,2.7,2.85],c:[4.3,1.45,2.2],l:[4.2,1.9]},
  nook:{n:'Кабинет',a:3.6,b:[7.05,0,0,8.33,2.7,2.85],c:[7.4,1.4,1.4],l:[7.62,1.45]},
  ens:{n:'Санузел',a:3.4,b:[0,0,.14,1.71,2.7,2.07],c:[1.2,1.4,1.1],l:[.95,1.1]},
  bath:{n:'Ванная',a:4.6,b:[.32,0,2.31,2.62,2.7,4.41],c:[1.6,1.4,3.6],l:[1.5,3.4]},
  hall:{n:'Прихожая',a:10.1,b:[0,0,3.0,3.79,2.7,6.48],c:[2.4,1.4,5.6],l:[2.1,5.6]},
  bal:{n:'Балкон',a:3.8,b:[8.6,-.5,3.6,16,8,10.1],c:[9.12,1.5,7.6],l:[9.05,5.4]},
  ext:{n:'',a:0,b:[-8,-3,-8,18,9,18],c:[10.6,1.8,7],l:null}};
/* places to go to: where to stand and what to look at */
export const SPOTS=[
  {id:'liv',n:'Гостиная',r:'liv',p:[3.35,7.75],t:[6.0,.95,8.75]},{id:'tv',n:'Стеллаж',r:'liv',p:[4.6,8.35],t:[5.35,1.2,6.8],hide:1},
  {id:'kit',n:'Кухня',r:'liv',p:[1.4,9.7],t:[1.0,.98,7.3],f:1.12},{id:'bay',n:'У окна',r:'liv',p:[6.35,8.5],t:[8.3,1.05,8.5],hide:1},
  {id:'kid',n:'Детская',r:'kid',p:[7.25,5.75],t:[4.9,.95,3.6]},{id:'desk',n:'Стол детей',r:'kid',p:[5.1,5.5],t:[8.2,.95,4.35],hide:1},
  {id:'par',n:'Спальня',r:'par',p:[6.35,2.15],t:[4.1,.75,.75]},{id:'nook',n:'Кабинет',r:'nook',p:[6.45,1.7],t:[8.2,1.05,1.75]},
  {id:'ens',n:'Санузел',r:'ens',p:[1.55,1.4],t:[.62,.95,.35],f:1.22},{id:'bath',n:'Ванная',r:'bath',p:[1.75,4.2],t:[.95,.75,2.95],f:1.15},
  {id:'hall',n:'Прихожая',r:'hall',p:[3.3,5.75],t:[.3,1.05,5.6]},{id:'bal',n:'Балкон',r:'bal',p:[9.08,6.55],t:[9.55,1.12,9.4],f:1.1}];

/* exposure by room: day, evening */
const EXPO=[{bal:.33,par:1.25,hall:1.2},{}];
export class Flat{
  constructor(cv,opt){
    this.cv=cv;this.base=opt.base;this.on=opt.on||(()=>{});this.style=opt.style;this.eve=opt.eve;this.mode='in';this.cache={};this.dirty=2;this.acc=0;this.ready=false;this.inside=true;this.top=2.7;this.side=[2.7,2.7,2.7,2.7];
    const r=this.r=new THREE.WebGLRenderer({canvas:cv,antialias:false,alpha:false,powerPreference:'high-performance',stencil:false});r.autoClear=false;r.outputColorSpace=THREE.LinearSRGBColorSpace;r.toneMapping=THREE.NoToneMapping;r.info.autoReset=false;
    this.maxS=Math.min(4,r.capabilities.maxSamples||4);this.scale=1;this.touch=matchMedia('(pointer:coarse)').matches;
    this.sc=new THREE.Scene();this.sc.matrixWorldAutoUpdate=false;this.cam=new THREE.PerspectiveCamera(60,1,.04,120);
    this.yaw=0;this.pitch=0;this.pos=V3(3.4,EYE,7.8);this.fov=1;this.vel=[0,0];this.mv=[0,0];this.keys={};
    this.U={tPal:{value:null},uPQ:{value:null},uEm:{value:V3(0,0,0)},uSpec:{value:1},uCut:{value:new THREE.Vector4(9,9,9,9)},uTop:{value:9},uKid:{value:0},uCap:{value:new THREE.Color(.05,.045,.04)},uLine:{value:V3(1,1,1)},uBulb:{value:V3(1,1,1)}};
    this.quad=new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3)));this.quad.frustumCulled=false;this.qs=new THREE.Scene();this.qs.add(this.quad);this.qc=new THREE.Camera();
    const qm=(fs,u)=>new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,vertexShader:G.VSQ,fragmentShader:fs,uniforms:u,depthTest:false,depthWrite:false});
    this.M={dec:qm(G.FS_DEC,{t:{value:null}}),copy:qm(G.FS_COPY,{t:{value:null},k:{value:1}}),down:qm(G.FS_DOWN,{t:{value:null},uF:{value:0}}),up:qm(G.FS_UP,{t:{value:null}}),out:qm(G.FS_OUT,{t:{value:null},tB:{value:null},uWB:{value:V3(1,1,1)},uBg:{value:V3(.9,.9,.88)},uEx:{value:1},uBl:{value:.05},uCon:{value:1.15},uSat:{value:1.08},uVig:{value:.18}})};
    Object.assign(this.M.copy,{blending:THREE.CustomBlending,blendSrc:THREE.ConstantAlphaFactor,blendDst:THREE.OneMinusConstantAlphaFactor,blendSrcAlpha:THREE.ConstantAlphaFactor,blendDstAlpha:THREE.OneMinusConstantAlphaFactor,transparent:true});
    this.M.up.blending=THREE.AdditiveBlending;this.M.up.transparent=true;
    const px=(a,srgb)=>{const t=new THREE.DataTexture(new Uint8Array(a),1,1);if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true;return t};
    this.gray=px([221,221,221,255],1);this.flatN=px([128,128,255,255]);this.white=px([255,255,255,255],1);
    this.orb=new OrbitControls(this.cam,cv);Object.assign(this.orb,{enabled:false,enableDamping:true,dampingFactor:.09,minDistance:5,maxDistance:34,minPolarAngle:.02,maxPolarAngle:1.28,zoomToCursor:true,rotateSpeed:.7,screenSpacePanning:false});this.orb.addEventListener('change',()=>this.touchView());
    this.orb.addEventListener('start',()=>{this.tw=null;this.own=true});
    this.bind();
    new ResizeObserver(()=>{this.size();if(this.ready&&this.mode!=='in'&&!this.own&&!this.tw){const{c,t}=this.view(this.mode);this.cam.position.copy(c.position);this.cam.quaternion.copy(c.quaternion);this.cam.fov=c.fov;this.orb.target.copy(t);this.orb.update()}if(this.ready)this.frame(performance.now(),true)}).observe(cv.parentElement);
    cv.addEventListener('webglcontextlost',e=>{e.preventDefault();this.lost=true;this.on('lost')});
  }
  touchView(){this.dirty=2;this.acc=0;this.wake()}
  wake(){if(!this.raf&&!this.lost)this.raf=requestAnimationFrame(t=>{this.raf=0;this.frame(t)})}
  /* ---------- loading ---------- */
  async load(){
    const man=await(await fetch(this.base+'files.json')).json();this.sizes=man;const v=this.style+'_'+(this.eve?'eve':'day');
    const need=['geo.json','geo.bin','walk.bin',`v_${v}.bin`,`lm_${v}_0.webp`,`lm_${v}_1.webp`];this.tot=need.reduce((a,f)=>a+(man[f]||0),0);this.got=0;
    const geo=this.bin('geo.bin'),walk=this.bin('walk.bin'),light=this.light(this.style,this.eve);this.D=await(await fetch(this.base+'geo.json')).json();
    this.pal={};for(const s in this.D.pal){const t=new THREE.DataTexture(new Float32Array(this.D.pal[s]),256,2,THREE.RGBAFormat,THREE.FloatType);t.needsUpdate=true;this.pal[s]=t}
    this.U.uPQ.value=new THREE.Vector4(...this.D.po,this.D.ps);
    await MeshoptDecoder.ready;this.build(await geo);this.nav(await walk);await light;this.apply();this.size();this.ready=true;this.go('liv',0);this.frame(performance.now(),true);this.on('ready');
    this.textures();
  }
  async bin(f){const r=await fetch(this.base+f);if(!r.ok)throw new Error(f+' '+r.status);if(!r.body)return new Uint8Array(await r.arrayBuffer());const rd=r.body.getReader(),a=[];let n=0;for(;;){const{done,value}=await rd.read();if(done)break;a.push(value);n+=value.length;this.got+=value.length;this.prog()}const o=new Uint8Array(n);let k=0;for(const c of a){o.set(c,k);k+=c.length}return o}
  prog(){if(!this.ready)this.on('progress',clamp(this.got/this.tot,0,1))}
  img(f,o={}){return new Promise((ok,no)=>new THREE.TextureLoader().load(this.base+f,t=>{t.colorSpace=o.srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;if(o.raw){t.generateMipmaps=false;t.minFilter=t.magFilter=THREE.NearestFilter}else{t.wrapS=t.wrapT=o.clamp?THREE.ClampToEdgeWrapping:THREE.RepeatWrapping;t.anisotropy=o.an||Math.min(8,this.r.capabilities.getMaxAnisotropy())}ok(t)},undefined,()=>no(new Error(f))))}
  light(s,e){const k=s+'_'+(e?'eve':'day');return this.cache[k]??=(async()=>{
      const vb=this.bin(`v_${k}.bin`),im=[0,1].map(async i=>{const t=await this.img(`lm_${k}_${i}.webp`,{raw:1});this.got+=this.sizes[`lm_${k}_${i}.webp`]||0;this.prog();return t});
      const L=[];for(const p of im){const t=await p,w=t.image.width;const rt=new THREE.WebGLRenderTarget(w,w,{type:THREE.HalfFloatType,depthBuffer:false,generateMipmaps:false});this.pass(this.M.dec,{t},rt);t.dispose();L.push(rt)}
      await MeshoptDecoder.ready;const b=await vb;while(!this.D)await new Promise(r=>setTimeout(r,10));const V=new Uint8Array(this.D.nv*4);MeshoptDecoder.decodeVertexBuffer(V,this.D.nv,4,b);return{L,V,pr:{}}})().catch(x=>{delete this.cache[k];throw x})}
  build(bin){
    const D=this.D,dec=(r,n,s,T)=>{const o=new Uint8Array(n*s);MeshoptDecoder.decodeVertexBuffer(o,n,s,bin.subarray(r[0],r[0]+r[1]));return new T(o.buffer)};
    this.ms=[];this.vl=[];this.mir=[];this.sets={};
    for(const c of D.ch){
      const g=new THREE.BufferGeometry(),n=c.nv;g.setAttribute('position',new THREE.BufferAttribute(dec(c.P,n,8,Int16Array),4));g.setAttribute('normal',new THREE.BufferAttribute(dec(c.N,n,4,Int8Array),4,true));g.setAttribute('uv',new THREE.BufferAttribute(dec(c.U,n,4,Uint16Array),2,true));
      if(c.L)g.setAttribute('uv1',new THREE.BufferAttribute(dec(c.L,n,4,Uint16Array),2,true));
      const ib=new Uint8Array(c.ni*c.T[2]);MeshoptDecoder.decodeIndexBuffer(ib,c.ni,c.T[2],bin.subarray(c.T[0],c.T[0]+c.T[1]));g.setIndex(new THREE.BufferAttribute(c.T[2]===2?new Uint16Array(ib.buffer):new Uint32Array(ib.buffer),1));
      const a=V3(c.b[0],c.b[1],c.b[2]),b=V3(c.b[3],c.b[4],c.b[5]);g.boundingBox=new THREE.Box3(a,b);g.boundingSphere=g.boundingBox.getBoundingSphere(new THREE.Sphere());
      const m=new THREE.Mesh(g);m.matrixAutoUpdate=false;m.userData=c;m.updateMatrixWorld(true);
      if(c.c==='V'){const at=new THREE.BufferAttribute(new Uint8Array(n*4),4,true);at.setUsage(THREE.DynamicDrawUsage);g.setAttribute('aL',at);this.vl.push([at,c.v0,n])}
      if(c.s==='N:mirror'){const s=b.clone().sub(a),ax=s.x<s.y&&s.x<s.z?0:2,q=ROOMS[c.r].c,mid=a.clone().add(b).multiplyScalar(.5);const N=V3(0,0,0);N.setComponent(ax,Math.sign((ax?q[2]:q[0])-(ax?mid.z:mid.x)));const P=mid.clone();P.setComponent(ax,N.getComponent(ax)>0?(ax?b.z:b.x):(ax?a.z:a.x));m.userData.pl={N,P,r:c.r};this.mir.push(m)}
      m.userData.mi=this.mat(c,0);m.userData.mo=this.mat(c,1);m.material=m.userData.mi;m.renderOrder=c.s==='N:glass'?5:0;this.ms.push(m);this.sc.add(m)}
    const flat=(fs,u,o)=>new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,vertexShader:G.VS_FLAT,fragmentShader:fs,uniforms:u,transparent:true,depthWrite:false,premultipliedAlpha:true,...o});
    this.sky=new THREE.Mesh(new THREE.BoxGeometry(2,2,2),new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,vertexShader:G.VS_SKY,fragmentShader:G.FS_SKY,uniforms:{tS:{value:this.gray},uK:{value:.6}},side:THREE.BackSide,depthWrite:false}));this.sky.frustumCulled=false;this.sky.renderOrder=3;this.sc.add(this.sky);
    this.sh=new THREE.Mesh(new THREE.PlaneGeometry(18,19).rotateX(-Math.PI/2),flat(G.FS_SHADOW,{}));this.sh.position.set(4.4,-.24,5.1);this.sh.updateMatrixWorld(true);this.sc.add(this.sh);
    {const v=[],W=D.walls.filter(w=>w[4]<=0);for(const[x1,z1,x2,z2]of W)v.push(x1,-.006,z1,x1,-.006,z2,x2,-.006,z2,x1,-.006,z1,x2,-.006,z2,x2,-.006,z1);this.caps=new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(new Float32Array(v),3)),new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,vertexShader:G.VS_FLAT,fragmentShader:G.FS_CAP,uniforms:{uCap:this.U.uCap},side:THREE.DoubleSide}));this.caps.frustumCulled=false;this.sc.add(this.caps)}
    this.ring=new THREE.Mesh(new THREE.PlaneGeometry(.5,.5).rotateX(-Math.PI/2),flat(G.FS_RING,{uC:{value:V3(0,0,0)},uA:{value:0}},{polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor}));this.ring.renderOrder=6;this.ring.visible=false;this.sc.add(this.ring);
    this.setInside(true)}
  mat(c,over){
    const U=this.U,R=ROOMS[c.r],set=c.s,def={};if(over)def.OVER=1;if(c.c[0]==='L')def.LMAP=1;if(c.c==='V')def.VLIT=1;
    const pr=this.P??={};const q=pr[c.r]??={t:{value:null},h:{value:0}};
    const u={tPal:U.tPal,uPQ:U.uPQ,uUS:{value:new THREE.Vector4(...c.us)},uCut:U.uCut,uTop:U.uTop,uKid:U.uKid,uCap:U.uCap,tPr:q.t,uHas:q.h,uB0:{value:V3(R.b[0],R.b[1],R.b[2])},uB1:{value:V3(R.b[3],R.b[4],R.b[5])},uPc:{value:V3(...R.c)}};
    const o={glslVersion:THREE.GLSL3,vertexShader:G.VS,uniforms:u,defines:def,side:over?THREE.DoubleSide:THREE.FrontSide};
    if(set==='N:glass')return new THREE.RawShaderMaterial({...o,fragmentShader:G.FS_GLASS,transparent:true,depthWrite:false,side:THREE.FrontSide,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor});
    if(set==='N:line'||set==='N:bulb'){u.uCol=set==='N:line'?U.uLine:U.uBulb;return new THREE.RawShaderMaterial({...o,fragmentShader:G.FS_LINE})}
    if(set==='N:mirror'){Object.assign(u,{tMir:{value:null},uMV:{value:new THREE.Matrix4()},uAx:{value:c.pl?.N||V3(0,0,1)},uPlan:{value:0}});return new THREE.RawShaderMaterial({...o,fragmentShader:G.FS_MIRROR})}
    const s=this.sets[set]??={d:{value:set==='ph'||set==='art'||set==='mural'?this.gray:this.gray},n:{value:this.flatN}};
    Object.assign(u,{tD:s.d,tN:s.n,tLM:c.c[0]==='L'?(this.lm??=[{value:null},{value:null}])[+c.c[1]]:undefined,uEm:U.uEm,uSpec:U.uSpec,uDet:{value:set==='art'||set==='mural'?1:1/.72},uSheen:{value:/boucle|wool|linen|waffle|rug|fur/.test(set)?.55:0},uGain:{value:over&&c.r==='ext'?.16:1}});if(!u.tLM)delete u.tLM;
    if(this.sizes[`tex/${set}_n.webp`])def.NM=1;if(set==='ph'){def.TWO=1;o.side=THREE.DoubleSide}
    return new THREE.RawShaderMaterial({...o,fragmentShader:G.FS})}
  async textures(){
    const f=this.sizes,later=()=>{this.probesDirty();this.touchView()};
    const J=Object.keys(this.sets).filter(s=>s!=='plain').map(async s=>{const p=s==='ph'?'ph.webp':`tex/${s}_c.webp`;const o={srgb:1,clamp:s==='ph'||s==='art'||s==='mural'};this.sets[s].d.value=await this.img(p,o);if(s==='floor')this.sets[s].d.value.anisotropy=this.r.capabilities.getMaxAnisotropy();this.touchView();if(f[`tex/${s}_n.webp`])this.sets[s].n.value=await this.img(`tex/${s}_n.webp`);this.touchView()});
    J.push(this.setSky());await Promise.allSettled(J);later();this.full=true;this.on('full')}
  async setSky(){const k=this.eve?'eve':'day';this.skies??={};const t=await(this.skies[k]??=this.img(`sky_${k}.webp`,{an:4}));if((this.eve?'eve':'day')===k){t.wrapT=THREE.ClampToEdgeWrapping;this.sky.material.uniforms.tS.value=t;this.probesDirty();this.touchView()}}
  /* ---------- style and time of day ---------- */
  async look(style,eve){this.want=style+eve;await this.light(style,eve);if(this.want!==style+eve)return false;this.on('swap');this.style=style;this.eve=eve;this.apply();this.setSky();this.touchView();
    const keep=[style+'_'+(eve?'eve':'day')];for(const k of Object.keys(this.cache))if(!keep.includes(k)&&Object.keys(this.cache).length>(this.touch?2:4)){const c=this.cache[k];delete this.cache[k];c.then(c=>{c.L.forEach(t=>t.dispose());Object.values(c.pr).forEach(t=>t.dispose())}).catch(()=>{});break}
    return true}
  async apply(){
    const k=this.style+'_'+(this.eve?'eve':'day'),c=this.cur=await this.cache[k];this.lm.forEach((u,i)=>u.value=c.L[i].texture);for(const[a,o,n]of this.vl){a.array.set(c.V.subarray(o*4,(o+n)*4));a.needsUpdate=true}
    this.U.tPal.value=this.pal[this.style];const e=this.eve;this.U.uEm.value.set(...(e?[2.6,1.75,1.0]:[.0,.0,.0]));this.U.uLine.value.set(...(e?[7,5.4,3.7]:[1.25,1.16,1.0]));this.U.uBulb.value.set(...(e?[13,9.4,6]:[1.3,1.2,1.05]));
    const o=this.M.out.uniforms;this.ex=e?2.5:3.3;o.uWB.value.set(...(e?[.98,1,1.05]:[1,1,1]));o.uBl.value=e?.09:.035;o.uCon.value=1.25;o.uSat.value=1.2;this.sky.material.uniforms.uK.value=e?.4:.78;
    for(const r in this.P){const t=c.pr[r];this.P[r].t.value=t?t.texture:null;this.P[r].h.value=t?1:0}this.todo=Object.keys(this.P).filter(r=>!c.pr[r]);if(this.full)this.probesDirty();this.touchView()}
  gain(){return this.mode==='in'&&!this.tw?(EXPO[this.eve?1:0][this.room]||1):1}
  probesDirty(){if(this.P)this.todo=Object.keys(this.P)}
  setBg(c){this.M.out.uniforms.uBg.value.set(c[0],c[1],c[2]);this.touchView()}
  setInside(v){this.inside=v;for(const m of this.ms){m.material=v?m.userData.mi:m.userData.mo;m.visible=v||m.userData.z!=='c'}this.sky.visible=v;this.sh.visible=this.caps.visible=!v}
  /* a reflection cube of one room, taken from the scene itself */
  probe(r){
    const c=this.cur;if(!c)return;const N=this.touch?128:256;let rt=c.pr[r];if(!rt){rt=c.pr[r]=new THREE.WebGLCubeRenderTarget(N,{type:THREE.HalfFloatType,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter})}
    const was=this.inside,rg=this.ring.visible,mv=this.mir.map(m=>m.visible);this.setInside(true);this.ring.visible=false;this.U.uSpec.value=0;const k=this.sky.material.uniforms.uK,k0=k.value;k.value=this.eve?.6:2.2;
    const h=[];for(const q in this.P){h.push([q,this.P[q].h.value,this.P[q].t.value]);this.P[q].h.value=0;this.P[q].t.value=null}
    const cc=this.cc??=new THREE.CubeCamera(.05,40,rt);cc.renderTarget=rt;cc.position.set(...ROOMS[r].c);cc.updateMatrixWorld(true);this.r.setClearColor(0,1);this.r.autoClear=true;cc.update(this.r,this.sc);this.r.autoClear=false;
    this.U.uSpec.value=1;k.value=k0;for(const[q,v,x]of h){this.P[q].h.value=v;this.P[q].t.value=x}this.P[r].t.value=rt.texture;this.P[r].h.value=1;this.mir.forEach((m,i)=>m.visible=mv[i]);this.ring.visible=rg;this.setInside(was)}
  /* ---------- drawing ---------- */
  size(){const p=this.cv.parentElement,w=Math.max(2,p.clientWidth),h=Math.max(2,p.clientHeight),d=Math.min(devicePixelRatio||1,2)*this.scale;this.w=w;this.h=h;const W=Math.round(w*d),H=Math.round(h*d);if(this.W===W&&this.H===H)return;this.W=W;this.H=H;this.r.setPixelRatio(1);this.r.setSize(W,H,false);
    for(const k of['A','C'])this[k]?.dispose();this.bl?.forEach(t=>t.dispose());const o={type:THREE.HalfFloatType,generateMipmaps:false};this.A=new THREE.WebGLRenderTarget(W,H,{...o,samples:this.maxS});this.C=new THREE.WebGLRenderTarget(W,H,{...o,depthBuffer:false});this.bl=[];let a=W,b=H;for(let i=0;i<6;i++){a=Math.max(2,a>>1);b=Math.max(2,b>>1);this.bl.push(new THREE.WebGLRenderTarget(a,b,{...o,depthBuffer:false}))}
    this.cam.aspect=w/h;this.acc=0;this.dirty=2}
  pass(m,u,rt){for(const k in u)m.uniforms[k].value=u[k];this.quad.material=m;this.r.setRenderTarget(rt);this.r.render(this.qs,this.qc)}
  mirror(){ // one planar reflection: the largest mirror in the view of this room
    let best=null,bs=0;for(const m of this.mir){const p=m.userData.pl,v=this.cam.position.clone().sub(p.P);for(const k of['mi'])m.userData[k].uniforms.uPlan.value=0;if(!this.inside||!m.visible)continue;const d=v.dot(p.N),l=v.length();if(d<.03||l>7.5)continue;this.fr.intersectsSphere(m.geometry.boundingSphere)&&(l=>{const s=m.geometry.boundingSphere.radius*d/l/l/l;if(s>bs){bs=s;best=m}})(l)}
    if(!best||bs<.008)return;const{N,P}=best.userData.pl,c=this.cam,q=this.mc??=new THREE.PerspectiveCamera();this.mt??=new THREE.WebGLRenderTarget(this.touch?640:1024,this.touch?640:1024,{type:THREE.HalfFloatType,samples:this.maxS,generateMipmaps:false});
    const ref=v=>v.clone().sub(N.clone().multiplyScalar(2*v.clone().sub(P).dot(N))),e=ref(c.position),dir=V3(0,0,-1).applyQuaternion(c.quaternion),up=V3(0,1,0).applyQuaternion(c.quaternion),rf=a=>a.sub(N.clone().multiplyScalar(2*a.dot(N)));
    q.position.copy(e);q.up.copy(rf(up));q.lookAt(e.clone().add(rf(dir)));q.near=c.near;q.far=c.far;q.updateMatrixWorld(true);q.projectionMatrix.copy(c.projectionMatrix);const MV=new THREE.Matrix4().multiplyMatrices(q.projectionMatrix,q.matrixWorldInverse);
    const pl=new THREE.Plane().setFromNormalAndCoplanarPoint(N,P.clone().addScaledVector(N,.004)).applyMatrix4(q.matrixWorldInverse),cp=new THREE.Vector4(pl.normal.x,pl.normal.y,pl.normal.z,pl.constant),pm=q.projectionMatrix,z=new THREE.Vector4((Math.sign(cp.x)+pm.elements[8])/pm.elements[0],(Math.sign(cp.y)+pm.elements[9])/pm.elements[5],-1,(1+pm.elements[10])/pm.elements[14]);cp.multiplyScalar(2/cp.dot(z));pm.elements[2]=cp.x;pm.elements[6]=cp.y;pm.elements[10]=cp.z+1;pm.elements[14]=cp.w;q.projectionMatrixInverse.copy(pm).invert();
    best.visible=false;const rg=this.ring.visible;this.ring.visible=false;this.r.setRenderTarget(this.mt);this.r.setClearColor(0,1);this.r.clear();this.r.render(this.sc,q);best.visible=true;this.ring.visible=rg;const u=best.userData.mi.uniforms;u.tMir.value=this.mt.texture;u.uMV.value.copy(MV);u.uPlan.value=1}
  draw(){
    const r=this.r,c=this.cam,n=this.acc;r.info.reset();
    if(n>0){const h=(i,b)=>{let f=1,q=0;while(i>0){f/=b;q+=f*(i%b);i=Math.floor(i/b)}return q};c.setViewOffset(this.W,this.H,h(n,2)-.5,h(n,3)-.5,this.W,this.H)}else c.clearViewOffset();c.updateProjectionMatrix();c.updateMatrixWorld(true);
    this.fr??=new THREE.Frustum();this.fr.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse));this.mirror();
    r.setRenderTarget(this.A);r.setClearColor(0,0);r.clear();r.render(this.sc,c);
    this.M.copy.blendAlpha=1/(n+1);this.pass(this.M.copy,{t:this.A.texture,k:1},this.C);
    let s=this.C;this.bl.forEach((t,i)=>{this.pass(this.M.down,{t:s.texture,uF:i?0:1},t);s=t});for(let i=this.bl.length-1;i>0;i--)this.pass(this.M.up,{t:this.bl[i].texture},this.bl[i-1]);
    this.pass(this.M.out,{t:this.C.texture,tB:this.bl[0].texture},null);this.acc++}
  frame(t,force){
    if(this.lost)return;const dt=clamp((t-(this.lt||t))/1000,0,.05);this.rd=clamp((t-(this.lt||t))/1000,0,.2);this.lt=t;if(!this.ready)return;const t0=performance.now();
    const gt=Math.log(this.gain());this.lg??=gt;let ad=false;if(Math.abs(gt-this.lg)>.01){this.lg=dt?mix(this.lg,gt,1-Math.exp(-dt*3.2)):gt;ad=true;this.dirty=2;this.acc=Math.min(this.acc,2)}
    this.M.out.uniforms.uEx.value=this.ex*Math.exp(this.lg);
    const moving=this.step(dt,t);if(moving){this.acc=0;this.dirty=2}
    if(this.todo?.length&&!moving&&(this.acc>0||this.prio)){const i=Math.max(0,this.todo.indexOf(this.room));this.probe(this.todo.splice(i,1)[0]);this.acc=0;this.dirty=2}
    if(moving&&!force)this.pace(t);else this.slow=0;
    if(this.dirty>0||force||this.acc<this.nA()){this.draw();this.dirty=0;this.on('frame')}
    if(moving||ad||this.acc<this.nA()||this.todo?.length)this.wake();else{if(this.scale<1){this.scale=1;this.size();this.wake()}this.lt=0}}
  nA(){return this.touch?10:16}
  pace(t){const d=t-(this.pt||t);this.pt=t;if(d<=0||d>400)return;this.slow=mix(this.slow||16,d,.12);if(this.slow>30&&this.scale>.5){this.scale=Math.max(.5,this.scale-.17);this.slow=16;this.size()}}
  /* ---------- walking ---------- */
  nav(b){const[X,Z,s,W,H]=this.D.walk;this.nv={X,Z,s,W,H,h:new Float32Array(b.length),w:new Uint8Array(b.length)};for(let i=0;i<b.length;i++){this.nv.h[i]=(b[i]&127)/40;this.nv.w[i]=b[i]>>7}}
  cell(x,z){const n=this.nv;return[Math.floor((x-n.X)/n.s),Math.floor((z-n.Z)/n.s)]}
  can(x,z){const n=this.nv,[i,j]=this.cell(x,z);return i>=0&&j>=0&&i<n.W&&j<n.H&&n.w[j*n.W+i]===1}
  hAt(x,z){const n=this.nv,[i,j]=this.cell(x,z);return i<0||j<0||i>=n.W||j>=n.H?-9:n.h[j*n.W+i]}
  near(x,z,max=2.5){if(this.can(x,z))return[x,z];const n=this.nv,[i,j]=this.cell(x,z);let b=null,bd=(max/n.s)**2;const R=Math.ceil(max/n.s);for(let a=-R;a<=R;a++)for(let c=-R;c<=R;c++){const u=i+a,v=j+c,d=a*a+c*c;if(d<bd&&u>=0&&v>=0&&u<n.W&&v<n.H&&n.w[v*n.W+u]){bd=d;b=[n.X+(u+.5)*n.s,n.Z+(v+.5)*n.s]}}return b}
  los(a,b){const d=Math.hypot(b[0]-a[0],b[1]-a[1]),k=Math.ceil(d/.03);for(let i=1;i<k;i++)if(!this.can(mix(a[0],b[0],i/k),mix(a[1],b[1],i/k)))return false;return true}
  path(a,b){ // A* on the walk map, then shortened and rounded
    const n=this.nv;a=this.near(...a);b=this.near(...b);if(!a||!b)return null;if(this.los(a,b))return[a,b];const id=(p)=>{const[i,j]=this.cell(...p);return j*n.W+i},S=id(a),E=id(b),g=new Float64Array(n.W*n.H).fill(1e9),dn=new Uint8Array(n.W*n.H),f=new Int32Array(n.W*n.H).fill(-1),hp=[];const ex=E%n.W,ey=(E/n.W)|0,hu=i=>Math.hypot(i%n.W-ex,((i/n.W)|0)-ey);
    const push=(k,i)=>{hp.push([k,i]);let c=hp.length-1;while(c){const p=(c-1)>>1;if(hp[p][0]<=hp[c][0])break;[hp[p],hp[c]]=[hp[c],hp[p]];c=p}},pop=()=>{const r=hp[0],l=hp.pop();if(hp.length){hp[0]=l;let c=0;for(;;){let m=2*c+1;if(m>=hp.length)break;if(m+1<hp.length&&hp[m+1][0]<hp[m][0])m++;if(hp[c][0]<=hp[m][0])break;[hp[m],hp[c]]=[hp[c],hp[m]];c=m}}return r};
    g[S]=0;push(hu(S),S);while(hp.length){const[,i]=pop();if(i===E)break;if(dn[i])continue;dn[i]=1;const x=i%n.W,y=(i/n.W)|0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const u=x+dx,v=y+dy;if(u<0||v<0||u>=n.W||v>=n.H)continue;const k=v*n.W+u;if(!n.w[k])continue;let near=0;for(const[p,q]of[[2,0],[-2,0],[0,2],[0,-2]])if(!n.w[clamp(v+q,0,n.H-1)*n.W+clamp(u+p,0,n.W-1)])near++;const c=g[i]+Math.hypot(dx,dy)*(1+near*.35);if(c<g[k]){g[k]=c;f[k]=i;push(c+hu(k),k)}}}
    if(f[E]<0)return null;let p=[];for(let i=E;i>=0;i=f[i]){p.push([n.X+(i%n.W+.5)*n.s,n.Z+(((i/n.W)|0)+.5)*n.s]);if(i===S)break}p.reverse();p[0]=a;p[p.length-1]=b;const o=[p[0]];let i=0;while(i<p.length-1){let j=p.length-1;while(j>i+1&&!this.los(p[i],p[j]))j--;o.push(p[j]);i=j}
    let q=o;for(let k=0;k<3;k++){const r=[q[0]];for(let i=1;i<q.length-1;i++){const A=q[i-1],B=q[i],C=q[i+1],u=[mix(A[0],B[0],.75),mix(A[1],B[1],.75)],v=[mix(B[0],C[0],.25),mix(B[1],C[1],.25)];if(this.los(u,v)&&this.can(...u)&&this.can(...v))r.push(u,v);else r.push(B)}r.push(q[q.length-1]);q=r}return q}
  walk(to,o={}){const p=this.path([this.pos.x,this.pos.z],to);if(!p){return false}const L=[0];for(let i=1;i<p.length;i++)L.push(L[i-1]+Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]));const len=L[L.length-1];this.vel=[0,0];
    this.tr={p,L,len,t:0,T:clamp(len/(o.fast?4:1.9)+.25,.35,o.fast?3:4.5),look:o.look,turn:o.fast||false};this.on('move');this.wake();return true}
  at(s){const{p,L}=this.tr;let i=1;while(i<L.length-1&&L[i]<s)i++;const k=clamp((s-L[i-1])/Math.max(L[i]-L[i-1],1e-6),0,1);return[mix(p[i-1][0],p[i][0],k),mix(p[i-1][1],p[i][1],k)]}
  aim(t,p=this.pos){const d=V3(...t).sub(p);return[Math.atan2(-d.x,-d.z),Math.atan2(d.y,Math.hypot(d.x,d.z))]}
  baseFov(){const a=this.cam.aspect;return a>=1.2?clamp(2*Math.atan(Math.tan(39*Math.PI/180)/a)*180/Math.PI,44,64):mix(76,62,clamp((a-.5)/.7,0,1))}
  go(id,T=1){const s=SPOTS.find(q=>q.id===id);if(!s)return;if(this.tr?.id===id)T=0;const q=this.near(...s.p)||s.p,fv=s.f||1;this.fovT=fv;this.spot={id,x:q[0],z:q[1]};
    if(this.mode!=='in'){this.toIn(q,this.aim(s.t,V3(q[0],EYE,q[1])),fv);return}
    if(!T||matchMedia('(prefers-reduced-motion:reduce)').matches){this.tr=null;this.pos.set(q[0],EYE,q[1]);[this.yaw,this.pitch]=this.aim(s.t);this.fov=fv;this.touchView();this.on('move');return}
    if(this.walk(q,{fast:true,look:s.t}))this.tr.id=id;else{this.pos.set(q[0],EYE,q[1]);[this.yaw,this.pitch]=this.aim(s.t);this.touchView()}}
  turnTo(t){const[y,p]=this.aim(t);this.look2=[y,p];this.wake()}
  roomAt(x,z){let b=null;for(const r in ROOMS){if(r==='ext')continue;const q=ROOMS[r].b;if(x>=q[0]-.1&&x<=Math.min(q[3],9.5)+.1&&z>=q[2]-.1&&z<=q[5]+.1){b=r;if(r!=='par')break}}return b}
  step(dt,now){
    const o=this.orb;let mv=false;
    if(this.tw){const w=this.tw;w.t+=this.rd/w.T;const k=ease(clamp(w.t,0,1));this.cam.position.lerpVectors(w.a.p,w.b.p,k);this.cam.quaternion.slerpQuaternions(w.a.q,w.b.q,k);this.cam.fov=mix(w.a.f,w.b.f,k);const ins=this.cam.position.y<2.58;if(ins!==this.inside)this.setInside(ins);if(w.t>=1){this.tw=null;w.end&&w.end()}mv=true}
    if(this.mode!=='in'){
      if(!this.tw&&o.enabled){const y=performance.now();mv=o.update()||mv}
      const d=V3(this.cam.position.x-4.45,this.cam.position.y,this.cam.position.z-5.1),hz=Math.hypot(d.x,d.z),el=Math.atan2(d.y,hz),lo=Math.min(1,this.top),on=el<1.25;const T=this.mode==='plan'?[9,9,9,9]:[on&&d.x/hz<-.3?lo:9,on&&d.x/hz>.3?lo:9,on&&d.z/hz<-.3?lo:9,on&&d.z/hz>.3?lo:9];const u=this.U.uCut.value,cv=[u.x,u.y,u.z,u.w].map((c,i)=>{const t=Math.min(T[i],2.75);c=Math.min(c,2.75);const n=Math.abs(t-c)<.004?t:mix(c,t,1-Math.exp(-dt*9));if(n!==c)mv=true;return n});u.set(...cv);const tt=this.mode==='plan'?1.25:this.top>=2.69?2.75:this.top;let c=Math.min(this.U.uTop.value,2.75);const nt=Math.abs(tt-c)<.004?tt:mix(c,tt,1-Math.exp(-dt*9));if(nt!==c)mv=true;this.U.uTop.value=nt;this.U.uKid.value=this.mode==='plan'?1.95:0;
      return mv}
    if(this.tw)return true;
    // path
    if(this.tr){const r=this.tr;r.t+=this.rd/r.T;const k=clamp(r.t,0,1),e=k<.5?2*k*k:1-2*(1-k)*(1-k),s=e*r.len,p=this.at(s);this.pos.x=p[0];this.pos.z=p[1];
      if(r.turn){const left=r.len-s,q=this.at(Math.min(r.len,s+.9));let y=this.yaw,pt=-.05;if(left>1.5&&Math.hypot(q[0]-p[0],q[1]-p[1])>.05){y=Math.atan2(-(q[0]-p[0]),-(q[1]-p[1]))}else if(r.look)[y,pt]=this.aim(r.look);const g=1-Math.exp(-this.rd*4.8);this.yaw+=angle(this.yaw,y)*g;this.pitch+=(pt-this.pitch)*g}
      if(r.t>=1){this.tr=null;if(r.look)this.look2=this.aim(r.look)}mv=true;this.on('move')}
    if(this.look2){const g=1-Math.exp(-this.rd*5),a=angle(this.yaw,this.look2[0]),b=this.look2[1]-this.pitch;this.yaw+=a*g;this.pitch+=b*g;if(Math.abs(a)+Math.abs(b)<.002)this.look2=null;mv=true}
    // keys
    const K=this.keys,f=(K.KeyW||K.ArrowUp?1:0)-(K.KeyS||K.ArrowDown?1:0),r=(K.KeyD?1:0)-(K.KeyA?1:0),tn=(K.ArrowLeft||K.KeyQ?1:0)-(K.ArrowRight||K.KeyE?1:0),sp=K.ShiftLeft?3.2:1.9;
    if(f||r||tn){this.tr=null;this.look2=null}
    const c=Math.cos(this.yaw),s=Math.sin(this.yaw),l=Math.hypot(f,r)||1,tx=(-s*f+c*r)/l*sp,tz=(-c*f-s*r)/l*sp,g=1-Math.exp(-dt*9);this.mv[0]+=(tx-this.mv[0])*g;this.mv[1]+=(tz-this.mv[1])*g;
    if(Math.hypot(...this.mv)>.01){const x=this.pos.x+this.mv[0]*dt,z=this.pos.z+this.mv[1]*dt;if(this.can(x,z)){this.pos.x=x;this.pos.z=z}else if(this.can(x,this.pos.z)){this.pos.x=x}else if(this.can(this.pos.x,z)){this.pos.z=z}mv=true;this.on('move')}else this.mv=[0,0];
    if(tn){this.yaw+=tn*1.7*dt;mv=true}
    // inertia of the drag
    if(!this.drag&&Math.hypot(...this.vel)>.02){this.yaw+=this.vel[0]*dt;this.pitch+=this.vel[1]*dt;const q=Math.exp(-dt*5.5);this.vel[0]*=q;this.vel[1]*=q;mv=true}else if(!this.drag)this.vel=[0,0];
    this.pitch=clamp(this.pitch,-1.25,1.2);if(this.fovT!==undefined&&Math.abs(this.fovT-this.fov)>.002){this.fov=mix(this.fov,this.fovT,1-Math.exp(-dt*10));mv=true}
    if(this.moved){this.moved=false;mv=true}
    this.pose();return mv}
  pose(){this.cam.position.copy(this.pos);this.cam.quaternion.setFromEuler(new THREE.Euler(this.pitch,this.yaw,0,'YXZ'));this.cam.fov=clamp(this.baseFov()*this.fov,16,88);const r=this.roomAt(this.pos.x,this.pos.z);if(r&&r!==this.room){this.room=r;this.on('room',r)}}
  /* ---------- modes ---------- */
  view(m){ // camera for 'top' and 'plan': the flat fills the part of the picture that is free of controls
    const a=this.w/this.h,c=new THREE.PerspectiveCamera(m==='plan'?16:32,a,.5,200),t=V3(4.65,m==='plan'?0:.9,5.08),dir=m==='plan'?V3(0,1,.0001):V3(a<1?.18:.36,1.06,a<1?.8:.92).normalize();
    const q=this.pad?.()||{t:0,b:0,l:0,r:0},X=[-1+2*q.l/this.w,1-2*q.r/this.w],Y=[-1+2*q.b/this.h,1-2*q.t/this.h],tn=Math.tan(c.fov*Math.PI/360),B=[];for(const x of[-.32,9.68])for(const z of[-.28,10.44])for(const y of m==='plan'?[0]:[0,2.7])B.push(V3(x,y,z));
    let d=30;c.position.copy(t).addScaledVector(dir,d);c.lookAt(t);const R=V3(1,0,0).applyQuaternion(c.quaternion),U=V3(0,1,0).applyQuaternion(c.quaternion);
    for(let i=0;i<14;i++){c.position.copy(t).addScaledVector(dir,d);c.updateMatrixWorld(true);c.updateProjectionMatrix();let x0=9,x1=-9,y0=9,y1=-9;for(const p of B){const v=p.clone().project(c);x0=Math.min(x0,v.x);x1=Math.max(x1,v.x);y0=Math.min(y0,v.y);y1=Math.max(y1,v.y)}
      d*=Math.max((x1-x0)/(X[1]-X[0]),(y1-y0)/(Y[1]-Y[0]));t.addScaledVector(R,((x0+x1)/2-(X[0]+X[1])/2)*d*tn*a).addScaledVector(U,((y0+y1)/2-(Y[0]+Y[1])/2)*d*tn)}
    c.position.copy(t).addScaledVector(dir,d);if(m!=='plan')t.addScaledVector(dir,-t.y/dir.y);c.lookAt(t);return{c,t}}
  setMode(m){if(m===this.mode&&!this.tw)return;const was=this.mode;this.tr=null;this.look2=null;this.vel=[0,0];this.ring.visible=false;
    if(m==='in'){const q=this.near(this.pos.x,this.pos.z)||[3.4,7.8];this.toIn(q,[this.yaw,0]);return}
    this.mode=m;this.own=false;const{c,t}=this.view(m);this.orb.enabled=false;this.fly({p:c.position.clone(),q:c.quaternion.clone(),f:c.fov},was==='in'?1.35:.9,()=>{this.orb.target.copy(t);this.orb.enableRotate=m==='top';this.orb.enabled=true;this.orb.minDistance=m==='plan'?16:4.5;this.orb.maxDistance=c.position.distanceTo(t)*1.6;this.orb.touches={ONE:m==='plan'?THREE.TOUCH.PAN:THREE.TOUCH.ROTATE,TWO:THREE.TOUCH.DOLLY_PAN};this.orb.mouseButtons={LEFT:m==='plan'?THREE.MOUSE.PAN:THREE.MOUSE.ROTATE,MIDDLE:THREE.MOUSE.DOLLY,RIGHT:THREE.MOUSE.PAN};this.orb.update();this.touchView()});this.on('mode',m)}
  fly(b,T,end){this.tw={a:{p:this.cam.position.clone(),q:this.cam.quaternion.clone(),f:this.cam.fov},b,t:0,T:matchMedia('(prefers-reduced-motion:reduce)').matches?.01:T,end};this.wake()}
  toIn(q,[yaw,pitch],fv=1){this.orb.enabled=false;this.pos.set(q[0],EYE,q[1]);this.yaw=yaw;this.pitch=pitch;this.fov=this.fovT=fv;this.mode='in';this.on('mode','in');const e=new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch,yaw,0,'YXZ'));this.fly({p:this.pos.clone(),q:e,f:clamp(this.baseFov()*fv,16,88)},1.5,()=>{this.setInside(true);this.pose();this.on('move');this.touchView()})}
  setTop(v){this.top=v;if(this.mode==='in')this.setMode('top');this.touchView()}
  /* ---------- pointer ---------- */
  ray(x,y){const b=this.cv.getBoundingClientRect(),v=V3((x-b.left)/b.width*2-1,-(y-b.top)/b.height*2+1,.5);this.cam.clearViewOffset();this.cam.updateProjectionMatrix();v.unproject(this.cam).sub(this.cam.position).normalize();return v}
  pick(x,y){ // walk along the ray over the height map
    const d=this.ray(x,y),o=this.cam.position;for(let s=.15;s<13;s+=.03){const p=[o.x+d.x*s,o.y+d.y*s,o.z+d.z*s];if(p[1]>2.7)return null;const h=this.hAt(p[0],p[2]);if(p[1]<=.03)return{k:'floor',p};if(h>.085&&p[1]<=h)return{k:'thing',p}}return null}
  bind(){
    const c=this.cv,P=new Map();let d0=0,f0=1,st=null;
    c.addEventListener('pointerdown',e=>{if(e.button>0&&this.mode==='in')return;c.focus({preventScroll:true});P.set(e.pointerId,[e.clientX,e.clientY]);if(P.size===1)st={x:e.clientX,y:e.clientY,t:performance.now(),m:0,id:e.pointerId};else if(st)st.m=99;if(this.mode!=='in')return;try{c.setPointerCapture(e.pointerId)}catch(_){}this.drag=true;this.vel=[0,0];this.look2=null;if(P.size===2){const[a,b]=[...P.values()];d0=Math.hypot(a[0]-b[0],a[1]-b[1]);f0=this.fov}this.lm0=performance.now()});
    c.addEventListener('pointermove',e=>{const q=P.get(e.pointerId);if(!q){if(this.mode==='in'&&e.pointerType==='mouse'&&this.ready)this.hover(e.clientX,e.clientY);return}const dx=e.clientX-q[0],dy=e.clientY-q[1];if(st&&e.pointerId===st.id)st.m=Math.max(st.m,Math.hypot(e.clientX-st.x,e.clientY-st.y));P.set(e.pointerId,[e.clientX,e.clientY]);if(this.mode!=='in')return;
      if(P.size===2){const[a,b]=[...P.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]);this.fov=this.fovT=clamp(f0*d0/Math.max(d,10),.35,1.25);this.moved=true;this.wake();return}
      if(st&&st.m<5)return;if(this.tr)this.tr.turn=false;const k=this.cam.fov*Math.PI/180/this.h*1.15,t=performance.now(),dt=Math.max((t-this.lm0)/1000,.004);this.lm0=t;this.yaw+=dx*k;this.pitch=clamp(this.pitch+dy*k,-1.25,1.2);this.vel=[mix(this.vel[0],clamp(dx*k/dt,-5,5),.5),mix(this.vel[1],clamp(dy*k/dt,-4,4),.5)];this.moved=true;this.ring.visible=false;this.wake()});
    const up=e=>{if(!P.delete(e.pointerId))return;if(P.size===0){this.drag=false;if(performance.now()-this.lm0>90)this.vel=[0,0];if(st&&st.m<7&&performance.now()-st.t<450&&e.type==='pointerup')this.tap(e.clientX,e.clientY);st=null;this.wake()}};c.addEventListener('pointerup',up);c.addEventListener('pointercancel',up);
    c.addEventListener('pointerleave',()=>{if(this.ring?.visible&&!this.tr){this.ring.visible=false;this.touchView()}});
    c.addEventListener('wheel',e=>{if(this.mode!=='in')return;e.preventDefault();this.fovT=clamp((this.fovT??1)*Math.exp(e.deltaY*(e.ctrlKey?.008:.0011)),.35,1.25);this.wake()},{passive:false});
    c.addEventListener('contextmenu',e=>e.preventDefault());
    const code=/^(Key[WASDQE]|Arrow(Up|Down|Left|Right)|ShiftLeft)$/;c.addEventListener('keydown',e=>{if(this.mode!=='in'||!code.test(e.code)||e.ctrlKey||e.metaKey||e.altKey)return;e.preventDefault();this.keys[e.code]=true;this.wake()});c.addEventListener('keyup',e=>{delete this.keys[e.code]});c.addEventListener('blur',()=>{this.keys={}})}
  hover(x,y){if(this.tr||this.drag)return;const h=this.pick(x,y),q=h&&h.k==='floor'&&this.near(h.p[0],h.p[2],.45);if(q){this.mark(q)}else if(this.ring.visible){this.ring.visible=false;this.dirty=2;this.acc=0;this.wake()}this.cv.style.cursor=q?'pointer':h?'zoom-in':'grab'}
  mark(q){const u=this.ring.material.uniforms;this.ring.position.set(q[0],.022,q[1]);u.uC.value.copy(this.ring.position);u.uA.value=.85;this.ring.updateMatrixWorld(true);this.ring.visible=true;this.touchView()}
  tap(x,y){
    if(!this.ready)return;if(this.mode!=='in'){const d=this.ray(x,y),o=this.cam.position;if(d.y>-.05)return;const s=(o.y-.5)/-d.y,X=o.x+d.x*s,Z=o.z+d.z*s,r=this.roomAt(X,Z);if(!r)return;const q=this.near(X,Z,1.6);if(!q)return;const t=SPOTS.find(k=>k.r===r);this.toIn(q,this.aim([mix(t.t[0],ROOMS[r].l[0],.35),1.0,mix(t.t[2],ROOMS[r].l[1],.35)],V3(q[0],EYE,q[1])));return}
    const h=this.pick(x,y);if(!h)return;if(h.k==='floor'){const q=this.near(h.p[0],h.p[2],.8);if(q){this.mark(q);this.walk(q)}return}
    // a thing: come closer and look at it
    const p=h.p,o=this.pos,l=Math.hypot(p[0]-o.x,p[2]-o.z);if(l<1.5){this.turnTo(p);return}const k=Math.max(0,l-1.35)/l,q=this.near(mix(o.x,p[0],k),mix(o.z,p[2],k),1.2);if(q){this.mark(q);this.walk(q,{look:p})}}
  /* a small picture of the flat from above for the minimap */
  shot(W,H,box){const c=new THREE.OrthographicCamera(-(box[2]-box[0])/2,(box[2]-box[0])/2,(box[3]-box[1])/2,-(box[3]-box[1])/2,.1,60);c.position.set((box[0]+box[2])/2,30,(box[1]+box[3])/2);c.up.set(0,0,-1);c.lookAt(c.position.x,0,c.position.z);c.updateMatrixWorld(true);
    const o={type:THREE.HalfFloatType,generateMipmaps:false},a=new THREE.WebGLRenderTarget(W,H,{...o,samples:this.maxS}),b=new THREE.WebGLRenderTarget(W,H,{generateMipmaps:false,depthBuffer:false}),was=this.inside,u=this.U,cu=u.uCut.value.clone(),tp=u.uTop.value,rg=this.ring.visible;this.setInside(false);this.sh.visible=false;this.ring.visible=false;u.uCut.value.set(9,9,9,9);u.uTop.value=1.25;const kd=u.uKid.value;u.uKid.value=1.95;
    this.r.setRenderTarget(a);this.r.setClearColor(0,0);this.r.clear();this.r.render(this.sc,c);const m=this.M.out,v=m.uniforms.uVig.value,bl=m.uniforms.uBl.value;m.uniforms.uVig.value=0;m.uniforms.uBl.value=0;this.pass(m,{t:a.texture,tB:this.bl[0].texture},b);m.uniforms.uVig.value=v;m.uniforms.uBl.value=bl;const px=new Uint8ClampedArray(W*H*4);this.r.readRenderTargetPixels(b,0,0,W,H,px);a.dispose();b.dispose();u.uCut.value.copy(cu);u.uTop.value=tp;u.uKid.value=kd;this.ring.visible=rg;this.setInside(was);this.touchView();
    const im=new ImageData(W,H);for(let y=0;y<H;y++)im.data.set(px.subarray((H-1-y)*W*4,(H-y)*W*4),y*W*4);return im}
  project(x,y,z){const v=V3(x,y,z).project(this.cam);return[(v.x*.5+.5)*this.w,(-v.y*.5+.5)*this.h,v.z]}
}
