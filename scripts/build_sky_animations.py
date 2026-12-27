"""Bake curated Moveset Free & Retarget animations onto SkyArmature -> public/models/sky_animations.glb."""
import argparse
import math
import os
import sys
import bpy
from mathutils import Quaternion, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE_GLB = os.path.join(ROOT, "public", "models", "sky_rigged_wardrobe.glb")
OUT_GLB = os.path.join(ROOT, "public", "models", "sky_animations.glb")
DEFAULT_EXT_DIR = os.path.join(ROOT, "raw-assets", "animations")

# (moveset library item, target clip name)
MOVESET_CLIPS = [
    ("act|walk@brisk", "WalkBrisk"),
    ("act|walk@weary", "WalkWeary"),
    ("act|run", "Run"),
    ("act|sprint", "Sprint"),
    ("act|fall_loop", "Fall"),
    ("act|crouch", "Crouch"),
    ("act|crawl", "Crawl"),
    ("act|heart_hands", "HeartHands"),
    ("act|peace_sign", "PeaceSign"),
    ("act|fist_pump", "Cheer"),
    ("act|flex_muscles", "Flex"),
    ("act|dab", "Dab"),
    ("act|dance_sway", "DanceSway"),
    ("act|dance_slow", "DanceSlow"),
    ("act|dance_clap", "DanceClap"),
    ("act|dance_disco", "DanceDisco"),
    ("act|dance_bounce", "DanceBounce"),
    ("act|dance_twist", "DanceTwist"),
]

# Mapping from Moveset's baked action names to clean Three.js clip names
MOVESET_RENAME_MAP = {
    "walk_brisk": "WalkBrisk",
    "walk_weary": "WalkWeary",
    "run_normal": "Run",
    "sprint_normal": "Sprint",
    "fall_loop_normal": "Fall",
    "crouch_normal": "Crouch",
    "crawl_normal": "Crawl",
    "heart_hands": "HeartHands",
    "peace_sign": "PeaceSign",
    "fist_pump": "Cheer",
    "flex_muscles": "Flex",
    "dab": "Dab",
    "dance_sway": "DanceSway",
    "dance_slow": "DanceSlow",
    "dance_clap": "DanceClap",
    "dance_disco": "DanceDisco",
    "dance_bounce": "DanceBounce",
    "dance_twist": "DanceTwist",
}

KAYKIT_CLIP_FILTER = {
    "Sit_Floor_Idle": "SitFloor",
    "Lie_Idle": "LieDown",
    "Death_A": "Faint",
    "Hit_A": "Startled",
    "Interact": "Interact",
    "Spellcast_Raise": "CastLight",
    "PickUp": "PickUp",
}

# Bone mapping from KayKit Rig_Medium (and Mixamo-like) bone names to SkyArmature
KAYKIT_TO_SKY_BONES = {
    "hips": "Hips",
    "pelvis": "Hips",
    "spine": "Spine",
    "chest": "Chest",
    "upperchest": "Chest",
    "neck": "Neck",
    "head": "Head",
    "shoulder.l": "Shoulder.L",
    "shoulder_l": "Shoulder.L",
    "upperarm.l": "UpperArm.L",
    "upperarm_l": "UpperArm.L",
    "lowerarm.l": "Forearm.L",
    "lowerarm_l": "Forearm.L",
    "forearm.l": "Forearm.L",
    "hand.l": "Hand.L",
    "hand_l": "Hand.L",
    "shoulder.r": "Shoulder.R",
    "shoulder_r": "Shoulder.R",
    "upperarm.r": "UpperArm.R",
    "upperarm_r": "UpperArm.R",
    "lowerarm.r": "Forearm.R",
    "lowerarm_r": "Forearm.R",
    "forearm.r": "Forearm.R",
    "hand.r": "Hand.R",
    "hand_r": "Hand.R",
    "upperleg.l": "Thigh.L",
    "upperleg_l": "Thigh.L",
    "thigh.l": "Thigh.L",
    "lowerleg.l": "Shin.L",
    "lowerleg_l": "Shin.L",
    "shin.l": "Shin.L",
    "foot.l": "Foot.L",
    "foot_l": "Foot.L",
    "upperleg.r": "Thigh.R",
    "upperleg_r": "Thigh.R",
    "thigh.r": "Thigh.R",
    "lowerleg.r": "Shin.R",
    "lowerleg_r": "Shin.R",
    "shin.r": "Shin.R",
    "foot.r": "Foot.R",
    "foot_r": "Foot.R",
}


