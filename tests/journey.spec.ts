import { expect, test } from "@playwright/test";
import { Simulation, bossHP } from "../src/game/Simulation";
import { landscape, positionLift } from "../src/game/Terrain";
import { altitude, arena, course, shrines, sidePaths, type Ledge } from "../src/game/level";

const dt = 1 / 120;
test("the whole course and both boss phases are beatable with normal inputs", () => {
  const game = new Simulation();
  const visited = new Set<Ledge>();
  const launches = new Set();
  const phases = new Set<string>();
  let jump: { from: Ledge; target: Ledge; start: number; knocked?: boolean } | undefined;
  // React to the same positions a player can see. No teleports or grants.
  for (let frame = 0; frame < 120 * 480 && !game.won; frame++) {
    let dir = 1;
    if (game.ground) visited.add(game.ground);
    if (game.fighting) {
      const boss = game.boss;
      phases.add(boss.action);
      const dx = boss.x - game.x;
      // Shatter whatever shard comes into reach; strike the head only once exposed.
      const near = boss.shards.find(
        (p) => p.grow > 0.6 && Math.abs(p.x - game.x) < 2.3 && Math.abs(p.y - game.y - 1) < 1.5,
      );
      if (boss.exposed > 0) dir = Math.abs(dx) > 1.85 || game.face !== Math.sign(dx) ? Math.sign(dx) : 0;
      else if (near) dir = Math.sign(near.x - game.x) !== game.face ? Math.sign(near.x - game.x) : 0;
      else dir = Math.abs(Math.abs(dx) - 3.4) < 0.4 ? 0 : Math.sign(dx) * Math.sign(Math.abs(dx) - 3.4);
      if (game.special <= 0) {
        if (game.cleaveCD <= 0 && Math.abs(dx) < 6) game.press("cleave");
        else if (game.howlCD <= 0 && Math.abs(dx) < 6) game.press("howl");
        else if (near || (boss.exposed > 0 && Math.abs(dx) < 3)) game.press("attack");
      }
      if ((boss.action === "rush" || boss.action === "drop") && game.ground) game.press("jump");
    } else if (game.safe.platform.shaft && game.x > game.safe.platform.end - 4.12) {
      const floor = game.safe.platform;
      const rise = game.y - floor.y;
      if (game.ground === floor) {
        if (game.x > floor.end - 1.98) game.press("jump");
      } else if (game.wall && rise > 0.2) game.press("jump");
      else if (rise >= floor.shaft! - 0.1) dir = 1;
      else dir = game.vx < 0 ? -1 : 1;
    } else if (game.caught) {
      launches.add(game.caught);
      game.press("jump");
    } else if (jump) {
      const { from, target, start } = jump;
      const goal = target.thorns ? target.x + 1.2 : target.x + (target.end - target.x) * 0.5;
      if (game.stagger > 0) jump.knocked = true;
      if (game.ground) {
        // A knockback may legitimately carry the girl elsewhere; re-plan from there.
        if (game.ground !== target && jump.knocked) {
          jump = undefined;
          continue;
        }
        if (game.ground !== target)
          throw Error(
            "miss " +
              course.indexOf(from) +
              " landed " +
              course.indexOf(game.ground) +
              " x=" +
              game.x +
              " hp=" +
              game.hp,
          );
        jump = undefined;
        dir = 0;
      } else {
        const elapsed = frame - start;
        const gap = Math.max(target.x - from.end, from.x - target.end);
        const spring = target.feature === "spring";
        if (spring && game.vy > 12) {
          visited.add(target);
          jump = { from: target, target: course[course.indexOf(target) + 1], start: frame };
        }
        if (from.lights) {
          const next = from.lights.find((l) => !launches.has(l));
          dir = game.x < (next?.x ?? target.x + 1.52) - 0.32 ? 1 : 0;
        } else if (target !== from) {
          dir = Math.abs(goal - game.x) < 0.31 ? 0 : Math.sign(goal - game.x);
          if (
            elapsed === 49 &&
            from.feature !== "spring" &&
            !spring &&
            (gap > 3.6 || target.y - from.y > 2 || target.feature === "lift")
          )
            game.press("jump");
          if (elapsed === 84 && gap >= 5.5) game.press("dash");
        }
      }
    } else if (game.ground) {
      const p = game.ground;
      const f = game.foes.find((f) => f.home === p && f.hp > 0);
      if (f) {
        const dx = f.x - game.x;
        dir = Math.abs(dx) > 1.33 || Math.sign(dx) !== game.face ? Math.sign(dx) : 0;
        if (f.kind === 2 && (game.dash > 0 || Math.sign(dx) === -f.face)) {
          // Wait for the windup, dash through, then turn back to strike the seed.
          dir = Math.abs(dx) > 2.12 ? Math.sign(dx) : 0;
          if (
            f.action !== "idle" &&
            Math.abs(dx) < 2.2 &&
            game.dashCD <= 0 &&
            game.special <= 0 &&
            game.swing <= 0
          ) {
            dir = Math.sign(dx);
            game.press("dash");
          }
        } else if (Math.abs(dx) < 5.6 && game.save >= 3 && game.cleaveCD <= 0) game.press("cleave");
        else if (Math.abs(dx) < 5.6 && game.save >= 4 && game.howlCD <= 0) game.press("howl");
        else if (Math.abs(dx) < 2.28) {
          game.press("attack");
          if (f.kind === 1 && game.y + 0.95 < f.y - 1.38 && game.swing <= 0) game.press("jump");
        }
      } else if (p.thorns && game.x > (p.x + p.end) / 2 - 1.75 && game.x < (p.x + p.end) / 2 - 1) {
        jump = { from: p, target: p, start: frame };
        game.press("jump");
      } else if (!p.ramp && p.end < arena) {
        dir = p.direction ?? 1;
        if (dir === 1 ? game.x > p.end - 0.41 : game.x < p.x + 0.44) {
          if (p.feature === "lift" && game.y < p.y + 1.55) dir = 0;
          else {
            jump = { from: p, target: course[course.indexOf(p) + 1], start: frame };
            game.press("jump");
          }
        }
      }
    } else {
      game.press("attack");
      dir = 0;
    }
    game.step(dt, dir, true);
  }
  expect(launches.size).toBe(course.reduce((sum, p) => sum + (p.lights?.length ?? 0), 0));
  expect(visited.size).toEqual(course.length);
  expect(game.save).toBe(shrines.length - 1);
  expect(game.foes.every((f) => f.hp <= 0)).toBe(true);
  expect(phases).toEqual(new Set(["hover", "rest", "aim", "rush", "rise", "drop", "daze"]));
  expect(game.won).toBe(true);
});

