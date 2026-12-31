import type { Power, Shard, Simulation } from "./Simulation.ts";
import type { Threat } from "./Finale.ts";
import { arena, end } from "./level.ts";

// Bald Boy's fight. Each ring of shards brings the next power, and he shows it off once per turn.
// Below half health the dark joins in, and one power's attack leads into another's, never both at once.
export const bossHP = 200;
// The diamonds circling the boss are both his shield and his ammunition.
export const ringRadius = 1.75;
export const windTime = 0.5;
// His hands go up this long before the first icicle or bolt.
export const castTell = 0.9;
export const icicleHeight = 7;
export const icicleFall = 0.42;
export interface Icicle { x: number; born: number; at: number } // Its point touches the ground at `at`.
export const icicleY = (p: Icicle, time: number) => icicleHeight * (1 - clamp((time - p.at + icicleFall) / icicleFall, 0, 1) ** 2);
// Down into the pool, along under the floor, still beneath his mark, and out.
export const sinkTimes = { down: 0.6, travel: 1.3, mark: 0.8, up: 0.8 };
export type SinkStage = keyof typeof sinkTimes;
const depth = -2.6;
// He gathers himself out of the World Tree's shade: when each part of him is there, in seconds.
export const entrance = { pool: 0.25, eyes: 0.85, hands: 1.35, head: 1.85, powers: 2.5, name: 3.75, whole: 4.3 };
// She has seen it all before when she comes back for another try. This is where he picks it up, and how fast.
const again = { from: 1.3, speed: 2.2 };
const parade: Power[] = ["Frost", "Volt", "Dark", "Ember"];
const opening: Power[] = ["Ember", "Frost", "Volt"];
const enraged: Power[] = ["Dark", "Ember", "Frost", "Volt"];
const partner: Record<Power, Power> = { Ember: "Dark", Dark: "Ember", Frost: "Volt", Volt: "Frost" };
const { abs, sin, cos, sign, hypot, max, min, exp } = Math;
const clamp = (v: number, a: number, b: number) => max(a, min(b, v));
const ease = (value: number) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};

export const ringSize = (b: Boss) => (enragedAt(b) ? 10 : 8);
const ring = (count: number): Shard[] =>
  Array.from({ length: count }, (_, i) => ({
    slot: (i / count) * Math.PI * 2,
    state: "orbit",
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    t: 0,
    grow: 0,
  }));
export const freshBoss = () => ({
  frozenUntil: 0,
  burnTicks: 0,
  nextBurn: 0,
  shockAt: 0,
  shards: ring(8),
  exposed: 0,
  calm: 0,
  hurt: 0,
  wince: 0,
  grin: 0,
  warned: false,
  x: end - 4,
  y: 3,
  hp: bossHP,
  timer: 2,
  cycle: 1,
  flash: 0,
  // The element he is wielding. It colours his ring, his aura and what his blows inflict.
  power: "Ember" as Power,
  rings: 0,
  grown: -9, // When this ring grew.
  fresh: false, // He has yet to show its power off.
  // What his hands are doing right now. In a combination it can differ from his ring.
  wielding: "Ember" as Power,
  // The second half of a combination, once the first is over.
  sequel: null as Power | null,
  icicles: [] as Icicle[],
  thorns: [] as Threat[],
  stage: "down" as SinkStage,
  action: "hover" as "hover" | "aim" | "rush" | "rise" | "drop" | "rest" | "daze" | "cast" | "sink" | "arrive",
  arrival: 0, // Seconds into his entrance.
  brisk: false, // The short one.
  armed: false, // Jump has been let go since it began, so holding it means skipping.
  skipping: 0, // How far the hold to skip has come, 0 to 1.
  target: end - 4,
});
type Boss = ReturnType<typeof freshBoss>;
export const enragedAt = (b: Boss) => b.hp <= bossHP / 2;
// Under the floor, or not all there yet, nothing reaches him and he reaches nothing.
export const sunk = (b: Boss) => b.action === "arrive" || (b.action === "sink" && b.stage !== "up" && b.y < 0.4);

