import { expect, test } from "@playwright/test";
import { Simulation, bossHP, shroudTime, type Effect, type Power } from "../src/game/Simulation";
import { icicleFall, sunk } from "../src/game/Boss";
import { beats, handX, rounds, scenes, type Act } from "../src/game/Finale";
import { arena, end, shrines } from "../src/game/level";
import { duelist, type Habits } from "./pilot";

const dt = 1 / 120;
const nothing = () => 0;
type Player = (game: Simulation) => number;

function fight(x = arena + 9) {
  const game = new Simulation(shrines.length - 1);
  enter(game);
  for (let i = 0; i < 600 && game.boss.action === "arrive"; i++) game.step(dt, 0, false);
  for (let i = 0; i < 120; i++) game.step(dt, 0, false);
  Object.assign(game, { x, y: 0, vx: 0, immune: 0 });
  Object.assign(game.dog, { x: x - 1.3, recovery: 99 });
  return game;
}
function enter(game: Simulation, held = false) {
  for (let i = 0; i < 1200 && !game.fighting; i++) game.step(dt, 1, held);
}
function showdown() {
  const game = new Simulation(shrines.length - 1);
  game.finale.begin();
  return game;
}
// Plays until `done`, or fails.
function play(game: Simulation, player: Player, done: () => boolean, seconds = 120, held = false) {
  const heard: Effect[] = [];
  const emit = game.emit;
  game.emit = (fx, x, y) => (heard.push(fx), emit(fx, x, y));
  for (let i = 0; i < seconds * 120 && !done(); i++) game.step(dt, player(game), held);
  expect(done(), "finished in time").toBe(true);
  game.emit = emit;
  return heard;
}
const reach = (game: Simulation, act: Act, habits?: Habits) => play(game, duelist(0, habits), () => game.finale.act === act);

// He is about to use one power on a girl standing at x. His ring keeps out of it.
function turn(power: Power, x: number, enraged = false, from = arena + 9) {
  const game = fight(x);
  const b = game.boss;
  Object.assign(b, { power, wielding: power, action: "hover", timer: 0, cycle: enraged ? 3 : 1, x: from, target: from, y: 3.5, rings: 1 });
  if (enraged) b.hp = bossHP / 2 - 1;
  return game;
}
// The signature and whatever it leaves behind, without the second half of a combination.
function ridden(game: Simulation, player: Player) {
  const b = game.boss;
  let begun = false;
  return play(game, player, () => {
    b.sequel = null;
    for (const p of b.shards) if (p.state !== "orbit") p.state = "orbit";
    begun ||= b.action !== "hover";
    return begun && b.action === "rest" && !game.hazards.length && !b.thorns.length;
  }, 12, true);
}
const places = [arena + 0.6, arena + 4, arena + 8.7, arena + 13, end - 0.7];

test("his entrance can't hurt either of them, can be skipped, and is brief on another try", () => {
  const arriving = (game: Simulation) => game.boss.action === "arrive";
  // Steps through it with a player who walks into him and tries everything. Returns the seconds it took.
  const watch = (game: Simulation, player: Player, held = false) => {
    const from = game.time;
    play(game, player, () => !arriving(game), 8, held);
    return game.time - from;
  };
  const game = new Simulation(shrines.length - 1);
  enter(game);
  expect(arriving(game)).toBe(true);
  const from = game.x;
  const spent = watch(game, () => {
    for (const move of ["jump", "attack", "cleave", "howl"] as const) game.press(move);
    return Math.sign(game.boss.x - game.x);
  });
  expect(spent).toBeGreaterThan(3);
  expect(spent).toBeLessThan(5);
  expect(game.x - from, "she keeps control").toBeGreaterThan(3);
  expect([game.hp, game.boss.hp, game.boss.shards.length]).toEqual([game.fullHp, bossHP, 8]);

  // A jump still held from the way in is not a wish to skip.
  const eager = new Simulation(shrines.length - 1);
  enter(eager, true);
  expect(watch(eager, nothing, true)).toBeGreaterThan(3);
  const bored = new Simulation(shrines.length - 1);
  enter(bored);
  bored.step(dt, 0, false);
  expect(watch(bored, nothing, true)).toBeLessThan(1);
  expect(bored.boss.shards).toHaveLength(8);

  game.immune = 0;
  game.hp = 1;
  game.damage(false, game.x + 1);
  expect(game.fighting).toBe(false);
  enter(game);
  expect(arriving(game)).toBe(true);
  expect(watch(game, nothing)).toBeLessThan(1.6);
});