test("pits return the duo to safety, then restore full health at the shrine", () => {
  const game = new Simulation(2);
  const spawn = game.x;
  for (let hp = 5; hp > 0; hp--) {
    for (let frame = 0; game.hp === hp && frame < 600; frame++) game.step(dt, 1, false);
    expect(game.hp).toBe(hp === 1 ? 5 : hp - 1);
    expect(game.ground).toBe(shrines[2]);
    expect(Math.abs(game.x - game.dog.x)).toBeLessThan(2);
  }
  expect(game.x).toBe(spawn);
  expect(game.save).toBe(2);
});

test("shrine powers are gated and specials respect cooldowns", () => {
  const game = new Simulation();
  for (const action of ["dash", "cleave", "howl"] as const) {
    game.press(action);
    game.step(dt, 0, false);
  }
  expect(Math.max(game.dash, game.cleaveCD, game.howlCD)).toBeLessThanOrEqual(0);
  const powered = new Simulation(4);
  powered.shots.push({ x: powered.x + 2, y: powered.y + 1, vx: 0, vy: 0, wave: false, life: 2 });
  powered.press("howl");
  // The shot is cancelled by the blast on release, not when the cast begins.
  powered.step(dt, 0, false);
  for (let i = 0; i < 120 && powered.special > 0; i++) powered.step(dt, 0, false);
  expect(powered.shots).toHaveLength(0);
  expect(powered.howlCD).toBeGreaterThan(7);
  for (let i = 0; i < 120; i++) powered.step(dt, 0, false);
  powered.press("howl");
  powered.step(dt, 0, false);
  expect(powered.howlCD).toBeLessThan(7);
  powered.press("cleave");
  powered.step(dt, 0, false);
  expect(powered.cleaveCD).toBe(5);
});

test("the hound hunts on sight, with no stick input and no attacks across gaps", () => {
  const game = new Simulation();
  const foe = game.foes[0];
  const effects: string[] = [];
  game.emit = (effect) => effects.push(effect);
  for (let i = 0; i < 600 && game.ground !== course[1]; i++) {
    if (game.x > course[0].end - 0.45 && game.ground) game.press("jump");
    game.step(dt, 1, true);
  }
  expect(game.ground).toBe(course[1]);
  for (let i = 0; i < 120; i++) game.step(dt, 0, false);
  expect(foe.hp).toBe(foe.max);
  for (let i = 0; i < 500 && !effects.includes("bite"); i++) {
    if (game.x > course[1].end - 0.4 && game.ground === course[1]) game.press("jump");
    game.step(dt, game.x < foe.home.x + 2.2 ? 1 : 0, true);
  }
  expect(foe.hp).toBe(foe.max - 1);
  expect(game.combo).toBe(0);
  expect(effects).toContain("bite");
});

test("the hound plants its paws for Spirit Cleave and lets the wave travel", () => {
  const game = new Simulation(4);
  const rest = game.dog.x;
  for (let strike = 0; strike < 3; strike++) {
    game.press("attack");
    for (let i = 0; i < 37; i++) {
      game.step(dt, 0, false);
      expect(game.dog.x).toBeCloseTo(rest);
      expect(game.dog.pounce).toBe(0);
    }
  }
  expect(game.combo).toBe(3);
  game.press("cleave");
  for (let i = 0; i < 71; i++) {
    game.step(dt, 0, false);
    expect(game.dog.x).toBeCloseTo(rest);
    expect(game.dog.pounce).toBe(0);
  }
  expect(game.wave?.distance).toBeCloseTo(6.3);
});

