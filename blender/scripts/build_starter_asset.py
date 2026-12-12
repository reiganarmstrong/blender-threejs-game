"""
Procedural Blender (bpy) script that builds a starter stylized beacon pedestal,
saves the .blend source file, and exports a Three.js-ready .glb asset.

Run via:
  blender --background --factory-startup --python blender/scripts/build_starter_asset.py
"""

from pathlib import Path
import math
import bpy


REPO_ROOT = Path(__file__).resolve().parents[2]
BLEND_OUT = REPO_ROOT / "blender" / "sources" / "starter_beacon.blend"
GLB_OUT = REPO_ROOT / "public" / "assets" / "models" / "starter_beacon.glb"


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_material(
    name: str,
    base_color: tuple[float, float, float, float],
    metallic: float = 0.0,
    roughness: float = 0.5,
    emission_color: tuple[float, float, float, float] | None = None,
    emission_strength: float = 0.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is None:
        raise RuntimeError("Principled BSDF node not found")

    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission_color is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = emission_color
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def assign_material(obj: bpy.types.Object, mat: bpy.types.Material) -> None:
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)


def add_bevel(obj: bpy.types.Object, width: float = 0.03, segments: int = 2) -> None:
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def build_beacon() -> None:
    clear_scene()

    stone_mat = make_material(
        "DarkStone",
        base_color=(0.14, 0.17, 0.24, 1.0),
        metallic=0.1,
        roughness=0.78,
    )
    brass_mat = make_material(
        "BrushedGold",
        base_color=(0.82, 0.62, 0.28, 1.0),
        metallic=0.88,
        roughness=0.28,
    )
    crystal_mat = make_material(
        "BeaconCrystalMat",
        base_color=(0.12, 0.78, 0.96, 1.0),
        metallic=0.1,
        roughness=0.15,
        emission_color=(0.18, 0.82, 1.0, 1.0),
        emission_strength=3.5,
    )

    # Stepped octagonal base
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=8, radius=1.15, depth=0.28, location=(0.0, 0.0, 0.14)
    )
    base_lower = bpy.context.active_object
    base_lower.name = "BaseLower"
    assign_material(base_lower, stone_mat)
    add_bevel(base_lower, width=0.03, segments=2)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=8, radius=0.82, depth=0.32, location=(0.0, 0.0, 0.44)
    )
    base_upper = bpy.context.active_object
    base_upper.name = "BaseUpper"
    assign_material(base_upper, stone_mat)
    add_bevel(base_upper, width=0.025, segments=2)

    # Central tapered column
    bpy.ops.mesh.primitive_cone_add(
        vertices=8,
        radius1=0.52,
        radius2=0.34,
        depth=0.9,
        location=(0.0, 0.0, 1.02),
    )
    pillar = bpy.context.active_object
    pillar.name = "Pillar"
    assign_material(pillar, stone_mat)
    add_bevel(pillar, width=0.02, segments=2)

    # Four brass corner fins
    for i in range(4):
        angle = i * (math.pi / 2.0) + math.pi / 4.0
        radius = 0.62
        x = math.cos(angle) * radius
        y = math.sin(angle) * radius
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(x, y, 0.78))
        fin = bpy.context.active_object
        fin.name = f"Fin_{i}"
        fin.scale = (0.12, 0.34, 0.68)
        fin.rotation_euler = (0.0, 0.0, angle)
        bpy.ops.object.transform_apply(scale=True)
        assign_material(fin, brass_mat)
        add_bevel(fin, width=0.015, segments=2)

    # Floating metallic halo ring (animated by name in Three.js)
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.68,
        minor_radius=0.045,
        major_segments=32,
        minor_segments=12,
        location=(0.0, 0.0, 1.95),
        rotation=(math.radians(18), 0.0, 0.0),
    )
    ring = bpy.context.active_object
    ring.name = "BeaconRing"
    assign_material(ring, brass_mat)

    # Floating emissive crystal (animated by name in Three.js)
    bpy.ops.mesh.primitive_ico_sphere_add(
        subdivisions=1, radius=0.36, location=(0.0, 0.0, 1.95)
    )
    crystal = bpy.context.active_object
    crystal.name = "BeaconCrystal"
    crystal.scale = (0.72, 0.72, 1.35)
    bpy.ops.object.transform_apply(scale=True)
    assign_material(crystal, crystal_mat)

    # Ensure output directories exist
    BLEND_OUT.parent.mkdir(parents=True, exist_ok=True)
    GLB_OUT.parent.mkdir(parents=True, exist_ok=True)

    # Save .blend source
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_OUT))

    # Export .glb (Y-up for Three.js)
    bpy.ops.export_scene.gltf(
        filepath=str(GLB_OUT),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
    )
    print(f"Saved {BLEND_OUT}")
    print(f"Exported {GLB_OUT}")


if __name__ == "__main__":
    build_beacon()
