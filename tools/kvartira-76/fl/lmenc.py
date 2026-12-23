# lmenc.py <style> <day|eve>: denoise the baked light and write what the viewer loads
import sys,os,ctypes,glob,pickle,numpy as np,time
from PIL import Image
S=__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/';C=S+'cache/';O=S+'out/';os.makedirs(O,exist_ok=True)
for n in sorted(glob.glob(S+'../bv/lib/python3.13/site-packages/oidn/lib.linux.x64/libtbb.so*')):ctypes.CDLL(os.path.abspath(n),ctypes.RTLD_GLOBAL)
import oidn
LO,HI=-9.0,5.0     # log2 range of the 8-bit encoding
def enc(a,r):return np.clip((np.log2(np.maximum(a,1e-6))-LO)/(HI-LO)*255+r.random(a.shape)*.9+.05,0,255).astype(np.uint8)
def fill(a,m):
    """push-pull: fill texels without data from the nearest levels"""
    if a.shape[0]==1:return np.where(m[...,None]>0,a/np.maximum(m,1e-9)[...,None],0)
    w=m.astype(np.float32);p=a*w[...,None]
    q=(p[::2,::2]+p[1::2,::2]+p[::2,1::2]+p[1::2,1::2]);k=(w[::2,::2]+w[1::2,::2]+w[::2,1::2]+w[1::2,1::2]);low=fill(q/np.maximum(k,1e-9)[...,None],np.minimum(k,1));up=low.repeat(2,0).repeat(2,1)
    return np.where(m[...,None]>0,a,up)
def denoise(a):
    a=np.ascontiguousarray(a.astype(np.float32));b=np.zeros_like(a);d=oidn.NewDevice();oidn.CommitDevice(d);f=oidn.NewFilter(d,'RTLightmap');oidn.SetSharedFilterImage(f,'color',a,oidn.FORMAT_FLOAT3,a.shape[1],a.shape[0]);oidn.SetSharedFilterImage(f,'output',b,oidn.FORMAT_FLOAT3,a.shape[1],a.shape[0]);oidn.CommitFilter(f);oidn.ExecuteFilter(f);e=oidn.GetDeviceError(d);oidn.ReleaseFilter(f);oidn.ReleaseDevice(d);return b
def steady(cv):
    """the denoiser takes a chance cluster of dark samples for a detail; turned copies disagree about it, and at half size it has four times more samples"""
    H,W=cv.shape[:2];cv=np.pad(cv,((0,H%2),(0,W%2),(0,0)),mode='edge');dn=lambda a:(a[0::2,0::2]+a[1::2,0::2]+a[0::2,1::2]+a[1::2,1::2])/4
    def up(a):
        b=np.pad(a,((1,1),(1,1),(0,0)),mode='edge')
        for x in(0,1):
            n=a.shape[x];b=np.moveaxis(b,x,0);c=np.empty((2*n,)+b.shape[1:],np.float32);c[0::2]=.75*b[1:-1]+.25*b[:-2];c[1::2]=.75*b[1:-1]+.25*b[2:];b=np.moveaxis(c,0,x)
        return b
    T=[(lambda a:a,lambda a:a),(lambda a:a[::-1,::-1],lambda a:a[::-1,::-1]),(lambda a:a.swapaxes(0,1)[::-1],lambda a:a[::-1].swapaxes(0,1))]
    def run(a):return np.median(np.stack([g(np.maximum(denoise(np.ascontiguousarray(f(a))),0)) for f,g in T]),0)
    full=run(cv);half=run(dn(cv));low=dn(full);k=np.abs(half-low)/(np.maximum(half,low)+1e-3)
    e=np.maximum(np.abs(np.gradient(half.mean(-1),axis=0)),np.abs(np.gradient(half.mean(-1),axis=1)))/(half.mean(-1)+1e-3);w=np.clip(1.5-e*6,0,1)[...,None]      # smooth places follow the half size, sharp shadows keep the full size
    print('corrected by',np.round(np.mean(k*w)*100,2),'%');return np.maximum(full+up((half-low)*w),0)[:H,:W]