test("both companions stay planted through the first dip and climb", () => {
  const game = new Simulation();
  let low = 0,
    separation = 0;
  for (let i = 0; i < 174; i++) {
    game.step(dt, 1, false);
    low = Math.min(low, game.y);
    separation = Math.max(separation, Math.abs(game.y - game.dog.y));
    expect(game.ground).toBe(course[0]);
    expect(game.y).toBeCloseTo(game.floor(course[0], game.x), 5);
    expect(game.dog.y).toBeCloseTo(game.floor(course[0], game.dog.x), 5);
  }
  expect(low).toBeLessThan(-1);
  expect(game.y - low).toBeGreaterThan(1);
  expect(separation).toBeGreaterThan(0.52);
});

test("walking across a joined bank works in both directions without jumping", () => {
  const game = new Simulation();
  const bank = course.find((p) => p.ramp)!;
  const next = course[course.indexOf(bank) + 1];
  game.x = bank.ramp!.start - 0.6;
  game.ground = bank;
  game.y = game.floor(bank);
  for (const dir of [1, -1]) {
    const target = dir === 1 ? next : bank;
    for (let frame = 0; frame < 100 && game.ground !== target; frame++) {
      const before = game.y;
      game.step(dt, dir, false);
      expect(game.ground).toBeTruthy();
      expect(Math.abs(game.y - before)).toBeLessThan(0.05);
    }
    expect(game.ground).toBe(target);
  }
});

test("a collapsing bough cannot become a respawn point or reset on a fall", () => {
  const game = new Simulation();
  const branch = course.find((p) => p.feature === "brittle")!;
  const last = course[course.indexOf(branch) - 1];
  game.ground = last;
  game.x = (last.x + last.end) / 2;
  game.y = game.floor(last);
  game.step(dt, 0, false);
  game.ground = null;
  game.x = (branch.x + branch.end) / 2;
  game.y = game.floor(branch) + 0.1;
  for (let i = 0; i < 30; i++) game.step(dt, 0, false);
  expect(game.ground).toBe(branch);
  const deadline = game.crumble.get(branch)!;
  expect(deadline).toBeGreaterThan(game.time);
  for (let i = 0; i < 300 && game.hp === 5; i++) game.step(dt, 0, false);
  expect(game.hp).toBe(4);
  expect(game.ground).toBe(last);
  expect(game.collapsed(branch)).toBe(true);
  expect(game.crumble.get(branch)).toBe(deadline);
  for (let i = 0; i < 300; i++) game.step(dt, 0, false);
  expect(game.collapsed(branch)).toBe(false);
  expect(game.crumble.has(branch)).toBe(false);
  expect(game.hp).toBe(4);
});

test("the hound gathers under the second jump and falls back into stride", () => {
  const game = new Simulation(1);
  const cues: string[] = [];
  game.emit = (fx) => cues.push(fx);
  game.press("jump");
  for (let i = 0; i < 50; i++) game.step(dt, 1, true);
  const firstPeak = game.y;
  expect(firstPeak - game.dog.y).toBeGreaterThan(1);
  game.press("jump");
  for (let i = 0; i < 18; i++) game.step(dt, 1, true);
  expect(game.y).toBeGreaterThan(firstPeak + 1);
  expect(game.y - game.dog.y).toBeGreaterThan(0.82);
  expect(Math.abs(game.x - game.dog.x)).toBeLessThan(0.52);
  for (let i = 0; i < 139; i++) game.step(dt, 0, true);
  expect(game.ground).toBe(shrines[1]);
  expect(game.x - game.dog.x).toBeCloseTo(1.37, 2);
  expect(cues.filter((f) => ["jump", "boost", "land"].includes(f))).toEqual(["jump", "boost", "land"]);
});

for (const kind of [3, 4]) {
  test(
    kind === 3 ? "leafback crouches, leaps, then lands" : "orchid moth warns, dives, then recovers",
    () => {
      const game = new Simulation(kind === 3 ? 0 : 1);
      const enemy = game.foes.find((f) => f.kind === kind)!;
      game.ground = enemy.home;
      game.x = enemy.x - 3.3;
      game.y = game.floor(enemy.home);
      game.dog.recovery = 8;
      enemy.timer = 0;
      game.step(dt, 0, false);
      expect(enemy.action).toBe("tell");
      const target = enemy.target;
      const heights: number[] = [];
      for (let i = 0; i < 240; i++) {
        game.step(dt, 0, false);
        if (enemy.action === "strike") {
          expect(enemy.target).toBe(target);
          heights.push(enemy.y - game.floor(enemy.home, enemy.x));
        }
      }
      expect(heights.length).toBeGreaterThan(70);
      expect(enemy.action).toBe("idle");
      if (kind === 3) expect(Math.max(...heights)).toBeGreaterThan(2.5);
      else expect(Math.min(...heights)).toBeLessThan(0.91);
      expect(game.hp).toBe(4);
    },
  );
}

test("vine tips stay anchored while both lashings ride the full lift cycle", () => {
  const lift = course.find((p) => p.feature === "lift")!;
  const { support, surface } = landscape(lift);
  const vertices = support.geometry.getAttribute("position");
  let peak = -Infinity,
    left = Infinity,
    right = Infinity;
  for (let i = 0; i < vertices.count; i++) {
    peak = Math.max(peak, vertices.getY(i));
    if (vertices.getX(i) < 2) left = Math.min(left, Math.abs(vertices.getY(i)));
    else right = Math.min(right, Math.abs(vertices.getY(i)));
  }
  expect(peak).toBeGreaterThan(16);
  expect(left).toBeLessThan(0.04);
  expect(right).toBeLessThan(0.04);
  for (let t = 0; t < 3.3; t += 0.25) {
    const travel = altitude(lift, t) - lift.y;
    positionLift(support, surface, travel);
    expect(surface.position.y).toBeCloseTo(travel, 6);
    expect(support.position.y).toBeCloseTo(surface.position.y, 6);
    expect(support.position.y + peak * support.scale.y).toBeCloseTo(peak, 2);
  }
  support.geometry.dispose();
  surface.geometry.dispose();
});

