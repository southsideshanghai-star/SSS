# cloth simulation for bedding, throws, pillows and towels; writes cache/s_<name>.npz in plan coords (y up)
import bpy,sys,math,numpy as np,time
S=__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/cache/'
def new():bpy.ops.wm.read_factory_settings(use_empty=True)
def obj(name,V,F):
    me=bpy.data.meshes.new(name);me.from_pydata([tuple(v) for v in V],[],[tuple(f) for f in F]);o=bpy.data.objects.new(name,me);bpy.context.scene.collection.objects.link(o);return o
def plane(nx,ny,w,d,z,x0=0,y0=0,jit=0.0):
    xs=np.linspace(-w/2,w/2,nx);ys=np.linspace(-d/2,d/2,ny);r=np.random.default_rng(3)
    V=[(x+x0,y+y0,z+r.random()*jit) for x in xs for y in ys];F=[(i*ny+j,(i+1)*ny+j,(i+1)*ny+j+1,i*ny+j+1) for i in range(nx-1) for j in range(ny-1)]
    return V,F,[((v[0]-x0+w/2),(v[1]-y0+d/2)) for v in V]
def box(name,x1,y1,x2,y2,z1,z2,bev=0.04,th=0.008,fr=60):
    V=[(x,y,z) for x in(x1,x2) for y in(y1,y2) for z in(z1,z2)];F=[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]
    o=obj(name,V,F);o.name=name;b=o.modifiers.new('b','BEVEL');b.width=bev;b.segments=4;o.modifiers.new('c','COLLISION');o.collision.thickness_outer=th;o.collision.cloth_friction=fr;return o
def cloth(o,fr,mass=0.4,bend=2.0,ten=12,q=8,self_=True,press=None,shrink=0,pin=None,air=1.5,grav=1.0,dist=0.006,sd=0.008):
    m=o.modifiers.new('cl','CLOTH');s=m.settings;s.quality=q;s.mass=mass;s.tension_stiffness=s.compression_stiffness=ten;s.shear_stiffness=ten*.6;s.bending_stiffness=bend;s.bending_damping=1.5;s.air_damping=air
    s.effector_weights.gravity=grav;s.shrink_min=shrink
    c=m.collision_settings;c.use_collision=True;c.distance_min=dist;c.use_self_collision=self_;c.self_distance_min=sd;c.collision_quality=3
    if press:s.use_pressure=True;s.uniform_pressure_force=press
    if pin:
        g=o.vertex_groups.new(name='p');[g.add([i],w,'REPLACE') for i,w in pin];s.vertex_group_mass='p';s.pin_stiffness=1
    sc=bpy.context.scene;m.point_cache.frame_end=fr;sc.frame_end=fr
    for f in range(1,fr+1):sc.frame_set(f)
    return m
