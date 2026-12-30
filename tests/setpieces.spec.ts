import { expect, test } from "@playwright/test";
import { Simulation } from "../src/game/Simulation";
import { blowing, bob, leafAt } from "../src/game/SetPieces";
import { course, fallLine, shrines, terrain, type Ledge } from "../src/game/level";
import { holdAbovePit } from "../src/game/Framing";
import { pilot } from "./pilot";

const dt = 1 / 120;
const find = (has: (p: Ledge) => unknown) => course.filter(has);
const after = (p: Ledge) => course[course.indexOf(p) + 1];
const dock = find((p) => p.voyage)[0];
const start = find((p) => p.chase)[0];
const refuge = course[course.indexOf(start) + 1 + find((p) => p.feature === "brittle" && p.x > start.x).length];
// Pieces inside the chase are played as part of it.
const banks = (p: Ledge) => p.feature !== "brittle";

// Stand her near the end of a ledge at any moment of the wood's slow clock.
function at(p: Ledge, time = 0, x = p.end - 2.6) {
  const g = new Simulation();
  for (const f of g.foes) f.hp = 0;
  g.step(dt, 0, false);
  g.time = time;
  g.ground = p;
  g.x = x;
  g.y = g.floor(p);
  g.dog.x = x - 1.37;
  g.dog.y = g.y;
  for (let i = 0; i < 12; i++) g.step(dt, 0, false);
  return g;
}
const wait = (g: Simulation, seconds: number, dir = 0) => {
  for (let i = 0; i < seconds * 120; i++) g.step(dt, dir, true);
};
function until(g: Simulation, done: () => unknown, act: () => number = () => pilot(g) ?? 1, seconds = 30) {
  for (let i = 0; i < seconds * 120 && !done(); i++) g.step(dt, act(), true);
  expect(done(), `stuck at x = ${g.x.toFixed(1)}, y = ${g.y.toFixed(1)}`).toBeTruthy();
}
// Runs, jumps and reaches for a second jump when the first falls short.
function runner(g: Simulation) {
  const steer = pilot(g);
  if (steer !== null) return steer;
  const next = g.next;
  if (g.ground) {
    if (g.x > g.ground.end - 0.41) g.press("jump");
  } else if (g.vy < -2 && g.x < next.x && g.y < next.y + 1.2) g.press("jump");
  return g.vy < 0 && g.x > next.x + 1.4 ? 0 : 1;
}
const times = (count: number, step: number) => Array.from({ length: count }, (_, i) => i * step);

test("every set piece can be cleared unhurt at any moment she arrives", () => {
  for (const p of find((p) => (p.swings || p.winds || p.wheel || p.voyage) && banks(p)))
    for (const t of times(26, 0.61)) {
      const g = at(p, t);
      until(g, () => g.ground === after(p));
      expect(g.hp, `${course.indexOf(p)} at ${t}`).toBe(5);
    }
});

test("a vine let go at any moment still leaves a way home", () => {
  const p = find((p) => p.swings && banks(p))[0];
  for (const [i] of p.swings!.entries())
    for (const move of ["jump", "dash"] as const)
      for (const t of times(64, 0.05)) {
        const g = at(p, t * 1.7);
        until(g, () => g.pieces.hanging === p.swings![i]);
        wait(g, t + 0.16);
        expect(g.pieces.hanging).toBe(p.swings![i]);
        g.press(move);
        g.step(dt, 1, true);
        expect(g.pieces.hanging).toBeNull();
        expect(g.double).toBe(true);
        expect(g.airDash).toBe(move === "jump");
        until(g, () => g.ground);
        expect(g.hp, `vine ${i}, ${move} after ${t}`).toBe(5);
      }
});

