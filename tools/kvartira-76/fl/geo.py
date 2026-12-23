# geometry kit: everything is in plan coordinates (x right, y up, z down the plan), metres
import numpy as np, math, os
S=__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))+'/'
PARTS=[]
RNG=np.random.default_rng(7)
_M=[np.eye(4)]
ROOM=['liv']
class frame:
    """local frame: origin (x,y,z), deg turns local +z (front) towards +x"""
    def __init__(s,x=0,z=0,deg=0,y=0,rx=0,rz=0,sc=1):
        a=math.radians(deg);c,sn=math.cos(a),math.sin(a)
        R=np.array([[c,0,sn],[0,1,0],[-sn,0,c]])
        if rx:
            b=math.radians(rx);R=R@np.array([[1,0,0],[0,math.cos(b),-math.sin(b)],[0,math.sin(b),math.cos(b)]])
        if rz:
            b=math.radians(rz);R=R@np.array([[math.cos(b),-math.sin(b),0],[math.sin(b),math.cos(b),0],[0,0,1]])
        s.m=np.eye(4);s.m[:3,:3]=R*sc;s.m[:3,3]=(x,y,z)
    def __enter__(s):_M.append(_M[-1]@s.m)
    def __exit__(s,*a):_M.pop()
class room:
    def __init__(s,n):s.n=n
    def __enter__(s):ROOM.append(s.n)
    def __exit__(s,*a):ROOM.pop()
def add(P,N,UV,T,m,cls='V',charts=None,**k):
    """charts: list of (vertex slice, uv in metres (n,2), w, h) for lightmapped parts"""
    M=_M[-1];R=M[:3,:3];P=np.asarray(P,float)@R.T+M[:3,3];sc=np.cbrt(np.linalg.det(R));N=np.asarray(N,float)@(R/sc).T
    N=N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
    PARTS.append(dict(P=P,N=N,UV=np.asarray(UV,float),T=np.asarray(T,int),m=m,cls=cls,ch=charts,room=k.get('room') or ROOM[-1],zone=k.get('zone')))
    return PARTS[-1]
def roff():return RNG.random(2)*3.0
AX={'x':0,'y':1,'z':2}
FACES=[(0,1,2,1),(0,-1,1,2),(1,1,0,2),(1,-1,2,0),(2,1,1,0),(2,-1,0,1)] # axis,sign,u,v  -> fixed below
def _face(h,a,s,r,k,sub):
    u,v=[i for i in range(3) if i!=a]
    if np.linalg.det(np.array([np.eye(3)[u],np.eye(3)[v],s*np.eye(3)[a]]))<0:u,v=v,u
    def line(H):
        rr=min(r,H*0.999)
        e=[H-rr+rr*math.tan(math.pi/4*i/k) for i in range(k,0,-1)] if rr>0 else [H]
        inner=H-rr
        n=max(1,int(math.ceil(2*inner/sub))) if sub else 1
        mid=np.linspace(-inner,inner,n+1)
        return np.concatenate([[-x for x in e],mid,e[::-1]]) if rr>0 else np.linspace(-H,H,n+1)
    lu,lv=line(h[u]),line(h[v]);nu,nv=len(lu),len(lv)
    U,V=np.meshgrid(lu,lv,indexing='ij');Q=np.zeros((nu*nv,3));Q[:,u]=U.ravel();Q[:,v]=V.ravel();Q[:,a]=s*h[a]
    if r>0:
        rr=np.minimum(r,h*0.999);I=np.clip(Q,-(h-rr),h-rr);D=(Q-I)/rr;L=np.linalg.norm(D,axis=1,keepdims=True);N=D/np.maximum(L,1e-9);P=I+N*rr
        # ellipsoidal corners when a side is thinner than the radius
        N=N/rr;N/=np.linalg.norm(N,axis=1,keepdims=True)
    else:P=Q;N=np.zeros_like(Q);N[:,a]=s
    i,j=np.meshgrid(np.arange(nu-1),np.arange(nv-1),indexing='ij');q=(i*nv+j).ravel()
    T=np.concatenate([np.stack([q,q+nv,q+nv+1],1),np.stack([q,q+nv+1,q+1],1)])
    return P,N,T,Q[:,[u,v]]+[h[u],h[v]],u,v,2*h[u],2*h[v]
