# The Friendship Stick

A 2.5D action platformer about a girl, her dog and a spirit whose body has walked out on him. It started as a game of fetch.

Spirit shaved their head for a laugh. His body did not laugh. Bald Boy threw him out, built a long and difficult walk home, and filled it with monsters. Girl and Dog agree to help. They give Spirit a stick to stay in and call it their Friendship Stick. Follow the lights across four regions, solve the riddles of sleeping flowers and see whether the two of them can get back together.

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
| Next line / Dismiss a bubble | E or Enter | Y |
| Pause | Esc | Start |
| Mute / fullscreen | M / F | |

The story plays in short scenes that move on by themselves. Tap jump to finish a line sooner, or hold it to skip the scene. You can also tap the picture on a touch screen. Conversations on the trail appear as bubbles and never take the controls away. Nothing you have already seen is repeated after a fall or when you continue from a shrine. A new journey tells it all again.

Hold jump for height. Every move is ready from the start. Jump again near the top of the arc for Pup Boost. For long crossings, follow with an air dash. Tap attack three times for a stick finisher. The hound hunts independently on your ledge. For Spirit Cleave, the hound braces and charges your stick. Face your target to send a violet crescent through enemies. Howl of the Branch stuns nearby foes and clears shots. Clear all enemies on a sealed ledge to open it.

Land on a pink mushroom to spring upward. Follow the gold arrows on switchbacks. Jump against amber bark and press jump at each wall to climb. Hold jump near the edge to reach the heart of a golden lantern. Its petals open and a chime sounds as you approach. A second chime confirms contact. Tap jump to launch toward the next light. Ride vine lifts until the blue bough reaches its high point. Jump over pink-tipped brambles. Orange branches shake, break away and regrow. A fall returns you to your last sturdy foothold.

Break the opening Cinder Skitter’s guard with a stick hit. Dodge the Leafback’s leap and hit it after it lands, once its leaf shield drops. Use Spirit Cleave or a jumping stick strike on Rime Lanterns. Howl through the Storm Orchid’s cage to stun it and bring it within reach, or strike when OPEN appears during its dive. Dash past a Sentinel as its fists rise and strike the seed on its back. Jump the rolling ground when the fists land.

Three creatures embody the element they drop. Their hits inflict it on you.

| Creature | Attack | Effect on you | Counter |
| --- | --- | --- | --- |
| Cinder Skitter (Ember) | Charges and leaves a line of fire | Burns, costing a second heart after 1.5 seconds | Dash to smother the flames |
| Rime Lantern (Frost) | Fires a fan of three icicles | Freezes you for up to 1.15 seconds | Tap any move to crack the ice |
| Storm Orchid (Volt) | Marks your position with a bolt, then dives | Calls lightning for a second heart after 0.95 seconds | Dash before it lands |

Only an attack carries the element. Bumping into a creature costs a heart and nothing more. Creatures on the same bank take turns winding up, and they give you a moment to land first.

Each elemental pickup transforms the mastiff and weapon for five successful player hits. The hound shares the bonus without spending charges. Shadow Pounce takes on the element too: dashing through foes inflicts the secondary effect on each of them, even through a guard. A dash that connects spends one charge, however many foes it crosses. A new pickup replaces the previous element. Pink hearts restore one health point.

| Pickup | Extra damage | Secondary effect |
| --- | --- | --- |
| Ember flame | +2 | Burns for three ticks of one damage |
| Frost snowflake | +1 | Freezes foes for 1.65 seconds and extends the boss’s vulnerable window by 0.2 seconds |
| Volt bolt | +1 | Calls down lightning for two more damage after 0.28 seconds |

Damage numbers show health actually lost. Each segment of an enemy bar equals one HP. A Leafback or Storm Orchid is impervious while its shield is up. Wait for the shield to drop and **OPEN** to appear.

Six sleeping flowers along the trail each guard a different riddle: singing bells, moonlit leaves, a frozen spring, fallen stars, swinging seedpods and a stone for the hound. None of them blocks the way. Their gifts are:

| Gift | Effect |
| --- | --- |
| Golden heart | Takes the next hit. A second one mends every heart instead |
| Leaf Aegis | A shield that stops one hit, then regrows |
| Storm Bloom | Hits shorten the wait for Cleave and Howl |
| Leaf Wings | A third jump |
| Heartwood | A sixth heart |
| Sun Bloom | One extra damage per hit |

Everything except the golden heart is yours for the whole journey. It survives death and is saved with the shrine, along with the riddles you have solved. Borrowed elements and golden hearts are lost with your last heart, and unsolved riddles start over.

