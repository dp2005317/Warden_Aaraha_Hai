"""Run with Blender --background --factory-startup -P blender/scripts/footwear.py.
Lasts and trim are measured from the ankle in millimetres. Mirror on the right foot.
"""
from pathlib import Path
from math import sin, cos, pi, tau, exp, sqrt
from mathutils import Vector
import bpy, bmesh

root = Path(__file__).resolve().parents[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
def colour(rgb, shade=1):
    return tuple(shade*((rgb >> k & 255)/255)**2.2 for k in (16,8,0))+(1,)

def footwear(boot):
    vertices, faces, colours = [], [], []
    name = 'DutyBoot' if boot else 'Campus'
    upper = 0x503328 if boot else 0x813B30
    piping = 0x341D13 if boot else 0x582C23
    rubber = 0x241F1B if boot else 0xDBCAA7
    cord = 0x674C31 if boot else 0xE7CF9B

    def point(x, y, z, c, shade=1):
        vertices.append((x*.001,-y*.001,(z-98)*.001))
        colours.append(colour(c,shade))
        return len(vertices)-1

    def bridge(a,b):
        for j in range(len(a)):
            faces.append((a[j-1],a[j],b[j],b[j-1]))

    def tube(path,r,c,count=6):
        last = None
        for i, v in enumerate(path):
            d = (Vector(path[min(len(path)-1,i+1)])-Vector(path[max(i-1,0)])).normalized()
            tangent = d.cross(Vector((0,0,1)) if abs(d.z)<.92 else Vector((0,1,0))).normalized()
            across = d.cross(tangent)
            row = []
            for j in range(count):
                a=tau*j/count
                row.append(point(*(Vector(v)+r*(tangent*cos(a)+across*sin(a))),c))
            if last: bridge(last,row)
            last=row

    # Width from heel to medial toe, top line of the instep and arch height.
    rows = [(-81,1,88),(-79,16,108),(-73,34,126),(-62,46,138),(-46,53,143),
            (-28,55,147),(0,54,151),(20,53,152),(39,53,146),(52,54,138),
            (68,55,127),(83,57,116),(98,60,105),(113,63,96),(128,64,88),
            (139,65,84),(151,65,80),(163,64,77),(176,61,73),(189,56,69),
            (201,46,63),(209,34,54),(214,22,49),(217,13,43),(218,1,37)]
    def arch(d):
        return 1.4+max(0,(d-158)/60)**2*11+exp(-((d-48)/42)**2)*(14 if boot else 5)
    def centre(d):
        return -10*(max(0,d)/218)**2+2.4*sin(d/57)
    def height(d):
        for (a,_,za),(b,_,zb) in zip(rows,rows[1:]):
            if a<=d<=b: return za+(zb-za)*(d-a)/(b-a)+(4 if boot else 0)
        return 0
    last = None
    for d,w,h in rows:
        bottom = arch(d)
        top = height(d)
        welt = 25+max(0,(d-158)/60)**2*9+max(0,(50-d)/132)*4
        shift = centre(d)
        # Cross section with bevels, stacked welt, rim stripe, curved toe spring.
        row = []
        side = [(.88,bottom,0x2C221A),(.96,bottom+1,0x392D23), (1,bottom+4,rubber),
                (1,welt-10,rubber),(1.003,welt-9,piping),(1.003,welt-6,piping),
                (1,welt-5,rubber),(.995,welt-1,rubber),(.967,welt+1,rubber),
                (.928,welt+1,piping),(.93,welt+3,piping)]
        for k,s in enumerate([1,-1]):
            half=[]
            for width,z,c in side:
                half.append(point(shift+s*w*width,d,z,c,.77+.12*sin(.14*d+.24*z)))
            for j in range(8):
                a = j*pi/16
                width = .93*cos(a)**(.76 if d>104 else 1)
                z = welt+3+(top-welt-3)*sin(a)**.78
                cap = not boot and d>=163
                shade = (.86+.16*sin(a)+.05*sin(d*.28+z*.04))*(.69 if d<65 else 1)
                half.append(point(shift+s*w*width,d,z,rubber if cap else upper,shade))
            if k==0: row=half+[point(shift,d,top,rubber if not boot and d>=163 else upper)]
            else: row+=half[::-1]
        if last: bridge(last,row)
        else: faces.append(tuple(row[::-1]))
        last=row
    faces.append(tuple(last))
    # Rolled seams, toe reinforcement and raised eye stays.
    for s in (-1,1):
        tube([(centre(d)+s*w*.948,d,28+max(0,(d-158)/60)**2*9+max(0,(50-d)/132)*4)
              for d,w,h in rows],1.3,cord if boot else rubber,5)
        tube([(s*49,-55,36),(s*50,-12,42),(s*49,19,55),(s*41,59,100),(s*32,85,106),
              (s*33,103,94),(s*34,123,83)],2.2,piping)
        tube([(s*32,49,131),(s*32,68,119),(s*34,88,104),(s*35,108,91),(s*36,124,82)],1.3,cord)
    toe=[]
    for j in range(23):
        a=pi*j/22
        d=(151 if boot else 158)-7*sin(a)
        toe.append((centre(d)+61*cos(a),d,27+(height(d)-26)*sin(a)**.77))
    tube(toe,1.35,piping if boot else rubber)
    for i in range(6):
        d=50+14*i
        for s in (-1,1):
            x = s*(24+i*.8)
            z = height(d)-3
            tube([(x+4*cos(j*tau/9), d+3.3*sin(j*tau/9), z-2*sin(j*tau/9)) for j in range(10)],1.4,0xB39969,5)
            if i==5: continue
            path=[]
            for j in range(7):
                t=j/6
                y=d+t*14
                path.append((x*(1-2*t),y,height(y)-3+(10+2*s)*sin(t*pi)))
            tube(path,2.34 if boot else 2.82,cord)
    # Edge of padded ankle and the folded tongue beneath the trouser cuff.
    tube([(51*cos(j*tau/28), -9+62*sin(j*tau/28),114+13*sin(j*tau/28))
          for j in range(29)],6,piping,8)
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(vertices,[],faces)
    mesh.update()
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons: poly.use_smooth=True
    layer=mesh.color_attributes.new(name='Finish',type='FLOAT_COLOR',domain='POINT')
    for i,c in enumerate(colours): layer.data[i].color=c
    mesh.color_attributes.active_color=layer
    shoe=bpy.data.objects.new(name,mesh)
    bpy.context.scene.collection.objects.link(shoe)
    return shoe

student,warden = footwear(False),footwear(True)
bpy.ops.export_scene.gltf(filepath=str(root/'client/public/models/equipment/footwear.glb'),
    export_format='GLB',export_yup=True,export_materials='NONE',export_vertex_color='ACTIVE',
    export_all_vertex_colors=True,export_normals=True)
student.location.x=-.105
warden.location.x=.105
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        view=area.spaces.active
        view.region_3d.view_distance=.74
        view.shading.color_type='VERTEX'
        view.clip_start=.001
bpy.ops.wm.save_as_mainfile(filepath=str(root/'blender/heads/Footwear.blend'),compress=True)
