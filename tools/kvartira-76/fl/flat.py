# the flat: walls from the developer's plan, new furniture layout. Plan coordinates, metres.
import numpy as np,math
from geo import *
import geo
H=2.7;XW=8.33;ZB=10.17
LIGHTS=[];CAPS=[];GZ=[];OP=[]
def light(kind,x,y,z,w,col=2900,mode='e',r=.05,**k):
    M=geo._M[-1];v=M@np.array([x,y,z,1])
    if not k.pop('abs',0):
        x,y,z=v[:3]
        if kind=='AREA' and abs(M[0,2])>.7 and k.get('dir') in('down','up'):k['sx'],k['sz']=k['sz'],k['sx']
    LIGHTS.append(dict(kind=kind,p=(x,y,z),w=w,col=col,mode=mode,r=r,**k))
def asset(n,m,**k):
    z=np.load(S+f'fl/cache/s_{n}.npz');P=z['P'];cloth(P,recalc(P,z['T']),z['UV'],z['T'],m,**k)
# ---------------------------------------------------------------- walls
W=[]
def wl(x1,z1,x2,z2,y0=0,y1=H):W.append((x1,z1,x2,z2,y0,y1))
def door(x1,z1,x2,z2,top=2.1):wl(x1,z1,x2,z2,top,H);OP.append(dict(x1=x1,z1=z1,x2=x2,z2=z2,top=top))
def win(z1,z2,s0=.5,s1=2.45,n=2,d=0):
    if s0>0:wl(8.33,z1,8.6,z2,0,s0)
    wl(8.33,z1,8.6,z2,s1,H);GZ.append(dict(z1=z1,z2=z2,y0=s0,y1=s1,n=n,door=d))
