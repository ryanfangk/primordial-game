"""K-6 from scratch: a dromaeosaur. Lofted anatomy merged by voxel remesh.
STYLE=scaly (default, matches the Paleo-X concept art: wet scaly hide, cyan veins, dorsal quills) or feathered.
Run: python3 tools/blender/k6/build_k6.py OUTDIR   (bpy as a Python module, headless).
Env: SAMPLES, VIEWS (comma list), TAG, VOXEL."""
import bpy, bmesh, math, sys, os, random
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from k6_shapes import catmull, interp, loft, superellipse

OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/k6'
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
V = Vector
STYLE = os.environ.get('STYLE', 'feathered')
SCALY = STYLE == 'scaly'
MUTANT = STYLE == 'mutant'   # feathered, with lab-made deformities

def new_obj(name, bm):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob); return ob

def section_from_keys(keys, e=2.4, keel=0.0):
    def sec(t, a):
        w, hu, hd = interp(keys, t)
        return superellipse(w, hu, hd, e, keel)(a)
    return sec

parts = []
# ---- torso, neck and tail: one loft from the back of the skull to the tail tip ----
bm = bmesh.new()
spine = [(1.16, 0, 1.085), (1.06, 0, 1.03), (0.96, 0, 0.955), (0.86, 0, 0.895), (0.72, 0, 0.855), (0.50, 0, 0.845),
         (0.25, 0, 0.87), (0.05, 0, 0.92), (-0.25, 0, 0.945), (-0.60, 0, 0.945), (-1.00, 0, 0.925), (-1.40, 0, 0.90), (-1.78, 0, 0.88)]
spine.reverse()  # build tail tip first so 'up' stays consistent
keys = [(0, (.006, .006, .006)), (1/12, (.03, .033, .028)), (2/12, (.048, .055, .045)), (3/12, (.07, .08, .07)),
        (4/12, (.10, .11, .10)), (5/12, (.135, .13, .15)), (6/12, (.16, .12, .21)), (7/12, (.165, .12, .25)),
        (8/12, (.14, .11, .19)), (9/12, (.09, .08, .105)), (10/12, (.07, .065, .085)), (11/12, (.06, .06, .068)), (1, (.062, .065, .065))]
loft(bm, catmull(spine, 140), section_from_keys(keys, 2.3), ring=40)
parts.append(new_obj('torso', bm))

# ---- upper skull: path along the mouth line, flat underneath ----
bm = bmesh.new()
skull = [(1.10, 0, 1.078), (1.22, 0, 1.072), (1.34, 0, 1.062), (1.45, 0, 1.05), (1.54, 0, 1.04)]
skull_keys = [(0, (.068, .095, .035)), (0.22, (.074, .10, .028)), (0.42, (.062, .088, .02)), (0.65, (.048, .072, .017)),
              (0.88, (.034, .052, .014)), (1.0, (.014, .022, .009))]
def skull_sec(t, a):
    w, hu, hd = interp(skull_keys, t)
    x, y = superellipse(w, hu, hd, 2.2)(a)
    # a low ridge along the snout top and a slight cheek bulge under the eye
    if y > 0: y *= 1 + 0.08 * math.exp(-(x / (w * .35)) ** 2) * (t > 0.4)
    if y < 0 and t < 0.45: x *= 1.06
    return x, y
loft(bm, catmull(skull, 60), skull_sec, ring=40)
parts.append(new_obj('skull', bm))

# ---- lower jaw, slightly open ----
bm = bmesh.new()
jaw = [(1.12, 0, 1.058), (1.26, 0, 1.04), (1.40, 0, 1.024), (1.515, 0, 1.012)]
jaw_keys = [(0, (.062, .012, .06)), (0.3, (.054, .01, .046)), (0.7, (.036, .008, .03)), (1.0, (.013, .005, .013))]
loft(bm, catmull(jaw, 50), section_from_keys(jaw_keys, 2.2), ring=32)
parts.append(new_obj('jaw', bm))

# ---- brow ridges and jaw muscle ----
for s in (1, -1):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1)
    bmesh.ops.transform(bm, matrix=Matrix.Translation((1.30, .047 * s, 1.138)) @ Matrix.Rotation(.12 * s, 4, 'Z') @ Matrix.Diagonal(((.05, .021, .016) if SCALY else (.042, .015, .009)) + (1,)), verts=bm.verts)
    parts.append(new_obj('brow', bm))
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, segments=20, radius=.0145)
    ring = list(bm.verts)
    geom = bmesh.ops.extrude_edge_only(bm, edges=bm.edges)['geom']
    bmesh.ops.scale(bm, vec=(1.35, 1.35, 1), verts=[g for g in geom if isinstance(g, bmesh.types.BMVert)])
    bmesh.ops.transform(bm, matrix=Matrix.Translation((1.311, .053 * s, 1.118)) @ Matrix.Rotation(-math.pi / 2 * s, 4, 'X'), verts=bm.verts)
    o = new_obj('lid', bm); sol = o.modifiers.new('sol', 'SOLIDIFY'); sol.thickness = .006
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='sol'); parts.append(o)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1)
    bmesh.ops.transform(bm, matrix=Matrix.Translation((1.17, .055 * s, 1.07)) @ Matrix.Diagonal((.05, .03, .04, 1)), verts=bm.verts)
    parts.append(new_obj('cheek', bm))