test("a howl leaves him half his ring, and a combination runs its course without one", () => {
  for (const enraged of [false, true]) {
    const game = turn("Ember", arena + 9, enraged);
    const b = game.boss;
    Object.assign(b, { action: "rest", timer: 9, x: game.x, y: 3, calm: 9 });
    b.shards = Array.from({ length: enraged ? 10 : 8 }, (_, i) => ({ slot: (i / (enraged ? 10 : 8)) * Math.PI * 2, state: "orbit", x: 0, y: 0, vx: 0, vy: 0, t: 0, grow: 1 }));
    const whole = b.shards.length;
    play(game, nothing, () => b.shards.every((p) => p.x !== 0), 1);
    game.press("howl");
    play(game, nothing, () => b.shards.length < whole, 2);
    for (let i = 0; i < 60; i++) game.step(dt, 0, false);
    expect(b.shards).toHaveLength(whole / 2);
  }
  const game = turn("Frost", arena + 5, true);
  const b = game.boss;
  const wielded: Power[] = [];
  play(game, () => {
    game.immune = 9;
    if (b.action === "cast") b.shards = [];
    if (wielded.at(-1) !== b.wielding) wielded.push(b.wielding);
    return 0;
  }, () => b.action === "daze", 15);
  expect(wielded).toEqual(["Frost", "Volt"]);
});

test("each power has its own attack and leaves its own mark on a girl who stands still", () => {
  const marks: Record<Power, (game: Simulation) => boolean> = {
    Ember: (g) => g.ailment.burnTicks > 0,
    Frost: (g) => g.iced,
    Volt: (g) => g.ailment.shockAt > 0,
    Dark: (g) => g.shroud > 0,
  };
  for (const power of ["Ember", "Frost", "Volt", "Dark"] as const) {
    const game = turn(power, arena + 6);
    let marked = false,
      others = false;
    ridden(game, () => {
      marked ||= marks[power](game);
      others ||= Object.entries(marks).some(([name, has]) => name !== power && has(game));
      // Under the icicles, not in the gap.
      if (power === "Frost" && game.boss.icicles.length) game.x = game.boss.icicles.at(-1)!.x;
      return 0;
    });
    expect(marked, power).toBe(true);
    expect(others, power).toBe(false);
    expect(game.hp, power).toBeLessThan(5);
  }
});

