"""Build the skinned Sky wardrobe GLB with Blender 5.1 from raw-assets/."""
import bpy
import bmesh
import math
import os
import sys
from mathutils import Vector, Euler
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(ROOT, "raw-assets")
OUT_GLB = os.path.join(ROOT, "public", "models", "sky_rigged_wardrobe.glb")
PREVIEW_DIR = os.path.join(ROOT, "rig-previews")
TARGET_HEIGHT = 1.66


def clean_sky_cloth_material(obj, roughness=0.74, metalness=0.04, keep_normal=False, tex_size=1024):
    """Downscales textures and softens harsh AI metallic/normal glare into matte Sky painterly cloth."""
    for mat in obj.data.materials:
        if not mat or not mat.node_tree:
            continue
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)

        # Downscale BaseColor texture; strip mismatched high-poly normal & shiny metallic/roughness maps
        if bsdf:
            if not keep_normal and 'Normal' in bsdf.inputs:
                for link in list(bsdf.inputs['Normal'].links):
                    nt.links.remove(link)
            if 'Metallic' in bsdf.inputs:
                for link in list(bsdf.inputs['Metallic'].links):
                    nt.links.remove(link)
                bsdf.inputs['Metallic'].default_value = metalness
            if 'Roughness' in bsdf.inputs:
                for link in list(bsdf.inputs['Roughness'].links):
                    nt.links.remove(link)
                bsdf.inputs['Roughness'].default_value = roughness
            if 'Specular IOR Level' in bsdf.inputs:
                bsdf.inputs['Specular IOR Level'].default_value = 0.22

        # Resize remaining active textures (BaseColor) to web-friendly 1024x1024
        used_images = set()
        for link in nt.links:
            if link.from_node.type == 'TEX_IMAGE' and link.from_node.image:
                used_images.add(link.from_node.image)
        for img in used_images:
            if img.size[0] > tex_size or img.size[1] > tex_size:
                print(f"[{obj.name}] Resizing texture {img.name}: {img.size[0]}x{img.size[1]} -> {tex_size}x{tex_size}")
                img.scale(tex_size, tex_size)
                img.pack()

        # Remove disconnected image nodes so unused 4K normal/roughness maps are NOT packed into the GLB!
        for node in list(nt.nodes):
            if node.type == 'TEX_IMAGE' and not any(o.is_linked for o in node.outputs):
                nt.nodes.remove(node)


def rebake_clean_basecolor(high_obj, low_obj, tex_size=1024, roughness=0.72, metalness=0.06):
    """
    Re-bakes clean BaseColor texture from untouched high-poly Hunyuan mesh onto the
    welded & smoothly decimated low-poly mesh (eliminates 100% of UV-seam gold stretching!).
    """
    bpy.ops.object.select_all(action='DESELECT')
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj

    # Clean non-overlapping UV unwrap on the welded smooth low-poly mesh
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.015)
    bpy.ops.object.mode_set(mode='OBJECT')

    # Create fresh clean Sky cloth material + target bake image
    bake_img = bpy.data.images.new(f"{low_obj.name}_CleanColor", width=tex_size, height=tex_size, alpha=False)
    mat = bpy.data.materials.new(f"{low_obj.name}_Mat")
    nt = mat.node_tree
    nt.nodes.clear()
    out_n = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    tex_n = nt.nodes.new('ShaderNodeTexImage')
    tex_n.image = bake_img
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metalness
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = 0.22
    nt.links.new(tex_n.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(bsdf.outputs['BSDF'], out_n.inputs['Surface'])

    low_obj.data.materials.clear()
    low_obj.data.materials.append(mat)
    nt.nodes.active = tex_n

    # Fast Cycles CPU Color-Only Bake (1 sample = instant, razor-sharp, zero lighting baked in!)
    scene = bpy.context.scene
    prev_engine = scene.render.engine
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 1
    scene.render.bake.use_pass_direct = False
    scene.render.bake.use_pass_indirect = False
    scene.render.bake.use_pass_color = True
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.cage_extrusion = 0.04
    scene.render.bake.max_ray_distance = 0.08
    scene.render.bake.margin = 8

    bpy.ops.object.select_all(action='DESELECT')
    high_obj.hide_render = False
    high_obj.hide_viewport = False
    high_obj.select_set(True)
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj

    print(f"[{low_obj.name}] Baking clean {tex_size}x{tex_size} BaseColor from untouched high-poly...")
    bpy.ops.object.bake(type='DIFFUSE')
    bake_img.pack()

    scene.render.engine = prev_engine
    bpy.data.objects.remove(high_obj, do_unlink=True)


def import_and_prepare_mesh(
    filepath: str,
    name: str,
    target_polys: int | None,
    roughness: float = 0.74,
    metalness: float = 0.04,
    tex_size: int = 1024,
    rebake_uv: bool = False,
):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=filepath)
    imported = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in imported if o.type == 'MESH']
    if not meshes:
        raise RuntimeError(f"No mesh found in {filepath}")

    bpy.ops.object.select_all(action='DESELECT')
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()

    obj = bpy.context.view_layer.objects.active
    obj.name = name

    for o in imported:
        if o != obj and o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    obj.parent = None
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Keep an untouched high-poly duplicate if we want a pristine Cycles color rebake!
    high_copy = None
    if rebake_uv and target_polys and len(obj.data.polygons) > target_polys:
        bpy.ops.object.duplicate()
        high_copy = bpy.context.view_layer.objects.active
        high_copy.name = f"{name}_HighSource"
        clean_sky_cloth_material(high_copy, roughness=roughness, metalness=metalness, keep_normal=False, tex_size=tex_size)
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj

    try:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    except Exception:
        pass

    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    # Tight weld threshold (0.00005) welds exact duplicate seam verts WITHOUT collapsing thin double-sided cloth walls!
    bpy.ops.mesh.remove_doubles(threshold=0.00005)
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')

    cur_polys = len(obj.data.polygons)
    if target_polys and cur_polys > target_polys:
        ratio = max(0.005, min(1.0, target_polys / cur_polys))
        print(f"[{name}] Smoothly decimating {cur_polys} -> ~{target_polys} (ratio={ratio:.5f})")
        mod = obj.modifiers.new("DecimateWeb", type='DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = ratio
        mod.delimit = set()
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
        # Collapse can leave coincident triangles on the two sides of thin cloth.
        obj.data.validate()

    bpy.ops.object.shade_smooth()
    clean_sky_cloth_material(obj, roughness=roughness, metalness=metalness, keep_normal=False, tex_size=tex_size)
    return obj


def get_bbox(obj):
    pts = [obj.matrix_world @ Vector(v.co) for v in obj.data.vertices]
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return mn, mx, mx - mn, (mn + mx) * 0.5


def bake_transform(obj, scale_vec, offset_vec, rot_euler=(0.0, 0.0, 0.0)):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    obj.rotation_mode = 'XYZ'
    obj.rotation_euler = Euler(rot_euler, 'XYZ')
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    obj.scale = scale_vec
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.location = offset_vec
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)


def slice_center(verts, z_target, half_band=0.03, x_filter=None):
    pts = [v for v in verts if abs(v.z - z_target) <= half_band and (x_filter is None or x_filter(v.x))]
    if not pts:
        return None
    return Vector((
        sum(p.x for p in pts) / len(pts),
        sum(p.y for p in pts) / len(pts),
        sum(p.z for p in pts) / len(pts),
    ))


def build_sky_armature(base_obj):
    verts = [Vector(v.co) for v in base_obj.data.vertices]
    _, _, sz, _ = get_bbox(base_obj)
    H = sz.z

    leg_l_hip = slice_center(verts, H * 0.38, 0.03, lambda x: x > 0.02)
    leg_l_knee = slice_center(verts, H * 0.22, 0.03, lambda x: x > 0.02)
    leg_l_ankle = slice_center(verts, H * 0.075, 0.025, lambda x: x > 0.02)
    leg_l_toe = slice_center(verts, H * 0.02, 0.02, lambda x: x > 0.02)

    leg_x = abs(leg_l_hip.x) if leg_l_hip else 0.105
    hip_y = leg_l_hip.y if leg_l_hip else 0.02
    knee_y = leg_l_knee.y if leg_l_knee else 0.02
    ankle_y = leg_l_ankle.y if leg_l_ankle else 0.04
    toe_y = (leg_l_toe.y - 0.06) if leg_l_toe else -0.05

    arm_l_shoulder = Vector((0.155, 0.02, H * 0.69))
    arm_l_elbow = slice_center(verts, H * 0.56, 0.025, lambda x: x > 0.24) or Vector((0.36, 0.02, H * 0.56))
    arm_l_wrist = slice_center(verts, H * 0.465, 0.022, lambda x: x > 0.36) or Vector((0.49, 0.02, H * 0.465))
    arm_l_tip = slice_center(verts, H * 0.425, 0.022, lambda x: x > 0.46) or Vector((0.55, 0.02, H * 0.42))

    torso_mid = slice_center(verts, H * 0.55, 0.04, lambda x: abs(x) < 0.14)
    ty = torso_mid.y if torso_mid else 0.02
    neck_c = slice_center(verts, H * 0.745, 0.025, lambda x: abs(x) < 0.09)
    ny = neck_c.y if neck_c else 0.01
    head_c = slice_center(verts, H * 0.88, 0.05, lambda x: abs(x) < 0.16)
    hy = head_c.y if head_c else 0.00

    head_bone_start_z = H * 0.785

    arm_data = bpy.data.armatures.new("SkyArmatureData")
    arm_obj = bpy.data.objects.new("SkyArmature", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='EDIT')

    eb = arm_data.edit_bones

    def add_bone(name, head, tail, parent=None, connected=False, roll_axis=Vector((0, -1, 0))):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if parent:
            b.parent = parent
            b.use_connect = connected
        b.align_roll(roll_axis)
        return b

    b_hips = add_bone("Hips", (0, ty, H * 0.43), (0, ty, H * 0.53))
    b_spine = add_bone("Spine", (0, ty, H * 0.53), (0, ty, H * 0.63), b_hips, True)
    b_chest = add_bone("Chest", (0, ty, H * 0.63), (0, ny, H * 0.725), b_spine, True)
    b_neck = add_bone("Neck", (0, ny, H * 0.725), (0, hy, head_bone_start_z), b_chest, True)
    add_bone("Head", (0, hy, head_bone_start_z), (0, hy, H * 0.985), b_neck, True)

    for side, sgn in [("L", 1.0), ("R", -1.0)]:
        sh_head = Vector((sgn * 0.055, ty, H * 0.695))
        sh_tail = Vector((sgn * arm_l_shoulder.x, arm_l_shoulder.y, arm_l_shoulder.z))
        el_pos = Vector((sgn * arm_l_elbow.x, arm_l_elbow.y, arm_l_elbow.z))
        wr_pos = Vector((sgn * arm_l_wrist.x, arm_l_wrist.y, arm_l_wrist.z))
        tp_pos = Vector((sgn * arm_l_tip.x, arm_l_tip.y, arm_l_tip.z))

        b_sh = add_bone(f"Shoulder.{side}", sh_head, sh_tail, b_chest, False, Vector((0, -1, 0)))
        b_ua = add_bone(f"UpperArm.{side}", sh_tail, el_pos, b_sh, True, Vector((0, -1, 0)))
        b_fa = add_bone(f"Forearm.{side}", el_pos, wr_pos, b_ua, True, Vector((0, -1, 0)))
        add_bone(f"Hand.{side}", wr_pos, tp_pos, b_fa, True, Vector((0, -1, 0)))

        hip_p = Vector((sgn * leg_x, hip_y, H * 0.42))
        knee_p = Vector((sgn * leg_x, knee_y, H * 0.22))
        ank_p = Vector((sgn * leg_x, ankle_y, H * 0.068))
        toe_p = Vector((sgn * leg_x, toe_y, H * 0.02))

        b_th = add_bone(f"Thigh.{side}", hip_p, knee_p, b_hips, False, Vector((0, -1, 0)))
        b_sn = add_bone(f"Shin.{side}", knee_p, ank_p, b_th, True, Vector((0, -1, 0)))
        add_bone(f"Foot.{side}", ank_p, toe_p, b_sn, True, Vector((0, 0, 1)))

    # 5 dedicated cape drape bones under Chest (use_deform=False until BaseBody/Outfit are skinned
    # so BaseBody automatic weights never leak onto cape bones!)
    for cname, chead, ctail in [
        ("Cape_Side.L", (0.14, 0.03, H * 0.69), (0.42, 0.08, H * 0.27)),
        ("Cape_Side.R", (-0.14, 0.03, H * 0.69), (-0.42, 0.08, H * 0.27)),
        ("Cape_Back.L", (0.09, 0.09, H * 0.68), (0.24, 0.28, H * 0.24)),
        ("Cape_Back.C", (0.00, 0.11, H * 0.69), (0.00, 0.32, H * 0.23)),
        ("Cape_Back.R", (-0.09, 0.09, H * 0.68), (-0.24, 0.28, H * 0.24)),
    ]:
        cb = add_bone(cname, chead, ctail, b_chest, False, Vector((0, -1, 0)))
        cb.use_deform = False

    bpy.ops.object.mode_set(mode='OBJECT')
    return arm_obj