def tube(name, pts, rkeys, n=40, ring=20, up=V((0, 0, 1))):
    bm = bmesh.new()
    def sec(t, a):
        r = interp(rkeys, t)
        if isinstance(r, tuple): w, h = r
        else: w = h = r
        return math.cos(a) * w, math.sin(a) * h
    loft(bm, catmull(pts, n), sec, ring=ring, up_hint=up)
    parts.append(new_obj(name, bm))

TH = 1.2 if SCALY else (1.1 if MUTANT else 1.0)
_F = ((0.82, .185, .50), (0.845, .205, .518), (0.80, .222, .54))
# the mutant's right hand grew long: fingers reach further from the wrist
FINGERS = {1: _F, -1: tuple((0.71 + (fx - .71) * 1.45, .2 + (fy - .2) * 1.3, .565 + (fz - .565) * 1.45) for fx, fy, fz in _F) if MUTANT else _F}
TL = 1.22 if SCALY else (1.15 if MUTANT else 1.0)
for s in (1, -1):
    # leg: muscular thigh, knee forward, calf, long metatarsus, toes
    tube('leg', [(0.10, .07 * s, .84), (0.07, .12 * s, .76), (0.21, .165 * s, .57), (0.12, .165 * s, .40), (0.0, .16 * s, .22), (0.06, .16 * s, .055)],
         [(0, (.12 * TH, .15 * TH)), (0.16, (.13 * TH, .16 * TH)), (0.3, (.085 * TH, .10 * TH)), (0.4, (.055 * TL, .06 * TL)), (0.5, (.06 * TL, .07 * TL)), (0.62, (.04 * TL, .045 * TL)), (0.72, (.028 * TL, .03 * TL)), (0.88, (.026, .028)), (1, (.03, .03))], n=70, ring=24, up=V((0, 1, 0)))
    tube('toe3', [(0.06, .16 * s, .055), (0.15, .165 * s, .035), (0.24, .17 * s, .022)], [(0, .03), (0.5, .02), (1, .014)], up=V((0, 1, 0)))
    tube('toe4', [(0.06, .17 * s, .055), (0.13, .2 * s, .032), (0.20, .215 * s, .02)], [(0, .026), (0.5, .018), (1, .012)], up=V((0, 1, 0)))
    tube('toe2', [(0.05, .14 * s, .06), (0.095, .125 * s, .085), (0.125, .12 * s, .1)], [(0, .026), (0.6, .02), (1, .017)], up=V((0, 1, 0)))
    tube('toe1', [(0.0, .15 * s, .1), (-0.03, .15 * s, .075)], [(0, .012), (1, .009)], n=10, ring=12, up=V((0, 1, 0)))
    # arm: folded wing-arm with three long fingers
    tube('arm', [(0.68, .09 * s, .82), (0.64, .14 * s, .77), (0.54, .185 * s, .645), (0.63, .2 * s, .585), (0.71, .2 * s, .565)],
         [(0, (.06, .07)), (0.2, (.05, .055)), (0.45, (.034, .036)), (0.7, (.03, .028)), (1, (.024, .02))], n=50, ring=18, up=V((0, 1, 0)))
    for fx, fy, fz in FINGERS[s]:
        tube('finger', [(0.71, .2 * s, .565), ((0.71 + fx) / 2, ((0.2 + fy) / 2) * s, (0.565 + fz) / 2 + .01), (fx, fy * s, fz)], [(0, .014), (1, .009)], n=14, ring=10, up=V((0, 1, 0)))

if SCALY:
    # big thigh muscle blending the leg into the hip
    for s in (1, -1):
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=14, radius=1)
        bmesh.ops.transform(bm, matrix=Matrix.Translation((0.11, .105 * s, .74)) @ Matrix.Rotation(-.35, 4, 'Y') @ Matrix.Diagonal((.17, .085, .15, 1)), verts=bm.verts)
        parts.append(new_obj('thighmuscle', bm))

