import sys
from PIL import Image
fs=sys.argv[3:];n=int(sys.argv[2]);a=[Image.open(f).convert('RGB') for f in fs];w,h=a[0].size;r=(len(a)+n-1)//n;im=Image.new('RGB',(n*w,r*h))
for i,x in enumerate(a):im.paste(x.resize((w,h)),(i%n*w,i//n*h))
im.save(sys.argv[1],quality=88)
