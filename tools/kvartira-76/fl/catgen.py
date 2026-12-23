# sleeping cat: curled body from metaballs, remeshed and smoothed. local: head towards +x,+z; lies on y=0
import bpy,math,numpy as np
S=__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/cache/'
bpy.ops.wm.read_factory_settings(use_empty=True);mb=bpy.data.metaballs.new('m');mb.resolution=.008;mb.threshold=.55;o=bpy.data.objects.new('m',mb);bpy.context.scene.collection.objects.link(o)
def e(x,z,y,r,sx=1,sy=1,sz=1,rot=0,st=2):
    a=mb.elements.new(type='ELLIPSOID');a.co=(x,-z,y);a.radius=r;a.size_x,a.size_y,a.size_z=sx,sz,sy;a.stiffness=st;a.rotation=(math.cos(-rot/2),0,0,math.sin(-rot/2))
# spine is an arc: hips -> back -> shoulders -> head
arc=[(-172,.105,.085),(-145,.115,.105),(-115,.12,.112),(-85,.12,.108),(-55,.12,.098),(-25,.122,.088),(5,.12,.080)]
for d,R,r in arc:a=math.radians(d);e(math.cos(a)*R,math.sin(a)*R*.82,.055+r*.12,r*1.5,1,.86,1)
e(-.015,-.012,.055,.20,1.0,.62,.85);e(-.03,.03,.05,.13,1.1,.7,.9)
hx,hz=.060,.118;e(.105,.062,.066,.105,1,.9,1)          # neck
e(hx,hz,.092,.120,1.05,.88,.98);e(hx-.018,hz+.052,.066,.054,1.1,.72,.9);e(hx+.03,hz+.022,.072,.05);e(hx-.045,hz+.008,.072,.05)   # head, muzzle, cheeks
e(-.105,.055,.05,.12,1,.95,1.15);e(-.05,.115,.03,.072,1.5,.8,.8)   # haunch and hind paw
e(-.02,.165,.026,.05,1.6,.8,.8)   # forepaw under the chin
e(hx-.035,hz+.062,.022,.075,1.5,.6,1.1);e(hx+.045,hz+.055,.022,.07,1.2,.6,1)
bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get();me=bpy.data.meshes.new_from_object(o.evaluated_get(dg));b=bpy.data.objects.new('b',me);bpy.context.scene.collection.objects.link(b)
def part(P,T,name):
    m=bpy.data.meshes.new(name);m.from_pydata(P,[],T);q=bpy.data.objects.new(name,m);bpy.context.scene.collection.objects.link(q);return q
def tubeobj(pts,rs,name,seg=14):
    c=bpy.data.curves.new(name,'CURVE');c.dimensions='3D';c.bevel_depth=1;c.bevel_resolution=3;s=c.splines.new('NURBS');s.points.add(len(pts)-1);s.use_endpoint_u=True;s.order_u=3;s.resolution_u=8;c.use_fill_caps=True
    for p,(x,z,y),r in zip(s.points,pts,rs):p.co=(x,-z,y,1);p.radius=r
    q=bpy.data.objects.new(name,c);bpy.context.scene.collection.objects.link(q);d=bpy.context.evaluated_depsgraph_get();m=bpy.data.meshes.new_from_object(q.evaluated_get(d));bpy.data.objects.remove(q);r=bpy.data.objects.new(name,m);bpy.context.scene.collection.objects.link(r);return r
tail=tubeobj([(-.16,-.03,.03),(-.19,.06,.024),(-.15,.15,.021),(-.06,.205,.021),(.03,.225,.021),(.09,.205,.021)],[.020,.021,.021,.020,.018,.010],'tail')
paw=tubeobj([(.14,.06,.03),(.13,.13,.024),(.075,.185,.022)],[.026,.024,.021],'paw')
ears=[]
for s,a in((-1,-.5),(1,.55)):
    cx,cz=hx+s*.031,hz-.016;P=[];n=10
    for k in range(6):
        q=k/5;w=.031*(1-q)**.75+.002;d=.012*(1-q)+.002
        for j in range(n):t=2*math.pi*j/n;P.append((cx+math.cos(t)*w+s*q*.010,-(cz+math.sin(t)*d+.004*q),.114+q*.058))
    T=[(k*n+j,k*n+(j+1)%n,(k+1)*n+(j+1)%n,(k+1)*n+j) for k in range(5) for j in range(n)]+[tuple(range(5*n,6*n)),tuple(range(n-1,-1,-1))];ears.append(part(P,T,'ear'))