def rb(cx,cy,cz,w,hh,d,m,r=0.003,k=1,sub=None,grain=None,hide='',cls=None,fn=None,uvo=None,**kw):
    """rounded box by centre and size"""
    h=np.array([w,hh,d],float)/2;r=min(r,h.min()*0.98) if r else 0
    if grain is None:g=int(np.argmax(h))
    else:g=AX[grain]
    if cls!='N':
        cls='L' if max(w,hh,d)>0.2 else 'V'
        if cls=='L' and fn is None:sub=None
        elif fn is None and sub is None and max(w,hh,d)>0.2:sub=0.12
    M=_M[-1];wy=(M@np.array([cx,cy,cz,1]))[1];flat=abs(M[1,1])>0.999
    Ps=[];Ns=[];Ts=[];Us=[];ch=[];n0=0;off=roff() if uvo is None else uvo
    for a,s,tag in((0,1,'x+'),(0,-1,'x-'),(1,1,'y+'),(1,-1,'y-'),(2,1,'z+'),(2,-1,'z-')):
        if tag in hide:continue
        if flat and a==1 and s<0 and wy-hh/2<0.004:continue
        P,N,T,q,u,v,cw,chh=_face(h,a,s,r,k,sub)
        # uv0: v runs along the grain
        if g==u:uv=P[:,[v,u]]
        elif g==v:uv=P[:,[u,v]]
        else:uv=P[:,[u,v]]
        Ps.append(P+[cx,cy,cz]);Ns.append(N);Ts.append(T+n0);Us.append(uv+off+[0.37*a,0.61*a])
        ch.append((n0,n0+len(P),q,cw,chh));n0+=len(P)
    P,N,T,U=np.concatenate(Ps),np.concatenate(Ns),np.concatenate(Ts),np.concatenate(Us)
    if fn is not None:P=fn(P.copy(),N);N=recalc(P,T)
    return add(P,N,U,T,m,cls,ch if cls=='L' else None,**kw)
def B(x1,z1,x2,z2,y0,y1,m,r=0.003,bk=1,**k):
    return rb((x1+x2)/2,(y0+y1)/2,(z1+z2)/2,abs(x2-x1),y1-y0,abs(z2-z1),m,r,bk,**k)
def recalc(P,T,tol=1e-5):
    """smooth normals, vertices at the same place are welded"""
    _,inv=np.unique(np.round(P/tol).astype(np.int64),axis=0,return_inverse=True);inv=inv.ravel()
    fn=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]);A=np.zeros((inv.max()+1,3))
    for i in range(3):np.add.at(A,inv[T[:,i]],fn)
    N=A[inv];return N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12)
