import bpy,numpy as np
S=__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))+'/'
def rd(n):
    im=bpy.data.images.load(S+f'ph/hd/{n}.hdr');w,h=im.size;a=np.empty(w*h*4,np.float32);im.pixels.foreach_get(a);return a.reshape(h,w,4)[...,:3]
def wr(a,n):
    h,w=a.shape[:2];im=bpy.data.images.new(n,w,h,float_buffer=True);b=np.ones((h,w,4),np.float32);b[...,:3]=a;im.pixels.foreach_set(b.ravel());im.filepath_raw=S+f'fl/tex/{n}.hdr';im.file_format='HDR';im.save()
a=rd('homecoming_center_rooftop');print('day',a.mean(),np.median(a),a.max());h,w=a.shape[:2];a=np.roll(a,int(w*(.5-.24)),1);a=np.minimum(a,6*np.median(a[h//2:]));g=a[:h//2].mean((0,1));a[:h//2]*=.8;sky=a[h//2:].mean((0,1));a=a/sky.mean()*1.0;m=a.mean(-1,keepdims=True);a=m+(a-m)*.75;wr(a,'env_day');print(a[h//2:].mean((0,1)))
b=rd('sunset_jhbcentral');print('eve',b.mean(),b.max());h,w=b.shape[:2];b=np.roll(b,int(w*(.5-.47)),1);b=np.minimum(b,8*np.median(b));b=b/b[h//2:].mean()*.35*np.array([.72,.9,1.35]);wr(b,'env_eve')