def clear_existing_animations(arm_obj):
    if arm_obj.animation_data:
        arm_obj.animation_data.action = None
        for track in list(arm_obj.animation_data.nla_tracks):
            arm_obj.animation_data.nla_tracks.remove(track)
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)


def preserve_sky_neck(arm_obj, action):
    """Keep Sky's forward neck offset without changing Moveset's head direction."""
    neck = arm_obj.pose.bones["Neck"]
    head = arm_obj.pose.bones["Head"]
    # Moveset aims both bones up the same axis. On Sky, the diagonal Neck
    # also positions the skull, so straightening it lifts and retracts the head.
    rest = neck.bone.matrix_local.to_quaternion().rotation_difference(
        head.bone.matrix_local.to_quaternion()
    )
    curves = action.layers[0].strips[0].channelbags[0].fcurves

    def rotation_curves(bone):
        path = bone.path_from_id("rotation_quaternion")
        return [curves.find(path, index=i) for i in range(4)]

    neck_curves = rotation_curves(neck)
    head_curves = rotation_curves(head)
    if None in neck_curves + head_curves:
        raise ValueError(f"{action.name}: missing baked Neck/Head rotation")

    # Transfer the neck rotation into Head's rest space. Sample all keys
    # before editing, including Moveset's final loop key beyond frame_range.
    samples = []
    for key in head_curves[0].keyframe_points:
        frame = key.co.x
        n = Quaternion([fc.evaluate(frame) for fc in neck_curves])
        h = Quaternion([fc.evaluate(frame) for fc in head_curves])
        q = (rest.inverted() @ n @ rest @ h).normalized()
        if samples and q.dot(samples[-1]) < 0:
            q.negate()
        samples.append(q)

    for i, fc in enumerate(head_curves):
        for key, q in zip(fc.keyframe_points, samples, strict=True):
            key.co.y = q[i]
        fc.update()
    for fc in neck_curves:
        curves.remove(fc)


def bake_moveset_clips(arm_obj) -> dict[str, bpy.types.Action]:
    """Use Moveset Free add-on to map SkyArmature and bake curated procedural clips."""
    bpy.context.view_layer.objects.active = arm_obj
    arm_obj.select_set(True)

    g = bpy.context.scene.gait
    g.travel = False
    g.root_motion = False
    bpy.context.scene.render.fps = 24

    bpy.ops.gait.map_guess()
    bpy.ops.gait.map_use(on=True)
    bpy.ops.gait.create()

    for lib_item, _ in MOVESET_CLIPS:
        res = bpy.ops.gait.lib_add(item=lib_item)
        if 'FINISHED' not in res:
            print(f"[WARN] gait.lib_add skipped {lib_item}: {res}")

    bpy.ops.gait.bake()

    # Reset pose & collect only our curated renamed actions
    if arm_obj.animation_data:
        arm_obj.animation_data.action = None
    for pb in arm_obj.pose.bones:
        pb.matrix_basis.identity()

    kept: dict[str, bpy.types.Action] = {}
    for src_name, dst_name in MOVESET_RENAME_MAP.items():
        act = bpy.data.actions.get(src_name)
        if act:
            preserve_sky_neck(arm_obj, act)
            act.name = dst_name
            act.use_fake_user = True
            kept[dst_name] = act
        else:
            print(f"[WARN] Expected Moveset action '{src_name}' not found")

    # Remove auxiliary Moveset actions (walk_normal, idle_normal, etc.)
    for act in list(bpy.data.actions):
        if act.name not in kept:
            bpy.data.actions.remove(act)

    return kept


