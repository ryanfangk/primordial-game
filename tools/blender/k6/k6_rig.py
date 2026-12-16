"""Skeleton for K-6, automatic skin weights, and a stalking pose for previews."""
import bpy, math
from mathutils import Vector as V, Matrix

BONES = [  # name, head, tail, parent
    ('hips', (0.06, 0, 0.92), (0.30, 0, 0.87), None),
    ('chest', (0.30, 0, 0.87), (0.72, 0, 0.86), 'hips'),
    ('neck1', (0.72, 0, 0.86), (0.88, 0, 0.90), 'chest'),
    ('neck2', (0.88, 0, 0.90), (1.00, 0, 0.97), 'neck1'),
    ('neck3', (1.00, 0, 0.97), (1.12, 0, 1.07), 'neck2'),
    ('head', (1.12, 0, 1.07), (1.54, 0, 1.05), 'neck3'),
    ('jaw', (1.12, 0, 1.05), (1.51, 0, 1.01), 'head'),
    ('tail1', (0.06, 0, 0.92), (-0.30, 0, 0.945), 'hips'),
    ('tail2', (-0.30, 0, 0.945), (-0.70, 0, 0.94), 'tail1'),
    ('tail3', (-0.70, 0, 0.94), (-1.10, 0, 0.92), 'tail2'),
    ('tail4', (-1.10, 0, 0.92), (-1.45, 0, 0.90), 'tail3'),
    ('tail5', (-1.45, 0, 0.90), (-1.78, 0, 0.88), 'tail4'),
]
for tag, s in (('L', 1), ('R', -1)):
    BONES += [
        (f'thigh.{tag}', (0.08, .12 * s, .82), (0.21, .165 * s, .57), 'hips'),
        (f'shin.{tag}', (0.21, .165 * s, .57), (0.0, .16 * s, .22), f'thigh.{tag}'),
        (f'meta.{tag}', (0.0, .16 * s, .22), (0.06, .16 * s, .055), f'shin.{tag}'),
        (f'toe.{tag}', (0.06, .16 * s, .055), (0.24, .17 * s, .022), f'meta.{tag}'),
        (f'upperarm.{tag}', (0.66, .12 * s, .80), (0.54, .185 * s, .645), 'chest'),
        (f'forearm.{tag}', (0.54, .185 * s, .645), (0.71, .20 * s, .565), f'upperarm.{tag}'),
        (f'hand.{tag}', (0.71, .20 * s, .565), (0.83, .205 * s, .515), f'forearm.{tag}'),
    ]

def build_armature():
    arm = bpy.data.armatures.new('K6Rig'); ob = bpy.data.objects.new('K6Rig', arm)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for name, h, t, parent in BONES:
        b = arm.edit_bones.new(name); b.head = h; b.tail = t
        if parent:
            b.parent = eb[parent]
            b.use_connect = (V(eb[parent].tail) - V(h)).length < 1e-4
        eb[name] = b
    eb['tail1'].use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob

def bind(rig, body, others):
    """Automatic weights on the body; feather cards and hard pieces copy the nearest body weights."""
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True); rig.select_set(True); bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    for o in others:
        for name, *_ in BONES: o.vertex_groups.new(name=name)
        dt = o.modifiers.new('weights', 'DATA_TRANSFER'); dt.object = body
        dt.use_vert_data = True; dt.data_types_verts = {'VGROUP_WEIGHTS'}; dt.vert_mapping = 'POLYINTERP_NEAREST'
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.datalayers_transfer(data_type='VGROUP_WEIGHTS') if False else None
        bpy.ops.object.modifier_apply(modifier='weights')
        am = o.modifiers.new('rig', 'ARMATURE'); am.object = rig
        o.parent = rig

def rotate_world(rig, bone, axis, deg):
    """Turn a pose bone about a world axis through its head."""
    pb = rig.pose.bones[bone]
    bpy.context.view_layer.update()
    M = rig.matrix_world @ pb.matrix
    pivot = M.translation.copy()
    R = Matrix.Translation(pivot) @ Matrix.Rotation(math.radians(deg), 4, V(axis)) @ Matrix.Translation(-pivot)
    pb.matrix = rig.matrix_world.inverted() @ (R @ M)
    bpy.context.view_layer.update()

