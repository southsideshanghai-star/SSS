# Blender scene from the parts; used for checking renders and for baking
import bpy,math,json,os,sys,numpy as np,time
from mathutils import Vector,Matrix
import geo
from geo import S,PARTS
import mats
PM=json.load(open(S+'fl/cache/ph_mats.json'))
def hexl(h):
    c=[int(h[i:i+2],16)/255 for i in(1,3,5)];return [x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in c]
def b3(P):return np.stack([P[:,0],-P[:,2],P[:,1]],1)
def img(p,nc=False):
    i=bpy.data.images.load(p,check_existing=True)
    if nc:i.colorspace_settings.name='Non-Color'
    return i
def material(name,sty,eve):
    m=bpy.data.materials.new(name);m.use_nodes=True;nt=m.node_tree;N=nt.nodes;L=nt.links;bs=N['Principled BSDF'];out=N['Material Output']
    if name.startswith('ph:'):
        d=PM[name[3:]];bs.inputs['Base Color'].default_value=(*d.get('base',[.6,.6,.6]),1);uvn=N.new('ShaderNodeUVMap');uvn.uv_map='uv0'
        fl=N.new('ShaderNodeMapping');L.new(uvn.outputs[0],fl.inputs[0])
        if d.get('d'):
            t=N.new('ShaderNodeTexImage');t.image=img(d['d']);L.new(uvn.outputs[0],t.inputs[0]);L.new(t.outputs[0],bs.inputs['Base Color'])
            if d.get('mode')!='OPAQUE':L.new(t.outputs[1],bs.inputs['Alpha'])
        if d.get('arm'):
            t=N.new('ShaderNodeTexImage');t.image=img(d['arm'],True);L.new(uvn.outputs[0],t.inputs[0]);s=N.new('ShaderNodeSeparateColor');L.new(t.outputs[0],s.inputs[0]);L.new(s.outputs[1],bs.inputs['Roughness']);L.new(s.outputs[2],bs.inputs['Metallic'])
        if 'glass' in name.lower():
            t=N.new('ShaderNodeBsdfTransparent');L.new(t.outputs[0],out.inputs[0])
        return m
    st,col,ro,me,nk=mats.M[name];c=mats.STY[sty].get(col,col);c=hexl(c)
    if st.startswith('N:'):
        k=st[2:]
        if k in('glass','frost'):
            t=N.new('ShaderNodeBsdfTransparent');t.inputs[0].default_value=(.93,.96,.95,1);g=N.new('ShaderNodeBsdfGlossy');g.inputs['Roughness'].default_value=.02;f=N.new('ShaderNodeFresnel');ge=N.new('ShaderNodeNewGeometry');mr=N.new('ShaderNodeMapRange');mr.inputs[3].default_value=1.3;mr.inputs[4].default_value=1/1.3;L.new(ge.outputs['Backfacing'],mr.inputs[0]);L.new(mr.outputs[0],f.inputs[0]);mx=N.new('ShaderNodeMixShader');L.new(f.outputs[0],mx.inputs[0]);L.new(t.outputs[0],mx.inputs[1]);L.new(g.outputs[0],mx.inputs[2]);L.new(mx.outputs[0],out.inputs[0])
        elif k=='mirror':bs.inputs['Metallic'].default_value=1;bs.inputs['Roughness'].default_value=.02;bs.inputs['Base Color'].default_value=(.9,.9,.9,1)
        else:
            e=N.new('ShaderNodeEmission');e.inputs[0].default_value=(1,.82,.6,1);lp=N.new('ShaderNodeLightPath');mu=N.new('ShaderNodeMath');mu.operation='MULTIPLY';mu.inputs[1].default_value=(9 if k=='line' else 16) if eve else 1.2;L.new(lp.outputs['Is Camera Ray'],mu.inputs[0]);L.new(mu.outputs[0],e.inputs[1]);L.new(e.outputs[0],out.inputs[0])
        return m
    bs.inputs['Roughness'].default_value=ro;bs.inputs['Metallic'].default_value=me
    if st=='plain':bs.inputs['Base Color'].default_value=(*c,1)
    else:
        uvn=N.new('ShaderNodeUVMap');uvn.uv_map='uv0';mp=N.new('ShaderNodeMapping');sc=mats.SCALE[st];sc=sc if isinstance(sc,tuple) else(sc,sc);mp.inputs['Scale'].default_value=(1/sc[0],1/sc[1],1);L.new(uvn.outputs[0],mp.inputs[0]);t=N.new('ShaderNodeTexImage');t.image=img(S+f'fl/tex/{st}_c.webp');L.new(mp.outputs[0],t.inputs[0])
        if st in('art','mural'):L.new(t.outputs[0],bs.inputs['Base Color'])
        else:
            mx=N.new('ShaderNodeVectorMath');mx.operation='MULTIPLY';mx.inputs[1].default_value=[x/.72 for x in c];L.new(t.outputs[0],mx.inputs[0]);L.new(mx.outputs[0],bs.inputs['Base Color'])
        if nk and os.path.exists(S+f'fl/tex/{st}_n.webp'):
            t2=N.new('ShaderNodeTexImage');t2.image=img(S+f'fl/tex/{st}_n.webp',True);L.new(mp.outputs[0],t2.inputs[0]);nm=N.new('ShaderNodeNormalMap');nm.uv_map='uv0';nm.inputs[0].default_value=nk*.8;L.new(t2.outputs[0],nm.inputs[1]);L.new(nm.outputs[0],bs.inputs['Normal'])
    if name in('paper','shade'):
        tr=N.new('ShaderNodeBsdfTranslucent');tr.inputs[0].default_value=(*c,1);mx=N.new('ShaderNodeMixShader');mx.inputs[0].default_value=.4;L.new(bs.outputs[0],mx.inputs[1]);L.new(tr.outputs[0],mx.inputs[2]);src=mx.outputs[0]
        if eve:
            e=N.new('ShaderNodeEmission');e.inputs[0].default_value=(1,.72,.42,1);e.inputs[1].default_value=1.6;ad=N.new('ShaderNodeAddShader');L.new(src,ad.inputs[0]);L.new(e.outputs[0],ad.inputs[1]);src=ad.outputs[0]
        L.new(src,out.inputs[0])
    if name=='curtain':
        tr=N.new('ShaderNodeBsdfTranslucent');tr.inputs[0].default_value=(*c,1);mx=N.new('ShaderNodeMixShader');mx.inputs[0].default_value=.35;L.new(bs.outputs[0],mx.inputs[1]);L.new(tr.outputs[0],mx.inputs[2]);L.new(mx.outputs[0],out.inputs[0])
    return m
