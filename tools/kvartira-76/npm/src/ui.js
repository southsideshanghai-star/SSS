import {Flat,SPOTS,ROOMS} from './app.js';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const STY={
  jp:{n:'Японди',d:'Японди в тёмной гамме: дымчатый дуб ёлочкой, тёплые серо-бежевые стены, тёмный шалфей и терракота, бумажные светильники.',pal:[['Пол','дымчатый дуб','#8d7153'],['Стены','тёплый серо-бежевый','#e4ddd2'],['Кухня','тёмный шалфей','#646d5d'],['Текстиль','лён и овёс','#c3b8a6'],['Акцент','терракота','#a65d3c']]},
  sc:{n:'Скандинавский',d:'Скандинавский: светлый ясень, белые фасады, серый текстиль, горчица и пыльно-синий.',pal:[['Пол','светлый ясень','#cdbfa6'],['Стены','белый','#f3f2ee'],['Кухня','белая матовая','#efeeea'],['Текстиль','светло-серый','#bcc0c2'],['Акцент','горчица и синий','#d6a646']]},
  md:{n:'Тёплый модерн',d:'Тёплый модерн: орех, графитовая кухня, карамельный диван, латунь и глубокие тёплые цвета.',pal:[['Пол','орех','#76543c'],['Стены','серо-бежевый','#e6e0d8'],['Кухня','графит и орех','#3d3e3d'],['Текстиль','карамель','#96785f'],['Акцент','ржавчина и латунь','#b0592f']]}};
const st={style:'jp',eve:false};try{const s=JSON.parse(localStorage.getItem('kv76')||'{}');if(STY[s.style]&&document.querySelector(`[data-style="${s.style}"]`))st.style=s.style;st.eve=!!s.eve}catch(e){}
const save=()=>{try{localStorage.setItem('kv76',JSON.stringify(st))}catch(e){}};
const fig=$('#fig'),cv=$('#cv'),load=$('#load'),bar=$('#bar'),pct=$('#pct'),hint=$('#hint'),map=$('#map'),mc=$('#mapc'),busy=$('#busy');
const press=(sel,f)=>$$(sel).forEach(b=>b.setAttribute('aria-pressed',String(!!f(b))));
const paint=()=>{const s=STY[st.style];$('#sd').textContent=s.d;$('#pal-h').textContent='Палитра: '+s.n.toLowerCase();$('#pal').innerHTML=s.pal.map(p=>`<div><span style="background:${p[2]}"></span><b>${p[0]}</b><em>${p[1]}</em></div>`).join('');press('[data-style]',b=>b.dataset.style===st.style);press('[data-eve]',b=>(b.dataset.eve==='1')===st.eve);fig.classList.toggle('eve',st.eve)};
$('#rooms').innerHTML=SPOTS.filter(s=>!s.hide).map(s=>`<button class="chip" data-spot="${s.id}" aria-pressed="false">${s.n}</button>`).join('');
$('#labels').innerHTML=Object.entries(ROOMS).filter(([k,r])=>r.l).map(([k,r])=>`<button class="lb" data-lb="${k}">${r.n}<span>${String(r.a.toFixed(1)).replace('.',',')} м²</span></button>`).join('');
paint();
const mode=m=>{fig.dataset.mode=m;press('[data-mode]',b=>b.dataset.mode===m)};mode('in');
const say=t=>{hint.textContent=t;hint.classList.add('on')};let hinted=false;const unhint=()=>{if(hinted){hint.classList.remove('on')}};
const rgb=()=>{const c=getComputedStyle(fig).backgroundColor.match(/[\d.]+/g).map(Number);return c.slice(0,3).map(v=>v/255)};
const fail=(t)=>{load.hidden=false;load.classList.add('err');$('#ltxt').textContent=t;bar.parentElement.hidden=true;pct.textContent=''};
let F=null,base=null;
/* free part of the picture in the overview modes: between the upper controls and the room buttons */
const pad=()=>{const f=fig.getBoundingClientRect();let t=0;for(const e of $$('.ltop>.pan'))t=Math.max(t,e.getBoundingClientRect().bottom-f.top);const b=f.bottom-$('#rooms').getBoundingClientRect().top,z=f.width<700;return{t:t+(z?14:22),b:b+(z?70:16),l:z?14:70,r:z?14:70}};
const BOX=[-.45,-.45,9.65,10.65],MW=404,MH=444;
function drawMap(){if(!base||!F)return;const g=mc.getContext('2d'),k=MW/(BOX[2]-BOX[0]);g.clearRect(0,0,MW,MH);g.drawImage(base,0,0);const x=(F.pos.x-BOX[0])*k,y=(F.pos.z-BOX[1])*k,a=-F.yaw-Math.PI/2,w=.62;const gr=g.createRadialGradient(x,y,4,x,y,92);gr.addColorStop(0,'rgba(47,91,234,.62)');gr.addColorStop(1,'rgba(47,91,234,0)');g.fillStyle=gr;g.beginPath();g.moveTo(x,y);g.arc(x,y,92,a-w,a+w);g.fill();g.fillStyle='#2f5bea';g.strokeStyle='#fff';g.lineWidth=5;g.beginPath();g.arc(x,y,11,0,7);g.fill();g.stroke()}
function shots(){base=document.createElement('canvas');base.width=MW;base.height=MH;base.getContext('2d').putImageData(F.shot(MW,MH,BOX),0,0);drawMap();
  const P=$('#plan-c');if(P){const W=Math.min(1200,Math.round(P.clientWidth*Math.min(devicePixelRatio||1,2))||900),H=Math.round(W*MH/MW);P.width=W;P.height=H;P.getContext('2d').putImageData(F.shot(W,H,BOX),0,0);P.parentElement.classList.add('live')}}
