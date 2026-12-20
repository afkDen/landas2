# LANDAS 2.5D icon masters, rendered headless in Blender 5.2 in the round 3 matte pawikan style.
#
# Same material recipe (matte Principled BSDF: roughness 0.88, low specular, a little sheen and subsurface), same
# light rig (very large soft key from the upper left, soft fill, cool rim from behind right, soft top light), same
# shadow-catcher floor and capped soft contact shadow as pipeline/brand/pawikan3_blender.py, so the icons sit beside
# the turtle as one family.
#
# Driven by pipeline/brand/build-icon-masters.mjs, which writes the geometry (polylines, slabs and dots on the 24
# grid, sampled from the round 2 line drawings).
# One run renders every icon of one theme. From the app root (Git Bash), never attached to a running Blender:
#   BLENDER_USER_RESOURCES="$PWD/data/build/blender-profile" \
#   "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --factory-startup --python-exit-code 1 \
#     -P pipeline/brand/icon_master_blender.py -- --geom <geom.json> --theme light --outdir <dir> [--size 384]
# Output: <outdir>/<id>.png, RGBA on a transparent film (the shadow lives in the alpha and works on any ground).
import bpy, sys, math, os, json, time
from mathutils import Vector
import numpy as np

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(name, default):
    return argv[argv.index(name) + 1] if name in argv else default
GEOM = arg("--geom", "")
THEME = arg("--theme", "light")
OUTDIR = arg("--outdir", "")
SIZE = int(arg("--size", "384"))
SAMPLES = int(arg("--samples", "48"))

data = json.load(open(GEOM, encoding="utf-8"))
PAL = data["palette"][THEME]

def lin(hexstr):
    h = hexstr.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)

# light rig per theme: the pawikan's key and rim tints and strengths, the world re-pointed to the v2 grounds
# (DESIGN.md section 2: light #F0F0EB, dark #0B1020, night #080B14)
RIG = {
    "light": dict(key="#FFF6E6", rim="#CBE6F0", world="#F0F0EB", key_e=400, rim_e=140, world_s=0.42, shadow=0.42),
    "dark":  dict(key="#FFF3DF", rim="#86BFD8", world="#1A2440", key_e=330, rim_e=150, world_s=0.30, shadow=0.62),
    "night": dict(key="#F2D9A8", rim="#6AA6C2", world="#151B2C", key_e=360, rim_e=160, world_s=0.28, shadow=0.66),
}[THEME]

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def matte(name, color, sss=0.08, sheen=0.15):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = lin(color)
    b.inputs["Roughness"].default_value = 0.88
    b.inputs["Specular IOR Level"].default_value = 0.12
    if "Subsurface Weight" in b.inputs:
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Radius"].default_value = (0.3, 0.4, 0.35)
        b.inputs["Subsurface Scale"].default_value = 0.04
    if "Sheen Weight" in b.inputs:
        b.inputs["Sheen Weight"].default_value = sheen
        b.inputs["Sheen Roughness"].default_value = 0.6
        b.inputs["Sheen Tint"].default_value = lin(RIG["rim"])
    return m

ICON = bpy.data.collections.new("icon"); sc.collection.children.link(ICON)
def link(o):
    ICON.objects.link(o)
    return o