export function appear(s: Simulation, brisk: boolean) {
  const b = s.boss;
  Object.assign(b, { action: "arrive", arrival: brisk ? again.from : 0, brisk, shards: [], x: arena + 9.6, y: 3.3 });
  s.emit(brisk ? "assemble" : "arrive", b.x, 0.2);
}
const advice = "Shatter his shards, leap his sweep, strike when he reels.";
function arrive(s: Simulation, b: Boss, dt: number, held: boolean) {
  const c = entrance, was = b.arrival;
  if (!held) b.armed = true;
  b.skipping = held && b.armed && !b.brisk ? b.skipping + dt / 0.7 : 0;
  b.arrival = b.skipping >= 1 ? c.whole : was + dt * (b.brisk ? again.speed : 1);
  const at = (moment: number) => was < moment && b.arrival >= moment;
  if (at(c.eyes)) s.emit("eyes", b.x, b.y);
  if (at(c.head)) s.emit("assemble", b.x, b.y);
  // Every power he owns runs through him once, and the first one stays.
  const beat = (c.name - c.powers) / parade.length;
  for (const [i, power] of parade.entries())
    if (at(c.powers + i * beat)) {
      b.wielding = power;
      if (b.arrival < c.whole) s.emit(`wake${power}`, b.x, b.y);
    }
  if (at(c.powers)) b.shards = ring(8);
  b.calm = 1.1;
  shards(s, b, dt, false);
  if (at(c.name)) {
    s.emit("reveal", b.x, b.y);
    if (!s.story.scene) s.say("Shard crown", advice, 3.6);
  }
  if (b.arrival < c.whole) return;
  b.skipping = 0;
  b.action = "hover";
  b.timer = 1.6;
  // Off to the far side of her, over her head if need be.
  b.target = s.x < arena + 9 ? end - 4 : arena + 4;
}

// He talks, and his crown turns.
export function linger(s: Simulation, dt: number) {
  const b = s.boss;
  if (b.action === "arrive") return arrive(s, b, dt, false);
  b.timer = 9;
  b.calm = 1.1;
  b.y += (3 + 0.14 * sin(s.time * 1.6) - b.y) * (1 - exp(-dt * 3));
  shards(s, b, dt, false);
}
// The talking is over. She gets a breath before his first throw.
export function unleash(s: Simulation) {
  const b = s.boss;
  if (b.action === "arrive") b.y = 3;
  Object.assign(b, { action: "hover", arrival: entrance.whole, power: "Ember", wielding: "Ember", timer: 2.2, calm: 1.1, skipping: 0, target: end - 4 });
  if (!b.shards.length) b.shards = ring(8);
  for (const p of b.shards) Object.assign(p, { state: "orbit", t: 0, grow: 1 });
  s.say("Shard crown", advice, 3.6);
}

export function regrow(s: Simulation, b: Boss, turned = false) {
  const fast = enragedAt(b);
  b.rings = turned ? 0 : b.rings + 1;
  const order = fast ? enraged : opening;
  b.power = b.wielding = order[b.rings % order.length];
  // He shows each new power off at once. The dark makes its entrance after a great drop.
  b.fresh = !turned;
  b.cycle = turned ? 4 : fast ? 1 : 0;
  b.sequel = null;
  b.icicles = [];
  b.exposed = 0;
  b.grown = s.time;
  b.calm = 1.1;
  b.shards = ring(ringSize(b));
  if (turned) {
    b.action = "rise";
    b.target = s.x;
    b.timer = 1.3;
    b.sequel = b.power;
  } else conclude(b, 1.2);
  s.emit("charge", b.x, b.y);
  s.emit("attune", b.x, b.y);
}

