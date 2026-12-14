# LANDAS pawikan mascot, round 3: a chubby, matte, sleepy sea turtle, rendered headless in Blender 5.2.
#
# Owner direction (docs/DECISIONS.md, 2026-12-13): the Blender render, simplified into one chunky rounded blob that
# reads from its silhouette alone: a big soft dome shell with no or barely-there plates, a small round head, stubby
# paddle flippers, tiny closed sleepy eyes, a soft matte finish (not a glossy toy), 2.5D volume and a soft shadow.
#
# Reproducible build, rebuilt from scratch every run. From the app root (Git Bash), never attached to a running Blender:
#   BLENDER_USER_RESOURCES="$PWD/data/build/blender-profile" \
#   "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --factory-startup --python-exit-code 1 \
#     -P pipeline/brand/pawikan3_blender.py -- --draft B --theme light --size 512 --out <file.png> [--sil <file.png>]
# Loops (one Blender run renders every frame; the camera, light and floor stay fixed so frames line up):
#     ... -- --draft B --theme light --size 384 --samples 32 --loop breathe --outdir <dir>
# Masks for tracing the 16-24 px drawing (figure only, and shell only):  ... -- --draft D --mask <dir>
# Light live-3D check (glTF binary of the same model):                    ... -- --draft B --glb <file.glb>
# The whole set is driven by pipeline/brand/build-mascot-v3.mjs.
#
# Drafts (round 3 drafts page: A, C as drawn there; B and D carry the rendered mascot pick refinements):
#   A  Bilog    the chunkiest: tall soft dome, smallest head, plain shell
#   B  Pahinga  THE CHARACTER: lower, wider dome, barely-there plate grooves, longer paddles, resting three-quarter
#   C  Tulog    the sleepiest: chin on the ground, flippers folded (its head pose is the "sleeping" loop's, on B)
#   D  Lakad    the app-icon pose: B's body from above and behind, heading up and to the right, wider paddles, no eyes
# Themes: light | dark | lowglare (colours from DESIGN.md tokens; rasters cannot read CSS variables).
# Output: RGBA PNG on a transparent film. The floor is a Cycles shadow catcher, so the soft contact shadow lives in the
# alpha and works on any ground.
# Anatomy: green turtle (Chelonia mydas), simplified past round 2: no claws, no beak, no serrated edge, no scale lines.
import bpy, sys, math, os, time, json
from mathutils import Vector, Euler
from mathutils.bvhtree import BVHTree
import numpy as np

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(name, default):
    return argv[argv.index(name) + 1] if name in argv else default
DRAFT = arg("--draft", "B")
THEME = arg("--theme", "light")
SIZE = int(arg("--size", "512"))
OUT = arg("--out", "")
SIL = arg("--sil", "")
SAMPLES = int(arg("--samples", "64"))
LOOP = arg("--loop", "")
OUTDIR = arg("--outdir", "")
MASK = arg("--mask", "")
GLB = arg("--glb", "")

def lin(hexstr):
    h = hexstr.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)

# Per-theme colours. shell = carapace (the --pawikan family), skin = head and flippers (lighter, so the head reads
# against the shell), eye = closed-eye line, key/rim tints, world, light strengths. Dark was tamed after the drafts
# (it read brighter and more saturated than light): a greyer shell and skin, a weaker key and rim.
THEMES = {
    "light":    dict(shell="#2F5E5C", skin="#5A8C85", eye="#173130", key="#FFF6E6", rim="#CBE6F0",
                     world="#ECEFE6", key_e=400, rim_e=140, world_s=0.42),
    "dark":     dict(shell="#43706A", skin="#688F88", eye="#0E1A19", key="#FFF3DF", rim="#86BFD8",
                     world="#1E2724", key_e=330, rim_e=150, world_s=0.30),
    "lowglare": dict(shell="#436B66", skin="#66908A", eye="#0B1311", key="#F2D9A8", rim="#6AA6C2",
                     world="#171E2E", key_e=400, rim_e=170, world_s=0.28),
}
T = THEMES[THEME]

