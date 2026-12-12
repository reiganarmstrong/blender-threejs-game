"""
Headless Blender multi-angle preview renderer (Cycles CPU).
Accepts either a .glb/.gltf or .blend file and renders 4 views
(hero, front, side, top) as PNGs so humans or AI agents can visually
inspect assets without a display.

Run via:
  blender --background --factory-startup --python blender/scripts/render_preview.py -- <input_path> <output_dir>
"""

import math
import sys
from pathlib import Path
import bpy
from mathutils import Vector


def parse_args() -> tuple[Path, Path]:
    argv = sys.argv
    if "--" not in argv:
        raise SystemExit("Usage: ... -- <input_model_or_blend> <output_dir>")
    args = argv[argv.index("--") + 1 :]
    if len(args) < 2:
        raise SystemExit("Expected <input_model_or_blend> and <output_dir>")
    return Path(args[0]).resolve(), Path(args[1]).resolve()


def load_asset(input_path: Path) -> None:
    suffix = input_path.suffix.lower()
    if suffix == ".blend":
        bpy.ops.wm.open_mainfile(filepath=str(input_path))
    elif suffix in {".glb", ".gltf"}:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(input_path))
    else:
        raise SystemExit(f"Unsupported input format: {suffix}")


def get_mesh_bounds() -> tuple[Vector, float]:
    mins = Vector((float("inf"), float("inf"), float("inf")))
    maxs = Vector((float("-inf"), float("-inf"), float("-inf")))
    found = False

    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        found = True
        for corner in obj.bound_box:
            world_corner = obj.matrix_world @ Vector(corner)
            mins.x = min(mins.x, world_corner.x)
            mins.y = min(mins.y, world_corner.y)
            mins.z = min(mins.z, world_corner.z)
            maxs.x = max(maxs.x, world_corner.x)
            maxs.y = max(maxs.y, world_corner.y)
            maxs.z = max(maxs.z, world_corner.z)

    if not found:
        return Vector((0.0, 0.0, 0.0)), 1.0

    center = (mins + maxs) * 0.5
    radius = max((maxs - mins).length * 0.5, 0.5)
    return center, radius


def point_camera_at(cam: bpy.types.Object, target: Vector) -> None:
    direction = target - cam.location
    rot_quat = direction.to_track_quat("-Z", "Y")
    cam.rotation_euler = rot_quat.to_euler()


def setup_studio(center: Vector, radius: float) -> bpy.types.Object:
    scene = bpy.context.scene

    # World background
    if scene.world is None:
        scene.world = bpy.data.worlds.new("PreviewWorld")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.04, 0.06, 0.11, 1.0)
        bg.inputs[1].default_value = 0.8

    # Studio lights
    lights = [
        ("KeyLight", (radius * 2.5, -radius * 2.5, radius * 3.0), 400.0, (1.0, 0.96, 0.9)),
        ("FillLight", (-radius * 2.5, -radius * 1.5, radius * 1.5), 160.0, (0.7, 0.85, 1.0)),
        ("RimLight", (0.0, radius * 2.5, radius * 2.0), 220.0, (0.4, 0.8, 1.0)),
    ]
    for name, offset, energy, color in lights:
        light_data = bpy.data.lights.new(name=name, type="AREA")
        light_data.energy = energy * (radius * radius)
        light_data.size = radius * 1.4
        light_data.color = color
        light_obj = bpy.data.objects.new(name=name, object_data=light_data)
        scene.collection.objects.link(light_obj)
        light_obj.location = center + Vector(offset)
        point_camera_at(light_obj, center)

    # Camera
    cam_data = bpy.data.cameras.new("PreviewCamera")
    cam_data.lens = 45
    cam_obj = bpy.data.objects.new("PreviewCamera", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    # Cycles CPU settings for fast headless rendering
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_adaptive_sampling = True
    try:
        scene.cycles.use_denoising = True
    except Exception:
        pass
    scene.render.resolution_x = 800
    scene.render.resolution_y = 600
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"

    return cam_obj


def render_views(input_path: Path, output_dir: Path) -> None:
    load_asset(input_path)
    center, radius = get_mesh_bounds()
    cam = setup_studio(center, radius)

    output_dir.mkdir(parents=True, exist_ok=True)
    dist = radius * 2.9

    views = {
        "hero": Vector((dist * 0.72, -dist * 0.72, dist * 0.48)),
        "front": Vector((0.0, -dist, dist * 0.15)),
        "side": Vector((dist, 0.0, dist * 0.15)),
        "top": Vector((0.0, -dist * 0.15, dist * 1.15)),
    }

    for name, offset in views.items():
        cam.location = center + offset
        point_camera_at(cam, center)
        out_file = output_dir / f"{name}.png"
        bpy.context.scene.render.filepath = str(out_file)
        bpy.ops.render.render(write_still=True)
        print(f"Rendered {out_file}")


if __name__ == "__main__":
    in_path, out_dir = parse_args()
    render_views(in_path, out_dir)