def walls():
    wl(-.3,-.25,8.6,0);wl(-.3,ZB,8.6,ZB+.25);wl(-.3,0,0,5.24);wl(-.3,6.10,0,ZB);door(-.3,5.24,0,6.10,2.15)
    wl(8.33,0,8.6,.45);win(.45,2.70);wl(8.33,2.70,8.6,3.88);win(3.88,5.32);win(5.32,6.17,0,2.45,1,1);wl(8.33,6.17,8.6,7.45);win(7.45,8.28,0,2.45,1,1);win(8.28,9.84);wl(8.33,9.84,8.6,ZB)
    for a,b in((-.25,.45),(2.70,3.88),(6.17,7.45),(9.84,ZB+.25)):wl(8.6,a,8.9,b)
    wl(0,0,.29,.14);wl(6.48,0,7.19,.19);wl(1.71,0,1.86,.70);wl(1.71,1.50,1.86,2.07);door(1.71,.70,1.86,1.50)
    wl(0,2.07,2.74,2.31);wl(0,2.31,.32,4.41);wl(2.62,2.31,2.74,4.54);wl(0,4.41,1.24,4.54);wl(2.05,4.41,2.74,4.54);door(1.24,4.41,2.05,4.54)
    wl(2.62,2.85,2.88,3.0);wl(3.70,2.85,8.33,3.0);door(2.88,2.85,3.70,3.0);wl(3.79,3.0,3.98,5.02);wl(3.79,5.84,3.98,6.48);door(3.79,5.02,3.98,5.84)
    wl(6.90,.19,7.05,.71);wl(6.90,2.29,7.05,2.85);wl(6.90,.71,7.05,2.29,2.4,H);wl(0,6.48,2.45,6.78);wl(3.70,6.48,6.50,6.78);wl(2.45,6.48,3.70,6.78,2.3,H)
    wl(6.38,6.38,7.10,7.14);wl(6.50,5.76,6.95,7.81);wl(7.10,6.52,8.33,6.78);wl(6.50,9.57,6.95,ZB)
    R=[('ens',0,0,1.71,2.07),('ens',1.71,.70,1.86,1.50),('nook',6.90,0,8.33,2.85),('par',1.86,0,6.90,2.85),('par',2.88,2.85,3.70,3.0),('bath',.32,2.31,2.62,4.41),('bath',1.24,4.41,2.05,4.54),
       ('hall',0,4.54,3.79,6.48),('hall',2.74,3.0,3.79,4.54),('hall',-.3,5.24,0,6.10),('kid',3.98,3.0,8.33,6.52),('kid',3.79,5.02,3.98,5.84),('liv',0,6.78,8.33,ZB),('liv',2.45,6.48,3.70,6.78)]
    for g in GZ:R.append(('kid' if 3<g['z1']<6.2 else 'nook' if g['z1']<3 else 'liv',8.33,g['z1'],8.6,g['z2']))
    def cls(x,z):
        for n,a,b,c,d in R:
            if a<=x<=c and b<=z<=d:return n
        return 'ext'
    X=sorted({round(v,3) for w in W for v in(w[0],w[2])}|{round(v,3) for r in R for v in(r[1],r[3])}|{-.6,9.2});Z=sorted({round(v,3) for w in W for v in(w[1],w[3])}|{round(v,3) for r in R for v in(r[2],r[4])}|{-.6,10.8});Y=sorted({round(v,3) for w in W for v in w[4:]})
    X,Y,Z=map(np.array,(X,Y,Z));cx,cy,cz=[(a[1:]+a[:-1])/2 for a in(X,Y,Z)];so=np.zeros((len(cx),len(cy),len(cz)),bool)
    for a,b,c,d,e,f in W:so[np.ix_((cx>a)&(cx<c),(cy>e)&(cy<f),(cz>b)&(cz<d))]=True
    rm=[[cls(x,z) for z in cz] for x in cx];C=(X,Y,Z);CC=(cx,cy,cz)
    def mat(r,ax,s,pos,ctr):
        if r=='ext':return 'ext'
        if ax==1:return 'ceil' if s<0 else 'wall'
        if r in('ens','bath'):
            if r=='ens' and ax==0 and s>0 and abs(pos)<.01:return 'mosaic'
            if r=='bath' and ax==2 and s>0 and abs(pos-2.31)<.01:return 'mosaic'
            return 'tileW' if 1.72>ctr[0] or r=='bath' else 'wall'
        if r=='par' and ax==2 and s>0 and pos<.01:return 'acc1'
        if r=='kid' and ax==2 and s>0 and abs(pos-3.0)<.01:return 'mural' if ctr[0]<6.45 else 'wall'
        return 'wall'
    out=[]
    for ax in range(3):
        u,v=[(2,1),(0,2),(0,1)][ax]
        for s in(1,-1):
            for i in range(len(C[ax])):
                a=i-1 if s>0 else i;b=i if s>0 else i-1   # solid cell a, empty cell b
                if not(0<=a<len(CC[ax])):continue
                key=np.full((len(CC[u]),len(CC[v])),None,object)
                for p in range(len(CC[u])):
                    for q in range(len(CC[v])):
                        I=[0,0,0];I[ax]=a;I[u]=p;I[v]=q
                        if not so[tuple(I)]:continue
                        J=I.copy();J[ax]=b
                        if 0<=b<len(CC[ax]):
                            if so[tuple(J)]:continue
                            r=rm[J[0]][J[2]] if ax!=1 else rm[I[0]][I[2]]
                        else:
                            if ax==1:continue
                            r='ext'
                        ctr=[0,0,0];ctr[ax]=C[ax][i];ctr[u]=CC[u][p];ctr[v]=CC[v][q]
                        key[p,q]=(r,mat(r,ax,s,C[ax][i],ctr))
                out+=[(ax,s,C[ax][i],u,v,g) for g in greedy(key,C[u],C[v])]
    # floors and ceilings from the empty cells
    for yk,s,pos in((0,1,0.0),(len(cy)-1,-1,H)):
        key=np.full((len(cx),len(cz)),None,object)
        for p in range(len(cx)):
            for q in range(len(cz)):
                r=rm[p][q]
                if so[p,yk,q] or r=='ext':continue
                key[p,q]=(r,('tileF' if r in('ens','bath') else 'floor') if s>0 else 'ceil')
        out+=[(1,s,pos,0,2,g) for g in greedy(key,X,Z)]
    for ax,s,pos,u,v,(a0,a1,b0,b1,(r,m)) in out:
        if m=='ext' and ax==0 and pos<8 and s>0:continue
        P=np.zeros((4,3));P[:,ax]=pos;P[:,u]=[a0,a1,a1,a0];P[:,v]=[b0,b0,b1,b1];N=np.zeros((4,3));N[:,ax]=s
        T=np.array([[0,1,2],[0,2,3]])
        if np.dot(np.cross(P[1]-P[0],P[2]-P[0]),N[0])<0:T=T[:,[0,2,1]]
        if m=='mural':UV=np.stack([(P[:,0]-3.98)/2.47,np.clip(P[:,1]/2.7,0,1)],1)
        elif ax==1:UV=P[:,[0,2]]*[1,-1]
        else:UV=P[:,[u,1]]*[1,1]
        q=np.stack([P[:,u]-a0,P[:,v]-b0],1);add(P,N,UV,T,m,'L',[(0,4,q,a1-a0,b1-b0)],room=r,zone='c' if m=='ceil' and pos==H else None)
    for a,b,c,d,e,f in W:CAPS.append((a,b,c,d,e,f))
