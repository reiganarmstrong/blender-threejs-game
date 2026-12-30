# The Friendship Stick gameplay research

Prioritize the first mandatory use of each move. Give players a safe place to discover the response, repeat it with a consequence, then combine it with a familiar threat. These are design options considered during the redesign. See the [play guide](../README.md#play) for the implemented rules.

## Teach through the route

Miyamoto describes how the first Goomba encourages a jump and the overhead blocks steer a startled player into the beneficial mushroom. The layout makes an understandable mistake instructive. [Nintendo interview on World 1-1](https://www.nintendo.com/en-gb/Iwata-Asks/Iwata-Asks-New-Super-Mario-Bros-Wii/Volume-1/4-Letting-Everyone-Know-It-Was-A-Good-Mushroom/4-Letting-Everyone-Know-It-Was-A-Good-Mushroom-210863.html)

- **Opening bank.** Keep the first Skitter on broad ground. Let a player who jumps over it land beside the sealed exit. Have the seal pulse in time with the surviving bug, then dissolve on defeat. Reserve the pack for the approach to shrine two.
- **First lantern.** Put a catch ledge beneath the first launch and frame the destination before takeoff. Let the opening petals signal approach and the contact chime confirm the player can launch. Use the next crossing to ask for height.
- **After shrine three.** Move the Leafback back from the landing of the first long gap. Let players finish the boost and dash before the crouch begins. Later, let its leap force a choice between a short landing and a dash past it.

Keep the [simulation’s jump buffer and coyote time](../src/game/Simulation.ts) while tuning distances. Maddy Thorson also describes correcting a dash that barely clips a ledge in [Celeste & Forgiveness](https://maddymakesgames.com/articles/celeste_and_forgiveness/index.html). If near-misses cluster at the lip, test a small upward correction on clear, solid ledges. Exclude brambles and sealed exits.

## Give each enemy a distinct decision

Drinkbox’s Graham Smith recalls players jumping or retreating through encounters without learning to dodge. [Guacamelee! developer interview](https://blog.playstation.com/archive/2017/11/06/extended-play-how-guacamelee-went-from-design-pitch-to-indie-sensation/)

- **Root Sentinel.** Keep the solo fight. On a blocked hit, sound a wooden knock, flash the rear seed and have the mastiff look past the shield. Lock facing during the raised-fist windup long enough to dash through, turn and strike. Show the dash prompt after a second blocked hit. Check that the hound cannot silently solve the lesson alone.
- **Spore Lantern and Orchid Moth.** Make the pulse predict a shot across the lane and the folded wings predict a dive at a fixed spot. Stagger their first paired attacks so moving out of the dive leaves time to jump or Howl through the shot. Tighten that interval in the final gauntlet, keeping a route through when Howl is cooling down.

## Make the second bloom a small puzzle

Ubisoft describes recurring black altars where nearby scenery hints at an action that reveals a chest. [Prince of Persia: The Lost Crown, Branch Off the Main Path](https://www.ubisoft.com/en-ca/game/prince-of-persia/the-lost-crown/news-updates/33Lw2woucD0EsuZhpCm0i0/branch-off-the-main-path)

Keep the [first bloom](../src/game/level.ts) as a visible double-jump reward. At the second, show a closed bloom and two violet buds at different heights. From a stable perch, players can see that the rising lift briefly lines both buds up with Spirit Cleave. One crescent through both opens the flower. A single hit lights that bud until the next cycle and plays half the reward chime. Let players retry from the perch, then dash to collect the golden heart and follow falling lights back. Keep the orange branch route open throughout.

## First-play checks

Start at the trailhead and repeat with sound muted. Watch where players first hesitate. Can they identify the lantern’s launch state, explain why the shield blocked them and find the lower bypass before spending a special? Record failed inputs separately from missed cues. A player who aims correctly but clips a lip needs a different fix from one who never sees the landing.