# Per-draft proportions. A, B, H: dome semi-axes; C: dome centre height; lip: how much the lower half is pulled in;
# head: radius; neck: how far the head sits out; fore: front flipper (length, width, sweep back, x of the root);
# rear: rear flipper size; plates: none | faint; pose: rest | tuck | icon.
DRAFTS = {
    "A": dict(A=0.98, B=0.86, H=0.62, C=0.30, lip=0.30, head=0.28, neck=1.14, fore=(0.62, 0.28, 38, 0.36),
              rear=(0.24, 0.14), plates="none", pose="rest"),
    "B": dict(A=1.04, B=0.90, H=0.50, C=0.28, lip=0.32, head=0.32, neck=1.22, fore=(0.72, 0.30, 36, 0.38),
              rear=(0.24, 0.14), plates="faint", pose="rest"),
    "C": dict(A=0.98, B=0.90, H=0.64, C=0.26, lip=0.28, head=0.29, neck=1.02, fore=(0.50, 0.26, 62, 0.26),
              rear=(0.24, 0.14), plates="none", pose="tuck"),
    "D": dict(A=1.04, B=0.90, H=0.50, C=0.28, lip=0.32, head=0.33, neck=1.02, fore=(0.92, 0.38, 24, 0.42),
              rear=(0.30, 0.18), plates="none", pose="icon"),
}
P = DRAFTS[DRAFT]
A, B, H, C = P["A"], P["B"], P["H"], P["C"]

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def matte(name, color, sss=0.08, sheen=0.15):
    """Soft matte: high roughness, very low specular, a little sheen and subsurface for a felt-like softness."""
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
        b.inputs["Sheen Tint"].default_value = lin(T["rim"])
    return m

M_SHELL = matte("shell", T["shell"], sss=0.04)
M_SKIN = matte("skin", T["skin"], sss=0.10)
M_EYE = matte("eye", T["eye"], sss=0.0, sheen=0.0)

if P["plates"] == "faint":
    # Barely-there plates: soft, shallow grooves painted by a texture (no geometry, so no hard edge): two soft arcs
    # across the spine and two lines along it, 5% darker, very slightly sunk, fading out toward the sides of the dome.
    # Softened after the drafts (at 192 px they read a little as drawn lines).
    nt = M_SHELL.node_tree; N = nt.nodes; L = nt.links
    bsdf = N["Principled BSDF"]
    tc = N.new("ShaderNodeTexCoord"); sep = N.new("ShaderNodeSeparateXYZ"); L.new(tc.outputs["Object"], sep.inputs[0])
    def op(kind, a_, b_=None):
        n = N.new("ShaderNodeMath"); n.operation = kind
        for i, v in enumerate((a_, b_)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L.new(v, n.inputs[i])
        return n.outputs[0]
    def smooth(v, lo, hi, a_, b_):
        m = N.new("ShaderNodeMapRange"); m.interpolation_type = "SMOOTHSTEP"
        L.new(v, m.inputs["Value"])
        m.inputs["From Min"].default_value = lo; m.inputs["From Max"].default_value = hi
        m.inputs["To Min"].default_value = a_; m.inputs["To Max"].default_value = b_
        return m.outputs["Result"]
    band = lambda v: smooth(op("ABSOLUTE", v), 0.0, 0.1, 1.0, 0.0)
    inside = lambda v, e: smooth(op("ABSOLUTE", v), e - 0.05, e + 0.05, 1.0, 0.0)
    X, Y = sep.outputs["X"], sep.outputs["Y"]
    y2 = op("POWER", Y, 2.0)
    cross = op("MAXIMUM", band(op("ADD", op("SUBTRACT", X, 0.24), op("MULTIPLY", y2, 0.5))),
                          band(op("ADD", op("ADD", X, 0.22), op("MULTIPLY", y2, 0.5))))
    cross = op("MULTIPLY", cross, inside(Y, 0.3))
    along = op("MULTIPLY", band(op("SUBTRACT", op("ABSOLUTE", Y), op("ADD", 0.3, op("MULTIPLY", op("POWER", X, 2.0), -0.12)))),
               inside(X, 0.62))
    g = op("MULTIPLY", op("MAXIMUM", cross, along), smooth(sep.outputs["Z"], H * 0.45, H * 0.85, 0.0, 1.0))
    mix = N.new("ShaderNodeMix"); mix.data_type = "RGBA"
    L.new(g, mix.inputs["Factor"]); c = lin(T["shell"])
    mix.inputs[6].default_value = c; mix.inputs[7].default_value = (c[0] * 0.95, c[1] * 0.95, c[2] * 0.95, 1)
    L.new(mix.outputs[2], bsdf.inputs["Base Color"])
    bump = N.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.1; bump.inputs["Distance"].default_value = 0.01
    L.new(op("MULTIPLY", g, -1.0), bump.inputs["Height"]); L.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

TURTLE = bpy.data.collections.new("turtle"); sc.collection.children.link(TURTLE)

def link(o):
    for c in o.users_collection: c.objects.unlink(o)
    TURTLE.objects.link(o)
    return o

def sphere(name, seg=96):
    me = bpy.data.meshes.new(name)
    import bmesh
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=1.0)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    return link(bpy.data.objects.new(name, me))

