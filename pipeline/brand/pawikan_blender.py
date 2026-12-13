# LANDAS pawikan mascot, round 2 (T050): soft-volume sea turtle, rendered headless in Blender 5.2.
#
# Reproducible build. Run from the app root (Git Bash), never attached to a running Blender:
#   BLENDER_USER_RESOURCES="$PWD/.factory/blender-profile" \
#   "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --factory-startup --python-exit-code 1 \
#     -P pipeline/brand/pawikan_blender.py -- --pose rest --theme light --size 512 --out docs/brand/mascot/drafts-v2/r-rest-light.png
#
# Poses: rest (resting, head low, eyes closed, three-quarter from slightly above, head toward the viewer's right)
#        icon (app-icon heading: seen from above and behind, heading up and to the right; round 1 draft A's angle)
# Themes: light | dark | lowglare (colours from DESIGN.md section 15 tokens; rasters cannot read CSS tokens)
# Output: RGBA PNG on a transparent film. The floor is a Cycles shadow catcher, so the soft contact shadow is
# baked into the alpha and works on any ground colour.
# Anatomy: green turtle (Chelonia mydas) simplified: one long, low carapace with 3 central and 2 lateral plates a
# side (the real 5 + 4 + 4, reduced), a blunt rounded head, long paddle fore-flippers, small rear flippers. No claws,
# no beak, no serrated edges (Aragones et al. 2022; NOAA Fisheries).
import bpy, sys, math, os, time
from mathutils import Vector, Euler

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(name, default):
    return argv[argv.index(name) + 1] if name in argv else default
POSE = arg("--pose", "rest")
THEME = arg("--theme", "light")
SIZE = int(arg("--size", "512"))
OUT = os.path.abspath(arg("--out", "pawikan.png"))
SAMPLES = int(arg("--samples", "64"))

def lin(hexstr):
    h = hexstr.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)