test("every signature can be dodged from anywhere, with a fifth of a second to react", () => {
  const steer = (g: Simulation, x: number) => (Math.abs(x - g.x) < 0.15 ? 0 : Math.sign(x - g.x));
  // Where the ground stays bare, given what can be seen.
  // She sticks with a spot for as long as it holds.
  let spot = 0;
  const refuge = (g: Simulation) => {
    const bad = [
      ...g.boss.icicles.map((p) => [p.x - 0.7, p.x + 0.7]),
      ...g.boss.thorns.map((h) => [h.x - 0.2, h.end + 0.2]),
      ...g.hazards.filter((h) => h.born <= g.time).map((h) => (h.element === "Volt" ? [h.x - 0.75, h.x + 0.75] : [h.x - 0.5, h.x + 0.5])),
    ];
    const free = (x: number) => x > arena + 0.45 && x < end - 0.5 && !bad.some(([a, z]) => x > a && x < z);
    if (!bad.length) return (spot = g.x);
    if (free(spot)) return spot;
    for (let d = 0; d < 18; d += 0.05)
      for (const side of [1, -1]) {
        const x = g.x + side * d;
        if (free(x)) return (spot = x);
      }
    return g.x;
  };
  for (const enraged of [false, true])
    for (const x of places) {
      for (const power of ["Frost", "Volt", "Dark"] as const) {
        const game = turn(power, x, enraged);
        spot = x;
        const plans: number[] = [];
        ridden(game, () => {
          plans.push(refuge(game));
          return steer(game, plans[Math.max(0, plans.length - 25)]);
        });
        expect(game.hp, `walk from ${power} at ${x - arena}`).toBe(5);
      }
      // The sweep is leapt in one jump, or dashed through, and the fire it leaves has gaps to land in.
      for (const way of ["jump", "dash"] as const) {
        const game = turn("Ember", x, enraged);
        const b = game.boss;
        spot = x;
        const late: number[] = [];
        ridden(game, () => {
          const gap = Math.abs(b.x - game.x);
          if (b.action === "rush" && (b.target - b.x) * (game.x - b.x) > 0) {
            if (way === "jump" && gap < (enraged ? 17 : 13) * 0.4 && game.ground) game.press("jump");
            if (way === "dash" && gap < 3.4) game.face = Math.sign(b.x - game.x), game.press("dash");
          }
          late.push(b.action === "aim" ? game.x : refuge(game));
          return steer(game, late[Math.max(0, late.length - 25)]);
        });
        expect(game.hp, `${way} at ${x - arena}, enraged ${enraged}`).toBe(5);
      }
    }
});

test("a new ring brings the next power, and the dark joins below half health", () => {
  const game = fight();
  const b = game.boss;
  const told: Power[] = [b.power];
  const shown = new Set<Power>();
  let grown = b.grown;
  play(game, () => {
    game.immune = 9;
    if (!["hover", "rest", "daze"].includes(b.action)) shown.add(b.wielding);
    if (b.grown !== grown) {
      grown = b.grown;
      told.push(b.power);
    }
    // Let each ring show itself, then break it.
    if (b.exposed <= 0 && b.action === "rest" && game.time - b.grown > 6) b.shards = [];
    // In the fourth daze she brings him to half.
    if (told.length === 4 && b.exposed > 1) {
      b.hp = bossHP / 2 + 1;
      Object.assign(game, { x: b.x - 1.2, face: 1 });
      game.press("attack");
    }
    return 0;
  }, () => told.length >= 9, 150);
  expect(told).toEqual(["Ember", "Frost", "Volt", "Ember", "Dark", "Ember", "Frost", "Volt", "Dark"]);
  expect(shown).toEqual(new Set(["Ember", "Frost", "Volt", "Dark"]));
});

test("combined attacks follow one another and are never both biting", () => {
  for (const [first, second] of [["Ember", "Dark"], ["Dark", "Ember"], ["Frost", "Volt"], ["Volt", "Frost"]] as const) {
    const game = turn(first, arena + 5, true);
    const b = game.boss;
    const wielded: Power[] = [];
    let most = 0;
    play(game, () => {
      game.immune = 9;
      if (wielded.at(-1) !== b.wielding) wielded.push(b.wielding);
      const now = game.time;
      const biting = [
        b.action === "rush" || game.hazards.some((h) => h.element === "Ember" && now >= h.at),
        b.icicles.some((p) => now >= p.at - icicleFall),
        game.hazards.some((h) => h.element === "Volt" && now >= h.at),
        b.thorns.some((h) => now >= h.at),
        b.shards.some((p) => p.state === "fly"),
        game.shots.some((p) => p.wave),
      ];
      most = Math.max(most, biting.filter(Boolean).length);
      return game.time % 6 < 3 ? 1 : -1;
    }, () => wielded.length >= 2 && b.action === "rest", 15);
    expect(most, `${first} then ${second}`).toBe(1);
    expect(wielded.slice(0, 2)).toEqual([first, second]);
  }
});

