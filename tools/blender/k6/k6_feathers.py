"""Feather cards for K-6: a procedural feather texture and cards placed over the body surface."""
import bpy, bmesh, math, random
import numpy as np
from mathutils import Vector as V

def feather_image(name='k6_feather', w=192, h=512, seed=1, solid=0.0):
    """A soft contour feather: thin rachis, many fine barbs sweeping to the tip that fray apart. RGBA."""
    rng = np.random.default_rng(seed)
    y = np.linspace(0, 1, h)[:, None]          # 0 = base (quill), 1 = tip
    x = np.linspace(-1, 1, w)[None, :]
    ax = np.abs(x)
    nb = 70                                     # barbs per side
    along = y - ax * 0.55                       # barbs angle toward the tip
    k = np.floor(along * nb)
    frac = along * nb - k
    blen = 0.55 + 0.45 * np.sin(np.clip(y, 0, 1) * math.pi * 0.95 + 0.1) ** 0.6
    jitter = rng.uniform(0.55, 1.0, size=int(nb * 2 + 4))
    kk = np.clip(k.astype(int) + int(nb * 0.6), 0, len(jitter) - 1)
    reach = blen * jitter[kk]
    line = np.clip(1 - np.abs(frac - 0.5) / 0.32, 0, 1)
    alpha = line * np.clip((reach - ax) * 12, 0, 1)
    alpha *= np.clip(1 - (ax / np.maximum(reach, 1e-3)) ** 6, 0, 1)
    if solid > 0:                               # pennaceous flight feather: a closed vane
        vane = np.clip((blen * 0.9 * (1 - 0.35 * (x > 0)) - ax) * 30, 0, 1)
        alpha = np.maximum(alpha, vane * solid * (0.8 + 0.2 * line))
    rachis = np.clip(1 - ax / 0.03, 0, 1) * (y < 0.96)
    alpha = np.maximum(alpha, rachis)
    alpha *= np.clip(y * 8, 0.25, 1)            # soft fluffy base
    alpha *= np.clip((1 - y) * 14, 0, 1)
    shade = 0.62 + 0.38 * (1 - ax) * (0.6 + 0.4 * y)
    tipdark = 1 - np.clip((y - 0.72) * 2.6, 0, 1) * 0.5
    base_light = 1 + np.clip(0.3 - y, 0, 1) * 0.8
    val = shade * tipdark * base_light
    val = np.where(rachis > 0.5, val * 1.25, val)
    ones = np.ones_like(x)
    px = np.stack([0.62 * val * ones, 0.53 * val * ones, 0.42 * val * ones, alpha * ones], -1).astype(np.float32)
    img = bpy.data.images.new(name, w, h, alpha=True)
    img.pixels.foreach_set(px.ravel())
    img.pack()
    return img

def feather_material(img, name='K6Feather'):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; N = nt.nodes; L = nt.links
    b = N['Principled BSDF']; b.inputs['Roughness'].default_value = 0.6
    tex = N.new('ShaderNodeTexImage'); tex.image = img
    attr = N.new('ShaderNodeAttribute'); attr.attribute_name = 'tint'
    mul = N.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'
    sock = lambda c, i: next(s for s in c if s.identifier == i)
    sock(mul.inputs, 'Factor_Float').default_value = 1.0
    L.new(tex.outputs['Color'], sock(mul.inputs, 'A_Color')); L.new(attr.outputs['Color'], sock(mul.inputs, 'B_Color'))
    L.new(sock(mul.outputs, 'Result_Color'), b.inputs['Base Color'])
    L.new(tex.outputs['Alpha'], b.inputs['Alpha'])
    b.inputs['Sheen Weight'].default_value = 0.4
    return m

PATCHES = []   # (center, radius) of raw, featherless patches on the mutant build

def region(p):
    """Feather size and flow direction for a surface point, or None for bare skin."""
    for c, r in PATCHES:
        if (V(p) - V(c)).length < r * 0.8: return None
    x, y, z = p
    ay = abs(y)
    if x > 1.24: return None                                    # scaly snout and face
    if x > 1.12 and z < 1.11: return None                       # jaw and cheek
    if z < 0.36: return None                                    # bare scaly lower legs and feet
    if 0.45 < x < 0.95 and ay > 0.13 and z < 0.80:              # arm
        return 0.04, V((0.2, 0, -1)), 'arm'
    if -0.2 < x < 0.4 and ay > 0.1 and z < 0.78:                # thigh and shin, flowing down
        return 0.045 * (0.6 + 0.4 * (z - .36) / .42), V((-.2, 0, -1)), 'leg'
    if x > 1.1:                                                 # back of the head
        return 0.03, V((-1, 0, -.2)), 'head'
    if x > 0.78:                                                # neck ruff
        return 0.055, V((-1, 0, -.6)), 'body'
    if x < -0.2:                                                # tail
        return 0.065 + 0.035 * min(1, (-x - .2) / 1.2), V((-1, 0, 0)), 'tail'
    return 0.058, V((-1, 0, -.35)), 'body'