let lbs=null;function labels(){if(!F||F.mode==='in')return;lbs??=$$('.lb');for(const b of lbs){const r=ROOMS[b.dataset.lb],[x,y]=F.project(r.l[0],F.mode==='plan'?0:.6,r.l[1]);b.style.transform=`translate(-50%,-50%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`}}
/* the button of the place where the visitor stands: kitchen and living room share one room */
let cur='';const chip=()=>{if(!F||F.mode!=='in'&&cur)return;const r=F.room,w=F.spot,id=F.tr?.id?F.tr.id:w&&!SPOTS.find(s=>s.id===w.id)?.hide&&Math.hypot(F.pos.x-w.x,F.pos.z-w.z)<.6?w.id:r==='liv'?(F.pos.x<2.75?'kit':'liv'):SPOTS.find(s=>s.r===r&&!s.hide)?.id;if(!id||id===cur)return;cur=id;$$('[data-spot]').forEach(b=>{const on=b.dataset.spot===id;b.setAttribute('aria-pressed',String(on));if(on){const p=b.parentElement;p.scrollTo({left:b.offsetLeft-p.clientWidth/2+b.offsetWidth/2,behavior:'smooth'})}})};
const ev=(k,v)=>{
  if(k==='progress'){const p=Math.round(v*100);bar.style.width=p+'%';pct.textContent=p+' %'}
  if(k==='ready'){F.setBg(rgb());load.classList.add('off');setTimeout(()=>load.hidden=true,700);fig.classList.add('on');shots();say(F.touch?'Ведите пальцем, чтобы осмотреться. Коснитесь пола, чтобы подойти':'Тяните мышью, чтобы осмотреться. Нажмите на пол, чтобы подойти');hinted=true;setTimeout(unhint,9000)}
  if(k==='full'){shots()}
  if(k==='frame'){if(F.mode==='in'){drawMap()}else labels()}
  if(k==='room')chip();
  if(k==='mode'){mode(v);unhint()}
  if(k==='move'){unhint();chip()}
  if(k==='swap'){const f=$('#fade');f.width=cv.width;f.height=cv.height;F.frame(performance.now(),true);f.getContext('2d').drawImage(cv,0,0);f.classList.remove('go');f.hidden=false;void f.offsetWidth;f.classList.add('go');setTimeout(()=>f.hidden=true,650)}
  if(k==='lost')fail('Браузеру не хватило видеопамяти. Обновите страницу, чтобы открыть модель снова.')};
