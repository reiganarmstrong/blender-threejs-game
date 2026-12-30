import type { Simulation } from "../src/game/Simulation";
import { blowing, bob } from "../src/game/SetPieces.ts";
import { arena, course, end, type Ledge } from "../src/game/level.ts";
import { bossHP } from "../src/game/Boss.ts";
import { handX, type Finale } from "../src/game/Finale.ts";

// A player who watches the vines, leaves, air and thorns, and reaches for the same few buttons.
// Returns the direction she holds, or null when no set piece is in play.
export function pilot(game: Simulation): number | null {
  const { pieces } = game;
  const under = game.safe.platform;
  const from = under.feature === "whale" || under.feature === "pad" ? course[course.indexOf(under.landing!) - 1] : under;
  const landing = course[course.indexOf(from) + 1];
  if (game.stagger > 0) return 0;
  const toward = (x: number, slack = 0.25) => (Math.abs(x - game.x) < slack ? 0 : Math.sign(x - game.x));
  const falling = !game.ground && game.vy < -1.5;
  const near = game.x > from.end - 0.45;
  if (from.swings) {
    const vines = from.swings;
    const held = pieces.hanging;
    if (held) {
      const { angle } = bob(held, game.time);
      const rising = bob(held, game.time + 0.01).angle > angle;
      const next = vines[vines.indexOf(held) + 1];
      const ahead = next ? bob(next, game.time + 0.5).x - game.x < 7.4 : true;
      if (rising && angle > 0.12 && ahead) game.press("jump");
      return 1;
    }
    if (game.ground === from) {
      if (!near) return 1;
      // Leave the bank as the vine comes to meet her.
      if (bob(vines[0], game.time + 0.45).x - game.x < 4.4) {
        game.press("jump");
        return 1;
      }
      return 0;
    }
    if (game.ground) return null;
    const ahead = vines.find((w) => bob(w, game.time).x > game.x - 0.4 && w.x > game.x - 2);
    // When the next vine swings away, the last one is still there to fall back on.
    const last = vines[(ahead ? vines.indexOf(ahead) : vines.length) - 1];
    const close = last && Math.abs(bob(last, game.time).x - game.x) < 2.6;
    const next = close && ahead && bob(ahead, game.time + 0.6).x - game.x > 6 ? last : ahead;
    const goal = next ? bob(next, game.time + 0.12) : { x: landing.x + 1.4, y: landing.y + 3 };
    if (falling && game.double && (next ? game.y < goal.y - 2.6 : game.x < landing.x)) game.press("jump");
    else if (!game.double && game.airDash && game.vy < -6 && goal.x - game.x > 1.6) game.press("dash");
    return toward(goal.x);
  }
  if (from.wheel) {
    const { x: hub, y: axle } = from.wheel;
    const middle = (p: Ledge) => (p.x + p.end) / 2;
    const leaves = pieces.decks.filter((p) => p.feature === "pad" && Math.abs(middle(p) - hub) < 5.5);
    if (game.ground?.feature === "pad") {
      const p = game.ground;
      if (middle(p) > hub + 0.4 && p.y > axle) {
        if (game.x > p.end - 0.4) game.press("jump");
        return 1;
      }
      return toward(middle(p));
    }
    const ready = leaves.find((p) => middle(p) < hub - 1.8 && p.y < from.y + 2.4 && p.y > from.y + 0.3);
    if (game.ground === from) {
      if (!near) return 1;
      if (ready) game.press("jump");
      return ready ? 1 : 0;
    }
    if (game.ground) return null;
    if (game.x > hub + 1.2) {
      if (falling && game.double && game.x < landing.x) game.press("jump");
      return 1;
    }
    const leaf = leaves.filter((p) => middle(p) < hub && p.y < game.y + 1.5).sort((a, b) => b.y - a.y)[0];
    if (falling && game.double && leaf && game.y < leaf.y + 0.4) game.press("jump");
    return leaf ? toward(middle(leaf)) : 1;
  }
  if (from.winds) {
    const inside = pieces.gust;
    if (game.ground === from) {
      if (!near) return 1;
      game.press("jump");
      return 1;
    }
    if (game.ground) return null;
    if (inside) {
      const next = from.winds[from.winds.indexOf(inside) + 1];
      const settled = game.y > inside.top - 1.5;
      if (!settled) return toward(inside.x);
      if (next && blowing(next, game.time + 0.6) < 0.5) return toward(inside.x);
      game.press("jump");
      return 1;
    }
    const next = from.winds.find((w) => w.x > game.x - 0.3);
    if (falling && game.double && (next ? game.y < next.bottom + 3 : game.x < landing.x)) game.press("jump");
    return next ? toward(next.x) : 1;
  }
  if (from.voyage) {
    const whale = pieces.whale;
    if (game.ground && game.ground !== whale) return game.ground === from ? 1 : null;
    const centre = (whale.x + whale.end) / 2;
    if (pieces.voyage === "arrived") {
      if (game.ground && game.x > whale.end - 0.6) game.press("jump");
      return 1;
    }
    if (pieces.voyage === "docked") return toward(centre);
    const thorn = pieces.swim.barbs.find((b) => b.x > game.x - 0.3);
    if (thorn && game.ground && thorn.x - game.x < 0.5 + pieces.speed * 0.42) game.press("jump");
    return toward(centre);
  }
  return null;
}

