# page pictures: photo/*.webp from the Cycles stills, the poster and preview from the viewer and stills
import os
from PIL import Image
S=os.path.dirname(os.path.abspath(__file__))+'/';O=S+'out/';os.makedirs(O+'photo',exist_ok=True);n=0
for i,f in dict(liv='day_liv',kit='day_v_kit',par='day_b05',kid='day_b03',desk='day_stu',live='eve_liv2',pare='eve_b05b',bath='day_bath',nook='day_nook',hall='day_hall').items():
    im=Image.open(S+f'r/jp_{f}.jpg').convert('RGB');im.save(O+f'photo/{i}.webp',quality=82,method=6);b=os.path.getsize(O+f'photo/{i}.webp');n+=b;print(i,im.size,b>>10)
print('photos KB',n>>10)
im=Image.open(S+'r/jp_day_liv.jpg').convert('RGB');w,h=im.size;c=int(w*631/1200);y=(h-c)//2;im.crop((0,y,w,y+c)).resize((1200,631),Image.LANCZOS).save(S+'out/preview.jpg',quality=88);print('preview',os.path.getsize(S+'out/preview.jpg')>>10)
if os.path.exists(S+'r/poster.png'):Image.open(S+'r/poster.png').convert('RGB').save(O+'poster.webp',quality=80,method=6);print('poster',os.path.getsize(O+'poster.webp')>>10)
p=Image.open(S+'r/plan.png');print(p.mode,p.size);p.save(O+'plan.webp',quality=86,method=6);print('plan',os.path.getsize(O+'plan.webp')>>10)