def mesh(name,parts,sty,eve,MC={}):
    ms=sorted({p['m'] for p in parts});V=np.concatenate([b3(p['P']) for p in parts]).astype(np.float32);N=np.concatenate([b3(p['N']) for p in parts]).astype(np.float32);U=np.concatenate([p['UV'] for p in parts]).astype(np.float32);o=0;T=[];MI=[]
    for p in parts:T.append(p['T']+o);MI.append(np.full(len(p['T']),ms.index(p['m'])));o+=len(p['P'])
    T=np.concatenate(T).astype(np.int32);MI=np.concatenate(MI).astype(np.int32);me=bpy.data.meshes.new(name);me.vertices.add(len(V));me.vertices.foreach_set('co',V.ravel());me.loops.add(T.size);me.loops.foreach_set('vertex_index',T.ravel());me.polygons.add(len(T));me.polygons.foreach_set('loop_start',np.arange(0,T.size,3,np.int32));me.polygons.foreach_set('material_index',MI)
    uv=me.uv_layers.new(name='uv0');uv.data.foreach_set('uv',U[T.ravel()].ravel());me.update();me.shade_smooth() if hasattr(me,'shade_smooth') else None
    for k in ms:
        if k not in MC:MC[k]=material(k,sty,eve)
        me.materials.append(MC[k])
    me.normals_split_custom_set_from_vertices(N.tolist()) if name!='V' or len(V)<1.5e6 else None
    ob=bpy.data.objects.new(name,me);bpy.context.scene.collection.objects.link(ob);return ob
def kelvin(k):
    t=k/100;r=1.0;g=max(0,min(1,(99.47*math.log(t)-161.12)/255)) if t<66 else 1;b=max(0,min(1,(138.52*math.log(t-10)-305.04)/255)) if t<66 else 1;return [x**2.2 for x in(r,g,b)]