for (const [checkpoint, zone] of [
  [1, 1],
  [3, 2],
]) {
  test(`the optional route in zone ${zone} rejoins the main trail and protects against one hit`, () => {
    const game = new Simulation(checkpoint);
    const fork = course.find((p) => p.zone === zone && p.crown && p.y - p.crown.y > 10)!;
    const flower = sidePaths.find((p) => p.bloom && p.zone === zone)!;
    const exit = flower.exit!.exit ?? flower.exit!;
    const visited = new Set<Ledge>();
    game.x = fork.end - 1.55;
    game.ground = fork;
    game.y = game.floor(fork);
    game.hp = 4;
    let elapsed = -1;
    for (let i = 0; i < 480 && game.ground !== exit; i++) {
      if (game.ground === fork && game.x > fork.end - 0.38) {
        game.press("jump");
        elapsed = 0;
      }
      if (elapsed === 48) game.press("jump");
      if (zone === 2 && elapsed === 80) game.press("dash");
      if (elapsed >= 0) elapsed++;
      if (game.ground === flower && flower.exit !== exit && game.x > flower.end - 0.42) game.press("jump");
      game.step(dt, 1, true);
      if (game.ground) visited.add(game.ground);
    }
    expect(visited.has(flower)).toBe(true);
    expect(game.ground).toBe(exit);
    expect(game.crumble.size).toBe(0);
    expect(game.blooms.size).toBe(1);
    expect(game.ward).toBe(true);
    expect(game.hp).toBe(5);
    game.shots.push({ x: game.x, y: game.y + 0.5, vx: 0, vy: 0, wave: false, life: 1 });
    game.step(dt, 0, false);
    expect(game.ward).toBe(false);
    expect(game.hp).toBe(5);
  });
}

test("returning past a shrine keeps its checkpoint and unlocked powers", () => {
  const game = new Simulation(1);
  const shrine = shrines[1];
  for (let i = 0; i < 240 && game.zone === 1; i++) {
    if (game.ground === shrine && game.x < shrine.x + 0.39) game.press("jump");
    game.step(dt, -1, true);
  }
  expect(game.ground).toBe(course[course.indexOf(shrine) - 1]);
  expect(game.save).toBe(1);
  expect(game.zone).toBe(0);
  expect(game.double).toBe(true);
});

test("a wave crosses a connected slope and stops at the cliff", () => {
  const g = new Simulation();
  const ramp = course.find((p) => p.ramp)!;
  const neighbor = course[course.indexOf(ramp) + 1];
  g.shots.push({ x: ramp.end - 0.03, y: ramp.y, vx: 6, vy: 0, wave: true, terrain: ramp, life: 4 });
  g.step(dt, 0, false);
  expect(g.shots[0].terrain).toBe(neighbor);
  g.shots[0].x = neighbor.end - 0.03;
  g.step(dt, 0, false);
  expect(g.shots).toHaveLength(0);
});

test("the moth can finish a dive through an automatic bite", () => {
  const g = new Simulation(1);
  const moth = g.foes.find((f) => f.kind === 4)!;
  const before = course[course.indexOf(moth.home) - 1];
  g.ground = before;
  g.x = moth.home.x - 6;
  g.y = g.floor(before);
  g.dog.x = g.x - 1.37;
  g.dog.y = g.y;
  let biting = false;
  g.emit = (type) => {
    if (type === "bite" && moth.action === "strike") biting = true;
  };
  for (let i = 0; i < 360; i++) g.step(dt, g.x < moth.home.x + 1 ? 1 : 0, false);
  expect(biting).toBe(true);
  expect(moth.hp).toBeLessThan(moth.max);
  expect(g.hp).toBe(4);
});

test("Spirit Cleave strikes at the moving edge, once per enemy in the cast direction", () => {
  for (const face of [-1, 1]) {
    const g = new Simulation(4);
    g.face = face;
    const sentinel = g.foes.find((f) => f.kind === 2)!;
    const targets = [2, 5, -2, 7.5].map((d) => ({
      ...sentinel,
      face,
      heading: face,
      home: g.ground!,
      hp: 15,
      x: g.x + face * d,
      y: g.y + 1,
      stun: 5,
    }));
    g.foes = targets;
    const hp = () => targets.map((f) => f.hp);
    g.press("cleave");
    for (let i = 0; i < 25; i++) g.step(dt, 0, true);
    expect(hp()).toEqual([15, 15, 15, 15]);
    for (let i = 0; i < 16; i++) g.step(dt, 0, true);
    expect(hp()).toEqual([9, 15, 15, 15]);
    expect(targets[0].flash).toBeGreaterThan(0);
    for (let i = 0; i < 50; i++) g.step(dt, -face, true);
    expect(hp()).toEqual([9, 9, 15, 15]);
    expect(g.wave).toBeNull();
  }
});

