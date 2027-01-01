// HTML-страница карты на Leaflet. Одна и та же страница работает в WebView на телефоне
// и в iframe в браузере. Обмен сообщениями: postMessage в обе стороны.
import { LEAFLET_CSS, LEAFLET_JS } from './leafletAssets';

export const TILE_URL = process.env.EXPO_PUBLIC_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION = process.env.EXPO_PUBLIC_TILE_ATTRIBUTION || '© участники OpenStreetMap';

export function leafletHtml(center: { lat: number; lng: number }, zoom = 13): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"/>
<style>${LEAFLET_CSS}
html,body,#map{height:100%;margin:0;padding:0;background:#e9eef0;font-family:-apple-system,Roboto,Segoe UI,sans-serif;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.pin{background:#fff;border:2px solid #0e7c66;color:#0b3d33;border-radius:14px;padding:2px 7px;font-size:12px;font-weight:700;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.25);transform:translate(-50%,-100%);display:inline-block;position:relative}
.pin:after{content:'';position:absolute;left:50%;bottom:-7px;margin-left:-5px;border:5px solid transparent;border-top-color:#0e7c66}
.pin.approx{border-style:dashed;background:#fffdf5}
.pin.sel{background:#0e7c66;color:#fff}
.pin.rent{border-color:#7c3aed}.pin.rent:after{border-top-color:#7c3aed}
.pin.muted{opacity:.55}
.pin.drag{background:#f59e0b;border-color:#b45309;color:#fff}.pin.drag:after{border-top-color:#b45309}
.draft{width:22px;height:22px;border-radius:50%;background:#f59e0b;border:3px solid #fff;box-shadow:0 0 0 2px #b45309;transform:translate(-50%,-50%)}
.leaflet-div-icon{background:transparent;border:none}
.leaflet-container.notiles{background-color:#e9efed!important;background-image:linear-gradient(#d6e0dc 1px,transparent 1px),linear-gradient(90deg,#d6e0dc 1px,transparent 1px);background-size:40px 40px}
.tilenote{position:absolute;left:8px;right:56px;top:62px;z-index:1000;background:rgba(255,255,255,.94);color:#334;font:12px/1.35 -apple-system,Segoe UI,Roboto,sans-serif;padding:6px 9px;border-radius:9px;box-shadow:0 1px 4px rgba(0,0,0,.15)}
</style></head><body><div id="map"></div>
<script>${LEAFLET_JS}</script>
<script>
(function(){
  function send(m){ var s=JSON.stringify(m); if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(s);} else if(window.parent){window.parent.postMessage(JSON.stringify(Object.assign({__fromMap:true},m)),'*');} }
  var map=L.map('map',{zoomControl:false,attributionControl:true,tapHold:true}).setView([${center.lat},${center.lng}],${zoom});
  L.control.zoom({position:'topright'}).addTo(map);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  var tiles=L.tileLayer(${JSON.stringify(TILE_URL)},{maxZoom:19,attribution:${JSON.stringify(TILE_ATTRIBUTION)}}).addTo(map);
  var tileFails=0;
  tiles.on('tileerror',function(){ if(++tileFails!==4) return; document.getElementById('map').classList.add('notiles'); var n=document.createElement('div'); n.className='tilenote'; n.textContent='Подложка карты не загрузилась (нет сети или её блокирует страница). Точки, поиск и перетаскивание меток работают.'; document.body.appendChild(n); });
  var layer=L.layerGroup().addTo(map); var approxLayer=L.layerGroup().addTo(map);
  var markers={}; var draft=null; var lastLong=0;
  function longpress(latlng){ var t=Date.now(); if(t-lastLong<800) return; lastLong=t; send({type:'longpress',lat:latlng.lat,lng:latlng.lng}); }
  map.on('contextmenu',function(e){ longpress(e.latlng); });
  // собственный детектор долгого нажатия для сенсорных экранов
  var timer=null, start=null;
  var el=map.getContainer();
  el.addEventListener('pointerdown',function(e){ if(e.target.closest && e.target.closest('.pin,.leaflet-control')) return; start={x:e.clientX,y:e.clientY}; clearTimeout(timer); timer=setTimeout(function(){ var ll=map.mouseEventToLatLng(e); longpress(ll); },550); });
  el.addEventListener('pointermove',function(e){ if(start && (Math.abs(e.clientX-start.x)>10||Math.abs(e.clientY-start.y)>10)){ clearTimeout(timer); start=null; } });
  ['pointerup','pointercancel','pointerleave'].forEach(function(n){ el.addEventListener(n,function(){ clearTimeout(timer); start=null; }); });
  map.on('click',function(){ send({type:'mapTap'}); });
  map.on('moveend',function(){ var c=map.getCenter(); send({type:'moved',lat:c.lat,lng:c.lng,zoom:map.getZoom()}); });
  function esc(s){ return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }
  function setMarkers(list){
    layer.clearLayers(); approxLayer.clearLayers(); markers={};
    list.forEach(function(m){
      var cls='pin'+(m.approximate?' approx':'')+(m.selected?' sel':'')+(m.rent?' rent':'')+(m.muted?' muted':'')+(m.draggable?' drag':'');
      var icon=L.divIcon({className:'',html:'<div class="'+cls+'" data-id="'+esc(m.id)+'">'+esc(m.label)+'</div>',iconSize:[0,0]});
      var mk=L.marker([m.lat,m.lng],{icon:icon,draggable:!!m.draggable,keyboard:false});
      mk.on('click',function(ev){ L.DomEvent.stopPropagation(ev); send({type:'markerTap',id:m.id}); });
      mk.on('dragend',function(){ var p=mk.getLatLng(); send({type:'markerMoved',id:m.id,lat:p.lat,lng:p.lng}); });
      mk.addTo(layer); markers[m.id]=mk;
      if(m.approximate){ L.circle([m.lat,m.lng],{radius:250,color:'#b45309',weight:1,dashArray:'4 4',fillOpacity:.06}).addTo(approxLayer); }
    });
  }
  function setDraft(p){
    if(draft){ map.removeLayer(draft); draft=null; }
    if(!p) return;
    draft=L.marker([p.lat,p.lng],{draggable:true,icon:L.divIcon({className:'',html:'<div class="draft"></div>',iconSize:[0,0]})}).addTo(map);
    draft.on('dragend',function(){ var q=draft.getLatLng(); send({type:'draftMoved',lat:q.lat,lng:q.lng}); });
  }
  window.__recv=function(m){
    if(!m||!m.type) return;
    if(m.type==='setMarkers') setMarkers(m.markers||[]);
    else if(m.type==='flyTo') map.flyTo([m.lat,m.lng],m.zoom||map.getZoom(),{duration:.6});
    else if(m.type==='setDraft') setDraft(m.point);
    else if(m.type==='invalidate') map.invalidateSize();
  };
  window.addEventListener('message',function(e){ try{ var m=typeof e.data==='string'?JSON.parse(e.data):e.data; if(m&&m.__toMap) window.__recv(m);}catch(_){} });
  document.addEventListener('message',function(e){ try{ var m=JSON.parse(e.data); if(m&&m.__toMap) window.__recv(m);}catch(_){} });
  send({type:'ready'});
})();
</script></body></html>`;
}

export type MapMarker = {
  id: string;
  lat: number;
  lng: number;
  label: string;
  approximate?: boolean;
  selected?: boolean;
  rent?: boolean;
  muted?: boolean;
  draggable?: boolean;
};

export type MapEvent =
  | { type: 'ready' }
  | { type: 'longpress'; lat: number; lng: number }
  | { type: 'markerTap'; id: string }
  | { type: 'markerMoved'; id: string; lat: number; lng: number }
  | { type: 'draftMoved'; lat: number; lng: number }
  | { type: 'mapTap' }
  | { type: 'moved'; lat: number; lng: number; zoom: number };

export type MapCommand =
  | { type: 'setMarkers'; markers: MapMarker[] }
  | { type: 'flyTo'; lat: number; lng: number; zoom?: number }
  | { type: 'setDraft'; point: { lat: number; lng: number } | null }
  | { type: 'invalidate' };
