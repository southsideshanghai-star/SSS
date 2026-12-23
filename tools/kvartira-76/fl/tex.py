# detail textures: colour is divided by its mean and stored at 0.72 grey, the viewer and Cycles multiply it by the tint of the style
import numpy as np,sys,math
from PIL import Image,ImageDraw,ImageFilter
S=__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))+'/';T=S+'ph/t2/';O=S+'fl/tex/';rng=np.random.default_rng(4);G=0.72
rd=lambda n:np.asarray(Image.open(T+n+'.jpg').convert('RGB'),np.float32)/255
lin=lambda a:a**2.2
def rs(a,s,w=None):return np.asarray(Image.fromarray((np.clip(a,0,1)*255).astype('uint8')).resize((w or s,s),Image.LANCZOS),np.float32)/255
def sv(a,n,q=82):
    im=Image.fromarray((np.clip(a,0,1)*255+rng.random(a.shape[:2]+(1,))*0.5).astype('uint8'));im.save(O+n+'.webp',quality=q,method=6)
def blur(a,r):
    f=np.fft.rfft2(a,axes=(0,1));h,w=a.shape[:2];fy=np.fft.fftfreq(h)[:,None];fx=np.fft.rfftfreq(w)[None];k=np.exp(-2*(math.pi*r)**2*(fx**2+fy**2));return np.fft.irfft2(f*(k[...,None] if a.ndim==3 else k),s=(h,w),axes=(0,1)).astype(np.float32)
def det(a,sat=1.0,con=1.0,flat=0.0):
    """linear colour divided by the mean -> stored so that the mean is G (linear)"""
    l=lin(a);m=l.mean((0,1));d=l/m
    if flat:b=blur(d,60);d=d/(1+(b-1)*flat)
    g=d.mean(-1,keepdims=True);d=g+(d-g)*sat;d=1+(d-1)*con;return np.clip(d*G,0,1)**(1/2.2)
def rotn(n):  # rotate a normal map by 90 degrees together with its picture
    r=np.rot90(n);o=r.copy();o[...,0]=1-r[...,1];o[...,1]=r[...,0];return o
def nfix(n,k=1.0):
    v=n*2-1;v-=np.array([v[...,0].mean(),v[...,1].mean(),0]);v[...,:2]*=k;v/=np.linalg.norm(v,axis=-1,keepdims=True);return v*.5+.5
def h2n(h,px,k=1.0):
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))/(2*px)*k;dy=(np.roll(h,-1,0)-np.roll(h,1,0))/(2*px)*k;n=np.stack([-dx,dy,np.ones_like(h)],2);n/=np.linalg.norm(n,axis=2,keepdims=True);return n*.5+.5
def simple(src,name,s=1024,sat=0,con=1,k=1,rot=False,flat=.7,ns=None,qn=80):
    a=rd(src+'_d');n=rd(src+'_n')
    if rot:a=np.rot90(a);n=rotn(n)
    sv(rs(det(a,sat,con,flat),s),name+'_c');sv(rs(nfix(n,k),ns or s),name+'_n',qn)
def wood():
    simple('oak_veneer_01','oak',1024,.8,.62,.8,flat=.6);simple('walnut_veneer_02','walnut',1024,1,.85,.8,rot=True,flat=.5)
def fabrics():
    simple('rough_linen','linen',768,0,1.3,1);simple('knitted_fleece','boucle',768,0,1.2,1.2);simple('waffle_pique_cotton','waffle',512,0,1.2,1);simple('poly_wool_herringbone','wool',768,0,1.1,1);simple('brown_leather','leather',512,.3,.6,1)