def lathe(prof,m,x=0,z=0,y=0,seg=32,crease=35,uvs=1.0,**k):
    """profile: (r,y) from bottom to top along the outer side; creases split the surface"""
    pr=np.array(prof,float);d=np.diff(pr,axis=0);keep=np.linalg.norm(d,axis=1)>1e-7;pr=np.concatenate([pr[:1],pr[1:][keep]]);d=np.diff(pr,axis=0)
    d/=np.linalg.norm(d,axis=1,keepdims=True);nn=np.stack([d[:,1],-d[:,0]],1)
    runs=[[0]]
    for i in range(1,len(d)):
        if np.dot(d[i],d[i-1])<math.cos(math.radians(crease)):runs.append([i])
        else:runs[-1].append(i)
    a=np.linspace(0,2*math.pi,seg+1);ca,sa=np.cos(a),np.sin(a);Ps=[];Ns=[];Us=[];Ts=[];n0=0;L=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(pr,axis=0),axis=1))]);rm=max(pr[:,0].max(),1e-4);off=roff()
    for rr in runs:
        idx=list(range(rr[0],rr[-1]+2));n=len(idx);nv=np.zeros((n,2))
        for q,i in enumerate(rr):nv[q]+=nn[i];nv[q+1]+=nn[i]
        nv/=np.linalg.norm(nv,axis=1,keepdims=True);p=pr[idx]
        P=np.stack([np.outer(p[:,0],sa),np.repeat(p[:,1:2],seg+1,1),np.outer(p[:,0],ca)],2).reshape(-1,3)
        N=np.stack([np.outer(nv[:,0],sa),np.repeat(nv[:,1:2],seg+1,1),np.outer(nv[:,0],ca)],2).reshape(-1,3)
        U=np.stack([np.tile(a*rm*uvs,(n,1)),np.repeat(L[idx][:,None],seg+1,1)*uvs],2).reshape(-1,2)
        # flat caps get a planar uv
        if abs(nv[:,1]).min()>0.9:U=P[:,[0,2]]
        i,j=np.meshgrid(np.arange(n-1),np.arange(seg),indexing='ij');q=(i*(seg+1)+j).ravel()
        T=np.concatenate([np.stack([q,q+1,q+seg+2],1),np.stack([q,q+seg+2,q+seg+1],1)])
        Ps.append(P);Ns.append(N);Us.append(U+off);Ts.append(T+n0);n0+=len(P)
    ch=None
    if rm>.055 and max(2*math.pi*rm,L[-1])>.3:
        ch=[];n0=0
        for rr,PP in zip(runs,Ps):
            idx=list(range(rr[0],rr[-1]+2));n=len(idx);flatc=abs(np.diff(pr[idx][:,1])).max()<1e-6
            if flatc:q=PP[:,[0,2]]+rm;w_,h_=2*rm,2*rm
            else:r_=max(pr[idx][:,0].max(),.004);l0=L[idx];q=np.stack([np.tile(a*r_,(n,1)),np.repeat((l0-l0[0])[:,None],seg+1,1)],2).reshape(-1,2);w_,h_=2*math.pi*r_,float(l0[-1]-l0[0])
            ch.append((n0,n0+len(PP),q,w_,max(h_,1e-4)));n0+=len(PP)
    P,N,U,T=np.concatenate(Ps),np.concatenate(Ns),np.concatenate(Us),np.concatenate(Ts)
    ar=np.linalg.norm(np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]),axis=1);T=T[ar>1e-10]
    return add(P+[x,y,z],N,U,T,m,'L' if ch else 'V',ch,**k)
def cyl(x,z,r,y0,y1,m,rt=None,bev=None,seg=None,hs=None,**k):
    rt=r if rt is None else rt;H=y1-y0;b=min(0.003,H*0.2,min(r,rt)*0.3) if bev is None else bev;seg=seg or (12 if max(r,rt)<0.02 else 20 if max(r,rt)<0.06 else 36)
    n=max(1,int(H/(hs or 0.12)));mid=[(r+(rt-r)*(b+(H-2*b)*i/n)/H,b+(H-2*b)*i/n) for i in range(n+1)]
    R0=max(r-b,0);R1=max(rt-b,0)
    pr=[(0,0)]+([(R0*.5,0)] if R0>0.05 else [])+[(R0,0)]+mid+[(R1,H)]+([(R1*.5,H)] if R1>0.05 else [])+[(0,H)]
    return lathe(pr,m,x,z,y0,seg,**k)
def sph(x,z,y,r,m,sx=1,sy=1,sz=1,seg=None,**k):
    n=seg or (24 if r>0.05 else 14);t=np.linspace(-math.pi/2,math.pi/2,n//2+1)
    p=lathe([(max(math.cos(a),0)*r,math.sin(a)*r) for a in t],m,0,0,0,n,crease=80,**k)
    # scale about the local centre, then move
    M=_M[-1];R=M[:3,:3];L=(p['P']-M[:3,3])@np.linalg.inv(R).T*[sx,sy,sz]+[x,y,z];p['P']=L@R.T+M[:3,3];p['N']=recalc(p['P'],p['T']);return p
def smooth(pts,n=8,closed=False):
    p=np.array(pts,float);out=[]
    if closed:q=np.concatenate([p[-1:],p,p[:2]])
    else:q=np.concatenate([2*p[:1]-p[1:2],p,2*p[-1:]-p[-2:-1]])
    for i in range(1,len(q)-2):
        for t in np.linspace(0,1,n,endpoint=False):
            a,b,c,d=q[i-1],q[i],q[i+1],q[i+2];out.append(0.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3))
    if not closed:out.append(p[-1])
    return np.array(out)