// What a player sees of the Unhaired at one moment.
function glimpse(game: Simulation) {
  const { boss: b, finale: f } = game;
  return {
    time: game.time,
    x: b.x, y: b.y, target: b.target, hp: b.hp, action: b.action, exposed: b.exposed, sinking: b.action === "sink",
    shards: b.shards.map((p) => ({ ...p })),
    icicles: [...b.icicles], thorns: [...b.thorns],
    hazards: game.hazards.filter((h) => h.born <= game.time),
    waves: game.shots.map((p) => ({ x: p.x, y: p.y, vx: p.vx, wave: p.wave })),
    ailing: !!(game.ailment.burnTicks || game.ailment.shockAt || game.ailment.shroudUntil > game.time),
    iced: game.iced,
    act: f.act, phase: f.phase, threats: [...f.threats], haven: f.haven, orb: f.orb && { ...f.orb },
  };
}
export interface Habits { struggle?: "mash" | "hold" | "nothing"; idle?: Finale["act"][]; misses?: number }
// Fights the Unhaired through to the morning on what it saw `delay` seconds ago.
// It knows where its own feet are, how fast things were moving, and the rhythm of a warning.
export function duelist(delay = 0, habits: Habits = {}) {
  const seen: ReturnType<typeof glimpse>[] = [];
  let tapped = 0;
  return (game: Simulation): number => {
    seen.push(glimpse(game));
    while (seen.length > 1 && seen[1].time <= game.time - delay + 1e-6) seen.shift();
    const v = seen[0];
    const now = game.time;
    const tap = (every: number) => now - tapped >= every && ((tapped = now), true);
    const steer = (x: number, slack = 0.2) => (Math.abs(x - game.x) < slack ? 0 : Math.sign(x - game.x));
    game.finale.holding = false;
    if (v.act && habits.idle?.includes(v.act)) return 0;
    if (v.act === "clash") {
      if (habits.struggle === "hold") game.finale.holding = true;
      else if (habits.struggle !== "nothing" && tap(0.17)) game.press("attack");
      return 0;
    }
    if (v.act === "dark") {
      for (const h of v.threats) {
        if (h.kind !== "hand") continue;
        const speed = Math.abs(h.end - h.x) / (h.until - h.at);
        const away = (game.x - handX(h, now)) * Math.sign(h.end - h.x);
        if (now > h.at - 0.3 && away > 0 && away < speed * 0.24 + 0.6 && game.ground) game.press("jump");
      }
      if (v.haven) return steer((v.haven.x + v.haven.end) / 2, 0.5);
      if (v.orb && !v.orb.returned && game.finale.misses >= (habits.misses ?? 0)) {
        const dx = v.orb.x + v.orb.vx * delay - game.x;
        if (v.phase === "orb" && Math.abs(dx) < 3.6 && tap(0.1)) game.press("attack");
        return Math.sign(dx) === game.face ? 0 : Math.sign(dx);
      }
      return steer(arena + 6, 1.5);
    }
    if (v.act || game.won) return 0;
    if (v.iced) {
      if (tap(0.13)) game.press("attack");
      return 0;
    }
    if (v.ailing && game.stagger <= 0 && game.dashCD <= 0) game.press("dash");
    const bossX = v.x,
      dx = bossX - game.x;
    // Places she must not be when they go off, then the nearest place that is free of them.
    const bad: [number, number][] = [];
    for (const h of v.hazards)
      if (now < h.until && (h.element === "Ember" ? now > h.at - 0.65 : true)) bad.push([h.x - (h.element === "Ember" ? 0.6 : 0.85), h.x + (h.element === "Ember" ? 0.6 : 0.85)]);
    for (const p of v.icicles) if (now < p.at) bad.push([p.x - 0.75, p.x + 0.75]);
    for (const h of v.thorns) if (now < h.until) bad.push([h.x - 0.3, h.end + 0.3]);
    if (v.action === "rise" || v.action === "drop") bad.push([v.x - 2.3, v.x + 2.3]);
    const free = (x: number) => x > arena + 0.5 && x < end - 0.6 && !bad.some(([a, z]) => x > a && x < z);
    // Leap so the top of the jump meets him. A drop beside her sends a wave along the floor.
    const pace = v.hp <= bossHP / 2 ? 17 : 13;
    if (v.action === "rush" && Math.sign(v.target - v.x) === -Math.sign(dx) && Math.abs(dx) < pace * (0.4 + delay) && game.ground) game.press("jump");
    if (v.action === "drop" && Math.abs(dx) < 5 && game.ground) game.press("jump");
    if (v.waves.some((p) => p.wave && (game.x - p.x) * p.vx > 0 && Math.abs(p.x + p.vx * delay - game.x) < 2.3) && game.ground) game.press("jump");
    if (!free(game.x)) {
      for (let d = 0.1; d < 18; d += 0.1) {
        const ways = [1, -1].filter((side) => free(game.x + side * d));
        // Nowhere near is safe in time: go over it.
        if (ways.length) return ways.length > 1 ? Math.sign(-dx) || 1 : ways[0];
      }
    }
    const near = v.shards.find((p) => p.grow > 0.6 && Math.abs(p.x + p.vx * delay - game.x) < 2.3 && Math.abs(p.y + p.vy * delay - game.y - 1) < 1.5);
    const safely = (dir: number) => (dir && !free(game.x + dir * 0.35) ? 0 : dir);
    let dir = 0;
    if (v.exposed > 0) dir = Math.abs(dx) > 1.85 || game.face !== Math.sign(dx) ? Math.sign(dx) : 0;
    else if (near) dir = Math.sign(near.x - game.x) !== game.face ? Math.sign(near.x - game.x) : 0;
    else {
      // Room to read the sweep, otherwise close enough to swat what he throws.
      const room = v.action === "aim" ? 8 : 3.4;
      dir = Math.abs(Math.abs(dx) - room) < 0.4 ? 0 : Math.sign(dx) * Math.sign(Math.abs(dx) - room);
    }
    if (v.exposed > 0 && v.exposed < 0.7) dir = -Math.sign(dx);
    if (game.special <= 0 && !v.sinking) {
      if (game.cleaveCD <= 0 && Math.abs(dx) < 6 && v.y < 3.6) game.press("cleave");
      else if (game.howlCD <= 0 && Math.abs(dx) < 6) game.press("howl");
      else if (near || (v.exposed > 0 && Math.abs(dx) < 3)) game.press("attack");
    }
    return safely(dir);
  };
}
