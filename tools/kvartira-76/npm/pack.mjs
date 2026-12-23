// pack.mjs: simplify, reorder and compress geometry; writes geo.json, geo.bin, v_<style>_<mode>.bin
import fs from 'fs';import {MeshoptEncoder as E,MeshoptSimplifier as Sm} from 'meshoptimizer';
const O='../fl/out/',D=process.argv[2];fs.mkdirSync(D,{recursive:true});await E.ready;await Sm.ready;
const J=JSON.parse(fs.readFileSync(O+'raw.json')),R=fs.readFileSync(O+'raw.bin'),ab=R.buffer.slice(R.byteOffset,R.byteOffset+R.length);
const f32=r=>new Float32Array(ab,r[0],r[1]),u32=r=>new Uint32Array(ab,r[0],r[1]),u8=r=>new Uint8Array(ab,r[0],r[1]);
const npy=p=>{const b=fs.readFileSync(p),h=b.readUInt16LE(8);return new Uint8Array(b.buffer.slice(b.byteOffset+10+h,b.byteOffset+b.length))};
const base=npy(O+'v_jp_day.npy');const sets=fs.readdirSync(O).filter(f=>/^v_.*\.npy$/.test(f));
const bin=[];let off=0;const put=(a,n,st)=>{const e=E.encodeVertexBuffer(a,n,st);bin.push(Buffer.from(e));const r=[off,e.length];off+=e.length;return r};
const PS=11/32767,PO=[4.6,1.2,5.0];const out=[],order=[];let t0=0,t1=0,v1=0;
for(const c of J.chunks){
  const P=f32(c.P),N=f32(c.N),U=f32(c.U),I=u8(c.I);let T=new Uint32Array(u32(c.T));const nv=c.nv;t0+=T.length/3;const V=c.V?u32(c.V):null;
  if(c.cls==='V'&&T.length>3000&&!process.env.NOSIMP){ // attributes: normal, light, palette
    const at=new Float32Array(nv*7);for(let i=0;i<nv;i++){at[i*7]=N[i*3];at[i*7+1]=N[i*3+1];at[i*7+2]=N[i*3+2];for(let k=0;k<3;k++)at[i*7+3+k]=base[V[i]*3+k]/255;at[i*7+6]=I[i]}
    const sc=Sm.getScale(P,3);const [q]=Sm.simplifyWithAttributes(T,P,3,at,7,[.25,.25,.25,.8,.8,.8,4],null,Math.floor(T.length*.3/3)*3,.0011/sc,['LockBorder']);T=q}
  const [rm,uq]=E.reorderMesh(T,true,true);  // T is rewritten in place
  const inv=new Uint32Array(uq);for(let i=0;i<nv;i++)if(rm[i]!==0xffffffff)inv[rm[i]]=i;
  let umin=[1e9,1e9],umax=[-1e9,-1e9];for(let i=0;i<uq;i++)for(let k=0;k<2;k++){const u=U[inv[i]*2+k];umin[k]=Math.min(umin[k],u);umax[k]=Math.max(umax[k],u)}
  const us=[Math.max(umax[0]-umin[0],1e-6),Math.max(umax[1]-umin[1],1e-6)];const p=new Int16Array(uq*4),n=new Int8Array(uq*4),u=new Uint16Array(uq*2);const b0=[1e9,1e9,1e9],b1=[-1e9,-1e9,-1e9];
  for(let i=0;i<uq;i++){const j=inv[i];for(let k=0;k<3;k++){const v=P[j*3+k];b0[k]=Math.min(b0[k],v);b1[k]=Math.max(b1[k],v);p[i*4+k]=Math.round((v-PO[k])/PS);n[i*4+k]=Math.round(N[j*3+k]*127)}p[i*4+3]=I[j];for(let k=0;k<2;k++)u[i*2+k]=Math.round((U[j*2+k]-umin[k])/us[k]*65535)}
  const r={r:c.room,s:c.set,c:c.cls,z:c.zone,nv:uq,ni:T.length,b:[...b0,...b1].map(x=>+x.toFixed(3)),us:[...us,...umin].map(x=>+x.toFixed(6)),P:put(new Uint8Array(p.buffer),uq,8),N:put(new Uint8Array(n.buffer),uq,4),U:put(new Uint8Array(u.buffer),uq,4)};
  if(c.U1){const a=f32(c.U1),q=new Uint16Array(uq*2);for(let i=0;i<uq;i++)for(let k=0;k<2;k++)q[i*2+k]=Math.round(a[inv[i]*2+k]*65535);r.L=put(new Uint8Array(q.buffer),uq,4)}
  if(V){r.v0=order.length;for(let i=0;i<uq;i++)order.push(V[inv[i]])}
  const w=uq<65536?2:4;const ia=w===2?new Uint16Array(T):T;const e=E.encodeIndexBuffer(new Uint8Array(ia.buffer,ia.byteOffset,ia.byteLength),T.length,w);bin.push(Buffer.from(e));r.T=[off,e.length,w];off+=e.length;t1+=T.length/3;v1+=uq;out.push(r)}
fs.writeFileSync(D+'/geo.bin',Buffer.concat(bin));
const vs={};for(const f of sets){const a=npy(O+f),q=new Uint8Array(order.length*4);for(let i=0;i<order.length;i++)for(let k=0;k<3;k++)q[i*4+k]=a[order[i]*3+k];const e=E.encodeVertexBuffer(q,order.length,4);fs.writeFileSync(D+'/'+f.replace('.npy','.bin'),e);vs[f]=e.length>>10}
fs.writeFileSync(D+'/geo.json',JSON.stringify({ps:PS,po:PO,nv:order.length,ch:out,pal:J.pal,names:J.names,walk:J.walk,walls:J.walls}));
console.log('tris',t0,'->',t1,'verts',v1,'geo',off>>10,'KB json',fs.statSync(D+'/geo.json').size>>10,'KB',vs);