test("a vine flings her with its own speed and shrugs off attacks", () => {
  const p = find((p) => p.swings && banks(p))[0];
  const g = at(p);
  until(g, () => g.pieces.hanging);
  const w = g.pieces.hanging!;
  for (const move of ["attack", "cleave", "howl"] as const) {
    g.press(move);
    wait(g, 0.2);
    expect(g.pieces.hanging).toBe(w);
    expect(g.special).toBeLessThanOrEqual(0);
  }
  until(g, () => Math.abs(bob(w, g.time).angle) < 0.03 && bob(w, g.time + 0.01).angle > 0, () => 0);
  const speed = (bob(w, g.time + 0.001).x - bob(w, g.time - 0.001).x) / 0.002;
  expect(Math.hypot(g.dog.x - g.x, g.dog.y - g.y)).toBeLessThan(2.4);
  g.press("jump");
  g.step(dt, 0, true);
  expect(speed).toBeGreaterThan(6);
  expect(g.vx).toBeCloseTo(speed, 0);
  expect(g.vy).toBeGreaterThan(9);
});

test("the wheel carries a resting pair without a slip", () => {
  const p = find((p) => p.wheel)[0];
  for (const t of times(10, 0.77)) {
    const g = at(p, t);
    until(g, () => g.ground?.feature === "pad");
    const leaf = g.ground!;
    // Let them settle, then ride over the top and all the way round.
    until(g, () => pilot(g) === 0, () => pilot(g)!, 2);
    wait(g, 0.7);
    const seat = [g.x - leaf.x, g.dog.x - leaf.x];
    let slip = 0;
    for (let i = 0; i < 120 * 14; i++) {
      g.step(dt, 0, false);
      const off = [g.x - leaf.x - seat[0], g.dog.x - leaf.x - seat[1], g.y - leaf.y, g.dog.y - leaf.y];
      slip = Math.max(slip, g.ground === leaf ? 0 : 9, ...off.map(Math.abs));
    }
    expect(slip).toBeLessThan(0.001);
    expect(g.hp).toBe(5);
  }
});

test("she can drop from the ledge past the wheel onto its lowest leaf", () => {
  const p = find((p) => p.wheel)[0];
  const w = p.wheel!;
  let caught = 0;
  for (const from of [after(p), after(after(p))])
    for (const t of times(20, 0.13)) {
      const g = at(from, t);
      const leaf = leafAt(w, 0, g.time);
      // Fall past the wheel's hub with the high ledge still the last safe ground.
      Object.assign(g, { ground: null, x: leaf.x, y: w.y - w.radius + 2, vy: -8 });
      for (let i = 0; i < 240 && !g.ground; i++) g.step(dt, 0, false);
      if (g.ground?.feature === "pad") caught++;
      if (g.hp === 5) expect(g.ground?.feature).toBe("pad");
    }
  expect(caught).toBeGreaterThan(20);
});

test("no ledge, leaf or deck is ever near the out of bounds line, and the line never jumps", () => {
  for (const p of terrain)
    for (let x = p.x; x <= p.end; x += 0.5) expect(p.y - (p.amplitude ?? 0) - fallLine(x)).toBeGreaterThan(8.4);
  const g = new Simulation();
  for (let i = 0; i < 60; i++) {
    g.step(dt * 10, 0, false);
    for (const d of g.pieces.decks) expect(d.y - fallLine((d.x + d.end) / 2)).toBeGreaterThan(8);
  }
  const last = terrain.reduce((x, p) => Math.max(x, p.end), 0);
  for (let x = 0; x < last; x += 0.1) expect(Math.abs(fallLine(x + 0.1) - fallLine(x))).toBeLessThan(0.051);
});

test("she is out of the picture at every zoom by the time a fall costs a heart", () => {
  const g = new Simulation();
  for (let x = 0; x < terrain[terrain.length - 1].end; x += 2)
    for (const h of [10.6, 13.5, 17, 19, 35]) {
      Object.assign(g, { x, y: fallLine(x) });
      // The camera looks slightly down, so a little more than half its height shows below the middle.
      expect(holdAbovePit(g, g.y + 2, h) - h * 0.522).toBeGreaterThan(g.y + 1.9);
      // Standing on the lowest ground, she never feels it.
      g.y += 8.5;
      expect(holdAbovePit(g, g.y + 2, h)).toBe(g.y + 2);
    }
});