def lights(L,eve,K=1.0):
    sc=bpy.context.scene;D={'down':(0,0,-1),'up':(0,0,1),'z':(0,-1,0),'-z':(0,1,0)}
    for l in L:
        if l['mode']=='e' and not eve:continue
        d=bpy.data.lights.new('l',l['kind']);x,y,z=l['p'];ob=bpy.data.objects.new('l',d);sc.collection.objects.link(ob);ob.location=(x,-z,y);k0=kelvin(l['col'] if eve else max(4600,l['col']+1200));k1=kelvin(3400 if eve else 5200);q=[a/b for a,b in zip(k0,k1)];q=[a/max(q) for a in q];d.color=q;d.energy=l['w']*K*(1 if eve else l.get('day',1.6));v=D['down']
        if l['kind']=='AREA':
            d.shape='RECTANGLE';v=D[l['dir']]
            ob.rotation_euler=Vector(v).to_track_quat('-Z','Y' if abs(v[2])>.5 else 'Z').to_euler();d.size=max(l['sx'],.01);d.size_y=max(l['sz'],.01);d.spread=math.radians(170)
        elif l['kind']=='SPOT':ob.rotation_euler=Vector(v).to_track_quat('-Z','Y').to_euler();d.spot_size=math.radians(l['ang']);d.spot_blend=l['blend'];d.shadow_soft_size=l['r'];d.energy*=3.2
        else:d.shadow_soft_size=l['r'];
        ob.visible_camera=False;ob.visible_glossy=False
def world(eve):
    sc=bpy.context.scene;w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;N=w.node_tree.nodes;L=w.node_tree.links;bg=N['Background'];t=N.new('ShaderNodeTexEnvironment');t.image=bpy.data.images.load(S+'fl/tex/env_%s.hdr'%('eve' if eve else 'day'));L.new(t.outputs[0],bg.inputs[0]);lp=N.new('ShaderNodeLightPath');mr=N.new('ShaderNodeMapRange');mr.inputs[3].default_value=.55 if eve else 5.2;mr.inputs[4].default_value=.5 if eve else 1.1;L.new(lp.outputs['Is Camera Ray'],mr.inputs[0]);L.new(mr.outputs[0],bg.inputs[1]);w.cycles.sampling_method='MANUAL';w.cycles.sample_map_resolution=512
    if not eve:
        d=bpy.data.lights.new('sun','SUN');d.energy=20;d.angle=math.radians(1.2);d.color=(1,.87,.70);ob=bpy.data.objects.new('sun',d);sc.collection.objects.link(ob);el,az=math.radians(30),math.radians(-13);v=Vector((-math.cos(el)*math.cos(az),-math.cos(el)*math.sin(az),-math.sin(el)));ob.rotation_euler=v.to_track_quat('-Z','Y').to_euler()
    for z1,z2,y0,y1 in((.45,2.7,.5,2.45),(3.88,6.17,0,2.45),(7.45,9.84,0,2.45)):
        d=bpy.data.lights.new('p','AREA');d.shape='RECTANGLE';d.size=z2-z1;d.size_y=y1-y0;d.cycles.is_portal=True;ob=bpy.data.objects.new('p',d);sc.collection.objects.link(ob);ob.location=(8.62,-(z1+z2)/2,(y0+y1)/2);ob.rotation_euler=Vector((-1,0,0)).to_track_quat('-Z','Z').to_euler()
def setup(samples,eve):
    sc=bpy.context.scene;sc.render.engine='CYCLES';c=sc.cycles;c.device='CPU';c.samples=samples;c.use_adaptive_sampling=False;c.use_denoising=True;c.denoiser='OPENIMAGEDENOISE';c.max_bounces=8;c.diffuse_bounces=5;c.glossy_bounces=3;c.transparent_max_bounces=12;c.transmission_bounces=2;c.sample_clamp_indirect=8;c.caustics_reflective=False;c.caustics_refractive=False;c.use_light_tree=True;c.blur_glossy=1;sc.render.threads_mode='FIXED';sc.render.threads=int(os.environ.get('TH','4'))
