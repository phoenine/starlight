"""Optimize sculpted Sky scene landmarks from raw-assets/ into web-ready GLBs in public/models/."""
import os
import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(ROOT, "raw-assets")
OUT_DIR = os.path.join(ROOT, "public", "models")

LANDMARKS = [
    {
        "src": "landmark_home_portal.glb",
        "dst": "landmark_home_portal.glb",
        "name": "Landmark_HomePortal",
        "target_polys": 26000,
        "target_height": 3.55,
        "ground_bottom": True,
        "roughness": 0.84,
        "metalness": 0.04,
        "tex_size": 1024,
    },
    {
        "src": "landmark_prairie_temple.glb",
        "dst": "landmark_prairie_temple.glb",
        "name": "Landmark_PrairieTemple",
        "target_polys": 34000,
        "target_height": 7.2,
        "ground_bottom": False,
        "roughness": 0.80,
        "metalness": 0.05,
        "tex_size": 1024,
    },
]


def clean_material(obj, roughness=0.82, metalness=0.04, tex_size=1024):
    for mat in obj.data.materials:
        if not mat or not mat.node_tree:
            continue
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if bsdf:
            for inp_name in ('Normal', 'Metallic', 'Roughness'):
                if inp_name in bsdf.inputs:
                    for link in list(bsdf.inputs[inp_name].links):
                        nt.links.remove(link)
            if 'Metallic' in bsdf.inputs:
                bsdf.inputs['Metallic'].default_value = metalness
            if 'Roughness' in bsdf.inputs:
                bsdf.inputs['Roughness'].default_value = roughness
            if 'Specular IOR Level' in bsdf.inputs:
                bsdf.inputs['Specular IOR Level'].default_value = 0.2

        used = set()
        for link in nt.links:
            if link.from_node.type == 'TEX_IMAGE' and link.from_node.image:
                used.add(link.from_node.image)
        for img in used:
            if img.size[0] > tex_size or img.size[1] > tex_size:
                img.scale(tex_size, tex_size)
                img.pack()

        for node in list(nt.nodes):
            if node.type == 'TEX_IMAGE' and not any(o.is_linked for o in node.outputs):
                nt.nodes.remove(node)


def optimize_one(cfg: dict):
    src_path = os.path.join(RAW_DIR, cfg["src"])
    if not os.path.exists(src_path):
        print(f"[SKIP] Missing {src_path}")
        return

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src_path)
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    if not meshes:
        raise RuntimeError(f"No meshes in {src_path}")

    bpy.ops.object.select_all(action='DESELECT')
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()

    obj = bpy.context.view_layer.objects.active
    obj.name = cfg["name"]
    obj.parent = None
    for o in list(bpy.data.objects):
        if o != obj:
            bpy.data.objects.remove(o, do_unlink=True)

    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Decimate high-poly Hunyuan scan cleanly
    polys = len(obj.data.polygons)
    if polys > cfg["target_polys"]:
        dec = obj.modifiers.new("Decimate", 'DECIMATE')
        dec.ratio = cfg["target_polys"] / float(polys)
        bpy.ops.object.modifier_apply(modifier=dec.name)

    for p in obj.data.polygons:
        p.use_smooth = True

    clean_material(obj, cfg["roughness"], cfg["metalness"], cfg["tex_size"])

    # Normalize scale & pivot
    pts = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    sz = mx - mn
    ctr = (mn + mx) * 0.5
    s = cfg["target_height"] / max(sz.z, 1e-5)

    obj.scale = (s, s, s)
    z_off = -mn.z * s if cfg["ground_bottom"] else -ctr.z * s
    obj.location = (-ctr.x * s, -ctr.y * s, z_off)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    os.makedirs(OUT_DIR, exist_ok=True)
    out_path = os.path.join(OUT_DIR, cfg["dst"])
    export_kwargs = dict(
        filepath=out_path,
        export_format='GLB',
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='WEBP',
        export_image_quality=82,
    )
    try:
        bpy.ops.export_scene.gltf(**export_kwargs)
    except TypeError:
        export_kwargs.pop('export_image_quality', None)
        export_kwargs['export_image_format'] = 'JPEG'
        bpy.ops.export_scene.gltf(**export_kwargs)

    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"[SUCCESS] {cfg['src']} ({polys:,} -> {len(obj.data.polygons):,} polys) -> {out_path} ({size_kb:.1f} KB)")


def main():
    for cfg in LANDMARKS:
        optimize_one(cfg)


if __name__ == "__main__":
    main()