def stalk_pose(rig, raised=False):
    Y = (0, 1, 0); Z = (0, 0, 1)
    pb = rig.pose.bones['hips']; pb.location = (0, 0, 0)
    rotate_world(rig, 'hips', Y, 4)            # body tips slightly nose-down
    rig.pose.bones['hips'].location.z -= 0.0
    for b, d in (('tail1', -5), ('tail2', -4), ('tail3', 3), ('tail4', 4), ('tail5', 3)):
        rotate_world(rig, b, Y, d)
    rotate_world(rig, 'tail2', Z, 6); rotate_world(rig, 'tail3', Z, 8); rotate_world(rig, 'tail4', Z, 6)
    if raised:  # head held high and alert, as in the concept art
        rotate_world(rig, 'neck1', Y, -24); rotate_world(rig, 'neck2', Y, 2); rotate_world(rig, 'neck3', Y, 14)
    else:
        rotate_world(rig, 'neck1', Y, -12); rotate_world(rig, 'neck2', Y, 6); rotate_world(rig, 'neck3', Y, 10)
    rotate_world(rig, 'neck2', Z, -8); rotate_world(rig, 'head', Y, 8); rotate_world(rig, 'head', Z, -10)
    rotate_world(rig, 'jaw', Y, 9)
    # arms folded closer to the chest
    for tag, s in (('L', 1), ('R', -1)):
        rotate_world(rig, f'upperarm.{tag}', Y, -12)
        rotate_world(rig, f'forearm.{tag}', Y, -18)
        rotate_world(rig, f'hand.{tag}', Y, 15)

def ground(rig, objs):
    """Drop the rig so the lowest deformed point touches the floor."""
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    lo = 9.0
    for o in objs:
        ev = o.evaluated_get(dg); me = ev.to_mesh()
        mw = ev.matrix_world
        for v in me.vertices: lo = min(lo, (mw @ v.co).z)
        ev.to_mesh_clear()
    rig.location.z -= lo - 0.002

def crouch(rig, drop=0.08):
    """Lower the body over planted feet so the knees bend."""
    rig.location.z -= drop
    bpy.context.view_layer.update()

def aim(rig, bone, target):
    """Turn a pose bone about its head so its tail points at a world-space target."""
    bpy.context.view_layer.update()
    pb = rig.pose.bones[bone]
    M = rig.matrix_world @ pb.matrix
    head = M.translation.copy()
    cur = (rig.matrix_world @ pb.tail) - head
    q = cur.rotation_difference(V(target) - head)
    R = Matrix.Translation(head) @ q.to_matrix().to_4x4() @ Matrix.Translation(-head)
    pb.matrix = rig.matrix_world.inverted() @ (R @ M)
    bpy.context.view_layer.update()

def plant_legs(rig, stride=((0.20, 22), (-0.07, 38))):
    """Theropod leg: thigh forward and down to a forward knee, shin back to a high ankle,
    a near-upright metatarsus, toes flat and pointing forward. Solved in each leg's side plane."""
    L = {}
    for b in ('thigh', 'shin', 'meta', 'toe'):
        d = rig.data.bones[f'{b}.L']; L[b] = (d.tail_local - d.head_local).length
    for (tag, s), (bx, back) in zip((('L', 1), ('R', -1)), stride):
        bpy.context.view_layer.update()
        hip = rig.matrix_world @ rig.pose.bones[f'thigh.{tag}'].head
        y = .155 * s
        ball = V((bx, y, .05))
        a = math.radians(back)
        ankle = ball + V((-math.sin(a), 0, math.cos(a))) * L['meta']
        # two-bone solve in the x-z plane, knee in front of the hip-ankle line
        h2 = V((hip.x, hip.z)); a2 = V((ankle.x, ankle.z))
        d = (a2 - h2).length; d = min(d, L['thigh'] + L['shin'] - 1e-4)
        u = (a2 - h2).normalized()
        along = (L['thigh'] ** 2 - L['shin'] ** 2 + d * d) / (2 * d)
        off = math.sqrt(max(0.0, L['thigh'] ** 2 - along * along))
        perp = V((-u.y, u.x))
        if perp.x < 0: perp = -perp
        k2 = h2 + u * along + perp * off
        knee = V((k2.x, (hip.y + y) / 2 + .03 * s, k2.y))
        aim(rig, f'thigh.{tag}', knee)
        aim(rig, f'shin.{tag}', ankle)
        aim(rig, f'meta.{tag}', ball)
        aim(rig, f'toe.{tag}', ball + V((L['toe'], .012 * s, -.03)))