test("under the floor he can neither strike nor be struck", () => {
  const game = turn("Dark", arena + 5);
  const b = game.boss;
  play(game, () => 0, () => sunk(b));
  const count = b.shards.length;
  const blows: string[] = [];
  play(game, () => {
    game.x = b.x - 0.4;
    if (game.howlCD <= 0) game.press("howl");
    game.press("attack");
    return 0;
  }, () => b.thorns.length > 0).forEach((fx) => ["block", "break", "hurt"].includes(fx) && blows.push(fx));
  expect(blows).toEqual([]);
  expect(b.shards.length).toBe(count);
  expect(b.hp).toBe(bossHP);
});

test("the shroud closes in, costs nothing more, and lifts with a dash or in time", () => {
  for (const dash of [true, false]) {
    const game = fight();
    Object.assign(game.boss, { timer: 99, action: "rest", x: arena + 2, target: arena + 2 });
    game.damage(false, game.x - 1, 1, "Dark");
    const { hp } = game;
    let darkest = 0;
    for (let i = 0; i < 60; i++) game.step(dt, 0, false), (darkest = Math.max(darkest, game.shroud));
    expect(darkest).toBe(1);
    if (dash) game.press("dash");
    for (let i = 0; i < 3; i++) game.step(dt, 0, false);
    expect(game.shroud).toBe(dash ? 0 : 1);
    for (let i = 0; i < shroudTime * 120; i++) game.step(dt, 0, false);
    expect(game.shroud).toBe(0);
    expect(game.hp).toBe(hp);
  }
});

test("a burn or a shock can be the last straw, and what she carried goes out with him", () => {
  for (const element of ["Ember", "Volt"] as const) {
    const game = fight();
    const b = game.boss;
    Object.assign(b, { hp: 1, shards: [], exposed: 9, action: "daze", x: game.x + 5 });
    game.element = element;
    game.charges = 3;
    if (element === "Ember") Object.assign(b, { burnTicks: 3, nextBurn: game.time + 0.1 });
    else b.shockAt = game.time + 0.1;
    play(game, nothing, () => game.finale.act === "fall", 2);
    expect([b.hp, game.element, game.charges, game.previousElement]).toEqual([0, null, 0, element]);
    play(game, duelist(), () => game.won);
  }
});

test("losing her last heart before his fall restarts the whole fight", () => {
  const game = fight();
  Object.assign(game.boss, { hp: 20, power: "Volt", rings: 5, icicles: [{ x: game.x, born: game.time, at: game.time + 9 }] });
  game.hp = 1;
  game.damage(false, game.x + 1);
  expect(game.finale.act).toBe(null);
  expect(game.fighting).toBe(false);
  expect(game.x).toBeLessThan(arena);
  expect(game.hp).toBe(5);
  expect([game.boss.hp, game.boss.power, game.boss.rings, game.boss.icicles.length]).toEqual([bossHP, "Ember", 0, 0]);
});