def greedy(key,U,V):
    n,m=key.shape;done=np.zeros((n,m),bool);o=[]
    for p in range(n):
        for q in range(m):
            k=key[p,q]
            if k is None or done[p,q]:continue
            e=q
            while e+1<m and key[p,e+1]==k and not done[p,e+1]:e+=1
            f=p
            while f+1<n and all(key[f+1,t]==k and not done[f+1,t] for t in range(q,e+1)):f+=1
            done[p:f+1,q:e+1]=True;o.append((U[p],U[f+1],V[q],V[e+1],k))
    return o
# ---------------------------------------------------------------- openings, skirting
def joinery():
    for g in GZ:
        z1,z2,y0,y1,n=g['z1'],g['z2'],g['y0'],g['y1'],g['n'];r='kid' if 3<z1<6.2 else 'nook' if z1<3 else 'liv';f=.055;xa,xb=8.44,8.52
        with room(r):
            fr='white' if True else 'metal'
            B(xa,z1,xb,z1+f,y0,y1,fr,.004);B(xa,z2-f,xb,z2,y0,y1,fr,.004);B(xa,z1,xb,z2,y1-f,y1,fr,.004);B(xa,z1,xb,z2,y0,y0+f,fr,.004)
            w=(z2-z1-2*f)/n
            for i in range(n):
                a=z1+f+i*w;b=a+w;s=.05;xc,xd=8.425,8.50
                B(xc,a+.004,xd,a+s,y0+f+.004,y1-f-.004,fr,.006);B(xc,b-s,xd,b-.004,y0+f+.004,y1-f-.004,fr,.006);B(xc,a+s,xd,b-s,y0+f+.004,y0+f+s,fr,.006);B(xc,a+s,xd,b-s,y1-f-s,y1-f-.004,fr,.006)
                B(8.46,a+s,8.466,b-s,y0+f+s,y1-f-s,'glass',0,cls='N')
                if i==0 or g['door']:
                    hz=b-.027;B(8.415,hz-.012,8.425,hz+.012,(y0+y1)/2-.07 if not g['door'] else .98,(y0+y1)/2+.07 if not g['door'] else 1.12,'steel',.004,cls='V');yy=(y0+y1)/2 if not g['door'] else 1.05;tube(fillet([(8.42,yy,hz),(8.385,yy,hz),(8.385,yy,hz-.11)],.015),.0075,'steel',8)
            if y0>0:
                B(8.22,z1-.05,8.44,z2+.05,y0-.004,y0+.028,'white',.006)
                # panel radiator below the sill
                B(8.245,z1+.15,8.315,z2-.15,.12,y0-.07,'white',.008);
                for t in np.arange(z1+.2,z2-.18,.05):B(8.2425,t,8.246,t+.018,.15,y0-.10,'white2',0,cls='V')
            else:B(8.33,z1,8.6,z2,0,.03,'stone',.004)
    for o in OP:
        x1,z1,x2,z2,tp=o['x1'],o['z1'],o['x2'],o['z2'],o['top'];c,t=.07,.012
        if x1<0:continue
        side=(('ens','par') if x1<2 and z1<1 else ('bath','hall') if z1>4 and x1<2 else ('par','hall') if z1<3 else ('hall','kid'))
        m='white2'
        if x2-x1<z2-z1:
            for x,s,r in((x1,-1,side[0]),(x2,1,side[1])):
                a,b=sorted((x,x+s*t))
                with room(r):B(a,z1-c,b,z1,0,tp+c,m,.002);B(a,z2,b,z2+c,0,tp+c,m,.002);B(a,z1,b,z2,tp,tp+c,m,.002)
            with room(side[1]):B(x1,z1,x2,z1+.02,0,tp,m,.002);B(x1,z2-.02,x2,z2,0,tp,m,.002);B(x1,z1+.02,x2,z2-.02,tp-.02,tp,m,.002)
        else:
            for z,s,r in((z1,-1,side[0]),(z2,1,side[1])):
                a,b=sorted((z,z+s*t))
                with room(r):B(x1-c,a,x1,b,0,tp+c,m,.002);B(x2,a,x2+c,b,0,tp+c,m,.002);B(x1,a,x2,b,tp,tp+c,m,.002)
            with room(side[1]):B(x1,z1,x1+.02,z2,0,tp,m,.002);B(x2-.02,z1,x2,z2,0,tp,m,.002);B(x1+.02,z1,x2-.02,z2,tp-.02,tp,m,.002)
    def leaf(r,x,z,deg,w,h=2.07,m='white2',flip=1):
        with room(r),frame(x,z,deg):
            rb(w/2,h/2+.006,0,w-.006,h-.008,.04,m,.003);
            for s in(1,-1):
                rb(w/2,.62,s*.0205,w-.24,.86,.004,m,.0018,cls='L');rb(w/2,1.52,s*.0205,w-.24,.72,.004,m,.0018,cls='L')
                hx=w-.06;tube(fillet([(hx,1.02,s*.02),(hx,1.02,s*.065),(hx-.12,1.02,s*.065)],.02),.008,'metal',8)
                with frame(hx,s*.0215,0,1.02,90):cyl(0,0,.024,-.004,.004,'metal')
    leaf('par',1.875,1.49,8,.77);leaf('par',2.895,2.84,82,.79);leaf('hall',2.035,4.553,262,.78);leaf('kid',3.992,5.035,72,.79)
    # steel entrance door, closed
    with room('hall'):
        B(-.17,5.27,-.09,6.07,.02,2.12,'frontT',.004);B(-.18,5.24,-.02,5.28,0,2.15,'frontT',.004);B(-.18,6.06,-.02,6.10,0,2.15,'frontT',.004);B(-.18,5.28,-.02,6.06,2.11,2.15,'frontT',.004);B(-.3,5.24,0,6.10,0,.012,'stone',.002)
        for y in(.35,.95,1.55):B(-.0905,5.36,-.086,5.98,y-.25,y+.25,'frontT',.002)
        tube(fillet([(-.09,1.03,5.36),(-.035,1.03,5.36),(-.035,1.03,5.49)],.02),.009,'steel',8);B(-.09,5.335,-.082,5.385,.93,1.13,'steel',.004,cls='V');B(-.09,5.335,-.082,5.385,1.25,1.33,'steel',.004,cls='V')
    # skirting along every free wall face
    for p in list(PARTS):
        if p['cls']!='L' or p['m'] not in('wall','acc1','mural') or p['room'] in('ens','bath','ext'):continue
        P=p['P'];n=p['N'][0]
        if abs(n[1])>.5 or P[:,1].min()>.01 or P[:,0].max()>8.34 or P[:,0].min()<-.01:continue
        a,b=P.min(0),P.max(0);t=.012;h=.08
        if max(b[0]-a[0],b[2]-a[2])<.06:continue
        with room(p['room']):
            if abs(n[0])>.5:x=a[0];B(min(x,x+n[0]*t),a[2],max(x,x+n[0]*t),b[2],0,h,'white2',.002,hide='x-' if n[0]>0 else 'x+')
            else:z=a[2];B(a[0],min(z,z+n[2]*t),b[0],max(z,z+n[2]*t),0,h,'white2',.002,hide='z-' if n[2]>0 else 'z+')