test("a near miss chimes once without pulling the player sideways or catching them", () => {
  const g = new Simulation();
  const bank = course.find((p) => p.lights)!;
  const l = bank.lights![0];
  g.ground = null;
  g.safe = { platform: bank, x: bank.end - 1, y: bank.y };
  g.x = l.x - 0.8;
  g.y = l.y - 0.86;
  const cues: string[] = [];
  g.emit = (fx) => cues.push(fx);
  for (let i = 0; i < 44; i++) g.step(dt, 0, true);
  expect(g.x).toBeCloseTo(l.x - 0.8);
  expect(g.y).toBeLessThan(l.y - 1.5);
  expect(g.caught).toBeNull();
  expect(cues).toEqual(["approach"]);
});

test("contact eases to the core and a buffered tap launches through every chain with neutral steering", () => {
  for (const [i, bank] of course.entries()) {
    if (!bank.lights) continue;
    const g = new Simulation();
    g.ground = bank;
    g.safe = { platform: bank, x: bank.end - 0.5, y: bank.y };
    g.x = bank.end - 0.5;
    g.y = g.floor(bank);
    g.vx = 5.3;
    const cues: string[] = [];
    g.emit = (fx) => {
      if (["approach", "catch", "launch"].includes(fx)) cues.push(fx);
    };
    g.press("jump");
    for (const l of bank.lights) {
      for (let j = 0; j < 112 && !g.caught; j++)
        g.step(dt, l === bank.lights[0] ? 1 : 0, l === bank.lights[0]);
      expect(g.caught).toBe(l);
      const distance = g.lanternDistance(l);
      expect(distance).toBeLessThanOrEqual(0.39);
      expect(distance).toBeGreaterThan(0.21);
      g.press("jump");
      for (let j = 0; j < 6; j++) g.step(dt, 0, false);
      expect(g.lanternDistance(l)).toBeLessThan(distance);
      expect(g.lanternDistance(l)).toBeGreaterThan(0.05);
      for (let j = 0; j < 10; j++) g.step(dt, 0, false);
      expect(g.caught).toBeNull();
    }
    for (let j = 0; j < 150 && !g.ground; j++) g.step(dt, 0, false);
    expect(g.ground).toBe(course[i + 1]);
    expect(g.messageTime).toBeLessThanOrEqual(0);
    expect(cues).toEqual(bank.lights.flatMap(() => ["approach", "catch", "launch"]));
  }
});

test("casting during a bite lets the hound settle on the same side until pursuit resumes", () => {
  for (const face of [1, -1]) {
    const g = new Simulation(4);
    g.face = face;
    g.dog.x = g.x + face * 0.36;
    g.dog.prey = g.foes[0];
    g.dog.pounce = 0.25;
    g.press("cleave");
    for (let i = 0; i < 145; i++) {
      g.step(dt, 0, true);
      const offset = (g.dog.x - g.x) * face;
      expect(offset).toBeGreaterThan(i < 30 ? 0.35 : 1.1);
      expect(offset).toBeLessThan(1.4);
    }
  }
});

test("launching back down or up a chain reaches each preceding lantern", () => {
  for (const bank of course) {
    if (!bank.lights || bank.lights.length < 2) continue;
    const g = new Simulation(4);
    const last = bank.lights.at(-1)!;
    g.safe = { platform: bank, x: bank.end - 0.5, y: bank.y };
    g.x = last.x;
    g.y = last.y - 0.86;
    g.ground = null;
    g.step(dt, 0, false);
    for (let i = bank.lights.length - 1; i > 0; i--) {
      expect(g.caught).toBe(bank.lights[i]);
      g.press("jump");
      for (let j = 0; j < 105 && g.caught !== bank.lights[i - 1]; j++) g.step(dt, -1, false);
      expect(g.caught).toBe(bank.lights[i - 1]);
      expect(g.hp).toBe(5);
    }
  }
});

test("all abilities work at every test shrine without changing the respawn point", () => {
  for (const [i, shrine] of shrines.entries()) {
    const game = new Simulation(i, true);
    expect(game.ground).toBe(shrine);
    expect(game.double).toBe(true);
    for (const action of ["dash", "cleave", "howl"] as const) {
      game.press(action);
      game.step(dt, 0, false);
      expect(game[(action + "CD") as "dashCD" | "cleaveCD" | "howlCD"]).toBeGreaterThan(0);
      for (let frame = 0; frame < 80; frame++) game.step(dt, 0, false);
    }
    game.hp = 1;
    game.y = -20;
    game.ground = null;
    game.step(dt, 0, false);
    expect(game.hp).toBe(5);
    expect(game.save).toBe(i);
    expect(game.ground).toBe(shrine);
    expect(game.double).toBe(true);
    expect(game.abilityLevel).toBe(4);
  }
});

