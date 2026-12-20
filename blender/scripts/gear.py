"""Continuous skinned hands and sewn backpack for the Room 207 rigs."""
import bpy, bmesh, sys, json
from pathlib import Path
from math import sin, cos, pi, tau, atan2, exp, sqrt, copysign
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform
sys.path.insert(0, str(Path(__file__).resolve().parent))
from heads import Mesh, span, mix, clamp, smooth, g, material, tube, curve, scene, OUT, ROOT

def empty(name):
    parent=bpy.data.objects.new(name,None)
    scene.collection.objects.link(parent)
    return parent

def hands():
    data=json.loads((OUT/'rest.json').read_text())
    rows,idx,bones = (data[k] for k in ('vertices','triangles','bones'))
    # Separate fingers for the volumetric union. Transfer the displacement
    # back through barycentric coordinates to preserve the original bind pose.
    spread,original,nails=[],[],set()
    for i,(x,y,z,b,c,w,r,green,blue) in enumerate(rows):
        pt=Vector((x,y,z))*1000
        original.append(pt.copy())
        if blue>r*1.45:
            nails.add(i)
        joint = c if b==0 else b
        if 1<=joint<=15:
            finger=(joint-1)//3
            origin=Vector(bones[1+3*finger][2])*1000
            if finger==4:
                rot = Matrix.Rotation(.86,3,'Y') @ Matrix.Rotation(.83,3,'X')
            else:
                rot = Matrix.Rotation((1.5-finger)*.176,3,'X')
            pt = origin + rot @ (pt-origin)
        spread.append(pt)
    tris=[tuple(idx[i:i+3]) for i in range(0,len(idx),3) if idx[i] not in nails]
    tree=BVHTree.FromPolygons(spread,tris,all_triangles=True)
    mesh=bpy.data.meshes.new('Weld')
    mesh.from_pydata(spread,[],tris)
    obj=bpy.data.objects.new('Weld',mesh)
    scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active=obj
    obj.select_set(True)
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=.02)
    bmesh.ops.holes_fill(bm,edges=[e for e in bm.edges if e.is_boundary])
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()
    mesh.remesh_voxel_size=1.65
    bpy.ops.object.voxel_remesh()
    for kind,power in [('SMOOTH',.79),('DECIMATE',.135)]:
        mod=obj.modifiers.new(kind,kind)
        if kind=='SMOOTH':
            mod.factor=power
            mod.iterations=4
        else:
            mod.ratio=power
        bpy.ops.object.modifier_apply(modifier=mod.name)
    hand=Mesh()
    weights=[]
    axes=[Vector(p) for p in [(1,0,0),(0,1,0),(0,0,1)]]
    for v in obj.data.vertices:
        hit,normal,face,_=tree.find_nearest(v.co)
        tri=tris[face]
        bary=barycentric_transform(hit,*[spread[i] for i in tri],*axes)
        point=v.co.copy()
        influence={}
        color=Vector((0,0,0))
        for i,k in zip(tri,bary):
            point+=(original[i]-spread[i])*k
            _,_,_,b,c,w,*rgb=rows[i]
            influence[b]=influence.get(b,0)+(1-w)*k
            influence[c]=influence.get(c,0)+w*k
            color+=Vector(rgb)*k
        x,y,z=point
        # Extensor tendons flow from the metacarpal heads to the carpus.
        tendon=0
        for j in range(4):
            trace=(32-21*j)*(.63-.0044*z)
            tendon+=g(y-trace,3.2)*g(z+43,39)*smooth(6,17,x)
        vein=g(y-(6*sin(z*.04)+.092*z),1.55)*smooth(9,24,x)*g(z-23,88)
        joint=max(g(z-v,2.6) for v in (-5,5,8,12))*smooth(4,16,-x)
        point.x+=.96*tendon+.6*vein+.43*joint
        color.x*=1-.21*vein-.17*joint
        color.y*=1-.08*vein-.21*joint
        color.z*=1-.19*joint
        # Planar coords avoid rings or seam discontinuities on the fingertips.
        hand.add(point,((x*.68+y)*.005+.43,z*.005+.92),color)
        weights.append(influence)
    hand.faces=[tuple(poly.vertices) for poly in obj.data.polygons]
    bpy.data.objects.remove(obj,do_unlink=True)
    # Curved nail beds and pale free margins sit flush on each distal phalanx.
    for j, (length,rad) in enumerate([(18,10.3),(20,10.7),(18,10),(16,8.9),(17,13.5)]):
        root=Vector(bones[j*3+3][2])*1000
        last=None
        for t in span(0,1,10)+[1]:
            ring=[]
            for u in span(-1,1,10)+[1]:
                width=rad*(.525 if j<4 else .54)*(.81+.19*sin(t*pi)**.38)
                h=rad*(.839-.11*t**3-.20*u*u)
                z=-length+mix(13.4-2.8*u*u,2.36+1.11*u*u,t)
                delta=(h,width*u,z) if j<4 else (-width*u,h,z)
                tint=1.04+.48*smooth(.81,.95,t)+.18*g(t-.13,.07)
                rim=1-.35*abs(u)**6
                ring.append(hand.add(root+Vector(delta),(.3+u*.04,.2+t*.06),
                                    (tint*rim,tint*rim*1.38,tint*rim*1.78)))
                weights.append({j*3+3:1})
            if last:
                hand.patch(last,ring,True)
            last=ring
    # Preserve the 17-joint skin. Joint order in glTF is resolved by name.
    arm=bpy.data.armatures.new('Anatomy')
    rig=bpy.data.objects.new('Hand',arm)
    scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active=rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for i,(name,par,point) in enumerate(bones):
        b=arm.edit_bones.new(name)
        b.head=point
        b.tail=Vector(point)+Vector((0,0,-.017 if i!=16 else .26))
        if par>=0:
            b.parent=arm.edit_bones[bones[par][0]]
    bpy.ops.object.mode_set(mode='OBJECT')
    skin=material('Palm',(.28,.11,.07))
    ob=hand.finish('Palm',skin,rig)
    groups=[ob.vertex_groups.new(name=n) for n,_,_ in bones]
    for i,blend in enumerate(weights):
        pairs=sorted(((w,b) for b,w in blend.items() if w>.0001),reverse=True)[:4]
        total=sum(w for w,b in pairs)
        for w,b in pairs:
            groups[b].add([i],w/total,'REPLACE')
    ob.modifiers.new('Tendons','ARMATURE').object=rig
    return rig

