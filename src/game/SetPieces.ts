import type { Simulation } from "./Simulation.ts";
import { course, nextLedge, relief, whaleAt, type Ledge, type Swing, type Voyage, type Wheel, type Wind } from "./level.ts";

const { abs, sin, cos, sign, hypot, PI } = Math;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (v: number) => {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};

// The flower at a vine's free end. A positive angle leans right.
export function bob(w: Swing, time: number) {
  const angle = w.amp * sin(w.speed * time + w.phase);
  return { x: w.x + sin(angle) * w.length, y: w.y - cos(angle) * w.length, angle };
}
// Its velocity, for the fling.
function pull(w: Swing, time: number) {
  const { angle } = bob(w, time);
  const rate = w.amp * w.speed * cos(w.speed * time + w.phase) * w.length;
  return { x: rate * cos(angle), y: rate * sin(angle) };
}
// Her hands hold the flower this far above her boots, and reach this far for it.
export const handHeight = 1.6;
export const vineReach = 1.15;

// Centre of a wheel leaf's walkable top. Leaves climb the near side and come over the top.
export function leafAt(w: Wheel, i: number, time: number) {
  const angle = w.speed * time + (i / w.pads) * 2 * PI;
  return { x: w.x - w.radius * sin(angle), y: w.y - w.radius * cos(angle) };
}

// How hard a column blows, 0 to 1. Breathing columns rest for about a third of each breath.
export function blowing(w: Wind, time: number) {
  if (!w.period) return 1;
  const u = (((time + w.x * 0.21) / w.period) % 1 + 1) % 1;
  return ease(u / 0.12) * (1 - ease((u - 0.62) / 0.12));
}

// Calm water first, a slow crest, then a fast run home.
const pace = [[0, 5.2], [0.27, 6], [0.45, 6.8], [0.6, 5.4], [0.72, 8.8], [1, 8.8]];
function cruise(sail: number) {
  const i = Math.max(1, pace.findIndex((p) => p[0] >= sail));
  const [a, from] = pace[i - 1],
    [b, to] = pace[i];
  return from + (to - from) * ease((sail - a) / (b - a));
}
const swinging = course.filter((p) => p.swings);
const windy = course.filter((p) => p.winds);
const surfaceTime = 1.5;
const breath = 0.95;
export const tideReach = 0.45;

// Everything that carries, lifts or chases her: vines, winds, the great wheel, the moonwhale and the Ember tide.
export class SetPieces {
  // Moving ground. These ledges belong to this run, so moving them never touches the shared course.
  // `dx` and `dy` hold the last step's travel.
  decks: Ledge[] = [];
  whale: Ledge;
  readonly swim: Voyage;
  hanging: Swing | null = null;
  hangTime = 0;
  gust: Wind | null = null;
  private sprung: Wind | null = null; // The column that lifted her last leap.
  voyage: "docked" | "sailing" | "arrived" = "docked";
  sail = 0; // Progress along the voyage, 0 to 1.
  speed = 0; // Metres a second.
  barbs = new Set<number>(); // Thorns that already caught her on this trip.
  // `heat` eases from 0 to 1 as the fire takes hold, and back down as it dies.
  tide: { x: number; heat: number } | null = null;
  chase: Ledge | null = null;
  private dying = false;
  burnt = new Set<Ledge>();
  private deck: Ledge | null = null; // The whale, from the moment she boards until she lands elsewhere.
  private released: Swing | null = null;
  private free = 0;
  private entry = { x: 0, y: 0 };
  private flung = false;
  private leapt = false;
  private boarded = 0;
  private surfaced = surfaceTime;
  private dock: Ledge;
  private wheels: { wheel: Wheel; i: number; leaf: Ledge }[] = [];
  private last = new Map<Ledge, { x: number; y: number; tilt: number }>();
  private lean = 0; // How much the whale's tilt changed this step.
  private told = new Set<string>();