// The attack each power is known for.
function perform(s: Simulation, b: Boss, power: Power) {
  const now = s.time;
  b.wielding = power;
  b.grin = 0.9;
  if (power === "Ember") {
    b.action = "aim";
    b.timer = 1.25;
    // Right through her and out past the edge, so there is room to land behind him anywhere.
    b.target = s.x < arena + 9 ? arena - 3 : end + 3;
    s.emit("ignite", b.x, b.y);
  } else if (power === "Dark") {
    b.action = "sink";
    b.stage = "down";
    b.timer = sinkTimes.down;
    b.calm = 0.8; // He melts away past her without harm.
    s.emit("sink", b.x, 0);
  } else {
    b.action = "cast";
    s.emit("cast", b.x, b.y);
    // Both sweep the arena from the side with more of it.
    const way = s.x < arena + 9 ? -1 : 1;
    let last = now + castTell;
    if (power === "Frost") {
      // A row of icicles with a gap a few steps away from her.
      const gap = clamp(s.x + way * -3, arena + 2.6, end - 2.6);
      const step = 1.25;
      const xs = [];
      for (let x = gap + 2 * step; x < end + 0.3; x += step) xs.push(x);
      for (let x = gap - 2 * step; x > arena - 0.3; x -= step) xs.push(x);
      xs.sort((p, q) => (q - p) * way);
      b.icicles = xs.map((x, i) => ({ x, born: now + i * 0.02, at: now + castTell + icicleFall + i * 0.075 }));
      last = b.icicles.at(-1)!.at;
    } else {
      // The march always has her name on one of its bolts, and leaves room between them.
      const step = 2.1;
      const first = way > 0 ? s.x + Math.floor((end - 0.4 - s.x) / step) * step : s.x - Math.floor((s.x - arena - 0.4) / step) * step;
      let i = 0;
      for (let x = first; x > arena && x < end; x -= way * step, i++) {
        const at = now + castTell + 0.3 + i * 0.26;
        s.hazards.push({ x, y: 0, element: "Volt", born: at - 0.8, at, until: at + 0.17 });
        last = at;
      }
    }
    b.timer = last - now + 0.25;
  }
}
// He rests low and open after every flourish, unless a second one follows.
function conclude(b: Boss, pause: number, spot = b.x) {
  b.action = "rest";
  b.timer = pause;
  b.target = spot;
}
function flaunt(s: Simulation, b: Boss) {
  b.fresh = false;
  b.sequel = enragedAt(b) ? partner[b.power] : null;
  perform(s, b, b.power);
}
const settled = (b: Boss) => abs(b.target - b.x) < 0.6;