def smoothstep(lo, hi, value):
    t = max(0.0, min(1.0, (value - lo) / (hi - lo)))
    return t * t * (3.0 - 2.0 * t)


def fit_neck(arm_obj, head_arms, torso, extra_pairs=None):
    """Lower the entire head in bind pose, compressing only the exposed neck."""
    drop = 0.052
    # Keep the cut seam shared by both body parts. The lower extension stays
    # inside the tunic, while the skull and all its accessories move rigidly.
    pairs = [(head_arms, torso)] + list(extra_pairs or [])
    for ha, tr in pairs:
        for obj in (ha, tr):
            if obj is None:
                continue
            for v in obj.data.vertices:
                if v.co.z > 1.125:
                    neck = 1.0 if obj == ha else smoothstep(0.17, 0.095, abs(v.co.x))
                    v.co.z -= drop * neck * smoothstep(1.125, 1.250, v.co.z)
            obj.data.update()
    for obj in arm_obj.children:
        if obj.type != 'MESH' or list(obj.vertex_groups.keys()) != ["Head"]:
            continue
        for v in obj.data.vertices:
            v.co.z -= drop
        obj.data.update()

    # Moving the connected joint also moves Neck's tip. Preserve Head's
    # length and pivot relative to the face for animated sockets.
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='EDIT')
    head = arm_obj.data.edit_bones["Head"]
    head.head.z -= drop
    head.tail.z -= drop
    bpy.ops.object.mode_set(mode='OBJECT')


def torso_surface(*objects):
    """All inputs already share the armature's bind space."""
    points, faces = [], []
    for obj in objects:
        start = len(points)
        points.extend(v.co.copy() for v in obj.data.vertices)
        faces.extend(tuple(start + i for i in p.vertices) for p in obj.data.polygons)
    return BVHTree.FromPolygons(points, faces)


def fit_panels(mesh, body):
    """Sample a single continuous strip from the front, over the shoulder, to the back."""
    pitch = 0.046
    offsets = {}
    samples = []
    for v in mesh.vertices:
        x, y, z = v.co
        # Use one coordinate along a capsule, common to lining and trim.
        h = z - 1.063
        theta = math.atan2(y - 0.02, max(0.0, h))
        normal = Vector((0, math.sin(theta), math.cos(theta)))
        arc = 0.13 * theta + math.copysign(max(0.0, -h), theta)
        gx, gy = x / pitch, arc / pitch
        i, j = math.floor(gx), math.floor(gy)
        # Only the torso is stationary in bind space. The outstretched
        # sleeves of a different outfit must not leave dents in the cape.
        hit = body.ray_cast(v.co + normal * 0.50, -normal, 0.53)[0] if abs(x) < 0.185 else None
        if hit is not None:
            gap = 0.010 + 0.005 * smoothstep(0.02, 0.13, y)
            amount = min(0.092, gap + (hit - v.co).dot(normal)) * smoothstep(0.185, 0.135, abs(x))
            if amount > 0:
                for u in (i, i + 1):
                    for w in (j, j + 1):
                        offsets[u, w] = max(offsets.get((u, w), 0.0), amount)
        samples.append((v, normal, i, j, gx - i, gy - j))

    # Smooth the offset field, never the sculpted mesh.
    smooth = {}
    for v, normal, i, j, tx, ty in samples:
        shift = 0.0
        for u, wx in ((i, 1 - tx), (i + 1, tx)):
            for w, wy in ((j, 1 - ty), (j + 1, ty)):
                if (u, w) not in smooth:
                    smooth[u, w] = sum(offsets.get((u+a, w+b), 0.0) * (2-abs(a)) * (2-abs(b))
                                       for a in (-1, 0, 1) for b in (-1, 0, 1)) / 16
                shift += wx * wy * smooth[u, w]
        v.co += normal * shift


def load_cape(filename, name, height, depth, triangles, body, arm_obj,
              roughness=0.74, metalness=0.05, optional=False):
    """Keep the artist's proportions, UVs, front panels, trim and lining."""
    path = os.path.join(RAW_DIR, filename)
    if optional and not os.path.exists(path):
        return None
    obj = import_and_prepare_mesh(path, name, triangles, roughness, metalness, tex_size=1536)
    _, top, size, centre = get_bbox(obj)
    scale = height / max(size.z, 1e-5)
    bake_transform(obj, Vector((scale,) * 3),
                   Vector((-centre.x * scale, depth, 1.248 - top.z * scale)))
    fit_panels(obj.data, body)
    obj.data.update()
    skin_cape_multi_bone(obj, arm_obj)
    return obj


def wing_keys(obj):
    """The fitted source is always Basis. Pose the cloth without cutting or re-topologising it."""
    manta = obj.name == 'Cape_Manta'
    extended = manta or obj.name == 'Cape_Aurora'
    obj.shape_key_add(name='Basis')
    pose = obj.shape_key_add(name='Drape' if extended else 'Spread', from_mix=False)
    pose.value = 1.0 if extended else 0.0
    for v in pose.data:
        x, y, z = v.co
        u = abs(x)
        if extended:
            # Only bend the unsupported outer fabric, retaining the clasp and
            # wrapping both faces of the hem around the same shoulder line.
            start = 0.215
            bend = 0.5 * (u - start + math.hypot(u - start, 0.055)) * smoothstep(0.11, start, u)
            if manta:
                sleeve = smoothstep(0.11, 0.275, u)
                v.co.x = math.copysign(u - 0.525 * bend + 0.042 * sleeve, x)
                v.co.y -= 0.190 * smoothstep(0.16, 0.61, u)
                # Leave a pocket for the resting arm and belt without
                # changing the outline or separating the two cloth layers.
                front = smoothstep(0.09, -0.035, y) * smoothstep(1.15, 0.82, z)
                v.co.y -= (0.047 + 0.038 * sleeve) * front
                v.co.z -= 0.96 * bend + 0.175 * (u / 0.575) ** 8
            else:
                v.co.x = math.copysign(u - 0.4 * bend, x)
                v.co.z -= 0.67 * bend
        else:
            # A rotation around each shoulder lifts the original layered hem.
            # Ease out towards the centre of the back and the clasp.
            angle = 0.96 * smoothstep(0.025, 0.41, u) * smoothstep(1.19, 0.93, z)
            dx, down = u - 0.145, 1.16 - z
            v.co.x = math.copysign(0.145 + math.cos(angle)*dx + math.sin(angle)*down, x)
            v.co.z = 1.16 + math.sin(angle)*dx - math.cos(angle)*down

    for side, sign in (('L', 1), ('R', -1)):
        # Relative to Basis, additive to the pose. Leave the chest fastener fixed.
        billow = obj.shape_key_add(name='Room' + side, from_mix=False)
        billow.value = 0.0
        for v in billow.data:
            x, y, z = v.co
            # Cross-fade across the centreline so a closed front moves
            # continuously even when only one arm swings forward.
            weight = smoothstep(1.175, 0.985, z) * smoothstep(-0.12, 0.12, sign * x)
            weight *= smoothstep(0.115, -0.027, y)
            arm = smoothstep(0.04, 0.16, abs(x))
            wrist = smoothstep(0.025, 0.115, abs(x)) * smoothstep(0.36, 0.19, abs(x))
            wrist *= smoothstep(0.62, 0.94, z) * smoothstep(1.14, 1.02, z)
            v.co.x += sign * 0.05 * arm * weight
            v.co.y -= (0.15 + 0.095 * arm + (0.34 if manta else 0.20) * wrist) * weight
            v.co.z += 0.025 * weight


def skin_cape_multi_bone(cape_obj, arm_obj):
    wing_keys(cape_obj)
    for b in arm_obj.data.bones:
        if b.name.startswith("Cape_"):
            b.use_deform = True
    cape_obj.vertex_groups.clear()
    groups = {b.name: cape_obj.vertex_groups.new(name=b.name) for b in arm_obj.data.bones
              if b.name == "Chest" or b.name.startswith("Cape_")}
    for v in cape_obj.data.vertices:
        x, y, z = v.co
        side = "L" if x > 0 else "R"
        angle = math.atan2(abs(x) * 0.65, 0.02 - y) / math.pi
        free = smoothstep(1.205, 0.963, z)
        clasp = smoothstep(0.085, 0.015, abs(x)) * smoothstep(-0.03, -0.12, y)
        free *= 1.0 - clasp * smoothstep(0.91, 1.04, z)
        flap = 1.0 - smoothstep(0.205, 0.68, angle)
        center = smoothstep(0.62, 1.0, angle)
        weights = {
            "Chest": 1 - free,
            f"Cape_Side.{side}": flap * free,
            f"Cape_Back.{side}": (1 - flap) * (1 - center) * free,
            "Cape_Back.C": (1 - flap) * center * free,
        }
        for name, weight in weights.items():
            if weight > 0:
                groups[name].add([v.index], weight, 'REPLACE')
    bpy.ops.object.select_all(action='DESELECT')
    cape_obj.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.parent_set(type='ARMATURE')