def export(name,root):
    for obj in scene.objects:
        obj.select_set(obj==root or obj.parent==root)
    bpy.ops.export_scene.gltf(filepath=str(OUT/(name+'.glb')),export_format='GLB',
       use_selection=True,export_animations=False,export_yup=False,export_materials='NONE',
       export_vertex_color='ACTIVE',export_all_vertex_colors=True,export_texcoords=True)

rig=hands()
export('hand',rig)

def pack():
    root=empty('Satchel')
    canvas=Mesh()
    trim=Mesh()
    brass=Mesh()
    coffee=(.071,.035,.021)
    leather=(.11,.052,.027)
    welt=(.036,.021,.014)
    thread=(.32,.205,.125)
    aged=(.42,.264,.112)
    def tone(rgb,k):
        return tuple(c*k for c in rgb)
    def power(x,p):
        return copysign(abs(x)**p,x)
    def shell(width,ht,z0,depths,tint):
        def xyz(a,y,r):
            h=power(sin(a),.62)
            x=power(cos(a),.65)*width*r*(1-.095*h-.085*h*h)
            z=z0+h*ht*r
            folds=2.4*sin(a*9+y*.047)+1.2*cos(19*a-y*.021)+1.9*sin(z*.081+.039*x)
            # Compressed corners and the catenary sag below a loaded pocket.
            x+=folds*cos(a)*r
            z+=(folds*sin(a)-6*g(x,width*.55))*r+.035*x
            y+=r*(folds+2.6*sin(x*.037+z*.044))*(1.15-r*.6)
            # Diagonal tension at the zip ends and shallow horizontal creases
            # across the load. Keep the centre of the panel free of radial pleats.
            y+=g(r-.65,.39)*(sin(.045*z+.023*x)*2.4+1.2*sin(.09*z-.013*x))
            return Vector((x,y,z))
        last=None
        for y,r in depths:
            loop=[]
            for a in span(0,tau,88)+[tau]:
                v=xyz(a,y,r)
                k=.92+.06*sin(v.z*.075+v.x*.021)+.035*cos(v.x*.071-v.z*.048)
                k+=r**5*(.056*sin(a*9+y*.047)+.041*cos(19*a-y*.021))
                col=tone(tint,k*(.67 if v.z<1100 else 1))
                loop.append(canvas.add(v,(a*width/360,y/310),col))
            if last:
                canvas.patch(last,loop,True)
            last=loop
        canvas.faces.append(tuple(last[:-1][::-1]))
        return xyz
    main=shell(172,222,1256,[(84,.14),(89,.84),(102,.95),(120,1),(147,1.02),(172,1.01),
          (188,.993),(193,.99),(201,.976),(207,.995),(224,1),(245,.986),(260,.94),(270,.88),
          (278,.81),(282,.72),(286,.63),(288,.55),(290,.42),(293,.32),(294,.19),(294,.08)],coffee)
    pocket=shell(151,122,1170,[(241,.51),(250,.84),(266,.94),(284,.995),(302,1),
          (318,.97),(331,.932),(337,.84),(340,.76),(341,.69),(343,.51),(345,.32),(346,.04)],leather)
    def zipper(fn,y,r,start,end,pull):
        def path(d):
            return [fn(a,y+d,r) for a in span(start,end,78)+[end]]
        def raised(p,k):
            return p+Vector((k*p.x/168,0,k*(p.z-(1256 if fn==main else 1170))/(222 if fn==main else 122)))
        tube(trim,path(0),5.8,7,welt)
        for delta in [-6,6]:
            tube(trim,path(delta),3.2,6,leather)
        track=[raised(p,5.1) for p in path(0)]
        tube(trim,track,1.54,6,(.174,.109,.065))
        for k in range(len(track)-1):
            for f in (.2,.73):
                p=track[k].lerp(track[k+1],f)
                tube(brass,[p+Vector((0,-2,0)),p+Vector((0,2,0))],.94,4,aged)
        top=raised(fn(pull,y,r),6)
        sign=1 if top.x>0 else -1
        tube(brass,[top+Vector((0,-7,0)),top+Vector((0,9,0))],5.6,7,aged)
        tube(brass,[top+Vector((sign*x,d,z)) for x,d,z in [(1,4,0),(8,10,-6),(13,11,-29),(7,9,-30),(1,4,0)]],1.54,6,aged)
        tube(trim,[top+Vector((sign*x,d,z)) for x,d,z in [(12,11,-24),(15,13,-45),(13,16,-66)]],3.35,6,coffee)
    zipper(main,201,1,-.38,pi+.39,.92)
    zipper(pocket,302,1,-.23,pi+.23,2.69)
    for fn,y,r in [(main,119,1.01),(main,257,.956),(pocket,329,.948)]:
        tube(trim,[fn(a,y,r) for a in span(0,tau,104)+[tau]],2.76,6,welt)
    # Padded shoulder yokes have an elliptical section and binding on both sides.
    def ribbon(path,width,depth,tint,normal=(1,0,0),edge=True):
        points=[Vector(curve([(i,*p) for i,p in enumerate(path)],t)) for t in
                span(0,len(path)-1,len(path)*4)]+[Vector(path[-1])]
        last=None
        sides=[[],[]]
        for j,point in enumerate(points):
            along=(points[min(len(points)-1,j+1)]-points[max(0,j-1)]).normalized()
            up=along.cross(Vector(normal)).normalized()
            axis=up.cross(along).normalized()
            row=[]
            for a in span(0,tau,12)+[tau]:
                p=point+width*power(cos(a),.55)*axis+depth*power(sin(a),.65)*up
                row.append(canvas.add(p,(a/7,j/32),tone(tint,.85+.15*cos(2*a))))
            for k in range(2):
                sides[k].append(point+axis*((2*k-1)*width))
            if last:
                canvas.patch(last,row)
            last=row
        if edge:
            for path in sides:
                tube(trim,path,1.92,5,welt)
    for side in [-1,1]:
        def pair(path):
            return [(x*side,y,z) for x,y,z in path]
        ribbon(pair([(95,127,1443),(111,71,1472),(122,12,1493),(133,-44,1482),
             (148,-108,1434),(155,-146,1370),(163,-154,1300),(168,-142,1231)]),24,10,leather)
        ribbon(pair([(164,-147,1269),(171,-140,1212),(192,-67,1144),(189,43,1101),
                     (161,139,1099)]),14,4,coffee)
        ribbon(pair([(164,-146,1269),(166,-155,1226),(166,-161,1162),(172,-155,1128)]),13,2.6,leather)
        tube(brass,pair([(146,-157,1255),(182,-157,1255),(182,-157,1277),(146,-157,1277),(146,-157,1255)]),2.2,6,aged)
        for x in (139,171):
            tube(trim,pair([(x,-139,1393),(x,-153,1355),(x+6,-164,1303),(x+9,-152,1268)]),.72,5,thread)
        # Reinforcement tabs at the handle roots.
        ribbon(pair([(55,246,1462),(55,280,1422),(55,291,1380),(55,295,1347)]),13,3,leather)
        for x in (39,57):
            tube(trim,pair([(x+7,250,1462),(x+7,284,1422),(x+7,295,1380),(x+7,299,1349)]),.64,4,thread)
        tube(brass,pair([(55,290,1362),(55,300,1362)]),3.6,8,aged)
    ribbon([(-51,151,1451),(-48,154,1490),(-33,156,1502),(27,154,1502),(47,154,1490),
            (52,154,1456)],12,5,leather,(0,1,0))
    # Stitched leather lozenge with two lash slots on the outer shell.
    def badge(x,z,dy=0):
        return Vector((x,295-.133*(z-1375)+dy,z))
    points=[(0,1406),(31,1375),(0,1344),(-31,1375),(0,1406)]
    center=trim.add(badge(0,1375,4),tone=(.198,.089,.042))
    corners=[trim.add(badge(x,z,4),tone=(.15,.065,.028)) for x,z in points]
    for a,b in zip(corners,corners[1:]):
        trim.faces.append((center,a,b))
    tube(trim,[badge(x*.88,1375+(z-1375)*.88,5) for x,z in points],.84,5,thread)
    for x in [-7,7]:
        tube(trim,[badge(x,1366,6),badge(x,1384,6)],2.12,7,welt)
    # Project every stitch onto the folded pocket so the zip follows its bulge.
    panel=BVHTree.FromPolygons(canvas.verts,canvas.faces)
    def on_pocket(x,z,offset=1):
        hit=panel.ray_cast((x*.001,.42,z*.001),(0,-1,0))[0]
        return Vector((x,hit.y*1000+offset,z))
    for z,rad,col in [(1216,4.5,welt),(1220,1.3,leather),(1208,.68,thread)]:
        tube(trim,[on_pocket(x,z+3*(x/123)**2) for x in range(-123,124,3)],rad,6,col)
    for x in range(-119,120,4):
        z=1216+3*(x/123)**2
        tube(brass,[on_pocket(x,z-1.3,5.2),on_pocket(x,z+1.3,5.2)],.78,4,aged)
    tube(brass,[on_pocket(73,1217,6),on_pocket(83,1217,6)],3.3,7,aged)
    tube(brass,[on_pocket(x,z,d) for x,z,d in [(77,1217,6),(82,1213,9),(78,1180,10),
                (72,1180,10),(76,1217,6)]],1.75,6,aged)
    for mesh,key,col in [(canvas,'Canvas',coffee),(trim,'Binding',leather),(brass,'Hardware',aged)]:
        mesh.finish(key,material(key,col,.37 if mesh==brass else .77,.7 if mesh==brass else 0),root)
    return root

bag=pack()
export('pack',bag)
rig.location=(.39,0,1.17)
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        view=area.spaces.active
        view.region_3d.view_rotation=(0,0,.70710678,.70710678)
        view.region_3d.view_distance=1.43
        view.region_3d.view_location=(.14,0,1.25)
        view.shading.color_type='VERTEX'
        view.clip_start=.001
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'heads/Hands_and_pack.blend'),compress=True)