def retarget_external_animations(arm_obj, ext_dir: str, clip_filter: dict[str, str] | None = None) -> dict[str, bpy.types.Action]:
    """
    Import external GLB/GLTF/FBX rigs from ext_dir and retarget their animations onto SkyArmature
    using rest-pose offset bone constraints + visual keying bake.
    """
    if not ext_dir or not os.path.isdir(ext_dir):
        return {}

    retargeted: dict[str, bpy.types.Action] = {}
    files = []
    for root_d, _, names in os.walk(ext_dir):
        for fn in sorted(names):
            low = fn.lower()
            if low.endswith((".glb", ".gltf", ".fbx")):
                files.append(os.path.join(root_d, fn))

    if not files:
        return retargeted

    for fpath in files:
        before_objs = set(bpy.data.objects)
        before_acts = set(bpy.data.actions)
        low = fpath.lower()
        if low.endswith((".glb", ".gltf")):
            bpy.ops.import_scene.gltf(filepath=fpath)
        else:
            bpy.ops.import_scene.fbx(filepath=fpath)

        new_objs = [o for o in bpy.data.objects if o not in before_objs]
        src_arms = [o for o in new_objs if o.type == 'ARMATURE']
        new_acts = [a for a in bpy.data.actions if a not in before_acts]

        if not src_arms or not new_acts:
            for o in new_objs:
                if o.name in bpy.data.objects:
                    bpy.data.objects.remove(o, do_unlink=True)
            continue

        src_arm = src_arms[0]
        # Build source->target bone map by normalized name
        src_by_norm = {b.name.lower().split(":")[-1]: b.name for b in src_arm.data.bones}
        pairs = []
        for norm_src, sky_name in KAYKIT_TO_SKY_BONES.items():
            if norm_src in src_by_norm and sky_name in arm_obj.data.bones:
                pairs.append((src_by_norm[norm_src], sky_name))

        if len(pairs) < 8:
            print(f"[SKIP] {os.path.basename(fpath)}: only {len(pairs)} matched bones")
            for o in new_objs:
                if o.name in bpy.data.objects:
                    bpy.data.objects.remove(o, do_unlink=True)
            continue

        # Compute rest-pose bone-to-bone rotation offset in world space (armature rest)
        bpy.context.view_layer.update()
        src_world_rot = src_arm.matrix_world.to_3x3()
        dst_world_rot = arm_obj.matrix_world.to_3x3()

        for act in new_acts:
            if clip_filter:
                matched_name = None
                act_low = act.name.lower()
                # Exact match first (so Death_A doesn't match Death_A_Pose)
                for key, out_name in clip_filter.items():
                    if act_low == key.lower() or act_low.endswith("|" + key.lower()):
                        matched_name = out_name
                        break
                if not matched_name:
                    continue
                target_name = matched_name
            else:
                target_name = f"Ext_{act.name}"

            if target_name in retargeted:
                continue

            # Rename source action temporarily so target_name is free for out_act
            if act.name == target_name:
                act.name = f"__src_{act.name}"

            src_arm.animation_data_create()
            src_arm.animation_data.action = act
            f_start = max(1, int(round(act.frame_range[0])))
            f_end = max(f_start + 1, int(round(act.frame_range[1])))

            # Measure rest rotations at frame 0 (rest pose)
            rest_src = {s_b: (src_world_rot @ src_arm.data.bones[s_b].matrix_local.to_3x3()) for s_b, _ in pairs}
            rest_dst = {d_b: (dst_world_rot @ arm_obj.data.bones[d_b].matrix_local.to_3x3()) for _, d_b in pairs}
            rest_offset = {d_b: rest_src[s_b].inverted() @ rest_dst[d_b] for s_b, d_b in pairs}

            # Bake frame-by-frame onto SkyArmature
            out_act = bpy.data.actions.new(target_name)
            out_act.use_fake_user = True
            arm_obj.animation_data_create()
            arm_obj.animation_data.action = out_act

            for pb in arm_obj.pose.bones:
                pb.rotation_mode = 'QUATERNION'
                pb.matrix_basis.identity()

            src_hips_name = next((s for s, d in pairs if d == "Hips"), None)
            src_hips_rest_z = src_arm.data.bones[src_hips_name].head_local.z if src_hips_name else 1.0
            dst_hips_rest_z = arm_obj.data.bones["Hips"].head_local.z
            hip_scale = dst_hips_rest_z / max(src_hips_rest_z, 1e-4)

            prev_quats = {}
            for frame in range(f_start, f_end + 1):
                bpy.context.scene.frame_set(frame)
                bpy.context.view_layer.update()

                # Apply world rotation deltas from source pose bones to SkyArmature pose bones
                for s_b, d_b in pairs:
                    spb = src_arm.pose.bones[s_b]
                    dpb = arm_obj.pose.bones[d_b]
                    src_pose_w = src_world_rot @ spb.matrix.to_3x3()
                    desired_w = src_pose_w @ rest_offset[d_b]
                    if dpb.parent:
                        parent_w = dst_world_rot @ dpb.parent.matrix.to_3x3()
                        parent_rest_local = dpb.parent.bone.matrix_local.to_3x3().inverted() @ dpb.bone.matrix_local.to_3x3()
                        basis_m = (parent_w @ parent_rest_local).inverted() @ desired_w
                    else:
                        basis_m = (dst_world_rot @ dpb.bone.matrix_local.to_3x3()).inverted() @ desired_w

                    q = basis_m.to_quaternion()
                    if d_b in prev_quats and q.dot(prev_quats[d_b]) < 0:
                        q.negate()
                    prev_quats[d_b] = q.copy()
                    dpb.rotation_quaternion = q
                    dpb.keyframe_insert("rotation_quaternion", frame=frame - f_start + 1)

                if src_hips_name:
                    spb_h = src_arm.pose.bones[src_hips_name]
                    delta_world = (src_arm.matrix_world @ spb_h.matrix.translation) - (src_arm.matrix_world @ spb_h.bone.head_local)
                    hips_pb = arm_obj.pose.bones["Hips"]
                    local_delta = hips_pb.bone.matrix_local.to_3x3().inverted() @ (dst_world_rot.inverted() @ (delta_world * hip_scale))
                    hips_pb.location = local_delta
                    hips_pb.keyframe_insert("location", frame=frame - f_start + 1)

            retargeted[target_name] = out_act
            print(f"[RETARGET] {act.name} -> {target_name} ({f_end - f_start + 1} frames)")

        # Cleanup imported rig & unused actions
        for o in new_objs:
            if o.name in bpy.data.objects:
                bpy.data.objects.remove(o, do_unlink=True)
        for a in new_acts:
            if a.name in bpy.data.actions and a.name not in retargeted:
                bpy.data.actions.remove(a)

    if arm_obj.animation_data:
        arm_obj.animation_data.action = None
    for pb in arm_obj.pose.bones:
        pb.matrix_basis.identity()

    return retargeted