def fit_white_bird(hair_obj):
    """Orient the two feather ornaments across the temples in the Head rest frame."""
    bake_transform(
        hair_obj, Vector((1, 1, 1)), Vector((0, 0, 0)),
        rot_euler=(0, 0, math.radians(25)),
    )
    _, mx, size, center = get_bbox(hair_obj)
    scale = 0.56 / size.z
    sx, sy = 0.95 * scale, 1.10 * scale
    bake_transform(
        hair_obj, Vector((sx, sy, scale)),
        Vector((-center.x * sx, -center.y * sy - 0.018, TARGET_HEIGHT + 0.092 - mx.z * scale)),
    )
    # The cap is off-centre relative to the feather tips in this scan.
    for v in hair_obj.data.vertices:
        x, y, z = v.co
        v.co.x += 0.031 * (1 - smoothstep(0.170, 0.255, abs(x)))
        # Leave room above the eyes for oblique and slightly overhead views.
        v.co.z += 0.012 * smoothstep(0.12, 0.19, -y) * (1 - smoothstep(1.47, 1.62, z))
    hair_obj.data.update()


def fit_mushroom_hair(hair_obj):
    """Align the symmetrical Mushroom Bob snugly to the skull & bangs line matching Hair_WhiteBird."""
    _, mx, size, center = get_bbox(hair_obj)
    scale = 0.445 / max(size.z, 1e-5)
    sx, sy = scale * 0.945, scale * 1.086
    # Crown top at 1.702 (snug over 1.660 rest skull; bangs sit cleanly right above eyes matching WhiteBird!)
    bake_transform(
        hair_obj,
        Vector((sx, sy, scale)),
        Vector((-center.x * sx, -center.y * sy + 0.007, 1.702 - mx.z * scale)),
    )


def fit_anubis_mask(mask_obj):
    """Align the sculpted Obsidian-Gold Anubis mask flush with BaseBody_Mask's chin, eyes & cheek curve."""
    mn, mx, size, center = get_bbox(mask_obj)
    scale = 0.428 / max(size.z, 1e-5)
    sx, sy = scale * 1.091, scale * 1.24
    # Chin aligns flush with jaw in rest coordinates (1.246); nose at -0.192 so face plane sits flush at -0.168
    target_front_y = -0.192
    target_bottom_z = 1.246
    bake_transform(
        mask_obj,
        Vector((sx, sy, scale)),
        Vector((-center.x * sx, target_front_y - mn.y * sy, target_bottom_z - mn.z * scale)),
    )
    # Gentle parabolic cheek wrap matching BaseBody_Mask curvature so 3/4 & side views have zero gap
    for v in mask_obj.data.vertices:
        v.co.y += 1.05 * (v.co.x ** 2)
    mask_obj.data.update()


def fit_knight_sleeves(outfit, arm_obj):
    """Match the knight cuffs to the bare arms in the normalized 1.66 m rest pose."""
    # Centre of the gold band on the source garment, mirrored across X.
    cuff = Vector((0.250, 0.008, 0.960))
    upper = arm_obj.data.bones["UpperArm.L"]
    axis = (upper.tail_local - upper.head_local).normalized()
    # At the cuff the skin is slightly behind the arm bone's centreline.
    arm = upper.head_local + axis * 0.210 + Vector((0, 0.016, 0))
    shift = arm - cuff
    bm = bmesh.new()
    bm.from_mesh(outfit.data)
    deform = bm.verts.layers.deform.active
    for v in bm.verts:
        x, y, z = v.co
        if abs(x) <= 0.148 or z < 0.88:
            continue
        side = "L" if x > 0 else "R"
        along = (Vector((abs(x), y, z)) - upper.head_local).dot(axis)
        # Blend through the armpit, keeping the torso fixed and the entire hem rigid.
        sleeve = smoothstep(0.148, 0.188, abs(x))
        fit = sleeve * smoothstep(-0.025, 0.155, along)
        v.co += Vector((shift.x if x > 0 else -shift.x, shift.y, shift.z)) * fit

        # Nearest-body transfer can bind the inner cuff to the waist or thigh.
        influence = sleeve * smoothstep(-0.015, 0.095, along)
        if influence > 0:
            weights = v[deform]
            index = outfit.vertex_groups[f"UpperArm.{side}"].index
            blended = {i: w * (1.0 - influence) for i, w in weights.items()}
            blended[index] = blended.get(index, 0.0) + influence
            # glTF skinning uses four influences. Drop the weakest and renormalize.
            keep = sorted(blended, key=blended.get, reverse=True)[:4]
            total = sum(blended[i] for i in keep)
            weights.clear()
            for i in keep:
                if blended[i] > 0:
                    weights[i] = blended[i] / total
    bm.to_mesh(outfit.data)
    bm.free()
    outfit.data.update()


def fit_star_robe_sleeves(outfit, arm_obj):
    """Align Star Robe flared sleeves onto UpperArm bones and smooth lower skirt weights."""
    ub = arm_obj.data.bones["UpperArm.L"]
    u_axis = (ub.tail_local - ub.head_local).normalized()
    outer = [v.co.copy() for v in outfit.data.vertices if v.co.x > 0.25 and v.co.z > 0.86]
    cuff = sum(outer, Vector()) / max(len(outer), 1)
    arm_target = ub.head_local + u_axis * 0.195 + Vector((0.0, 0.014, 0.0))
    shift = arm_target - cuff

    bm = bmesh.new()
    bm.from_mesh(outfit.data)
    deform = bm.verts.layers.deform.active
    for v in bm.verts:
        x, y, z = v.co
        if abs(x) <= 0.145 or z < 0.84:
            continue
        side = "L" if x > 0 else "R"
        along = (Vector((abs(x), y, z)) - ub.head_local).dot(u_axis)
        sleeve = smoothstep(0.145, 0.195, abs(x)) * smoothstep(0.84, 0.90, z)
        fit = sleeve * smoothstep(-0.02, 0.14, along)
        v.co += Vector((shift.x if x > 0 else -shift.x, shift.y, shift.z)) * fit

        influence = sleeve * smoothstep(-0.015, 0.085, along)
        if influence > 0 and deform:
            weights = v[deform]
            idx = outfit.vertex_groups[f"UpperArm.{side}"].index
            blended = {i: w * (1.0 - influence) for i, w in weights.items()}
            blended[idx] = blended.get(idx, 0.0) + influence
            keep = sorted(blended, key=blended.get, reverse=True)[:4]
            total = sum(blended[i] for i in keep) or 1.0
            weights.clear()
            for i in keep:
                if blended[i] > 1e-4:
                    weights[i] = blended[i] / total

    # A continuous skirt cannot inherit the nearest foot's full rotation.
    # Keep the shoes on their original leg weights and blend across the
    # centre of the robe, including the gold border, from hip to hem.
    if deform is not None:
        hip, left, right = (outfit.vertex_groups[name].index for name in ('Hips', 'Thigh.L', 'Thigh.R'))
        for v in bm.verts:
            x, y, z = v.co
            if z >= 0.84:
                continue
            # The toes extend further forward than the upper boot. All
            # vertices below the gold hem belong to the shoes.
            boot = z < 0.085 or (z < 0.26 and 0.04 < abs(x) < 0.172 and -0.18 < y < 0.055)
            blend = smoothstep(0.84, 0.725, z)
            if boot:
                blend *= smoothstep(0.145, 0.26, z)
            if blend <= 0:
                continue
            amount = 0.36 * smoothstep(0.76, 0.28, z)
            side = smoothstep(-0.26, 0.26, x)
            weights = v[deform]
            mixed = {i: w * (1 - blend) for i, w in weights.items()}
            for index, fraction in ((hip, 1 - amount), (left, amount * side), (right, amount * (1 - side))):
                mixed[index] = mixed.get(index, 0) + blend * fraction
            keep = sorted(mixed, key=mixed.get, reverse=True)[:4]
            total = sum(mixed[i] for i in keep)
            weights.clear()
            for i in keep:
                if mixed[i] > 0:
                    weights[i] = mixed[i] / total

    bm.to_mesh(outfit.data)
    bm.free()
    outfit.data.update()


def split_shadow_body(shadow_obj, arm_obj):
    """Split ShadowBody into HeadArms and TorsoLegs along the exact same seam as BaseBody."""
    upper = arm_obj.data.bones["UpperArm.L"]
    axis = (upper.tail_local - upper.head_local).normalized()

    def exposed(p):
        if p.z >= 1.257:
            return True
        return (
            abs(p.x) > 0.20
            and p.z > 0.65
            and (Vector((abs(p.x), p.y, p.z)) - upper.head_local).dot(axis) >= 0.115
        )

    sh_head_arms = shadow_obj.copy()
    sh_head_arms.data = shadow_obj.data.copy()
    bpy.context.collection.objects.link(sh_head_arms)
    sh_head_arms.name = "ShadowBody_HeadArms"
    shadow_obj.name = "ShadowBody_TorsoLegs"

    for obj in (sh_head_arms, shadow_obj):
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        remove = [f for f in bm.faces if exposed(f.calc_center_median()) != (obj == sh_head_arms)]
        bmesh.ops.delete(bm, geom=remove, context='FACES')
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()
    return sh_head_arms, shadow_obj


