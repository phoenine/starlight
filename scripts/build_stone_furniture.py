"""Build three original, lightweight Sky-style stone furniture GLBs.

Run with Blender 5.1 in background:
  blender --background --factory-startup --python scripts/build_stone_furniture.py

Outputs (public/models/props):
  stone_table.glb  - round star-chart pedestal table
  stone_bench.glb  - backless carved stone bench
  stone_stool.glb  - octagonal stone stool

The meshes are authored here from primitives, so no third-party geometry is
involved. They intentionally use neutral materials: SceneElements.ts tints
stone and inlays per realm to sit in the existing palettes. No textures, no
skeletons and no animations keep them tiny enough for the diorama budget.
"""

from __future__ import annotations

import math
from pathlib import Path

import bpy


ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "models" / "props"


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for block in (bpy.data.meshes, bpy.data.curves, bpy.data.cameras, bpy.data.lights):
        for item in list(block):
            block.remove(item)


def make_material(name: str, color: tuple[float, float, float], roughness: float,
                  metallic: float = 0.0, emission: float = 0.0) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = (*color, 1.0)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission > 0:
        bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission
    return mat


def finish(obj: bpy.types.Object, name: str, material: bpy.types.Material,
           bevel: float = 0.0, smooth: bool = True) -> bpy.types.Object:
    obj.name = name
    obj.data.materials.append(material)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    if bevel > 0:
        mod = obj.modifiers.new("SoftCarvedEdges", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(24)
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if smooth:
        for poly in obj.data.polygons:
            poly.use_smooth = True
    return obj


def cylinder(name: str, radius: float, depth: float, z: float, vertices: int,
             material: bpy.types.Material, bevel: float = 0.0,
             radius_top: float | None = None) -> bpy.types.Object:
    if radius_top is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth,
                                            end_fill_type="NGON", location=(0, 0, z))
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius,
                                        radius2=radius_top, depth=depth,
                                        end_fill_type="NGON", location=(0, 0, z))
    return finish(bpy.context.object, name, material, bevel)


def box(name: str, size: tuple[float, float, float], loc: tuple[float, float, float],
        material: bpy.types.Material, bevel: float = 0.04) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.object
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, name, material, bevel)


def torus(name: str, major: float, minor: float, z: float, material: bpy.types.Material,
          major_segments: int = 40, minor_segments: int = 6) -> bpy.types.Object:
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor,
                                    major_segments=major_segments,
                                    minor_segments=minor_segments, location=(0, 0, z))
    return finish(bpy.context.object, name, material, smooth=True)


def join(parts: list[bpy.types.Object], name: str) -> bpy.types.Object:
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    bpy.context.scene.cursor.location = (0.0, 0.0, 0.0)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    return obj


def export_glb(name: str) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    path = OUT_DIR / f"{name}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        export_animations=False,
    )
    print(f"[STONE] {name}: {path.stat().st_size:,} bytes")


def build_table() -> None:
    reset_scene()
    stone = make_material("Stone", (0.68, 0.68, 0.64), 0.82)
    rune = make_material("RuneInlay", (0.94, 0.76, 0.38), 0.38, 0.25, 0.35)

    body = [
        cylinder("Foot", 0.48, 0.12, 0.06, 32, stone, 0.035),
        cylinder("Pedestal", 0.36, 0.6, 0.42, 32, stone, 0.035, radius_top=0.25),
        cylinder("Capital", 0.52, 0.1, 0.75, 32, stone, 0.028),
        cylinder("TableTop", 0.94, 0.16, 0.86, 40, stone, 0.045),
    ]
    inlays = [
        torus("OuterStarRing", 0.64, 0.025, 0.944, rune, 48, 6),
        torus("InnerStarRing", 0.27, 0.018, 0.944, rune, 32, 6),
    ]
    # Eight small diamonds between the two rings give the tabletop a star-chart rhythm.
    for i in range(8):
        a = (i / 8) * math.tau
        bpy.ops.mesh.primitive_cube_add(size=1, location=(math.cos(a) * 0.455, math.sin(a) * 0.455, 0.951))
        gem = bpy.context.object
        gem.dimensions = (0.115, 0.115, 0.026)
        gem.rotation_euler.z = a + math.pi * 0.25
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        inlays.append(finish(gem, f"StarMark{i}", rune, 0.012))

    join(body, "TableStone")
    join(inlays, "TableInlays")
    export_glb("stone_table")


def build_bench() -> None:
    reset_scene()
    stone = make_material("Stone", (0.68, 0.68, 0.64), 0.84)
    rune = make_material("RuneInlay", (0.94, 0.76, 0.38), 0.4, 0.22, 0.3)

    body = [
        box("Seat", (1.34, 0.46, 0.17), (0, 0, 0.435), stone, 0.06),
        box("FootLeft", (0.34, 0.36, 0.35), (-0.42, 0, 0.175), stone, 0.055),
        box("FootRight", (0.34, 0.36, 0.35), (0.42, 0, 0.175), stone, 0.055),
    ]
    inlays = [
        torus("LeftStarRing", 0.125, 0.022, 0.526, rune, 24, 6),
        torus("RightStarRing", 0.125, 0.022, 0.526, rune, 24, 6),
    ]
    for index, x in enumerate((-0.42, 0.42)):
        inlays[index].location.x = x
    join(body, "BenchStone")
    join(inlays, "BenchInlays")
    export_glb("stone_bench")


def build_stool() -> None:
    reset_scene()
    stone = make_material("Stone", (0.68, 0.68, 0.64), 0.84)
    rune = make_material("RuneInlay", (0.94, 0.76, 0.38), 0.4, 0.22, 0.3)

    body = [
        cylinder("Base", 0.24, 0.26, 0.13, 24, stone, 0.032, radius_top=0.31),
        cylinder("Seat", 0.36, 0.17, 0.345, 24, stone, 0.055),
    ]
    inlays = [torus("SeatStarRing", 0.18, 0.024, 0.436, rune, 28, 6)]
    join(body, "StoolStone")
    join(inlays, "StoolInlays")
    export_glb("stone_stool")


def main() -> None:
    build_table()
    build_bench()
    build_stool()


if __name__ == "__main__":
    main()