def bake_cape_clearance(arm_obj, actions):
    """Make imported clips lift the rear panels when an arm or knee swings back."""
    bones = arm_obj.pose.bones
    chest = bones["Chest"]
    panels = [b for b in bones if b.name.startswith("Cape_")]
    if not panels:
        return
    axes = {b.name: b.bone.matrix_local.to_quaternion().inverted() for b in panels}
    for action in actions.values():
        arm_obj.animation_data.action = action
        first, last = map(round, action.frame_range)
        for frame in range(first, last + 1):
            bpy.context.scene.frame_set(frame)
            # Compare against the cape in chest space, regardless of body lean or turns.
            to_rest = chest.bone.matrix_local @ chest.matrix.inverted()
            reach = {}
            for side in ("L", "R"):
                elbow = to_rest @ bones["Forearm." + side].head
                wrist = to_rest @ bones["Hand." + side].head
                knee = to_rest @ bones["Shin." + side].head
                reach[side] = max(0.0, 1.45 * (elbow.y - 0.053),
                                  wrist.y - 0.095, 0.52 * (knee.y - 0.105))
            peak = max(reach.values())
            for b in panels:
                side = b.name[-1]
                amount = 0.55 * peak if side == "C" else 0.85 * reach[side] + 0.15 * peak
                amount = min(0.42, amount)
                local = axes[b.name]
                b.rotation_mode = 'QUATERNION'
                b.rotation_quaternion = Quaternion(local @ Vector((1, 0, 0)), amount * 1.55)
                b.location = local @ Vector((0, amount * 0.70, amount * 0.20))
                b.keyframe_insert("rotation_quaternion", frame=frame)
                b.keyframe_insert("location", frame=frame)
    arm_obj.animation_data.action = None


def push_actions_to_nla(arm_obj, actions: dict[str, bpy.types.Action]):
    arm_obj.animation_data_create()
    arm_obj.animation_data.action = None
    for track in list(arm_obj.animation_data.nla_tracks):
        arm_obj.animation_data.nla_tracks.remove(track)

    for name, act in sorted(actions.items()):
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = name
        start_f = int(round(act.frame_range[0]))
        end_f = max(start_f + 1, int(round(act.frame_range[1])))
        strip = track.strips.new(name, start_f, act)
        strip.action_frame_start = start_f
        strip.action_frame_end = end_f


