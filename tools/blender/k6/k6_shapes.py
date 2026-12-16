"""Shape helpers for K-6: lofted cross-sections along a smooth path."""
import bmesh, math
from mathutils import Vector

def catmull(pts, n):
    """Sample n points along a Catmull-Rom curve through pts (list of tuples)."""
    P = [Vector(p) for p in pts]
    P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
    out = []
    segs = len(P) - 3
    for i in range(n):
        t = i / (n - 1) * segs
        k = min(int(t), segs - 1); u = t - k
        p0, p1, p2, p3 = P[k], P[k + 1], P[k + 2], P[k + 3]
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3))
    return out

def interp(keys, t):
    """keys: list of (t, value or tuple); linear-smoothstep interpolation."""
    if t <= keys[0][0]: return keys[0][1]
    for (t0, a), (t1, b) in zip(keys, keys[1:]):
        if t <= t1:
            u = (t - t0) / (t1 - t0); u = u * u * (3 - 2 * u)
            if isinstance(a, tuple): return tuple(x + (y - x) * u for x, y in zip(a, b))
            return a + (b - a) * u
    return keys[-1][1]

def loft(bm, path, section, ring=32, up_hint=Vector((0, 0, 1)), cap=True):
    """path: list of Vector; section(t, angle) -> (side, up) offset in the local frame."""
    rings = []
    n = len(path)
    for i, p in enumerate(path):
        t = i / (n - 1)
        tan = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized()
        side = tan.cross(up_hint).normalized()
        if side.length < 1e-6: side = Vector((0, 1, 0))
        up = side.cross(tan).normalized()
        r = []
        for j in range(ring):
            a = j / ring * 2 * math.pi
            s, u = section(t, a)
            r.append(bm.verts.new(p + side * s + up * u))
        rings.append(r)
    for a, b in zip(rings, rings[1:]):
        for j in range(ring):
            bm.faces.new((a[j], a[(j + 1) % ring], b[(j + 1) % ring], b[j]))
    if cap:
        for r, rev in ((rings[0], True), (rings[-1], False)):
            c = bm.verts.new(sum((v.co for v in r), Vector()) / len(r))
            for j in range(ring):
                f = (r[j], r[(j + 1) % ring], c)
                bm.faces.new(f[::-1] if rev else f)
    return rings

def superellipse(w, h_up, h_down, e=2.4, keel=0.0, flat_top=0.0):
    """Cross-section offset function with a separate top and bottom height."""
    def f(a):
        c, s = math.cos(a), math.sin(a)
        sx = math.copysign(abs(c) ** (2 / e), c) * w
        if s >= 0:
            sy = math.copysign(abs(s) ** (2 / e), s) * h_up * (1 - flat_top * abs(s) ** 4)
        else:
            sy = math.copysign(abs(s) ** (2 / e), s) * h_down * (1 + keel * abs(s) ** 6 - keel * abs(c))
        return sx, sy
    return f
