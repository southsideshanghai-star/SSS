# panoramas behind the windows: 8-bit, gamma 2.4, range 0..6; the seam is turned to the blind side of the flat
import bpy,numpy as np
from PIL import Image,ImageFilter
S=__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))+'/'
def rd(n):
    im=bpy.data.images.load(S+f'ph/hd4/{n}.hdr');w,h=im.size;a=np.empty(w*h*4,np.float32);im.pixels.foreach_get(a);return a.reshape(h,w,4)[...,:3]
def box(a,r,ax):
    a=np.moveaxis(a,ax,0);k=2*r+1;p=np.concatenate([a[-r-1:],a,a[:r]]) if ax==1 else np.concatenate([np.repeat(a[:1],r+1,0),a,np.repeat(a[-1:],r,0)]);c=np.cumsum(p,0,dtype=np.float64);return np.moveaxis(((c[k:]-c[:-k])/k).astype(np.float32),0,ax)
def blur(a,r):
    r=max(1,int(round(r*.98)))
    for _ in range(3):a=box(box(a,r,0),r,1)
    return a
def out(a,n,deep):
    h,w=a.shape[:2];el=(np.arange(h)+.5)/h*180-90;b1=blur(a,2.2);b2=blur(a,14);b3=blur(a,45);t=lambda e0,e1:np.clip((e0-el)/(e0-e1),0,1)[:,None,None]
    a=a*.35+b1*.65 if deep else a;a=a*(1-t(-2,-6))+b2*t(-2,-6);a=a*(1-t(-9,-20))+b3*t(-9,-20);a=np.roll(a,w//2,1);e=(np.clip(a/6,0,1)**(1/2.4)*255+np.random.default_rng(0).random(a.shape)*.8).clip(0,255).astype(np.uint8)[::-1];im=Image.fromarray(e).resize((3072,1536),Image.LANCZOS);im.save(S+f'fl/out/sky_{n}.webp',quality=80,method=5);import os;print(n,os.path.getsize(S+f'fl/out/sky_{n}.webp')//1024,'KB');im.resize((1536,768)).crop((384,150,1152,600)).save(S+f'fl/r/sky_{n}.jpg')
a=rd('homecoming_center_rooftop');h,w=a.shape[:2];a=np.roll(a,int(w*(.5-.24)),1);a=np.minimum(a,6*np.median(a[h//2:]));a[:h//2]*=.8;a=a/a[h//2:].mean((0,1)).mean();m=a.mean(-1,keepdims=True);a=m+(a-m)*.75;out(a,'day',1)
b=rd('sunset_jhbcentral');h,w=b.shape[:2];b=np.roll(b,int(w*(.5-.47)),1);b=np.minimum(b,8*np.median(b));b=b/b[h//2:].mean()*.35*np.array([.72,.9,1.35],np.float32);out(b.astype(np.float32),'eve',0)