# ---- merge everything into one organic surface ----
for o in parts: o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
body = bpy.context.object; body.name = 'K6Body'
rm = body.modifiers.new('remesh', 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = float(os.environ.get('VOXEL', 0.006)); rm.adaptivity = 0
bpy.ops.object.modifier_apply(modifier='remesh')
sm = body.modifiers.new('smooth', 'SMOOTH'); sm.factor = 0.7; sm.iterations = 8
bpy.ops.object.modifier_apply(modifier='smooth')
bpy.ops.object.shade_smooth()
print('body faces', len(body.data.polygons))

# ---- eyes, teeth, claws: kept as separate pieces ----
def mat(name, color, rough=0.5, spec=0.5, emit=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough
    return m
M_EYE = mat('eye', (0.22, 0.10, 0.015), 0.04)
if SCALY:
    _b = M_EYE.node_tree.nodes['Principled BSDF']
    _b.inputs['Base Color'].default_value = (0.42, 0.62, 0.58, 1)
    _b.inputs['Emission Color'].default_value = (0.45, 0.95, 0.9, 1); _b.inputs['Emission Strength'].default_value = 0.6
M_EYE.node_tree.nodes['Principled BSDF'].inputs['Coat Weight'].default_value = 1.0
if not SCALY:   # red glowing eyes on the feathered build (Ryan, Dec 16)
    _b = M_EYE.node_tree.nodes['Principled BSDF']
    _b.inputs['Base Color'].default_value = (0.35, 0.01, 0.005, 1)
    _b.inputs['Emission Color'].default_value = (1.0, 0.04, 0.01, 1); _b.inputs['Emission Strength'].default_value = 2.5
M_TOOTH = mat('tooth', (0.62, 0.55, 0.40), 0.35)
M_CLAW = mat('claw', (0.08, 0.07, 0.06), 0.3)
M_MOUTH = mat('mouth', (0.045, 0.012, 0.01), 0.45)

extras = []
def piece(name, bm, m):
    o = new_obj(name, bm); o.data.materials.append(m); extras.append(o); return o
for s in (1, -1):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=.0125)
    bmesh.ops.translate(bm, vec=(1.31, .051 * s, 1.118), verts=bm.verts)
    o = piece('eye', bm, M_EYE)

def cone_curved(base, direction, length, r0, bend_axis, bend, seg=8, ring=10):
    """A curved cone (tooth or claw): bends by `bend` radians around bend_axis over its length."""
    bm = bmesh.new(); d = V(direction).normalized(); ax = V(bend_axis).normalized()
    pts = []; p = V(base); step = length / seg
    for i in range(seg + 1):
        pts.append(p.copy())
        d = Matrix.Rotation(bend / seg, 3, ax) @ d; p = p + d * step
    def sec(t, a):
        r = r0 * (1 - t) ** 0.9 + 0.0004
        return math.cos(a) * r, math.sin(a) * r * 1.4
    loft(bm, pts, sec, ring=ring, up_hint=ax)
    return bm

random.seed(6)
for s in (1, -1):
    # upper teeth along the mouth line, pointing down and slightly back
    for i in range(15):
        t = i / 14; x = 1.17 + t * 0.35
        w = interp(skull_keys, (x - 1.10) / 0.44)[0] * 0.84
        z = 1.078 - (x - 1.10) * 0.085 - interp(skull_keys, (x - 1.10) / 0.44)[2] * 0.7
        L = .016 * (1 - abs(t - 0.45) * 0.9) + random.uniform(-.003, .003)
        piece('tooth', cone_curved((x, w * s, z + .004), (-.25, 0, -1), L, .0045, (0, 1, 0), 0.45 * s / s), M_TOOTH)
    for i in range(12):
        t = i / 11; x = 1.2 + t * 0.29
        w = interp(jaw_keys, (x - 1.12) / 0.395)[0] * 0.8
        z = 1.058 - (x - 1.12) * 0.117 + .004
        L = .011 * (1 - abs(t - 0.5) * 0.8) + random.uniform(-.002, .002)
        piece('tooth', cone_curved((x, w * s, z - .004), (.15, 0, 1), L, .0038, (0, 1, 0), -0.3), M_TOOTH)
    # foot claws, with the big sickle claw on the second toe
    piece('claw', cone_curved((0.24, .17 * s, .022), (1, 0, -.3), .045, .009, (0, 1, 0), 1.2), M_CLAW)
    piece('claw', cone_curved((0.20, .215 * s, .02), (1, .2 * s, -.3), .035, .008, (0, 1, 0), 1.1), M_CLAW)
    piece('claw', cone_curved((0.125, .12 * s, .1), (1, 0, .6), .11, .011, (0, 1, 0), 2.4), M_CLAW)
    piece('claw', cone_curved((-0.03, .15 * s, .075), (-.5, 0, -1), .02, .006, (0, 1, 0), -.9), M_CLAW)
    # hand claws
    big = 1.8 if (MUTANT and s < 0) else 1.0
    for fx, fy, fz in FINGERS[s]:
        piece('claw', cone_curved((fx, fy * s, fz), (.5, 0, -1), .05 * big, .007 * big ** .6, (0, 1, 0), 1.6), M_CLAW)

# ---- skin material: dark mottled hide, fine scales, larger scutes on snout and feet ----
skin = bpy.data.materials.new('K6Skin'); skin.use_nodes = True
nt = skin.node_tree; N = nt.nodes; L = nt.links
def sock(coll, ident): return next(s for s in coll if s.identifier == ident)
def mixc(a, b2, fac, mode='MIX'):
    m = N.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.blend_type = mode
    if isinstance(fac, float): sock(m.inputs, 'Factor_Float').default_value = fac
    else: L.new(fac, sock(m.inputs, 'Factor_Float'))
    for ident, v in (('A_Color', a), ('B_Color', b2)):
        if isinstance(v, tuple): sock(m.inputs, ident).default_value = v
        else: L.new(v, sock(m.inputs, ident))
    return sock(m.outputs, 'Result_Color')
b = N['Principled BSDF']; b.inputs['Roughness'].default_value = 0.55
b.inputs['Specular IOR Level'].default_value = 0.4
tc = N.new('ShaderNodeTexCoord').outputs['Object']
geo = N.new('ShaderNodeNewGeometry')
sepn = N.new('ShaderNodeSeparateXYZ'); L.new(geo.outputs['Normal'], sepn.inputs[0])
under = N.new('ShaderNodeMapRange'); L.new(sepn.outputs['Z'], under.inputs['Value'])
under.inputs['From Min'].default_value = 0.1; under.inputs['From Max'].default_value = -0.6
mott = N.new('ShaderNodeTexNoise'); mott.inputs['Scale'].default_value = 9; mott.inputs['Detail'].default_value = 6; L.new(tc, mott.inputs['Vector'])
mr = N.new('ShaderNodeMapRange'); L.new(mott.outputs['Fac'], mr.inputs['Value']); mr.inputs['From Min'].default_value = 0.42; mr.inputs['From Max'].default_value = 0.62
dark, mid, pale = (0.05, 0.042, 0.034, 1), (0.14, 0.115, 0.09, 1), (0.36, 0.31, 0.25, 1)
if SCALY:
    dark, mid, pale = (0.03, 0.033, 0.026, 1), (0.12, 0.10, 0.065, 1), (0.30, 0.25, 0.17, 1)
    b.inputs['Roughness'].default_value = 0.34; b.inputs['Coat Weight'].default_value = 0.35; b.inputs['Coat Roughness'].default_value = 0.22
top = mixc(dark, mid, mr.outputs['Result'])
col = mixc(top, pale, under.outputs['Result'])
sepo = N.new('ShaderNodeSeparateXYZ'); L.new(tc, sepo.inputs[0])
if SCALY:
    # dark transverse bands across the back and tail, broken up by noise
    band = N.new('ShaderNodeTexWave'); band.wave_type = 'BANDS'; band.bands_direction = 'X'
    band.inputs['Scale'].default_value = 2.6; band.inputs['Distortion'].default_value = 9; band.inputs['Detail Scale'].default_value = 2
    L.new(tc, band.inputs['Vector'])
    bm_ = N.new('ShaderNodeMapRange'); L.new(band.outputs['Fac'], bm_.inputs['Value']); bm_.inputs['From Min'].default_value = 0.55; bm_.inputs['From Max'].default_value = 0.8
    topm = N.new('ShaderNodeMath'); topm.operation = 'MULTIPLY'; L.new(bm_.outputs['Result'], topm.inputs[0])
    inv = N.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1; L.new(under.outputs['Result'], inv.inputs[1])
    L.new(inv.outputs[0], topm.inputs[1])
    hx = N.new('ShaderNodeMapRange'); L.new(sepo.outputs['X'], hx.inputs['Value']); hx.inputs['From Min'].default_value = 1.02; hx.inputs['From Max'].default_value = 0.9
    topm2 = N.new('ShaderNodeMath'); topm2.operation = 'MULTIPLY'; L.new(topm.outputs[0], topm2.inputs[0]); L.new(hx.outputs['Result'], topm2.inputs[1])
    topm3 = N.new('ShaderNodeMath'); topm3.operation = 'MULTIPLY'; L.new(topm2.outputs[0], topm3.inputs[0]); topm3.inputs[1].default_value = 0.6
    col = mixc(col, (0.015, 0.016, 0.013, 1), topm3.outputs[0])
    # each scale a slightly different shade, so the hide reads as scales and not rubber
    cell = N.new('ShaderNodeTexVoronoi'); cell.inputs['Scale'].default_value = 110; L.new(tc, cell.inputs['Vector'])
    cv = N.new('ShaderNodeMapRange'); L.new(cell.outputs['Distance'], cv.inputs['Value'])
    col = mixc(col, mixc(col, (0.0, 0.0, 0.0, 1), 0.5), cell.outputs['Color'])
fine = N.new('ShaderNodeTexVoronoi'); fine.feature = 'DISTANCE_TO_EDGE'; fine.inputs['Scale'].default_value = 300; L.new(tc, fine.inputs['Vector'])
big = N.new('ShaderNodeTexVoronoi'); big.feature = 'DISTANCE_TO_EDGE'; big.inputs['Scale'].default_value = 110; L.new(tc, big.inputs['Vector'])
# scale gaps darker in the color too
gap = N.new('ShaderNodeMapRange'); L.new(fine.outputs['Distance'], gap.inputs['Value']); gap.inputs['From Max'].default_value = 0.06
col = mixc(mixc(col, (0.0, 0.0, 0.0, 1), 0.55, 'MIX'), col, gap.outputs['Result'])
L.new(col, b.inputs['Base Color'])
h = N.new('ShaderNodeMath'); h.operation = 'ADD'; L.new(fine.outputs['Distance'], h.inputs[0]); L.new(big.outputs['Distance'], h.inputs[1])
wr = N.new('ShaderNodeTexWave'); wr.inputs['Scale'].default_value = 60; wr.inputs['Distortion'].default_value = 12; L.new(tc, wr.inputs['Vector'])
h2 = N.new('ShaderNodeMath'); h2.operation = 'MULTIPLY_ADD'; L.new(wr.outputs['Fac'], h2.inputs[0]); h2.inputs[1].default_value = 0.25; L.new(h.outputs[0], h2.inputs[2])
bump = N.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.9 if SCALY else 0.6; bump.inputs['Distance'].default_value = 0.003
L.new(h2.outputs[0], bump.inputs['Height']); L.new(bump.outputs['Normal'], b.inputs['Normal'])
if SCALY:
    # glowing cyan veins: a warped cell-edge network, only on the neck, shoulders and front flank
    warp = N.new('ShaderNodeTexNoise'); warp.inputs['Scale'].default_value = 5; warp.inputs['Detail'].default_value = 3; L.new(tc, warp.inputs['Vector'])
    wv = N.new('ShaderNodeVectorMath'); wv.operation = 'MULTIPLY_ADD'; L.new(warp.outputs['Color'], wv.inputs[0])
    wv.inputs[1].default_value = (0.12, 0.12, 0.12); L.new(tc, wv.inputs[2])
    def veins(scale, width):
        vo = N.new('ShaderNodeTexVoronoi'); vo.feature = 'DISTANCE_TO_EDGE'; vo.inputs['Scale'].default_value = scale
        L.new(wv.outputs['Vector'], vo.inputs['Vector'])
        r = N.new('ShaderNodeMapRange'); L.new(vo.outputs['Distance'], r.inputs['Value'])
        r.inputs['From Min'].default_value = 0.0; r.inputs['From Max'].default_value = width
        r.inputs['To Min'].default_value = 1.0; r.inputs['To Max'].default_value = 0.0
        return r.outputs['Result']
    vmax = N.new('ShaderNodeMath'); vmax.operation = 'MAXIMUM'; L.new(veins(3.2, 0.0055), vmax.inputs[0])
    v2 = N.new('ShaderNodeMath'); v2.operation = 'MULTIPLY'; L.new(veins(8, 0.006), v2.inputs[0]); v2.inputs[1].default_value = 0.5
    L.new(v2.outputs[0], vmax.inputs[1])
    def band_x(a, b2):
        r = N.new('ShaderNodeMapRange'); L.new(sepo.outputs['X'], r.inputs['Value'])
        r.inputs['From Min'].default_value = a; r.inputs['From Max'].default_value = b2; return r.outputs['Result']
    m0 = N.new('ShaderNodeMath'); m0.operation = 'MULTIPLY'; L.new(band_x(0.35, 0.7), m0.inputs[0]); L.new(band_x(1.18, 1.0), m0.inputs[1])
    m1 = N.new('ShaderNodeMath'); m1.operation = 'MULTIPLY'; L.new(m0.outputs[0], m1.inputs[0]); L.new(inv.outputs[0], m1.inputs[1])
    breakup = N.new('ShaderNodeTexNoise'); breakup.inputs['Scale'].default_value = 3; L.new(tc, breakup.inputs['Vector'])
    bk = N.new('ShaderNodeMapRange'); L.new(breakup.outputs['Fac'], bk.inputs['Value']); bk.inputs['From Min'].default_value = 0.5; bk.inputs['From Max'].default_value = 0.6
    m2 = N.new('ShaderNodeMath'); m2.operation = 'MULTIPLY'; L.new(m1.outputs[0], m2.inputs[0]); L.new(bk.outputs['Result'], m2.inputs[1])
    m3 = N.new('ShaderNodeMath'); m3.operation = 'MULTIPLY'; L.new(m2.outputs[0], m3.inputs[0]); L.new(vmax.outputs[0], m3.inputs[1])
    strength = N.new('ShaderNodeMath'); strength.operation = 'MULTIPLY'; L.new(m3.outputs[0], strength.inputs[0])
    strength.inputs[1].default_value = float(os.environ.get('VEIN', 3.5))
    b.inputs['Emission Color'].default_value = (0.3, 0.92, 1.0, 1)
    L.new(strength.outputs[0], b.inputs['Emission Strength'])
body.data.materials.append(skin)

# ---- dorsal quills (scaly build): two rows from the back of the skull down the neck to mid-back ----
if SCALY:
    M_QUILL = mat('quill', (0.06, 0.055, 0.045), 0.35)
    dg = bpy.context.evaluated_depsgraph_get()
    def top_z(x, y):
        hit, loc, nrm, _ = body.ray_cast(V((x, y, 2.0)), V((0, 0, -1)))
        return (loc, nrm) if hit else (None, None)
    random.seed(11)
    x = 1.2
    while x > -0.45:
        f = 1.0 - min(1.0, max(0.0, (1.05 - x) / 1.5))   # longest at the head and shoulders
        L_ = (.016 + .034 * f ** 1.5) * random.uniform(.6, 1.2)
        for s in (1, -1):
            if random.random() < 0.3: continue
            loc, nrm = top_z(x, .012 * s)
            if loc is None: continue
            d = V((-1.0, .25 * s, 1.1 - .5 * (1 - f))).normalized()
            piece('quill', cone_curved(loc - nrm * .004, d, L_, .0032 + .002 * f, (0, s, 0), -0.5), M_QUILL)
        x -= .022 + .02 * (1 - f)
    # a crest of fine quills fanning back from behind the eyes
    for i in range(9):
        s = 1 if i % 2 else -1; x = 1.13 + random.uniform(0, .1); yy = random.uniform(.02, .055) * s
        loc, nrm = top_z(x, yy)
        if loc is None: continue
        piece('quill', cone_curved(loc - nrm * .003, V((-1, .5 * s, .55)).normalized(), random.uniform(.018, .034), .002, (0, s, 0), -0.4), M_QUILL)

# ---- pupils and mouth interior ----
M_PUPIL = mat('pupil', (0.01, 0.01, 0.01), 0.05)
for s in (1, -1):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1)
    bmesh.ops.transform(bm, matrix=Matrix.Translation((1.312, .0635 * s, 1.119)) @ Matrix.Diagonal((.0028, .0012, .0085, 1)), verts=bm.verts)
    piece('pupil', bm, M_PUPIL)