test("a column catches a fall and gives both moves back", () => {
  const [p] = find((p) => p.winds && banks(p));
  for (const w of p.winds!)
    for (const t of times(20, 0.27))
      for (const speed of [-6, -15]) {
        const g = at(p, t);
        g.ground = null;
        g.x = w.x + 0.8;
        g.y = w.top - 1;
        g.vy = speed;
        g.double = g.airDash = false;
        let low = g.y,
          spent = false;
        for (let i = 0; i < 120 * 5; i++) {
          g.step(dt, 0, false);
          low = Math.min(low, g.y);
          if (g.pieces.gust && blowing(w, g.time) > 0.5) spent ||= !g.double || !g.airDash;
        }
        expect(g.hp).toBe(5);
        expect(spent).toBe(false);
        expect(low).toBeGreaterThan(w.bottom);
        if (w.period) expect(g.pieces.gust).toBe(w);
        else expect(Math.abs(g.y - w.top + 0.5)).toBeLessThan(0.3);
      }
  const breath = times(200, p.winds![1].period! / 200).map((t) => blowing(p.winds![1], t));
  expect(Math.max(...breath)).toBe(1);
  expect(Math.min(...breath)).toBe(0);
});

test("mashing jump in a column gives one leap a breath and never tops it", () => {
  const [p] = find((p) => p.winds && banks(p));
  const w = p.winds!.find((w) => !w.period) ?? p.winds![0];
  const g = at(p);
  g.ground = null;
  g.x = w.x;
  g.y = w.bottom + 1;
  g.vy = 0;
  let leaps = 0,
    high = 0;
  g.emit = (fx) => void (fx === "boost" && leaps++);
  for (let i = 0; i < 120 * 6; i++) {
    if (i % 8 === 0) g.press("jump");
    g.step(dt, 0, true);
    high = Math.max(high, g.y);
  }
  expect(g.pieces.gust).toBe(w);
  expect(leaps).toBeGreaterThan(2);
  expect(leaps).toBeLessThanOrEqual(7);
  expect(high).toBeLessThan(w.top + 0.4);
});

test("a shrine keeps the bank beyond the moonwhale, well before the fire", () => {
  const bank = after(dock);
  expect(bank.save).toBe(5);
  const g = at(dock);
  until(g, () => g.save === 5);
  expect(g.zone).toBe(dock.zone);
  g.hp = 1;
  g.ground = null;
  g.y -= 40;
  g.step(dt, 0, false);
  // She wakes on the bank, and nothing waits here to hurt her.
  expect(g.ground).toBe(bank);
  expect(g.hp).toBe(5);
  wait(g, 3);
  expect(g.hp).toBe(5);
  // No stretch between shrines is far longer than the rest.
  const stops = shrines.map((p) => p.x);
  const strides = stops.slice(1).map((x, i) => x - stops[i]);
  expect(Math.max(...strides)).toBeLessThan(320);
});

test("the moonwhale carries a resting pair exactly, and her thorns cost at most one heart each", () => {
  const g = at(dock);
  const { whale } = g.pieces;
  until(g, () => g.pieces.voyage === "sailing");
  wait(g, 0.7);
  let seat = [g.x - whale.x, g.dog.x - whale.x];
  let stung = 0;
  let hp = g.hp;
  let still = 0;
  const began = g.time;
  while (g.pieces.voyage === "sailing") {
    const mend = g.immune > 0;
    g.step(dt, 0, false);
    if (g.hp < hp) {
      stung++;
      expect(hp - g.hp).toBe(1);
      hp = g.hp;
    }
    still = g.ground === whale && !mend ? still + 1 : 0;
    if (still === 1) seat = [g.x - whale.x, 0];
    if (still < 90) seat[1] = g.dog.x - whale.x;
    if (still) {
      expect(g.x - whale.x).toBeCloseTo(seat[0], 6);
      expect(g.y).toBeCloseTo(g.floor(whale), 6);
      if (still > 90) {
        expect(g.dog.x - whale.x).toBeCloseTo(seat[1], 2);
        expect(g.dog.y).toBeCloseTo(g.floor(whale, g.dog.x), 5);
      }
    }
  }
  expect(g.time - began).toBeGreaterThan(13);
  expect(g.time - began).toBeLessThan(18);
  expect(stung).toBe(dock.voyage!.barbs.length);
  expect(g.ground).toBe(whale);
});