def charts(G,SZ=2048):
    """all charts: atlas, x0,y0,nx,ny, and for flat ones the map texel -> metres (origin, step x, step y, normal)"""
    out=[];o=0
    for p in G['L']:
        for c in p['ch']:
            s=slice(c[0],c[1]);u=G['U'][o+c[0]:o+c[1]]*SZ-.5;mn=np.round(u.min(0)).astype(int);mx=np.round(u.max(0)).astype(int);n=np.maximum(mx-mn+1,2);d=dict(k=int(G['A'][o+c[0]]),r=(*mn,*n),w=None)
            P=p['P'][s];N=p['N'][s].mean(0)
            if min(n)>=8 and np.abs(N).max()>.9 and np.linalg.norm(N)>.9:
                X=np.c_[np.ones(len(u)),u-mn];B,*_=np.linalg.lstsq(X,P,rcond=None);a=int(np.abs(N).argmax())
                if np.abs(B[1:,a]).max()<1e-5:d['w']=(B[0],B[1],B[2]);d['pl']=(a,int(np.sign(N[a])),int(round(np.median(P[:,a])/.004)))
            out.append(d)
        o+=len(p['P'])
    return out
def clean(at,G):
    """clean every chart on its own: border texels come from the inside, the margin comes from the neighbour on the same plane or is mirrored, denoise, write back with a one texel gutter"""
    rg=np.random.default_rng(3);R=charts(G);H,W=at[0].shape[:2];ok=[a[...,3]>.5 for a in at];rgb=[np.nan_to_num(a[...,:3]) for a in at];CW=4096;bad=0;pl={}
    for c in R:
        x0,y0,nx,ny=c['r'];v=rgb[c['k']][y0:y0+ny,x0:x0+nx].copy();m=ok[c['k']][y0:y0+ny,x0:x0+nx].copy()
        if m.sum()==0:bad+=1;m[:]=True
        if nx>=5:m[:,0]=m[:,-1]=False
        if ny>=5:m[0]=m[-1]=False
        if not m.any():m=ok[c['k']][y0:y0+ny,x0:x0+nx].copy()
        while not m.all():                                    # grow from the valid texels
            P=np.pad(np.where(m[...,None],v,0),((1,1),(1,1),(0,0)));Q=np.pad(m.astype(np.float32),1);n=sum(np.roll(Q,(i_,j_),(0,1)) for i_ in(-1,0,1) for j_ in(-1,0,1))[1:-1,1:-1];z=sum(np.roll(P,(i_,j_),(0,1)) for i_ in(-1,0,1) for j_ in(-1,0,1))[1:-1,1:-1]
            g=(~m)&(n>0);v[g]=z[g]/n[g][:,None];m=m|g
        c['v']=v
        if c['w']:pl.setdefault(c['pl'],[]).append(c)
    x=y=h=0
    for c in sorted(R,key=lambda c:-c['r'][3]):
        c['pad']=24 if c['w'] and len(pl[c['pl']])>1 and min(c['r'][2:])>=16 else 10;w_,h_=c['r'][2]+2*c['pad'],c['r'][3]+2*c['pad']
        if x+w_>CW:x=0;y+=h;h=0
        c['at']=(x,y);x+=w_+w_%2;h=max(h,h_+h_%2)
    # rows were opened by chart height only: the margin differs, so leave room for the larger one
    y=x=h=0
    for c in sorted(R,key=lambda c:-(c['r'][3]+2*c['pad'])):
        w_,h_=c['r'][2]+2*c['pad'],c['r'][3]+2*c['pad']
        if x+w_>CW:x=0;y+=h;h=0
        c['at']=(x,y);x+=w_+w_%2;h=max(h,h_+h_%2)
    CH=y+h;cv=np.zeros((CH,CW,3),np.float32);sewn=0
    for c in R:
        x0,y0,nx,ny=c['r'];PAD=c['pad'];x,y=c['at'];v=c['v']
        jy,jx=np.meshgrid(np.arange(-PAD,ny+PAD),np.arange(-PAD,nx+PAD),indexing='ij');ins=(jy>=0)&(jy<ny)&(jx>=0)&(jx<nx)
        ry=np.where(ins,0,rg.integers(-4,5,jy.shape));rx=np.where(ins,0,rg.integers(-4,5,jy.shape));q=lambda i,n:np.where((i%(2*n))<n,i%(2*n),2*n-1-i%(2*n))
        t=v[q(jy+ry,ny),q(jx+rx,nx)]
        if PAD==24:
            O,dx,dy=c['w'];out=~ins;Pw=O+jx[out][:,None]*dx+jy[out][:,None]*dy;hit=np.zeros(len(Pw),bool);val=t[out]
            for e in pl[c['pl']]:
                if e is c:continue
                Oe,ex,ey=e['w'];r=Pw-Oe;i_=r@ex/(ex@ex);j_=r@ey/(ey@ey);nx2,ny2=e['r'][2:];g=(~hit)&(i_>-.6)&(i_<nx2-.4)&(j_>-.6)&(j_<ny2-.4)
                if g.any():val[g]=e['v'][np.clip(np.round(j_[g]).astype(int),0,ny2-1),np.clip(np.round(i_[g]).astype(int),0,nx2-1)];hit|=g
            t[out]=val;sewn+=hit.any()
        cv[y:y+ny+2*PAD,x:x+nx+2*PAD]=t
    d=np.maximum(steady(cv),0);res=[np.zeros((H,W,3),np.float32) for _ in at];cov=[np.zeros((H,W),np.float32) for _ in at]
    for c in R:
        x0,y0,nx,ny=c['r'];PAD=c['pad'];x,y=c['at'];k=c['k'];q=d[y+PAD:y+PAD+ny,x+PAD:x+PAD+nx];q=np.pad(q,((1,1),(1,1),(0,0)),mode='edge');a0,b0=max(y0-1,0),max(x0-1,0);t=res[k][a0:y0+ny+1,b0:x0+nx+1];t[:]=q[a0-y0+1:a0-y0+1+t.shape[0],b0-x0+1:b0-x0+1+t.shape[1]];cov[k][a0:y0+ny+1,b0:x0+nx+1]=1
    print('charts',len(R),'without data',bad,'sewn',sewn,'canvas',CH);return [(fill(a,b),b>0) for a,b in zip(res,cov)]
