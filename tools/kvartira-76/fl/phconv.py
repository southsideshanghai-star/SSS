import bpy,sys,os,json,numpy as np
S=__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))+'/';info={}
fi=S+'fl/cache/ph_mats.json'
if os.path.exists(fi):info=json.load(open(fi))
for a in sys.argv[1:]:
    i,_,dec=a.partition(':');dec=float(dec or 1)
    bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=S+f'ph/m/{i}/{i}.gltf');out=[]
    for o in sorted([o for o in bpy.context.scene.objects if o.type=='MESH'],key=lambda o:o.name):
        if dec<1:
            md=o.modifiers.new('d','DECIMATE');md.ratio=dec
        dg=bpy.context.evaluated_depsgraph_get();me=o.evaluated_get(dg).to_mesh();me.calc_loop_triangles();M=np.array(o.matrix_world)
        nl=len(me.loops);v=np.empty(len(me.vertices)*3);me.vertices.foreach_get('co',v);v=v.reshape(-1,3)@M[:3,:3].T+M[:3,3]
        li=np.empty(nl,int);me.loops.foreach_get('vertex_index',li);cn=np.empty(nl*3);me.corner_normals.foreach_get('vector',cn);cn=cn.reshape(-1,3)@np.linalg.inv(M[:3,:3])
        cn/=np.maximum(np.linalg.norm(cn,axis=1,keepdims=True),1e-9);uv=np.zeros(nl*2)
        if me.uv_layers:me.uv_layers[0].uv.foreach_get('vector',uv)
        uv=uv.reshape(-1,2);nt=len(me.loop_triangles);t=np.empty(nt*3,int);me.loop_triangles.foreach_get('loops',t);t=t.reshape(-1,3);mi=np.empty(nt,int);me.loop_triangles.foreach_get('material_index',mi)
        P=np.stack([v[li][:,0],v[li][:,2],-v[li][:,1]],1);N=np.stack([cn[:,0],cn[:,2],-cn[:,1]],1)
        for k in np.unique(mi):
            tt=t[mi==k].ravel();key=np.concatenate([np.round(P[tt]*2e4),np.round(N[tt]*60),np.round(uv[tt]*4096)],1).astype(np.int64)
            _,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True);s=tt[ix];mat=me.materials[k].name if len(me.materials) else 'none'
            out.append(dict(name=o.name,P=P[s],N=N[s],UV=uv[s],T=inv.reshape(-1,3),mat=mat))
    for mt in bpy.data.materials:
        d={'alpha':False}
        if mt.use_nodes:
            for n in mt.node_tree.nodes:
                if n.type=='BSDF_PRINCIPLED':
                    d['base']=list(n.inputs['Base Color'].default_value)[:3];d['rough']=n.inputs['Roughness'].default_value;d['metal']=n.inputs['Metallic'].default_value;d['alpha']=n.inputs['Alpha'].is_linked;d['trans']=n.inputs['Transmission Weight'].default_value
        gj=json.load(open(S+f'ph/m/{i}/{i}.gltf'))
        for g in gj['materials']:
            if g['name']==mt.name:
                tx=lambda t:S+f'ph/m/{i}/'+gj['images'][gj['textures'][t['index']]['source']]['uri'] if t else None
                p=g.get('pbrMetallicRoughness',{});d.update(d=tx(p.get('baseColorTexture')),arm=tx(p.get('metallicRoughnessTexture')),n=tx(g.get('normalTexture')),mode=g.get('alphaMode','OPAQUE'),dbl=g.get('doubleSided',False))
        info[mt.name]=d
    np.savez(S+f'fl/cache/ph_{i}.npz',objs=np.array(out,object))
    print(i);[print('   ',k,o['name'],len(o['P']),len(o['T']),np.round(o['P'].min(0),2),np.round(o['P'].max(0),2),o['mat']) for k,o in enumerate(out)]
json.dump(info,open(fi,'w'),indent=0)
