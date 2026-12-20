"""Build Room 207 heads in Blender, in mm about the midpoint of the eyes.
Run with --background --factory-startup --disable-autoexec --python-exit-code 1.
"""
import bpy
from mathutils import Vector
from math import sin, cos, pi, exp, sqrt, asin, copysign, tau
from pathlib import Path
from random import Random

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'exports'
OUT.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
bpy.context.preferences.filepaths.save_version = 0
atlas = bpy.data.images.load(str(ROOT / 'heads/atlas.png'))
atlas.pack()

def clamp(v):
    return min(1, max(0, v))

def smooth(a, b, v):
    t = clamp((v-a)/(b-a))
    return t*t*(3-2*t)

def mix(a, b, t):
    return a+(b-a)*t

def g(x, w):
    return exp(-(x/w)**2)

def curve(table, x):
    # Local cubic Hermite interpolation with monotone tangents.
    for j in range(1, len(table)):
        if x <= table[j][0]:
            break
    a, b, c, d = table[max(0,j-2)], table[j-1], table[j], table[min(j+1,len(table)-1)]
    h = c[0]-b[0]
    t = clamp((x-b[0])/h)
    def slope(s, r):
        return 2*s*r/(s+r) if s*r>0 else 0
    def component(k):
        v = (c[k]-b[k])/h
        l = slope(v, (b[k]-a[k])/max(.0001,b[0]-a[0]))
        r = slope(v, (d[k]-c[k])/max(.0001,d[0]-c[0]))
        return mix(b[k],c[k],t*t*(3-2*t))+h*t*(1-t)*(l*(1-t)-r*t)
    return tuple(component(k) for k in range(1,len(b)))

def span(a, b, n):
    return [mix(a,b,i/n) for i in range(n)]

def material(name, color, rough=.56, metal=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bs = m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (*color,1)
    bs.inputs['Roughness'].default_value = rough
    bs.inputs['Metallic'].default_value = metal
    return m

skin = material('Skin',(.35,.14,.07))
nt = skin.node_tree
tex = nt.nodes.new('ShaderNodeTexImage')
tex.image = atlas
tex.location = (-830,280)
masks = nt.nodes.new('ShaderNodeVertexColor')
masks.layer_name = 'Tone'
masks.location = (-830,-70)
split = nt.nodes.new('ShaderNodeSeparateColor')
split.location = (-620,-70)
tint = nt.nodes.new('ShaderNodeMixRGB')
tint.inputs[1].default_value = (.31,.115,.059,1)
tint.location = (-390,230)
nt.links.new(masks.outputs[0],split.inputs[0])
nt.links.new(split.outputs[0],tint.inputs[0])
nt.links.new(tex.outputs[0],tint.inputs[2])
nt.links.new(tint.outputs[0],nt.nodes.get('Principled BSDF').inputs['Base Color'])
eye_mat = material('Cornea',(.4,.28,.19),.18)
eye_tex = eye_mat.node_tree.nodes.new('ShaderNodeTexImage')
eye_tex.image = atlas
eye_tex.location = (-410,230)
eye_mat.node_tree.links.new(eye_tex.outputs[0],eye_mat.node_tree.nodes.get('Principled BSDF').inputs[0])
hair_mat = material('Hair',(.018,.011,.009),.48)
metal_mat = material('Bronze',(.38,.23,.13),.27,.78)
glass_mat = material('Crystal',(.42,.54,.68),.09)
glass_mat.node_tree.nodes.get('Principled BSDF').inputs['Transmission Weight'].default_value = 1

class Mesh:
    def __init__(self):
        self.verts, self.faces, self.uv, self.tone = [],[],[],[]
        self.targets = {}

    def add(self, point, uv=(0,0), tone=(1,1,1), **deltas):
        index = len(self.verts)
        self.verts.append(tuple(v*.001 for v in point))
        self.uv.append(uv)
        self.tone.append((*tone,1))
        for name, delta in deltas.items():
            self.targets.setdefault(name, []).append((index,delta))
        return index

    def patch(self, a, b, reverse=False):
        for k in range(len(a)-1):
            f = (a[k],a[k+1],b[k+1],b[k])
            self.faces.append(f[::-1] if reverse else f)

    def finish(self, part, mat, parent):
        name = part+'_'+parent.name
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, [], self.faces)
        mesh.update()
        mesh.polygons.foreach_set('use_smooth',[True]*len(self.faces))
        layer = mesh.uv_layers.new()
        layer.uv.foreach_set('vector',[v for l in mesh.loops for v in self.uv[l.vertex_index]])
        colors = mesh.color_attributes.new(name='Tone', type='FLOAT_COLOR', domain='POINT')
        colors.data.foreach_set('color',[v for col in self.tone for v in col])
        mesh.materials.append(mat)
        obj = bpy.data.objects.new(name,mesh)
        scene.collection.objects.link(obj)
        obj.parent = parent
        if self.targets:
            obj.shape_key_add(name='Basis')
            for name, offsets in self.targets.items():
                target = obj.shape_key_add(name=name,from_mix=False)
                for i, offset in offsets:
                    target.data[i].co += Vector(offset)*.001
        return obj