def fillet(pts,r,n=6):
    """polyline with rounded corners"""
    p=np.array(pts,float);out=[p[0]]
    for i in range(1,len(p)-1):
        a,b,c=p[i-1],p[i],p[i+1];u=(a-b)/np.linalg.norm(a-b);v=(c-b)/np.linalg.norm(c-b);l=min(r,np.linalg.norm(a-b)*.49,np.linalg.norm(c-b)*.49)
        for t in np.linspace(0,1,n+1):out.append((1-t)**2*(b+u*l)+2*t*(1-t)*b+t*t*(b+v*l))
    out.append(p[-1]);return np.array(out)
def tube(pts,r,m,seg=10,caps=True,closed=False,**k):
    p=np.array(pts,float);rr=np.broadcast_to(np.asarray(r,float),(len(p),))
    if not closed:      # long straight pieces need rings in between: their ends are usually buried in other parts
        q=[p[0]];s=[rr[0]]
        for i in range(1,len(p)):
            nd=max(1,int(np.ceil(np.linalg.norm(p[i]-p[i-1])/.07)))
            for j in range(1,nd+1):q.append(p[i-1]+(p[i]-p[i-1])*j/nd);s.append(rr[i-1]+(rr[i]-rr[i-1])*j/nd)
        p=np.array(q);rr=np.array(s)
    n=len(p)
    if closed:t=np.roll(p,-1,0)-np.roll(p,1,0)
    else:t=np.gradient(p,axis=0)
    t/=np.linalg.norm(t,axis=1,keepdims=True);u=np.cross(t[0],[0,1,0] if abs(t[0][1])<0.9 else [1,0,0]);u/=np.linalg.norm(u);Fs=[]
    for i in range(n):
        u=u-t[i]*np.dot(u,t[i]);u/=np.linalg.norm(u);Fs.append((u.copy(),np.cross(t[i],u)))
    a=np.linspace(0,2*math.pi,seg+1);Ps=[];Ns=[];Us=[];L=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))])
    for i in range(n):
        d=np.outer(np.cos(a),Fs[i][0])+np.outer(np.sin(a),Fs[i][1]);Ps.append(p[i]+d*rr[i]);Ns.append(d);Us.append(np.stack([a*rr.max(),np.full(seg+1,L[i])],1))
    N_=n
    if closed:Ps.append(Ps[0]);Ns.append(Ns[0]);Us.append(Us[0]);N_=n+1
    i,j=np.meshgrid(np.arange(N_-1),np.arange(seg),indexing='ij');q=(i*(seg+1)+j).ravel()
    T=[np.stack([q,q+1,q+seg+2],1),np.stack([q,q+seg+2,q+seg+1],1)];n0=N_*(seg+1)
    if caps and not closed:
        for e,s in((0,-1),(n-1,1)):
            Ps.append(np.concatenate([p[e:e+1],Ps[e]]));Ns.append(np.repeat(t[e:e+1]*s,seg+2,0));Us.append(np.zeros((seg+2,2)))
            c=np.arange(1,seg+1);T.append(np.stack([np.full(seg,n0),n0+c,n0+c+1] if s>0 else [np.full(seg,n0),n0+c+1,n0+c],1));n0+=seg+2
    return add(np.concatenate(Ps),np.concatenate(Ns),np.concatenate(Us)+roff(),np.concatenate(T),m,'V',**k)
def noise2(u,v,seed=0,octv=3):
    r=np.random.default_rng(seed);o=np.zeros(np.broadcast(u,v).shape)
    for k in range(octv):
        for _ in range(4):
            a,b,c=r.random()*6.28,(1.0+r.random())*2**k,r.random()*6.28;o=o+np.sin((u*math.cos(a)+v*math.sin(a))*b+c)/2**k
    return o/7