def floor():
    W,L=0.1,0.6;s2=math.sqrt(2);tw,th=16*W*s2,3*L*s2;w=2048;h=int(round(w*th/tw/8)*8);y,x=np.mgrid[0:h,0:w].astype(np.float32);X=(x+.5)/w*tw;Y=(y+.5)/h*th;p=(X+Y)/s2;q=(-X+Y)/s2
    # lattice t1=(W,-W) t2=(L,L); H block [0,L]x[0,W], V block [0,W]x[W,W+L]
    best=np.full((h,w),-1);U=np.zeros((h,w),np.float32);V=np.zeros((h,w),np.float32);cov=np.zeros((h,w),int)
    det_=2*W*L;a0=(p*L-q*L)/det_;b0=(p*W+q*W)/det_
    for da in range(-18,9):
        for db in range(-4,3):
            i=np.floor(a0)+da;j=np.floor(b0)+db;u=p-i*W-j*L;v=q+i*W-j*L
            for t,(m,uu,vv) in enumerate([((u>=0)&(u<L)&(v>=0)&(v<W),u,v),((u>=0)&(u<W)&(v>=L)&(v<2*L),v-L,u)]):
                idx=(np.mod(i,16)*3+np.mod(j,3)+t*48).astype(int)
                # the tile repeats after 16 t1 and 3 t2
                best[m]=idx[m];U[m]=uu[m];V[m]=vv[m];cov[m]+=1
    print('floor cover',(cov==0).mean(),(cov>1).mean());src=[(rd('oak_veneer_01_d'),rd('oak_veneer_01_n'),False),(rd('white_oak_veneer_d'),rd('white_oak_veneer_n'),False),(rd('oak_veneer_05_d'),rd('oak_veneer_05_n'),True)]
    S_=[]
    for a,n,r in src:
        if r:a=np.rot90(a);n=rotn(n)
        l=lin(a);S_.append((l/l.mean((0,1)),n*2-1))
    col=np.zeros((h,w,3),np.float32);nr=np.zeros((h,w,3),np.float32);r=np.random.default_rng(9)
    for k in range(96):
        m=best==k;si=r.choice(3,p=[.4,.3,.3]);a,n=S_[si];H=a.shape[0];ox,oy=r.random(2);sc=H/1.0;xx=((V[m]*sc*1.1+ox*H)%H).astype(int);yy=((U[m]*sc*1.1+oy*H)%H).astype(int)
        b=1+r.normal()*.055;hue=np.array([1+r.normal()*.01,1,1-r.normal()*.014]);c=1+(a[yy,xx]-1)*[.42,.8,.9][si];col[m]=c*b*hue;nr[m]=n[yy,xx]*[.55,.55,1]
    e=np.minimum(np.minimum(U,L-U),np.minimum(V,W-V));g=np.clip(e/0.0016,0,1);col*=(0.42+0.58*g**.6)[...,None]
    col=col/col.mean((0,1));bev=np.clip(1-e/0.003,0,1)*.5;du=np.where(np.minimum(U,L-U)<np.minimum(V,W-V),np.where(U<L/2,-1,1),0)*bev;dv=np.where(np.minimum(U,L-U)>=np.minimum(V,W-V),np.where(V<W/2,-1,1),0)*bev
    # tangent frames: H blocks run along (1,1)/sqrt2 in the picture, V blocks across
    isV=best>=48;lu=np.where(isV[...,None],np.array([-1,1])/s2,np.array([1,1])/s2);lv=np.where(isV[...,None],np.array([1,1])/s2,np.array([-1,1])/s2)
    nn=lu*(du+nr[...,1]*-1)[...,None]+lv*(dv+nr[...,0])[...,None];N=np.stack([nn[...,0],-nn[...,1],np.ones((h,w))],2);N/=np.linalg.norm(N,axis=2,keepdims=True)
    sv(np.clip(col*G,0,1)**(1/2.2),'floor_c',84);sv(rs(N*.5+.5,h//2,w//2),'floor_n',84);print('floor tile',tw,th,w,h)
def tiles():
    a=lin(rd('marble_01_d'));a=np.concatenate([a,a[:,::-1]],1);b=lin(rd('brushed_concrete_d'));b=b/blur(b,40);b=b.mean(-1,keepdims=True);s=1536;px=2.4/s
    def make(tw,th,off,name,joint=.0015,var=.05,con=.45):
        y,x=np.mgrid[0:s,0:s]*px;row=np.floor(y/th);xx=x+(row%2)*off;ci=np.floor(xx/tw)%round(2.4/tw);u=xx%tw;v=y%th;k=(ci*37+row*11).astype(int);col=np.zeros((s,s,3),np.float32);H=1024;r=np.random.default_rng(2);det_=b
        for t in np.unique(k):
            m=k==t;ox,oy=r.integers(0,H,2);xi=((u[m]/2.4*H*2+ox)%H).astype(int);yi=((v[m]/2.4*H*2+oy)%H).astype(int);c=1+(det_[yi,xi]-1)*con;col[m]=c*(1+r.normal()*var)*np.array([1+r.normal()*.008,1,1-r.normal()*.012])
        e=np.minimum(np.minimum(u,tw-u),np.minimum(v,th-v));g=(e>joint)*1.0;g=g*.0+np.clip((e-joint*.4)/joint,0,1);col=col/col.mean((0,1))*(.62+.38*g[...,None]);h=np.clip(e/.004,0,1)*.0012;sv(np.clip(col*G,0,1)**(1/2.2),name+'_c');sv(rs(h2n(h,px,1),768),name+'_n',80)
    make(.6,1.2,0,'tileW');make(.6,.6,0,'tileF',var=.04,con=.7)
    # finger mosaic for the shower and the basin wall
    s=768;w_=.6;px=w_/s;y,x=np.mgrid[0:s,0:s]*px;tw,th=.02,.15;c=np.floor(x/tw);yy=y+(c%2)*th/2;r_=np.floor(yy/th)%4;u=x%tw;v=yy%th;k=(c*7+r_*131).astype(int);r=np.random.default_rng(5);tab=r.normal(size=9999);t2=r.normal(size=9999);e=np.minimum(np.minimum(u,tw-u),np.minimum(v,th-v));g=np.clip((e-.0006)/.0012,0,1)
    col=(1+tab[k]*.09)*(.45+.55*g);col=np.stack([col*(1+t2[k]*.012),col,col*(1-t2[k]*.02)],2);col/=col.mean((0,1));h=np.sqrt(np.clip(e/.006,0,1))*.0016+(tab[k]*u*.012+t2[k]*v*.004);sv(np.clip(col*G,0,1)**(1/2.2),'mosaic_c');sv(h2n(h,px,1),'mosaic_n')
    q=lin(rd('brushed_concrete_d')).mean(-1,keepdims=True);q=q/blur(q,30);q=1+(q-1)*.35;q=np.repeat(q,3,2);sv(rs(np.clip(q*G,0,1)**(1/2.2),768),'stone_c')
def plaster():
    a=rd('beige_wall_001_d');n=rd('white_stucco_n');d=det(a,0,.8,.9);sv(rs(d,768),'plaster_c');sv(rs(nfix(n,.8),768),'plaster_n',78)
def rugs():
    # hand-knotted wool: loops, abrash and a loose diamond drawing; the tint is the light yarn
    s=1024;r=np.random.default_rng(3);y,x=np.mgrid[0:s,0:s]/s
    def nz(f,sd):
        q=np.random.default_rng(sd).normal(size=(s,s));q=blur(q,f);return q/q.std()
    pile=nz(1.1,1)*.5+nz(2.6,2)*.5;ab=nz(40,3)*.02+np.repeat(blur(np.random.default_rng(8).normal(size=(s,1))*np.ones((1,s)),3)[:,:1],s,1)*.10
    X=x+nz(18,4)*.0022;Y=y+nz(18,5)*.0022;d=np.minimum(np.abs(((X*3+Y*2)%1)-.5),np.abs(((X*3-Y*2)%1)-.5));ln=np.clip((.024-d)/.008+nz(2,7)*.35,0,1)
    c=(1+pile*.075+ab)*(1-.62*ln);c=np.stack([c,c*(1-.03*ln),c*(1-.08*ln)],2);m=(1+pile*.075+ab).mean();sv(np.clip(c/m*G,0,1)**(1/2.2),'rug_c');sv(rs(h2n(pile*.0011-ln*.001,2.4/s,1),s),'rug_n',78)
    simple('hessian_230','jute',768,0,1.1,1)
def cat():
    s=512;y,x=np.mgrid[0:s,0:s]/s
    def nz(fx,fy,sd):
        q=np.random.default_rng(sd).normal(size=(s,s));f=np.fft.rfft2(q);a=np.fft.fftfreq(s)[:,None];b=np.fft.rfftfreq(s)[None];q=np.fft.irfft2(f*np.exp(-2*(math.pi**2)*((fx*b)**2+(fy*a)**2)),s=(s,s));return q/q.std()
    hair=nz(.8,7,1)*.5+nz(1.6,14,2)*.5;c=1+hair*.055;c=np.stack([c,c*(1+hair*.03),c*(1+hair*.06)],2);sv(np.clip(c*G,0,1)**(1/2.2),'fur_c');sv(h2n(hair*.0005,.35/s,1),'fur_n')
def art():
    s=3;r=np.random.default_rng(6)
    def paper(im):
        a=np.asarray(im.resize((im.width//s,im.height//s),Image.LANCZOS),np.float32)/255;n=blur(np.random.default_rng(1).normal(size=a.shape[:2]),1.0);n/=n.std();return np.clip(a*(1+n[...,None]*.018),0,1)
    W,H=512*s,512*s
    def new(c):im=Image.new('RGB',(W,H),c);return im,ImageDraw.Draw(im)
    im,d=new('#e9e0d1');d.ellipse([W*.30,H*.14,W*.74,H*.58],fill='#b0603c');d.pieslice([-W*.2,H*.52,W*.82,H*1.54],180,360,fill='#6d7561');d.pieslice([W*.34,H*.64,W*1.3,H*1.6],180,360,fill='#cdb795');d.pieslice([W*.02,H*.80,W*.62,H*1.4],180,360,fill='#3d3a35');A1=paper(im)
    im,d=new('#ece4d6')
    for i in range(9):
        o=i*W*.043;d.arc([W*.14+o,H*.16+o,W*.86-o,H*.88-o],180,360,fill='#3b3733' if i%3 else '#b0603c',width=int(W*.014))
    d.rectangle([W*.14,H*.52,W*.86,H*.535],fill='#3b3733');d.ellipse([W*.44,H*.62,W*.56,H*.74],fill='#c49a5c');A2=paper(im)
    im,d=new('#e6dccb')
    st=[(W*.5,H*.95)]
    for a in np.linspace(-1.05,1.05,9):
        for t in np.linspace(.35,.95,7):
            x=W*.5+math.sin(a)*H*.72*t;y=H*.95-math.cos(a)*H*.78*t;rr=W*.05*(1.2-t*.6);ang=a+(.5 if int(t*10)%2 else -.5);p=[(x+math.sin(ang)*rr*2*k+math.cos(ang)*rr*.55*math.sin(k*math.pi)*sg,y-math.cos(ang)*rr*2*k+math.sin(ang)*rr*.55*math.sin(k*math.pi)*sg) for sg,kk in((1,np.linspace(0,1,9)),(-1,np.linspace(1,0,9))) for k in kk];d.polygon(p,fill='#59634f' if (int(t*10)+int(a*4))%3 else '#8c8f72')
        d.line([(W*.5,H*.95),(W*.5+math.sin(a)*H*.69,H*.95-math.cos(a)*H*.74)],fill='#4d5446',width=int(W*.004))
    A3=paper(im)
    # child drawings
    im,d=new('#fbf8ef');d.polygon([(W*.2,H*.55),(W*.5,H*.28),(W*.8,H*.55)],outline='#c8452e',width=14*s//3,fill='#f0c9b8');d.rectangle([W*.26,H*.55,W*.74,H*.86],outline='#33485f',width=14*s//3,fill='#cfe0ea');d.ellipse([W*.78,H*.06,W*.94,H*.22],fill='#f3b93c')
    for i in range(6):
        x=W*(.08+i*.16);d.line([(x,H*.97),(x,H*.86)],fill='#4d8a4a',width=6*s//2);d.ellipse([x-W*.03,H*.81,x+W*.03,H*.87],fill=['#e0607e','#f2a03d','#7a68c4'][i%3])
    A4=paper(im);sv(np.concatenate([np.concatenate([A1,A2],1),np.concatenate([A3,A4],1)],0),'art_c',86)
def mural():
    w,h=1536,1024;y,x=np.mgrid[0:h,0:w];X=x/w;Y=y/h;top=np.array([224,214,196])/255;bot=np.array([238,226,206])/255;im=top+(bot-top)*Y[...,None];r=np.random.default_rng(12)
    sun=np.hypot((X-.70)*w/h,Y-.30);im=im+(np.array([229,170,112])/255-im)*np.clip((.085-sun)/.004,0,1)[...,None]*.9
    def ridge(base,amp,sd,rough):
        q=np.random.default_rng(sd);o=np.zeros(w)
        for k in range(1,9):o+=np.sin(X[0]*2*math.pi*k*q.uniform(.6,1.1)+q.uniform(0,6.28))*amp/k**rough
        return base+o
    pal=['#b9c2bd','#9fb0ac','#8b9f98','#76897c','#5f7365','#4d5f52'];L=[ridge(.44,.075,3,.8),ridge(.53,.06,5,.8),ridge(.63,.055,8,.9),ridge(.73,.045,11,.9),ridge(.83,.035,14,1),ridge(.92,.02,17,1)]
    for c,b in zip(pal,L):
        rgb=np.array([int(c[i:i+2],16) for i in(1,3,5)])/255;m=np.clip((Y-b)*h/1.6,0,1)[...,None];fog=np.clip((Y-b)/.16,0,1)[...,None];col=rgb*(1-fog*.0)+(np.array([233,222,204])/255-rgb)*(1-np.exp(-fog*1.1))*.55;im=im*(1-m)+col*m
    g=ImageDraw;I=Image.fromarray((im*255).astype('uint8'));d=g.Draw(I)
    for i in range(46):
        tx=int(r.random()*w);b=int(L[4][min(tx,w-1)]*h)+r.integers(2,26);H=int(r.uniform(26,62));c=['#4a5b4e','#55685a','#42524a'][i%3]
        for t in range(3):yy=b-H*(.22+.26*t);ww=H*(.27-.06*t);d.polygon([(tx-ww,yy),(tx+ww,yy),(tx,yy-H*.40)],fill=c)
        d.rectangle([tx-1,b-H*.24,tx+1,b],fill='#4a3f35')
    a=np.asarray(I,np.float32)/255;n=blur(r.normal(size=(h,w)),1.2);n/=n.std();sv(np.clip(a*(1+n[...,None]*.012),0,1),'mural_c',84)
for j in sys.argv[1:]:globals()[j]()
