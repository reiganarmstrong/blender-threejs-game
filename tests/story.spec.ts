import { expect, test } from "@playwright/test";
import { Simulation, type Effect } from "../src/game/Simulation";
import { before, encounter, places } from "../src/game/Story";
import { reading, scripts, type Act, type Script } from "../src/game/Script";
import { arena, shrines } from "../src/game/level";
import { duelist } from "./pilot";

const dt = 1 / 120;
const names = Object.keys(scripts) as Act[];
const lines = (act: Act) => (scripts[act] as Script).beats.filter((b) => b.say);
const idle = (game: Simulation, seconds: number, held = false) => {
  for (let i = 0; i < seconds * 120; i++) game.step(dt, 0, held);
};
const tap = (game: Simulation) => {
  idle(game, 0.1, true);
  idle(game, 0.05);
};
// Begins the story at a shrine, with everything before it already told.
function waking(shrine: number, told = before(shrine)) {
  const game = new Simulation(shrine);
  game.story.start(told);
  return game;
}
function until(game: Simulation, done: () => boolean, seconds: number, dir = 0) {
  for (let i = 0; i < seconds * 120 && !done(); i++) game.step(dt, dir, false);
  expect(done(), "in time").toBe(true);
}
const scenes = { fetch: 0, ledge: 1, thorns: 2, fire: 5, thanks: 6 } as const;
// Plays up to the opening moment of a scene.
function opening(scene: keyof typeof scenes | "confront") {
  if (scene === "confront") {
    const game = waking(6, [...before(6), "thanks"]);
    until(game, () => game.story.scene === scene, 20, 1);
    return game;
  }
  const shrine = scenes[scene];
  const game = waking(shrine);
  if (shrine) until(game, () => game.story.scene === scene, 8, game.x < shrines[shrine].x + 5 ? 1 : 0);
  return game;
}