def smooth_v(v):
    """vertex light: average with close neighbours that face the same way; vertices buried in other things take the light of their neighbours"""
    from scipy.spatial import cKDTree
    G=pickle.load(open(C+'geo.pkl','rb'));o=0;out=v.copy()
    for p in G['V']:
        n=len(p['P']);x=v[o:o+n]
        if n>8:
            P,N=p['P'],p['N'];k=min(24,n);d,i=cKDTree(P).query(P,k=k,workers=int(os.environ.get('TH','2')));sg=np.maximum(np.median(d[:,min(6,k-1)]),.004)*1.15;w=np.exp(-(d/sg)**2/2)*np.clip((N[:,None]*N[i]).sum(2),0,1)**3+1e-6
            l=x.max(1);med=np.median(l[i],1);w*=np.where(l[i]<.06*med[:,None],1e-4,1);q=(x[i]*w[...,None]).sum(1)/w.sum(1)[:,None];out[o:o+n]=q
        o+=n
    return out
if __name__=='__main__':
    sty,md=sys.argv[1:3];r=np.random.default_rng(1);t=time.time();G=pickle.load(open(C+'geo.pkl','rb'))
    CL=clean([np.load(C+f'b_{sty}_{md}_{k}.npy').astype(np.float32) for k in(0,1)],G)
    for k in(0,1):
        b,m=CL[k]
        e=enc(b,r)[::-1];im=Image.fromarray(e);p=O+f'lm_{sty}_{md}_{k}.webp';im.save(p,quality=95,method=5);d=np.asarray(Image.open(p).convert('RGB')).astype(int)
        mm=m[::-1];er=np.abs(d-e.astype(int))[mm];print(p[-16:],os.path.getsize(p)//1024,'KB cover',round(m.mean(),3),'err mean',er.mean().round(2),'p99',np.percentile(er,99),'range',np.percentile(b[m],[1,50,99,99.9]).round(3),round(time.time()-t,1))
    v=smooth_v(np.nan_to_num(np.load(C+f'b_{sty}_{md}_V.npy').astype(np.float32)));np.save(O+f'v_{sty}_{md}.npy',enc(v,r));print('V',np.percentile(v,[1,50,99]).round(3),round(time.time()-t,1))