# ---------------------------------------------------------------- small modules
def books(x0,z0,y,L,dep=.2,seed=0,hmax=.27,lean=True,pal=None):
    """row of books along +x, spines towards +z (front face at z0)"""
    r=np.random.default_rng(seed);C=pal or ['book5','book3','book5','book1','book3','book5','book2','book3','book4','book5','book6'];u=0;last=None
    while u<L-.02:
        w=r.uniform(.016,.042);h=min(hmax,r.choice([.2,.215,.235,.255])*r.uniform(.94,1.05));d=dep*r.uniform(.82,1);m=C[r.integers(len(C))]
        if u+w>L:break
        rb(x0+u+w/2,y+h/2,z0-d/2,w-.001,h,d,m,.003,1,cls='V');rb(x0+u+w/2,y+h+.0002-.004,z0-d/2-.003,w-.006,.006,d-.012,'bookP',0,cls='V',hide='x+x-y-')
        u+=w+.0008
        if r.random()<.09 and u<L-.12:u+=r.uniform(.03,.09)
def stack(x,z,y,n,seed=0,s=1.0,deg=0):
    r=np.random.default_rng(seed);C=['book5','book3','book1','book2','book4','book6']
    with frame(x,z,deg,y):
        yy=0
        for i in range(n):
            h=r.uniform(.018,.034)*s;w,d=.24*s*r.uniform(.88,1.02),.17*s*r.uniform(.9,1.02);a=r.uniform(-7,7);m=C[(i*2+seed)%6]
            with frame(0,0,a):rb(0,yy+h/2,0,w,h,d,m,.003,1,cls='V');rb(.003,yy+h/2,.003,w,h-.007,d,'bookP',0,cls='V',hide='x-z-y-y+')
            yy+=h
        return yy