In the canopy and Wisteria Hollow, look up above the cracked orange branches. A double jump reaches the first golden bloom. Add an air dash for the second. Each bloom restores one missing heart and gives you a golden heart that absorbs the next hit. The seedpods beside the second bloom hold Heartwood. Follow the falling lights to rejoin the trail.

The route builds as it goes: swinging vines, a great wheel of leaves, breathing updrafts, a ride on the moonwhale and a run ahead of the Ember tide. A fall from the moonwhale returns you to her dock.

Seven shrines heal the duo and store progress in this browser. Backtracking keeps your latest checkpoint and powers. Death sends both companions to the last shrine. **New journey** resets progress, boons and the story so far. Finishing the game does the same, and changes the title screen for good.

## Bald Boy

He guards the World Tree with a ring of shards. Break the ring and he reels, open to every blow. Each new ring brings another power:

| Power | Attack | What it inflicts |
|---|---|---|
| Ember | Sweeps the arena and leaves it burning | Burn |
| Frost | Hangs icicles overhead, then drops them in turn | Freeze |
| Volt | Marches lightning across the floor | Shock |
| Dark | Sinks into a moving stain and bursts out in thorns | Shroud: your sight closes in. Dash to shake it off |

The dark joins below half health, and attacks begin to come in pairs. When his strength runs out he drinks the light from the forest, and the pair answer with the dawn form. Dodge his hand and the thorns, strike his dark orb back three times, then tap or hold strike until the light wins. You can't lose this last part.

## Test checkpoints

In the local browser game, click **Test** or press **T** to pause and choose a shrine. Press **1–8** from the title screen or during play to jump directly. Press the same number to reset an encounter. **6** starts on the bank past the moonwhale, before the Ember tide. **7** starts just before the boss, and **8** starts the final showdown.

Each jump starts with the full moveset, full health, fresh enemies and ready cooldowns.

Choose **Return to journey** in the picker or pause menu to resume your normal run. Testing leaves the saved shrine, boons, story and title untouched, even if you finish the game. Reloading ends the test. The developer controls are enabled by default on the Vite development server. Append `?dev=1` to enable them in a production build.

## Development

- `src/game/level.ts` defines the course, encounters, shrines and shared height profiles for rendering and collision.
- `src/game/Simulation.ts` advances gameplay at 120 fixed steps per second.
- `src/game/Script.ts` holds every line and when it is said. `Story.ts` decides when each scene plays, moves the pair through it and remembers what has been told. `StoryPoses.ts` and `StoryView.ts` do the acting, `Cinema.ts` places the camera and `Speech.ts` draws the subtitles, bubbles and icons.
- `src/game/Cast.ts` animates Blender joints and effects. `Terrain.ts` builds textured banks, branches and climbing trees. `World.ts` streams the terrain, animates breakable branches and blends the distant scenery.
- `src/game/GameApp.ts` connects input, camera, audio, UI, saves and the debug handle.
- `src/game/Boss.ts` and `Finale.ts` run the last fight. `BossView.ts` and the other `Boss*.ts` files draw him, `Radiance.ts` and `Dawn*.ts` draw the dawn form, `Eclipse.ts` darkens the arena and `Cinema.ts` directs the camera.
- `src/game/FoeMotion.ts` brings the elemental creatures to life, and `DashWake.ts` draws the infused dash. `Blaze.ts` draws scorched ground and burning bodies. `blender/scripts/elemental_foes.py` models the creatures.
- `blender/scripts/build_cast.py` exports the articulated models in one GLB. The title uses the playable models in a live Three.js diorama. The four gameplay backgrounds use local WebP paintings.

## Verification

Install Chromium with `pnpm exec playwright install chromium` and put Blender on PATH.

| Command | Result |
| --- | --- |
| `pnpm run assets:build` | Rebuilds every GLB in `public/assets/models/` and packs `wonders.glb` and `vistas.glb` with meshopt. The unpacked exports go to `artifacts/models/`, for opening in Blender |
| `pnpm run assets:preview` | Renders four Cycles views in `artifacts/blender/cast/` |
| `pnpm run capture` | Captures title, gameplay, close-up and top views in `artifacts/screenshots/` |
| `pnpm test` | Runs browser smoke tests and a deterministic input-driven playthrough |
| `pnpm run build` | Type-checks and builds the production game in `dist/` |
| `pnpm run verify` | Type-checks, rebuilds and previews the cast, captures WebGL and runs tests |

The capture script uses port 5174 by default. Set `CAPTURE_PORT` to override it. The browser exposes `window.__GAME_DEBUG__` with `ready`, `error`, `setCamera`, `setTime`, `getSceneStats` and `getState`. Setting time freezes the simulation for screenshots.