  constructor(private s: Simulation) {
    const deck = (from: Ledge, feature: "pad" | "whale", width: number): Ledge => ({
      x: 0, end: width, y: 0, zone: from.zone, foes: [], thorns: false, gate: false, save: -1,
      feature, landing: nextLedge(from),
    });
    for (const p of course)
      if (p.wheel)
        for (let i = 0; i < p.wheel.pads; i++) {
          const leaf = deck(p, "pad", p.wheel.width);
          this.wheels.push({ wheel: p.wheel, i, leaf });
          this.decks.push(leaf);
        }
    this.dock = course.find((p) => p.voyage)!;
    this.swim = this.dock.voyage!;
    this.whale = deck(this.dock, "whale", this.swim.width);
    this.decks.push(this.whale);
    this.turn();
    this.float();
  }
  reset() {
    this.told.clear();
  }
  // She was put back on solid ground. Whatever carried her starts over.
  placed(p: Ledge) {
    const past = p.x > this.dock.x;
    if (this.voyage !== (past ? "arrived" : "docked")) this.surfaced = 0;
    this.voyage = past ? "arrived" : "docked";
    this.sail = past ? 1 : 0;
    this.speed = this.boarded = 0;
    this.barbs.clear();
    this.hanging = this.released = this.gust = this.deck = null;
    this.quench();
    this.turn();
    this.float();
    this.settle();
  }
  private settle() {
    for (const p of this.decks) {
      p.dx = p.dy = 0;
      this.last.set(p, { x: p.x, y: p.y, tilt: p.tilt ?? 0 });
    }
  }
  private say(key: string, title: string, line: string, time = 3) {
    if (this.told.has(key)) return;
    this.told.add(key);
    this.s.say(title, line, time);
  }
  private turn() {
    for (const { wheel, i, leaf } of this.wheels) {
      const at = leafAt(wheel, i, this.s.time);
      leaf.x = at.x - wheel.width / 2;
      leaf.end = leaf.x + wheel.width;
      leaf.y = at.y;
    }
  }
  private float() {
    const p = this.whale;
    const at = whaleAt(this.swim, this.sail);
    p.x = at.x - this.swim.width / 2;
    p.end = p.x + this.swim.width;
    // She breathes at rest, and rises from the mist when she returns to a bank.
    p.y = at.y - 7 * (1 - ease(this.surfaced / surfaceTime));
    p.tilt = at.slope * 0.3;
  }
  // Move all the ground, then carry whoever stands on it. Runs before her own step.
  advance(dt: number) {
    const s = this.s;
    this.turn();
    this.surfaced += dt;
    if (this.voyage === "docked") {
      const aboard = s.ground === this.whale && this.surfaced > surfaceTime && s.x > this.whale.x + 0.3;
      this.boarded = aboard ? this.boarded + dt : 0;
      if (this.boarded > 0.55) {
        this.voyage = "sailing";
        s.emit("whale", this.whale.x + this.swim.width, this.whale.y);
        this.say("whale", "Moonwhale", "Hold on. Jump the thorns that hang in her way.", 4);
      }
    } else if (this.voyage === "sailing") {
      // If they step back onto the dock she turns round for them.
      const home = !this.deck;
      const left = (home ? this.sail : 1 - this.sail) * (this.swim.to - this.swim.from);
      const brake = Math.sqrt(2 * 5 * left) + 0.05;
      const target = home ? -Math.min(7, brake) : Math.min(cruise(this.sail), brake);
      this.speed += clamp(target - this.speed, -dt * 6, dt * (home ? 6 : 3.2));
      this.speed = home ? Math.max(this.speed, -brake) : Math.min(this.speed, brake);
      this.sail = clamp(this.sail + (this.speed * dt) / (this.swim.to - this.swim.from), 0, 1);
      if (left < 0.02 && (home ? this.speed <= 0 : this.speed > 0)) {
        this.voyage = home ? "docked" : "arrived";
        this.sail = home ? 0 : 1;
        this.speed = this.boarded = 0;
        this.barbs.clear();
        s.emit("whale", this.whale.end, this.whale.y);
      }
    }
    this.float();
    for (const p of this.decks) {
      const was = this.last.get(p);
      p.dx = was ? p.x - was.x : 0;
      p.dy = was ? p.y - was.y : 0;
      if (p === this.whale) this.lean = was ? p.tilt! - was.tilt : 0;
      this.last.set(p, { x: p.x, y: p.y, tilt: p.tilt ?? 0 });
    }
    if (s.ground) this.flung = this.leapt = false;
    // The vine pays for a dash that leaves it, so she still has her own.
    if (this.leapt && s.dash <= 0) {
      this.leapt = false;
      s.airDash = true;
    }
    if (s.ground === this.whale) this.deck = this.whale;
    else if (s.ground) this.deck = null;
    const under = s.ground && this.decks.includes(s.ground) ? s.ground : null;
    // In the air above the whale they keep her pace, so a jump lands where it took off.
    const carrier = under ?? this.deck;
    if (!carrier) return;
    s.x += carrier.dx!;
    s.dog.x += carrier.dx!;
    if (!under) {
      s.safe.x += carrier.dx!;
      s.safe.y += carrier.dy!;
      s.y += carrier.dy!;
      s.dog.y += carrier.dy!;
    }
  }
  // Where a moving ledge's surface was a step ago.
  before(p: Ledge, x: number) {
    const now = x + (p.dx ?? 0);
    const lean = p === this.whale ? this.lean * (now - (p.x + p.end) / 2) : 0;
    return p.y - (p.dy ?? 0) + relief(p, now) - lean;
  }
  // Swing with the vine she holds. Returns false once she lets go.
  hang(dt: number, dir: number, jump: boolean, dash: boolean) {
    const s = this.s,
      w = this.hanging;
    if (!w) return false;
    this.hangTime += dt;
    const at = bob(w, s.time);
    const u = ease(this.hangTime / 0.18);
    s.x = this.entry.x + (at.x - this.entry.x) * u;
    s.y = this.entry.y + (at.y - handHeight - this.entry.y) * u;
    const v = pull(w, s.time);
    s.vx = v.x;
    s.vy = v.y;
    if (dir) s.face = dir;
    if ((!jump && !dash) || this.hangTime < 0.15) return true;
    this.hanging = null;
    this.released = w;
    this.free = s.time + 0.5;
    s.double = s.airDash = true;
    s.dashCD = Math.min(s.dashCD, 0);
    s.coyote = 0;
    this.flung = true;
    this.leapt = dash;
    if (jump) {
      // The vine's own speed plus a jump. Steering against it hands control straight back.
      s.vy = Math.max(9.4, v.y + 10.9);
      s.buffer = 0;
      s.flight = 0.62;
      if (!dir) s.face = sign(v.x) || s.face;
    }
    s.emit("vine", at.x, at.y);
    return false;
  }
  // A good fling fades slowly. Everything else stops on a petal.
  drag(dir: number) {
    return this.flung && dir * this.s.vx > 5.3 ? 7 : 54;
  }
  // Offer her a vine once she has moved. Returns true if she takes hold.
  grab() {
    const s = this.s;
    const near = (w: Swing) => {
      const at = bob(w, s.time);
      // Chest to fingertips against the flower and the last of its stem.
      const above = at.y - s.y - handHeight,
        below = s.y + 0.8 - at.y - 1.1;
      return hypot(at.x - s.x, Math.max(0, above, below));
    };
    // She can catch the same vine again on the way down.
    if (s.time > this.free) this.released = null;
    if (s.ground || s.stagger > 0) return false;
    for (const p of swinging) {
      const w = p.swings!.find((w) => w !== this.released && near(w) < vineReach);
      if (!w) continue;
      this.hanging = w;
      this.hangTime = 0;
      this.entry = { x: s.x, y: s.y };
      const at = bob(w, s.time);
      s.emit("vine", at.x, at.y);
      this.say("vine", "Bellvine", "Jump lets go. The swing decides how far you fly.", 2.6);
      return true;
    }
    return false;
  }
  // Rising air in place of gravity. Returns false where the air is still.
  blow(dt: number, dir: number) {
    const s = this.s,
      before = this.gust;
    this.gust = null;
    for (const p of windy) {
      const w = p.winds!.find((w) => abs(s.x - w.x) < w.width / 2 + 0.15);
      if (!w || s.y < w.bottom || s.y > w.top + 0.4) continue;
      this.gust = w;
      const force = blowing(w, s.time);
      const leapt = Math.max(s.boostAt, s.wingAt);
      // The air gives her one leap a breath, so it can't be climbed by mashing.
      if (force > 0.3) {
        if (leapt === s.time) this.sprung = w;
        s.airDash = true;
        if (w !== this.sprung || s.time - leapt > breath) s.double = true;
      }
      // Unless she steers out of it, a leap dies with the wind that carries it.
      if (!dir) s.vy = Math.min(s.vy, Math.sqrt(52 * Math.max(0, w.top - s.y)));
      if (before !== w) {
        s.emit("gust", s.x, s.y);
        this.say("gust", "Rising air", "Rest on the breath, then leap for the next.", 2.6);
      }
      // A jump inside the column keeps its own speed.
      const hover = clamp((w.top - 0.5 + 0.12 * sin(s.time * 2.6) - s.y) * 3.2, -3, 8.4);
      if (s.vy > hover + 0.6) return false;
      // Between breaths the last of the air still slows the fall.
      const target = hover * force - 4.2 * (1 - force);
      s.vy += clamp(target - s.vy, -26 * dt, dt * (40 + 50 * force));
      return true;
    }
    // Leaping out to the side, she carries the next one with her.
    if (this.sprung && abs(s.x - this.sprung.x) > this.sprung.width / 2) {
      this.sprung = null;
      s.double = true;
    }
    return false;
  }
  // Thorns and fire, once she has moved. Returns true if she was sent back to safe ground.
  threaten(dt: number) {
    const s = this.s;
    if (this.voyage === "sailing" && this.deck)
      this.swim.barbs.forEach((b, i) => {
        if (this.barbs.has(i) || s.immune > 0 || abs(b.x - s.x) > 0.62) return;
        if (s.y > b.y + 0.25 || s.y + 1.7 < b.y - 0.5) return;
        this.barbs.add(i);
        // It knocks her towards the middle of the whale's back, with every move ready.
        const middle = (this.whale.x + this.whale.end) / 2;
        s.prick(s.x + (sign(s.x - middle) || 1));
      });
    return this.burn(dt);
  }
  private burn(dt: number) {
    const s = this.s,
      from = s.safe.platform;
    if (!this.tide) {
      if (!from.chase || s.x < from.end || s.x > from.end + 6) return false;
      this.chase = from;
      this.dying = false;
      this.tide = { x: s.x - 12, heat: 0 };
      s.emit("tide", this.tide.x, s.y);
      this.say("tide", "The Ember tide", "Run!", 2);
    }
    const t = this.tide,
      end = this.chase!.chase!.end;
    if (!this.dying && (s.x > end || (s.ground && s.ground.x > end - 2))) {
      this.dying = true;
      s.emit("tide", t.x, s.y);
    }
    t.heat = clamp(t.heat + dt * (this.dying ? -0.7 : 0.9), 0, 1);
    if (this.dying) {
      t.x += dt * 2.2 * t.heat;
      if (t.heat === 0) this.quench();
      return false;
    }
    // Close behind it gathers itself. Left behind it surges, so it always stays in sight.
    const gap = s.x - t.x;
    const slow = this.hanging || this.gust ? 0.45 : 1;
    t.x += dt * t.heat * slow * clamp(3.3 + (gap - 3) * 0.34, 3.3, 6.6);
    if (gap > 14) t.x = s.x - 14;
    for (const p of course)
      if (p.feature === "brittle" && p.x >= this.chase!.end && p.end < t.x + 1.2 && p.end > t.x - 40) {
        // Everything the fire has passed is gone until the chase is over.
        if (this.burnt.has(p)) continue;
        this.burnt.add(p);
        if (!s.collapsed(p)) {
          s.emit("crack", p.end, p.y);
          s.crumble.set(p, s.time);
        }
      }
    if (gap > tideReach) return false;
    s.emit("ignite", s.x, s.y + 0.9);
    s.scorch();
    return true;
  }
  private quench() {
    // The wood puts out new boughs, so the run can be tried again.
    if (this.chase)
      for (const p of this.s.crumble.keys())
        if (p.x > this.chase.x && p.x < this.chase.chase!.end) this.s.crumble.delete(p);
    this.burnt.clear();
    this.tide = null;
    this.chase = null;
    this.dying = false;
  }
}
