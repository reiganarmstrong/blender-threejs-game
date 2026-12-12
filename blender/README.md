# Blender Asset Pipeline

## Conventions
- **Units**: 1 Blender unit = 1 meter in Three.js.
- **Scale & Transforms**: Apply rotation and scale (`export_apply=True`) before exporting.
- **Coordinate System**: Export with `export_yup=True` so Blender Z-up converts cleanly to Three.js Y-up.
- **Format**: Binary `.glb` written to `public/assets/models/`.
- **Sources**: Keep `.blend` source files in `blender/sources/` and procedural generation scripts in `blender/scripts/`.
- **Object Naming**: Use meaningful object names (e.g. `BeaconCrystal`, `BeaconRing`) when Three.js needs to animate or attach logic to specific sub-meshes.

## Useful Commands
```bash
# Rebuild starter asset (.blend + .glb)
pnpm run assets:build

# Render headless multi-angle Cycles previews of any .glb or .blend
blender --background --factory-startup --python blender/scripts/render_preview.py -- public/assets/models/starter_beacon.glb artifacts/blender/starter_beacon
```