# Per-theme material colours (match DESIGN.md section 15, 2.5D tokens). Skin, carapace base, plates, eye line,
# key tint (warm, luyang-leaning white), rim tint (cool, tayum-leaning), world tint, rim strength.
THEMES = {
    "light":    dict(skin="#40746F", shell="#2A5654", plate="#3A6B66", eye="#1B3433",
                     key="#FFF4E0", rim="#BFE3F2", world="#ECEFE6", rim_e=260, world_s=0.55),
    "dark":     dict(skin="#6FA59B", shell="#4F8A82", plate="#609A91", eye="#0F1C1A",
                     key="#FFF1DA", rim="#7CC7EA", world="#1E2724", rim_e=320, world_s=0.35),
    "lowglare": dict(skin="#5B857E", shell="#466F69", plate="#557F78", eye="#0B1311",
                     key="#F2D9A8", rim="#5A9FC0", world="#171E2E", rim_e=300, world_s=0.25),
}
T = THEMES[THEME]

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def material(name, color, rough=0.55, sss=0.08, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = lin(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Specular IOR Level"].default_value = 0.35
    if "Subsurface Weight" in b.inputs:
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Radius"].default_value = (0.25, 0.35, 0.3)
        b.inputs["Subsurface Scale"].default_value = 0.05
    if coat and "Coat Weight" in b.inputs:
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = 0.35
    # Faint cool rim tint from a Layer Weight (facing) node, added as emission at grazing angles.
    lw = nt.nodes.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.25
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.55; ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
    ramp.color_ramp.elements[1].position = 1.0; ramp.color_ramp.elements[1].color = lin(T["rim"])
    nt.links.new(lw.outputs["Facing"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = 0.18
    return m

M_SKIN = material("skin", T["skin"], rough=0.6, sss=0.12)
M_SHELL = material("shell", T["shell"], rough=0.5, sss=0.05)
M_PLATE = material("plate", T["plate"], rough=0.42, sss=0.05, coat=0.25)
M_EYE = material("eye", T["eye"], rough=0.8, sss=0.0)
M_EYE.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0.0

def blob(name, loc, scale, rot=(0, 0, 0), mat=None, seg=48):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=loc, segments=seg, ring_count=seg // 2)
    o = bpy.context.object; o.name = name
    o.scale = scale; o.rotation_euler = Euler([math.radians(a) for a in rot], "XYZ")
    bpy.ops.object.shade_smooth()
    if mat: o.data.materials.append(mat)
    return o

# ---------- model (turtle heads +X, Z up, ground at z=0) ----------
A, B, H, C = 1.05, 0.80, 0.40, 0.30           # carapace semi-axes and centre height
shell = blob("carapace", (0, 0, C), (A, B, H), mat=M_SHELL, seg=96)
# Marginal rim: a wider, flatter skirt just under the dome so the edge reads as one soft lip.
blob("rim", (-0.02, 0, C - 0.04), (A * 1.04, B * 1.05, 0.14), mat=M_SHELL, seg=96)
# Plastron / belly, keeps the body off the ground without a gap.
blob("belly", (0.02, 0, 0.17), (0.9, 0.66, 0.15), mat=M_SKIN)

def on_shell(x, y, lift=-0.05):
    u = 1 - (x / A) ** 2 - (y / B) ** 2
    z = C + H * math.sqrt(max(u, 0.0))
    n = Vector((x / A ** 2, y / B ** 2, (z - C) / H ** 2)).normalized()
    return Vector((x, y, z)) + n * lift, n

def plate(name, x, y, sx, sy, yaw=0):
    p, n = on_shell(x, y)
    o = blob(name, p, (sx, sy, 0.06), mat=M_PLATE)
    # align local Z with the surface normal, then turn about it
    q = n.to_track_quat("Z", "X")
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = q @ Euler((0, 0, math.radians(yaw))).to_quaternion()
    return o

# three central plates along the spine, two laterals a side
plate("c1", 0.5, 0.0, 0.3, 0.27)
plate("c2", 0.0, 0.0, 0.31, 0.29)
plate("c3", -0.5, 0.0, 0.29, 0.26)
for s in (1, -1):
    plate(f"l1{s}", 0.25, 0.48 * s, 0.33, 0.23, yaw=10 * s)
    plate(f"l2{s}", -0.28, 0.48 * s, 0.33, 0.22, yaw=-10 * s)

# head and neck: resting = lowered and settled; icon = level, a little forward
if POSE == "rest":
    head_loc, neck_loc, head_pitch = (1.36, 0.0, 0.29), (1.0, 0.0, 0.27), 8
else:
    head_loc, neck_loc, head_pitch = (1.40, 0.0, 0.33), (1.02, 0.0, 0.31), 0
blob("neck", neck_loc, (0.36, 0.24, 0.19), rot=(0, head_pitch, 0), mat=M_SKIN)
head = blob("head", head_loc, (0.40, 0.32, 0.29), rot=(0, head_pitch, 0), mat=M_SKIN)

# closed eyes: a short, soft downward-curved arc on each side of the head (sleepy, calm)
def eye(side):
    hx, hy, hz = head_loc
    cu = bpy.data.curves.new(f"eye{side}", "CURVE"); cu.dimensions = "3D"
    cu.bevel_depth = 0.014; cu.bevel_resolution = 4; cu.use_fill_caps = True
    sp = cu.splines.new("POLY"); pts = []
    for i in range(9):
        t = -1 + 2 * i / 8                    # -1..1 along the arc
        ang = math.radians(60 + 14 * t)        # around the head's vertical axis, toward the front
        x = hx + 0.40 * math.cos(ang) * 0.95
        y = side * (0.32 * math.sin(ang) * 0.99)
        z = hz + 0.09 - 0.024 * (1 - t * t)   # gentle downward smile of a closed lid
        pts.append((x + 0.012, y, z))
    sp.points.add(len(pts) - 1)
    for p, co in zip(sp.points, pts): p.co = (*co, 1)
    o = bpy.data.objects.new(f"eye{side}", cu); sc.collection.objects.link(o)
    o.data.materials.append(M_EYE)
eye(1); eye(-1)

# flippers: long paddle fore-flippers swept back and lying on the ground; small rear flippers
for s in (1, -1):
    if POSE == "rest":
        blob(f"fore{s}", (0.4, 0.74 * s, 0.09), (0.62, 0.21, 0.065), rot=(0, 0, -36 * s), mat=M_SKIN)
    else:
        blob(f"fore{s}", (0.48, 0.9 * s, 0.1), (0.64, 0.2, 0.06), rot=(-6 * s, 0, -28 * s), mat=M_SKIN)
    blob(f"rear{s}", (-0.88, 0.5 * s, 0.07), (0.3, 0.14, 0.05), rot=(0, 0, 40 * s), mat=M_SKIN)
blob("tail", (-1.1, 0, 0.14), (0.16, 0.07, 0.05), mat=M_SKIN)

# ---------- floor: shadow catcher ----------
bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
floor = bpy.context.object; floor.is_shadow_catcher = True

# ---------- light ----------
target = bpy.data.objects.new("target", None); sc.collection.objects.link(target); target.location = (0.22, 0, 0.3)
def area(name, loc, energy, size, color):
    d = bpy.data.lights.new(name, "AREA"); d.energy = energy; d.size = size; d.color = lin(color)[:3]
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = loc
    t = o.constraints.new("TRACK_TO"); t.target = target; t.track_axis = "TRACK_NEGATIVE_Z"; t.up_axis = "UP_Y"
    return o

# The camera decides where "upper left" is, so lights are placed relative to the camera azimuth.
if POSE == "rest":
    cam_az, cam_el, cam_dist, lens = -60, 34, 7.9, 85     # front-right three-quarter, slightly above
else:
    cam_az, cam_el, cam_dist, lens = -128, 58, 9.4, 85    # from behind-left above: heading up and right
az = math.radians(cam_az); el = math.radians(cam_el)
cam_dir = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)))
right = Vector((0, 0, 1)).cross(cam_dir).normalized() * -1     # screen-right in world space
up = cam_dir.cross(right).normalized() * -1
def place(screen_x, screen_y, toward, dist):
    v = (right * screen_x + up * screen_y + cam_dir * toward).normalized() * dist
    return tuple(v + Vector((0, 0, 0.3)))
area("key", place(-0.9, 1.3, 0.9, 6), 560, 5.0, T["key"])           # big soft key, upper left
area("fill", place(1.0, 0.2, 1.0, 7), 90, 6.0, "#FFFFFF")            # weak fill from the right
area("rim", place(0.9, 0.7, -1.2, 5), T["rim_e"], 2.5, T["rim"])     # cool rim from behind right
area("top", (0.1, 0, 5), 300, 2.4, "#FFFFFF")                          # soft top light, the contact shadow

sc.world = bpy.data.worlds.new("w"); sc.world.use_nodes = True
bg = sc.world.node_tree.nodes["Background"]
bg.inputs[0].default_value = lin(T["world"]); bg.inputs[1].default_value = T["world_s"]

# ---------- camera ----------
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam)
cam.data.lens = lens
cam.location = tuple(cam_dir * cam_dist + Vector((0.22, 0, 0.3)))
tc = cam.constraints.new("TRACK_TO"); tc.target = target; tc.track_axis = "TRACK_NEGATIVE_Z"; tc.up_axis = "UP_Y"
sc.camera = cam
if POSE == "icon":   # centre the whole figure, not the head
    target.location = (0.1, 0, 0.25)
    cam.location = tuple(cam_dir * cam_dist + Vector((0.1, 0, 0.25)))

# ---------- render ----------
r = sc.render
r.resolution_x = r.resolution_y = SIZE
r.film_transparent = True
r.image_settings.file_format = "PNG"; r.image_settings.color_mode = "RGBA"; r.image_settings.color_depth = "8"
r.image_settings.compression = 100
r.filepath = OUT
sc.view_settings.view_transform = "Standard"; sc.view_settings.look = "None"
r.engine = "CYCLES"
sc.cycles.device = "CPU"; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True
sc.cycles.use_adaptive_sampling = True
t0 = time.time()
bpy.ops.render.render(write_still=True)
# The shadow catcher also records a faint, wide darkening from the big soft lights, which shows as a box edge on a
# flat ground. Drop alpha below 6% and rescale the rest, so only the real contact shadow stays.
import numpy as np
img = bpy.data.images.load(OUT)
px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
px[:, 3] = np.clip((px[:, 3] - 0.06) / 0.94, 0.0, 1.0)
img.pixels[:] = px.ravel()
img.filepath_raw = OUT; img.file_format = "PNG"; img.save()
print("PAWIKAN_OK", POSE, THEME, SIZE, round(time.time() - t0, 1), "s", os.path.getsize(OUT), "bytes")
