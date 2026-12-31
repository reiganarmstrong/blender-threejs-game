# The Friendship Stick · Current story and line inventory

Source snapshot `e8842a0`. The **Current** column transcribes the game. The **Draft** column is an editing pass for the [bickering party script](story-draft.md). Nothing here changes the running game.

## What happens now

A traveler and a mastiff in a striped sweater already have the Friendship Stick when play begins. The first thing the game tells us is how to jump. We never see them meet, hear a request for help or learn what they expect to find.

- **Moonlit Moss Glade.** The Stick teaches the pair to fight and cross the forest. They can wake the Singing Stem. All five enemy introductions happen in this first region.
- **Sunken Spore Canopy.** Two shrines point out a high path and a long jump. The pair can steer moonlight into a flower and thaw and charge a spring. The gifts make them stronger. Nobody comments on the flowers waking.
- **Wisteria Hollow.** They can gather stars, cut seedpods and leave the hound on a pressure stone, then call him back to deliver a little sun to a flower. They ride the moonwhale. Only on the far bank do they get a clear warning that the forest ahead is burning. A gauntlet and the Ember tide follow. All six riddles are optional.
- **Emberwood.** The Unhaired rises from the World Tree's shadow. The pair break his defenses. He drains the light from the forest and grows a dark mane. The hound stands between him and the fallen traveler. The Branch Spirit offers a spark and the pair take on their dawn forms.
- **Dawn.** They return three dark orbs, each of which wakes a blossom, then cut off the mane. The Unhaired shrinks. The hound sniffs and licks him. A sprout appears on his head and he beams. The pair settle down together. The victory screen repeats the haircut joke.

The [README](../README.md) calls him the World Tree's guard and the branch an opinionated spirit. His delight at growing hair is clear. Whether he started the fire, why he fights the pair, where the spark came from and whether the three travelers knew him are left open.

## Who actually speaks

There are **four unmistakable lines of named character dialogue**, all in the finale. Three are in a skippable scene. The fourth requires losing the last heart. The other voices depend on how you read the heading above the text.

| On screen | When | Current | Draft |
| --- | --- | --- | --- |
| The Unhaired | Defeated, before inhaling | No. No, no. Not on my forest. | Just one good hair day. |
| The Unhaired | Mane appears | Hair. At last. HAIR. | I can feel the wind in it. |
| Branch Spirit | Dawn form starts | One spark left. It was always yours. | Dog. What’s in your mouth? |
| Sweater Hound | Last heart in the dark | Not today. | Got you. |
| Spirit Shrine | Ordinary death | We're still here. So is the sweater. | Traveler · Everybody here? Count tails. |
| Emberwood | Win, quoted again under “Dawn returns” | He needed a little off the top. We got carried away. | Stick · Underarm, please. |

**Traveler.** No line bears her name. Code comments suggest the last line is hers. Players see a place name, then an unsigned quote.

**Friendship Stick.** Seventeen distinct messages bear this heading, all tactical. The connection to “Branch Spirit” is implied. The proposed script uses “Stick” consistently.

**Other labels.** The Moonwhale tip refers to her in the third person. The boss tutorial tells us to attack “him” under his own name. Shrines, enemies, riddles, powers and hazards have headings without established speaking roles. There is no spoken dialogue track. The hound's barks, growl, sniff and lick supply much of his personality.

## What gets through during play