def slab(cx,cz,w,d,y0,y1,m,R=.1,bev=.006,n=8,sup=2,top='L',**k):
    """table top: rounded rectangle, bevelled edge"""
    a=[]
    for i,(sx,sz) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
        for t in np.linspace(0,math.pi/2,n+1):
            q=t+i*math.pi/2;a.append((sx*(w/2-R)+R*math.cos(q),sz*(d/2-R)+R*math.sin(q)))
    a=np.array(a);cn=np.array([(np.sign(x)*(w/2-R) if abs(x)>w/2-R-1e-9 else x,np.sign(z)*(d/2-R) if abs(z)>d/2-R-1e-9 else z) for x,z in a]);nn=a-cn;nn/=np.maximum(np.linalg.norm(nn,axis=1,keepdims=True),1e-9)
    N=len(a);rings=[(bev,y0),(0,y0+bev),(0,y1-bev),(bev*.3,y1-bev*.3),(bev,y1)]
    P=np.concatenate([np.stack([cx+(a-nn*o)[:,0],np.full(N,y),cz+(a-nn*o)[:,1]],1) for o,y in rings]);L=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(a,axis=0),axis=1))])
    U=np.concatenate([np.stack([np.full(N,y*1.0),L],1) for o,y in rings]);T=[]
    for i in range(len(rings)-1):
        for j in range(N):
            q=i*N+j;q2=i*N+(j+1)%N;T+=[(q,q+N,q2+N),(q,q2+N,q2)]
    add(P,recalc(P,np.array(T)),U,T,m,'V',**k)
    I=a-nn*bev;q=I+[w/2,d/2];fan=[(0,j+1,j) for j in range(1,N-1)];Pt=np.stack([I[:,0]+cx,np.full(N,y1),I[:,1]+cz],1);uv=I if d>w else I[:,[1,0]]
    add(Pt,np.tile([0,1,0],(N,1)),uv+roff(),fan,m,top,[(0,N,q,w,d)],**k)
    if y0>.02:Pt=Pt.copy();Pt[:,1]=y0;add(Pt,np.tile([0,-1,0],(N,1)),uv,[(f[0],f[2],f[1]) for f in fan],m,'V',**k)