function standBySentinel(side: number, face = -1) {
  const game = new Simulation(4);
  const sentinel = game.foes.find((f) => f.kind === 2)!;
  const p = sentinel.home;
  game.foes = [sentinel];
  sentinel.hp = sentinel.max;
  sentinel.timer = 3;
  sentinel.face = sentinel.heading = face;
  game.ground = p;
  game.x = sentinel.x + side * 2;
  game.y = game.floor(p);
  game.safe = { x: game.x, y: game.y, platform: p };
  game.face = -side;
  game.dog.x = game.x + side;
  game.dog.y = game.floor(p, game.dog.x);
  game.dog.recovery = 5;
  const events: string[] = [];
  game.emit = (fx) => events.push(fx);
  return { game, sentinel, events };
}

test("stick, cleave, howl and bites respect both orientations of the sentinel shield", () => {
  for (const face of [-1, 1])
    for (const side of [-1, 1]) {
      for (const action of ["attack", "cleave", "howl", "bite"] as const) {
        const { game, sentinel, events } = standBySentinel(side, face);
        if (action === "bite") game.dog.recovery = 0;
        else game.press(action);
        for (let i = 0; i < 85; i++) game.step(dt, 0, false);
        if (face === side) {
          expect(events).toContain("block");
          expect(events).not.toContain("hit");
          expect(sentinel.hp).toBe(sentinel.max);
          expect(sentinel.stun).toBeLessThanOrEqual(0);
          if (action === "bite") expect(game.dog.rebuffed).toBe(sentinel);
        } else {
          expect(events).toContain("hit");
          expect(sentinel.hp).toBeLessThan(sentinel.max);
        }
      }
    }
});

test("a rear hit leaves the front armor intact", () => {
  const { game, sentinel, events } = standBySentinel(1);
  game.press("attack");
  for (let i = 0; i < 36; i++) game.step(dt, 0, false);
  expect(sentinel.hp).toBe(sentinel.max - 1);
  game.press("dash");
  for (let i = 0; i < 27; i++) game.step(dt, i === 0 ? -1 : 0, false);
  expect(game.x).toBeLessThan(sentinel.x);
  game.press("attack");
  for (let i = 0; i < 20; i++) game.step(dt, 1, false);
  expect(events).toContain("block");
  expect(sentinel.hp).toBe(sentinel.max - 1);
});

test("a sentinel commits to the slam, sends two ground crests and leaves settling turf", () => {
  for (const dodge of [true, false]) {
    const { game, sentinel, events } = standBySentinel(-1);
    sentinel.timer = 0;
    game.step(dt, 0, false);
    expect(sentinel.action).toBe("tell");
    for (let i = 0; i < 125; i++) game.step(dt, 0, false);
    expect(game.shots).toHaveLength(0);
    if (dodge) game.press("jump");
    for (let i = 0; i < 48; i++) game.step(dt, 0, true);
    expect(events).toContain("slam");
    expect(game.hp).toBe(dodge ? 5 : 4);
    expect(game.shots).toHaveLength(2);
    expect(game.shots[0].x).toBeLessThan(sentinel.x);
    expect(game.shots[1].x).toBeGreaterThan(sentinel.x);
    for (const shot of game.shots) expect(shot.y).toBeCloseTo(game.floor(sentinel.home, shot.x) + 0.31);
    expect(game.disturbed.length).toBeGreaterThan(5);
    sentinel.hp = 0;
    for (let i = 0; i < 510; i++) game.step(dt, 0, true);
    expect(game.disturbed).toHaveLength(0);
    expect(game.shots).toHaveLength(0);
  }
});

function bossFight() {
  const game = new Simulation(shrines.length - 1, true);
  for (let i = 0; i < 1200 && !game.fighting; i++) game.step(dt, 1, false);
  expect(game.fighting).toBe(true);
  // Let the ring finish growing in before testing contact.
  for (let i = 0; i < 120; i++) game.step(dt, 0, false);
  return game;
}

test("touching an orbiting shard hurts, spends that shard and throws the girl back", () => {
  const game = bossFight();
  const boss = game.boss;
  const count = boss.shards.length;
  boss.action = "rest";
  boss.timer = 10;
  const shard = boss.shards.reduce((a, b) => (b.y < a.y ? b : a));
  game.ground = null;
  game.x = shard.x + 0.3;
  game.y = shard.y - 0.9;
  game.immune = 0;
  const hp = game.hp;
  game.step(dt, 0, false);
  expect(game.hp).toBe(hp - 1);
  expect(boss.shards.length).toBe(count - 1);
  expect(game.vx).toBeGreaterThan(5);
  expect(game.stagger).toBeGreaterThan(0);
});

test("an invulnerable girl passes through shards without spending them", () => {
  const game = bossFight();
  const boss = game.boss;
  boss.action = "rest";
  boss.timer = 10;
  const count = boss.shards.length;
  const shard = boss.shards.reduce((a, b) => (b.y < a.y ? b : a));
  game.ground = null;
  game.x = shard.x + 0.3;
  game.y = shard.y - 0.9;
  game.immune = 1;
  game.step(dt, 0, false);
  expect(boss.shards.length).toBe(count);
});

test("when his daze ends he lifts away and cannot ram a girl still striking him", () => {
  const game = bossFight();
  const boss = game.boss;
  boss.shards = [];
  boss.action = "hover";
  for (let i = 0; i < 10; i++) game.step(dt, 0, false);
  expect(boss.action).toBe("daze");
  for (let i = 0; i < 400 && boss.exposed > 0.8; i++) game.step(dt, 0, false);
  game.ground = null;
  const hp = game.hp;
  for (let i = 0; i < 150; i++) {
    game.x = boss.x - 0.5;
    game.y = 0.6;
    game.vx = game.vy = 0;
    game.step(dt, 0, false);
  }
  expect(game.hp).toBe(hp);
  expect(boss.y).toBeGreaterThan(2.3);
});

