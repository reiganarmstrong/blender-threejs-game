# AGENTS.md

Instructions for AI coding agents working on this Blender + Three.js game repository.

## Core Workflow
1. **3D Assets (Blender -> GLB)**:
   - Author or generate assets via Python (`bpy`) scripts in `blender/scripts/` or `.blend` files in `blender/sources/`.
   - Export `.glb` files to `public/assets/models/` with `export_yup=True` and `export_apply=True`.
   - Rebuild starter asset: `pnpm run assets:build`.
   - Visually inspect any `.glb` or `.blend` directly using headless Cycles CPU renders:
     ```bash
     blender --background --factory-startup --python blender/scripts/render_preview.py -- <model.glb> artifacts/blender/<name>
     ```
     Then open the generated PNGs (`hero.png`, `front.png`, `side.png`, `top.png`) to verify geometry, proportions, and materials.

2. **Game Runtime (Three.js + TypeScript + Vite)**:
   - Main app lives in `src/game/GameApp.ts` and `src/game/assets.ts`.
   - Keep `window.__GAME_DEBUG__` working (`ready`, `setCamera`, `setTime`, `getSceneStats`) so automated captures remain deterministic.
   - Typecheck with `pnpm run typecheck` and build with `pnpm run build`.

3. **Visual Verification (Playwright)**:
   - Capture live Three.js WebGL screenshots headlessly:
     ```bash
     pnpm run capture
     ```
     Inspect the PNGs in `artifacts/screenshots/` (`hero.png`, `closeup.png`, `top.png`).
   - Run automated smoke tests: `pnpm test`.
   - Run everything at once: `pnpm run verify`.

## Independent game reviews

After completing game changes, the lead agent runs two review rounds before reporting back. Use a fresh sub-agent for each round. Reviewers should do the review themselves and never start another review.

- Give each reviewer the player's priorities and the current build. Have them play the affected sections and check transitions into adjacent areas. Ask for an independent assessment before sharing earlier findings.
- Judge the game against the player's taste for fluid, expressive movement, an ethereal high-contrast jungle, a polished chibi girl and sweater-clad mastiff, and a fair but increasingly demanding route. Check how terrain, supports, reactive plants, hazards, enemy motion, companion actions and sound work together. Flag generic poster art, stiff motion, unsupported platforms and abrupt visual changes.
- Ask for evidence and a severity score for each concern. Use 5 for blocked progress, 4 for a serious failure of a player priority, 3 for a noticeable issue, 2 for a minor issue and 1 for a cosmetic detail.
- After each review, verify the findings, fix confirmed issues rated 4 or 5 within scope, and retest. Stop after the second fix and verification pass. Summarize scores, fixes and remaining concerns for the player.

## Environment Notes
- Headless Linux has no X11/Wayland display; Playwright is preconfigured with `--use-gl=angle --use-angle=swiftshader --enable-webgl --ignore-gpu-blocklist`.
- Blender is installed at `~/.local/bin/blender`. Always pass `--background --factory-startup` when running headless Blender scripts.
- `artifacts/` is gitignored; use it freely for preview renders and screenshots.
