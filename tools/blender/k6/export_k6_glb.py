"""Turn the high-detail K-6 scene into a game asset: decimated body with baked color and normal maps,
fewer feather cards, skinned to the rig, with the stalking pose kept as an animation clip.
Run: python3 tools/blender/k6/export_k6_glb.py /tmp/k6final/k6.blend public/assets/creature/k6-raptor"""
import bpy, sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from k6_feathers import place_cards, wing_and_tail_fans

BLEND, OUT = sys.argv[1], sys.argv[2]
TRIS = int(os.environ.get('TRIS', 24000)); TEX = int(os.environ.get('TEX', 2048)); CARDS = int(os.environ.get('GAME_CARDS', 7000))
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=BLEND)
S = bpy.context.scene
body = bpy.data.objects['K6Body']; rig = bpy.data.objects['K6Rig']
hard = bpy.data.objects['K6Hard']; fans = bpy.data.objects.get('K6Fans'); cards = bpy.data.objects.get('K6Feathers')
FEATHERED = cards is not None

def activate(o, *others):
    bpy.ops.object.select_all(action='DESELECT')
    for x in others: x.select_set(True)
    o.select_set(True); bpy.context.view_layer.objects.active = o

# 1) keep the stalking pose as a clip, then drop the IK helpers
activate(rig); bpy.ops.object.mode_set(mode='POSE')
bpy.ops.pose.select_all(action='SELECT')
bpy.ops.nla.bake(frame_start=1, frame_end=2, only_selected=False, visual_keying=True, clear_constraints=True, bake_types={'POSE'})
bpy.ops.object.mode_set(mode='OBJECT')
if rig.animation_data and rig.animation_data.action: rig.animation_data.action.name = 'Stalk'
for o in list(bpy.data.objects):
    if o.type == 'EMPTY': bpy.data.objects.remove(o)
rig.data.pose_position = 'REST'
bpy.context.view_layer.update()

# 2) low-poly body: decimate before the armature modifier so the weights come along
activate(body); bpy.ops.object.duplicate(); low = bpy.context.object; low.name = 'K6BodyGame'
dec = low.modifiers.new('dec', 'DECIMATE'); dec.ratio = TRIS / (len(body.data.polygons) * 2)
bpy.ops.object.modifier_move_to_index(modifier='dec', index=0); bpy.ops.object.modifier_apply(modifier='dec')
print('game body tris', sum(len(p.vertices) - 2 for p in low.data.polygons))
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.003)
bpy.ops.object.mode_set(mode='OBJECT')

# 3) bake the procedural skin from the high body onto the low one
def image(name, color=True):
    im = bpy.data.images.new(name, TEX, TEX, alpha=False)
    im.colorspace_settings.name = 'sRGB' if color else 'Non-Color'
    return im
col_img, nrm_img = image('k6_body_color'), image('k6_body_normal', False)
emit_img = None if FEATHERED else image('k6_body_emissive')
m = bpy.data.materials.new('K6BodyGame'); m.use_nodes = True
N = m.node_tree.nodes; L = m.node_tree.links; b = N['Principled BSDF']
b.inputs['Roughness'].default_value = 0.6 if FEATHERED else 0.38
if emit_img:
    te = N.new('ShaderNodeTexImage'); te.image = emit_img
    L.new(te.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.0
tc = N.new('ShaderNodeTexImage'); tc.image = col_img
tn = N.new('ShaderNodeTexImage'); tn.image = nrm_img
nm = N.new('ShaderNodeNormalMap')
L.new(tc.outputs['Color'], b.inputs['Base Color']); L.new(tn.outputs['Color'], nm.inputs['Color']); L.new(nm.outputs['Normal'], b.inputs['Normal'])
low.data.materials.clear(); low.data.materials.append(m)
S.render.engine = 'CYCLES'; S.cycles.samples = 8; S.cycles.device = 'CPU'
S.render.bake.use_selected_to_active = True; S.render.bake.cage_extrusion = 0.015; S.render.bake.max_ray_distance = 0.03
S.render.bake.margin = 8
for o in (low, body):
    for md in o.modifiers:
        if md.type == 'ARMATURE': md.show_render = md.show_viewport = False
activate(low, body)
N.active = tc; S.render.bake.use_pass_direct = False; S.render.bake.use_pass_indirect = False; S.render.bake.use_pass_color = True
bpy.ops.object.bake(type='DIFFUSE')
N.active = tn; bpy.ops.object.bake(type='NORMAL')
saved = [(col_img, 'JPEG'), (nrm_img, 'JPEG')]
if emit_img:
    N.active = te; bpy.ops.object.bake(type='EMIT'); saved.append((emit_img, 'JPEG'))
for im, fmt in saved:
    im.filepath_raw = f'{OUT}/{im.name}.{fmt.lower().replace("jpeg", "jpg")}'; im.file_format = fmt; im.save()
for md in low.modifiers:
    if md.type == 'ARMATURE': md.show_render = md.show_viewport = True

# 4) fewer feather cards on the game body, weighted from it
gc = None
if FEATHERED:
    bpy.data.objects.remove(cards)
    feather_mat = bpy.data.materials['K6Feather']
    gc, n = place_cards(low, count=CARDS, seed=9); gc.name = 'K6FeathersGame'; gc.data.materials.append(feather_mat)
    print('game cards', n)
    import k6_rig
    for vg in list(gc.vertex_groups): gc.vertex_groups.remove(vg)
    # reuse the weight copy from bind() without re-weighting the body
    for name, *_ in k6_rig.BONES: gc.vertex_groups.new(name=name)
    dt = gc.modifiers.new('weights', 'DATA_TRANSFER'); dt.object = low
    dt.use_vert_data = True; dt.data_types_verts = {'VGROUP_WEIGHTS'}; dt.vert_mapping = 'POLYINTERP_NEAREST'
    activate(gc); bpy.ops.object.modifier_apply(modifier='weights')
    am = gc.modifiers.new('rig', 'ARMATURE'); am.object = rig; gc.parent = rig

# 5) lighter hard pieces, then export only the game objects
activate(hard); dec = hard.modifiers.new('dec', 'DECIMATE'); dec.ratio = 0.5
bpy.ops.object.modifier_move_to_index(modifier='dec', index=0); bpy.ops.object.modifier_apply(modifier='dec')
bpy.data.objects.remove(body)
keep = {o for o in (rig, low, gc, fans, hard) if o is not None}
for o in list(bpy.data.objects):
    if o not in keep: bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='DESELECT')
for o in keep: o.select_set(True)
rig.data.pose_position = 'POSE'
bpy.ops.export_scene.gltf(filepath=f'{OUT}/k6-raptor.glb', export_format='GLB', use_selection=True,
                          export_skins=True, export_animations=True, export_vertex_color='ACTIVE',
                          export_image_format='AUTO', export_yup=True, export_apply=False)
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in keep if o.type == 'MESH')
print('total tris', tris, 'size MB', round(os.path.getsize(f'{OUT}/k6-raptor.glb') / 1e6, 2))