def fit_outfit_sleeves(
    outfit,
    arm_obj,
    cuff_x_thresh=0.22,
    cuff_z_min=0.86,
    z_floor=0.84,
    arm_along=0.195,
    min_radius=0.075,
    smooth_skirt_z=None,
):
    """Align short sleeves onto UpperArm bones and optionally smooth lower skirt weights."""
    ub = arm_obj.data.bones["UpperArm.L"]
    u_axis = (ub.tail_local - ub.head_local).normalized()
    outer = [v.co.copy() for v in outfit.data.vertices if v.co.x > cuff_x_thresh and v.co.z > cuff_z_min]
    cuff = (sum(outer, Vector()) / len(outer)) if outer else Vector((0.25, 0.0, 0.98))
    arm_target = ub.head_local + u_axis * arm_along + Vector((0.0, 0.014, 0.0))
    shift = arm_target - cuff

    bm = bmesh.new()
    bm.from_mesh(outfit.data)
    deform = bm.verts.layers.deform.active
    for v in bm.verts:
        x, y, z = v.co
        if abs(x) <= 0.145 or z < z_floor:
            continue
        side = "L" if x > 0 else "R"
        along = (Vector((abs(x), y, z)) - ub.head_local).dot(u_axis)
        sleeve = smoothstep(0.145, 0.190, abs(x)) * smoothstep(z_floor, z_floor + 0.055, z)
        fit = sleeve * smoothstep(-0.035, 0.115, along)
        v.co += Vector((shift.x if x > 0 else -shift.x, shift.y, shift.z)) * fit

        p_new = Vector((abs(v.co.x), v.co.y, v.co.z))
        proj = ub.head_local + u_axis * max(0.0, (p_new - ub.head_local).dot(u_axis))
        radial = p_new - proj
        r_len = radial.length
        if r_len > 1e-4 and r_len < min_radius:
            push = (min_radius - r_len) * fit * 0.85
            rn = radial / r_len
            v.co += Vector((rn.x if x > 0 else -rn.x, rn.y, rn.z)) * push

        influence = sleeve * smoothstep(-0.025, 0.075, along)
        if influence > 0 and deform:
            weights = v[deform]
            idx = outfit.vertex_groups[f"UpperArm.{side}"].index
            blended = {i: w * (1.0 - influence) for i, w in weights.items()}
            blended[idx] = blended.get(idx, 0.0) + influence
            keep = sorted(blended, key=blended.get, reverse=True)[:4]
            total = sum(blended[i] for i in keep) or 1.0
            weights.clear()
            for i in keep:
                if blended[i] > 1e-4:
                    weights[i] = blended[i] / total

    if smooth_skirt_z is not None and deform:
        for _ in range(4):
            updates = []
            for v in bm.verts:
                if v.co.z > smooth_skirt_z or not v.link_edges:
                    continue
                acc = {}
                for g, w in v[deform].items():
                    acc[g] = acc.get(g, 0.0) + w * 0.55
                n = len(v.link_edges)
                for e in v.link_edges:
                    ov = e.other_vert(v)
                    for g, w in ov[deform].items():
                        acc[g] = acc.get(g, 0.0) + w * (0.45 / n)
                top4 = sorted(acc.items(), key=lambda kv: kv[1], reverse=True)[:4]
                tot = sum(w for _, w in top4) or 1.0
                updates.append((v, [(g, w / tot) for g, w in top4 if w > 1e-4]))
            for v, vals in updates:
                v[deform].clear()
                for g, w in vals:
                    v[deform][g] = w

    bm.to_mesh(outfit.data)
    bm.free()
    outfit.data.update()


def fit_acc_harp(harp_obj, arm_obj):
    """Mount the golden crescent harp diagonally across the character's back."""
    _, _, h_sz, h_ctr = get_bbox(harp_obj)
    h_scale = 0.56 / max(h_sz.z, 1e-5)
    rot_m = Euler((math.radians(6.0), math.radians(16.0), 0.0), 'XYZ').to_matrix().to_4x4()
    for v in harp_obj.data.vertices:
        p = rot_m @ ((v.co - h_ctr) * h_scale)
        v.co = p + Vector((0.02, 0.195, 0.96))
    harp_obj.data.update()
    assign_rigid_bone_weight(harp_obj, arm_obj, "Chest")


def fit_acc_scarf(scarf_obj, arm_obj):
    """Wrap the cream-gold knit scarf around the neck with tassels over the chest."""
    sc_min, sc_max, sc_sz, _ = get_bbox(scarf_obj)
    top_pts = [v.co for v in scarf_obj.data.vertices if v.co.z > sc_min.z + sc_sz.z * 0.65]
    ring_ctr = sum(top_pts, Vector()) / max(len(top_pts), 1)
    sc_scale = 0.46 / max(sc_sz.z, 1e-5)
    for v in scarf_obj.data.vertices:
        p = Vector((
            (v.co.x - ring_ctr.x) * sc_scale * 1.05,
            (v.co.y - ring_ctr.y) * sc_scale * 1.08,
            (v.co.z - sc_max.z) * sc_scale,
        ))
        v.co = p + Vector((0.0, -0.005, 1.255))
    scarf_obj.data.update()

    scarf_obj.parent = arm_obj
    mod = scarf_obj.modifiers.new("Armature", 'ARMATURE')
    mod.object = arm_obj
    vg_chest = scarf_obj.vertex_groups.new(name="Chest")
    vg_neck = scarf_obj.vertex_groups.new(name="Neck")
    for v in scarf_obj.data.vertices:
        nw = smoothstep(1.16, 1.24, v.co.z) * 0.45
        vg_chest.add([v.index], 1.0 - nw, 'REPLACE')
        if nw > 1e-4:
            vg_neck.add([v.index], nw, 'REPLACE')