def lantern(x,z,y,r,sq=.86,m='paper'):
    n=54;t=np.linspace(-1.42,1.42,n);pr=[(r*math.cos(a)*(1+.012*math.cos(i*math.pi)),r*sq*math.sin(a)/math.sin(1.42)) for i,a in enumerate(t)]
    lathe(pr,m,x,z,y,40,crease=89);cyl(x,z,.0035,y+r*sq,H,'cord',cls_='V') if False else tube([(x,y+r*sq,z),(x,H,z)],.003,'cord',6,zone='c');cyl(x,z,.05,H-.025,H,'white',zone='c')
def spot(x,z,w=9,mode='e',col=3000,ring='white'):
    lathe([(.030,-.012),(.044,-.006),(.046,0)],ring,x,z,H,24,zone='c');lathe([(.0,.0),(.030,.0)],'bulb',x,z,H-.0105,16,zone='c');P=PARTS[-1];P['N']*=-1;P['T']=P['T'][:,[0,2,1]];P['cls']='N'
    light('SPOT',x,H-.02,z,w,col,mode,.03,ang=105,blend=.7)
def pot(x,z,r,h,m='pot',y=0,rb_=None):
    rb_=rb_ or r*.78;lathe([(0,0),(rb_,0),(rb_*1.04,.012),(r,h-.012),(r*.99,h),(r*.9,h),(r*.88,h-.03),(0,h-.03)],m,x,z,y,40);lathe([(0,.0),(r*.87,.0)],'soil',x,z,y+h-.028,28);p=PARTS[-1]
    if p['N'][:,1].mean()<0:p['N']*=-1;p['T']=p['T'][:,[0,2,1]]
def disc(x,y,z,r,m,axis='z',t=.02,seg=56,R2=None,**k):
    with frame(x,z,{'z':0,'x':90,'-z':180,'-x':270}[axis],y,90):cyl(0,0,r,0,t,m,seg=seg,**k)
def downlist(pts,**k):
    for x,z in pts:spot(x,z,**k)
