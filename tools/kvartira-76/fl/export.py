# export.py: geometry, palettes, model texture atlas, walk map -> raw files for pack.mjs
import pickle,json,numpy as np,os,sys
from PIL import Image
import mats
from mats import M,STY,SCALE,EMIT
S=__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/';C=S+'cache/';O=S+'out/';os.makedirs(O,exist_ok=True)
G=pickle.load(open(C+'geo.pkl','rb'));PM=json.load(open(C+'ph_mats.json'))
lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
hx=lambda h:lin(np.array([int(h[i:i+2],16)/255 for i in(1,3,5)]))
used=sorted({p['m'] for k in 'LVN' for p in G[k]});phs=[m for m in used if m.startswith('ph:')]
# ---- atlas for the scanned models
cnt={m:sum(len(p['T']) for p in G['V'] if p['m']==m) for m in phs}
big=['ph:potted_plant_01_leaves','ph:calathea_orbifolia_01','ph:pachira_aquatica_01_leaves','ph:modern_arm_chair_01_pillow','ph:modern_arm_chair_01_legs','ph:tea_set_01','ph:wicker_basket_02','ph:potted_plant_02_leaves','ph:planter_box_01']
phs=[m for m in big if m in phs]+[m for m in phs if m not in big];AT=np.zeros((2048,2048,4),np.uint8);AT[...,3]=255;slot={};x=y=0;i=0;free=[]
for m in phs:
    if m in big:n=512;sx,sy=(i%4)*512,(i//4)*512;i+=1
    else:
        if not free:sx,sy=(i%4)*512,(i//4)*512;i+=1;free=[(sx,sy),(sx+256,sy),(sx,sy+256),(sx+256,sy+256)]
        n=256;sx,sy=free.pop(0)
    slot[m]=(sx,sy,n);d=PM[m[3:]]
    im=Image.open(d['d']).convert('RGBA') if d.get('d') else Image.new('RGBA',(64,64),tuple(int(255*c) for c in d['base'])+(255,));im=im.resize((n-8,n-8),Image.LANCZOS);a=np.pad(np.asarray(im),((4,4),(4,4),(0,0)),mode='edge');AT[sy:sy+n,sx:sx+n]=a
assert i<=16
al=AT[...,3];print('atlas slots',i)
Image.fromarray(AT).save(O+'ph.webp',quality=84,method=5,alpha_quality=80)
# ---- palettes
names=[m for m in used if not m.startswith('ph:')]+phs;idx={m:i for i,m in enumerate(names)};assert len(names)<256
pal={}
for s in STY:
    a=np.zeros((2,256,4),np.float32)
    for m,i in idx.items():
        if m.startswith('ph:'):
            d=PM[m[3:]];r,me=.6,0
            if d.get('arm'):q=np.asarray(Image.open(d['arm']).convert('RGB').resize((64,64)),float).reshape(-1,3).mean(0)/255;r,me=q[1],q[2]
            a[0,i]=[.72,.72,.72,r];a[1,i]=[me if me>.5 else 0,0,0,0]
        else:
            st,c,ro,me,nk=M[m];a[0,i,:3]=hx(STY[s].get(c,c));a[0,i,3]=ro;fl=1 if m in('wall','acc1','ext','ceil','mural') else 0;a[1,i]=[me,nk,EMIT.get(m,0),fl]
    pal[s]=np.round(a,4).reshape(-1).tolist()
# ---- chunks
def setof(m):
    if m.startswith('ph:'):return 'ph'
    return M[m][0]
ch={};lv={}
o=0
def add(key,P,N,UV,T,m,U1=None,vi=None):ch.setdefault(key,[]).append((P,N,UV,T,idx[m],U1,vi))
def uvs(p):
    m=p['m'];u=p['UV'].astype(np.float64)
    if m.startswith('ph:'):sx,sy,n=slot[m];u=np.clip(u,0,1);return np.stack([(sx+4+u[:,0]*(n-8))/2048,1-(sy+4+(1-u[:,1])*(n-8))/2048],1)
    k=setof(m)
    if k.startswith('N:') or k=='plain':return u*0
    if k in('art','mural'):return u
    sc=SCALE[k];sc=np.array(sc if isinstance(sc,tuple) else(sc,sc));u=u/sc
    return u-np.floor(u.min(0))
def lap(p):
    """floors, walls and ceilings are made of several plates: a 1.5 mm overlap hides the hairlines between them"""
    P=p['P'];s=P.max(0)-P.min(0)
    if len(P)!=4 or p['m'] not in('floor','wall','ceil','tileF','tileW') or np.sort(s)[0]>1e-4 or np.sort(s)[1]<.05:return p
    d=np.sign(P-(P.max(0)+P.min(0))/2)*.0015;d[:,int(s.argmin())]=0;B,*_=np.linalg.lstsq(P-P.mean(0),p['UV']-p['UV'].mean(0),rcond=None);return dict(p,P=(P+d).astype(P.dtype),UV=(p['UV']+d@B).astype(p['UV'].dtype))
G['L']=[lap(p) for p in G['L']]
for p in G['L']:
    n=len(p['P']);A=G['A'][o:o+n];U=G['U'][o:o+n];o+=n;u=uvs(p)
    for k in np.unique(A):
        q=A==k;ix=np.cumsum(q)-1;T=p['T'][q[p['T']].all(1)];add((p['room'],setof(p['m']),'L%d'%k,p['zone'] or ''),p['P'][q],p['N'][q],u[q],ix[T],p['m'],U[q])
o=0
for p in G['V']:n=len(p['P']);add((p['room'],setof(p['m']),'V',p['zone'] or ''),p['P'],p['N'],uvs(p),p['T'],p['m'],None,np.arange(o,o+n));o+=n
NV=o
mk=0
for p in G['N']:
    mk+=p['m']=='mirror';add((p['room'],setof(p['m']),'N',(p['zone'] or '') if p['m']!='mirror' else 'm%d'%mk),p['P'],p['N'],uvs(p),p['T'],p['m'])
FL=0;raw=open(O+'raw.bin','wb');J=[];off=0
def w(a):
    global off
    b=a.tobytes();raw.write(b);r=[off,a.size];off+=len(b);pad=-off%4;raw.write(b'\0'*pad);off+=pad;return r
for key in sorted(ch,key=str):
    q=ch[key];n=0;Ts=[]
    for a in q:Ts.append(a[3]+n);n+=len(a[0])
    P=np.concatenate([a[0] for a in q]).astype(np.float32);N=np.concatenate([a[1] for a in q]).astype(np.float32);N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9);U=np.concatenate([a[2] for a in q]).astype(np.float32);T=np.concatenate(Ts).astype(np.uint32);g=np.cross(P[T.reshape(-1,3)[:,1]]-P[T.reshape(-1,3)[:,0]],P[T.reshape(-1,3)[:,2]]-P[T.reshape(-1,3)[:,0]]);T=T.reshape(-1,3);fl=(g*N[T].sum(1)).sum(1)<0;T[fl]=T[fl][:,[0,2,1]];FL+=int(fl.sum());I=np.concatenate([np.full(len(a[0]),a[4]) for a in q]).astype(np.uint8)
    d=dict(room=key[0],set=key[1],cls=key[2],zone=key[3],nv=n,P=w(P.ravel()),N=w(N.ravel()),U=w(U.ravel()),T=w(T.ravel()),I=w(I))
    if key[2][0]=='L':d['U1']=w(np.concatenate([a[5] for a in q]).astype(np.float32).ravel())
    if key[2]=='V':d['V']=w(np.concatenate([a[6] for a in q]).astype(np.uint32))
    J.append(d)
raw.close()
# ---- height map for walking: 5 cm cells, highest thing below 1.9 m
X0,Z0,CS=-.35,-.3,.05;W,H=198,216;hm=np.zeros((H,W),np.float32)
for k in 'LVN':
    for p in G[k]:
        if p['zone']=='c' or p['m'] in('ext',) and 0:continue
        P=p['P'][p['T']];
        a,b,c=P[:,0],P[:,1],P[:,2];ar=np.linalg.norm(np.cross(b-a,c-a),axis=1)/2;mx=np.maximum(np.ptp(P[...,0],1),np.ptp(P[...,2],1));nn=np.clip(np.ceil(mx/.025).astype(int),1,500)
        for n in np.unique(nn):
            s=nn==n;i,j=np.meshgrid(np.arange(n+1),np.arange(n+1),indexing='ij');q=i+j<=n;u=(i[q]/n)[:,None,None];v=(j[q]/n)[:,None,None];pts=(a[s]*(1-u-v)+b[s]*u+c[s]*v).reshape(-1,3);pts=pts[pts[:,1]<1.95];gx=((pts[:,0]-X0)/CS).astype(int);gz=((pts[:,2]-Z0)/CS).astype(int);ok=(gx>=0)&(gx<W)&(gz>=0)&(gz<H);np.maximum.at(hm,(gz[ok],gx[ok]),pts[ok,1])
import flat
if not flat.W:flat.walls()
ce=lambda v,o0:max(0,int(np.floor((v-o0)/CS+1e-6)))
for x1,z1,x2,z2,y0,y1 in flat.W:
    if y0<1.9:hm[ce(z1,Z0):ce(z2,Z0),ce(x1,X0):ce(x2,X0)]=2.7 if y1>1.9 else y1
for a,b in((5.40,6.10),(7.53,8.21)):hm[ce(a,Z0):ce(b,Z0),ce(8.12,X0):ce(8.72,X0)]=0   # balcony doors can be walked through
free=hm<.085
from collections import deque
def erode(f,r):
    k=int(np.ceil(r/CS));g=f.copy()
    for dz in range(-k,k+1):
        for dx in range(-k,k+1):
            if (dx*dx+dz*dz)**.5*CS<=r:g&=np.roll(np.roll(f,dz,0),dx,1)
    return g
wk=erode(free,.17);seed=(int((8.95-Z0)/CS),int((3.5-X0)/CS));vis=np.zeros_like(wk);dq=deque([seed]);vis[seed]=1
while dq:
    z,x=dq.popleft()
    for dz,dx in((1,0),(-1,0),(0,1),(0,-1)):
        a,b=z+dz,x+dx
        if 0<=a<H and 0<=b<W and wk[a,b] and not vis[a,b]:vis[a,b]=1;dq.append((a,b))
wk=vis.astype(bool)
for n,(x,z) in dict(hall=(2.0,5.8),bath=(1.6,3.75),ens=(1.35,1.35),par=(3.9,2.4),nook=(7.3,1.2),kid=(5.4,4.7),liv=(3.3,8.0),kit=(1.3,8.7),bay=(7.6,8.0),bal=(9.0,7.9),balk=(9.0,5.6)).items():
    i,j=int((z-Z0)/CS),int((x-X0)/CS);print(n,'reach' if wk[i-2:i+3,j-2:j+3].any() else 'BLOCKED',end=' | ')
b=(np.clip(np.round(hm*40),0,120).astype(np.uint8)|(wk.astype(np.uint8)<<7));b.tofile(O+'walk.bin');Image.fromarray(np.where(wk[...,None],[120,200,120],(np.clip(hm/2.7,0,1)*255)[...,None].repeat(3,2)).astype(np.uint8)).resize((W*4,H*4),0).save(S+'walk.png')
json.dump(dict(chunks=J,pal=pal,names=names,nv=NV,walk=[X0,Z0,CS,W,H],walls=[[round(float(v),3) for v in q] for q in flat.W]),open(O+'raw.json','w'));print();print('flipped',FL,len(J),'chunks',NV,'V verts',off//1024,'KB raw')