test("the finale runs from the first gasp to the morning without a jolt, and always on safe ground", () => {
  const game = showdown();
  const { finale } = game;
  const duel = duelist();
  const acts: Act[] = [];
  const spent: Partial<Record<Act, number>> = {};
  let last = { x: game.x, y: game.y, dog: game.dog.x, bx: game.boss.x, by: game.boss.y, light: 0, gloom: 0, lit: 0, push: 0 };
  // The quickest anything moved in one frame, and anything that ran backwards.
  const quickest = { girl: 0, hound: 0, boss: 0, gloom: 0 };
  const wrong: string[] = [];
  const heard = play(game, () => {
    const act = finale.act!;
    spent[act] = (spent[act] ?? 0) + dt;
    if (acts.at(-1) !== act) {
      acts.push(act);
      expect(game.x).toBeGreaterThan(arena + 0.4);
      expect(game.x).toBeLessThan(end - 0.4);
      if (act !== "fall" && act !== "clash") expect(game.ground, act).toBe(game.platform);
      expect(game.stagger).toBeLessThanOrEqual(0);
    }
    const seen = { x: game.x, y: game.y, dog: game.dog.x, bx: game.boss.x, by: game.boss.y, light: finale.light, gloom: finale.gloom, lit: finale.lit, push: finale.push };
    quickest.girl = Math.max(quickest.girl, Math.hypot(seen.x - last.x, seen.y - last.y));
    quickest.hound = Math.max(quickest.hound, Math.abs(seen.dog - last.dog));
    quickest.boss = Math.max(quickest.boss, Math.hypot(seen.bx - last.bx, seen.by - last.by));
    quickest.gloom = Math.max(quickest.gloom, Math.abs(seen.gloom - last.gloom));
    if (seen.push < last.push || seen.lit < last.lit) wrong.push("lost ground in " + act);
    if (act === "dark" && (finale.gloom < 1 || finale.light < 1 || finale.lit > rounds)) wrong.push("the dark broke");
    last = seen;
    return duel(game);
  }, () => game.won, 120, true);
  expect(acts).toEqual(["fall", "dark", "clash", "cut", "free"]);
  expect(wrong).toEqual([]);
  expect(quickest.girl).toBeLessThan(0.2);
  expect(quickest.hound).toBeLessThan(0.35);
  expect(quickest.boss).toBeLessThan(0.15);
  expect(quickest.gloom).toBeLessThan(0.02);
  // Every beat is announced once and in its place.
  const story = ["falter", "inhale", "mane", "knock", "growl", "gift", "radiance", "ready", "clash", "gather", "leap", "sever", "moths", "plop", "sniff", "lick", "sprout", "beam", "win"];
  expect(heard.filter((fx) => story.includes(fx))).toEqual(story);
  for (const [fx, times] of [["loom", 2], ["sweep", 2], ["stir", 2], ["orb", 3], ["hurl", 3], ["parry", 3], ["burst", 3], ["blossom", 3]] as const)
    expect(heard.filter((h) => h === fx).length, fx).toBe(times);
  expect(heard).not.toContain("hurt");
  expect(game.hp).toBe(5);
  const total = Object.values(spent).reduce((a, b) => a + b);
  expect(total).toBeGreaterThan(65);
  expect(total).toBeLessThan(90);
  expect(spent.fall).toBeCloseTo(scenes.fall, 0);
  // He is small, freed and beside them through the dawn; the dawn form fades.
  expect(finale.freed).toEqual({ x: game.boss.x, y: game.boss.y });
  expect([finale.gloom, finale.mane, finale.scene]).toEqual([0, 0, false]);
  expect(finale.swell).toBeLessThan(0.5);
  for (let i = 0; i < 120 * 7; i++) game.step(dt, 0, false);
  expect(finale.light).toBe(0);
  expect(game.resting).toBe(true);
  expect(Math.abs(game.dog.x - game.boss.x)).toBeGreaterThan(0.8);
  expect(Math.abs(game.x - game.boss.x)).toBeGreaterThan(2);
  expect(Math.abs(game.x - game.boss.x)).toBeLessThan(4);
});

test("in the fall she is thrown to her knees and the hound comes to stand before her", () => {
  for (const x of [arena + 0.5, arena + 9, end - 0.5]) {
    const game = fight(x);
    game.finale.begin();
    play(game, nothing, () => game.finale.time > beats.fall.gift, 20);
    expect(game.face).toBe(1);
    expect(game.dog.x - game.x).toBeCloseTo(0.95, 1);
    expect(game.dog.face).toBe(1);
    expect(Math.abs(game.dog.speed)).toBeLessThan(0.5);
    expect(game.boss.x - game.x).toBeGreaterThan(5);
    expect([game.finale.gloom, game.finale.mane, game.finale.light]).toEqual([1, 1, 0]);
  }
});