test("the half-HP regrow gives a girl still striking him time to back off", () => {
  const game = bossFight();
  const boss = game.boss;
  boss.shards = [];
  boss.action = "hover";
  for (let i = 0; i < 10; i++) game.step(dt, 0, false);
  boss.hp = Math.floor(bossHP / 2) + 1;
  game.x = boss.x - 1.4;
  game.face = 1;
  const hp = game.hp;
  for (let i = 0; i < 60 && boss.hp > bossHP / 2; i++) {
    if (game.special <= 0) game.press("attack");
    game.step(dt, 0, true);
  }
  expect(boss.hp).toBeLessThanOrEqual(bossHP / 2);
  for (let i = 0; i < 110; i++) {
    if (game.special <= 0) game.press("attack");
    game.step(dt, 0, true);
  }
  expect(game.hp).toBe(hp);
});

function foeHit(kind: number, move: "attack" | "cleave" | "howl") {
  const game = new Simulation(0, true);
  game.save = 99;
  for (let i = 0; i < 200; i++) game.step(dt, 0, false);
  // Pick a foe with open ground on both sides so the push is not stopped by a ledge edge.
  const foe = game.foes.find(
    (f) => f.kind === kind && f.hp > 0 && f.home.end - f.x > 4 && f.x - f.home.x > 4 && !f.home.ramp,
  );
  if (!foe) throw new Error("no foe of kind " + kind);
  foe.action = "idle";
  foe.timer = 99;
  foe.stun = 0;
  game.ground = foe.home;
  game.face = 1;
  game.x = foe.x - 1;
  game.y = foe.y - 1;
  let peak = 0;
  game.press(move);
  for (let i = 0; i < 150; i++) {
    game.step(dt, 0, false);
    peak = Math.max(peak, foe.kx);
  }
  return peak;
}

test("J strikes knock back small foes but not the squid or the Root Sentinel", () => {
  expect(foeHit(0, "attack")).toBeGreaterThan(3);
  expect(foeHit(3, "attack")).toBeGreaterThan(3);
  expect(foeHit(1, "attack")).toBe(0);
});

test("K and L shove every foe hard, the squid included", () => {
  expect(foeHit(1, "cleave")).toBeGreaterThan(7);
  expect(foeHit(0, "howl")).toBeGreaterThan(8);
});

function shotAt(game: Simulation, dx: number) {
  const shot = { x: game.x + dx, y: game.y + 1, vx: 0, vy: 0, wave: false, life: 4 };
  game.shots.push(shot);
  return shot;
}

function strikeWith(move: "attack" | "cleave" | "howl", dx: number, frames: number) {
  const game = new Simulation(0, true);
  game.save = 99;
  for (let i = 0; i < 200; i++) game.step(dt, 0, false);
  game.ground = null;
  game.face = 1;
  game.x = 60;
  game.y = 0;
  game.foes = [];
  const shot = shotAt(game, dx);
  game.press(move);
  // Hold her at height so the strike is judged on reach alone, not on a fall.
  for (let i = 0; i < frames; i++) {
    game.y = 0;
    game.vy = 0;
    game.step(dt, 0, false);
  }
  return !game.shots.includes(shot);
}

test("the branch, the cleave edge and the howl each cancel the shots they reach", () => {
  expect(strikeWith("attack", 1.2, 60)).toBe(true);
  expect(strikeWith("attack", -1.2, 60)).toBe(false);
  expect(strikeWith("attack", 3.2, 60)).toBe(false);
  expect(strikeWith("cleave", 3, 120)).toBe(true);
  expect(strikeWith("cleave", 7, 120)).toBe(false);
  expect(strikeWith("howl", 6.5, 200)).toBe(true);
  expect(strikeWith("howl", 8.4, 200)).toBe(false);
});

test("floor shockwaves are jumped, not swatted", () => {
  const game = new Simulation(0, true);
  for (let i = 0; i < 200; i++) game.step(dt, 0, false);
  game.foes = [];
  game.face = 1;
  const wave = { x: game.x + 1.2, y: 0.32, vx: 0, vy: 0, wave: true, life: 4 };
  game.shots.push(wave);
  game.press("attack");
  for (let i = 0; i < 60; i++) game.step(dt, 0, false);
  expect(game.shots.includes(wave)).toBe(true);
});


test("a dash from the side stops at a platform's face and never slips underneath", () => {
  const game = new Simulation();
  const platform = course[2];
  game.ground = null;
  game.y = platform.y - 1.2;
  game.x = platform.end + 2.5;
  game.face = -1;
  game.dash = 0.6;
  game.vx = 0;
  let inside = false;
  for (let i = 0; i < 90; i++) {
    game.step(dt, -1, false);
    if (game.x > platform.x && game.x < platform.end) inside = true;
  }
  expect(inside).toBe(false);
  expect(game.x).toBeGreaterThan(platform.end);
});