def fit_acc_candle(candle_obj, arm_obj):
    """Place the sculpted glowing red Sky candle in Hand.R with an emissive flame tip."""
    c_min, _, c_sz, c_ctr = get_bbox(candle_obj)
    flame_z_cut = c_min.z + c_sz.z * 0.785

    # Assign a warm emissive flame material to the flame teardrop faces so Three.js Bloom lights it up!
    flame_mat = bpy.data.materials.new("SkyCandleFlame_Mat")
    flame_mat.use_backface_culling = True
    bsdf = next(n for n in flame_mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (1.0, 0.92, 0.62, 1.0)
    bsdf.inputs['Emission Color'].default_value = (1.0, 0.78, 0.34, 1.0)
    bsdf.inputs['Emission Strength'].default_value = 2.4
    bsdf.inputs['Roughness'].default_value = 0.25
    candle_obj.data.materials.append(flame_mat)
    flame_mat_idx = len(candle_obj.data.materials) - 1

    for poly in candle_obj.data.polygons:
        avg_z = sum(candle_obj.data.vertices[vi].co.z for vi in poly.vertices) / len(poly.vertices)
        if avg_z >= flame_z_cut:
            poly.material_index = flame_mat_idx

    c_scale = 0.23 / max(c_sz.z, 1e-5)
    hand_r = arm_obj.data.bones["Hand.R"]
    palm = hand_r.head_local.lerp(hand_r.tail_local, 0.48)
    candle_rot = Euler((math.radians(8.0), math.radians(37.0), 0.0), 'XYZ').to_matrix().to_4x4()
    for v in candle_obj.data.vertices:
        p = Vector((
            (v.co.x - c_ctr.x) * c_scale,
            (v.co.y - c_ctr.y) * c_scale,
            (v.co.z - (c_min.z + c_sz.z * 0.28)) * c_scale,
        ))
        v.co = (candle_rot @ p) + palm + Vector((0.012, -0.036, 0.010))
    candle_obj.data.update()
    assign_rigid_bone_weight(candle_obj, arm_obj, "Hand.R")


EYE_X = 0.072
EYE_Z = 1.410


def mask_depth(x, z):
    """Local fit to the porcelain surface surrounding both recessed eye sockets."""
    return -0.161 - 0.17 * (z - EYE_Z) + 2.25 * x**2 + 52 * x**4


def separate_mask(head_arms, arm_obj):
    """Use the original face island as a fitted, independently tintable mask."""
    bm = bmesh.new()
    bm.from_mesh(head_arms.data)
    # The face and scalp overlap along their two open rims but share no edges.
    for f in bm.faces:
        f.tag = False
    seed = min((v for v in bm.verts if v.co.z > 1.3), key=lambda v: v.co.y)
    island = [seed.link_faces[0]]
    island[0].tag = True
    for f in island:
        for edge in f.edges:
            for other in edge.link_faces:
                if not other.tag:
                    other.tag = True
                    island.append(other)
    vertices = {v for f in island for v in f.verts}
    if any(v.co.y > -0.07 for v in vertices):
        raise ValueError("Could not isolate the face from the scalp")
    for v in vertices:
        x, y, z = v.co
        r = math.hypot(abs(x) - EYE_X, z - EYE_Z)
        if r < 0.052:
            v.co.y += (mask_depth(x, z) - y) * (1 - smoothstep(0.034, 0.052, r))
        # Extend the forehead under the part in the bangs.
        lift = 0.036 * smoothstep(1.49, 1.56, z)
        v.co.z += lift
        v.co.y += lift * 0.34
    face = bm.copy()
    bmesh.ops.delete(face, geom=[f for f in face.faces if not f.tag], context='FACES')
    face.verts.layers.deform.remove(face.verts.layers.deform.active)
    mesh = bpy.data.meshes.new("PorcelainMask")
    face.to_mesh(mesh)
    face.free()
    bmesh.ops.delete(bm, geom=island, context='FACES')
    bm.to_mesh(head_arms.data)
    bm.free()
    mask = bpy.data.objects.new("BaseBody_Mask", mesh)
    bpy.context.collection.objects.link(mask)
    material = bpy.data.materials.new("SkyPorcelain")
    bsdf = next(n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (0.69, 0.64, 0.54, 1)
    bsdf.inputs['Roughness'].default_value = 0.72
    material.use_backface_culling = True
    mesh.materials.append(material)
    assign_rigid_bone_weight(mask, arm_obj, "Head")


def build_eyes(arm_obj):
    """Two shallow, front-facing ovals on the same surface as the mask."""
    verts, faces = [], []
    segments, rings = 48, 6
    for sign in (-1, 1):
        center = len(verts)
        cx = sign * EYE_X
        verts.append((cx, mask_depth(cx, EYE_Z) - 0.002, EYE_Z))
        for ring in range(1, rings + 1):
            r = ring / rings
            start = len(verts)
            for i in range(segments):
                a = math.tau * i / segments
                x = cx + 0.030 * r * math.cos(a)
                z = EYE_Z + 0.026 * r * math.sin(a)
                verts.append((x, mask_depth(x, z) - 0.002 + 0.001 * r * r, z))
                j, k = start + i, start + (i + 1) % segments
                if ring == 1:
                    faces.append((center, j, k))
                else:
                    faces.append((j - segments, j, k, k - segments))

    mesh = bpy.data.meshes.new("EyeSurfaces")
    mesh.from_pydata(verts, [], faces)
    mesh.shade_smooth()
    eyes = bpy.data.objects.new("BaseBody_Eyes", mesh)
    bpy.context.collection.objects.link(eyes)
    mat = bpy.data.materials.new("SkyNativeEyes_Mat")
    mat.use_backface_culling = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (1.0, 0.97, 0.88, 1.0)
    bsdf.inputs['Emission Color'].default_value = (1.0, 0.94, 0.78, 1.0)
    bsdf.inputs['Emission Strength'].default_value = 2.0
    mesh.materials.append(mat)
    assign_rigid_bone_weight(eyes, arm_obj, "Head")


def extend_neck(bm, groups):
    """Continue the bare neck loop down inside both collars, past the V opening."""
    # The lower lip of the mask is also an open edge, just above the neck.
    edges = [e for e in bm.edges if e.is_boundary and
             all(abs(v.co.z - 1.257) < 0.010 for v in e.verts)]
    if not edges or len({v for e in edges for v in e.verts}) != len(edges):
        raise ValueError("Expected a closed neck loop on BaseBody")
    uv = bm.loops.layers.uv.active
    deform = bm.verts.layers.deform.active
    chest, neck = groups["Chest"].index, groups["Neck"].index
    prev_cy = 0.027
    for z, radius, cy, neck_weight in [(1.235, 0.061, 0.022, 0.45),
                                        (1.195, 0.057, 0.015, 0.18),
                                        (1.105, 0.054, 0.012, 0.0)]:
        lower = {}
        for v in {v for e in edges for v in e.verts}:
            angle = math.atan2(v.co.y - prev_cy, v.co.x)
            p = bm.verts.new((radius * math.cos(angle), cy + radius * math.sin(angle), z))
            p[deform][chest] = 1.0 - neck_weight
            p[deform][neck] = neck_weight
            lower[v] = p
        next_edges = []
        for edge in edges:
            a = edge.link_loops[0]
            b = a.link_loop_next
            face = bm.faces.new((b.vert, a.vert, lower[a.vert], lower[b.vert]))
            face.smooth = True
            # Extend the skin UV at the cut without sampling the tunic below it.
            for loop, source in zip(face.loops, (b, a, a, b)):
                loop[uv].uv = source[uv].uv
            next_edges.append(face.loops[2].edge)
        edges = next_edges
        prev_cy = cy


def split_base_body_for_dressup(base_obj, arm_obj):
    """Cut one neck loop above the tunic, and two arm loops inside the sleeves."""
    upper = arm_obj.data.bones["UpperArm.L"]
    axis = (upper.tail_local - upper.head_local).normalized()

    def exposed(p):
        if p.z >= 1.257:
            return True
        # Bound the half-plane to the arms so no boots or trousers survive the cut.
        return (abs(p.x) > 0.20 and p.z > 0.65 and
                (Vector((abs(p.x), p.y, p.z)) - upper.head_local).dot(axis) >= 0.115)

    head_arms = base_obj.copy()
    head_arms.data = base_obj.data.copy()
    bpy.context.collection.objects.link(head_arms)
    head_arms.name = "BaseBody_HeadArms"
    base_obj.name = "BaseBody_TorsoLegs"
    for obj in (head_arms, base_obj):
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        remove = [f for f in bm.faces if exposed(f.calc_center_median()) != (obj == head_arms)]
        bmesh.ops.delete(bm, geom=remove, context='FACES')
        if obj == head_arms:
            extend_neck(bm, obj.vertex_groups)
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()

    separate_mask(head_arms, arm_obj)
    build_eyes(arm_obj)
    return head_arms, base_obj


def bake_animations(arm_obj):
    """
    Uses exact world-axis rotation conversion (bone.matrix_local) so EVERY limb bends
    in the anatomically exact world direction (never reversed knees or inverted L/R arms!).
    Character faces -Y in Blender (+Z in Three.js), +Z is Up, +X is Character's Left.
    World rotation conventions via wrot(bone, pitch_fwd_deg, yaw_left_deg, roll_ccw_deg):
      - pitch_fwd > 0: swings a downward limb FORWARD (-Y), or leans an upward torso FORWARD (-Y)!
      - yaw_left  > 0: rotates counter-clockwise around +Z (turning character toward their Left +X)!
      - roll_ccw  > 0: rotates around world -Y (tilts upward bone to +X, tilts downward bone to -X)!
    """
    from mathutils import Matrix

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='POSE')

    for pb in arm_obj.pose.bones:
        pb.rotation_mode = 'XYZ'

    if not arm_obj.animation_data:
        arm_obj.animation_data_create()

    # Precompute each bone's rest rotation matrix in armature space
    rest_rot = {b.name: b.matrix_local.to_3x3() for b in arm_obj.data.bones}

    def reset_pose():
        for pb in arm_obj.pose.bones:
            pb.location = (0, 0, 0)
            pb.rotation_euler = (0, 0, 0)
            pb.scale = (1, 1, 1)

    def wrot(bone_name: str, pitch_fwd_deg: float, yaw_left_deg: float = 0.0, roll_front_deg: float = 0.0):
        """Applies a crystal-clear world-axis rotation converted cleanly into the bone's local space!"""
        pb = arm_obj.pose.bones.get(bone_name)
        if not pb:
            return
        # World X (+X = char Left): right-hand rule around +X rotates -Z (down) toward +Y (back)
        # and +Z (up) toward -Y (forward)!
        # So to make pitch_fwd > 0 ALWAYS swing a downward limb FORWARD (-Y), we inspect bone Y direction:
        R = rest_rot[bone_name]
        bone_dir_z = (R @ Vector((0, 1, 0))).z
        # Around world +X: +angle moves +Z -> -Y (fwd) and -Z -> +Y (back).
        rx = math.radians(pitch_fwd_deg if bone_dir_z >= 0 else -pitch_fwd_deg)
        ry = math.radians(roll_front_deg)  # around world +Y
        rz = math.radians(yaw_left_deg)    # around world +Z
        W = Euler((rx, ry, rz), 'XYZ').to_matrix()
        # Local delta rotation = R^T * W * R
        L = R.transposed() @ W @ R
        pb.rotation_euler = L.to_euler('XYZ')

    def loc(bone_name, x, y, z):
        pb = arm_obj.pose.bones.get(bone_name)
        if pb:
            pb.location = (x, y, z)

    def key_all(frame):
        for pb in arm_obj.pose.bones:
            pb.keyframe_insert(data_path="rotation_euler", frame=frame)
            if pb.name == "Hips":
                pb.keyframe_insert(data_path="location", frame=frame)

    def finish_action(name: str, frame_end: int):
        act = arm_obj.animation_data.action
        act.name = name
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 1, act)
        strip.action_frame_start = 1
        strip.action_frame_end = frame_end
        arm_obj.animation_data.action = None

    # Helper for symmetric arm lowering from 40-deg A-Pose toward body sides:
    # Character Left arm (+X,-Z): rotating around +Y by +angle lowers it toward -Z (inward)!
    # Character Right arm (-X,-Z): rotating around +Y by -angle lowers it toward -Z (inward)!
    #Wait: right-hand rule around +Y (back): thumb=+Y, fingers curl from +Z -> +X -> -Z -> -X!
    # So +roll_front around +Y rotates +X (Left arm) DOWN toward -Z (closer to body)!!
    # And -roll_front around +Y rotates -X (Right arm) DOWN toward -Z (closer to body)!!

    # 1. IDLE (gentle breathing, arms lowered comfortably to sides, cape gently settled!)
    arm_obj.animation_data.action = bpy.data.actions.new("Idle")
    for f, phase in [(1, 0.0), (16, 0.5), (31, 1.0), (46, 0.5), (61, 0.0)]:
        reset_pose()
        b = math.sin(phase * math.pi)
        loc("Hips", 0, 0, b * 0.012)
        wrot("Spine", 1.5 - b * 1.5, 0, math.sin(f * 0.1) * 1.0)
        wrot("Chest", 1.0 - b * 1.8, 0, 0)
        wrot("Head", -1.5 + b * 2.2, math.sin(f * 0.1) * 2.5, 0)
        # Lower arms cleanly from A-pose toward sides (resting outside the cape)
        wrot("UpperArm.L", 1, 0, 32 - b * 2.0)
        wrot("UpperArm.R", 1, 0, -32 + b * 2.0)
        wrot("Forearm.L", 4, 0, 6)
        wrot("Forearm.R", 4, 0, -6)
        # Small flutter only, the shoulder openings already clear the arms.
        wrot("Cape_Side.L", -0.5 - b * 0.8, 0, -1.3 - b * 0.4)
        wrot("Cape_Side.R", -0.5 - b * 0.8, 0, 1.3 + b * 0.4)
        wrot("Cape_Back.L", -3.1 - b * 1.3, 0, -0.5)
        wrot("Cape_Back.C", -3.6 - b * 1.6, 0, 0)
        wrot("Cape_Back.R", -3.1 - b * 1.3, 0, 0.5)
        key_all(f)
    finish_action("Idle", 61)

    # 2. WALK (anatomically accurate stride + cape billows backward & flares with swinging arms!)
    arm_obj.animation_data.action = bpy.data.actions.new("Walk")
    for f, p in [(1, 0.0), (7, 0.5), (13, 1.0), (19, 1.5), (25, 2.0)]:
        reset_pose()
        s = math.sin(p * math.pi)   # 0, +1, 0, -1, 0
        c = math.cos(p * math.pi)   # +1, 0, -1, 0, +1
        bounce = abs(s) * 0.04 - 0.015

        loc("Hips", 0, 0, bounce)
        wrot("Hips", 4, c * 6, s * 2.5)
        wrot("Spine", 5, -c * 5, -s * 2)
        wrot("Chest", 4, -c * 7, 0)
        wrot("Head", -5 + abs(s) * 2.5, c * 3.5, 0)

        # Thigh: +pitch_fwd swings leg FORWARD (-Y); -pitch_fwd swings leg BACKWARD (+Y)
        # Shin:  NEGATIVE pitch_fwd bends knee BACKWARD (normal human knee!)
        l_thigh = c * 28.0
        r_thigh = -c * 28.0
        l_knee = -(max(0.0, -s * 44.0) + max(0.0, -c * 12.0))
        r_knee = -(max(0.0, s * 44.0) + max(0.0, c * 12.0))

        wrot("Thigh.L", l_thigh, 0, 0)
        wrot("Shin.L", l_knee, 0, 0)
        wrot("Foot.L", -l_thigh * 0.25 - l_knee * 0.2, 0, 0)

        wrot("Thigh.R", r_thigh, 0, 0)
        wrot("Shin.R", r_knee, 0, 0)
        wrot("Foot.R", -r_thigh * 0.25 - r_knee * 0.2, 0, 0)

        # Opposite arm swing (slightly tighter max back-swing to keep the elbows clear)
        wrot("UpperArm.L", -c * 18, 0, 29)
        wrot("Forearm.L", 16 + max(0.0, -c) * 14, 0, 4)
        wrot("UpperArm.R", c * 18, 0, -29)
        wrot("Forearm.R", 16 + max(0.0, c) * 14, 0, -4)

        # Cape dynamically billows behind walking character & clears back-swinging arms + legs!
        l_back_arm = max(0.0, c)   # >0 when Left arm swings backward
        r_back_arm = max(0.0, -c)  # >0 when Right arm swings backward
        wrot("Cape_Side.L", -5.2 - l_back_arm * 7.3, 0, -2 - l_back_arm * 1.3)
        wrot("Cape_Side.R", -5.2 - r_back_arm * 7.3, 0, 2 + r_back_arm * 1.3)
        wrot("Cape_Back.L", -9.4 - l_back_arm * 4.2 - abs(s) * 2.1, 0, -0.9)
        wrot("Cape_Back.C", -10.9 - abs(s) * 2.6, 0, s * 0.7)
        wrot("Cape_Back.R", -9.4 - r_back_arm * 4.2 - abs(s) * 2.1, 0, 0.9)
        key_all(f)
    finish_action("Walk", 25)

    # 3. JUMP (crouch -> airy Sky leap with majestic cape flare -> soft landing!)
    arm_obj.animation_data.action = bpy.data.actions.new("Jump")
    # Frame 1: Ground crouch anticipation
    reset_pose()
    loc("Hips", 0, 0, -0.09)
    wrot("Spine", 14, 0, 0); wrot("Chest", 10, 0, 0); wrot("Head", -10, 0, 0)
    wrot("Thigh.L", 28, 0, 0); wrot("Shin.L", -52, 0, 0); wrot("Foot.L", 22, 0, 0)
    wrot("Thigh.R", 28, 0, 0); wrot("Shin.R", -52, 0, 0); wrot("Foot.R", 22, 0, 0)
    wrot("UpperArm.L", -14, 0, 24); wrot("UpperArm.R", -14, 0, -24)
    wrot("Cape_Side.L", -7.3, 0, -2.5); wrot("Cape_Side.R", -7.3, 0, 2.5)
    wrot("Cape_Back.L", -9.4, 0, -1.1);  wrot("Cape_Back.C", -10.4, 0, 0); wrot("Cape_Back.R", -9.4, 0, 1.1)
    key_all(1)

    # Frame 12: Apex airy leap (arms spread and cape lifted)
    reset_pose()
    loc("Hips", 0, 0, 0.06)
    wrot("Spine", -8, 0, 0); wrot("Chest", -10, 0, 0); wrot("Head", -6, 0, 0)
    wrot("Thigh.L", 22, 0, 4);  wrot("Shin.L", -46, 0, 0); wrot("Foot.L", -18, 0, 0)
    wrot("Thigh.R", -12, 0, -4); wrot("Shin.R", -30, 0, 0); wrot("Foot.R", -20, 0, 0)
    wrot("UpperArm.L", 8, 0, -8); wrot("Forearm.L", 10, 0, -4)
    wrot("UpperArm.R", 8, 0, 8);  wrot("Forearm.R", 10, 0, 4)
    wrot("Cape_Side.L", -6.2, 0, -6.8); wrot("Cape_Side.R", -6.2, 0, 6.8)
    wrot("Cape_Back.L", -15.6, 0, -2.5); wrot("Cape_Back.C", -17.7, 0, 0); wrot("Cape_Back.R", -15.6, 0, 2.5)
    key_all(12)

    # Frame 22: Soft landing
    reset_pose()
    loc("Hips", 0, 0, -0.06)
    wrot("Spine", 10, 0, 0); wrot("Chest", 6, 0, 0)
    wrot("Thigh.L", 20, 0, 0); wrot("Shin.L", -36, 0, 0); wrot("Foot.L", 16, 0, 0)
    wrot("Thigh.R", 20, 0, 0); wrot("Shin.R", -36, 0, 0); wrot("Foot.R", 16, 0, 0)
    wrot("UpperArm.L", 6, 0, 26); wrot("UpperArm.R", 6, 0, -26)
    wrot("Cape_Side.L", -6.2, 0, -2.5); wrot("Cape_Side.R", -6.2, 0, 2.5)
    wrot("Cape_Back.L", -9.4, 0, -0.9);  wrot("Cape_Back.C", -10.4, 0, 0); wrot("Cape_Back.R", -9.4, 0, 0.9)
    key_all(22)

    # Frame 30: Back to idle
    reset_pose()
    wrot("UpperArm.L", 5, 0, 30); wrot("Forearm.L", 12, 0, 6)
    wrot("UpperArm.R", 5, 0, -30); wrot("Forearm.R", 12, 0, -6)
    wrot("Cape_Side.L", -2.1, 0, -0.9); wrot("Cape_Side.R", -2.1, 0, 0.9)
    wrot("Cape_Back.L", -3.1, 0, -0.5); wrot("Cape_Back.C", -3.6, 0, 0); wrot("Cape_Back.R", -3.1, 0, 0.5)
    key_all(30)
    finish_action("Jump", 30)

    # 4-7. STANCES (cape bones respond organically to each pose with the shoulders)
    def make_stance(name, pose_fn):
        arm_obj.animation_data.action = bpy.data.actions.new(name)
        for f, b in [(1, 0.0), (25, 1.0), (49, 0.0)]:
            reset_pose()
            loc("Hips", 0, 0, b * 0.01)
            pose_fn(b)
            key_all(f)
        finish_action(name, 49)

    # Confident (警惕抱胸)
    make_stance("Confident", lambda b: (
        wrot("Hips", 0, -10, 0), wrot("Chest", -3 - b * 1.5, -4, 0), wrot("Head", -3 + b * 2, 12, 2),
        wrot("UpperArm.L", 42, -20, 26), wrot("Forearm.L", 55, -58, 12),
        wrot("UpperArm.R", 38, 20, -26), wrot("Forearm.R", 52, 58, -12),
        wrot("Thigh.L", 6, 0, -4), wrot("Thigh.R", -5, 0, 3),
        wrot("Cape_Side.L", -3.1, 0, -2.2 - b * 0.4), wrot("Cape_Side.R", -3.1, 0, 2.2 + b * 0.4),
        wrot("Cape_Back.L", -4.2, 0, -0.7), wrot("Cape_Back.C", -4.7 - b * 1, 0, 0), wrot("Cape_Back.R", -4.2, 0, 0.7),
    ))
    # Sassy (俏皮叉腰: side wings flare cleanly over bent elbows!)
    make_stance("Sassy", lambda b: (
        wrot("Hips", 0, 10, 4), wrot("Spine", 2, 4, -4), wrot("Chest", -2 - b * 1.5, 4, -2),
        wrot("Head", 3 + b * 2, -12, -5),
        wrot("UpperArm.L", -4, 0, 10),  wrot("Forearm.L", 18, -32, 46),
        wrot("UpperArm.R", -4, 0, -10), wrot("Forearm.R", 18, 32, -46),
        wrot("Thigh.L", 8, 0, -5), wrot("Thigh.R", -4, 0, 3),
        wrot("Cape_Side.L", -5.2, 0, -3.6 - b * 0.4), wrot("Cape_Side.R", -5.2, 0, 3.6 + b * 0.4),
        wrot("Cape_Back.L", -5.2, 0, -1.1), wrot("Cape_Back.C", -5.7 - b * 1, 0, 0), wrot("Cape_Back.R", -5.2, 0, 1.1),
    ))
    # Scholar (学者背手: hands tucked neatly behind waist & cape lifted smoothly behind them!)
    make_stance("Scholar", lambda b: (
        wrot("Hips", 0, 6, 0), wrot("Chest", -2 - b * 1.5, 2, 0), wrot("Head", -2 + b * 2, -5, -2),
        wrot("UpperArm.L", -14, 10, 30), wrot("Forearm.L", -12, 26, 22),
        wrot("UpperArm.R", -14, -10, -30), wrot("Forearm.R", -12, -26, -22),
        wrot("Cape_Side.L", -9.4, 0, -2.5 - b * 0.3), wrot("Cape_Side.R", -9.4, 0, 2.5 + b * 0.3),
        wrot("Cape_Back.L", -13.5 - b * 1, 0, -1.1), wrot("Cape_Back.C", -14.6 - b * 1.3, 0, 0), wrot("Cape_Back.R", -13.5 - b * 1, 0, 1.1),
    ))
    # Pray (祈愿星光)
    make_stance("Pray", lambda b: (
        wrot("Spine", 4, 0, 0), wrot("Chest", 4 - b * 1.5, 0, 0), wrot("Head", 8 + b * 2, 0, -2),
        wrot("UpperArm.L", 46, -18, 24), wrot("Forearm.L", 48, -42, 16),
        wrot("UpperArm.R", 46, 18, -24), wrot("Forearm.R", 48, 42, -16),
        wrot("Cape_Side.L", -3.1, 0, -1.8 - b * 0.3), wrot("Cape_Side.R", -3.1, 0, 1.8 + b * 0.3),
        wrot("Cape_Back.L", -4.2, 0, -0.7), wrot("Cape_Back.C", -4.7 - b * 1, 0, 0), wrot("Cape_Back.R", -4.2, 0, 0.7),
    ))

    bpy.ops.object.mode_set(mode='OBJECT')