test("every line is given time to be read, by somebody with a name", () => {
  for (const act of names)
    for (const { name, say, at, end } of lines(act)) {
      const [who, text] = say!;
      expect(["Girl", "Spirit", "Bald Boy", "Boy"], `${act} ${name}`).toContain(who);
      expect(end - at, text).toBeGreaterThanOrEqual(reading(text) - 1e-9);
      expect(text, "typographic quotes").not.toMatch(/["']/);
    }
  for (const act of names) {
    const found = (scripts[act] as Script).beats.map((b) => b.name);
    expect(new Set(found).size, `${act} names each beat once`).toBe(found.length);
  }
});

test("each scene holds the world still, plays through, and is never shown again", () => {
  test.setTimeout(60000);
  for (const scene of ["fetch", "ledge", "thorns", "fire", "thanks", "confront"] as const) {
    const game = opening(scene);
    expect(game.story.watching, scene).toBe(true);
    const { hp } = game;
    const heard: Effect[] = [];
    game.emit = (fx) => heard.push(fx);
    const limit = 120 * (scripts[scene].length + 1);
    let far = 0, last = { x: game.x, dog: game.dog.x };
    let i = 0;
    for (; game.story.scene && i < limit; i++) {
      // Buttons and directions mean nothing to the pair in here.
      game.step(dt, i % 200 < 100 ? 1 : -1, false);
      far = Math.max(far, Math.abs(game.x - last.x));
      last = { x: game.x, dog: game.dog.x };
    }
    expect(i / 120, scene).toBeCloseTo(scripts[scene].length, 0);
    expect(far, scene).toBeLessThan(0.2);
    expect(game.hp, scene).toBe(hp);
    expect(game.ground, scene).toBeTruthy();
    for (const b of (scripts[scene] as Script).beats) if (b.fx && b.at > 0.05) expect(heard, `${scene} ${b.name}`).toContain(b.fx);
    expect(game.story.told!.has(scene)).toBe(true);
    if (scene === "confront") {
      expect(game.fighting).toBe(true);
      continue;
    }
    // She may stand on the spot, or die and come back. It doesn't happen again.
    idle(game, 3);
    expect(game.story.scene, scene).toBe(null);
    game.hp = 1;
    game.immune = 0;
    game.damage(false, game.x + 1);
    idle(game, 4);
    expect(game.story.scene, scene).toBe(null);
  }
});

test("holding jump skips a scene, and leaves everyone where it would have", () => {
  for (const scene of ["fetch", "ledge", "thorns", "fire", "thanks", "confront"] as const) {
    const [watched, skipped] = [false, true].map((skip) => {
      const game = opening(scene);
      if (skip) {
        idle(game, 0.5);
        idle(game, 0.6, true);
        expect(game.story.scene, scene).toBe(scene);
        expect(game.story.skipping).toBeGreaterThan(0.2);
        idle(game, 0.5, true);
      } else until(game, () => !game.story.scene, scripts[scene].length + 1);
      expect(game.story.scene, scene).toBe(null);
      return { x: +game.x.toFixed(1), y: +game.y.toFixed(1), fighting: game.fighting, hp: game.hp, told: [...game.story.told!].sort() };
    });
    expect(skipped, scene).toEqual(watched);
  }
});

test("a button held since before a scene neither skips nor hurries it", () => {
  const game = opening("thanks");
  idle(game, 3, true);
  expect(game.story.scene).toBe("thanks");
  expect(game.story.time).toBeCloseTo(3, 1);
  expect(game.story.skipping).toBe(0);
  // Pressing again counts at once, even if no frame ever saw the button up.
  game.press("jump");
  idle(game, 1.1, true);
  expect(game.story.scene).toBe(null);
});

test("a tap hurries on to the next beat without missing one", () => {
  const game = opening("fetch");
  idle(game, 0.6);
  const at = scripts.fetch.beats[0].end;
  expect(game.story.rushing).toBe(false);
  tap(game);
  expect(game.story.rushing).toBe(true);
  until(game, () => !game.story.rushing, 2);
  expect(game.story.time).toBeGreaterThanOrEqual(at);
  expect(game.story.time).toBeLessThan(at + 0.1);
  // Any button does it, and a skip is still possible afterwards.
  game.press("attack");
  expect(game.story.rushing).toBe(true);
  expect(game.swing).toBeLessThanOrEqual(0);
  until(game, () => !game.story.rushing, 3);
  idle(game, 1.2, true);
  expect(game.story.scene).toBe(null);
});

test("an aside plays over the action, and a line can be sent away", () => {
  const game = waking(0, ["fetch"]);
  expect(game.story.scene).toBe(null);
  expect(game.story.tap(), "nothing to dismiss").toBe(false);
  game.enter(places.cinder.x + 2, places.cinder);
  for (const foe of game.foes) if (foe.home === places.cinder) foe.hp = 0;
  until(game, () => game.story.aside === "cinder", 2);
  const { x } = game;
  until(game, () => !!game.story.beat?.say, 2, 1);
  expect(game.x, "she keeps control").toBeGreaterThan(x + 0.5);
  const first = game.story.beat;
  expect(game.story.tap()).toBe(true);
  expect(game.story.beat).not.toBe(first);
  until(game, () => !game.story.aside, 15);
  idle(game, 2);
  expect(game.story.aside).toBe(null);
  expect(game.story.told!.has("cinder")).toBe(true);
});

test("what came before a shrine is known when a journey continues there", () => {
  expect(before(0)).toEqual([]);
  for (let i = 1; i <= 6; i++) expect(before(i).length).toBeGreaterThan(before(i - 1).length);
  const game = waking(6);
  until(game, () => game.story.scene === "thanks", 6, 1);
  expect(game.story.told!.has("ledge")).toBe(true);
});

test("Bald Boy only argues once: another try goes straight to the fight", () => {
  const game = waking(6, [...before(6), "thanks", "confront"]);
  until(game, () => game.fighting, 20, 1);
  expect(game.story.scene).toBe(null);
  // Nor does a game without a story, as in a developer jump past it.
  const bare = new Simulation(6);
  bare.x = arena + 1;
  encounter(bare, false);
  expect(bare.story.scene).toBe(null);
});

test("the credits can be hurried or skipped, and end in the title picture", () => {
  const ends = [false, true].map((skip) => {
    const game = new Simulation(6);
    game.finale.begin();
    const duel = duelist();
    for (let i = 0; i < 120 * 160 && !game.won; i++) game.step(dt, duel(game), false);
    expect(game.story.scene).toBe("credits");
    idle(game, 0.5);
    if (skip) idle(game, 1.1, true);
    else until(game, () => game.story.finished, scripts.credits.length + 1);
    expect(game.story.finished).toBe(true);
    return [game.x, game.dog.x, game.story.boy.x, game.face];
  });
  expect(ends[1]).toEqual(ends[0]);
});