bm = bmesh.new()
mouth = [(1.14, 0, 1.06), (1.28, 0, 1.047), (1.42, 0, 1.037), (1.49, 0, 1.031)]
loft(bm, catmull(mouth, 30), section_from_keys([(0, (.055, .016, .016)), (0.6, (.04, .013, .012)), (1, (.016, .008, .008))]), ring=16)
piece('mouth', bm, M_MOUTH)

for s in (1, -1):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1)
    bmesh.ops.transform(bm, matrix=Matrix.Translation((1.505, .021 * s, 1.078)) @ Matrix.Diagonal((.009, .004, .004, 1)), verts=bm.verts)
    piece('nostril', bm, M_PUPIL)

# ---- mutant build: raw patches, bone growths, surgical staples, crooked extra teeth, a lab tag ----
if MUTANT:
    import k6_feathers
    PATCHES = [((1.00, .065, .975), .075), ((0.30, -.15, .80), .11), ((0.12, .175, .62), .07),
               ((-0.70, .03, .975), .085), ((0.55, 0.0, .935), .07), ((0.86, -.07, .92), .05)]
    k6_feathers.PATCHES[:] = PATCHES
    # raw-flesh mask on the body as a color attribute the skin shader reads
    raw = body.data.color_attributes.new('raw', 'FLOAT_COLOR', 'POINT')
    for i, v in enumerate(body.data.vertices):
        r = 0.0
        for c, rad in PATCHES:
            d = (v.co - V(c)).length / rad
            if d < 1: r = max(r, (1 - d) ** 0.6)
        raw.data[i].color = (r, r, r, 1)
    att = N.new('ShaderNodeAttribute'); att.attribute_name = 'raw'
    edge = N.new('ShaderNodeTexNoise'); edge.inputs['Scale'].default_value = 11; edge.inputs['Detail'].default_value = 8; edge.inputs['Roughness'].default_value = 0.7; L.new(tc, edge.inputs['Vector'])
    ragged = N.new('ShaderNodeMath'); ragged.operation = 'MULTIPLY_ADD'; L.new(edge.outputs['Fac'], ragged.inputs[0]); ragged.inputs[1].default_value = 1.1; L.new(att.outputs['Fac'], ragged.inputs[2])
    rawc = N.new('ShaderNodeMapRange'); L.new(ragged.outputs[0], rawc.inputs['Value']); rawc.inputs['From Min'].default_value = 0.85; rawc.inputs['From Max'].default_value = 0.95
    blot = N.new('ShaderNodeTexNoise'); blot.inputs['Scale'].default_value = 60; blot.inputs['Detail'].default_value = 10; L.new(tc, blot.inputs['Vector'])
    streak = N.new('ShaderNodeTexWave'); streak.inputs['Scale'].default_value = 35; streak.inputs['Distortion'].default_value = 14; L.new(tc, streak.inputs['Vector'])
    sk = N.new('ShaderNodeMapRange'); L.new(streak.outputs['Fac'], sk.inputs['Value']); sk.inputs['From Min'].default_value = 0.85; sk.inputs['From Max'].default_value = 1.0
    flesh = mixc(mixc((0.11, 0.026, 0.022, 1), (0.04, 0.009, 0.009, 1), blot.outputs['Fac']), (0.30, 0.22, 0.18, 1), sk.outputs['Result'])
    base_link = b.inputs['Base Color'].links[0]; old = base_link.from_socket; L.remove(base_link)
    L.new(mixc(old, flesh, rawc.outputs['Result']), b.inputs['Base Color'])
    rough = N.new('ShaderNodeMapRange'); L.new(rawc.outputs['Result'], rough.inputs['Value']); rough.inputs['To Min'].default_value = 0.55; rough.inputs['To Max'].default_value = 0.22
    L.new(rough.outputs['Result'], b.inputs['Roughness'])
    def surface(x, y, from_dir=V((0, 0, 1))):
        hit, loc, nrm, _ = body.ray_cast(V((x, y, 0)) + from_dir * 2, -from_dir)
        return (loc, nrm) if hit else (None, None)
    M_BONE = mat('growth', (0.42, 0.36, 0.28), 0.4)
    M_STEEL_EARLY = mat('steel', (0.55, 0.55, 0.57), 0.25); M_STEEL_EARLY.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 1.0
    random.seed(21)
    # bony spurs breaking out of the raw patch on the back and the shoulder
    for cx, cy, n in ((0.55, 0.0, 9), (0.30, -0.12, 6), (-0.70, 0.03, 5)):
        for i in range(n):
            x = cx + random.uniform(-.05, .05); y = cy + random.uniform(-.035, .035)
            loc, nrm = surface(x, y, V((0, -.6 if cy < -.05 else 0, 1)).normalized())
            if loc is None: continue
            d = (nrm + V((random.uniform(-.4, .1), random.uniform(-.3, .3), .3))).normalized()
            piece('growth', cone_curved(loc - nrm * .006, d, random.uniform(.04, .1), random.uniform(.007, .013), V((0, 1, 0)), random.uniform(-.6, .6)), M_BONE)
    # bony knobs over the eyes and along the top of the skull
    for s in (1, -1):
        for i, (x, yy) in enumerate(((1.27, .05), (1.30, .056), (1.335, .052), (1.22, .045), (1.18, .04))):
            loc, nrm = surface(x, yy * s, V((0, .35 * s, 1)).normalized())
            if loc is None: continue
            d = (nrm + V((-.5, 0, 0))).normalized()
            piece('growth', cone_curved(loc - nrm * .004, d, random.uniform(.012, .022), random.uniform(.006, .009), V((0, 1, 0)), -.3), M_BONE)
    # a healed surgical scar across the top of the snout
    for i in range(6):
        x = 1.36 + i * .018
        loc, nrm = surface(x, .004 * (i % 2 * 2 - 1))
        if loc is None: continue
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        rot = V((0, 0, 1)).rotation_difference(nrm).to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=Matrix.Translation(loc + nrm * .001) @ rot @ Matrix.Diagonal((.003, .02, .002, 1)), verts=bm.verts)
        piece('staple', bm, M_STEEL_EARLY)
    # a line of surgical staples across the raw patch on the left side of the neck
    M_STEEL = mat('steel', (0.55, 0.55, 0.57), 0.25)
    M_STEEL.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 1.0
    for i in range(7):
        x = 0.955 + i * .016; z = .99 - i * .007
        hit, loc, nrm, _ = body.ray_cast(V((x, .4, z)), V((0, -1, 0)))
        if not hit: continue
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        tang = V((1, 0, -.45)).normalized()
        rot = V((0, 0, 1)).rotation_difference(nrm).to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=Matrix.Translation(loc + nrm * .001) @ rot @ Matrix.Diagonal((.003, .016, .002, 1)), verts=bm.verts)
        piece('staple', bm, M_STEEL)
    # crooked extra teeth jutting from the gums outside the main row
    for s in (1, -1):
        for i in range(5):
            x = 1.2 + random.uniform(0, .26)
            w = interp(skull_keys, (x - 1.10) / 0.44)[0] * 0.95
            z = 1.072 - (x - 1.10) * 0.085 - interp(skull_keys, (x - 1.10) / 0.44)[2] * 0.6
            d = V((random.uniform(-.4, .4), .5 * s, -1)).normalized()
            piece('tooth', cone_curved((x, w * s, z), d, random.uniform(.012, .022), .0042, (0, 1, 0), random.uniform(-.5, .5)), M_TOOTH)
    # a numbered steel tag clamped round the left ankle
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=False, segments=20, radius1=.032 * TL, radius2=.032 * TL, depth=.018)
    bmesh.ops.transform(bm, matrix=Matrix.Translation((0.026, .16, .15)) @ Matrix.Rotation(math.atan2(.06, .165), 4, 'Y'), verts=bm.verts)
    o = piece('tag', bm, M_STEEL); sol = o.modifiers.new('sol', 'SOLIDIFY'); sol.thickness = .004
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='sol')
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.transform(bm, matrix=Matrix.Translation((0.03, .16 + .032 * TL + .003, .135)) @ Matrix.Diagonal((.022, .002, .016, 1)), verts=bm.verts)
    piece('tag', bm, M_STEEL)