for x in bpy.context.scene.objects:x.select_set(x.type=='MESH')
bpy.context.view_layer.objects.active=b;bpy.ops.object.join();r=b.modifiers.new('r','REMESH');r.mode='VOXEL';r.voxel_size=.0042;s=b.modifiers.new('s','SMOOTH');s.factor=.5;s.iterations=5
tx=bpy.data.textures.new('n','CLOUDS');tx.noise_scale=.02;d=b.modifiers.new('d','DISPLACE');d.texture=tx;d.strength=.003;d.mid_level=.5;de=b.modifiers.new('q','DECIMATE');de.ratio=.5
dg=bpy.context.evaluated_depsgraph_get();m=b.evaluated_get(dg).to_mesh();m.calc_loop_triangles();n=len(m.vertices);v=np.empty(n*3);m.vertices.foreach_get('co',v);v=v.reshape(-1,3);t=np.empty(len(m.loop_triangles)*3,int);m.loop_triangles.foreach_get('vertices',t);t=t.reshape(-1,3);nn=np.empty(n*3);m.vertices.foreach_get('normal',nn);nn=nn.reshape(-1,3)
P=np.stack([v[:,0],v[:,2],-v[:,1]],1);N=np.stack([nn[:,0],nn[:,2],-nn[:,1]],1);P[:,1]-=P[:,1].min()
ang=np.arctan2(P[:,2]/.86,P[:,0]);rad=np.hypot(P[:,0],P[:,2]/.86);UV=np.stack([(P[:,0]+.55*P[:,1])*1.5,(P[:,2]-.55*P[:,1])*1.5],1)
c=P[t].mean(1);cn=N[t].mean(1);ca=np.arctan2(c[:,2]/.86,c[:,0]);cr=np.hypot(c[:,0],c[:,2]);head=(np.hypot(c[:,0]-hx,c[:,2]-hz)<.066)&(c[:,1]>.05)
muz=(np.hypot(c[:,0]-(hx-.018),(c[:,2]-(hz+.058)))<.030)&(c[:,1]<.088);pawtip=(np.hypot(c[:,0]-.075,c[:,2]-.185)<.026)|(np.hypot(c[:,0]+.0,c[:,2]-.17)<.03)&(c[:,1]<.05);chest=(cr<.055)&(c[:,1]<.09)
tailtip=(c[:,0]>.05)&(c[:,2]>.200)
nz_=np.sin(c[:,0]*61+c[:,2]*47)*.5+np.sin(c[:,2]*83-c[:,1]*70)*.4;st=(np.sin(ca*17+cr*18+nz_*1.1)>.62)&(c[:,1]>.075)&~head&(cr>.07);sh=head&(c[:,1]>.122)&(np.sin((c[:,0]-hx)*380+1.57)>.45)&(c[:,2]<hz+.012);W=muz|pawtip|chest;D=(st|sh|tailtip)&~W
lines=[]
def surf(x,z):  # topmost point near x,z
    k=np.hypot(P[:,0]-x,P[:,2]-z);i=np.argsort(k)[:6];return P[i][np.argmax(P[i][:,1])]
for s in(-1,1):
    pts=[surf(hx+s*(.014+.017*q)-.004,hz+.036+.004*math.sin(q*3.14)-.004*q)+[0,.0015,.0015] for q in np.linspace(0,1,5)];lines.append((np.array(pts),.0016,'black'))
np_=surf(hx-.018,hz+.070)+[0,-.004,.004]
np.savez(S+'cat.npz',P=P,N=N,UV=UV,cat_T=t[~W&~D],catD_T=t[D],catW_T=t[W],catN_T=np.zeros((0,3),int),lines=np.array([(l[0],l[1],l[2]) for l in lines],object));print(n,len(t),P.min(0),P.max(0),W.sum(),D.sum())