def cushion(x,y,z,w,h,d,m,seed=0,puff=1.0,pinch=0.035,n=26,rx=0,ry=0,rz=0,piping=None,**k):
    """soft scatter cushion standing on its edge: w wide (x), h high (y), d thick (z)"""
    g=np.linspace(-1,1,n+1);U,V=np.meshgrid(g,g,indexing='ij')
    prof=((1-np.abs(U)**2.6)*(1-np.abs(V)**2.6))**0.5
    wr=noise2(U*4,V*4,seed+11)*0.05*prof+0.03*np.sin(np.arctan2(V,U)*9+seed)*np.clip(np.hypot(U,V)-0.75,0,1)*prof
    pin=1-pinch*(1-np.abs(V)**2)*np.abs(U)**3;pin2=1-pinch*(1-np.abs(U)**2)*np.abs(V)**3
    X=U*w/2*pin;Y=V*h/2*pin2
    with frame(x,z,ry,y,rx,rz):
        for s in(1,-1):
            Z=s*(prof*puff+wr*(1.4 if s>0 else 1))*d/2
            P=np.stack([X,Y,Z],2).reshape(-1,3);i,j=np.meshgrid(np.arange(n),np.arange(n),indexing='ij');q=(i*(n+1)+j).ravel()
            T=np.concatenate([np.stack([q,q+n+1,q+n+2],1),np.stack([q,q+n+2,q+1],1)])
            if s<0:T=T[:,[0,2,1]]
            add(P,recalc(P,T),np.stack([X,Y],2).reshape(-1,2)+roff(),T,m,'V',**k)
        if piping:
            e=np.concatenate([np.stack([X[:,0],Y[:,0]],1)[:-1],np.stack([X[-1],Y[-1]],1)[:-1],np.stack([X[::-1,-1],Y[::-1,-1]],1)[:-1],np.stack([X[0,::-1],Y[0,::-1]],1)[:-1]])
            tube(np.concatenate([e,np.zeros((len(e),1))],1),0.004,piping,6,closed=True,**k)
def softbox(x1,z1,x2,z2,y0,y1,m,r=0.05,crown=0.02,seed=0,sub=0.05,wr=0.004,seam=None,sm=None,**k):
    """upholstery block: rounded, slightly domed, with a few wrinkles and optional seam piping"""
    cx,cy,cz=(x1+x2)/2,(y0+y1)/2,(z1+z2)/2;w,h,d=x2-x1,y1-y0,z2-z1
    def f(P,N):
        q=(P-[cx,cy,cz])/[w/2,h/2,d/2];a=np.clip(1-q[:,0]**2,0,1)**.5;b=np.clip(1-q[:,2]**2,0,1)**.5;c=np.clip(1-q[:,1]**2,0,1)**.5
        P[:,1]+=np.where(q[:,1]>0,crown*a*b,0)*np.clip(q[:,1],0,1);P[:,0]+=np.sign(q[:,0])*np.abs(q[:,0])**4*crown*.35*c*b;P[:,2]+=np.sign(q[:,2])*np.abs(q[:,2])**4*crown*.35*c*a
        n=noise2(P[:,0]*9,P[:,2]*9+P[:,1]*7,seed)*wr;return P+N*n[:,None]
    rb(cx,cy,cz,w,h,d,m,r,3,sub,fn=f,cls='V',**k)
    if seam:
        for yy in(y1-r*0.35,):
            rr=r*0.75;o=r*0.06;c=[(x1+rr,z1+o),(x2-rr,z1+o),(x2-o,z1+rr),(x2-o,z2-rr),(x2-rr,z2-o),(x1+rr,z2-o),(x1+o,z2-rr),(x1+o,z1+rr)]
            pts=[]
            for i in range(0,8,2):pts+=[c[i],c[i+1]]
            pts=np.array([(a,yy,b) for a,b in pts]);dens=[]
            for i in range(8):
                a,b=pts[i],pts[(i+1)%8]
                if i%2==0:dens+=[a+(b-a)*t for t in np.linspace(0,1,max(2,int(np.linalg.norm(b-a)/0.1)),endpoint=False)]
                else:
                    cn=np.array([b[0] if i in(1,5) else a[0],yy,a[2] if i in(1,5) else b[2]]);dens+=[(1-t)**2*a+2*t*(1-t)*cn+t*t*b for t in np.linspace(0,1,5,endpoint=False)]
            tube(np.array(dens),0.0045,sm or m,6,closed=True,**k)