def clear():
    for o in list(TURTLE.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for pool in (bpy.data.meshes, bpy.data.metaballs, bpy.data.curves):
        for d in list(pool):
            if d.users == 0: pool.remove(d)

# ---------- the turtle, built from a state ----------
# breath: 0..1 (shell rises about 2.5%); nod: head pitch down in degrees; lift: 0..1 (happy lift: head up, body up);
# eye: 0 closed arc .. 1 open dot (awake); tuck: 0..1 (head moves to the chin-down sleeping pose)
REST = dict(breath=0.0, nod=0.0, lift=0.0, eye=0.0, tuck=1.0 if P["pose"] == "tuck" else 0.0)

def build(st):
    clear()
    br, lift = st["breath"], st["lift"]
    rise = 1 + 0.025 * br + 0.03 * lift
    up = 0.012 * br + 0.035 * lift
    # shell: one soft dome, lower half pulled in to a rounded lip
    sh = sphere("carapace", 128)
    for v in sh.data.vertices:
        x, y, z = v.co
        if z < 0: z *= P["lip"]
        v.co = (x * A, y * B, z * H * rise)
    sh.location = (0, 0, C + up * 0.6); sh.data.materials.append(M_SHELL)

    mb = bpy.data.metaballs.new("skin")
    mb.resolution = 0.025; mb.render_resolution = 0.016; mb.threshold = 0.6
    skin = link(bpy.data.objects.new("skin", mb)); mb.materials.append(M_SKIN)
    def ball(co, size, rot=(0, 0, 0), stiff=2.0):
        e = mb.elements.new(type="ELLIPSOID")
        e.co = co; e.radius = 1.0; e.stiffness = stiff
        e.size_x, e.size_y, e.size_z = size
        e.rotation = Euler([math.radians(a) for a in rot], "XYZ").to_quaternion()
    ball((0.0, 0.0, 0.17 + up * 0.3), (0.78, 0.62, 0.13), stiff=2.5)

    hr, nk, tk = P["head"], P["neck"], st["tuck"]
    # head centre: rest pose, blended toward the chin-down tuck; nod and lift pitch it about the neck root
    rest_c = Vector((nk, 0.0, 0.31 if P["pose"] != "icon" else 0.34))
    tuck_c = Vector((nk * 0.9, 0.0, hr * 0.92))
    hc = rest_c.lerp(tuck_c, tk)
    pivot = Vector((0.62, 0.0, 0.24))
    pitch = math.radians(st["nod"] - 14 * lift)              # + is down
    rel = hc - pivot
    hc = pivot + Vector((rel.x * math.cos(pitch) + rel.z * math.sin(pitch), 0.0,
                         -rel.x * math.sin(pitch) + rel.z * math.cos(pitch))) + Vector((0, 0, up))
    neck_c = pivot.lerp(hc, 0.45) + Vector((0, 0, -0.03))
    ball(tuple(neck_c), (0.26, 0.19, 0.16 - 0.01 * tk), stiff=2.0)
    ball(tuple(hc), (hr * 1.12, hr, hr * 0.95), rot=(0, st["nod"] - 14 * lift, 0), stiff=3.0)

    fl, fw, fyaw, fx = P["fore"]
    for s in (1, -1):
        f = math.radians(fyaw)
        root = Vector((fx, s * B * 0.55, 0.13 + up * 0.3))
        d = Vector((-math.sin(f), s * math.cos(f), 0))
        pd = sphere(f"fore{s}", 64)
        length, width = fl * 1.15, fw
        for v in pd.data.vertices:
            x, y, z = v.co
            u = (x + 1) / 2
            wy = 0.62 + 0.38 * math.sin(u * math.pi * 0.62)
            v.co = (x * length / 2, y * width / 2 * wy + s * 0.16 * length * u * u, z * 0.065 * (1 - 0.35 * u) - 0.05 * u * u)
        pd.rotation_euler = (0, 0, math.atan2(d.y, d.x)); pd.location = root + d * length * 0.5
        pd.data.materials.append(M_SKIN)
        ball(tuple(root), (0.16, 0.12, 0.08), stiff=2.0)
        rl, rw = P["rear"]
        ball((-0.8, s * 0.56, 0.08), (rl, rw * 1.0, 0.06), rot=(0, 0, s * 140), stiff=2.2)
    ball((-1.02, 0.0, 0.12), (0.12, 0.07, 0.05), stiff=2.0)

    bpy.context.view_layer.update()
    if P["pose"] == "icon":
        return
    # eye: a short soft closed arc (sleepy), or a tiny dark dot (awake), on the camera-facing side of the head
    dg = bpy.context.evaluated_depsgraph_get(); ev = skin.evaluated_get(dg); me = ev.to_mesh()
    bvh = BVHTree.FromPolygons([skin.matrix_world @ v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
    ev.to_mesh_clear()
    def on_head(yaw_deg, lift_z):
        yaw = math.radians(yaw_deg); pr = pitch
        dvec = Vector((math.cos(yaw), math.sin(yaw), 0)) * hr * 1.4 + Vector((0, 0, lift_z))
        dvec = Vector((dvec.x * math.cos(pr) + dvec.z * math.sin(pr), dvec.y, -dvec.x * math.sin(pr) + dvec.z * math.cos(pr)))
        start = hc + dvec * 2.0
        hit, nrm, _, _ = bvh.ray_cast(start, (hc + dvec * 0.2 - start).normalized())
        return hit, nrm
    e = st["eye"]
    if e <= 0.0:
        pts = []
        for i in range(11):
            t = -1 + 2 * i / 10
            hit, nrm = on_head(-(44 + 11 * t), hr * (0.30 - 0.07 * (1 - t * t)))
            if hit is not None: pts.append(hit + nrm * 0.004)
        cu = bpy.data.curves.new("eye", "CURVE"); cu.dimensions = "3D"
        cu.bevel_depth = 0.0105; cu.bevel_resolution = 4; cu.use_fill_caps = True
        sp = cu.splines.new("POLY"); sp.points.add(len(pts) - 1)
        for p, co in zip(sp.points, pts): p.co = (*co, 1)
        o = link(bpy.data.objects.new("eye", cu)); o.data.materials.append(M_EYE)
    else:
        # awake: a tiny soft dot that squashes into the lid line as it closes (e = 1 open .. near 0 almost shut)
        hit, nrm = on_head(-44, hr * 0.27)
        dot = sphere("eye", 32)
        dot.scale = (0.032, 0.032, 0.042 * max(e, 0.16))
        dot.rotation_mode = "QUATERNION"; dot.rotation_quaternion = nrm.to_track_quat("X", "Z")
        dot.location = hit + nrm * 0.008
        dot.data.materials.append(M_EYE)

# ---------- floor: shadow catcher ----------
fme = bpy.data.meshes.new("floor"); fme.from_pydata([(-20, -20, 0), (20, -20, 0), (20, 20, 0), (-20, 20, 0)], [], [(0, 1, 2, 3)])
floor = bpy.data.objects.new("floor", fme); sc.collection.objects.link(floor); floor.is_shadow_catcher = True

# ---------- camera and light ----------
if P["pose"] == "icon":
    cam_az, cam_el, cam_dist, lens, aim = -132, 62, 7.4, 85, Vector((0.16, 0, 0.22))
else:
    cam_az, cam_el, cam_dist, lens, aim = -58, 30, 7.2, 85, Vector((0.1, 0, 0.30))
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

# One light for everything: a very large soft key from the upper left (broad gentle highlight, no hot spot), a soft
# fill from the right, a gentle cool rim from behind right, and a soft top light that shapes the contact shadow.
area("key", (-0.9, 1.25), 0.9, 6.0, T["key_e"], 7.0, T["key"])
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
r.image_settings.compression = 15
sc.view_settings.view_transform = "Standard"; sc.view_settings.look = "None"
r.engine = "CYCLES"
sc.cycles.device = "CPU"; sc.cycles.use_denoising = True; sc.cycles.use_adaptive_sampling = True
SHADOW_MAX = {"light": 0.42, "dark": 0.62, "lowglare": 0.66}[THEME]

def render_to(path, samples):
    sc.cycles.samples = samples; r.filepath = path
    t0 = time.time(); bpy.ops.render.render(write_still=True); return time.time() - t0

def alpha_of(path):
    return np.array(bpy.data.images.load(path, check_existing=False).pixels[:], dtype=np.float32).reshape(-1, 4)[:, 3]

def still(path, sil_path=""):
    """Render the figure alone (for coverage), then with the shadow catcher; keep the contact shadow soft and capped."""
    path = os.path.abspath(path)
    sp = os.path.abspath(sil_path) if sil_path else path + ".sil.png"
    floor.hide_render = True
    ds = render_to(sp, 4)
    sil = alpha_of(sp)
    floor.hide_render = False
    dt = render_to(path, SAMPLES)
    img = bpy.data.images.load(path, check_existing=False)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
    sh = np.clip((px[:, 3] - sil) / np.maximum(1.0 - sil, 1e-4), 0.0, 1.0)
    sh = np.clip((sh - 0.06) / 0.94, 0.0, 1.0) * SHADOW_MAX
    px[:, 3] = sil + (1.0 - sil) * sh
    img.pixels[:] = px.ravel(); img.filepath_raw = path; img.file_format = "PNG"; img.save()
    bpy.data.images.remove(img)
    if not sil_path: os.remove(sp)
    return dt, ds

def ease(t):  # cosine ease in-out, 0..1..0 over a loop
    return (1 - math.cos(2 * math.pi * t)) / 2

# Loops: frame states. Each is seamless (the last frame leads back into the first) and slow (DESIGN section 8 and 15).
def loop_states(name):
    base = dict(REST)
    if name == "breathe":          # 12 frames over 4 s
        return [dict(base, breath=ease(i / 12)) for i in range(12)]
    if name == "sleep":            # chin down, slower and deeper breath: 12 frames over 5 s (z z z is drawn in CSS)
        return [dict(base, tuck=1.0, breath=1.2 * ease(i / 12)) for i in range(12)]
    if name == "blink":            # awake dot: open, closing, shut, opening (timing per frame is set by the player)
        return [dict(base, eye=e) for e in (1.0, 0.5, 0.0, 0.5)]
    if name == "nod":              # 10 frames, once per event: down 9 degrees and back
        return [dict(base, nod=9 * ease(i / 10) ** 0.8) for i in range(10)]
    if name == "lift":             # the gentle reaction: a small happy lift of head and body, then settle; 12 frames
        return [dict(base, lift=math.sin(math.pi * i / 12) ** 2) for i in range(12)]
    raise SystemExit("unknown loop " + name)

if GLB:
    build(REST)
    # one mesh: convert the metaball, join, decimate lightly; export glTF binary with materials, no textures
    bpy.ops.object.select_all(action="DESELECT")
    for o in TURTLE.objects:
        if o.type in ("MESH", "META", "CURVE"): o.select_set(True)
    bpy.context.view_layer.objects.active = [o for o in TURTLE.objects if o.type == "MESH"][0]
    bpy.ops.object.convert(target="MESH")
    meshes = [o for o in bpy.context.selected_objects if o.type == "MESH"]
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    j = bpy.context.view_layer.objects.active
    tris0 = sum(len(p.vertices) - 2 for p in j.data.polygons)
    dec = j.modifiers.new("dec", "DECIMATE"); dec.ratio = min(1.0, 8000 / max(tris0, 1))
    bpy.ops.object.modifier_apply(modifier="dec")
    tris = sum(len(p.vertices) - 2 for p in j.data.polygons)
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(GLB), export_format="GLB", use_selection=True,
                              export_apply=True, export_normals=True, export_texcoords=False)
    print("PAWIKAN3_GLB", tris0, "->", tris, "triangles", os.path.getsize(os.path.abspath(GLB)), "bytes")
elif MASK:
    os.makedirs(MASK, exist_ok=True)
    build(REST)
    floor.hide_render = True; sc.cycles.samples = 4
    render_to(os.path.abspath(os.path.join(MASK, f"{DRAFT.lower()}-figure.png")), 4)
    for o in TURTLE.objects:
        if o.name != "carapace": o.hide_render = True
    render_to(os.path.abspath(os.path.join(MASK, f"{DRAFT.lower()}-shell.png")), 4)
    print("PAWIKAN3_MASK", DRAFT)
elif LOOP:
    os.makedirs(OUTDIR, exist_ok=True)
    times = []
    for i, st in enumerate(loop_states(LOOP)):
        build(st)
        dt, ds = still(os.path.join(OUTDIR, f"{LOOP}-{THEME}-{i:02d}.png"))
        times.append(dt + ds)
    print("PAWIKAN3_LOOP", DRAFT, LOOP, THEME, SIZE, len(times), "frames", f"{sum(times) / len(times):.1f}s per frame")
else:
    build(REST)
    os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
    dt, ds = still(OUT, SIL)
    print("PAWIKAN3_OK", DRAFT, THEME, SIZE, f"render {dt:.1f}s", f"silhouette {ds:.1f}s", os.path.getsize(os.path.abspath(OUT)), "bytes")