test("wherever she stands on the whale, a jump in good time clears every thorn", () => {
  for (const seat of [1.2, 2.5, 4.5, 6.5, 8])
    for (const lead of [0.36, 0.46]) {
      const g = at(dock);
      const { whale } = g.pieces;
      until(g, () => g.pieces.voyage === "arrived", () => {
        const thorn = g.pieces.swim.barbs.find((b) => b.x > g.x - 0.3);
        if (g.pieces.voyage === "sailing" && thorn && g.ground && thorn.x - g.x < 0.5 + g.pieces.speed * lead) g.press("jump");
        const gap = whale.x + seat - g.x;
        return Math.abs(gap) < 0.2 ? 0 : Math.sign(gap);
      });
      expect(g.hp, `seat ${seat}, lead ${lead}`).toBe(5);
    }
});

test("a fall brings the whale back to the dock, and stepping back never strands her", () => {
  for (const ride of [0.4, 2.5, 6, 10, 15]) {
    const g = at(dock);
    const { pieces } = g;
    until(g, () => pieces.voyage === "sailing");
    wait(g, ride);
    const hp = (g.hp = 5);
    const back = ride > 1 ? 0 : 1;
    // Walk off her tail.
    until(g, () => g.ground === dock, () => -1);
    if (!back) expect(g.hp).toBeLessThan(hp);
    until(g, () => pieces.voyage === "docked" && pieces.sail === 0, () => 0, 6);
    expect(g.safe.platform).toBe(dock);
    until(g, () => g.ground === after(dock));
    // The far side keeps her: walk back aboard, linger, and leave again.
    until(g, () => g.ground === pieces.whale, () => -1);
    wait(g, 2);
    expect(pieces.voyage).toBe("arrived");
    until(g, () => g.ground === after(dock));
    // A slip beside the parked whale returns her to the far bank.
    g.ground = null;
    g.x = pieces.whale.x - 2;
    g.y = pieces.whale.y - 2;
    until(g, () => g.ground, () => 0);
    expect(g.ground).toBe(after(dock));
    expect(pieces.voyage).toBe("arrived");
  }
});

test("the tide waits for her, takes one heart if she stops, and starts afresh", () => {
  for (const [bough, linger] of [[1, 0], [2, 0.5], [3, 0.2]]) {
    const g = at(start);
    wait(g, 3);
    expect(g.pieces.tide).toBeNull();
    const stop = course[course.indexOf(start) + bough];
    until(g, () => g.ground === stop, () => runner(g));
    expect(g.pieces.tide).not.toBeNull();
    wait(g, linger);
    until(g, () => g.hp < 5, () => 0, 6);
    expect(g.hp).toBe(4);
    expect(g.ground).toBe(start);
    expect(g.pieces.tide).toBeNull();
    expect(g.collapsed(stop)).toBe(false);
    wait(g, 3);
    expect(g.hp).toBe(4);
    until(g, () => g.ground === refuge, () => runner(g), 40);
    expect(g.hp).toBe(4);
    until(g, () => !g.pieces.tide, () => 0, 4);
    wait(g, 2);
    expect(g.hp).toBe(4);
  }
});

test("the tide stays close to a clean run and never catches it", () => {
  for (const t of times(40, 0.37)) {
    const g = at(start, t);
    let nearest = 99,
      farthest = 0;
    until(g, () => g.ground === refuge, () => {
      const tide = g.pieces.tide;
      if (tide?.heat === 1) {
        nearest = Math.min(nearest, g.x - tide.x);
        farthest = Math.max(farthest, g.x - tide.x);
      }
      return runner(g);
    }, 40);
    expect(g.hp, `from ${t}`).toBe(5);
    expect(nearest).toBeGreaterThan(1.5);
    expect(farthest).toBeLessThan(15);
  }
});