def grid(P,m,flip=False,uv=None,thick=0,**k):
    """surface from an (a,b,3) array of points; thick makes a two-sided sheet"""
    a,b=P.shape[:2];i,j=np.meshgrid(np.arange(a-1),np.arange(b-1),indexing='ij');q=(i*b+j).ravel();T=np.concatenate([np.stack([q,q+b,q+b+1],1),np.stack([q,q+b+1,q+1],1)])
    if flip:T=T[:,[0,2,1]]
    V=P.reshape(-1,3);N=recalc(V,T)
    if uv is None:
        du=np.concatenate([np.zeros((1,b)),np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=2),0)]);dv=np.concatenate([np.zeros((a,1)),np.cumsum(np.linalg.norm(np.diff(P,axis=1),axis=2),1)],1);uv=np.stack([du,dv],2).reshape(-1,2)
    du=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=2).max(1))]);dv=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(P,axis=1),axis=2).max(0))]);ch=None
    if max(du[-1],dv[-1])>.2 and min(du[-1],dv[-1])>.05:ch=[(0,a*b,np.stack([np.repeat(du[:,None],b,1),np.repeat(dv[None],a,0)],2).reshape(-1,2),float(du[-1]),float(dv[-1]))]
    add(V,N,uv,T,m,'L' if ch else 'V',ch,**k)
    if thick:add(V-N*thick,-N,uv,T[:,[0,2,1]],m,'L' if ch else 'V',ch,**k)
def cloth(P,N,UV,T,m,**k):
    """simulated cloth: both layers share the uv (metres), the sign of the uv area tells them apart"""
    a=UV[T];e,f_=a[:,1]-a[:,0],a[:,2]-a[:,0];s=e[:,0]*f_[:,1]-e[:,1]*f_[:,0];Ps=[];Ns=[];Us=[];Ts=[];ch=[];n0=0;mn=UV.min(0);w,h=UV.max(0)-mn
    for g in(s>0,s<=0):
        if not g.any():continue
        u,i=np.unique(T[g],return_inverse=True);Ps.append(P[u]);Ns.append(N[u]);Us.append(UV[u]);Ts.append(i.reshape(-1,3)+n0);ch.append((n0,n0+len(u),UV[u]-mn,float(w),float(h)));n0+=len(u)
    return add(np.concatenate(Ps),np.concatenate(Ns),np.concatenate(Us),np.concatenate(Ts),m,'L',ch,**k)
_PH={}
def ph_load(i):
    """Poly Haven model -> list of objects {name,P,N,UV,T,mat}, own origin kept"""
    if i in _PH:return _PH[i]
    f=S+f'fl/cache/ph_{i}.npz'
    if not os.path.exists(f):raise SystemExit('run phconv.py for '+i)
    z=np.load(f,allow_pickle=True);_PH[i]=z['objs'].tolist();return _PH[i]
def ph(i,x,z,y=0,deg=0,sc=1.0,objs=None,m=None,lay=None,keep=None,axis=None,**k):
    """place a model; objs selects parts by index, their common base is put at (x,y,z). lay: extra (rx,rz)"""
    O=ph_load(i);O=[O[j] for j in objs] if objs is not None else O
    A=np.concatenate([o['P'] for o in O]);mn,mx=A.min(0),A.max(0);c=np.array([(mn[0]+mx[0])/2,mn[1],(mn[2]+mx[2])/2])
    rx,rz=lay or (0,0)
    with frame(x,z,deg,y,rx,rz,sc):
        for o in O:
            add(o['P']-c,o['N'],o['UV'],o['T'],m or ('ph:'+o['mat']),'V',**k)