I traced the [journey test's inputs](../tests/journey.spec.ts) through the simulation at 120 steps per second. In one winning run of 9 minutes 38 seconds, the first clear character line arrived at **8 minutes 28 seconds**. The run saw the shard reminder 11 times and no hound dialogue. It saw the first jump instruction for 2.87 seconds, the warning before the chase for 0.87 seconds and the instruction on the whale for 4 seconds. These are simulation timings for one route, not a reading-speed target.

[Messages replace one another](../src/game/Simulation.ts#L576). In a separate rescue check, a hand hit allowed “Not today.” to appear. On a lethal orb hit, [the next orb's prompt](../src/game/Finale.ts#L459) replaced it in the same step. The hound really does save you either way. He also returns the next orb himself after three misses in a round. Those actions tell us more about him than his line does.

## Complete gameplay copy

The six lines above and 60 below cover all **66 distinct message texts**, including conditional and repeatable variants. Reused text appears once. The boss card and victory heading are noted separately. Menu controls, HUD counters, ability labels and developer tools are outside the count. Keyboard tokens below change with input device.

### Trailhead and shrines

[Seven hints in course order](../src/game/level.ts#L3). The first appears under the glade name. Later arrivals use “Spirit Shrine”. Resuming a save shows the same hint under its region name.

| Where | Current | Draft |
| --- | --- | --- |
| Glade | Hold → and Space to jump. Tap Space again at the peak. | Hold → and Space. Tap Space again at the top. |
| Canopy, high fork | Take the high fork for a golden heart. Sleeping flowers hold greater gifts. | Take the high path for a golden heart. Wake flowers for gifts. |
| Canopy, gap | Jump twice, then Shift to cross the gap. | Jump twice, then Shift to cross the gap. |
| Hollow, shield | Wait for the shield to commit, then dash behind it. | When the fists rise, dash behind the shield. |
| Hollow, stone | Some things need holding down. Your hound is good at staying put. | Stand still on the paw stone. Your hound will sit there. |
| Hollow, far bank | Every creature waits on the next bank. Beyond it the wood is burning. | Clear the next bank. The fire starts just beyond it. |
| Emberwood | Break the shards, then attack the exposed head. | Break the ring, then strike his head. |

### Friendship Stick

[Enemy introductions](../src/game/level.ts#L12) in encounter order. The game can reuse them under “Guarded” and “Sealed path”. In the draft, use the creature name as the heading on first contact and retain it in reminders where needed.

| Enemy | Current | Draft |
| --- | --- | --- |
| Cinder Skitter | Cinder Skitter! J cracks its crust. Leap past its charge, clear of the fire. | J cracks the shell. Jump over the charge and fire. |
| Rime Lantern | Rime Lantern! K splits the ice. J swats icicles, or jump to strike. | K hits it in the air. J bats icicles away. |
| Storm Orchid | Storm Orchid! L breaks its GUARD. Dodge the marked bolt, strike when OPEN. | L breaks GUARD. Dodge the bolt. Strike when OPEN. |
| Leafback | Leafback! Dodge the leap. Strike when its shield drops. | Dodge the leap. Strike when the shield drops. |
| Sentinel | Sentinel! Shift through its windup, turn and hit the back seed. | Shift past the raised fists. Turn and hit the seed. |

[Route tips](../src/game/level.ts#L188) can also repeat after a fall. They become plain instructions in the draft, leaving the Stick free to say something personal.

| Where | Current | Draft |
| --- | --- | --- |
| First long gap | Hold Space, jump again at the peak, then Shift to dash right. | Hold Space. Tap Space at the peak, then Shift to dash right. |
| Mushroom | Release right on the pink cap. Bounce straight up, then jump left. | Stop steering on the pink cap. Bounce up, then jump left. |
| Wall climb | Jump against the amber bark. Tap jump at each wall to kick off. | Jump onto the amber bark. Jump again at each wall. |
| Lanterns | Hold jump near the edge. Meet the gold flame, then jump again. | Hold Space at the edge. Jump again in the gold flame. |
| Canopy fork | Double jump to the golden bloom, or follow the orange branches. | Double jump to the golden bloom or take the orange branches. |
| Vine | Jump to the vine and hold on. Jump again as it swings forward. | Jump onto the vine. Jump again on the forward swing. |
| Lift | Ride the blue branch up. Double jump near the top. | Ride the blue branch up. Double jump near the top. |
| Wheel | Step onto a leaf as it sweeps low. Leap off near the top. | Board a low leaf. Jump off near the top. |
| Updrafts | Let the rising air carry you. Leap from one breath to the next. | Ride the rising air. Leap to the next gust. |
| Hollow fork | Dash after your second jump to reach the sleeping flower. | Jump twice, then dash to the sleeping flower. |
| Dock | Climb onto her back. She knows the way. | Climb onto her back. She knows the way. |
| Before the tide | The wood is burning. Run, and don't look back! | Fire behind you. Run! |

### Movement, danger and recovery

[Set pieces](../src/game/SetPieces.ts) and [situational prompts](../src/game/Simulation.ts). The short warning windows make the first word especially important.

| Heading | Current | Draft |
| --- | --- | --- |
| Bellvine | Jump lets go. The swing decides how far you fly. | Jump to let go. |
| Rising air | Rest on the breath, then leap for the next. | Jump to the next gust. |
| Moonwhale | Hold on. Jump the thorns that hang in her way. | Jump over the thorns. Stay on her back. |
| The Ember tide | Run! | Run! |
| Lantern leap | Press jump to launch along the golden path. | Space to launch. |
| Falling branches | Keep moving. These branches won't hold. | Keep moving. The branches break. |
| Shadow Pounce | Hold jump, jump again near the top, then dash. | Hold Space. Jump again at the peak, then dash. |
| Shielded | Dash past the shield. Hit the glowing seed on its back. | Dash behind it. Hit the glowing seed. |
| Burning | Shift smothers the flames before they cost another heart. | Shift puts out the fire. |
| Charged | Lightning is coming. Shift slips out from under it. | Shift dodges lightning. |
| Shrouded | The dark clings. Shift tears free of it. | Shift clears the dark. |
| Frozen | Tap any move to crack the ice. | Tap any move to break free. |

### Sleeping flowers

[Six riddles](../src/game/Riddles.ts#L12), including [three states of the Paw Stone](../src/game/Riddles.ts#L500). Hints return whenever the player is nearby and the message box is free.

| Heading | Current | Draft |
| --- | --- | --- |
| Singing Stem | Listen, then play it back. J rings the bell nearest your stick. | Listen. Play it back with J on the nearest bell. |
| Moonleaves | J turns a leaf. Bounce the moonlight down into the sleeping flower. | J turns a leaf. Send moonlight straight down into the flower. |
| Frozen Spring | Jump into a pod to borrow its magic. What would wake these roots? | Jump into a pod. Strike the spring. What carries a spark to the roots? |
| Fallen Stars | Touch every star before your boots touch the grass. | Touch every star before your boots touch the grass. |
| Three Seedpods | One swing of K, three pods. Wait for them to line up. | Line up all three pods. Cut them in one swing with K. |
| Paw Stone, approach | The stone wants a steady weight. Stand on it and your hound will take over. | Stand still on the stone until your hound takes over. |
| Paw Stone, waiting | He'll hold it, but can't boost your jumps. Ride the leaf to the top, then jump high and hit the sun with J. | No Pup Boost while he sits. Ride the leaf up. Jump and hit the sun with J. |
| Paw Stone, sun loose | Now bring the sun down to the flower. L calls your hound home. | L calls your hound back and lowers the sun. |

### Gifts

[Golden Heart and Golden bloom share three outcomes](../src/game/Simulation.ts#L500). The first also heals one missing heart. The [other five gifts](../src/game/Riddles.ts#L20) last for the journey.

| Heading or state | Current | Draft |
| --- | --- | --- |
| First golden heart | It will take the next hit for you. | Blocks the next hit and heals one missing heart. |
| Already protected, hurt | You carry one already, so this one mends every heart. | Full health. You keep your golden heart. |
| Already protected, healthy | You carry one already, and every heart is whole. | Full health. Your golden heart is still ready. |
| Leaf Aegis | Living petals stop one hit, then grow back. | Petals block one hit, then grow back. |
| Storm Bloom | Every blow you land hurries K and L back. | Each hit recharges K and L a little faster. |
| Leaf Wings | Press Space once more in the air for a third jump. | Press Space in the air for a third jump. |
| Heartwood | A sixth heart takes root. It is yours to keep. | A sixth heart takes root. It is yours to keep. |
| Sun Bloom | Every blow lands harder. | Each hit deals 1 extra damage. |

### The World Tree

[Entrance](../src/game/Boss.ts#L113), [combat](../src/game/Simulation.ts#L770) and [finale](../src/game/Finale.ts#L201). The [title card](../index.html#L62) reads “The Unhaired” and “Lord of everything below the brow”. The boss bar changes to “The Haired” while the mane is up. The draft keeps the name change and uses “Head Gardener” on the card.

| Heading | Current | Draft |
| --- | --- | --- |
| The Unhaired | Shatter his shards, leap his sweep, strike when he reels. | Jump the sweep. Break the ring, then strike. |
| Shard crown | Break or dodge every shard, then strike him. | Break or dodge the shards. |
| Dome Drop | Watch the floor. Jump the shockwave! | Jump the shockwave! |
| Unguarded | His shards are gone. Close in and strike! | Strike now! |
| The dark reaches | Jump his hand. | Jump over his hand. |
| The ground stirs | Stand in the light. | Stand in the light. |
| His own darkness | Strike it back at him! | Hit the orb back! |
| Together | Hold on to the light! | Hold or tap to push! |

“Together” is internal. During the clash the [separate button](../src/game/GameApp.ts#L659) shows the attack key and the same line. The ordinary box is hidden. Count that line once. The unchanged “Dawn returns” heading and the quoted victory line share the final screen.