def clear():
    for o in list(ICON.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for pool in (bpy.data.meshes, bpy.data.curves, bpy.data.materials):
        for d in list(pool):
            if d.users == 0: pool.remove(d)

# ---------- plate shapes (2D outlines in plate units, centred on the origin) ----------
def rounded_polygon(verts, rad, seg=14):
    out = []
    n = len(verts)
    for i in range(n):
        p0, p1, p2 = Vector(verts[i - 1]), Vector(verts[i]), Vector(verts[(i + 1) % n])
        a, b = (p0 - p1).normalized(), (p2 - p1).normalized()
        half = math.acos(max(-1.0, min(1.0, a.dot(b)))) / 2
        d = rad / math.tan(half)
        c = p1 + (a + b).normalized() * (rad / math.sin(half))
        s, e = p1 + a * d, p1 + b * d
        a0, a1 = math.atan2(s.y - c.y, s.x - c.x), math.atan2(e.y - c.y, e.x - c.x)
        da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        for k in range(seg + 1):
            t = a0 + da * k / seg
            out.append((c.x + rad * math.cos(t), c.y + rad * math.sin(t)))
    return out

BEV = 0.085      # plate edge rounding
EXT = 0.03       # half the flat part of the plate edge
TOP = 2 * (EXT + BEV)
def outline(kind):
    if kind == "disc":
        r = 1.0 - BEV
        return [(r * math.cos(2 * math.pi * k / 128), r * math.sin(2 * math.pi * k / 128)) for k in range(128)]
    if kind == "square":
        h = 0.88 - BEV
        return rounded_polygon([(-h, -h), (h, -h), (h, h), (-h, h)], 0.42 - BEV)
    if kind == "triangle":
        R = 1.48 - 2 * BEV
        v = [(R * math.cos(math.radians(a)), R * math.sin(math.radians(a)) - 0.12) for a in (90, 210, 330)]
        return rounded_polygon(v, 0.30 - BEV, seg=18)
    raise SystemExit("unknown plate " + kind)

# glyph scale (plate units per 24-grid unit) and offset per plate. The round 2 drawings fill the 24 grid edge to edge
# (live area 22), so they are set a little smaller than the first set (live area 20) to keep the same margin.
FIT = {"disc": (0.0625, (0.0, 0.0)), "square": (0.064, (0.0, 0.0)), "triangle": (0.056, (0.0, -0.24))}
TUBE = 1.5       # tube radius in grid units (a 3.0 stroke, so the glyph reads at 32 px; drawn at stroke 2.75)
LIFT = 0.8       # how far a part the drawing sets in front (a clear band round it) is raised, in tube radii

def plate(kind, color):
    cu = bpy.data.curves.new("plate", "CURVE"); cu.dimensions = "2D"; cu.fill_mode = "BOTH"
    cu.extrude = EXT; cu.bevel_depth = BEV; cu.bevel_resolution = 8
    sp = cu.splines.new("POLY"); pts = outline(kind); sp.points.add(len(pts) - 1)
    for p, (x, y) in zip(sp.points, pts): p.co = (x, y, 0, 1)
    sp.use_cyclic_u = True; sp.use_smooth = True
    o = link(bpy.data.objects.new("plate", cu)); o.location = (0, 0, EXT + BEV)
    o.data.materials.append(matte("plate", color, sss=0.04))

def sphere(name, r, loc, mat, squash=1.0):
    me = bpy.data.meshes.new(name)
    import bmesh
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=20, radius=1.0)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = link(bpy.data.objects.new(name, me)); o.scale = (r, r, r * squash); o.location = loc
    o.data.materials.append(mat)
    return o

def glyph(icon, color, accent, kind):
    s, (ox, oy) = FIT[kind]
    rt = TUBE * s * icon.get("tube", 1)
    z = TOP + rt * 0.45
    base = matte("glyph", color, sss=0.10)
    acc = matte("accent", accent, sss=0.10) if accent else None
    parts = icon["accentParts"]
    def mat_for(part):
        if acc is None: return base
        return acc if (parts is None or part in parts) else base
    P = lambda q, dz=0.0: Vector(((q[0] - 12) * s + ox, -(q[1] - 12) * s + oy, z + dz))
    for line in icon["lines"]:
        mat = mat_for(line["part"])
        dz = rt * LIFT if line["lift"] else 0.0
        pts = [P(q, dz) for q in line["pts"]]
        if line["slab"]:
            # a solid soft slab, its edge rounded by most of the tube radius. A shell given by its centre line grows
            # outward by that much, like the flat glyph's stroke does; a filled part given by its outer edge is first
            # offset inward by the same amount, so it keeps its drawn size.
            bev = rt * 0.85
            cu = bpy.data.curves.new("slab", "CURVE"); cu.dimensions = "2D"; cu.fill_mode = "BOTH"
            cu.extrude = rt * 0.15; cu.bevel_depth = bev; cu.bevel_resolution = 6
            if line["slab"] == "edge": cu.offset = -bev
            sp = cu.splines.new("POLY"); sp.points.add(len(pts) - 1)
            for p, co in zip(sp.points, pts): p.co = (co.x, co.y, 0, 1)
            sp.use_cyclic_u = True; sp.use_smooth = True
            o = link(bpy.data.objects.new("slab", cu)); o.location = (0, 0, z + dz); o.data.materials.append(mat)
            continue
        cu = bpy.data.curves.new("tube", "CURVE"); cu.dimensions = "3D"
        cu.bevel_depth = rt; cu.bevel_resolution = 6; cu.use_fill_caps = True
        sp = cu.splines.new("POLY"); sp.points.add(len(pts) - 1)
        for p, co in zip(sp.points, pts): p.co = (*co, 1)
        sp.use_cyclic_u = line["closed"]; sp.use_smooth = True
        o = link(bpy.data.objects.new("tube", cu)); o.data.materials.append(mat)
        # round caps and round joins: a sphere of the tube's radius at each open end and each sharp turn
        if not line["closed"]:
            for q in (pts[0], pts[-1]): sphere("cap", rt, q, mat)
        n = len(pts)
        rng = range(n) if line["closed"] else range(1, n - 1)
        for i in rng:
            a, b = (pts[i] - pts[i - 1]), (pts[(i + 1) % n] - pts[i])
            if a.length > 1e-6 and b.length > 1e-6 and a.normalized().dot(b.normalized()) < 0.87:
                sphere("join", rt, pts[i], mat)
    for d in icon["dots"]:
        sphere("dot", d["r"] * s * 1.05, P((d["x"], d["y"]), rt * LIFT if d["lift"] else 0.0), mat_for(d["part"]), squash=0.8)