# ---- feathers ----
from k6_feathers import feather_image, feather_material, place_cards, wing_and_tail_fans
feathered = []
if not SCALY:
    FEATHER = feather_material(feather_image())
    cards, nc = place_cards(body, count=int(os.environ.get('CARDS', 9000)))
    cards.data.materials.append(FEATHER)
    fans = wing_and_tail_fans(); fans.data.materials.append(feather_material(feather_image('k6_flight', seed=4, solid=1.0), 'K6Flight'))
    feathered = [cards, fans]
    print('feather cards', nc)

# ---- scaly build: a shorter, deeper head, as in the concept art ----
if SCALY:
    def reshape(o):
        for v in o.data.vertices:
            x, y, z = v.co
            w = min(1.0, max(0.0, (x - 1.02) / 0.1)); w = w * w * (3 - 2 * w)
            v.co.x = x - w * (x - 1.06) * 0.13
            v.co.z = z + w * (z - 1.07) * 0.16
            v.co.y = y * (1 + 0.06 * w)
    for o in [body] + extras: reshape(o)

# ---- rig and pose ----
if os.environ.get('POSE', '1') == '1':
    from k6_rig import build_armature, bind, stalk_pose, crouch
    for o in extras: o.select_set(True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in extras: o.select_set(True)
    bpy.context.view_layer.objects.active = extras[0]; bpy.ops.object.join(); hard = bpy.context.object; hard.name = 'K6Hard'
    rig = build_armature()
    bind(rig, body, feathered + [hard])
    stalk_pose(rig, raised=SCALY)
    crouch(rig, 0.085)
    from k6_rig import plant_legs
    plant_legs(rig)

# ---- studio ----
bpy.ops.mesh.primitive_plane_add(size=30); ground = bpy.context.object
gm = bpy.data.materials.new('ground'); gm.use_nodes = True
gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.18, 0.18, 0.19, 1)
gm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.9
ground.data.materials.append(gm)
def light(name, loc, energy, size, tgt=(0.3, 0, 0.9)):
    ld = bpy.data.lights.new(name, 'AREA'); ld.energy = energy; ld.size = size
    lo = bpy.data.objects.new(name, ld); lo.location = loc; scene.collection.objects.link(lo)
    lo.rotation_euler = (V(tgt) - V(loc)).to_track_quat('-Z', 'Y').to_euler()