def render_previews(arm_obj, actions: dict[str, bpy.types.Action], out_dir: str):
    os.makedirs(out_dir, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [
        e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items
    ] else 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512

    world = bpy.data.worlds.new("AnimPreviewWorld")
    world.use_nodes = True
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.17, 0.21, 0.34, 1.0)
        bg.inputs[1].default_value = 1.35

    sun_data = bpy.data.lights.new("PreviewSun", type='SUN')
    sun_data.energy = 2.5
    sun_obj = bpy.data.objects.new("PreviewSun", sun_data)
    sun_obj.rotation_euler = (math.radians(40), math.radians(16), math.radians(-26))
    scene.collection.objects.link(sun_obj)

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    cam_obj.location = Vector((1.1, -2.95, 1.12))
    cam_obj.rotation_euler = (Vector((0.0, 0.0, 0.86)) - cam_obj.location).to_track_quat('-Z', 'Y').to_euler()

    # Hide BaseBody_TorsoLegs so Outfit_Knight looks clean just like in Three.js
    for obj in bpy.data.objects:
        if obj.type == 'MESH' and 'torsolegs' in obj.name.lower():
            obj.hide_render = True

    samples = [
        ("Run", 5),
        ("HeartHands", 36),
        ("DanceDisco", 24),
        ("Dab", 30),
        ("DanceSway", 24),
        ("Cheer", 25),
        ("SitFloor", 10),
        ("LieDown", 10),
        ("Faint", 18),
        ("CastLight", 18),
        ("Interact", 15),
        ("PickUp", 15),
    ]
    for name, frame in samples:
        act = actions.get(name)
        if not act:
            continue
        if name in ("LieDown", "Faint"):
            cam_obj.location = Vector((2.6, -1.3, 0.95))
            cam_obj.rotation_euler = (Vector((0.0, 0.0, 0.25)) - cam_obj.location).to_track_quat('-Z', 'Y').to_euler()
        else:
            cam_obj.location = Vector((1.1, -2.95, 1.12))
            cam_obj.rotation_euler = (Vector((0.0, 0.0, 0.86)) - cam_obj.location).to_track_quat('-Z', 'Y').to_euler()
        arm_obj.animation_data.action = act
        scene.frame_set(min(frame, int(act.frame_range[1])))
        bpy.context.view_layer.update()
        scene.render.filepath = os.path.join(out_dir, f"{name}.png")
        bpy.ops.render.render(write_still=True)

    arm_obj.animation_data.action = None
    bpy.data.objects.remove(cam_obj, do_unlink=True)
    bpy.data.objects.remove(sun_obj, do_unlink=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--ext-dir", default=DEFAULT_EXT_DIR)
    parser.add_argument("--previews", default="")
    args = parser.parse_args(argv)

    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.ops.import_scene.gltf(filepath=BASE_GLB)

    arm_obj = next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)
    if not arm_obj:
        raise RuntimeError(f"SkyArmature not found in {BASE_GLB}")

    clear_existing_animations(arm_obj)
    actions = bake_moveset_clips(arm_obj)

    ext_actions = retarget_external_animations(arm_obj, args.ext_dir, KAYKIT_CLIP_FILTER)
    actions.update(ext_actions)
    bake_cape_clearance(arm_obj, actions)

    if args.previews:
        render_previews(arm_obj, actions, args.previews)

    push_actions_to_nla(arm_obj, actions)

    # Export armature-only GLB so it stays ~250KB and pairs 1:1 with sky_rigged_wardrobe.glb!
    for obj in list(bpy.data.objects):
        if obj != arm_obj:
            bpy.data.objects.remove(obj, do_unlink=True)

    bpy.ops.object.select_all(action='DESELECT')
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj

    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format='GLB',
        export_yup=True,
        export_animations=True,
        export_nla_strips=True,
        use_selection=True,
    )

    size_kb = os.path.getsize(OUT_GLB) / 1024
    print(f"[SUCCESS] Exported {len(actions)} Sky animations -> {OUT_GLB} ({size_kb:.1f} KB)")
    print("[CLIPS]", ", ".join(sorted(actions.keys())))


if __name__ == "__main__":
    main()