# ---------- floor, camera, light ----------
fme = bpy.data.meshes.new("floor"); fme.from_pydata([(-20, -20, 0), (20, -20, 0), (20, 20, 0), (-20, 20, 0)], [], [(0, 1, 2, 3)])
floor = bpy.data.objects.new("floor", fme); sc.collection.objects.link(floor); floor.is_shadow_catcher = True

# a plate seen from the front and a little above, turned a few degrees: the glyph stays upright and legible while the
# plate edge, the raised tubes and the contact shadow show the volume (three-quarter feel, like the pawikan's camera)
cam_az, cam_el, aim = -98, 56, Vector((0.0, 0.05, 0.10))
target = bpy.data.objects.new("target", None); sc.collection.objects.link(target); target.location = aim
az = math.radians(cam_az); el = math.radians(cam_el)
cam_dir = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)))
right = Vector((0, 0, 1)).cross(cam_dir).normalized() * -1
upv = cam_dir.cross(right).normalized() * -1

def area(name, screen, toward, dist, energy, size, color):
    v = (right * screen[0] + upv * screen[1] + cam_dir * toward).normalized() * dist
    d = bpy.data.lights.new(name, "AREA"); d.energy = energy; d.size = size; d.color = lin(color)[:3]
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = v + aim
    t = o.constraints.new("TRACK_TO"); t.target = target; t.track_axis = "TRACK_NEGATIVE_Z"; t.up_axis = "UP_Y"

area("key", (-0.9, 1.25), 0.9, 6.0, RIG["key_e"], 7.0, RIG["key"])
area("fill", (1.0, 0.15), 1.0, 7.0, 90, 7.0, "#FFFFFF")
area("rim", (0.9, 0.7), -1.2, 5.0, RIG["rim_e"], 4.0, RIG["rim"])
d = bpy.data.lights.new("top", "AREA"); d.energy = 240; d.size = 5.0
o = bpy.data.objects.new("top", d); sc.collection.objects.link(o); o.location = (0.1, 0, 5)

sc.world = bpy.data.worlds.new("w"); sc.world.use_nodes = True
bg = sc.world.node_tree.nodes["Background"]
bg.inputs[0].default_value = lin(RIG["world"]); bg.inputs[1].default_value = RIG["world_s"]

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam)
cam.data.type = "ORTHO"; cam.data.ortho_scale = 2.95
cam.location = cam_dir * 8.0 + aim
tc = cam.constraints.new("TRACK_TO"); tc.target = target; tc.track_axis = "TRACK_NEGATIVE_Z"; tc.up_axis = "UP_Y"
sc.camera = cam

r = sc.render
r.resolution_x = r.resolution_y = SIZE
r.film_transparent = True
r.image_settings.file_format = "PNG"; r.image_settings.color_mode = "RGBA"; r.image_settings.color_depth = "8"
r.image_settings.compression = 15
sc.view_settings.view_transform = "Standard"; sc.view_settings.look = "None"
r.engine = "CYCLES"
sc.cycles.device = "CPU"; sc.cycles.use_denoising = True; sc.cycles.use_adaptive_sampling = True

def render_to(path, samples):
    sc.cycles.samples = samples; r.filepath = path
    t0 = time.time(); bpy.ops.render.render(write_still=True); return time.time() - t0

def alpha_of(path):
    img = bpy.data.images.load(path, check_existing=False)
    a = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)[:, 3]
    bpy.data.images.remove(img)
    return a

def still(path):
    """The figure alone (coverage), then with the shadow catcher; the contact shadow kept soft and capped."""
    path = os.path.abspath(path); sp = path + ".sil.png"
    floor.hide_render = True
    render_to(sp, 4)
    sil = alpha_of(sp)
    floor.hide_render = False
    dt = render_to(path, SAMPLES)
    img = bpy.data.images.load(path, check_existing=False)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
    sh = np.clip((px[:, 3] - sil) / np.maximum(1.0 - sil, 1e-4), 0.0, 1.0)
    sh = np.clip((sh - 0.06) / 0.94, 0.0, 1.0) * RIG["shadow"]
    px[:, 3] = sil + (1.0 - sil) * sh
    img.pixels[:] = px.ravel(); img.filepath_raw = path; img.file_format = "PNG"; img.save()
    bpy.data.images.remove(img)
    os.remove(sp)
    return dt

os.makedirs(OUTDIR, exist_ok=True)
for icon in data["icons"]:
    clear()
    fam = PAL[icon["group"]]
    plate(icon["plate"], fam["plate"])
    glyph(icon, fam["glyph"], PAL["accent"].get(icon["id"]), icon["plate"])
    dt = still(os.path.join(OUTDIR, icon["id"] + ".png"))
    print("ICONMASTER_OK", THEME, icon["id"], f"{dt:.1f}s")