let lk=0;async function look(){paint();save();if(!F?.ready)return;const n=++lk;busy.hidden=false;try{if(await F.look(st.style,st.eve))setTimeout(shots,60)}catch(e){if(n===lk){st.style=F.style;st.eve=F.eve;paint();save();say('Не удалось загрузить этот вариант. Проверьте интернет и нажмите ещё раз.');setTimeout(()=>hint.classList.remove('on'),4000)}}if(n===lk)busy.hidden=true}
fig.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;if(d.style){st.style=d.style;look()}else if(d.eve){st.eve=d.eve==='1';look()}else if(!F?.ready)return;else if(d.mode){F.setMode(d.mode)}else if(d.spot){F.go(d.spot);cv.focus({preventScroll:true})}else if(d.lb){const s=SPOTS.find(s=>s.r===d.lb);F.go(s.id)}else if(b.id==='full'){full()}else if(b.id==='zin'||b.id==='zout'){const k=b.id==='zin'?.8:1.25;if(F.mode==='in'){F.fovT=Math.min(1.25,Math.max(.35,(F.fovT??1)*k));F.wake()}else{const c=F.cam,t=F.orb.target;c.position.sub(t).multiplyScalar(k).add(t);F.touchView()}}});
$('#cut').addEventListener('input',e=>{const v=+e.target.value;$('#cut-o').textContent=v.toFixed(1).replace('.',',')+' м';F?.setTop(v)});
map.addEventListener('click',e=>{if(!F?.ready)return;const b=mc.getBoundingClientRect(),x=BOX[0]+(e.clientX-b.left)/b.width*(BOX[2]-BOX[0]),z=BOX[1]+(e.clientY-b.top)/b.height*(BOX[3]-BOX[1]),q=F.near(x,z,2);if(!q)return;const r=F.roomAt(q[0],q[1]),s=SPOTS.find(s=>s.r===r);F.walk(q,{fast:true,look:s?s.t:undefined})});
/* full screen: the real one where the browser allows it, otherwise the model fills the window */
function full(){const on=document.fullscreenElement||fig.classList.contains('max');const css=v=>{fig.classList.toggle('max',v);document.documentElement.classList.toggle('lock',v);lab()};if(on){if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});css(false)}else if(fig.requestFullscreen)fig.requestFullscreen().catch(()=>css(true));else css(true)}
const lab=()=>{const on=!!document.fullscreenElement||fig.classList.contains('max');$('#full').setAttribute('aria-label',on?'Выйти из полного экрана':'На весь экран');$('#full').title=$('#full').getAttribute('aria-label');fig.classList.toggle('isfull',on)};document.addEventListener('fullscreenchange',lab);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&fig.classList.contains('max'))full()});
matchMedia('(prefers-color-scheme:dark)').addEventListener('change',()=>F?.ready&&F.setBg(rgb()));new MutationObserver(()=>F?.ready&&F.setBg(rgb())).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
/* plan and photos below the model */
$('#planbox').addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(!b||!F?.ready)return;fig.scrollIntoView({behavior:'smooth',block:'start'});F.go(b.dataset.go)});
const dlg=$('#dlg');$('#photos')?.addEventListener('click',e=>{const a=e.target.closest('a');if(!a||!dlg.showModal)return;e.preventDefault();const i=dlg.querySelector('img');i.src=a.href;i.alt=a.querySelector('img').alt;dlg.querySelector('p').textContent=a.querySelector('span').textContent;dlg.showModal()});dlg.addEventListener('click',e=>{if(e.target.tagName!=='IMG')dlg.close()});
(async()=>{let ok=false;try{const t=document.createElement('canvas').getContext('webgl2');ok=!!t&&!!t.getExtension('EXT_color_buffer_float')||!!t&&!!t.getExtension('EXT_color_buffer_half_float');t?.getExtension('WEBGL_lose_context')?.loseContext()}catch(e){}
  if(!ok){fail('Этот браузер не показывает 3D. Ниже картинки и план, а модель откроется в свежем Chrome, Safari, Edge или Firefox.');return}
  try{F=new Flat(cv,{base:fig.dataset.base,style:st.style,eve:st.eve,on:ev});window.kv=F;F.pad=pad;await F.load()}catch(e){console.error(e);fail('Не удалось загрузить модель. Проверьте интернет и обновите страницу.')}})();