def bind_with_auto_weights(mesh_obj, arm_obj):
    bpy.ops.object.select_all(action='DESELECT')
    mesh_obj.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')


def transfer_weights_from_base(target_obj, base_obj, arm_obj):
    target_obj.vertex_groups.clear()
    for vg in base_obj.vertex_groups:
        target_obj.vertex_groups.new(name=vg.name)

    bpy.ops.object.select_all(action='DESELECT')
    target_obj.select_set(True)
    bpy.context.view_layer.objects.active = target_obj

    mod = target_obj.modifiers.new("WeightTransfer", type='DATA_TRANSFER')
    mod.object = base_obj
    mod.use_vert_data = True
    mod.data_types_verts = {'VGROUP_WEIGHTS'}
    mod.vert_mapping = 'NEAREST'
    bpy.ops.object.modifier_apply(modifier=mod.name)

    bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
    bpy.ops.object.vertex_group_smooth(group_select_mode='ALL', factor=0.55, repeat=3)
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)

    bpy.ops.object.select_all(action='DESELECT')
    target_obj.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.parent_set(type='ARMATURE')


def assign_rigid_bone_weight(target_obj, arm_obj, bone_name: str):
    target_obj.vertex_groups.clear()
    vg = target_obj.vertex_groups.new(name=bone_name)
    vg.add([v.index for v in target_obj.data.vertices], 1.0, 'REPLACE')

    bpy.ops.object.select_all(action='DESELECT')
    target_obj.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.parent_set(type='ARMATURE')


