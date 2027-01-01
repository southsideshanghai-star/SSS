// Обработка фото на canvas — один код для браузера и телефона (в WebView).
// Ограничения намеренные: яркость ±15 %, контраст ±10 %, лёгкая резкость — фото должно
// честно передавать состояние и размер помещения. Без «широкоугольных» искажений.
export interface ProcessOptions {
  rotate: number; // градусы: кратные 90 + выравнивание горизонта (±5)
  crop?: { x: number; y: number; w: number; h: number }; // доли 0..1 после поворота
  brightness: number; // 0.85..1.15
  contrast: number; // 0.9..1.1
  sharpen: number; // 0..1
  watermark?: string;
  caption?: string;
  maxSide?: number;
}

export const PROCESS_JS = String.raw`
(function(){
  function clamp(v,a,b){return v<a?a:v>b?b:v;}
  function load(src){return new Promise(function(res,rej){var im=new Image();im.crossOrigin='anonymous';im.onload=function(){res(im)};im.onerror=function(){rej(new Error('Не удалось открыть изображение'))};im.src=src;});}
  window.__processImage=async function(src,o){
    var im=await load(src);
    var maxSide=o.maxSide||1600;
    var s0=Math.min(1,maxSide/Math.max(im.naturalWidth,im.naturalHeight));
    var w=Math.round(im.naturalWidth*s0), h=Math.round(im.naturalHeight*s0);
    var base=Math.round((o.rotate||0)/90)*90; var fine=(o.rotate||0)-base;
    var q=((base%360)+360)%360; var swap=q===90||q===270;
    var W=swap?h:w, H=swap?w:h;
    // масштаб, чтобы после выравнивания не было пустых углов
    var t=Math.abs(fine)*Math.PI/180;
    var k=t?Math.min(W/(W*Math.cos(t)+H*Math.sin(t)),H/(W*Math.sin(t)+H*Math.cos(t))):1;
    var cw=Math.round(W*k), ch=Math.round(H*k);
    var c=document.createElement('canvas'); c.width=cw; c.height=ch; var x=c.getContext('2d');
    x.imageSmoothingQuality='high';
    x.translate(cw/2,ch/2); x.rotate((base+fine)*Math.PI/180); x.drawImage(im,-w/2,-h/2,w,h);
    x.setTransform(1,0,0,1,0,0);
    var out=c;
    if(o.crop){
      var cx=Math.round(o.crop.x*cw), cy=Math.round(o.crop.y*ch), cW=Math.round(o.crop.w*cw), cH=Math.round(o.crop.h*ch);
      var c2=document.createElement('canvas'); c2.width=cW; c2.height=cH; c2.getContext('2d').drawImage(c,cx,cy,cW,cH,0,0,cW,cH); out=c2;
    }
    var ctx=out.getContext('2d'); var OW=out.width, OH=out.height;
    var b=clamp(o.brightness||1,0.85,1.15), ct=clamp(o.contrast||1,0.9,1.1), sh=clamp(o.sharpen||0,0,1);
    if(b!==1||ct!==1||sh>0){
      var img=ctx.getImageData(0,0,OW,OH), d=img.data, i, v;
      if(sh>0){
        var src2=new Uint8ClampedArray(d); var a=sh*0.6;
        for(var yy=1;yy<OH-1;yy++){for(var xx=1;xx<OW-1;xx++){var p=(yy*OW+xx)*4;for(var ch2=0;ch2<3;ch2++){var cc=p+ch2;var lap=4*src2[cc]-src2[cc-4]-src2[cc+4]-src2[cc-OW*4]-src2[cc+OW*4];d[cc]=src2[cc]+a*lap;}}}
      }
      for(i=0;i<d.length;i+=4){for(var j=0;j<3;j++){v=d[i+j]/255;v=((v-0.5)*ct+0.5)*b;d[i+j]=v*255;}}
      ctx.putImageData(img,0,0);
    }
    var fs=Math.max(14,Math.round(OW*0.032));
    if(o.caption){
      var bh=Math.round(fs*2.1); ctx.fillStyle='rgba(0,0,0,0.55)'; ctx.fillRect(0,OH-bh,OW,bh);
      ctx.fillStyle='#fff'; ctx.font='600 '+fs+'px -apple-system,Roboto,Segoe UI,sans-serif'; ctx.textBaseline='middle'; ctx.textAlign='left';
      ctx.fillText(o.caption,Math.round(fs*0.8),OH-bh/2,OW-fs*1.6);
    }
    if(o.watermark){
      ctx.font='700 '+fs+'px -apple-system,Roboto,Segoe UI,sans-serif'; ctx.textAlign='right'; ctx.textBaseline='bottom';
      var yb=o.caption?OH-Math.round(fs*2.1)-Math.round(fs*0.4):OH-Math.round(fs*0.6);
      ctx.shadowColor='rgba(0,0,0,0.6)'; ctx.shadowBlur=Math.round(fs*0.3); ctx.fillStyle='rgba(255,255,255,0.78)';
      ctx.fillText(o.watermark,OW-Math.round(fs*0.7),yb); ctx.shadowBlur=0;
    }
    return out.toDataURL('image/jpeg',0.9);
  };
})();`;
