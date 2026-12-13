# LANDAS pawikan mascot, round 3 (T051): a chubby, matte, sleepy sea turtle, rendered headless in Blender 5.2.
#
# Owner direction (docs/DECISIONS.md, 2026-12-13): the Blender render, simplified into one chunky rounded blob that
# reads from its silhouette alone: a big soft dome shell with no or barely-there plates, a small round head, stubby
# paddle flippers, tiny closed sleepy eyes, a soft matte finish (not a glossy toy), 2.5D volume and a soft shadow.
#
# Reproducible build, rebuilt from scratch every run. From the app root (Git Bash), never attached to a running Blender:
#   BLENDER_USER_RESOURCES="$PWD/.factory/blender-profile" \
#   "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --factory-startup --python-exit-code 1 \
#     -P pipeline/brand/pawikan3_blender.py -- --draft B --theme light --size 512 \
#     --out docs/brand/mascot/drafts-v3/render/b-light.png --sil docs/brand/mascot/drafts-v3/render/b-sil.png
#
# Drafts (vary proportion, shell detail and pose):
#   A  Bilog    the chunkiest: tall soft dome, smallest head, plain shell, resting three-quarter
#   B  Pahinga  medium chunky: lower, wider dome, a faint plate suggestion, longer paddle flippers, resting three-quarter
#   C  Tulog    the sleepiest: plain shell, chin resting on the ground, flippers tucked, resting three-quarter
#   D  Lakad    B's body seen from above and behind, heading up and to the right: the app-icon pose (no eyes)
# Themes: light | dark | lowglare (colours from DESIGN.md tokens; rasters cannot read CSS variables).
# Output: RGBA PNG on a transparent film. The floor is a Cycles shadow catcher, so the soft contact shadow lives in the
# alpha and works on any ground. --sil also writes the figure alone (no shadow), for the 48 px silhouette check.
# Anatomy: green turtle (Chelonia mydas), simplified past round 2: no claws, no beak, no serrated edge, no scale lines.
import bpy, sys, math, os, time
from mathutils import Vector, Euler, Quaternion
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(name, default):
    return argv[argv.index(name) + 1] if name in argv else default
DRAFT = arg("--draft", "B")
THEME = arg("--theme", "light")
SIZE = int(arg("--size", "512"))
OUT = os.path.abspath(arg("--out", "pawikan3.png"))
SIL = arg("--sil", "")
SAMPLES = int(arg("--samples", "64"))

def lin(hexstr):
    h = hexstr.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)

# Per-theme colours. shell = carapace (the --pawikan family), skin = head and flippers (lighter, so the head reads
# against the shell), plate = the faint plate tone (2-3% off the shell), eye = closed-eye line, key/rim tints, world.
THEMES = {
    "light":    dict(shell="#2F5E5C", plate="#34635F", skin="#5A8C85", eye="#173130",
                     key="#FFF6E6", rim="#CBE6F0", world="#ECEFE6", rim_e=140, world_s=0.42),
    "dark":     dict(shell="#4F8981", plate="#548E86", skin="#7DB0A6", eye="#0E1A19",
                     key="#FFF3DF", rim="#8FCDEA", world="#1E2724", rim_e=200, world_s=0.35),
    "lowglare": dict(shell="#436B66", plate="#47706A", skin="#66908A", eye="#0B1311",
                     key="#F2D9A8", rim="#6AA6C2", world="#171E2E", rim_e=170, world_s=0.28),
}
T = THEMES[THEME]

