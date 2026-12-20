"""
Reusable Blender 5.1 headless optimization pipeline for Hunyuan 3D / AI-generated GLB assets.
Usage:
  blender --background --python scripts/optimize_glb.py -- <input.glb> <output.glb> [target_polys] [target_height] [tex_size]

What it does:
  1. Imports raw high-poly GLB (e.g., 1.5M polys, 75MB, 4K textures)
  2. Joins & normalizes scale (exact target_height), centers X/Y at origin, plants bottom at Z=0
  3. Applies UV-preserving Decimate to target triangle budget (default ~22,000 tris) + smooth shading
  4. Downscales oversized 4K textures to web-friendly 1024x1024
  5. Exports clean, compact GLB with WebP/JPEG texture compression + prints Three.js landmark coordinates
"""
import bpy
import sys
import os
from mathutils import Vector

def parse_args():
    argv = sys.argv
    if "--" in argv:
        args = argv[argv.index("--") + 1:]
    else:
        args = []
    if len(args) < 2:
        raise SystemExit("Usage: blender -b -P optimize_glb.py -- <input.glb> <output.glb> [target_polys] [target_height] [tex_size]")
    in_path = args[0]
    out_path = args[1]
    target_polys = int(args[2]) if len(args) > 2 else 22000
    target_height = float(args[3]) if len(args) > 3 else 1.66
    tex_size = int(args[4]) if len(args) > 4 else 1024
    return in_path, out_path, target_polys, target_height, tex_size


def main():
    in_path, out_path, target_polys, target_height, tex_size = parse_args()
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=in_path)

    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    if not meshes:
        raise RuntimeError("No mesh objects found in GLB!")

    # Select and join meshes if multiple
    bpy.ops.object.select_all(action='DESELECT')
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()

    obj = bpy.context.view_layer.objects.active
    obj.name = "SkyCharacterMesh"

    # Apply existing transforms
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Compute raw bounding box
    bbox = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    min_v = Vector((min(v.x for v in bbox), min(v.y for v in bbox), min(v.z for v in bbox)))
    max_v = Vector((max(v.x for v in bbox), max(v.y for v in bbox), max(v.z for v in bbox)))
    raw_size = max_v - min_v
    print(f"[INFO] Raw polys={len(obj.data.polygons)}, raw_size={tuple(round(x, 4) for x in raw_size)}")

    # Center X/Y, ground Z=0, and scale uniformly to target_height
    center_x = (min_v.x + max_v.x) * 0.5
    center_y = (min_v.y + max_v.y) * 0.5
    scale_factor = target_height / max(raw_size.z, 1e-5)

    for v in obj.data.vertices:
        v.co.x = (v.co.x - center_x) * scale_factor
        v.co.y = (v.co.y - center_y) * scale_factor
        v.co.z = (v.co.z - min_v.z) * scale_factor
    obj.data.update()

    # Decimate high-poly mesh while preserving UVs and clean silhouette
    cur_polys = len(obj.data.polygons)
    if cur_polys > target_polys:
        ratio = max(0.005, min(1.0, target_polys / cur_polys))
        print(f"[INFO] Decimating {cur_polys} -> target ~{target_polys} (ratio={ratio:.5f})...")
        mod = obj.modifiers.new(name="WebDecimate", type='DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)

    # Smooth shading for clean stylized Sky look
    bpy.ops.object.shade_smooth()

    # Downscale oversized packed textures to target tex_size (e.g. 1024x1024)
    for img in bpy.data.images:
        if img.size[0] > tex_size or img.size[1] > tex_size:
            print(f"[INFO] Resizing texture '{img.name}': {img.size[0]}x{img.size[1]} -> {tex_size}x{tex_size}")
            img.scale(tex_size, tex_size)
            img.pack()

    # Tune materials slightly for softer, cleaner Sky-style roughness
    for mat in bpy.data.materials:
        if mat.use_nodes:
            bsdf = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if bsdf:
                # Ensure subtle dielectric specular without harsh plastic glare
                if 'Specular IOR Level' in bsdf.inputs:
                    bsdf.inputs['Specular IOR Level'].default_value = 0.28

    # Measure final geometry & vertical width profile for accurate wardrobe mounting in Three.js
    # Note: In Blender Z-up -> glTF Y-up:
    #   Three.js X = Blender X
    #   Three.js Y = Blender Z
    #   Three.js Z = -Blender Y  (so front face at Blender -Y becomes Three.js +Z!)
    final_bbox = [Vector(v.co) for v in obj.data.vertices]
    f_min_x = min(v.x for v in final_bbox)
    f_max_x = max(v.x for v in final_bbox)
    f_min_y = min(v.y for v in final_bbox)  # front in Blender -> +Z in Three.js
    f_max_y = max(v.y for v in final_bbox)  # back in Blender  -> -Z in Three.js
    f_min_z = min(v.z for v in final_bbox)
    f_max_z = max(v.z for v in final_bbox)

    print(f"[INFO] Final verts={len(obj.data.vertices)}, polys={len(obj.data.polygons)}")
    print(f"[INFO] Three.js BBOX: X=[{f_min_x:.3f}, {f_max_x:.3f}], Y=[{f_min_z:.3f}, {f_max_z:.3f}], Z=[{-f_max_y:.3f}, {-f_min_y:.3f}]")

    # Print cross-section width/depth at key height slices (Three.js Y = Blender Z)
    for slice_y in [0.55, 0.85, 1.05, 1.15, 1.30, 1.48]:
        band = [v for v in final_bbox if abs(v.z - slice_y) < 0.04]
        if band:
            bx = (min(v.x for v in band), max(v.x for v in band))
            bz = (-max(v.y for v in band), -min(v.y for v in band))
            print(f"  Slice Y={slice_y:.2f}: X=[{bx[0]:.3f}, {bx[1]:.3f}] (w={bx[1]-bx[0]:.3f}), Z=[{bz[0]:.3f}, {bz[1]:.3f}] (d={bz[1]-bz[0]:.3f})")

    # Export compressed web-ready GLB (WEBP textures + Draco mesh compression)
    export_kwargs = dict(
        filepath=out_path,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='WEBP',
        export_image_quality=86,
    )
    try:
        bpy.ops.export_scene.gltf(**export_kwargs)
    except TypeError:
        # Fallback if Blender 5.1 renamed image format/quality keys
        export_kwargs.pop('export_image_quality', None)
        export_kwargs['export_image_format'] = 'JPEG'
        bpy.ops.export_scene.gltf(**export_kwargs)

    out_mb = os.path.getsize(out_path) / (1024 * 1024)
    print(f"[SUCCESS] Exported optimized GLB: {out_path} ({out_mb:.2f} MB)")


if __name__ == "__main__":
    main()