test("a short drop off a ledge is not a death; a fall well below the ledge is", () => {
  const game = new Simulation();
  const platform = course[2];
  game.ground = null;
  game.x = platform.x + 4;
  game.y = platform.y - 3;
  game.vy = 0;
  game.immune = 0;
  game.safe = { x: game.x, y: platform.y, platform };
  const hp = game.hp;
  for (let i = 0; i < 6; i++) game.step(dt, 0, false);
  expect(game.hp).toBe(hp);
  game.y = platform.y - 7;
  game.step(dt, 0, false);
  expect(game.hp).toBe(hp - 1);
});

test("a thrown shard visibly winds, then flies above the floor all the way to the girl", () => {
  const game = bossFight();
  const boss = game.boss;
  let flown = 0,
    lowest = Infinity,
    hit = false;
  const hp = game.hp;
  for (let i = 0; i < 1200 && !hit; i++) {
    game.step(dt, 0, false);
    for (const p of boss.shards) {
      expect(p.y).toBeGreaterThan(0.5);
      if (p.state === "fly") {
        flown = Math.max(flown, p.t);
        lowest = Math.min(lowest, p.y);
      }
    }
    hit = game.hp < hp;
  }
  expect(hit).toBe(true);
  expect(flown).toBeGreaterThan(0.4);
  expect(lowest).toBeGreaterThan(0.5);
});

test("strikes shatter shards; the head is shielded until the ring is gone, then he reels", () => {
  const game = bossFight();
  const boss = game.boss;
  boss.action = "rest";
  boss.timer = 100;
  // Shielded: a strike to the head does nothing while shards remain.
  game.x = boss.x - 1.2;
  game.y = boss.y - 1;
  game.face = 1;
  const full = boss.hp;
  game.immune = 100;
  game.press("attack");
  for (let i = 0; i < 40; i++) game.step(dt, 0, false);
  expect(boss.hp).toBe(full);
  // Strike each remaining shard where it orbits.
  for (let n = 0; n < 40 && boss.shards.length; n++) {
    const p = boss.shards[0];
    game.x = p.x - 0.8;
    game.y = p.y - 1;
    game.face = 1;
    game.swing = 0;
    game.press("attack");
    for (let i = 0; i < 30; i++) game.step(dt, 0, false);
  }
  expect(boss.shards.length).toBe(0);
  for (let i = 0; i < 60; i++) game.step(dt, 0, false);
  expect(boss.exposed).toBeGreaterThan(0);
  expect(boss.action).toBe("daze");
  game.x = boss.x - 1.2;
  game.y = boss.y - 1;
  game.face = 1;
  game.swing = 0;
  game.press("attack");
  for (let i = 0; i < 30; i++) game.step(dt, 0, false);
  expect(boss.hp).toBeLessThan(full);
  expect(boss.hurt).toBeGreaterThan(0);
});

test("enemy contact knocks the girl away from the enemy", () => {
  const game = new Simulation(0, true);
  const foe = game.foes.find((f) => f.kind === 0)!;
  for (const side of [-1, 1]) {
    game.immune = 0;
    game.x = foe.x + side * 0.4;
    game.y = foe.y - 0.84;
    game.vx = game.vy = 0;
    game.step(dt, 0, false);
    expect(Math.sign(game.vx)).toBe(side);
  }
});

test("the hound resumes her running stride after a killing bite", () => {
  const game = new Simulation();
  const foe = game.foes[0];
  foe.hp = 1;
  for (let i = 0; i < 1200 && foe.hp > 0; i++) {
    if (game.ground && game.ground !== foe.home && game.x > game.ground.end - 0.45) game.press("jump");
    game.step(dt, game.x < foe.home.x + 2.2 ? 1 : 0, true);
  }
  expect(foe.hp).toBe(0);
  for (let i = 0; i < 72; i++) game.step(dt, 1, false);
  expect(game.ground).toBe(foe.home);
  expect(Math.abs(game.dog.speed)).toBeGreaterThan(2);
  expect(game.dog.prey).toBeNull();
  expect(game.dog.pounce).toBeLessThanOrEqual(0);
});

test("a dash just below a cliff lip steps onto the surface from either side", () => {
  const platform = course[1];
  for (const dir of [1, -1]) {
    const game = new Simulation();
    const edge = dir === 1 ? platform.x : platform.end;
    game.ground = null;
    game.x = edge - dir * 0.15;
    game.y = game.floor(platform, edge) - 0.15;
    game.face = dir;
    game.dash = 0.15;
    game.step(dt, dir, false);
    expect(game.ground).toBe(platform);
    expect(game.y).toBeCloseTo(game.floor(platform), 6);
  }
});

test("a rising jump stays outside the rock until it clears the lip", () => {
  const game = new Simulation();
  const platform = course[1];
  game.ground = null;
  game.x = platform.x - 0.02;
  game.y = game.floor(platform, platform.x) - 0.2;
  game.vx = 5.3;
  game.vy = 6;
  game.step(dt, 1, true);
  expect(game.x).toBe(platform.x);
  expect(game.vx).toBeGreaterThan(0);
  expect(game.vy).toBeGreaterThan(0);
  for (let i = 0; i < 65; i++) game.step(dt, 1, true);
  expect(game.ground).toBe(platform);
});
