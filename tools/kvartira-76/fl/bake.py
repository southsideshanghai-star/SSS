# bake.py prep | bake.py <style> <day|eve> <target> <spp>   target: 0..n-1 atlas or V
import sys,os,pickle,time,math,numpy as np,bpy
import scene,geo,mats
from geo import S,PARTS
C=S+'fl/cache/';SZ=2048
def parts(drop=True):
    import flat;bpy.ops.wm.read_factory_settings(use_empty=True);flat.build()
    for p in PARTS:
        if p['cls']=='N' and not (p['m'] in mats.M and mats.M[p['m']][0].startswith('N:')):p['cls']='V';p['ch']=None
        elif p['m'] in mats.M and mats.M[p['m']][0].startswith('N:'):p['cls']='N'
    return PARTS,flat.LIGHTS
def cat(parts,k):return np.concatenate([p[k] for p in parts])
def tris(parts):
    o=0;T=[]
    for p in parts:T.append(p['T']+o);o+=len(p['P'])
    return np.concatenate(T)
def pack(ch,dens,size,n):
    """ch: list of (w,h) in metres, dens: metres per texel -> atlas, x, y, nx, ny; shelf packing"""
    nx=np.maximum(2,np.ceil(ch[:,0]/dens).astype(int)+1);ny=np.maximum(2,np.ceil(ch[:,1]/dens).astype(int)+1);nx=np.minimum(nx,size-4);ny=np.minimum(ny,size-4);rot=ny>nx;a=np.where(rot,ny,nx);b=np.where(rot,nx,ny);o=np.lexsort((-a,-b));pos=np.zeros((len(ch),3),int);sh=[];top=[0]*n
    for i in o:
        w,h=a[i]+3,b[i]+3;best=None
        for s in sh:
            if s[2]+w<=size and h<=s[3] and (best is None or s[3]<best[3]) and s[3]<=h*1.35+3:best=s
        if best is None:
            for t in range(n):
                if top[t]+h<=size:best=[t,top[t],0,h];top[t]+=h;sh.append(best);break
        if best is None:
            for s in sh:
                if s[2]+w<=size and h<=s[3]:best=s;break
        if best is None:return None
        pos[i]=(best[0],best[2]+1,best[1]+1);best[2]+=w
    return pos,a,b,rot,top
def lmuv(L,dens_fn,scale,n):
    ch=[];d=[];ref=[];o=0
    for p in L:
        for(s,e,q,w,h) in p['ch']:ch.append((w,h));d.append(dens_fn(p,w,h));ref.append((o+s,o+e,q))
        o+=len(p['P'])
    ch=np.array(ch);d=np.array(d)*scale;r=pack(ch,d,SZ,n)
    if r is None:return None
    pos,a,b,rot,top=r;U=np.zeros((o,2),np.float32);A=np.zeros(o,int)
    for i,(s,e,q) in enumerate(ref):
        q=np.asarray(q)/np.maximum(ch[i],1e-6);q=np.clip(q,0,1);q=q[:,[1,0]] if rot[i] else q;U[s:e]=(pos[i,1:]+.5+q*[a[i]-1,b[i]-1])/SZ;A[s:e]=pos[i,0]
    return U,A,top,ref
def dens(p,w,h):
    if p['m']=='ext' :return .06
    n=p['N'][0]
    if p['m']=='ceil':return .022
    if p['m'] in('floor','tileF'):return .0085
    if p['m'] in('wall','acc1','mural','tileW','mosaic') and max(w,h)>.5:return .0125
    return .011
def grow(U,G):
    U=U.copy();o=0
    for p in G['L']:
        for c in p['ch']:
            s=slice(o+c[0],o+c[1]);u=U[s];mn,mx=u.min(0),u.max(0);d=np.maximum(mx-mn,1e-6);U[s]=u+((u-mn)/d-.5)*2*.2/SZ
        o+=len(p['P'])
    return U
def add_uv(ob,U,T,name='lm'):
    l=ob.data.uv_layers.new(name=name);l.data.foreach_set('uv',U[T.ravel()].astype(np.float32).ravel());return l
def nonormal():
    for m in bpy.data.materials:
        if m.use_nodes:
            for l in list(m.node_tree.links):
                if l.to_socket.name in('Normal','Metallic'):m.node_tree.links.remove(l)
            for n in m.node_tree.nodes:
                if n.type=='BSDF_PRINCIPLED':n.inputs['Metallic'].default_value=0
def bake_img(ob,size,spp,marg=2):
    im=bpy.data.images.new('b',size,size,float_buffer=True,alpha=True);im.colorspace_settings.name='Non-Color';im.generated_color=(0,0,0,0)
    for s in ob.material_slots:
        nt=s.material.node_tree;n=nt.nodes.new('ShaderNodeTexImage');n.image=im;nt.nodes.active=n;n.select=True
    ob.data.uv_layers.active=ob.data.uv_layers['lm'];sel(ob);bpy.context.scene.cycles.samples=spp
    bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},margin=marg,use_clear=True);a=np.empty(size*size*4,np.float32);im.pixels.foreach_get(a);return a.reshape(size,size,4)
def bake_vert(ob,spp):
    me=ob.data;c=me.color_attributes.new(name='c',type='FLOAT_COLOR',domain='POINT');me.color_attributes.active_color=c;sel(ob);bpy.context.scene.cycles.samples=spp
    bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},target='VERTEX_COLORS',use_clear=True);a=np.empty(len(me.vertices)*4,np.float32);me.color_attributes['c'].data.foreach_get('color',a);return a.reshape(-1,4)[:,:3]