test("the hand is cleared by a jump and the lit ground keeps her from the thorns", () => {
  for (const careful of [true, false]) {
    const game = showdown();
    const { finale } = game;
    reach(game, "dark");
    game.immune = 0;
    // First the hand alone.
    play(game, () => {
      const h = finale.threats[0];
      if (careful && h && game.time > h.at && Math.abs(handX(h, game.time) - game.x) < 3.4 && game.ground) game.press("jump");
      return 0;
    }, () => finale.phase === "wind", 20, true);
    expect(game.hp, "hand").toBe(careful ? 5 : 4);
    reachRound(game, 1);
    const { hp } = game;
    play(game, () => {
      const h = finale.haven;
      if (!h) return 0;
      const middle = (h.x + h.end) / 2;
      return careful && Math.abs(middle - game.x) > 0.5 ? Math.sign(middle - game.x) : 0;
    }, () => finale.phase === "wind", 20, true);
    expect(game.hp, "thorns").toBe(careful ? hp : hp - 1);
  }
});
test("the lightest tap of jump clears the hand, with a fifth of a second to spare", () => {
  for (const lit of [0, 2]) {
    let good = 0;
    // `lead` is how long before the hand reaches her she jumps.
    for (let lead = 0; lead < 0.8; lead += 0.02) {
      const game = showdown();
      const { finale } = game;
      reach(game, "dark");
      finale.lit = lit;
      game.immune = 0;
      const { hp } = game;
      let tapped = -9;
      for (let i = 0; i < 1440 && finale.phase !== "wind" && finale.threats[0]?.kind !== "thorns"; i++) {
        const h = finale.threats[0];
        if (h && tapped < 0 && game.time > h.at) {
          const speed = (h.end - h.x) / (h.until - h.at);
          if ((game.x - handX(h, game.time)) / speed < lead) {
            game.press("jump");
            tapped = game.time;
          }
        }
        game.step(dt, 0, game.time - tapped < 0.08);
      }
      expect(tapped).toBeGreaterThan(0);
      if (game.hp === hp) good += 0.02;
    }
    expect(good, `with ${lit} rounds won`).toBeGreaterThan(0.2);
  }
});
function reachRound(game: Simulation, lit: number) {
  play(game, duelist(), () => game.finale.lit === lit && game.finale.phase === "still");
  game.immune = 0;
}

test("stick, cleave and howl all send the orb back, from the ground or the air", () => {
  for (const [move, range] of [["attack", 3], ["cleave", 5.5], ["howl", 6]] as const)
    for (const air of [false, true]) {
      const game = showdown();
      const { finale } = game;
      reach(game, "dark");
      finale.lit = 1;
      play(game, () => {
        const o = finale.orb;
        if (!o || finale.phase !== "orb" || o.returned) return finale.haven ? Math.sign((finale.haven.x + finale.haven.end) / 2 - game.x) : 0;
        if (Math.abs(o.x - game.x) < range + 1 && game.ground && air) game.press("jump");
        if (Math.abs(o.x - game.x) < range && game.special <= 0) game.press(move);
        return 0;
      }, () => finale.lit === 2, 20, true);
      expect(finale.misses, move).toBe(0);
      expect(game.hp, move).toBe(5);
    }
});

test("a missed orb comes again, slower, and the hound will not watch forever", () => {
  const game = showdown();
  const { finale } = game;
  reach(game, "dark");
  const flights: number[] = [];
  let thrown = 0;
  const emit = game.emit;
  game.emit = (fx) => {
    if (fx === "hurl") thrown = game.time;
    if (fx === "splash") flights.push(game.time - thrown);
  };
  play(game, () => ((game.immune = 0), game.hp = 5, 0), () => finale.lit === 1);
  game.emit = emit;
  expect(flights).toHaveLength(3);
  expect(flights[2]).toBeGreaterThan(flights[0] * 1.15);
  expect(finale.threats).toEqual([]);
});

test("her last heart is caught by the hound, who gives three back in the same round", () => {
  for (const ward of [false, true]) {
    const game = showdown();
    const { finale } = game;
    reach(game, "dark");
    reachRound(game, 1);
    game.hp = 1;
    game.ward = ward;
    const heard = play(game, nothing, () => heardHurt(), 20);
    function heardHurt() {
      return game.immune > 1;
    }
    expect(heard.includes("rescue")).toBe(!ward);
    expect(game.hp).toBe(ward ? 1 : 3);
    expect(finale.caughtAt === game.time).toBe(!ward);
    expect([finale.act, finale.lit, game.boss.hp]).toEqual(["dark", 1, 0]);
    play(game, duelist(), () => game.won);
  }
});

