// dbg.cjs out w h  "x,z,tx,ty,tz,fov"...  free camera shots
const {chromium}=require('playwright');(async()=>{const [,,pre,w,h,...it]=process.argv;const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});const p=await b.newPage({viewport:{width:+w,height:+h}});p.on('pageerror',e=>console.log('PAGEERR',e.message.slice(0,500)));
await p.addInitScript(()=>{const s=document.createElement('style');s.textContent='.ui{display:none!important}.fig3d{height:100vh!important}header{display:none}';document.addEventListener('DOMContentLoaded',()=>document.head.append(s))});
await p.goto(process.env.URL||'http://127.0.0.1:8123/index.html');await p.waitForFunction(()=>window.kv&&window.kv.ready&&window.kv.full,null,{timeout:60000});
if(process.env.EVE){await p.evaluate(()=>document.querySelector('[data-eve="1"]').click());await p.waitForTimeout(3000)}
let n=0;for(const s of it){const a=s.split(',').map(Number);await p.evaluate(a=>{const k=window.kv;k.tr=k.look2=null;k.pos.set(a[0],a[6]||1.56,a[1]);[k.yaw,k.pitch]=k.aim([a[2],a[3],a[4]]);k.fov=k.fovT=a[5]||1;k.moved=true;k.touchView()},a);await p.waitForTimeout(250);await p.waitForFunction(()=>{const k=window.kv;return !(k.todo&&k.todo.length)&&k.acc>=4},null,{timeout:60000});await p.screenshot({path:`${pre}${n++}.jpg`,type:'jpeg',quality:90})}
await b.close()})();