def art(x,y,z,w,h,deg,idx,m='wood'):
    """framed print; idx selects the quarter of the sheet"""
    with frame(x,z,deg,y):
        t=.018;rb(0,h/2-t/2,.012,w,t,.024,m,.002);rb(0,-h/2+t/2,.012,w,t,.024,m,.002);rb(-w/2+t/2,0,.012,t,h-2*t,.024,m,.002);rb(w/2-t/2,0,.012,t,h-2*t,.024,m,.002)
        a,b=w/2-t,h/2-t;P=np.array([[-a,-b,.014],[a,-b,.014],[a,b,.014],[-a,b,.014]]);s=.5;mx=min(1,a/b)*.25*.97;my=min(1,b/a)*.25*.97;cx,cy=((idx%2)*.5+.25,.75-(idx//2)*.5)
        add(P,np.tile([0,0,1],(4,1)),[[cx-mx,cy-my],[cx+mx,cy-my],[cx+mx,cy+my],[cx-mx,cy+my]],[[0,1,2],[0,2,3]],'art','L',[(0,4,P[:,:2]+[a,b],2*a,2*b)])
def slide_doors(w,h,d,ms,seed=0):
    """sliding wardrobe in the local frame: back at z=0, width along x centred"""
    B(-w/2,0,-w/2+.022,d,0,h,'white2',.002);B(w/2-.022,0,w/2,d,0,h,'white2',.002);B(-w/2+.022,0,w/2-.022,d,h-.022,h,'white2',.002);B(-w/2+.022,.0,w/2-.022,d-.012,0,.05,'plinth',.002);B(-w/2+.022,.02,w/2-.022,.03,.05,h-.022,'white2',0)
    n=len(ms);dw=(w-.044)/n+.02
    for i,m in enumerate(ms):
        z=d-.035 if i%2 else d-.075;x=-w/2+.022+i*(dw-.02)*(1 if i<n-1 else 1)+dw/2-(.02 if i==n-1 else 0);y0,y1=.055,h-.027
        if m=='mirror':B(x-dw/2+.018,z,x+dw/2-.018,z+.022,y0+.018,y1-.018,'mirror',0,cls='N');fm='metal'
        else:B(x-dw/2+.004,z,x+dw/2-.004,z+.022,y0,y1,m,.002,grain='y');fm='metal'
        for a in(-1,1):B(x+a*(dw/2)-.018*(a>0),z-.004,x+a*(dw/2)+.018*(a<0),z+.028,y0,y1,fm,.002)
        if m=='mirror':B(x-dw/2+.018,z-.004,x+dw/2-.018,z+.026,y1-.018,y1,fm,.002);B(x-dw/2+.018,z-.004,x+dw/2-.018,z+.026,y0,y0+.018,fm,.002)
def dchair(x,z,deg):
    with frame(x,z,deg):
        for s in(-1,1):
            tube([(s*.215,0,.205),(s*.205,.2,.195),(s*.195,.43,.185)],[.0125,.0165,.018],'wood',12);tube(smooth([(s*.205,0,-.215),(s*.2,.25,-.195),(s*.2,.45,-.2),(s*.215,.62,-.225),(s*.225,.735,-.245)],4),np.interp(np.linspace(0,1,17),[0,.5,1],[.0125,.019,.014]),'wood',12)
            tube([(s*.2,.40,.18),(s*.2,.40,-.19)],.0125,'wood',10);tube([(s*.207,.2,.19),(s*.2,.2,-.19)],.009,'wood',8)
        tube([(-.2,.40,.182),(.2,.40,.182)],.0125,'wood',10);tube([(-.2,.40,-.19),(.2,.40,-.19)],.0125,'wood',10)
        softbox(-.225,-.2,.225,.215,.405,.452,'chairU',.02,.008,int(x*9+z*7),.045,.0015)
        def f(P,N):
            q=P[:,0]/.25;P[:,2]-=.055*(1-q*q);P[:,1]+=.012*(1-q*q);return P
        rb(0,.705,-.243,.5,.085,.024,'wood',.011,3,.03,grain='x',fn=f,cls='V')
def vase_branches(x,z,y,seed=0,m='ceramic_vase_04',h=.6,n=5):
    ph(m,x,z,y);r=np.random.default_rng(seed);top=y+.33
    for i in range(n):
        a=r.uniform(0,6.28);t=r.uniform(.12,.4);L=h*r.uniform(.7,1);p=[(x,top-.18,z)]
        for k in range(1,6):q=k/5;p.append((x+math.cos(a)*math.sin(t)*L*q*(1+.15*math.sin(k*2+i)),top+math.cos(t)*L*q,z+math.sin(a)*math.sin(t)*L*q*(1+.1*math.cos(k*3))))
        p=smooth(p,3);tube(p,np.linspace(.0034,.0014,len(p)),'branch',5)
        for k in range(6,len(p),1):
            for s in range(2):
                b=r.uniform(0,6.28);d=np.array([math.cos(b),.55,math.sin(b)]);d/=np.linalg.norm(d);leaf_(p[k],d,r.uniform(.028,.05),r)
def leaf_(p,d,L,r,m='green',w=.38):
    u=np.cross(d,[0,1,0]);u/=np.linalg.norm(u);n=np.cross(u,d);t=np.linspace(0,1,5);W=[0,.8,1,.7,0];P=[]
    for i,q in enumerate(t):c=np.array(p)+d*L*q+n*(-.25*L*q*q);P+=[c-u*W[i]*L*w/2,c+n*.03*L,c+u*W[i]*L*w/2]
    P=np.array(P);T=[]
    for i in range(4):
        a=i*3;T+=[(a,a+1,a+4),(a,a+4,a+3),(a+1,a+2,a+5),(a+1,a+5,a+4)]
    T=np.array(T);N=recalc(P,T);add(P,N,P[:,[0,2]],T,m,'V');add(P-N*.0004,-N,P[:,[0,2]],T[:,[0,2,1]],m,'V')
def curtain(x,z1,z2,y0,y1,m,wl_=.105,amp=.032,seed=0):
    r=np.random.default_rng(seed);n=int((z2-z1)/wl_*12);ny=16;zz=np.linspace(z1,z2,n);yy=np.linspace(y0,y1,ny);P=np.zeros((n,ny,3));f=r.uniform(0,6)
    for j,y in enumerate(yy):
        q=(y-y0)/(y1-y0);a=amp*(1-.35*q);ph_=2*math.pi*zz/wl_+.5*np.sin(zz*7+f)+.35*np.sin(y*1.7+zz*3+f)*(1-q)
        P[:,j,0]=x+a*np.sin(ph_)+.006*np.sin(zz*31+y*2.2);P[:,j,1]=y;P[:,j,2]=zz+.018*np.cos(ph_)*(1-.3*q)
    grid(P,m,thick=.003)
def switch(x,y,z,deg,n=1,m='white'):
    with frame(x,z,deg,y):
        for i in range(n):rb((i-(n-1)/2)*.071,0,.004,.07,.08,.008,m,.003,1,cls='V');rb((i-(n-1)/2)*.071,0,.0095,.045,.055,.004,m,.002,1,cls='V')
exec(open(S+'fl/rooms.py').read())
def build():
    walls();joinery();living();kitchen();dining();bay();hall();parents();nook();kids();ensuite();bathroom();balcony()
    for p in PARTS:   # closed parts must face outwards, the viewer draws one side only
        if p['cls']=='N' or p['m'] in('throw','curtain','tent','green') or p['m'].startswith('ph:') or (p['m']=='ceramW' and len(p['T'])==768):continue
        P=p['P']-p['P'].mean(0);t=p['T'];g=np.cross(P[t[:,1]]-P[t[:,0]],P[t[:,2]]-P[t[:,0]]);g[(g*p['N'][t].sum(1)).sum(1)<0]*=-1
        if np.linalg.norm(g.sum(0))>.02*np.linalg.norm(g,axis=1).sum():continue   # an open sheet has no inside
        if (P[t[:,0]]*g).sum()/6<-1e-7:p['N']=-p['N']
if __name__=='__main__':
    build();v=sum(len(p['P']) for p in PARTS);t=sum(len(p['T']) for p in PARTS);print(len(PARTS),'parts',v,'verts',t,'tris')
    c={}
    for p in PARTS:k=(p['cls']);c[k]=c.get(k,0)+len(p['P'])
    print(c,'charts',sum(len(p['ch'] or []) for p in PARTS),'area L',sum(a*b for p in PARTS if p['ch'] for *_,a,b in p['ch']))
    big={}
    for p in PARTS:big[p['m']]=big.get(p['m'],0)+len(p['P'])
    print(sorted(big.items(),key=lambda x:-x[1])[:24])