# Horizontal sections through the chin, gonion, cheekbones, temples and cranium.
# Each row stores height, half width, anterior depth, side depth and posterior depth.
SECTIONS = [
 (-111,1,91,90,89),(-108,21,105,87,69),(-101,35,112,73,38),
 (-90,48,114,52,5),(-76,57,111,33,-26),(-63,62,112,22,-55),
 (-48,66,113,18,-76),(-28,69,114,17,-84),(-17,70,114,17,-86),
 (0,70,112,18,-87),(17,70,117,18,-89),(38,71,116,16,-88),
 (59,70,110,13,-84),(76,65,100,10,-76),(96,53,82,7,-62),
 (111,34,56,5,-42),(119,15,27,3,-19),(121,.5,4,3,2)]
# Iris centre, atlas origin, horizontal/vertical pixels per mm, eyelid heights,
# lip line, effective lip width, nasal tip and hairline.
ROLES = {
 'Hosteler': (32, 954,361,2.95,3.00,4.92,5.45,-61.2,23,-27,60),
 'Saboteur': (32,1602,371,3.02,3.02,4.43,4.98,-65.8,24,-34,62),
 'Warden': (33,324,390,3.04,3.06,3.3,4.65,-66.4,26,-32,84)
}

def section(z):
    rx,front,side,back = curve(SECTIONS,z)
    heavy = 1+.078*g(z+46,95)+.079*g(z+85,26) if warden else 1
    if beard:
        heavy += .027*g(z+67,45)
    return rx*heavy, front,side,back

def eyelid(u):
    # Nasal canthus to temporal canthus. The upper lid peaks medially.
    q = clamp((u+1)*.5)
    arc = max(0,sin(pi*q))**.73
    tilt = (-2.1+2.9*q if warden else -2.5+2.5*q)
    return (tilt-.06-lower*arc*(.83+.065*u), tilt+.06+(upper+1.1)*arc*(1-.13*u))

def depth(x,z):
    # Sculpted facial relief, measured outward from the cranial cross section.
    def bump(a,b,w,h):
        return g(x-a,w)*g(z-b,h)
    m = z-lip
    n = z-nose
    # Brow ridge, glabellar folds, orbital rim and tear trough.
    d = 6.2*bump(29,14,24,8) + 3*bump(8,12,10,12) - 7*bump(32,1,19,13)
    d += 3*bump(32,-10,16,4.6)-1.35*bump(29,-14,16,3.2)
    d += 7.1*bump(44,-21,21,18)+3*bump(50,-41,23,44)-2.7*bump(48,-47,15,15)
    if warden:
        d += 2.1*bump(6,18,3,14)-1.25*bump(2,18,1.6,11)+4*bump(44,-51,27,37)
    # Nasal bone taper, bulb, columella, alar cartilage, nostril and alar crease.
    d += (13.8*g(n-14,22)+4.3*g(n-6,17))*g(x,9.6+2*g(n,11))
    d += (15 if warden else 16.6)*bump(0,nose,11.3,9.6)
    d += 9.8*bump(13.5,nose-5.4,6.3,6.5)-2.3*bump(20,nose-6,3.3,7)
    d -= 6.7*bump(10.1,nose-8,4.3,2.3)
    d += 5*bump(0,nose-10,4.2,4.6)
    # Philtrum, nasolabial crease, muzzle, cupid's bow and mental fold.
    d += 1.6*bump(4.5,lip+13,3.1,7)-1.0*bump(0,lip+12,2.8,7)
    fold = 19+(.52 if warden else .43)*(nose-5-z)
    d -= (2.6 if warden else 1.35)*bump(fold,lip+9,3,21)
    d += 6.1*bump(0,lip+4,30,22) + 2.1*bump(24,lip+15,12,16)
    d += 4.05*bump(6,lip+4.3,14,3.7)+4.2*bump(0,lip-5,18,4.2)
    d -= 2.3*bump(0,lip,22,1.6)+2.3*bump(lipwidth,lip-1,3.6,3.9)
    d += 5.0*bump(0,-92,23,13)-2.0*bump(0,lip-13.5,16,4.2)
    if warden:
        d += 4.2*bump(11,lip+10,22,7)
    return d