def save(o,uv,name,thick=0,sub=1,smooth=0,dec=None):
    if smooth:
        s=o.modifiers.new('sm','SMOOTH');s.factor=.5;s.iterations=smooth
    if thick:
        s=o.modifiers.new('so','SOLIDIFY');s.thickness=thick;s.offset=1;s.use_even_offset=False
    if sub:
        s=o.modifiers.new('su','SUBSURF');s.levels=s.render_levels=sub
    if dec:
        s=o.modifiers.new('de','DECIMATE');s.ratio=dec
    me0=o.data;L=me0.uv_layers.new(name='u');L.data.foreach_set('uv',np.array([uv[l.vertex_index] for l in me0.loops]).ravel())
    dg=bpy.context.evaluated_depsgraph_get();me=o.evaluated_get(dg).to_mesh();me.calc_loop_triangles();n=len(me.vertices)
    v=np.empty(n*3);me.vertices.foreach_get('co',v);v=v.reshape(-1,3);li=np.empty(len(me.loops),int);me.loops.foreach_get('vertex_index',li);u=np.empty(len(me.loops)*2);me.uv_layers[0].data.foreach_get('uv',u);u=u.reshape(-1,2)
    U=np.zeros((n,2));U[li]=u;t=np.empty(len(me.loop_triangles)*3,int);me.loop_triangles.foreach_get('vertices',t)
    np.savez(S+'s_'+name+'.npz',P=np.stack([v[:,0],v[:,2],-v[:,1]],1),UV=U,T=t.reshape(-1,3));print(name,n,len(t)//3,v.min(0).round(2),v.max(0).round(2),flush=True)
# beds: head at y=0, foot at y=-L, top of the mattress at z=0
def duvet(name,w,L,cov,over,seed=0,nx=70):
    new();box('m',-w/2,-L,w/2,0,-0.24,0,0.05);box('f',-3,-4,3,2,-0.6,-0.5,0)
    ny=int(nx*cov/(w+2*over));V,F,uv=plane(nx,ny,w+2*over,cov,0.015,0,-L-0.06+cov/2);pin=[(i*ny+ny-1,1.0) for i in range(nx) if abs(V[i*ny][0])<w/2-0.03];r=np.random.default_rng(seed)
    V=[(x+0.012*math.sin(y*7+seed),y,z+0.03*math.sin(x*9+y*5+seed)+0.02*math.sin(y*13+x*3)+r.random()*0.004) for x,y,z in V];o=obj('d',V,F)
    cloth(o,60,mass=0.5,bend=6,ten=8,q=6,air=2,pin=pin);save(o,uv,name,0.03,1,1,.42)
def fold(name,w,L,seed=0):   # turned-back strip of the duvet with the lining
    new();box('m',-w/2,-L,w/2,0,-0.24,0,0.05);V,F,uv=plane(60,14,w+0.3,0.34,0.03,0,0);V=[(x,y,z+0.02*math.sin(x*8+seed)*math.cos(y*9)) for x,y,z in V];o=obj('d',V,F);cloth(o,40,bend=6,ten=8,q=5);save(o,uv,name,0.02,1,1)
def throw(name,w,d,over,seed=0):  # blanket across the foot of a bed: hangs on both sides
    new();box('m',-w/2-0.03,-1,w/2+0.03,1,-0.26,0,0.05);box('f',-3,-4,3,2,-0.62,-0.55,0);V,F,uv=plane(74,26,w+2*over,d,0.04);r=np.random.default_rng(seed)
    a=math.radians(3);V=[(x*math.cos(a)-y*math.sin(a),x*math.sin(a)+y*math.cos(a)+0.03*math.sin(x*4+seed),z+0.03*math.sin(y*22+x*2+seed)+r.random()*0.004) for x,y,z in V];o=obj('d',V,F);cloth(o,55,mass=0.3,bend=1.2,ten=10,q=6);save(o,uv,name,0.007,1,1,.42)
def sofathrow(name):  # over a sofa arm: arm along y, top z=0, seat at -0.2 on the +x side
    new();box('a',-0.13,-0.6,0.13,0.6,-0.6,0,0.06);box('s',0.13,-0.6,1.0,0.6,-0.6,-0.2,0.05);V,F,uv=plane(56,30,1.15,0.6,0.05,0.12);r=np.random.default_rng(5)
    a=math.radians(7);V=[(x*math.cos(a)-y*math.sin(a),x*math.sin(a)+y*math.cos(a),z+0.04*math.sin(y*19+x*3)+r.random()*0.004) for x,y,z in V];o=obj('d',V,F);pin=[(i,1.0) for i,v in enumerate(V) if abs(v[0])<0.03];cloth(o,70,mass=0.3,bend=1.0,ten=10,q=7,pin=pin);save(o,uv,name,0.007,1,1,.42)
def pillow(name,w,d,press,seed=0,n=26,shr=0.0):
    new();ny=int(n*d/w);V,F,uv=plane(n,ny,w,d,0.004);m=len(V);r=np.random.default_rng(seed);V2=[(x,y,-z) for x,y,z in V];F2=[(a+m,d_+m,c+m,b+m) for a,b,c,d_ in F]
    e=[i*ny for i in range(n)]+[(n-1)*ny+j for j in range(1,ny)]+[i*ny+ny-1 for i in range(n-2,-1,-1)]+[j for j in range(ny-2,0,-1)]
    S_=[(e[(k+1)%len(e)],e[k],e[k]+m,e[(k+1)%len(e)]+m) for k in range(len(e))];V=[(x+r.normal()*.0006,y+r.normal()*.0006,z+r.random()*.001) for x,y,z in V+V2]
    box('f',-2,-2,2,2,-0.5,-0.02,0,0.004);o=obj('d',V,F+F2+S_);cloth(o,45,mass=0.25,bend=0.5,ten=22,q=8,press=press*14,shrink=shr,grav=0.2,air=2,sd=0.004);save(o,uv+uv,name,0,1,1,.6)
def towel(name,w,h,seed=0):  # folded over a rail along x at z=0
    new();V,F,uv=plane(int(w*44),int(h*44),w,h,0.02,0,h*0.06);bpy.ops.mesh.primitive_cylinder_add(radius=0.011,depth=w+0.3,rotation=(0,math.pi/2,0));c=bpy.context.object;c.modifiers.new('c','COLLISION');c.collision.thickness_outer=0.005;c.collision.cloth_friction=40
    V=[(x,y,z+0.01*math.sin(x*14+seed)) for x,y,z in V];o=obj('d',V,F);cloth(o,55,mass=0.35,bend=1.5,ten=14,q=7);save(o,uv,name,0.008,1,1,.4)
J={'duvetA':lambda:duvet('duvetA',1.6,2.0,1.62,0.27,1,72),'foldA':lambda:fold('foldA',1.6,2.0,1),'throwA':lambda:throw('throwA',1.6,0.62,0.42,2),'sofaT':lambda:sofathrow('sofaT'),
 'duvetK1':lambda:duvet('duvetK1',0.86,1.9,1.36,0.03,3,40),'duvetK2':lambda:duvet('duvetK2',0.86,1.9,1.36,0.03,8,40),'pillA':lambda:pillow('pillA',0.68,0.48,2.2,1),'pillB':lambda:pillow('pillB',0.68,0.48,1.9,5),
 'cushA':lambda:pillow('cushA',0.48,0.48,3.2,2,24),'cushB':lambda:pillow('cushB',0.5,0.34,3.0,4,24),'towelA':lambda:towel('towelA',0.42,0.95,1),'towelB':lambda:towel('towelB',0.3,0.6,3)}
for a in sys.argv[1:]:
    t=time.time();J[a]();print('  ',a,round(time.time()-t,1),'s',flush=True)