CAMS=dict(liv=((3.3,1.5,9.85),(6.2,1.0,7.6),70),liv2=((6.25,1.55,7.75),(3.2,.85,9.6),72),kit=((3.55,1.55,9.3),(.3,1.0,7.5),68),kit2=((4.1,1.5,7.6),(.2,1.1,8.6),66),b03=((7.7,1.6,5.6),(4.6,.8,3.6),70),stu=((4.6,1.55,5.3),(8.2,.9,4.2),66),b05=((6.6,1.55,2.45),(3.6,.7,.5),70),b05b=((3.55,1.5,2.6),(6.2,.8,.7),70),hall=((3.4,1.6,6.1),(.2,1.0,5.3),72),bath=((2.2,1.6,4.25),(.7,.7,2.8),74),wc=((1.6,1.6,1.9),(.3,.8,.4),76),nook=((6.2,1.5,1.5),(8.2,1.0,1.7),66),bal=((9.14,1.62,6.6),(8.98,.55,9.2),74),cat=((5.95,1.2,2.25),(5.42,.62,1.33),34),din=((3.35,1.45,8.2),(2.4,.75,9.0),62),ktop=((1.55,1.45,8.9),(.3,.95,8.6),64),sofa=((5.3,1.6,7.3),(6.3,.45,9.7),40),lad=((4.7,1.3,5.0),(4.2,.8,3.6),70),bay=((5.2,1.5,8.2),(8.2,1.0,8.8),62))
# the places of the viewer, same lens
CAMS.update({'v_'+k:((p[0],1.56,p[1]),t,78*f) for k,p,t,f in(('liv',(3.35,7.75),(6.0,.95,8.75),1),('tv',(4.6,8.35),(5.35,1.2,6.8),1),('kit',(1.4,9.7),(1.0,.98,7.3),1.08),('kid',(7.25,5.75),(4.9,.95,3.6),1),('par',(6.35,2.15),(4.1,.75,.75),1),('bal',(9.12,7.6),(8.98,.75,9.3),1.06),('hall',(3.4,6.1),(.2,1.0,5.3),1),('ens',(1.55,1.4),(.62,.95,.35),1.12))})
def cam(n):
    sc=bpy.context.scene
    if n in('iso','top'):
        c=bpy.data.cameras.new(n);o=bpy.data.objects.new(n,c);sc.collection.objects.link(o)
        if n=='top':o.location=(4.7,-5.1,20);o.rotation_euler=(0,0,0);c.angle=math.radians(42)
        else:v=Vector((4.6,-5.0,.4));o.location=v+Vector((3.4,-10.5,12.0));o.rotation_euler=(v-o.location).to_track_quat('-Z','Y').to_euler();c.angle=math.radians(42)
        sc.camera=o;return
    e,t,f=CAMS[n];c=bpy.data.cameras.new(n);o=bpy.data.objects.new(n,c);sc.collection.objects.link(o);e=Vector((e[0],-e[2],e[1]));t=Vector((t[0],-t[2],t[1]));o.location=e;o.rotation_euler=(t-e).to_track_quat('-Z','Y').to_euler();c.angle=math.radians(f);c.clip_start=.02;sc.camera=o
def load(sty,eve,skip_ceil=False):
    import flat
    bpy.ops.wm.read_factory_settings(use_empty=True);flat.build();P=PARTS
    if skip_ceil:P=[p for p in P if p['zone']!='c' and p['m']!='ceil']
    obs=[]
    for c in 'LVN':
        q=[p for p in P if p['cls']==c]
        if q:obs.append(mesh(c,q,sty,eve))
    lights(flat.LIGHTS,eve);world(eve);return obs
if __name__=='__main__':
    # scene.py <style> <day|eve> <samples> <width> <cams...>
    sty,md,sm,wd=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]);eve=md=='eve';t0=time.time();cs=sys.argv[5:];load(sty,eve,any(c in('iso','top') for c in cs));setup(sm,eve);sc=bpy.context.scene;sc.render.resolution_x=wd;sc.render.resolution_y=int(wd*.62);sc.view_settings.view_transform='AgX';sc.view_settings.look='AgX - Medium High Contrast';sc.view_settings.exposure=float(os.environ.get('EXP','0'));sc.render.use_persistent_data=True;print('built',round(time.time()-t0,1),flush=True)
    for c in cs:t=time.time();cam(c);sc.render.filepath=S+f'fl/r/{sty}_{md}_{c}.jpg';sc.render.image_settings.file_format='JPEG';sc.render.image_settings.quality=88;bpy.ops.render.render(write_still=True);print(c,round(time.time()-t,1),flush=True)