def render_closeup_checks(arm_obj, torso_legs_obj):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x = 640
    scene.render.resolution_y = 640
    world = bpy.data.worlds.new("CheckWorld")
    scene.world = world
    if world.node_tree:
        bg = world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs[0].default_value = (0.16, 0.19, 0.30, 1.0)
            bg.inputs[1].default_value = 1.25

    sun = bpy.data.lights.new("KeySun", type='SUN')
    sun.energy = 2.4
    sun_o = bpy.data.objects.new("KeySun", sun)
    sun_o.rotation_euler = (math.radians(42), math.radians(18), math.radians(-28))
    scene.collection.objects.link(sun_o)

    cam_d = bpy.data.cameras.new("CheckCam")
    cam_o = bpy.data.objects.new("CheckCam", cam_d)
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o

    def shoot(fname, pos, target):
        cam_o.location = Vector(pos)
        cam_o.rotation_euler = (Vector(target) - cam_o.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(PREVIEW_DIR, fname)
        bpy.ops.render.render(write_still=True)

    # Hide BaseBody_TorsoLegs just like Three.js does when Outfit_Knight is worn!
    torso_legs_obj.hide_render = True
    idle_act = bpy.data.actions.get("Idle")
    walk_act = bpy.data.actions.get("Walk")

    if idle_act:
        arm_obj.animation_data.action = idle_act
        scene.frame_set(16)
        bpy.context.view_layer.update()
        shoot("01_full_front.png", (0.18, -3.15, 1.05), (0, 0, 0.90))
        shoot("01b_full_side.png", (-2.95, -0.05, 1.02), (0, 0, 0.90))
        shoot("02_head_closeup.png", (0.05, -1.55, 1.48), (0, 0, 1.44))
        shoot("03_full_back.png", (-0.25, 3.15, 1.08), (0, 0, 0.90))

    if walk_act:
        arm_obj.animation_data.action = walk_act
        scene.frame_set(1)
        bpy.context.view_layer.update()
        shoot("04_walk_stride.png", (2.1, -2.2, 1.05), (0, 0, 0.85))

    scholar_act = bpy.data.actions.get("Scholar")
    if scholar_act:
        arm_obj.animation_data.action = scholar_act
        scene.frame_set(25)
        bpy.context.view_layer.update()
        shoot("05_scholar_back.png", (-1.55, 2.55, 1.38), (0, 0, 0.90))

    jump_act = bpy.data.actions.get("Jump")
    if jump_act:
        arm_obj.animation_data.action = jump_act
        scene.frame_set(12)
        bpy.context.view_layer.update()
        shoot("06_jump_apex.png", (-1.9, 2.35, 1.15), (0, 0, 0.90))
        shoot("06b_jump_front.png", (0.15, -3.15, 1.05), (0, 0, 0.90))

    torso_legs_obj.hide_render = False
    arm_obj.animation_data.action = None
    bpy.data.objects.remove(cam_o, do_unlink=True)
    bpy.data.objects.remove(sun_o, do_unlink=True)


def render_new_cosmetics_checks(arm_obj, torso_legs_obj, hair_wb, cape_wg, hair_mush, mask_anubis, cape_sakura):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [
        e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items
    ] else 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x = 640
    scene.render.resolution_y = 640

    sun = bpy.data.lights.new("NewSun", type='SUN')
    sun.energy = 2.4
    sun_o = bpy.data.objects.new("NewSun", sun)
    sun_o.rotation_euler = (math.radians(42), math.radians(18), math.radians(-28))
    scene.collection.objects.link(sun_o)

    cam_d = bpy.data.cameras.new("NewCam")
    cam_o = bpy.data.objects.new("NewCam", cam_d)
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o

    def shoot(fname, pos, target):
        cam_o.location = Vector(pos)
        cam_o.rotation_euler = (Vector(target) - cam_o.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(PREVIEW_DIR, fname)
        bpy.ops.render.render(write_still=True)

    torso_legs_obj.hide_render = True
    idle_act = bpy.data.actions.get("Idle")
    if idle_act:
        arm_obj.animation_data.action = idle_act
        scene.frame_set(16)
        bpy.context.view_layer.update()

    # Shot 1: Mushroom Hair + Sakura Cape (front & head close-up & back)
    hair_wb.hide_render = True
    cape_wg.hide_render = True
    if hair_mush:
        hair_mush.hide_render = False
    if cape_sakura:
        cape_sakura.hide_render = False
    if mask_anubis:
        mask_anubis.hide_render = True
    shoot("07_mushroom_sakura_front.png", (0.18, -3.15, 1.05), (0, 0, 0.90))
    shoot("07b_sakura_side.png", (-2.95, -0.05, 1.02), (0, 0, 0.90))
    shoot("08_mushroom_head_closeup.png", (0.08, -1.50, 1.48), (0, 0, 1.44))
    shoot("09_sakura_back.png", (-0.25, 3.15, 1.08), (0, 0, 0.90))

    # Shot 2: WhiteBird Hair + Anubis Gold Mask (head close-up, hiding BaseBody_Mask/Eyes just like Three.js)
    base_mask = bpy.data.objects.get("BaseBody_Mask")
    base_eyes = bpy.data.objects.get("BaseBody_Eyes")
    base_head_arms = bpy.data.objects.get("BaseBody_HeadArms")
    outfit_knight = bpy.data.objects.get("Outfit_Knight")
    star_robe = bpy.data.objects.get("Outfit_StarRobe")
    sh_head_arms = bpy.data.objects.get("ShadowBody_HeadArms")
    sh_torso_legs = bpy.data.objects.get("ShadowBody_TorsoLegs")
    cape_aurora = bpy.data.objects.get("Cape_Aurora")
    cape_manta = bpy.data.objects.get("Cape_Manta")

    hair_wb.hide_render = False
    if hair_mush:
        hair_mush.hide_render = True
    if mask_anubis:
        mask_anubis.hide_render = False
    if base_mask:
        base_mask.hide_render = True
    if base_eyes:
        base_eyes.hide_render = True
    shoot("10_anubis_mask_closeup.png", (0.12, -1.50, 1.44), (0, 0, 1.40))

    # Shot 3: Star Robe + Aurora Cape / Manta Cape (front & back)
    if mask_anubis:
        mask_anubis.hide_render = True
    if base_mask:
        base_mask.hide_render = False
    if base_eyes:
        base_eyes.hide_render = False
    if cape_sakura:
        cape_sakura.hide_render = True
    if outfit_knight:
        outfit_knight.hide_render = True
    if star_robe:
        star_robe.hide_render = False
        shoot("11_star_robe_front.png", (0.18, -3.15, 1.05), (0, 0, 0.88))
        if cape_aurora:
            cape_aurora.hide_render = False
            shoot("12_aurora_cape_front.png", (0.18, -3.15, 1.05), (0, 0, 0.88))
            cape_aurora.hide_render = True
        if cape_manta:
            cape_manta.hide_render = False
            shoot("13_manta_cape_front.png", (0.18, -3.15, 1.05), (0, 0, 0.88))
            shoot("14_manta_cape_back.png", (-0.25, 3.15, 1.08), (0, 0, 0.88))
            cape_manta.hide_render = True
        star_robe.hide_render = True

    # Shot 4: ShadowBody standalone + with WhiteBird hair
    if sh_head_arms and sh_torso_legs:
        if base_head_arms:
            base_head_arms.hide_render = True
        if base_mask:
            base_mask.hide_render = True
        if base_eyes:
            base_eyes.hide_render = True
        sh_head_arms.hide_render = False
        sh_torso_legs.hide_render = False
        shoot("15_shadow_whitebird.png", (0.18, -3.15, 1.05), (0, 0, 0.88))
        sh_head_arms.hide_render = True
        sh_torso_legs.hide_render = True
        if base_head_arms:
            base_head_arms.hide_render = False

    # Shot 5: Traveler Outfit + Scarf + Harp, and Winter Outfit + Candle
    outfit_traveler = bpy.data.objects.get("Outfit_Traveler")
    outfit_winter = bpy.data.objects.get("Outfit_Winter")
    acc_harp = bpy.data.objects.get("Acc_Harp")
    acc_scarf = bpy.data.objects.get("Acc_Scarf")
    acc_candle = bpy.data.objects.get("Acc_Candle")

    if base_mask:
        base_mask.hide_render = False
    if base_eyes:
        base_eyes.hide_render = False
    if outfit_traveler:
        outfit_traveler.hide_render = False
        if acc_scarf:
            acc_scarf.hide_render = False
        shoot("16_traveler_scarf.png", (0.18, -3.10, 1.05), (0, 0, 0.88))
        if acc_scarf:
            acc_scarf.hide_render = True
        if acc_harp:
            acc_harp.hide_render = False
            shoot("18_harp_back.png", (-0.25, 3.10, 1.05), (0, 0, 0.88))
            acc_harp.hide_render = True
        outfit_traveler.hide_render = True

    if outfit_winter:
        outfit_winter.hide_render = False
        if acc_candle:
            acc_candle.hide_render = False
        shoot("17_winter_candle.png", (0.18, -3.10, 1.05), (0, 0, 0.88))
        if acc_candle:
            acc_candle.hide_render = True
        outfit_winter.hide_render = True

    # Restore visibility
    if outfit_knight:
        outfit_knight.hide_render = False
    if base_mask:
        base_mask.hide_render = False
    if base_eyes:
        base_eyes.hide_render = False
    hair_wb.hide_render = False
    cape_wg.hide_render = False
    torso_legs_obj.hide_render = False
    arm_obj.animation_data.action = None
    bpy.data.objects.remove(cam_o, do_unlink=True)
    bpy.data.objects.remove(sun_o, do_unlink=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Import & normalize BaseBody (pristine 21k quad topology)
    base_obj = import_and_prepare_mesh(
        os.path.join(RAW_DIR, "base_skykid.glb"),
        "BaseBody_Full",
        target_polys=None,
        roughness=0.72,
        metalness=0.02,
        tex_size=1024,
    )
    b_min, b_max, b_sz, b_ctr = get_bbox(base_obj)
    b_scale = TARGET_HEIGHT / max(b_sz.z, 1e-5)
    bake_transform(
        base_obj,
        Vector((b_scale, b_scale, b_scale)),
        Vector((-b_ctr.x * b_scale, -b_ctr.y * b_scale, -b_min.z * b_scale)),
    )
    _, _, b_sz, _ = get_bbox(base_obj)
    H = b_sz.z

    # 2. Build Armature & bind BaseBody BEFORE splitting (so weights are 100% seamless across split boundary!)
    arm_obj = build_sky_armature(base_obj)
    bind_with_auto_weights(base_obj, arm_obj)
    bpy.ops.object.select_all(action='DESELECT')
    base_obj.select_set(True)
    bpy.context.view_layer.objects.active = base_obj
    bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)

    # 3. Import, smooth-decimate & align Outfit_Knight (transfer weights from FULL base_obj first!)
    outfit_obj = import_and_prepare_mesh(
        os.path.join(RAW_DIR, "outfit_knight.glb"),
        "Outfit_Knight",
        target_polys=44000,
        roughness=0.76,
        metalness=0.06,
        tex_size=1536,
    )
    o_min, o_max, o_sz, o_ctr = get_bbox(outfit_obj)
    o_scale_z = (H * 0.748) / max(o_sz.z, 1e-5)
    bake_transform(
        outfit_obj,
        Vector((o_scale_z,) * 3),
        Vector((-o_ctr.x * o_scale_z, -o_ctr.y * o_scale_z + 0.008, -o_min.z * o_scale_z)),
    )
    transfer_weights_from_base(outfit_obj, base_obj, arm_obj)

    # 3b. Import & align Outfit_StarRobe (xingchenchangpao.glb) BEFORE splitting BaseBody!
    star_robe_path = os.path.join(RAW_DIR, "xingchenchangpao.glb")
    star_robe_obj = None
    if os.path.exists(star_robe_path):
        star_robe_obj = import_and_prepare_mesh(
            star_robe_path,
            "Outfit_StarRobe",
            target_polys=56000,
            roughness=0.74,
            metalness=0.10,
            tex_size=1536,
        )
        sr_min, sr_max, sr_sz, sr_ctr = get_bbox(star_robe_obj)
        sr_scale_z = (H * 0.748) / max(sr_sz.z, 1e-5)
        bake_transform(
            star_robe_obj,
            Vector((sr_scale_z,) * 3),
            Vector((-sr_ctr.x * sr_scale_z, -sr_ctr.y * sr_scale_z + 0.008, -sr_min.z * sr_scale_z)),
        )
        transfer_weights_from_base(star_robe_obj, base_obj, arm_obj)
        fit_star_robe_sleeves(star_robe_obj, arm_obj)

    # 3b2. Import & align Outfit_Traveler (liantiyi.glb) BEFORE splitting BaseBody!
    traveler_path = os.path.join(RAW_DIR, "liantiyi.glb")
    traveler_obj = None
    if os.path.exists(traveler_path):
        traveler_obj = import_and_prepare_mesh(
            traveler_path,
            "Outfit_Traveler",
            target_polys=28000,
            roughness=0.78,
            metalness=0.04,
            tex_size=1024,
        )
        t_min, _, t_sz, t_ctr = get_bbox(traveler_obj)
        t_scale_z = (H * 0.748) / max(t_sz.z, 1e-5)
        t_scale_xy = t_scale_z * 1.05
        bake_transform(
            traveler_obj,
            Vector((t_scale_xy, t_scale_xy, t_scale_z)),
            Vector((-t_ctr.x * t_scale_xy, -t_ctr.y * t_scale_xy + 0.008, -t_min.z * t_scale_z)),
        )
        transfer_weights_from_base(traveler_obj, base_obj, arm_obj)
        fit_outfit_sleeves(
            traveler_obj,
            arm_obj,
            cuff_x_thresh=0.22,
            cuff_z_min=0.88,
            z_floor=0.84,
            arm_along=0.195,
            min_radius=0.074,
            smooth_skirt_z=None,
        )

    # 3b3. Import & align Outfit_Winter (shengdanfu.glb) BEFORE splitting BaseBody!
    winter_path = os.path.join(RAW_DIR, "shengdanfu.glb")
    winter_obj = None
    if os.path.exists(winter_path):
        winter_obj = import_and_prepare_mesh(
            winter_path,
            "Outfit_Winter",
            target_polys=32000,
            roughness=0.80,
            metalness=0.04,
            tex_size=1024,
        )
        w_min, _, w_sz, w_ctr = get_bbox(winter_obj)
        w_scale_z = (H * 0.752) / max(w_sz.z, 1e-5)
        w_scale_xy = w_scale_z * 1.04
        bake_transform(
            winter_obj,
            Vector((w_scale_xy, w_scale_xy, w_scale_z)),
            Vector((-w_ctr.x * w_scale_xy, -w_ctr.y * w_scale_xy + 0.006, -w_min.z * w_scale_z)),
        )
        transfer_weights_from_base(winter_obj, base_obj, arm_obj)
        fit_outfit_sleeves(
            winter_obj,
            arm_obj,
            cuff_x_thresh=0.23,
            cuff_z_min=0.86,
            z_floor=0.76,
            arm_along=0.198,
            min_radius=0.080,
            smooth_skirt_z=0.76,
        )

    # 3c. Import & rig ShadowBody (heijinguangzai.glb) BEFORE splitting BaseBody so forearms & hands bind 1:1!
    shadow_path = os.path.join(RAW_DIR, "heijinguangzai.glb")
    sh_head_arms_obj = None
    sh_torso_legs_obj = None
    if os.path.exists(shadow_path):
        shadow_full = import_and_prepare_mesh(
            shadow_path,
            "ShadowBody_Full",
            target_polys=24000,
            roughness=0.66,
            metalness=0.14,
            tex_size=1024,
        )
        sh_min, sh_max, sh_sz, sh_ctr = get_bbox(shadow_full)
        sh_scale = H / max(sh_sz.z, 1e-5)
        bake_transform(
            shadow_full,
            Vector((sh_scale, sh_scale, sh_scale)),
            Vector((-sh_ctr.x * sh_scale, -sh_ctr.y * sh_scale, -sh_min.z * sh_scale)),
        )
        transfer_weights_from_base(shadow_full, base_obj, arm_obj)
        sh_head_arms_obj, sh_torso_legs_obj = split_shadow_body(shadow_full, arm_obj)

    # Now cleanly split BaseBody into Head+Arms (always shown) & Torso+Legs (hidden when Outfit is worn!)
    fit_knight_sleeves(outfit_obj, arm_obj)
    head_arms_obj, torso_legs_obj = split_base_body_for_dressup(base_obj, arm_obj)

    # 4. Import, smooth-decimate & align Hair_WhiteBird cleanly centered with BOTH eyes unobstructed!
    hair_obj = import_and_prepare_mesh(
        os.path.join(RAW_DIR, "hair_whitebird.glb"),
        "Hair_WhiteBird",
        target_polys=20000,
        roughness=0.78,
        metalness=0.0,
        tex_size=1024,
    )
    fit_white_bird(hair_obj)
    assign_rigid_bone_weight(hair_obj, arm_obj, "Head")

    # 4b. Import & align Hair_Mushroom (02_hair_mushroom.glb) if present
    mushroom_path = os.path.join(RAW_DIR, "02_hair_mushroom.glb")
    mushroom_obj = None
    if os.path.exists(mushroom_path):
        mushroom_obj = import_and_prepare_mesh(
            mushroom_path,
            "Hair_Mushroom",
            target_polys=18000,
            roughness=0.78,
            metalness=0.0,
            tex_size=1024,
        )
        fit_mushroom_hair(mushroom_obj)
        assign_rigid_bone_weight(mushroom_obj, arm_obj, "Head")

    # 4c. Import & align Mask_AnubisGold (mask_anubis_gold.glb) if present
    anubis_path = os.path.join(RAW_DIR, "mask_anubis_gold.glb")
    anubis_obj = None
    if os.path.exists(anubis_path):
        anubis_obj = import_and_prepare_mesh(
            anubis_path,
            "Mask_AnubisGold",
            target_polys=16000,
            roughness=0.52,
            metalness=0.18,
            tex_size=1024,
        )
        fit_anubis_mask(anubis_obj)
        assign_rigid_bone_weight(anubis_obj, arm_obj, "Head")

    extra_neck_pairs = [(sh_head_arms_obj, sh_torso_legs_obj)] if sh_head_arms_obj else []
    fit_neck(arm_obj, head_arms_obj, torso_legs_obj, extra_pairs=extra_neck_pairs)

    # 5. Fit all four source meshes in the same space. Depth is the placement
    # of the asset origin, not a scale factor. The sculpts have different pivots.
    torso_parts = [o for o in (torso_legs_obj, outfit_obj, star_robe_obj, traveler_obj, winter_obj) if o is not None]
    body = torso_surface(*torso_parts)
    cape_obj = load_cape('cape_whitegold.glb', 'Cape_WhiteGold', 0.92, 0.015, 54000, body, arm_obj)
    sakura_obj = load_cape('03_cape_sakura.glb', 'Cape_Sakura', 0.84, -0.003, 48000, body, arm_obj,
                           metalness=0.04, optional=True)
    aurora_obj = load_cape('siye.glb', 'Cape_Aurora', 0.80, 0.0, 48000, body, arm_obj,
                           roughness=0.72, optional=True)
    manta_obj = load_cape('yaokun.glb', 'Cape_Manta', 0.94, 0.025, 52000, body, arm_obj,
                          roughness=0.72, optional=True)

    # 5b. Import & rig sculpted accessories (Harp, Scarf, Candle)
    harp_path = os.path.join(RAW_DIR, "shuqin.glb")
    harp_obj = None
    if os.path.exists(harp_path):
        harp_obj = import_and_prepare_mesh(
            harp_path,
            "Acc_Harp",
            target_polys=14000,
            roughness=0.45,
            metalness=0.22,
            tex_size=512,
        )
        fit_acc_harp(harp_obj, arm_obj)

    scarf_path = os.path.join(RAW_DIR, "weijin.glb")
    scarf_obj = None
    if os.path.exists(scarf_path):
        scarf_obj = import_and_prepare_mesh(
            scarf_path,
            "Acc_Scarf",
            target_polys=18000,
            roughness=0.82,
            metalness=0.05,
            tex_size=1024,
        )
        fit_acc_scarf(scarf_obj, arm_obj)

    candle_path = os.path.join(RAW_DIR, "lazhu.glb")
    candle_obj = None
    if os.path.exists(candle_path):
        candle_obj = import_and_prepare_mesh(
            candle_path,
            "Acc_Candle",
            target_polys=10000,
            roughness=0.62,
            metalness=0.02,
            tex_size=512,
        )
        fit_acc_candle(candle_obj, arm_obj)

    # 6. Bake all 7 NLA animations
    bake_animations(arm_obj)

    # 7. Render close-up verification shots
    if "--previews" in sys.argv:
        os.makedirs(PREVIEW_DIR, exist_ok=True)
        alt_meshes = [
            m for m in (
                mushroom_obj,
                anubis_obj,
                sakura_obj,
                star_robe_obj,
                traveler_obj,
                winter_obj,
                sh_head_arms_obj,
                sh_torso_legs_obj,
                aurora_obj,
                manta_obj,
                harp_obj,
                scarf_obj,
                candle_obj,
            )
            if m is not None
        ]
        # Hide alternate cosmetics during default WhiteBird+WhiteGold preview shots
        for m in alt_meshes:
            m.hide_render = True
        render_closeup_checks(arm_obj, torso_legs_obj)
        # Render verification shots for the newly added cosmetics!
        if alt_meshes:
            render_new_cosmetics_checks(
                arm_obj, torso_legs_obj, hair_obj, cape_obj, mushroom_obj, anubis_obj, sakura_obj
            )
        for m in alt_meshes:
            m.hide_render = False
    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)

    # 8. Export unified compressed GLB
    bpy.ops.object.select_all(action='SELECT')
    export_kwargs = dict(
        filepath=OUT_GLB,
        export_format='GLB',
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_skins=True,
        export_animations=True,
        export_nla_strips=True,
        export_image_format='WEBP',
        export_image_quality=85,
    )
    try:
        bpy.ops.export_scene.gltf(**export_kwargs)
    except TypeError:
        export_kwargs.pop('export_image_quality', None)
        export_kwargs['export_image_format'] = 'JPEG'
        bpy.ops.export_scene.gltf(**export_kwargs)

    size_mb = os.path.getsize(OUT_GLB) / (1024 * 1024)
    print(f"[SUCCESS] Exported polished rigged GLB: {OUT_GLB} ({size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