export function battle(s: Simulation, dt: number, held: boolean) {
  const b = s.boss,
    fast = enragedAt(b);
  if (b.action === "arrive") return arrive(s, b, dt, held);
  // His turns wait for her to break out of the ice.
  if (!(s.iced && (b.action === "hover" || b.action === "rest"))) b.timer -= dt;
  b.flash -= dt;
  b.hurt -= dt;
  b.wince -= dt;
  b.grin -= dt;
  if (b.exposed > 0) {
    // Without his shards he drifts low and dazed, open to the stick.
    b.exposed -= dt;
    b.action = "daze";
    // In his last moments dazed he lifts clear of the girl, a tell that the ring is coming back.
    const waking = b.exposed < 0.75;
    b.y += ((waking ? 2.9 : 1.42 + 0.12 * sin(s.time * 2.3)) - b.y) * dt * (waking ? 5 : 4);
    if (b.exposed <= 0) regrow(s, b);
  } else if (b.action === "hover") {
    b.y += (3.5 + 0.25 * sin(s.time * 3) - b.y) * (1 - exp(-dt * 9));
    // He rises before he crosses, so his ring passes over her head.
    b.x += (b.target - b.x) * dt * 4 * ease((b.y - 2.8) / 0.6);
    if (b.timer <= 0) {
      b.cycle++;
      const turn = fast ? b.cycle % 3 : b.cycle % 2 ? 2 : 1;
      if (turn === 0) {
        b.action = "rise";
        b.sequel = null;
        b.target = s.x;
        b.timer = 1.05;
      } else if (turn === 1) {
        flaunt(s, b);
      } else {
        // Throw the shards nearest the girl: one at a time, two when enraged.
        const chest = { x: s.x, y: s.y + 0.9 },
          reach = (p: Shard) => hypot(p.x - chest.x, p.y - chest.y) + (p.y < b.y - 0.2 ? 9 : 0);
        b.shards
          .filter((p) => p.state === "orbit" && p.grow >= 1)
          .sort((p, q) => reach(p) - reach(q))
          .slice(0, fast ? 2 : 1)
          .forEach((p, i) => {
            p.state = "wind";
            p.t = -0.22 * i;
          });
        b.grin = 0.9;
        conclude(b, fast ? 1.25 : 1.6);
      }
    }
  } else if (b.action === "aim") {
    // He draws back to the far end and stoops. Those two together are the warning.
    const perch = b.target < arena ? end - 2.4 : arena + 2.4;
    b.x += (perch - b.x) * dt * 7 * (abs(perch - b.x) > 1 ? ease((b.y - 2.8) / 0.6) : 1);
    b.y += ((abs(perch - b.x) > 1 ? 3.7 : 1.18) - b.y) * dt * 7;
    if (b.timer <= 0) {
      b.action = "rush";
      s.emit("swoop", b.x, b.y);
    }
  } else if (b.action === "rush") {
    const before = b.x;
    // The timer runs on below zero as he gathers speed.
    b.x += sign(b.target - b.x) * dt * (fast ? 17 : 13) * min(1, 0.2 - b.timer * 2.4);
    // The moss smoulders behind him, then burns in patches with bare ground between.
    const cell = Math.floor(b.x / 0.7);
    if (b.x > arena && b.x < end && cell !== Math.floor(before / 0.7) && ((cell % 6) + 6) % 6 < 3)
      s.hazards.push({ x: b.x, y: 0, element: "Ember", born: s.time, at: s.time + 0.75, until: s.time + 1.75 });
    if (abs(b.target - b.x) < 0.21) {
      // He swings back over her head to rest a few steps away.
      const spots = b.x < arena ? [4, 9] : [14, 9];
      conclude(b, fast ? 1.5 : 1.8, arena + spots[+(abs(arena + spots[0] - s.x) < 3.4)]);
    }
  } else if (b.action === "rise") {
    b.y += (5.4 - b.y) * dt * 6;
    b.x += (b.target - b.x) * dt * 6;
    if (b.timer <= 0) b.action = "drop";
  } else if (b.action === "drop") {
    b.y -= dt * 21;
    if (b.y < 1.1) {
      s.emit("drop", b.x, 0.1);
      for (const side of [-1, 1]) s.fire({ x: b.x, y: 0.32 }, side * 8.6, 0, true);
      conclude(b, 1.65);
    }
  } else if (b.action === "cast") {
    b.y += (4.3 + 0.16 * sin(s.time * 5) - b.y) * dt * 5;
    if (b.timer <= 0) conclude(b, enragedAt(b) ? 1.5 : 1.8);
  } else if (b.action === "sink") sink(s, b, dt);
  else {
    const down = settled(b);
    b.x += (b.target - b.x) * dt * 4 * (down ? 1 : ease((b.y - 2.8) / 0.6));
    b.y += ((down ? 1.57 : 3.8) - b.y) * dt * (down ? 5 : 8);
    if (!down) b.timer += dt;
    else if (b.sequel) {
      // Once begun, a combination runs its course, whatever has become of his ring.
      const next = b.sequel;
      b.sequel = null;
      perform(s, b, next);
    } else b.wielding = b.power;
    if (b.action === "rest" && b.timer <= 0) {
      if (b.fresh && b.shards.length) flaunt(s, b);
      else {
        b.action = "hover";
        b.timer = fast ? 1 : 1.55;
        b.target = arena + [4, 9, 14][b.cycle % 3];
      }
    }
  }
  const rush = b.action === "rush";
  shards(s, b, dt, fast);
  icicles(s, b);
  thorns(s, b);
  b.calm -= dt;
  if (b.exposed <= 0 && b.calm <= 0 && !sunk(b) && hypot(b.x - s.x, b.y - s.y - 0.84) < (rush ? 1.36 : 1.48))
    s.damage(false, rush ? behind(s, b) : b.x, 1.45, rush ? "Ember" : null);
}
// His sweep tosses her back over his shoulder, not along to where he stops.
const behind = (s: Simulation, b: Boss) => s.x + sign(b.target - b.x);
function sink(s: Simulation, b: Boss, dt: number) {
  if (b.stage === "down") b.y += (depth - b.y) * (1 - exp(-dt * 7));
  else if (b.stage === "travel") {
    b.y = depth;
    // The stain comes after her, no faster than she can run from it.
    b.x += clamp(clamp(s.x, arena + 1.2, end - 1.2) - b.x, -dt * 9, dt * 9);
  } else if (b.stage === "up") b.y += (3.1 - b.y) * (1 - exp(-dt * 9));
  if (b.timer > 0) return;
  if (b.stage === "down") {
    b.stage = "travel";
    b.timer = sinkTimes.travel;
  } else if (b.stage === "travel") {
    // It stops. Whatever happens next happens here.
    b.stage = "mark";
    b.timer = sinkTimes.mark;
    const at = s.time + sinkTimes.mark;
    b.thorns = [{ kind: "thorns", x: b.x - 1.7, end: b.x + 1.7, side: 0, born: s.time, at, until: at + 0.6 }];
    s.emit("stain", b.x, 0);
  } else if (b.stage === "mark") {
    b.stage = "up";
    b.timer = sinkTimes.up;
    b.calm = 0.5;
    s.emit("erupt", b.x, 0.3);
  } else conclude(b, enragedAt(b) ? 1.5 : 1.8);
}
function icicles(s: Simulation, b: Boss) {
  if (!b.icicles.length) return;
  b.icicles = b.icicles.filter((p) => {
    if (s.time >= p.at) {
      s.emit("icicle", p.x, 0.15);
      return false;
    }
    const y = icicleY(p, s.time);
    if (s.time < p.at - icicleFall || abs(p.x - s.x) > 0.5 || y > s.y + 1.7 || y < s.y - 0.4 || s.immune > 0) return true;
    s.emit("icicle", p.x, y);
    s.damage(false, p.x, 1, "Frost");
    return false;
  });
}
function thorns(s: Simulation, b: Boss) {
  for (const h of b.thorns)
    if (s.time >= h.at && s.time < h.until && s.x > h.x && s.x < h.end && s.y < 1.5) s.damage(false, (h.x + h.end) / 2, 1, "Dark");
  b.thorns = b.thorns.filter((h) => s.time < h.until);
}
function shards(s: Simulation, b: Boss, dt: number, fast: boolean) {
  const spin = s.time * (fast ? 1.5 : 1.05);
  const chestY = s.y + 0.9;
  const buried = b.action === "sink";
  // In his sweep the ring streams flat behind his brow, low enough to leap in one.
  const flat = b.action === "rush" ? 0.3 : 0.92;
  for (const p of b.shards) {
    if (p.state !== "fly") {
      p.grow = min(1, p.grow + dt * 1.5);
      if (p.state === "wind") p.t += dt;
      const pull = p.state === "wind" ? ease(p.t / windTime) : 0;
      const r = ringRadius * (0.3 + 0.7 * ease(p.grow)) * (1 + 0.32 * pull);
      const a = p.slot + spin;
      p.x = b.x + r * cos(a);
      // The ring skims the floor rather than sinking into it when he sits low. It only goes under with him.
      p.y = max(buried ? depth - 2 : 0.55, b.y + flat * r * sin(a));
      if (p.state === "wind" && p.t >= windTime) {
        const dx = s.x - p.x,
          dy = chestY - p.y,
          d = hypot(dx, dy) || 1,
          speed = fast ? 12.6 : 10.2;
        p.state = "fly";
        p.t = 0;
        p.vx = (dx / d) * speed;
        p.vy = (dy / d) * speed;
        s.emit("spit", p.x, p.y);
      }
    } else {
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.t > 2.4 || p.y < 0.15 || p.x < arena - 1.5 || p.x > end + 1.5) {
        p.dead = true;
        if (p.y < 0.15) s.emit("break", p.x, 0.2);
        continue;
      }
    }
    // Touching a shard hurts, and spends it.
    // A freshly regrown ring only bites once his wake-up grace has passed.
    if (p.grow > 0.6 && s.immune <= 0 && !buried && (p.state === "fly" || b.calm <= 0) && hypot(p.x - s.x, p.y - chestY) < (p.state === "fly" ? 0.62 : b.action === "rush" ? 0.5 : 0.7)) {
      p.dead = true;
      s.emit("break", p.x, p.y);
      // Thrown shards and his burning sweep carry an element. Brushing the ring costs a heart and no more.
      if (p.state === "fly") s.damage(false, p.x - p.vx, 1.2, b.power);
      else if (b.action === "rush") s.damage(false, behind(s, b), 1.2, "Ember");
      else s.damage(false, p.x);
    }
  }
  b.shards = b.shards.filter((p) => !p.dead);
  // Once the last shard is gone he finishes his move, then reels.
  if (b.exposed <= 0 && b.shards.length === 0 && !b.sequel && !s.finale.act && (b.action === "hover" || (b.action === "rest" && settled(b)))) {
    b.exposed = fast ? 3.6 : 4.6;
    b.action = "daze";
    b.hurt = 0;
    s.emit("crack", b.x, b.y);
    if (!b.warned) {
      b.warned = true;
      s.say("Unguarded", "His shards are gone. Close in and strike!", 2.6);
    }
  }
}