light('key', (2.5, -3, 3.5), 420, 2.0); light('fill', (-2, -3.5, 1.5), 90, 4); light('rim', (-1.5, 3, 2.8), 450, 1.5)
w = bpy.data.worlds.new('w'); scene.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.03, 0.035, 0.04, 1)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam
scene.render.engine = 'CYCLES'; scene.cycles.samples = int(os.environ.get('SAMPLES', 48)); scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = int(os.environ.get('RES_X', 1200)), int(os.environ.get('RES_Y', 700))
scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'; scene.view_settings.exposure = -1.3

VIEWS = {
    'side': ((0, -5.2, 1.1), (0, 0, 0.75), 50),
    'three_quarter': ((3.2, -3.0, 1.45), (0.25, 0, 0.75), 50),
    'head': ((1.85, -0.72, 1.2), (1.32, 0, 1.07), 50),
    'head_front': ((2.1, -0.35, 1.0), (1.3, 0, 0.98), 55),
    'low': ((2.6, -1.6, 0.35), (0.5, 0, 0.75), 35),
    'feet': ((0.75, -0.95, 0.3), (0.05, -.05, 0.08), 50),
    'front': ((3.6, -0.6, 1.0), (0.3, 0, 0.8), 50),
}
rigo = bpy.data.objects.get('K6Rig')
if rigo:
    bpy.context.view_layer.update()
    hp = rigo.matrix_world @ rigo.pose.bones['head'].head; ht = rigo.matrix_world @ rigo.pose.bones['head'].tail
    hc = (hp + ht) / 2
    VIEWS['head'] = (tuple(hc + V((0.5, -0.75, 0.12))), tuple(hc), 50)
    VIEWS['head_front'] = (tuple(hc + V((0.75, -0.3, -0.05))), tuple(hc), 55)
    VIEWS['neck'] = (tuple(hc + V((0.2, 0.95, 0.05))), tuple(hc + V((-0.3, 0, -0.08))), 45)
for name in os.environ.get('VIEWS', 'side,three_quarter,head').split(','):
    loc, tgt, lens = VIEWS[name]
    cam.location = loc; cam.data.lens = lens
    cam.rotation_euler = (V(tgt) - V(loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = f'{OUT}/{os.environ.get("TAG", "it")}_{name}.png'
    bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/k6.blend')
print('done')
