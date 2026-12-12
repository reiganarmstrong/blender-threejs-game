# The Friendship Stick

A 2.5D action platformer about a traveler, a mastiff in a striped sweater, and the opinionated spirit of a tree branch. Follow the lights across four regions, awaken four abilities and face the Unhaired.

## Play

Run `pnpm install`, then `pnpm dev`. Open the local address printed by Vite. The exported GLB and painted backgrounds are included. Blender is only needed to rebuild or inspect the cast.

| Action | Keyboard | Standard gamepad |
| --- | --- | --- |
| Move | A / D or ← / → | Left stick or D-pad |
| Jump | Space, W or ↑ | A |
| Stick combo | J or Z | X |
| Shadow Pounce | Shift | B |
| Spirit Cleave | K or X | RB |
| Howl of the Branch | L or C | LB |
| Pause | Esc | Start |
| Mute / fullscreen | M / F | |

Hold jump for height. Once you learn Pup Boost, jump again near the top of the arc. For long crossings, follow with an air dash. Tap attack three times for a stick finisher. The hound hunts independently on your ledge. For Spirit Cleave, the hound braces and charges your stick. Face your target to send a violet crescent through enemies. Howl of the Branch stuns nearby foes and clears shots. Clear all enemies on a sealed ledge to open it.

Land on a pink mushroom to spring upward. Follow the gold arrows on switchbacks. Jump against amber bark and press jump at each wall to climb. Hold jump near the edge to reach the heart of a golden lantern. Its petals open and a chime sounds as you approach. A second chime confirms contact. Tap jump to launch toward the next light. Ride vine lifts until the blue bough reaches its high point. Jump over pink-tipped brambles. Orange branches shake, break away and regrow. A fall returns you to your last sturdy foothold.

Watch each creature before committing to a jump. Skitterers rush along the bank. Leafbacks crouch before leaping toward your position. Spore Lanterns pulse before firing, and Orchid Moths fold their wings before diving. Root Sentinels block every attack from the front. Dash past the shield while the fists rise and strike the glowing seed on the back. Jump the rolling ground when the fists land. In Wisteria Hollow, save a special for groups.

In the canopy and Wisteria Hollow, look up above the cracked orange branches. A double jump reaches the first golden bloom. Add an air dash for the second. Each bloom restores one missing heart and gives you a golden heart that absorbs the next hit. Follow the falling lights to rejoin the trail.

Shrines heal the duo and store progress in this browser. Backtracking keeps your latest checkpoint and powers. Death sends both companions to the last shrine. **New journey** resets progress. Finishing the game clears the checkpoint.

## Test checkpoints

In the local browser game, click **Test** or press **T** to pause and choose a shrine. Press **1–6** from the title screen or during play to jump directly. Press the same number to reset an encounter. **6** starts just before the boss.

Tests start with **All abilities** by default. Select **Checkpoint abilities** before choosing a shrine to use the usual unlocks. Your choice applies to subsequent jumps in this tab. Each jump starts with full health, fresh enemies and ready cooldowns.

Choose **Return to journey** in the picker or pause menu to resume your normal run. Testing leaves the saved shrine untouched, even if you finish the game. Reloading ends the test. The developer controls are enabled by default on the Vite development server. Append `?dev=1` to enable them in a production build.

## Development

- `src/game/level.ts` defines the course, encounters, shrines and shared height profiles for rendering and collision.
- `src/game/Simulation.ts` advances gameplay at 120 fixed steps per second.
- `src/game/Cast.ts` animates Blender joints and effects. `Terrain.ts` builds textured banks, branches and climbing trees. `World.ts` streams the terrain, animates breakable branches and blends the distant scenery.
- `src/game/GameApp.ts` connects input, camera, audio, UI, saves and the debug handle.
- `blender/scripts/build_cast.py` exports the articulated models in one GLB. The title uses the playable models in a live Three.js diorama. The four gameplay backgrounds use local WebP paintings.

## Verification

Install Chromium with `pnpm exec playwright install chromium` and put Blender on PATH.

| Command | Result |
| --- | --- |
| `pnpm run assets:build` | Rebuilds `public/assets/models/cast.glb` |
| `pnpm run assets:preview` | Renders four Cycles views in `artifacts/blender/cast/` |
| `pnpm run capture` | Captures title, gameplay, close-up and top views in `artifacts/screenshots/` |
| `pnpm test` | Runs browser smoke tests and a deterministic input-driven playthrough |
| `pnpm run build` | Type-checks and builds the production game in `dist/` |
| `pnpm run verify` | Type-checks, rebuilds and previews the cast, captures WebGL and runs tests |

The capture script uses port 5174 by default. Set `CAPTURE_PORT` to override it. The browser exposes `window.__GAME_DEBUG__` with `ready`, `error`, `setCamera`, `setTime`, `getSceneStats` and `getState`. Setting time freezes the simulation for screenshots.
