import {
  altitude,
  windup,
  strikeTime,
  hitCenter,
  relief,
  branchReturn,
  connectedGround,
  lights,
  lanternStride,
  chest,
  lanternContact,
  lanternReach,
  type Lantern,
  arena,
  course,
  terrain,
  nextLedge,
  end,
  hints,
  intros,
  powers,
  zones,
  shrines,
  type Kind,
  type Ledge,
} from "./level.ts";

export type Move = "jump" | "dash" | "attack" | "cleave" | "howl";
export type Effect =
  | Move
  | "bite"
  | "spring"
  | "charge"
  | "approach"
  | "catch"
  | "launch"
  | "block"
  | "slam"
  | "hit"
  | "hurt"
  | "bloom"
  | "save"
  | "boost"
  | "break"
  | "drop"
  | "win"
  | "land"
  | "crack"
  | "spit"
  | "swoop";
interface Point {
  x: number;
  y: number;
}
interface Shot extends Point {
  vx: number;
  vy: number;
  wave: boolean;
  terrain?: Ledge;
  spent?: boolean;
  life: number;
}
export interface Enemy extends Point {
  origin: number;
  start: number;
  target: number;
  stride: number;
  heading: number;
  phase: number;
  kind: Kind;
  home: Ledge;
  hp: number;
  max: number;
  face: number;
  timer: number;
  stun: number;
  kx: number;
  flash: number;
  action: "idle" | "tell" | "strike";
  block: number;
}
export const spawnX = (p: Ledge) => p.x + (p.save === 0 ? 6 : 5);
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const { abs, sin, sign, hypot } = Math;
function ease(value: number) {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}
export const castTime = 0.62;
export const chargeTime = 0.24;
export const waveTime = 0.34;
// The howl's hit area and its visible shockwave share this radius.
export const howlRadius = 7.4;
// How far below the ledge she last stood (or the next one down) a fall must reach to cost a heart.
const fallDepth = 6.5;
export const waveFade = 0.14;
export const centerTime = 0.105;
export const bossHP = 94;
// The diamonds circling the boss are both his shield and his ammunition.
export const ringRadius = 1.75;
export const windTime = 0.5;
export interface Shard extends Point {
  slot: number;
  state: "orbit" | "wind" | "fly";
  vx: number;
  vy: number;
  t: number;
  grow: number;
  dead?: boolean;
}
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
const freshBoss = () => ({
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
  cycle: 0,
  flash: 0,
  action: "hover" as "hover" | "aim" | "rush" | "rise" | "drop" | "rest" | "daze",
  target: end - 4,
});
function enemies(checkpoint: number): Enemy[] {
  return course.flatMap((home) =>
    home.foes.map((kind, i) => {
      const max = [3, 3, 7, 4, 3][kind];
      const x = home.x + (((home.ramp?.start ?? home.end) - home.x) * (i + 1)) / (home.foes.length + 1);
      return {
        kind,
        origin: x,
        start: x,
        target: x,
        stride: 0,
        heading: -1,
        phase: x % 6.28,
        home,
        x,
        y: home.y + relief(home, x) + hitCenter[kind],
        max,
        hp: home.gate && home.x < shrines[checkpoint].x ? 0 : max,
        timer: 1 + i * 0.34,
        stun: 0,
        kx: 0,
        flash: 0,
        face: -1,
        action: "idle" as const,
        block: 0,
      };
    }),
  );
}
function companion(x: number, y: number) {
  return {
    x: x - 1.37,
    y,
    face: 1,
    speed: 0,
    pounce: 0,
    recovery: 0,
    rebuffed: null as Enemy | null,
    prey: null as Enemy | ReturnType<typeof freshBoss> | null,
  };
}
export class Simulation {
  time = 0;
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  face = 1;
  private refuge = { x: 0, platform: course[0] };
  ground: Ledge | null = course[0];
  safe = { x: 0, y: 0, platform: course[0] };
  hp = 5;
  ward = false;
  blooms = new Set<Ledge>();
  save = 0;
  immune = 0;
  dash = 0;
  dashCD = 0;
  cleaveCD = 0;
  howlCD = 0;
  double = true;
  airDash = true;
  coyote = 0.1;
  buffer = 0;
  swing = 0;
  combo = 0;
  chain = 0;
  special = 0;
  howling = false;
  wave:
    | (Point & { age: number; ground: Ledge | null; face: number; distance: number; hit: Set<Point> })
    | null = null;
  private braceX: number | null = null;
  boost = 0;
  landing = 0;
  dog = companion(0, 0);
  caught: Lantern | null = null;
  released: Lantern | null = null;
  private nearby: Lantern | null = null;
  private entry = { x: 0, y: 0 };
  catchTime = 0;
  flight = 0;
  wall = 0;
  private kick = 0;
  private grip = 0;
  private climb(dt: number, dir: number) {
    const base = this.safe.platform;
    const last = this.wall;
    this.wall = 0;
    if (!base.shaft || this.y >= base.y + base.shaft || this.y < base.y) return;
    const left = base.end - 3.97,
      right = base.end - 0.38;
    if (this.x < left && this.kick <= 0 && last !== -1) return;
    if (last && this.grip > 0 && !this.ground) this.x = last === 1 ? right : left;
    if (this.x <= left || this.x >= right) {
      this.wall = this.x >= right ? 1 : -1;
      this.grip = last === this.wall ? this.grip - dt : 0.32;
      this.x = this.wall === 1 ? right : left;
      this.vx = 0;
      this.dash = 0;
      this.vy = Math.max(-1.26, this.vy);
      if (this.y > base.y + 0.15 && this.buffer > 0) {
        this.vx = -this.wall * 7.95;
        this.face = -this.wall;
        this.vy = 12.9;
        this.buffer = this.coyote = 0;
        this.kick = 0.48;
        this.wall = 0;
        this.emit("jump", this.x, this.y);
      } else if (dir === -this.wall && this.kick <= 0 && this.grip <= 0) this.x += dir * dt * 3;
    }
  }
  crumble = new Map<Ledge, number>();
  private learned = new Set<string>();
  private rebound = false;
  get next() {
    return nextLedge(this.safe.platform);
  }
  // The lowest point the camera shows. The renderer keeps this current.
  // A ground platform's rock is solid from the side. Coming at it from outside, she stops at its
  // face and cannot slip in under it. Rising from below still passes through to the top,
  // so the spring pads and boughs keep their launches.
  private solids(priorX: number) {
    const width = 0.36,
      height = 1.78;
    for (const p of terrain) {
      // Boughs, springs and brittle branches are thin and stay passable from below.
      if (p.feature) continue;
      if (this.x < p.x - width - 0.6 || this.x > p.end + width + 0.6) continue;
      const top = this.floor(p, clamp(this.x, p.x, p.end));
      // Ground rock is a cliff that runs down out of sight, so its face is a wall all the way.
      const bottom = -Infinity;
      // Small steps up are still walkable; the face only stops her when she is well below the top.
      if (this.y >= top - 0.3 || this.y + height <= bottom) continue;
      const inside = (x: number) => x > p.x && x < p.end;
      if (inside(priorX) || !inside(this.x)) continue;
      const side = priorX <= p.x ? -1 : 1;
      this.x = side < 0 ? p.x - width : p.end + width;
      this.vx = 0;
      this.dash = 0;
      this.kick = 0;
      this.flight = 0;
    }
  }
  floor(p: Ledge, x = this.x) {
    const ground = connectedGround(p, x);
    return altitude(ground, this.time) + relief(ground, x);
  }
  collapsed(p: Ledge) {
    return this.time >= (this.crumble.get(p) ?? Infinity);
  }
  private ride() {
    const p = this.ground;
    if (!p) return;
    if (this.collapsed(p)) {
      this.ground = null;
      this.coyote = 0;
    } else this.y = this.floor(p);
  }
  zone = 0;
  title = "Moonlit Moss Glade";
  line = hints[0];
  messageTime = 6;
  foes: Enemy[];
  shots: Shot[] = [];
  disturbed: (Point & { at: number; direction: number })[] = [];
  boss = freshBoss();
  fighting = false;
  won = false;
  seen = new Set<Kind>();
  private strikeDelay = 0;
  private move: Move | null = null;
  private queuedHit = 0;
  private deathTime = 0;
  private gateHint = -1;
  private healed = new Set<Ledge>();
  emit: (fx: Effect, x: number, y: number) => void = () => {};
  get abilityLevel() {
    return this.allAbilities ? powers.length : Math.min(this.save, powers.length);
  }
  constructor(
    start = 0,
    readonly allAbilities = false,
  ) {
    this.save = start;
    this.foes = enemies(start);
    this.place(shrines[start], spawnX(shrines[start]));
    this.zone = shrines[start].zone;
    for (const p of course) if (p.x < shrines[start].x) for (const kind of p.foes) this.seen.add(kind);
  }
  get activeGate() {
    return this.foes.find((f) => f.hp > 0 && f.home.gate && this.x >= f.home.x && this.x <= f.home.end)
      ?.home;
  }
  private say(title: string, line: string, duration = 4.5) {
    this.title = title;
    this.line = line;
    this.messageTime = duration;
  }
  private place(p: Ledge, x: number) {
    this.landing = 0;
    this.zone = p.zone;
    this.ground = p;
    this.safe = { x, y: p.y, platform: p };
    this.x = x;
    this.y = p.y;
    this.vx = this.vy = this.dash = this.buffer = this.swing = this.special = this.boost = 0;
    this.strikeDelay = this.queuedHit = this.chain = 0;
    this.move = null;
    this.caught = this.released = this.nearby = null;
    this.wave = null;
    this.disturbed = [];
    this.wall = this.kick = this.flight = 0;
    this.rebound = false;
    this.refuge = { x, platform: p };
    this.y = this.safe.y = this.floor(p);
    this.braceX = null;
    this.dog = companion(x, this.y);
    this.dog.x = Math.max(p.x + 0.34, this.dog.x);
    this.dog.y = this.floor(p, this.dog.x);
    this.face = 1;
    this.airDash = true;
    this.double = this.abilityLevel >= 1;
  }
  stagger = 0;
  private knockedAt = -10;
  private damage(fall = false, from?: number, power = 1) {
    if (this.won || (!fall && this.immune > 0)) return;
    // A fall caused by a knockback just returns the player to safety.
    if (fall && this.time - this.knockedAt < 1.3 && this.hp > 0) {
      this.place(this.refuge.platform, this.refuge.x);
      this.immune = Math.max(this.immune, 0.8);
      return;
    }
    this.emit("hurt", this.x, this.y + 1);
    if (!fall) {
      // Every hit has weight: the girl is thrown away from its source.
      const away = sign(this.x - (from ?? this.x - this.face)) || -this.face;
      this.vx = away * 8.6 * power;
      this.vy = Math.max(this.vy, 6.4 * power);
      this.ground = null;
      this.coyote = this.dash = this.kick = this.flight = this.buffer = 0;
      this.caught = null;
      this.stagger = 0.3 + 0.08 * power;
      this.knockedAt = this.time;
    }
    if (this.ward) this.ward = false;
    else this.hp--;
    this.immune = 1.4;
    if (this.hp <= 0) {
      this.hp = 5;
      this.fighting = false;
      this.boss = freshBoss();
      this.shots = [];
      this.foes = enemies(this.save);
      this.healed.clear();
      this.blooms.clear();
      const p = shrines[this.save];
      this.place(p, spawnX(p));
      this.dashCD = this.cleaveCD = this.howlCD = 0;
      this.deathTime = 0.45;
      this.say("Spirit Shrine", "We're still here. So is the sweater.", 3);
    } else if (fall) {
      this.place(this.refuge.platform, this.refuge.x);
    }
  }
  press(action: Move) {
    if (action === "jump") this.buffer = 0.15;
    else if (action === "attack") this.queuedHit = 0.18;
    else this.move = action;
  }
  private attack(type: Move) {
    const howl = type === "howl",
      basic = type === "attack";
    if (basic) {
      this.combo = this.chain > 0 ? (this.combo % 3) + 1 : 1;
      this.chain = 0.8;
      this.swing = this.combo === 3 ? 0.4 : 0.27;
      this.queuedHit = 0;
    } else {
      this.swing = this.strikeDelay = this.queuedHit = 0;
      this.special = castTime;
      this.howling = howl;
      if (howl) {
        this.braceX = null;
        this.howlCD = 8;
      } else {
        // Give the hound room to brace even if interrupted midway through a bite.
        const offset = this.dog.x - this.x;
        this.braceX = this.x + (sign(offset) || -this.face) * Math.max(1.19, abs(offset));
        this.cleaveCD = 5;
        this.emit("charge", this.dog.x, this.dog.y + 0.83);
      }
    }
    if (basic) {
      this.emit(type, this.x, this.y + 1);
      this.strikeDelay = this.combo === 3 ? 0.17 : 0.111;
    } else {
      this.dog.pounce = 0;
      this.dog.prey = null;
      this.dog.recovery = 0.9;
    }
  }
  private resolveHit(type: Move | "bite") {
    const howl = type === "howl",
      basic = type === "attack";
    const bite = type === "bite";
    const damage = bite ? 1 : basic ? (this.combo === 3 ? 3 : 1) : howl ? 4 : 6;
    const hits = (p: Point, r: number, shield = false) => {
      if (type === "cleave" && this.wave) {
        const w = this.wave;
        const distance = (p.x - w.x) * w.face - (shield ? 0.75 : 0);
        if (
          w.hit.has(p) ||
          distance < w.distance - 1.65 - r ||
          distance > w.distance + r ||
          abs(p.y - w.y) > 2.25 + r
        )
          return false;
        w.hit.add(p);
        return true;
      }
      const dx = (p.x - this.x) * this.face;
      const dy = p.y - this.y - 1;
      if (bite)
        return (
          p === this.dog.prey &&
          hypot(p.x - this.dog.x - this.dog.face * 0.55, p.y - this.dog.y - 0.83) < 1 + r
        );
      return howl ? hypot(dx, dy) < howlRadius + r : dx >= -r - 0.45 && dx < 2.1 + r && abs(dy) < 1.08 + r;
    };
    for (const f of this.foes) {
      // Resolve the side from the attacker at release, even if the player
      // dashes through the sentinel while a cleave is still travelling.
      const source = bite ? this.dog.x : type === "cleave" && this.wave ? this.wave.x : this.x;
      const front = sign(f.heading) || f.face;
      const shield = f.kind === 2 && (source - f.x) * front >= -0.22;
      if (f.hp <= 0 || !hits(f, 0.39, shield)) continue;
      if (shield) {
        if (bite) this.dog.rebuffed = f;
        f.block = 0.24;
        this.emit("block", f.x + front * 0.99, f.y);
        if (!bite && (this.title !== "Shielded" || this.messageTime <= 0))
          this.say("Shielded", "Dash past the shield. Hit the glowing seed on its back.", 3);
        if (type === "cleave" && this.wave) {
          this.wave.age = waveTime;
          this.wave.distance = Math.max(0, abs(f.x - source) - 0.94);
          break;
        }
        continue;
      }
      f.hp -= damage;
      f.flash = 0.14;
      // Specials shove every foe hard; the basic strike only moves the small ones.
      // The squid and the Root Sentinel are too heavy for a basic strike.
      const heavy = f.kind === 1 || f.kind === 2;
      const push = bite
        ? 0
        : howl
          ? 9.5 * (f.kind === 2 ? 0.6 : 1)
          : type === "cleave"
            ? 8.5 * (f.kind === 2 ? 0.6 : 1)
            : basic && !heavy
              ? 3.6
              : 0;
      if (push > 0) f.kx = (sign(f.x - source) || f.face) * push;
      // A bite still hurts a diving moth, but only a player strike can turn it back.
      if (!(bite && f.kind === 4 && f.action !== "idle")) {
        f.stun = Math.max(f.stun, howl ? 2.6 : bite ? 0.12 : basic ? 0.32 : 0.7);
        f.action = "idle";
        f.timer = 0.6;
      }
      this.emit(f.hp <= 0 ? "break" : "hit", f.kind === 2 && f.hp > 0 ? f.x - f.face * 0.73 : f.x, f.y);
      if (f.hp <= 0 && !this.healed.has(f.home)) {
        this.healed.add(f.home);
        this.hp = Math.min(5, this.hp + 1);
      }
    }
    // Every strike cancels the enemy shots its own area reaches: the branch for J,
    // the cleave edge for K, the shockwave for L. Ground crests and the boss's
    // floor shockwaves are hazards to jump, not projectiles.
    if (!bite)
      for (const p of this.shots) {
        if (p.terrain || p.wave || p.life <= 0 || !hits(p, 0.3)) continue;
        p.life = 0;
        this.emit("break", p.x, p.y);
      }
    const b = this.boss;
    if (!this.fighting) return;
    // Any attack can shatter the shards it reaches, orbiting or in flight.
    for (const p of b.shards) {
      if (p.grow < 0.6 || !hits(p, 0.34)) continue;
      p.dead = true;
      b.wince = 0.4;
      this.emit("break", p.x, p.y);
    }
    b.shards = b.shards.filter((p) => !p.dead);
    if (hits(b, 1.12)) {
      if (b.exposed <= 0 && b.shards.length > 0) {
        // While any shard circles him, blows glance off.
        b.grin = 0.5;
        this.emit("block", b.x - this.face * 0.9, b.y);
        if (!bite && (this.title !== "Shard crown" || this.messageTime <= 0))
          this.say("Shard crown", "Break or dodge every shard, then strike him.", 3);
        return;
      }
      const wasFast = b.hp <= bossHP / 2;
      b.hp = Math.max(0, b.hp - damage);
      b.hurt = 0.75;
      if (!wasFast && b.hp <= bossHP / 2) {
        b.cycle = 2;
        this.regrow(b, true);
        this.say("Dome Drop", "Watch the floor. Jump the shockwave!", 3);
      }
      b.flash = 0.15;
      this.emit("hit", b.x, b.y);
      if (b.hp <= 0) {
        this.won = true;
        this.wave = null;
        this.special = 0;
        this.shots = [];
        this.emit("win", b.x, b.y);
        this.say(zones[3], "He needed a little off the top. We got carried away.", 10);
      }
    }
  }
  lanternDistance(l: Lantern) {
    return hypot(l.x - this.x, l.y - this.y - chest);
  }
  private advanceSpell(dt: number) {
    const before = this.special;
    this.special -= dt;
    const release = castTime - chargeTime;
    if (before > release && this.special <= release) {
      if (this.howling) {
        this.emit("howl", this.x, this.y + 0.88);
        this.resolveHit("howl");
      } else {
        this.wave = {
          x: this.x,
          y: this.y + 1,
          ground: this.ground,
          face: this.face,
          age: 0,
          distance: 1.2,
          hit: new Set(),
        };
        this.emit("cleave", this.x + this.face * 1.2, this.y + 1);
      }
    }
    const w = this.wave;
    if (!w) return;
    if (w.age < waveTime) {
      w.distance = 1.2 + 5.1 * Math.min(1, (w.age + dt) / waveTime);
      if (w.ground) {
        const x = w.x + w.face * w.distance;
        w.ground = connectedGround(w.ground, x);
        if (x < w.ground.x || x > w.ground.end) w.ground = null;
        else w.y += (this.floor(w.ground, x) + 1.6 - w.y) * (1 - Math.exp(-dt * 38));
      }
      this.resolveHit("cleave");
    }
    w.age += dt;
    if (w.age >= waveTime + waveFade) this.wave = null;
  }
  step(dt: number, dir: number, held: boolean) {
    if (this.won) return;
    this.time += dt;
    while (this.disturbed.length && this.disturbed[0].at < this.time - 0.58) this.disturbed.shift();
    if (this.deathTime > 0) {
      this.deathTime -= dt;
      return;
    }
    const priorY = this.y,
      priorX = this.x;
    this.landing = Math.max(0, this.landing - dt);
    if (this.ground && this.collapsed(this.ground)) this.emit("crack", this.x, this.y);
    this.ride();
    this.kick = Math.max(0, this.kick - dt);
    for (const [p, until] of this.crumble) if (this.time > until + branchReturn) this.crumble.delete(p);
    this.flight -= dt;
    this.advanceSpell(dt);
    if (this.won) return;
    if (this.caught) {
      const l = this.caught;
      this.catchTime += dt;
      const settle = ease(this.catchTime / centerTime);
      this.x = this.entry.x + (l.x - this.entry.x) * settle;
      this.y = this.entry.y + (l.y - chest - this.entry.y) * settle;
      if (this.buffer > 0 && this.catchTime >= centerTime) {
        this.released = l;
        this.caught = null;
        // Ballistic arc to the next core or a little beyond the far lip. No midair pull.
        this.face = dir || 1;
        const arc = this.face > 0 ? l.right : l.left;
        this.flight = arc.exit ? 0.81 : 0.68;
        this.vx = (this.face * lanternStride) / this.flight;
        this.vy = 13 * (this.flight + dt) + arc.rise / this.flight;
        this.coyote = this.buffer = 0;
        this.double = this.abilityLevel >= 1;
        this.airDash = true;
        this.dashCD = 0;
        if (this.title === "Lantern leap") this.messageTime = 0.18;
        this.emit("launch", l.x, l.y);
      } else {
        const follow = 1 - Math.exp(-dt * 13);
        this.dog.x += (this.x - 0.98 - this.dog.x) * follow;
        this.dog.y += (this.y - 0.16 - this.dog.y) * follow;
        this.dog.speed *= 1 - follow;
        this.move = null;
        this.queuedHit = 0;
        return;
      }
    }
    this.immune -= dt;
    this.stagger -= dt;
    this.messageTime -= dt;
    this.chain -= dt;
    this.swing -= dt;
    this.dashCD -= dt;
    this.cleaveCD -= dt;
    this.howlCD -= dt;
    this.boost -= dt;
    this.dash -= dt;
    if (this.ground) {
      this.coyote = 0.105;
      this.double = this.abilityLevel >= 1;
      this.airDash = true;
    } else this.coyote -= dt;
    if (dir && this.kick <= 0 && this.dash <= 0 && this.swing <= 0 && this.special <= 0 && this.stagger <= 0)
      this.face = dir;
    if (this.stagger > 0) {
      this.move = null;
      this.queuedHit = 0;
    }
    if (this.move === "dash" && this.abilityLevel >= 2 && this.dashCD <= 0 && this.airDash) {
      this.flight = 0;
      this.dash = 0.175;
      this.immune = Math.max(0.27, this.immune);
      this.dashCD = 0.52;
      this.airDash = false;
      this.vy = 0;
      this.emit("dash", this.x, this.y + 0.7);
    }
    if (this.special <= 0) {
      if (this.move === "cleave" && this.abilityLevel >= 3 && this.cleaveCD <= 0) this.attack("cleave");
      else if (this.move === "howl" && this.abilityLevel >= 4 && this.howlCD <= 0) this.attack("howl");
      else if (this.queuedHit > 0 && this.swing <= 0) this.attack("attack");
    }
    this.move = null;
    this.queuedHit -= dt;
    if (this.won) return;
    if (
      this.buffer > 0 &&
      this.stagger <= 0 &&
      (!this.wall || this.ground) &&
      this.dash <= 0 &&
      (this.coyote > 0 || this.double)
    ) {
      this.flight = 0;
      const second = this.coyote <= 0;
      if (second) {
        this.double = false;
        this.boost = 0.46;
      }
      this.emit(second ? "boost" : "jump", this.x, this.y);
      this.vy = 10.9;
      this.coyote = this.buffer = 0;
      this.ground = null;
    }
    this.buffer -= dt;

    if (this.kick > 0) this.vx = this.face * 7.95;
    else {
      if (dir * this.vx < 0) this.flight = 0;
      if (this.stagger > 0) this.vx *= Math.exp(-dt * 2.2);
      else if (this.flight <= 0) this.vx += clamp(dir * 5.3 - this.vx, -dt * 54, dt * 54);
    }
    this.x += dt * (this.dash > 0 ? this.face * 21 : this.vx);
    this.climb(dt, dir);
    const gate = this.activeGate;
    if (gate && this.x > gate.end - 0.83 && this.gateHint !== gate.x) {
      this.say("Sealed path", "Clear the ledge to lift the seal.", 2.5);
      this.gateHint = gate.x;
    }
    this.x = clamp(
      this.x,
      this.fighting ? arena + 0.4 : shrines[0].x + 0.18,
      gate ? gate.end - 0.7 : end - 0.45,
    );
    if (this.dash <= 0)
      this.vy -=
        dt * (this.vy > 0 && !held && !this.rebound && this.kick <= 0 && this.flight <= 0 ? 55 : 26);
    const support = this.ground;
    this.y += dt * this.vy;
    this.solids(priorX);
    this.ground = null;
    if (this.released && abs(this.x - this.released.x) > 2) this.released = null;
    if (this.nearby && this.lanternDistance(this.nearby) > lanternReach + 0.35) this.nearby = null;
    for (const l of lights) {
      if (l === this.released || abs(l.x - this.x) > lanternReach) continue;
      const distance = this.lanternDistance(l);
      if (distance > lanternReach) continue;
      if (l !== this.nearby) {
        this.nearby = l;
        this.emit("approach", l.x, l.y);
      }
      if (distance > lanternContact) continue;
      this.caught = l;
      this.entry = { x: this.x, y: this.y };
      this.catchTime = this.boost = 0;
      this.vx = this.vy = this.dash = this.swing = this.strikeDelay = this.buffer = this.flight = 0;
      this.dog.pounce = 0;
      this.dog.prey = null;
      if (!this.learned.has("lantern")) {
        this.learned.add("lantern");
        this.say("Lantern leap", "Press jump to launch along the golden path.", 1.2);
      }
      this.emit("catch", l.x, l.y);
      return;
    }
    for (const p of terrain) {
      if (this.x < p.x - (p.joined ? 0 : 0.12) || this.x > p.end + (p.ramp ? 0 : 0.12)) continue;
      const top = this.floor(p);
      const walking =
        support === p || (support?.ramp && support.end === p.x) || (p.ramp && p.end === support?.x);
      if (
        this.vy > 0 ||
        (!walking && (priorY + 1e-7 < altitude(p, this.time - dt) + relief(p, priorX) || this.y > top)) ||
        this.collapsed(p)
      )
        continue;
      this.y = top;
      this.rebound = false;
      this.kick = this.flight = 0;
      this.released = null;
      if (p.feature === "spring") {
        this.vy = 17.45;
        this.rebound = true;
        this.coyote = this.buffer = 0;
        this.double = this.abilityLevel >= 1;
        this.airDash = true;
        this.emit("spring", this.x, this.y);
        break;
      }
      if (p.feature === "brittle" && !this.crumble.has(p)) {
        this.crumble.set(p, this.time + 1.26);
        if (!this.learned.has("brittle")) {
          this.learned.add("brittle");
          this.say("Falling branches", "Keep moving. These branches won't hold.", 3);
        }
      }
      if (p.tip && !this.learned.has(p.tip) && this.x > p.end - 5.4 && !this.activeGate) {
        this.learned.add(p.tip);
        this.say("Friendship Stick", p.tip, 5);
      }
      if (!support && this.vy < -4) {
        this.landing = 0.19;
        this.emit("land", this.x, this.y);
      }
      this.vy = 0;
      this.ground = p;
      this.zone = p.zone;
      if (p.thorns && abs(this.x - (p.end + p.x) / 2) < 0.95 && this.dash <= 0) {
        this.damage(true);
        return;
      }
      if (
        this.x > p.x + 0.43 &&
        this.x < p.end - 0.43 &&
        (!p.thorns || abs(this.x - (p.end + p.x) / 2) > 1.38)
      ) {
        this.safe = { x: this.x, y: top, platform: p };
        if (p.feature !== "brittle") {
          const inset = Math.min(1.65, (p.end - p.x) * 0.4);
          this.refuge = { x: clamp(this.x, p.x + inset, p.end - inset), platform: p };
        }
      }
      if (p.bloom && !this.blooms.has(p) && abs(this.x - (p.x + p.end) / 2) < 0.88) {
        this.blooms.add(p);
        this.ward = true;
        this.hp = Math.min(5, this.hp + 1);
        this.say("Golden bloom", "One golden heart to take the next hit.", 3);
        this.emit("bloom", this.x, top + 1.15);
      }
      if (p.save > this.save && this.x >= spawnX(p) - 0.95) {
        this.save = p.save;
        this.hp = 5;
        this.shots = [];
        this.emit("save", this.x, this.y + 1);
        this.say(powers[this.save - 1] ?? zones[3], hints[this.save], 5);
      }
      break;
    }
    // A fall costs a heart only once the girl drops well below the ledge she last stood on
    // (and the ledge below), a depth that sits out of sight beneath the camera at every zoom.
    const lost = this.y < Math.min(this.safe.y, this.next?.y ?? this.safe.y) - fallDepth;
    if (lost) {
      this.damage(true);
      if (this.safe.platform.tip && this.hp < 5) this.say("Friendship Stick", this.safe.platform.tip);
      else if (
        this.hp < 5 &&
        this.abilityLevel >= 2 &&
        this.safe.platform.end - this.x < 1.2 &&
        !this.safe.platform.feature
      )
        this.say("Shadow Pounce", "Hold jump, jump again near the top, then dash.", 3.4);
      return;
    }
    if (this.x > arena + 0.5 && !this.fighting) {
      this.fighting = true;
      this.say("The Unhaired", "Shatter his shards, leap his sweep, strike when he reels.", 3);
    }
    this.follow(dt);
    if (this.strikeDelay > 0) {
      this.strikeDelay -= dt;
      if (this.strikeDelay <= 0) this.resolveHit("attack");
    }
    if (this.won) return;
    for (const f of this.foes) {
      if (f.hp > 0 && abs(this.x - f.x) < 13) this.enemy(f, dt);
    }
    if (this.fighting && !this.won) this.battle(dt);
    for (const p of this.shots) {
      p.life -= dt;
      const previous = p.x;
      p.x += dt * p.vx;
      p.y += dt * p.vy;
      if (p.terrain) {
        p.terrain = connectedGround(p.terrain, p.x);
        if (p.x < p.terrain.x || p.x > p.terrain.end) {
          p.life = 0;
          continue;
        }
        p.y = this.floor(p.terrain, p.x) + 0.31;
        // Each strip of broken turf settles in place after the crest passes.
        if (Math.floor(previous * 4) !== Math.floor(p.x * 4))
          this.disturbed.push({ x: p.x, y: p.y - 0.31, at: this.time, direction: sign(p.vx) });
      }
      if (!p.spent && abs(this.x - p.x) < 0.51 && this.y < p.y + 0.21 && this.y + 1.78 > p.y - 0.21) {
        this.damage(false, p.x - sign(p.vx), p.terrain ? 1.3 : 1);
        if (p.terrain) p.spent = true;
        else p.life = 0;
      }
    }
    this.shots = this.shots.filter((p) => p.life > 0);
  }
  private follow(dt: number) {
    const dog = this.dog;
    dog.recovery -= dt;
    const previous = dog.x;
    // Only hunt within the current clearing. Pits, overhead ledges and walls break pursuit.
    if (
      dog.rebuffed &&
      (dog.rebuffed.hp <= 0 ||
        dog.rebuffed.home !== this.ground ||
        (this.x - dog.rebuffed.x) * dog.rebuffed.face < 0)
    )
      dog.rebuffed = null;
    const hunt = this.ground && this.special <= 0 && this.dash <= 0 && !this.won;
    if (!hunt) {
      dog.prey = null;
      dog.pounce = 0;
    } else if (dog.pounce <= 0 && dog.recovery <= 0) {
      const candidates = this.foes.filter(
        (f) => f !== dog.rebuffed && f.hp > 0 && f.home === this.ground && abs(f.x - this.x) < 6.6,
      );
      candidates.sort((a, b) => abs(a.x - dog.x) - abs(b.x - dog.x));
      dog.prey =
        this.fighting && this.boss.exposed > 0 && abs(this.boss.x - this.x) < 6.6 ? this.boss : (candidates[0] ?? null);
    }
    if (dog.prey && dog.prey.hp <= 0) {
      dog.pounce = 0;
      dog.prey = null;
      dog.recovery = 0.53;
    }
    // Keep the planted position until the pair moves on or the dog finds prey again.
    // Returning to a fixed side here can send the dog running through the caster twice.
    if (
      this.special <= 0 &&
      this.braceX !== null &&
      (dog.prey || !this.ground || this.dash > 0 || abs(this.x - this.braceX) > 2.1)
    )
      this.braceX = null;
    const leap = this.special > 0 ? sin((this.special / castTime) * Math.PI) : 0;
    let x = this.x + this.face * (this.dash > 0 ? 1.2 : -1.37);
    let y = this.y;
    if (dog.prey) {
      const f = dog.prey;
      if (dog.pounce <= 0) {
        dog.face = sign(f.x - dog.x) || 1;
        if (abs(f.x - dog.x) < 2.85) dog.pounce = 0.48;
      }
      const sentinel = "kind" in f && f.kind === 2;
      const contact = sentinel ? (f.face === -dog.face ? 1.72 : 1.46) : 0.56;
      x = f.x - dog.face * (dog.pounce > 0 ? contact : Math.max(contact, 1.35));
      if (dog.pounce > 0) {
        const before = dog.pounce;
        dog.pounce -= dt;
        const arc = sin(Math.PI * clamp(1 - dog.pounce / 0.48, 0, 1));
        const launchHeight = this.ground ? this.floor(this.ground, dog.x) : this.y;
        y += arc * clamp(f.y - launchHeight - 0.76, 0.25, 2.34);
        if (before > 0.24 && dog.pounce <= 0.24) {
          this.resolveHit("bite");
          if (!dog.rebuffed) this.emit("bite", dog.x + dog.face * 0.52, dog.y + 0.77);
        }
        if (dog.rebuffed === f) x -= dog.face * ease(1 - dog.pounce / 0.24) * 0.88;
        if (dog.pounce <= 0) {
          dog.prey = null;
          dog.recovery = 1.42;
        }
      }
    } else {
      dog.face = this.face;
      if (this.special > 0 && this.howling) {
        x = this.x + this.face * 0.92;
        y += leap * 0.73;
      } else if (this.braceX !== null) {
        x = clamp(this.braceX, this.x - 2.1, this.x + 2.1);
        if (this.ground) x = clamp(x, this.ground.x + 0.34, this.ground.end - 0.34);
      } else if (this.boost > 0) {
        // A short gather under the boots, then the dog follows on a delayed arc.
        const u = 1 - this.boost / 0.46;
        const gather = 1 - ease((u - 0.23) / 0.77);
        x += this.face * 1.31 * gather;
        y -= 1.14 * (1 - ease(u)) + 0.31 * sin(Math.PI * u);
      } else if (!this.ground && this.double && this.dash <= 0 && !this.wall && !this.caught) {
        // Drop below the boots before moving in for a possible second jump.
        const gather = 1 - ease(abs(this.vy) / 6);
        x += this.face * 0.84 * gather;
        y -= 1.18 * (1 - ease(abs(this.vy) / 8));
      } else if (this.ground && this.dash <= 0) {
        if (
          !dog.rebuffed &&
          dog.recovery > 0 &&
          this.ground.foes.length &&
          (dog.x - this.x) * this.face > 0
        )
          x = this.x + this.face * 1.32;
        const p = this.ground;
        x = clamp(x, p.joined ? -Infinity : p.x + 0.37, p.ramp ? Infinity : p.end - 0.37);
        if (abs(x - this.x) < 0.72) x = clamp(this.x + this.face * 1.22, p.x + 0.37, p.end - 0.37);
      }
    }
    if (this.wall && !this.ground) x = this.x - this.wall * 0.86;
    const snap = (this.special > 0 && this.howling) || this.dash > 0 || this.boost > 0;
    const maxStep = dt * (snap ? 38 : this.braceX !== null ? 8 : dog.prey ? 13 : 16);
    dog.x += clamp((x - dog.x) * (1 - Math.exp(-dt * (snap ? 31 : 16))), -maxStep, maxStep);
    if (this.ground) y += this.floor(this.ground, dog.x) - this.y;
    dog.y += (y - dog.y) * (1 - Math.exp(-dt * 27));
    if (this.ground && !snap && dog.pounce <= 0 && abs(y - dog.y) < 0.22) dog.y = y;
    dog.speed = (dog.x - previous) / dt;
    if (!dog.prey && this.special <= 0 && abs(dog.speed) > 2.5) dog.face = sign(dog.speed);
  }
  private fire(p: Point, vx: number, vy: number, wave = false, terrain?: Ledge) {
    this.shots.push({ x: p.x, y: p.y, vx, vy, wave, terrain, life: 4 });
  }
  private enemy(f: Enemy, dt: number) {
    const dx = this.x - f.x,
      dist = abs(dx);
    if (!this.seen.has(f.kind) && dist < 8 && abs(f.y - this.y) < 4.5) {
      this.seen.add(f.kind);
      this.say("Friendship Stick", intros[f.kind]);
    }
    f.flash -= dt;
    f.block = Math.max(0, f.block - dt);
    f.stun -= dt;
    if (f.kx !== 0) {
      // Knockback slides the foe, then eases to a stop on its home ledge.
      f.x += f.kx * dt;
      f.kx *= Math.exp(-dt * 4);
      if (abs(f.kx) < 0.05) f.kx = 0;
      f.x = clamp(f.x, f.home.x - 0.3, f.home.end + 0.3);
    }
    const insect = f.kind === 0,
      squid = f.kind === 1,
      frog = f.kind === 3,
      moth = f.kind === 4;
    const previous = f.x;
    const left = f.home.x + 0.56,
      right = (f.home.ramp?.start ?? f.home.end) - 0.56;
    const floorOffset = hitCenter[f.kind];
    const base = () => this.floor(f.home, f.x) + floorOffset;
    if (f.stun > 0) {
      // Interrupted leaps settle onto the bank, flying enemies regain altitude.
      const target =
        base() + (squid ? 0.32 * sin(f.phase) - 0.08 * sin(2 * f.phase) : moth ? 0.16 * sin(f.phase) : 0);
      f.y += (target - f.y) * Math.min(1, (dt * 2) / (f.stun + dt));
      return;
    }
    f.phase += dt * (squid ? 4.8 : moth ? 5.4 : 3.8);
    f.timer -= dt;
    if (f.action === "idle") {
      if (insect) {
        f.x += dt * f.face * 1.22;
        if (f.x < left || f.x > right) f.face = f.x < left ? 1 : -1;
      } else if (moth || squid) {
        const hover = f.origin + sin(f.phase * 0.43) * (moth ? 1.39 : 0.71);
        f.x += (clamp(hover, left, right) - f.x) * (1 - Math.exp(-dt * 3));
        f.face = sign(dx) || f.face;
      }
      if (dist < [4.3, 8.5, 5.15, 5.8, 7.2][f.kind] && f.timer <= 0 && (!frog || this.ground === f.home)) {
        f.face = sign(dx) || f.face;
        f.action = "tell";
        f.timer = windup[f.kind];
        f.start = f.x;
        // Commit before takeoff. Sidestepping a marked dive must work.
        f.target = clamp(this.x + f.face * (moth ? 1.9 : 0.6), left, right);
      }
    } else if (f.action === "tell" && f.timer <= 0) {
      f.action = "strike";
      f.timer = strikeTime[f.kind];
      if (squid) {
        this.emit("spit", f.x, f.y);
        const angle = Math.atan2(this.y + 1 - f.y, dx);
        this.fire(f, 4.2 * Math.cos(angle), 4.2 * sin(angle));
      } else if (f.kind === 2) {
        this.emit("slam", f.x, this.floor(f.home, f.x));
        for (const side of [-1, 1])
          this.fire({ x: f.x, y: this.floor(f.home, f.x) + 0.31 }, side * 6.6, 0, true, f.home);
      } else if (frog || moth) this.emit("swoop", f.x, f.y);
    } else if (f.action === "strike") {
      const u = clamp(1 - f.timer / strikeTime[f.kind], 0, 1);
      if (insect) f.x = clamp(f.x + dt * f.face * 10, left, right);
      if (frog || moth) f.x = f.start + (f.target - f.start) * (frog ? u : ease(u));
      if (f.timer <= 0) {
        f.action = "idle";
        f.timer = [1.2, 1.9, 1.2, 1.37, 1.82][f.kind];
        if (frog) this.emit("land", f.x, base() - 0.42);
      }
    }
    const u = f.action === "strike" ? clamp(1 - f.timer / strikeTime[f.kind], 0, 1) : 0;
    f.stride += abs(f.x - previous) * 9.8;
    f.heading += (f.face - f.heading) * (1 - Math.exp(-dt * 13));
    f.y = base();
    if (squid) f.y += 0.32 * sin(f.phase) - 0.08 * sin(2 * f.phase);
    if (frog) f.y += 4 * u * (1 - u) * 2.33;
    if (moth) f.y += 0.16 * sin(f.phase) - 1.89 * sin(Math.PI * u) ** 2;
    if (abs(this.x - f.x) < 0.69 && abs(this.y + 0.84 - f.y) < 1.14) this.damage(false, f.x, f.kind === 2 ? 1.35 : 1);
  }
  private battle(dt: number) {
    const b = this.boss,
      fast = b.hp <= bossHP / 2;
    b.timer -= dt;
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
      b.y += ((waking ? 2.9 : 1.42 + 0.12 * sin(this.time * 2.3)) - b.y) * dt * (waking ? 5 : 4);
      if (b.exposed <= 0) this.regrow(b, fast);
    } else if (b.action === "hover") {
      b.y = 3 + 0.46 * sin(this.time * 3);
      b.x += (b.target - b.x) * dt * 4;
      if (b.timer <= 0) {
        b.cycle++;
        if (fast && b.cycle % 3 === 0) {
          b.action = "rise";
          b.target = this.x;
          b.timer = 1.05;
        } else if (b.cycle % 2 === 0) {
          b.action = "aim";
          b.timer = 0.82;
          b.target = b.x < arena + 9 ? end - 2 : arena + 2;
        } else {
          // Throw the shards nearest the girl: one at a time, two when enraged.
          const chest = { x: this.x, y: this.y + 0.9 },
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
          b.action = "rest";
          b.timer = fast ? 1.25 : 1.6;
        }
      }
    } else if (b.action === "aim") {
      b.y += (1.18 - b.y) * dt * 6;
      if (b.timer <= 0) b.action = "rush";
    } else if (b.action === "rush") {
      b.x += sign(b.target - b.x) * dt * (fast ? 19 : 13);
      if (abs(b.target - b.x) < 0.21) {
        b.action = "rest";
        b.timer = 1.8;
      }
    } else if (b.action === "rise") {
      b.y += (5.4 - b.y) * dt * 6;
      b.x += (b.target - b.x) * dt * 6;
      if (b.timer <= 0) b.action = "drop";
    } else if (b.action === "drop") {
      b.y -= dt * 21;
      if (b.y < 1.1) {
        this.emit("drop", b.x, 0.1);
        for (const side of [-1, 1]) this.fire({ x: b.x, y: 0.32 }, side * 8.6, 0, true);
        b.action = "rest";
        b.timer = 1.65;
      }
    } else {
      b.y += (1.57 - b.y) * dt * 5;
      if (b.timer <= 0) {
        b.action = "hover";
        b.timer = fast ? 1 : 1.55;
        b.target = arena + [4, 9, 14][b.cycle % 3];
      }
    }
    this.shards(b, dt, fast);
    b.calm -= dt;
    if (b.exposed <= 0 && b.calm <= 0 && hypot(b.x - this.x, b.y - this.y - 0.84) < 1.48) this.damage(false, b.x, 1.45);
  }
  private regrow(b: Simulation["boss"], fast: boolean) {
    b.exposed = 0;
    b.calm = 1.1;
    b.shards = ring(fast ? 10 : 8);
    b.action = "rest";
    b.timer = 1.3;
    this.emit("charge", b.x, b.y);
  }
  private shards(b: Simulation["boss"], dt: number, fast: boolean) {
    const spin = this.time * (fast ? 1.5 : 1.05);
    const chestY = this.y + 0.9;
    for (const p of b.shards) {
      if (p.state !== "fly") {
        p.grow = Math.min(1, p.grow + dt * 1.5);
        if (p.state === "wind") p.t += dt;
        const pull = p.state === "wind" ? ease(p.t / windTime) : 0;
        const r = ringRadius * (0.3 + 0.7 * ease(p.grow)) * (1 + 0.32 * pull);
        const a = p.slot + spin;
        p.x = b.x + r * Math.cos(a);
        // The ring skims the floor rather than sinking into it when he sits low.
        p.y = Math.max(0.55, b.y + 0.92 * r * sin(a));
        if (p.state === "wind" && p.t >= windTime) {
          const dx = this.x - p.x,
            dy = chestY - p.y,
            d = hypot(dx, dy) || 1,
            speed = fast ? 12.6 : 10.2;
          p.state = "fly";
          p.t = 0;
          p.vx = (dx / d) * speed;
          p.vy = (dy / d) * speed;
          this.emit("spit", p.x, p.y);
        }
      } else {
        p.t += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.t > 2.4 || p.y < 0.15 || p.x < arena - 1.5 || p.x > end + 1.5) {
          p.dead = true;
          if (p.y < 0.15) this.emit("break", p.x, 0.2);
          continue;
        }
      }
      // Touching a shard hurts, and spends it.
      // A freshly regrown ring only bites once his wake-up grace has passed.
      if (p.grow > 0.6 && this.immune <= 0 && (p.state === "fly" || b.calm <= 0) && hypot(p.x - this.x, p.y - chestY) < (p.state === "fly" ? 0.62 : 0.7)) {
        p.dead = true;
        this.emit("break", p.x, p.y);
        this.damage(false, p.state === "fly" ? p.x - p.vx : p.x, p.state === "fly" ? 1.2 : 1);
      }
    }
    b.shards = b.shards.filter((p) => !p.dead);
    // Once the last shard is gone he finishes his move, then reels.
    if (b.exposed <= 0 && b.shards.length === 0 && !this.won && (b.action === "hover" || b.action === "rest")) {
      b.exposed = fast ? 3.6 : 4.6;
      b.action = "daze";
      b.hurt = 0;
      this.emit("crack", b.x, b.y);
      if (!b.warned) {
        b.warned = true;
        this.say("Unguarded", "His shards are gone. Close in and strike!", 2.6);
      }
    }
  }
}