# Per-draft proportions. A, B, H: dome semi-axes; C: dome centre height; lip: how much the lower half is pulled in
# (smaller = softer, rounder lip); head: radius; neck: how far the head sits out; fore: front flipper (length, width,
# yaw back from straight out, x position); plates: none | faint; pose: rest | tuck | icon.
DRAFTS = {
    "A": dict(A=0.98, B=0.86, H=0.62, C=0.30, lip=0.30, head=0.28, neck=1.14, fore=(0.62, 0.28, 38, 0.36),
              plates="none", pose="rest"),
    "B": dict(A=1.04, B=0.90, H=0.50, C=0.28, lip=0.32, head=0.32, neck=1.22, fore=(0.72, 0.30, 36, 0.38),
              plates="faint", pose="rest"),
    "C": dict(A=0.98, B=0.90, H=0.64, C=0.26, lip=0.28, head=0.29, neck=1.02, fore=(0.50, 0.26, 62, 0.26),
              plates="none", pose="tuck"),
    "D": dict(A=1.04, B=0.90, H=0.50, C=0.28, lip=0.32, head=0.31, neck=1.08, fore=(0.78, 0.31, 30, 0.40),
              plates="none", pose="icon"),
}
P = DRAFTS[DRAFT]

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def matte(name, color, sss=0.08, sheen=0.15):
    """Soft matte: high roughness, very low specular, a little sheen and subsurface for a felt-like softness."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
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
        b.inputs["Sheen Tint"].default_value = lin(T["rim"])
    return m

M_SHELL = matte("shell", T["shell"], sss=0.04)
M_PLATE = matte("plate", T["plate"], sss=0.04)
M_SKIN = matte("skin", T["skin"], sss=0.10)
M_EYE = matte("eye", T["eye"], sss=0.0, sheen=0.0)

# ---------- model (turtle heads +X, Z up, ground at z=0) ----------
A, B, H, C = P["A"], P["B"], P["H"], P["C"]

def dome(name, loc, a, b, h, lip, mat, seg=128):
    """One soft dome: an ellipsoid whose lower half is pulled in, so the edge is a rounded lip, not a seam."""
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=(0, 0, 0), segments=seg, ring_count=seg // 2)
    o = bpy.context.object; o.name = name
    for v in o.data.vertices:
        x, y, z = v.co
        if z < 0:
            z *= lip
        v.co = (x * a, y * b, z * h)
    o.location = loc
    bpy.ops.object.shade_smooth()
    o.data.materials.append(mat)
    return o

shell = dome("carapace", (0, 0, C), A, B, H, P["lip"], M_SHELL)

def on_shell(x, y, lift):
    u = 1 - (x / A) ** 2 - (y / B) ** 2
    z = C + H * math.sqrt(max(u, 0.0))
    n = Vector((x / A ** 2, y / B ** 2, (z - C) / H ** 2)).normalized()
    return Vector((x, y, z)) + n * lift, n

if P["plates"] == "faint":
    # A barely-there suggestion of three central plates: soft, shallow grooves painted by a texture (no geometry, so no
    # hard edge), a few percent darker and very slightly sunk, fading out toward the sides of the dome.
    nt = M_SHELL.node_tree; N = nt.nodes; L = nt.links
    bsdf = N["Principled BSDF"]
    tc = N.new("ShaderNodeTexCoord"); sep = N.new("ShaderNodeSeparateXYZ"); L.new(tc.outputs["Object"], sep.inputs[0])
    def op(kind, a_, b_=None, clamp=False):
        n = N.new("ShaderNodeMath"); n.operation = kind; n.use_clamp = clamp
        for i, v in enumerate((a_, b_)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L.new(v, n.inputs[i])
        return n.outputs[0]
    def band(v, w=0.075):
        m = N.new("ShaderNodeMapRange"); m.interpolation_type = "SMOOTHSTEP"
        L.new(op("ABSOLUTE", v), m.inputs["Value"])
        m.inputs["From Min"].default_value = 0.0; m.inputs["From Max"].default_value = w
        m.inputs["To Min"].default_value = 1.0; m.inputs["To Max"].default_value = 0.0
        return m.outputs["Result"]
    def inside(v, edge):   # 1 where |v| < edge, soft
        m = N.new("ShaderNodeMapRange"); m.interpolation_type = "SMOOTHSTEP"
        L.new(op("ABSOLUTE", v), m.inputs["Value"])
        m.inputs["From Min"].default_value = edge - 0.04; m.inputs["From Max"].default_value = edge + 0.04
        m.inputs["To Min"].default_value = 1.0; m.inputs["To Max"].default_value = 0.0
        return m.outputs["Result"]
    X, Y = sep.outputs["X"], sep.outputs["Y"]
    y2 = op("POWER", Y, 2.0)
    # two soft arcs across the spine (between the three central plates) and two lines along it (central vs lateral)
    cross = op("MAXIMUM", band(op("SUBTRACT", op("SUBTRACT", X, 0.24), op("MULTIPLY", y2, -0.5))),
                          band(op("SUBTRACT", op("ADD", X, 0.22), op("MULTIPLY", y2, -0.5))))
    cross = op("MULTIPLY", cross, inside(Y, 0.3))
    along = op("MULTIPLY", band(op("SUBTRACT", op("ABSOLUTE", Y), op("ADD", 0.3, op("MULTIPLY", op("POWER", X, 2.0), -0.12)))),
               inside(X, 0.62))
    groove = op("MAXIMUM", cross, along)
    top = N.new("ShaderNodeMapRange"); top.interpolation_type = "SMOOTHSTEP"
    L.new(sep.outputs["Z"], top.inputs["Value"])
    top.inputs["From Min"].default_value = H * 0.45; top.inputs["From Max"].default_value = H * 0.85
    g = op("MULTIPLY", groove, top.outputs["Result"])
    mix = N.new("ShaderNodeMix"); mix.data_type = "RGBA"
    L.new(g, mix.inputs["Factor"]); mix.inputs[6].default_value = lin(T["shell"])
    c = lin(T["shell"]); mix.inputs[7].default_value = (c[0] * 0.89, c[1] * 0.89, c[2] * 0.89, 1)
    L.new(mix.outputs[2], bsdf.inputs["Base Color"])
    bump = N.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.25; bump.inputs["Distance"].default_value = 0.01
    L.new(op("MULTIPLY", g, -1.0), bump.inputs["Height"]); L.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

# Skin: one metaball, so head, neck, flippers and tail melt into one soft body under the shell (no seams).
mb = bpy.data.metaballs.new("skin")
mb.resolution = 0.025; mb.render_resolution = 0.018; mb.threshold = 0.6
skin = bpy.data.objects.new("skin", mb); sc.collection.objects.link(skin)
mb.materials.append(M_SKIN)

def ball(co, size, rot=(0, 0, 0), stiff=2.0):
    e = mb.elements.new(type="ELLIPSOID")
    e.co = co; e.radius = 1.0; e.stiffness = stiff
    e.size_x, e.size_y, e.size_z = size
    e.rotation = Euler([math.radians(a) for a in rot], "XYZ").to_quaternion()
    return e

# belly: keeps the body off the ground under the shell
ball((0.0, 0.0, 0.17), (0.78, 0.62, 0.13), stiff=2.5)
hr, nk = P["head"], P["neck"]
if P["pose"] == "tuck":
    head_c = Vector((nk, 0.0, hr * 0.92))                   # chin resting on the ground, a sleepy settle
    ball((nk * 0.72, 0.0, 0.17), (0.26, 0.2, 0.15), stiff=2.0)
else:
    head_c = Vector((nk, 0.0, 0.31 if P["pose"] == "rest" else 0.34))
    ball((nk * 0.74, 0.0, 0.25), (0.26, 0.19, 0.16), stiff=2.0)
# Head: a small round ball, slightly longer than tall; the neck blends into it.
ball(tuple(head_c), (hr * 1.12, hr, hr * 0.95), stiff=3.0)

def paddle(name, root, dirv, length, width, thick, side):
    """A soft paddle flipper: a flat ellipsoid, wider toward the rounded tip, curving gently back, tip resting low."""
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=(0, 0, 0), segments=64, ring_count=32)
    o = bpy.context.object; o.name = name
    for v in o.data.vertices:
        x, y, z = v.co
        u = (x + 1) / 2                                   # 0 at the root, 1 at the tip
        wy = 0.62 + 0.38 * math.sin(u * math.pi * 0.62)   # broad in the outer half
        v.co = (x * length / 2, y * width / 2 * wy + side * 0.16 * length * u * u, z * thick / 2 * (1 - 0.35 * u) - 0.05 * u * u)
    ang = math.atan2(dirv.y, dirv.x)
    o.rotation_euler = (0, 0, ang)
    o.location = root + dirv * length * 0.5
    bpy.ops.object.shade_smooth(); o.data.materials.append(M_SKIN)
    return o

fl, fw, fyaw, fx = P["fore"]
for s in (1, -1):
    f = math.radians(fyaw)
    root = Vector((fx, s * B * 0.55, 0.13))
    tip_dir = Vector((-math.sin(f), s * math.cos(f), 0))     # straight out, swept back by fyaw
    paddle(f"fore{s}", root, tip_dir, fl * 1.15, fw, 0.13, s)
    ball(tuple(root), (0.16, 0.12, 0.08), stiff=2.0)          # shoulder, blends the root into the body
    # rear: a small rounded nub
    ball((-0.8, s * 0.56, 0.08), (0.24, 0.14, 0.06), rot=(0, 0, s * 140), stiff=2.2)
ball((-1.02, 0.0, 0.12), (0.12, 0.07, 0.05), stiff=2.0)  # tail stub

bpy.context.view_layer.update()

# ---------- closed eyes: short soft arcs projected onto the head surface ----------
def skin_bvh():
    dg = bpy.context.evaluated_depsgraph_get()
    ev = skin.evaluated_get(dg)
    me = ev.to_mesh()
    verts = [skin.matrix_world @ v.co for v in me.vertices]
    polys = [tuple(p.vertices) for p in me.polygons]
    ev.to_mesh_clear()
    return BVHTree.FromPolygons(verts, polys)

if P["pose"] != "icon":
    bvh = skin_bvh()
    for side in (-1,):
        pts = []
        for i in range(11):
            t = -1 + 2 * i / 10
            yaw = math.radians(side * (44 + 11 * t))         # around the head, toward the front
            lift = hr * (0.30 - 0.07 * (1 - t * t))          # a closed lid: a gentle downward curve
            d = Vector((math.cos(yaw), math.sin(yaw), 0)) * hr * 1.4 + Vector((0, 0, lift))
            start = head_c + d * 2.0
            hit, nrm, _, _ = bvh.ray_cast(start, (head_c + Vector((0, 0, lift)) - start).normalized())
            if hit is None:
                continue
            pts.append(hit + nrm * 0.004)
        cu = bpy.data.curves.new(f"eye{side}", "CURVE"); cu.dimensions = "3D"
        cu.bevel_depth = 0.0105; cu.bevel_resolution = 4; cu.use_fill_caps = True
        sp = cu.splines.new("POLY"); sp.points.add(len(pts) - 1)
        for p, co in zip(sp.points, pts): p.co = (*co, 1)
        o = bpy.data.objects.new(f"eye{side}", cu); sc.collection.objects.link(o)
        o.data.materials.append(M_EYE)

# ---------- floor: shadow catcher ----------
bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
floor = bpy.context.object; floor.is_shadow_catcher = True

# ---------- camera and light ----------
if P["pose"] == "icon":
    cam_az, cam_el, cam_dist, lens, aim = -132, 62, 8.2, 85, Vector((0.12, 0, 0.22))
else:
    cam_az, cam_el, cam_dist, lens, aim = -58, 30, 7.0, 85, Vector((0.1, 0, 0.30))
target = bpy.data.objects.new("target", None); sc.collection.objects.link(target); target.location = aim
az = math.radians(cam_az); el = math.radians(cam_el)
cam_dir = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)))
right = Vector((0, 0, 1)).cross(cam_dir).normalized() * -1
up = cam_dir.cross(right).normalized() * -1

def area(name, screen, toward, dist, energy, size, color):
    v = (right * screen[0] + up * screen[1] + cam_dir * toward).normalized() * dist
    d = bpy.data.lights.new(name, "AREA"); d.energy = energy; d.size = size; d.color = lin(color)[:3]
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = v + aim
    t = o.constraints.new("TRACK_TO"); t.target = target; t.track_axis = "TRACK_NEGATIVE_Z"; t.up_axis = "UP_Y"

# One light for everything: a very large soft key from the upper left (broad gentle highlight, no hot spot), a soft
# fill from the right, a gentle cool rim from behind right, and a soft top light that shapes the contact shadow.
area("key", (-0.9, 1.25), 0.9, 6.0, 400, 7.0, T["key"])
area("fill", (1.0, 0.15), 1.0, 7.0, 90, 7.0, "#FFFFFF")
area("rim", (0.9, 0.7), -1.2, 5.0, T["rim_e"], 4.0, T["rim"])
d = bpy.data.lights.new("top", "AREA"); d.energy = 240; d.size = 5.0
o = bpy.data.objects.new("top", d); sc.collection.objects.link(o); o.location = (0.1, 0, 5)

sc.world = bpy.data.worlds.new("w"); sc.world.use_nodes = True
bg = sc.world.node_tree.nodes["Background"]
bg.inputs[0].default_value = lin(T["world"]); bg.inputs[1].default_value = T["world_s"]

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam)
cam.data.lens = lens
cam.location = cam_dir * cam_dist + aim
tc = cam.constraints.new("TRACK_TO"); tc.target = target; tc.track_axis = "TRACK_NEGATIVE_Z"; tc.up_axis = "UP_Y"
sc.camera = cam

# ---------- render ----------
r = sc.render
r.resolution_x = r.resolution_y = SIZE
r.film_transparent = True
r.image_settings.file_format = "PNG"; r.image_settings.color_mode = "RGBA"; r.image_settings.color_depth = "8"
r.image_settings.compression = 100
sc.view_settings.view_transform = "Standard"; sc.view_settings.look = "None"
r.engine = "CYCLES"
sc.cycles.device = "CPU"; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True
sc.cycles.use_adaptive_sampling = True

import numpy as np
def render_to(path, samples):
    sc.cycles.samples = samples
    r.filepath = path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    return time.time() - t0

SHADOW_MAX = {"light": 0.42, "dark": 0.62, "lowglare": 0.66}[THEME]
os.makedirs(os.path.dirname(OUT), exist_ok=True)
sil_path = os.path.abspath(SIL) if SIL else OUT + ".sil.png"
floor.hide_render = True
ds = render_to(sil_path, 4)
sil = np.array(bpy.data.images.load(sil_path).pixels[:], dtype=np.float32).reshape(-1, 4)[:, 3]
floor.hide_render = False
dt = render_to(OUT, SAMPLES)
# The shadow catcher also records a faint wide darkening from the big soft lights: drop shadow alpha below 6% (no box
# edge on a flat ground) and cap it, so the contact shadow stays soft grey and never pools black.
img = bpy.data.images.load(OUT)
px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
sh = np.clip((px[:, 3] - sil) / np.maximum(1.0 - sil, 1e-4), 0.0, 1.0)
sh = np.clip((sh - 0.06) / 0.94, 0.0, 1.0) * SHADOW_MAX
px[:, 3] = sil + (1.0 - sil) * sh
img.pixels[:] = px.ravel(); img.filepath_raw = OUT; img.file_format = "PNG"; img.save()
if not SIL: os.remove(sil_path)
print("PAWIKAN3_OK", DRAFT, THEME, SIZE, f"render {dt:.1f}s", f"silhouette {ds:.1f}s", os.path.getsize(OUT), "bytes")