def face(parent):
    mesh, eyes = Mesh(), Mesh()
    rx = section(0)[0]
    # Share the eyelid perimeter with the curved ocular surface at both resolutions.
    eye_radius = 13.75 if not warden else 14.0
    lo, hi = asin((ipd-eye_radius)/rx),asin((ipd+eye_radius)/rx)
    steps = (5,10,6,6,10) if low else (12,24,14,12,19)
    half = span(0,lo,steps[0])+span(lo,hi,steps[1])+span(hi,1.01,steps[2])+span(1.01,1.65,steps[3])+span(1.65,pi,steps[4])
    angles = [-a for a in reversed(half[1:])] + half + [pi]
    zones = [(-110.8,-95,6),(-95,lip-12,8),(lip-12,lip+12,17),
             (lip+12,nose-14,4),(nose-14,nose+7,16),(nose+7,-16,5),
             (-16,-5,8),(-5,5,8),(5,17,9),(17,38,8),(38,75,10),(75,120.8,12)]
    rows = sum([span(a,b,max(2,n//2) if low else n) for a,b,n in zones],[])+[120.8]
    previous, prev_eye = None, {}
    for h in rows:
        ring, ocular = [], {}
        rx,front,side,back = section(h)
        for i,a in enumerate(angles):
            co = cos(a)
            x = rx*sin(a)
            xx = abs(x)
            u = (xx-ipd)/eye_radius
            bottom,top = eyelid(u)
            z = h
            close = 0
            on_eye = lo-1e-6 <= abs(a) <= hi+1e-6
            if co>0 and -16<h<17:
                weight = 1-smooth(1,1.55,abs(u))
                if h < -5:
                    z = mix(h,mix(-16,bottom,(h+16)/11),weight)
                    close = (-2.6-bottom)*((h+16)/11)**2
                elif h <= 5:
                    z = mix(h,mix(bottom,top,(h+5)/10),weight)
                    close = -2.6-z
                else:
                    z = mix(h,mix(top,17,(h-5)/12),weight)
                    close = (-2.6-top)*((17-h)/12)**2
                close *= weight * (1-smooth(.76,1.08,abs(u)))
                # Match corners exactly on closure to avoid a luminous sliver.
                if on_eye and -5<=h<=5:
                    close = mix(bottom,top,.29)-z
                elif on_eye and h>5:
                    close = (mix(bottom,top,.29)-top)*((17-h)/12)**2
                elif on_eye:
                    close = (mix(bottom,top,.29)-bottom)*((h+16)/11)**2
            if co>0:
                # Flatter frontal plane, round temporal transition.
                d = side+(front-side)*co*(1+.40*(1-co))
                d += depth(xx,z)*smooth(.0,.58,co)
                if abs(u)<1.62 and -16<h<17:
                    dome = 110.3-.255*(xx-ipd)-.026*(xx-ipd)**2-.045*z*z
                    arc = min(abs(z-top), abs(z-bottom))
                    rim = dome+1.30*g(arc-1.1,1.2)-.65*g(arc-3,1.3)
                    if on_eye and -5<=h<=5:
                        d = dome
                    else:
                        d = mix(d,rim,(1-smooth(0,7.5,arc))*(1-smooth(.98,1.42,abs(u))))
            else:
                d = side+(side-back)*co
            # Planar landmarks roll onto the temples. Keep the ear and background
            # outside the sample footprint, even under jaw and blink deformation.
            px = cx + sx*x*(1-.066*smooth(49,73,xx)) + (2 if beard else 0)*g(z+52,37)
            py = cy - sy*z - x*(.052 if warden else .018)
            border = smooth(15,65,d)*smooth(-111,-102,z)*(1-smooth(line+2,line+12,z))
            border *= 1-smooth(50,69,xx)
            border *= 1-smooth(28,53,xx)*smooth(-81,-105,z)
            if not warden:
                border *= 1-smooth(49,63,xx)*smooth(12,44,z)
            uv = (px/1896, 1-py/830)
            ao = 1-.28*smooth(-90,-111,z)-.12*smooth(47,5,d)-.17*smooth(line-14,line+1,z)
            ao *= 1-.25*g(d-25,14)*g(z+19,26)
            ao *= 1-.33*g(xx-ipd,18)*g(z,7)*smooth(68,93,d)
            lash = 0 if co<.5 else (1-smooth(.85,1.09,abs(u)))*g(h-5,1.8)
            jaw = smooth(lip+2,lip-6,z)*g(xx,44)*smooth(20,82,d)
            lift = smooth(4,11,z)*g(z-15,16)*g(xx-29,22)*smooth(55,90,d)
            delta = dict(Blink=(0,-1.05*g(z-4,7)*abs(close)/6,close),
                         Alarm=(0,0,5.2*lift), Scowl=(0,0,-4.6*lift*g(xx-12,21)),
                         JawOpen=(0,3.8*jaw,-10*jaw))
            point = (x,-d,z)
            if on_eye and -5<=h<=5:
                # Corneal UV is in atlas space in Blender. Runtime uses local eye mm.
                ocular[i] = eyes.add(point,uv,((h+5)/10, (u+1)/2, 1),Blink=delta['Blink'])
            ring.append(mesh.add(point,uv,(border,ao,lash),**delta))
        if previous is not None:
            for i in range(len(ring)-1):
                if i in ocular and i+1 in ocular and i in prev_eye:
                    eyes.patch([prev_eye[i],prev_eye[i+1]],[ocular[i],ocular[i+1]])
                else:
                    mesh.patch(previous[i:i+2],ring[i:i+2])
        previous,prev_eye = ring,ocular
    mesh.faces.extend([tuple(range(len(ring)-1,-1,-1)),tuple(ring)])
    mesh.finish('Dermis',skin,parent)
    eyes.finish('Eyes',eye_mat,parent)

def tube(mesh, path, radius, sides=8, tint=(1,1,1)):
    pts = [Vector(p) for p in path]
    normal = Vector((0,0,1))
    last = None
    for j,p in enumerate(pts):
        tangent = (pts[min(len(pts)-1,j+1)]-pts[max(0,j-1)]).normalized()
        if abs(tangent.dot(normal))>.98:
            normal = Vector((1,0,0))
        across = tangent.cross(normal).normalized()
        normal = across.cross(tangent).normalized()
        ring = [mesh.add(p+radius*(normal*cos(v)+across*sin(v)),tone=tint)
                for v in span(0,tau,sides)]
        ring.append(ring[0])
        if last:
            mesh.patch(last,ring)
        last = ring

def ears(parent):
    mesh = Mesh()
    for side in (-1,1):
        prev = None
        for r in span(.01,1,9 if low else 16)+[1]:
            loop = []
            for a in span(0,tau,20 if low else 42):
                u,v = cos(a)*r,sin(a)*r
                z = -16+32*v
                # Helix, antihelix, concha and tragus.
                fold = 4.4*g(r-.87,.115)+2.9*g(r-.54,.16)*(1-smooth(.5,.9,u))
                fold += 5*g(u-.45,.23)*g(v+.19,.23)-3.4*g(u,.36)*g(v+.08,.33)
                width = 76 if warden else 72
                x = width - 11*u + 4*v + .93*fold - 6*smooth(.92,1,r)
                y = -17-17*u-2*v-.57*fold
                auricle = 0.36+.55*smooth(-2,3.7,fold)
                loop.append(mesh.add((side*x,y,z),tone=(0,auricle,0)))
            loop.append(loop[0])
            if prev:
                mesh.patch(prev,loop,side>0)
            prev=loop
        # Flesh at the rear of the ear, down to the lobe.
        prev = None
        for b in span(-1.52,1.52,12)+[1.52]:
            ring = []
            for a in span(0,tau,18):
                x = width-3+4*sin(b)+9*sin(a)*cos(b)
                y = -14+13*cos(a)*cos(b)
                ring.append(mesh.add((side*x,y,-17+31*sin(b)),tone=(0,.71,0)))
            ring.append(ring[0])
            if prev:
                mesh.patch(prev,ring,side>0)
            prev=ring
    mesh.finish('Ears',skin,parent)

def frames(parent):
    frame, glass = Mesh(), Mesh()
    def signed(v):
        return copysign(abs(v)**.68,v)
    for s in (-1,1):
        def outline(a,r=1):
            z = -3.5+19.8*signed(sin(a))*r
            x = 35+(27+.095*z)*signed(cos(a))*r
            return (x*s,-130+.17*x-.045*z+2.6*r*r,z+.063*(x-35))
        n = 32 if low else 64
        tube(frame,[outline(a) for a in span(0,tau,n)+[tau]],1.04,8)
        prev = None
        for r in (.005,.35,.64,.83,1):
            circle = [glass.add(outline(a,r)) for a in span(0,tau,n)]
            circle.append(circle[0])
            if prev:
                glass.patch(prev,circle,s>0)
            prev=circle
        tube(frame,[(s*x,y,z) for x,y,z in [(61,-117,7),(66,-115,7),(69,-104,6),(73,-72,6),
             (76,-39,6),(77,-20,6),(77,-8,2),(76,0,-16)]],1.55)
        tube(frame,[(s*10,-125,1),(s*11,-120,-4),(s*13,-116,-9)],1.05)
        tube(frame,[(s*12,-117,-5),(s*13,-118,-12)],2.1)
    tube(frame,[(x,-128-.7*g(x,6),4.7+3*g(x,8)) for x in range(-10,11)],1.38)
    frame.finish('Rims',metal_mat,parent)
    glass.finish('Lenses',glass_mat,parent)

def groom(parent):
    mesh = Mesh()
    rng = Random(parent.name.split('_')[0])
    def hairline(a):
        f = cos(a)
        # Short swept temples reveal the tragus. Students have a low asymmetric forelock.
        brow = 81 if warden else 60
        h, = curve([(0,brow-3),(.39,brow),(.70,brow-8),(.99,34),
                    (1.25,13),(1.55,11),(1.78,-6),(2.1,-47),(2.61,-61),(pi,-69)],abs(a))
        return h+1.3*sin(15*a)+(.5*sin(26*a) if warden else -7*g(a-.44,.26)+3*sin(6*a))
    def surface(a,t):
        base = hairline((a+pi)%tau-pi)
        z = mix(base,120.8,sin(t*1.57))
        rx,front,side,back = section(z)
        co = cos(a)
        d = side+(front-side)*co*(1+.4*(1-co)) if co>0 else side+(side-back)*co
        up = Vector((sin(a),-co,(z+3)/110)).normalized()
        up = up.lerp(Vector((0,0,1)),smooth(.49,.997,t)).normalized()
        body = (2.7 if warden else 7.7)+(.65 if warden else 2.1)*sin(9*a+7*t)
        return Vector((rx*sin(a),-d,z))+up*body,up

    last = None
    for j in span(0,1,12 if low else 22)+[1]:
        loop=[]
        for a in span(-pi,pi,56 if low else 112)+[pi]:
            p,n = surface(a,j)
            loop.append(mesh.add(p,(a*4,j),(.31,0,0)))
        if last:
            mesh.patch(last,loop)
        last=loop
    mesh.faces.append(tuple(last))
    # Layer curved, tapered, corrugated locks. Fine outer wisps follow
    # the same guides as the volume so the part and curl direction survive LOD.
    count = (270 if warden else 355) if low else (1250 if warden else 1310)
    for k in range(count):
        a = rng.uniform(-pi,pi)
        t0 = rng.uniform(-.018,.79) if k%4 else rng.uniform(-.041,.066)
        fore = max(0,cos(a))
        lift = rng.uniform(2,7) if warden else rng.uniform(4,13)
        thin = not low and (k%3==0 or k%4==0)
        if thin:
            lift *= 1.4
            t0 -= .029
        curl = rng.uniform(.45,1.1) * (1 if not beard else -1)
        w = rng.uniform(1.8,4.5) if warden else rng.uniform(3,8)
        if thin:
            w = rng.uniform(.12,.36)
        amp = rng.uniform(.003,.012) if warden else rng.uniform(.034,.073)
        phi = rng.uniform(-pi,pi)
        grey = warden and rng.random() < (.067+.26*sin(a)**4) and thin
        shade = rng.uniform(.58,.99) if grey else rng.uniform(.23,.59)
        length = rng.uniform(.22,.45) if warden else rng.uniform(.18,.38)
        drift = rng.uniform(.22,.51) if warden else rng.uniform(.32,.7)
        steps = 6 if low else 10
        def strand(t):
            turn = drift*t*curl+amp*sin(phi+tau*t)
            height = min(.99,t0+length*t+amp*sin(phi+tau*t+.5))
            p,n = surface(a+turn,height)
            return p+n*(1+lift*sin(pi*t)**.77+(.45 if warden else 2.5)*sin(phi+t*tau)),n
        pts = [strand(j/steps) for j in range(steps+1)]
        last = None
        for j,(p,n) in enumerate(pts):
            t = j/steps
            tangent = pts[min(steps,j+1)][0]-pts[max(0,j-1)][0]
            across = n.cross(tangent).normalized()
            radius = w*(.02+.98*sin(pi*t)**.68)
            section_pts = [-1,1] if thin else ([-1,0,1] if low else [-1,-.5,0,.5,1])
            row = []
            for q in section_pts:
                pos = p + across*(q*radius) - n*(q*q*radius*.38)
                row.append(mesh.add(pos,((q+1)*.5,t),(shade,1 if grey else 0,.51+.47*sin(phi))))
            if last:
                mesh.patch(last,row)
            last=row
    # Taper the hairline into the temples in front of each ear.
    for side in (-1,1):
        for j in range(25 if low else 94):
            a = side*rng.uniform(1.16,1.43)
            start = rng.uniform(22,41)
            end = rng.uniform(-20,-7) if warden else rng.uniform(-29,-10)
            width = rng.uniform(.22,.86) if not low else 1.35
            grey = warden and rng.random()<.23
            last = None
            for t in span(0,1,5)+[1]:
                z = mix(start,end,t)
                rx,front,sd,_ = section(z)
                angle = a+side*(.047*t-.029*sin(t*pi))
                d = sd+(front-sd)*cos(angle)*(1+.4*(1-cos(angle)))
                x = (rx+1.4+2.2*(1-t))*sin(angle)
                row = [mesh.add((x,-d+q*width*(1-.97*t),z), ((q+1)/2,t),(.4,.7 if grey else 0,.62))
                       for q in (-1,1)]
                if last:
                    mesh.patch(last,row)
                last=row
    mesh.finish('Locks',hair_mat,parent)

def generate(reduced):
    global low, warden, beard, ipd, cx, cy, sx, sy, upper, lower, lip, lipwidth, nose, line
    low = reduced
    roots=[]
    for name,values in ROLES.items():
        ipd,cx,cy,sx,sy,upper,lower,lip,lipwidth,nose,line = values
        warden, beard = name=='Warden',name=='Saboteur'
        parent=bpy.data.objects.new(name+('_Far' if low else ''),None)
        scene.collection.objects.link(parent)
        roots.append(parent)
        face(parent)
        ears(parent)
        groom(parent)
        if beard:
            frames(parent)
    for obj in scene.objects:
        obj.select_set(obj in roots or obj.parent in roots)
    file = OUT/('heads_far.glb' if low else 'heads.glb')
    bpy.ops.export_scene.gltf(filepath=str(file),export_format='GLB',use_selection=True,
        export_animations=False,export_yup=True,export_materials='NONE',export_vertex_color='ACTIVE',
        export_all_vertex_colors=True, export_texcoords=True, export_morph=True, export_morph_normal=not low)
    for i,obj in enumerate(roots):
        obj.location.x = (i-1)*.32
        obj.location.z = -.31 if low else 0

if __name__ == "__main__":
    generate(False)
    generate(True)
    bpy.ops.object.select_all(action='DESELECT')
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':
            view=area.spaces.active
            view.region_3d.view_rotation=(.70710678,.70710678,0,0)
            view.region_3d.view_distance=1.29
            view.region_3d.view_location=(0,0,-.14)
            view.shading.color_type='TEXTURE'
            view.clip_start=.001
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'heads/Room207.blend'),compress=True)
