// build.mjs <out dir> <folder> <build id>: collect everything the page loads
import fs from 'fs';import path from 'path';import {execFileSync as X} from 'child_process';import * as es from 'esbuild';
const [,,D,M,B]=process.argv,O='../fl/out/',T='../fl/texw/',W=path.join(D,M);fs.mkdirSync(W+'/tex',{recursive:true});
const RD=(process.env.READY||'jp,sc,md').split(',');   // styles whose light is ready
console.log(X('node',['pack.mjs',W],{encoding:'utf8'}).trim());
for(const f of fs.readdirSync(O))if(/^(lm_.*|sky_.*|ph|plan|poster)\.webp$|^walk\.bin$/.test(f)&&(!/^lm_/.test(f)||RD.includes(f.slice(3,5))))fs.copyFileSync(O+f,W+'/'+f);
for(const f of fs.readdirSync(T))if(!/^cat/.test(f))fs.copyFileSync(T+f,W+'/tex/'+f);
await es.build({entryPoints:['src/ui.js'],bundle:true,minify:true,format:'esm',target:'es2021',outfile:W+'/app.js',legalComments:'eof'});
if(fs.existsSync(O+'photo')){fs.mkdirSync(W+'/photo',{recursive:true});for(const f of fs.readdirSync(O+'photo'))fs.copyFileSync(O+'photo/'+f,W+'/photo/'+f)}
for(const f of fs.readdirSync(W))if(/^(lm|v)_/.test(f)&&!RD.includes(f.split('_')[1]))fs.unlinkSync(W+'/'+f);
const files={};const walk=(d,p='')=>{for(const f of fs.readdirSync(d,{withFileTypes:true})){if(f.isDirectory())walk(d+'/'+f.name,p+f.name+'/');else if(f.name!=='files.json')files[p+f.name]=fs.statSync(d+'/'+f.name).size}};walk(W);fs.writeFileSync(W+'/files.json',JSON.stringify(files));
const PH=[['liv','Гостиная, день',1],['kit','Кухня: холодильник отделён от плиты'],['par','Спальня родителей'],['kid','Детская на двоих'],['desk','Стол для учёбы'],['live','Гостиная, вечер',1],['pare','Спальня, вечер'],['bath','Ванная'],['nook','Кабинет в нише'],['hall','Прихожая']];
const photos=PH.filter(p=>files['photo/'+p[0]+'.webp']).map(([f,t,w])=>`<a href="${M}/photo/${f}.webp"${w?' class="w"':''}><img src="${M}/photo/${f}.webp" alt="${t}" width="1440" height="892" loading="lazy"><span>${t}</span></a>`).join('');
const PL=[['hall','01','Прихожая','10,1',2.0,5.75],['liv','02','Кухня-гостиная','24,3',3.3,7.75],['bal','03','Балкон','3,8',9.0,5.55],['kid','04','Детская','14,8',7.0,5.65],['par','05','Спальня','14,4',4.0,2.45],['nook','06','Кабинет','3,6',7.65,2.15],['ens','','Санузел','3,4',1.0,1.1],['bath','08','Ванная','4,6',1.45,3.45]];
const bx=[-.45,-.45,9.65,10.65],plan=PL.map(([id,n,t,a,x,z])=>`<button data-go="${id}" style="left:${((x-bx[0])/(bx[2]-bx[0])*100).toFixed(2)}%;top:${((z-bx[1])/(bx[3]-bx[1])*100).toFixed(2)}%">${n?`<b>${n}</b> `:''}${t}<span>${a} м²</span></button>`).join('');
let H=fs.readFileSync('src/index.html','utf8');const cut=(a,b)=>{const n=H.replace(a,b);if(n===H)throw Error('not found '+a);H=n};
if(!photos){cut(/<section class="band">\s*<h2>Кадры<\/h2>[\s\S]*?<\/section>\s*/,'');cut(', фотореалистичные кадры.','.')}
if(RD.length===1){cut(/<div class="pan seg" id="sty"/,'<div class="pan seg" id="sty" hidden');cut(' или другой стиль отделки','');cut('день и вечер, три стиля отделки, вид','день и вечер, вид');cut('день и вечер, три стиля отделки, план','день и вечер, план');cut('Три стиля отделки, день и вечер.','День и вечер.');for(const s of['sc','md'])cut(new RegExp(`<button data-style="${s}"[\\s\\S]*?</button>`),'')}
fs.writeFileSync(D+'/index.html',H.replaceAll('__M__',M).replace('__BUILD__',B).replace('__PHOTOS__',photos).replace('__PLAN__',plan));
let s=0;for(const f in files)s+=files[f];const v=['geo.json','geo.bin','walk.bin','v_jp_day.bin','lm_jp_day_0.webp','lm_jp_day_1.webp','app.js'];console.log('total',(s/1048576).toFixed(1),'MB; first view',(v.reduce((a,f)=>a+(files[f]||0),0)/1048576).toFixed(2),'MB; app',files['app.js']>>10,'KB; tex',Object.keys(files).filter(f=>/^tex|^ph\./.test(f)).reduce((a,f)=>a+files[f],0)>>10,'KB');