test("a player who does nothing at all is still carried to the morning", () => {
  for (const x of [arena + 1, end - 1]) {
    const game = fight(x);
    game.finale.begin();
    play(game, nothing, () => game.won, 240);
    expect(game.hp).toBeGreaterThan(0);
  }
});

test("nothing she tries in the dark can lose or stall it", () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let run = 0; run < 12; run++) {
    const game = new Simulation(shrines.length - 1, run % 2 ? { boons: ["shield", "storm", "wings", "sun", "heartwood"], solved: [] } : undefined);
    game.finale.begin();
    let dir = 0,
      leftmost = Infinity,
      weakest = 6;
    play(game, () => {
      if (random() < 0.03) dir = Math.floor(random() * 3) - 1;
      if (random() < 0.05) game.press((["jump", "dash", "attack", "cleave", "howl"] as const)[Math.floor(random() * 5)]);
      leftmost = Math.min(leftmost, game.x);
      weakest = Math.min(weakest, game.hp);
      return dir;
    }, () => game.won, 200);
    expect(leftmost).toBeGreaterThan(arena);
    expect(weakest).toBeGreaterThan(0);
    expect(game.finale.lit).toBe(rounds);
  }
});

test("the clash is won by mashing, by holding, and in the end by standing firm", () => {
  const times = (["mash", "hold", "nothing"] as const).map((struggle) => {
    const game = showdown();
    reach(game, "clash");
    const at = game.time;
    const { hp } = game;
    reach(game, "cut", { struggle });
    expect(game.finale.push).toBe(1);
    expect(game.hp).toBe(hp);
    return game.time - at;
  });
  for (const t of times.slice(0, 2)) {
    expect(t).toBeGreaterThan(6);
    expect(t).toBeLessThan(10);
  }
  expect(times[2]).toBeGreaterThan(times[1] + 3);
  expect(times[2]).toBeLessThan(18);
});

test("holding jump skips a scene into the state it would have ended in", () => {
  const snapshot = (g: Simulation) => {
    const { act, gloom, light, mane, swell, lit, orb, threats, freed, scene } = g.finale;
    const r = (v: number) => +v.toFixed(1);
    return { act, gloom, light, mane, swell: r(swell), lit, orb, threats, scene, freed: freed && { x: r(freed.x), y: r(freed.y) }, x: g.won ? Math.round(g.x) : null, face: g.face, ground: !!g.ground, won: g.won, boss: r(g.boss.x) };
  };
  for (const act of ["fall", "cut", "free"] as const) {
    const ends = [false, true].map((skip) => {
      const game = showdown();
      if (act !== "fall") reach(game, act);
      const over = () => game.finale.act !== act || game.won;
      if (skip) {
        // A button held since the fight means nothing, and neither does a tap.
        for (let i = 0; i < 200; i++) game.step(dt, 0, true);
        expect(over()).toBe(false);
        expect(game.finale.skipping).toBe(0);
        for (let i = 0; i < 40; i++) game.step(dt, 0, i < 4 || i > 6);
        expect(over()).toBe(false);
        expect(game.finale.skipping).toBeGreaterThan(0.2);
        for (let i = 0; i < 90 && !over(); i++) game.step(dt, 0, true);
        expect(over()).toBe(true);
      } else play(game, nothing, over, 20);
      const state = snapshot(game);
      if (game.won) for (let i = 0; i < 400; i++) game.step(dt, 0, false);
      else play(game, duelist(), () => game.won);
      return state;
    });
    expect(ends[1], act).toEqual(ends[0]);
  }
  const game = showdown();
  expect(game.finale.skip()).toBe(false);
  for (let i = 0; i < 130; i++) game.step(dt, 0, false);
  expect(game.finale.skip()).toBe(true);
  expect(game.finale.skip()).toBe(false);
});

test("the showdown can start from the last shrine, and only once", () => {
  const game = showdown();
  expect(game.fighting).toBe(true);
  expect(game.x).toBeGreaterThan(arena);
  for (let i = 0; i < 240; i++) game.step(dt, 0, false);
  const { time } = game.finale;
  game.finale.begin();
  expect(game.finale.time).toBe(time);
});