def sel(ob):
    for o in bpy.context.scene.objects:o.select_set(False)
    ob.select_set(True);bpy.context.view_layer.objects.active=ob
def split_atlas(L,A):
    """parts of one atlas; a chart may live in another atlas than its part, so work on charts"""
    out={}
    o=0
    for p in L:
        a=A[o:o+len(p['P'])];o+=len(p['P'])
        for k in np.unique(a):
            m=a==k;ix=np.cumsum(m)-1;T=p['T'][m[p['T']].all(1)];out.setdefault(k,[]).append((dict(p,P=p['P'][m],N=p['N'][m],UV=p['UV'][m],T=ix[T]),m))
    return out
def prep():
    P,LI=parts();L=[p for p in P if p['cls']=='L'];V=[p for p in P if p['cls']=='V'];N=[p for p in P if p['cls']=='N'];t=time.time()
    r=lmuv(L,lambda p,w,h:.12 if p['m']=='ext' else max(.02,min(.06,max(w,h)/3)),1.0,1);U,A,top,ref=r;print('probe atlas',top,len(ref))
    oL=scene.mesh('L',L,'sc',True);oV=scene.mesh('V',V,'sc',True);oN=scene.mesh('N',N,'sc',True);scene.lights(LI,True,4);scene.world(False);scene.setup(16,True);nonormal();add_uv(oL,U,tris(L));bpy.context.scene.cycles.diffuse_bounces=3
    a=bake_img(oL,SZ,12,1)[...,:3].max(-1);v=bake_vert(oV,12).max(-1);print('probe bake',round(time.time()-t,1));px=np.clip((U*SZ).astype(int),0,SZ-1);EPS=2e-3
    # drop charts that stay dark everywhere: they are inside or behind something
    kill=0;ar=0;n=0;o=0
    for p in L:
        keep=np.ones(len(p['P']),bool);nc=[]
        for c in p['ch']:
            s,e=c[0],c[1];q=px[o+s:o+e];x0,y0=q.min(0);x1,y1=q.max(0);n+=1
            if a[y0:y1+1,x0:x1+1].max()<EPS:keep[s:e]=False;kill+=1;ar+=c[3]*c[4]
            else:nc.append(c)
        o+=len(p['P'])
        if not keep.all():
            ix=np.cumsum(keep)-1;p['ch']=[(int(ix[c[0]]),int(ix[c[0]])+c[1]-c[0],c[2],c[3],c[4]) for c in nc];T=p['T'][keep[p['T']].all(1)];p['T']=ix[T]
            for k in('P','N','UV'):p[k]=p[k][keep]
    L=[p for p in L if len(p['P'])]
    o=0;t0=t1=0
    for p in V:
        d=v[o:o+len(p['P'])];o+=len(p['P']);t0+=len(p['T'])
        if p['m'].startswith('ph:') and 'leaves' in p['m']:t1+=len(p['T']);continue
        k=(d[p['T']]>EPS).any(1);T=p['T'][k];u,i=np.unique(T,return_inverse=True);p['T']=i.reshape(-1,3);t1+=len(T)
        for q in('P','N','UV'):p[q]=p[q][u]
    V=[p for p in V if len(p['T'])]
    print('charts',n,'dropped',kill,'area',round(ar,1),'| tris V',t0,'->',t1,'verts',sum(len(p['P']) for p in V))
    lo,hi=.4,4.0
    for _ in range(12):
        m=(lo*hi)**.5;r=lmuv(L,dens,m,NA)
        if r is None:lo=m
        else:hi=m;best=(m,r)
    m,(U,A,top,ref)=best;print('scale',round(m,3),'fill',top,'texel floor cm',round(.85*m,2),'wall',round(1.25*m,2))
    pickle.dump(dict(L=L,V=V,N=N,U=U,A=A,lights=LI),open(C+'geo.pkl','wb'))
NA=2
def run(sty,md,tg,spp):
    eve=md=='eve';G=pickle.load(open(C+'geo.pkl','rb'));bpy.ops.wm.read_factory_settings(use_empty=True);t=time.time();at=split_atlas(G['L'],G['A']);obs={}
    for k,q in at.items():
        Us=[];o=0
        Uo={}
        o=0
        for p in G['L']:Uo[id(p['T'])]=o;o+=len(p['P'])
        obs[str(k)]=scene.mesh('L%d'%k,[x[0] for x in q],sty,eve,{})
    obs['V']=scene.mesh('V',G['V'],sty,eve,{});scene.mesh('N',G['N'],sty,eve,{});scene.lights(G['lights'],eve);scene.world(eve);scene.setup(spp,eve);nonormal();sc=bpy.context.scene;sc.cycles.use_denoising=False;sc.cycles.sample_clamp_indirect=6;ob=obs[tg]
    if tg=='V':a=bake_vert(ob,spp);np.save(C+f'b_{sty}_{md}_V.npy',a.astype(np.float16))
    else:
        k=int(tg);U=[];o=0;GU=grow(G['U'],G)
        for p in G['L']:
            m=G['A'][o:o+len(p['P'])]==k
            if m.any():U.append(GU[o:o+len(p['P'])][m])
            o+=len(p['P'])
        add_uv(ob,np.concatenate(U),tris([x[0] for x in at[k]]));a=bake_img(ob,SZ,spp,0);np.save(C+f'b_{sty}_{md}_{tg}.npy',a.astype(np.float16))
    print(sty,md,tg,'done',round(time.time()-t,1),'mean',a[...,:3].mean(),flush=True)
if __name__=='__main__':
    if sys.argv[1]=='prep':prep()
    else:run(sys.argv[1],sys.argv[2],sys.argv[3],int(sys.argv[4]))