def place_cards(body, count=9000, seed=3):
    """Cards scattered over the evaluated body surface, weighted by area, lifted along the flow."""
    rng = random.Random(seed)
    me = body.data
    polys = me.polygons
    areas = np.empty(len(polys)); polys.foreach_get('area', areas)
    cdf = np.cumsum(areas); cdf /= cdf[-1]
    bm = bmesh.new()
    tint_layer = bm.loops.layers.color.new('tint')
    uv = bm.loops.layers.uv.new('UVMap')
    picks = np.searchsorted(cdf, np.array([rng.random() for _ in range(count * 2)]))
    made = 0
    for fi in picks:
        if made >= count: break
        f = polys[int(fi)]
        p = V(f.center); n = V(f.normal)
        r = region(p)
        if r is None: continue
        size, flow, kind = r
        t = (flow - n * flow.dot(n))
        if t.length < 0.2: t = V((-1, 0, 0)) - n * n.x
        t.normalize()
        side = n.cross(t).normalized()
        L = size * rng.uniform(0.75, 1.25); W = L * 0.45
        lift = math.radians(rng.uniform(5, 14))
        twist = rng.uniform(-0.25, 0.25)
        d = (t * math.cos(lift) + n * math.sin(lift)); d = (d + side * twist * 0.3).normalized()
        base = p - n * 0.004 - t * L * 0.15
        # 3 x 2 grid, slightly cupped toward the body
        rows = []
        for i, v in enumerate((0, 0.5, 1)):
            c = base + d * L * v - n * (L * 0.06 * v * v)
            rows.append([bm.verts.new(c - side * W * 0.5), bm.verts.new(c + side * W * 0.5)])
        g = rng.uniform(0.85, 1.1); warm = rng.uniform(-0.06, 0.06)
        g *= 0.62 + 0.38 * (1 - max(0.0, n.z)) + 0.35 * max(0.0, -n.z)     # countershading
        if kind in ('leg', 'tail', 'arm'):
            g *= 0.72 + 0.28 * (math.sin((p.z if kind == 'leg' else p.x) * (55 if kind == 'leg' else 22)) > -0.2)
        if kind == 'head': g *= 0.85; warm -= 0.05
        tint = (g * (1 + warm), g, g * (1 - warm * 1.2), 1)
        for i in range(2):
            fa = bm.faces.new((rows[i][0], rows[i][1], rows[i + 1][1], rows[i + 1][0]))
            for lp, (u, vv) in zip(fa.loops, ((0, i / 2), (1, i / 2), (1, (i + 1) / 2), (0, (i + 1) / 2))):
                lp[uv].uv = (u, vv); lp[tint_layer] = tint
        made += 1
    obj_me = bpy.data.meshes.new('K6Feathers'); bm.to_mesh(obj_me); bm.free()
    ob = bpy.data.objects.new('K6Feathers', obj_me); bpy.context.scene.collection.objects.link(ob)
    return ob, made

def wing_and_tail_fans(seed=5):
    """Long pennaceous feathers: primaries along each forearm and a fan down the tail sides."""
    rng = random.Random(seed)
    bm = bmesh.new(); tint_layer = bm.loops.layers.color.new('tint'); uv = bm.loops.layers.uv.new('UVMap')
    def card(base, d, side, L, W, tint):
        rows = []
        for v in (0, 0.5, 1):
            c = base + d * L * v
            rows.append([bm.verts.new(c - side * W * .5), bm.verts.new(c + side * W * .5)])
        for i in range(2):
            fa = bm.faces.new((rows[i][0], rows[i][1], rows[i + 1][1], rows[i + 1][0]))
            for lp, (u, vv) in zip(fa.loops, ((0, i / 2), (1, i / 2), (1, (i + 1) / 2), (0, (i + 1) / 2))):
                lp[uv].uv = (u, vv); lp[tint_layer] = tint
    for s in (1, -1):
        # forearm from elbow (0.54, .185, .645) to the hand (0.80, .21, .53)
        for i in range(18):
            u = i / 17
            base = V((0.54 + 0.27 * u, (0.19 + 0.025 * u) * s, 0.645 - 0.11 * u))
            d = V((-0.96, 0.1 * s, -0.25 + 0.1 * u)).normalized()
            L = 0.08 + 0.08 * u
            g = rng.uniform(0.4, 0.6)
            arm_dir = V((0.27, 0.025 * s, -0.11)).normalized()
            side = (arm_dir - d * arm_dir.dot(d)).normalized()
            for k in range(1):   # primaries
                LL = L * (1 if k == 0 else 0.55)
                card(base + V((0, .006 * s * k, .004 * k)), d, side, LL, LL * 0.3, (g * (1 - .15 * k), g * .93, g * .86, 1))
        # tail side fan: feathers lying close along the tail, jittered so the edge is not a comb
        for i in range(60):
            u = min(1, max(0, i / 59 + rng.uniform(-0.01, 0.01)))
            x = -0.32 - 1.35 * u
            w = 0.09 * (1 - u) + 0.02
            base = V((x, w * s * 0.75, 0.94 - 0.05 * u + rng.uniform(-.01, .01)))
            d = V((-0.94, (0.14 + rng.uniform(-.05, .05)) * s, -0.3)).normalized()
            L = (0.06 + 0.05 * math.sin(u * math.pi * 0.85)) * rng.uniform(0.8, 1.2)
            g = rng.uniform(0.55, 0.85)
            card(base, d, V((0, 0, 1)).cross(d).cross(d).normalized() * -1, L, L * 0.3, (g, g * .95, g * .9, 1))
    me = bpy.data.meshes.new('K6Fans'); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new('K6Fans', me); bpy.context.scene.collection.objects.link(ob)
    return ob
