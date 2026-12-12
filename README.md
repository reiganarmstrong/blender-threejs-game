# Blender + Three.js Game

A starter scaffold for building a 3D web game with **Blender** (procedural/authored `.blend` -> `.glb` asset pipeline) and **Three.js + TypeScript + Vite**, equipped with headless visual verification via **Blender Cycles** and **Playwright**.

## Prerequisites
- **Node.js** + **pnpm**
- **Blender** on `PATH` (installed at `~/.local/bin/blender`)
- **Playwright Chromium** (installed via `pnpm exec playwright install chromium`)

## Quick Start
```bash
# Install dependencies
pnpm install

# Build starter Blender asset (.blend + .glb)
pnpm run assets:build

# Start the Three.js dev server
pnpm run dev
```

## Visual Verification & Testing
```bash
# Render multi-angle Cycles CPU previews of the Blender asset
pnpm run assets:preview
# -> artifacts/blender/starter_beacon/{hero,front,side,top}.png

# Capture multi-angle WebGL screenshots of the live Three.js game
pnpm run capture
# -> artifacts/screenshots/{hero,closeup,top}.png

# Run Playwright smoke tests
pnpm test

# Run the full verification pipeline
pnpm run verify
```

## Project Layout
```
blender/
  scripts/      # Headless Blender Python (bpy) scripts for asset generation & preview renders
  sources/      # .blend source files
public/
  assets/models/# Exported .glb models loaded by Three.js
src/
  game/         # Three.js engine, scene, and typed GLTF asset loader
scripts/        # Playwright screenshot capture utilities
tests/          # Playwright end-to-end tests
```
