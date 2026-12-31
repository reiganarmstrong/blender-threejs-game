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
  fallLine,
  end,
  hints,
  intros,
  names,
  powers,
  shrines,
  lasting,
  type Kind,
  type Ledge,
  type Boon,
  type RiddleKind,
} from "./level.ts";
import { Finale } from "./Finale.ts";
import { battle, bossHP, enragedAt, freshBoss, regrow, ringSize, sunk } from "./Boss.ts";
import { encounter, Story } from "./Story.ts";
import { Riddles } from "./Riddles.ts";
import { SetPieces } from "./SetPieces.ts";

export { bossHP, ringRadius, windTime } from "./Boss.ts";

export type Element = "Ember" | "Frost" | "Volt";
export type Item = Element | "Heart";
export const palette = { Ember: 0xff571b, Frost: 0x41deff, Volt: 0xffdb28, Heart: 0xff4779 };
export type Move = "jump" | "dash" | "attack" | "cleave" | "howl";
export type Effect =
  | Element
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
  | "heartwood"
  | "save"
  | "boost"
  | "break"
  | "drop"
  | "win"
  | "land"
  | "crack"
  | "spit"
  | "swoop"
  | "ignite"
  | "chill"
  | "zap"
  // Riddles and their gifts.
  | `note${0 | 1 | 2 | 3 | 4 | 5}`
  | "discord"
  | "solve"
  | "turn"
  | "melt"
  | "boil"
  | "fade"
  | "snip"
  | "press"
  | "release"
  | "petals"
  | "regrow"
  | "wing"
  | "vine"
  | "gust"
  | "whale"
  | "tide"
  // Bald Boy's entrance, and his powers.
  | "arrive"
  | "eyes"
  | "assemble"
  | `wake${Power}`
  | "reveal"
  | "attune"
  | "cast"
  | "icicle"
  | "sink"
  | "stain"
  | "erupt"
  | "shroud"
  // The last showdown, in order.
  | "falter"
  | "inhale"
  | "mane"
  | "knock"
  | "growl"
  | "gift"
  | "radiance"
  | "ready"
  | "loom"
  | "sweep"
  | "stir"
  | "thorns"
  | "orb"
  | "hurl"
  | "splash"
  | "parry"
  | "burst"
  | "blossom"
  | "rescue"
  | "clash"
  | "push"
  | "gather"
  | "leap"
  | "sever"
  | "moths"
  | "plop"
  | "sniff"
  | "lick"
  | "sprout"
  | "beam"
  // The story, and the voices in it.
  | "sayGirl"
  | "saySpirit"
  | "sayBald"
  | "sayBoy"
  | "toss"
  | "ferns"
  | "sneeze"
  | "yelp"
  | "tug"
  | "fold"
  | "wag"
  | "stretch"
  | "shove"
  | "hm"
  | "plant"
  | "prick"
  | "crumple"
  | "spark"
  | "stamp"
  | "pluck"
  | "warm"
  | "slide"
  | "pond"
  | "scrape"
  | "laugh"
  | "pat"
  | "yank"
  | "sail"
  | "grumble"
  | "lock"
  | "sob"
  | "peek"
  | "whole"
  | "whine"
  | "bolt"
  | "chew"
  | "skid"
  | "sigh"
  | "call"
  | "cheer";
interface Point {
  x: number;
  y: number;
}
// What each kind of creature is made of, deals and drops.
export const affinity: Record<Kind, Element | null> = { 0: "Ember", 1: "Frost", 2: null, 3: null, 4: "Volt" };
// Only Bald Boy wields the dark.
export type Power = Element | "Dark";
const cues = { Ember: "ignite", Frost: "chill", Volt: "zap", Dark: "shroud" } as const;
// Fire left on the ground, or a marked lightning strike. It bites from `at` until `until`.
export interface Hazard extends Point {
  element: "Ember" | "Volt";
  born: number;
  at: number;
  until: number;
  struck?: boolean;
}
interface Shot extends Point {
  element?: Element | null;
  vx: number;
  vy: number;
  wave: boolean;
  terrain?: Ledge;
  spent?: boolean;
  life: number;
}
interface Combatant extends Point {
  hp: number;
  frozenUntil: number;
  burnTicks: number;
  nextBurn: number;
  shockAt: number;
}
const status = () => ({ frozenUntil: 0, burnTicks: 0, nextBurn: 0, shockAt: 0 });
export interface Enemy extends Combatant {
  origin: number;
  start: number;
  target: number;
  stride: number;
  heading: number;
  phase: number;
  kind: Kind;
  home: Ledge;
  max: number;
  face: number;
  timer: number;
  stun: number;
  kx: number;
  flash: number;
  action: "idle" | "tell" | "strike";
  block: number;
  exposed: number;
  shell: boolean;
  waitForCounter: boolean;
}
// Stunning the moth drops its storm cage, so a Howl opens it for a follow-up.
export const guardClosed = (f: Enemy) =>
  (f.kind === 4 && f.action !== "strike" && f.stun <= 0) || (f.kind === 3 && f.exposed <= 0);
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
// A burn flares three times and the last flare costs a heart. A shock calls one bolt down.
// Both leave time to shake them off with a dash. Every button press chips at the ice.
export const burnBeat = 0.5;
export const shockDelay = 0.95;
export const iceTime = 1.15;
// The dark closes in to a pool of light around her. It costs no heart, only sight.
export const shroudTime = 3;
export const landingGrace = 0.25;
const iceChip = 0.17;
// How far she can go before a waiting hound follows.
export const leash = 18;
export const aegisTime = 12;
export const boltWarning = 0.72;
export const waveFade = 0.14;
export const shotFade = 0.3;
export const centerTime = 0.105;
export interface Shard extends Point {
  slot: number;
  state: "orbit" | "wind" | "fly";
  vx: number;
  vy: number;
  t: number;
  grow: number;
  dead?: boolean;
}
function enemies(checkpoint: number): Enemy[] {
  return course.flatMap((home) =>
    home.foes.map((kind, i) => {
      const max = [5, 7, 7, 4, 6][kind];
      const x = home.x + (((home.ramp?.start ?? home.end) - home.x) * (i + 1)) / (home.foes.length + 1);
      return {
        ...status(),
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
        shell: kind === 0 && home.zone === 0,
        waitForCounter: kind === 3 && home.zone === 0,
        exposed: 0,
      };
    }),
  );
}
// What she keeps between runs from one shrine: her lasting boons and the riddles they came from.
export interface Kept {
  boons: Boon[];
  solved: RiddleKind[];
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
    // Where a howl asked him to sit and wait.
    stay: null as { x: number; home: Ledge } | null,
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
  // Anything that renews the second jump renews the winged one with it.
  private second = true;
  private third = true;
  get double() {
    return this.second;
  }
  set double(ready: boolean) {
    this.second = ready;
    if (ready) this.third = true;
  }
  // The second jump is the hound's push, so it is only there while he is.
  get pup() {
    return this.second && !this.dog.stay;
  }
  airDash = true;
  coyote = 0.1;
  buffer = 0;
  swing = 0;
  combo = 0;
  chain = 0;
  special = 0;
  howling = false;
  wave:
    | (Point & { element: Element | null; age: number; ground: Ledge | null; face: number; distance: number; hit: Set<Point> })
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
    const p = this.safe.platform;
    // Mid-voyage there is nothing ahead but sky.
    return p === this.pieces.whale && this.pieces.voyage === "sailing" ? p : nextLedge(p);
  }
  private solids(priorX: number) {
    const width = 0.36;
    for (const p of terrain) {
      // Thin branches and spring pads remain passable from below.
      if (p.feature || this.x <= p.x || this.x >= p.end) continue;
      if (priorX > p.x && priorX < p.end) continue;
      const top = this.floor(p);
      if (this.y >= top) continue;
      // Finish a small step through normal landing logic. Rising jumps must clear the lip.
      if (this.y >= top - 0.3) {
        if (this.vy <= 0) return p;
        // Keep upward momentum along the face without pushing her back mid-jump.
        this.x = priorX <= p.x ? p.x : p.end;
        return;
      }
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
  hazards: Hazard[] = [];
  ailment = { ...status(), shroudUntil: 0 };
  // How far the dark has closed in on her, 0 to 1.
  get shroud() {
    const left = this.ailment.shroudUntil - this.time;
    return left <= 0 ? 0 : Math.min(1, left / 0.5, (shroudTime - left) / 0.35);
  }
  get iced() {
    return this.ailment.frozenUntil > this.time;
  }
  // The latest elemental dash. Its wake outlives the movement on screen.
  streak: { element: Element; air: boolean; foot: number; left: boolean; at: number; end: number; face: number; from: Point; to: Point; hit: Set<Point>; paid: boolean } | null =
    null;
  disturbed: (Point & { at: number; direction: number })[] = [];
  boss = freshBoss();
  finale = new Finale(this);
  fighting = false;
  private met = false; // She has watched him arrive.
  won = false;
  private wonAt = 0;
  // Seconds since the last blow.
  get dawn() {
    return this.won ? this.time - this.wonAt : 0;
  }
  seen = new Set<Kind>();
  private strikeDelay = 0;
  private move: Move | null = null;
  private queuedHit = 0;
  private queuedDash = false;
  private deathTime = 0;
  drops: (Point & { item: Item; born?: number })[] = [];
  private infusion: Element | null = null;
  previousElement: Element | null = null;
  changedAt = -1;
  get element() { return this.infusion; }
  set element(value: Element | null) {
    if (this.infusion === value) return;
    this.previousElement = this.infusion;
    this.infusion = value;
    this.changedAt = this.time;
  }
  impacts: (Point & {
    at: number; element: Element | null; amount: number; target: Enemy | Simulation["boss"]; secondary: boolean;
  })[] = [];
  pulses: (Point & { at: number; element: Element; howl: boolean })[] = [];
  charges = 0;
  storm = false;
  sun = false;
  // Boons from riddles. They stay with her for the whole journey.
  heartwood = false; // A sixth heart.
  aegis = false; // A leaf shield that absorbs one hit, then regrows.
  wings = false; // A third jump.
  // The last hit the petals took, and the last time the wings opened.
  aegisAt = -99;
  wingAt = -99;
  boostAt = -99;
  // How much of the shield has grown back.
  get petals() {
    return this.aegis ? clamp((this.time - this.aegisAt) / aegisTime, 0, 1) : 0;
  }
  private budding = false;
  // True if the petals took a blow meant for her.
  private absorb(element: Power | null = null) {
    if (this.petals < 1) return false;
    this.aegisAt = this.time;
    this.budding = true;
    this.immune = Math.max(this.immune, 1);
    this.emit("petals", this.x, this.y + 0.9);
    if (element) this.emit(cues[element], this.x, this.y + 0.9);
    return true;
  }
  // How worn out she is: 0 when well, 1 on two hearts, 2 on the last one. A golden heart counts.
  get weary() {
    if (this.won || this.finale.peaceful) return 0;
    return clamp(3 - this.hp - +this.ward, 0, 2);
  }
  get fullHp() {
    return this.heartwood ? 6 : 5;
  }
  // She can carry one golden heart. Another heals her instead. Returns what it did.
  gild() {
    if (!this.ward) {
      this.ward = true;
      this.hp = Math.min(this.fullHp, this.hp + 1);
      return "It will take the next hit for you.";
    }
    const whole = this.hp === this.fullHp;
    this.hp = this.fullHp;
    return whole ? "You carry one already, and every heart is whole." : "You carry one already, so this one mends every heart.";
  }
  get kept(): Kept {
    const held = { shield: this.aegis, storm: this.storm, wings: this.wings, sun: this.sun, heartwood: this.heartwood, heart: false };
    return {
      boons: lasting.filter((boon) => held[boon]),
      solved: this.riddles.all.filter((r) => r.solved && r.boon !== "heart").map((r) => r.kind),
    };
  }
  // Every petal is back on the shield.
  private whole() {
    this.budding = false;
    this.aegisAt = this.time - aegisTime;
  }
  bless(boon: Boon) {
    if (boon === "heart") return this.gild();
    if (boon === "heartwood") {
      this.heartwood = true;
      this.hp = this.fullHp;
    } else if (boon === "shield") {
      this.aegis = this.budding = true;
      this.aegisAt = this.time + 0.8 - aegisTime;
    } else this[boon] = true;
  }
  infuse(element: Element, x: number, y: number) {
    this.element = element;
    this.charges = 5;
    this.pulses.push({ x: this.x, y: this.y + 0.9, at: this.time, element, howl: false });
    this.emit(element, x, y);
  }
  readonly riddles = new Riddles(this);
  readonly pieces = new SetPieces(this);
  readonly story = new Story(this);
  private collect() {
    this.drops = this.drops.filter(d => {
      if (d.born !== undefined && this.time - d.born < 0.32) return true;
      if (hypot(this.x - d.x, this.y + 0.85 - d.y) > 1.65) return true;
      if (d.item === "Heart") {
        if (this.hp >= this.fullHp) return true;
        this.hp++;
      } else {
        this.infuse(d.item, d.x, d.y);
        return false;
      }
      this.emit("catch", d.x, d.y);
      return false;
    });
  }
  emit: (fx: Effect, x: number, y: number) => void = () => {};
  readonly abilityLevel = powers.length;
  constructor(start = 0, kept?: Kept) {
    this.save = start;
    this.foes = enemies(start);
    if (kept) {
      // Start the clock late, so what she did last time is already in the past.
      this.time = 10;
      for (const boon of kept.boons) this.bless(boon);
      this.whole();
      this.riddles.recall(kept);
    }
    this.hp = this.fullHp;
    this.place(shrines[start], spawnX(shrines[start]));
    this.zone = shrines[start].zone;
    for (const p of course) if (p.x < shrines[start].x) for (const kind of p.foes) this.seen.add(kind);
  }
  get activeGate() {
    return this.foes.find((f) => f.hp > 0 && f.home.gate && this.x >= f.home.x && this.x <= f.home.end)
      ?.home;
  }
  say(title: string, line: string, duration = 4.5) {
    // Nothing talks over her last words.
    if (this.won) return;
    this.title = title;
    this.line = line;
    this.messageTime = duration;
  }
  private place(p: Ledge, x: number) {
    this.wingAt = -99;
    this.landing = 0;
    this.thrown = false;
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
    this.streak = null;
    this.queuedDash = false;
    this.ailment = { ...status(), shroudUntil: 0 };
    this.disturbed = [];
    this.wall = this.kick = this.flight = 0;
    this.rebound = false;
    this.refuge = { x, platform: p };
    this.y = this.safe.y = this.floor(p);
    this.braceX = null;
    // Told to wait, he waits through her fall.
    const stay = this.dog.stay && abs(this.dog.stay.x - x) <= leash ? this.dog.stay : null;
    this.dog = companion(x, this.y);
    this.dog.x = Math.max(p.x + 0.34, this.dog.x);
    this.dog.y = this.floor(p, this.dog.x);
    if (stay) Object.assign(this.dog, { stay, x: stay.x, y: this.floor(stay.home, stay.x) });
    this.face = 1;
    this.airDash = true;
    this.double = true;
    this.pieces.placed(p);
  }
  // Thorns sting without throwing her far, and leave her every way back.
  prick(from: number) {
    this.damage(false, from, 0.5);
    this.double = this.airDash = true;
    this.dashCD = 0;
  }
  scorch() {
    this.damage(true);
  }
  stagger = 0;
  private knockedAt = -10;
  private thrown = false; // Knocked off her feet, with nothing to hold since.
  damage(fall = false, from?: number, power = 1, element: Power | null = null) {
    if (this.won || this.finale.peaceful || (!fall && this.immune > 0)) return;
    // A fall caused by a knockback just returns the player to safety.
    if (fall && (this.thrown || this.time - this.knockedAt < 1.3) && this.hp > 0) {
      this.place(this.refuge.platform, this.refuge.x);
      this.immune = Math.max(this.immune, 0.8);
      return;
    }
    if (!fall && this.absorb(element)) return;
    if (!fall) {
      // Every hit has weight: the girl is thrown away from its source. Ice drops her where she stands.
      if (element === "Frost") power *= 0.5;
      const away = sign(this.x - (from ?? this.x - this.face)) || -this.face;
      this.vx = away * 8.6 * power;
      this.vy = Math.max(this.vy, 6.4 * power);
      this.ground = null;
      this.coyote = this.dash = this.kick = this.flight = this.buffer = 0;
      this.caught = this.pieces.hanging = null;
      this.stagger = 0.3 + 0.08 * power;
      this.knockedAt = this.time;
      this.thrown = true;
    }
    this.immune = 1.4;
    if (this.loseHeart()) return;
    if (fall) this.place(this.refuge.platform, this.refuge.x);
    else if (element) this.suffer(element);
  }
  // Returns true if that was the last one.
  private loseHeart() {
    this.emit("hurt", this.x, this.y + 1);
    if (this.ward) this.ward = false;
    else this.hp--;
    if (this.hp > 0) return false;
    if (this.finale.act) {
      this.finale.rescue();
      return false;
    }
    this.hp = this.fullHp;
    this.fighting = false;
    this.boss = freshBoss();
    this.shots = [];
    this.hazards = [];
    this.foes = enemies(this.save);
    this.drops = [];
    this.impacts = [];
    this.pulses = [];
    this.element = null;
    this.charges = 0;
    this.whole();
    this.dog.stay = null;
    this.riddles.reset();
    this.pieces.reset();
    this.blooms.clear();
    const p = shrines[this.save];
    this.place(p, spawnX(p));
    this.dashCD = this.cleaveCD = this.howlCD = 0;
    this.deathTime = 0.45;
    this.story.woke();
    this.say("Shrine", "Every heart is whole again.", 2.4);
    return true;
  }
  // Creatures inflict the same secondary effects the player borrows from them.
  private suffer(element: Power) {
    const a = this.ailment;
    this.emit(cues[element], this.x, this.y + 0.9);
    // Whatever she was doing when it landed, the escape is ready.
    this.airDash = true;
    this.dashCD = 0;
    if (element === "Ember") {
      a.burnTicks = 3;
      a.nextBurn = this.time + burnBeat;
      this.say("Burning", "Shift smothers the flames before they cost another heart.", 1.6);
    } else if (element === "Volt") {
      a.shockAt = this.time + shockDelay;
      this.say("Charged", "Lightning is coming. Shift slips out from under it.", 1.4);
    } else if (element === "Dark") {
      a.shroudUntil = this.time + shroudTime;
      this.say("Shrouded", "The dark clings. Shift tears free of it.", 1.6);
    } else {
      a.frozenUntil = this.time + iceTime;
      this.immune = iceTime + 0.55;
      this.swing = this.special = this.strikeDelay = this.queuedHit = 0;
      this.move = null;
      this.say("Frozen", "Tap any move to crack the ice.", 1.4);
    }
  }
  private tickAilment() {
    const a = this.ailment;
    let burnt = false;
    // The last lick waits out the mercy of any other hit.
    if (a.burnTicks && this.time >= a.nextBurn && (a.burnTicks > 1 || this.immune <= 0)) {
      a.nextBurn += burnBeat;
      burnt = --a.burnTicks === 0;
      if (!burnt) this.emit("ignite", this.x, this.y + 0.9);
    }
    const struck = a.shockAt > 0 && this.time >= a.shockAt;
    if (struck) {
      a.shockAt = 0;
      this.hazards.push({ x: this.x, y: this.y, element: "Volt", born: this.time, at: this.time, until: this.time + 0.2, struck: true });
      this.emit("zap", this.x, this.y + 0.9);
    }
    if (burnt || struck) {
      if (this.absorb()) return false;
      this.immune = Math.max(this.immune, 0.7);
      return this.loseHeart();
    }
    return false;
  }
  private endanger() {
    for (const h of this.hazards) {
      if (this.time < h.at || this.time > h.until) continue;
      if (h.element === "Volt" && !h.struck) {
        h.struck = true;
        this.emit("zap", h.x, h.y + 0.5);
      }
      const volt = h.element === "Volt";
      if (abs(this.x - h.x) < (volt ? 0.62 : 0.4) && this.y < h.y + (volt ? 6 : 0.55) && this.y > h.y - 0.7)
        this.damage(false, h.x, 0.75, h.element);
    }
    this.hazards = this.hazards.filter((h) => this.time <= h.until);
  }
  // Sweep the space the dash just crossed so a fast frame cannot skip a foe.
  private carry(priorX: number, dt: number) {
    const k = this.streak;
    if (!k || k.end >= 0) return;
    k.to = { x: this.x, y: this.y };
    if (!this.ground) k.left = true;
    else if (!k.left) k.foot = abs(this.x - k.from.x);
    const from = Math.min(priorX, this.x) - 0.72,
      to = Math.max(priorX, this.x) + 0.72;
    const b = this.boss;
    const targets: (Enemy | Simulation["boss"])[] = this.foes.filter((f) => f.hp > 0);
    if (this.fighting && !this.finale.act && !sunk(b)) targets.push(b);
    for (const f of targets) {
      // The wake towers over her, so it catches whatever hovers low above the path.
      const above = f.y - this.y - 0.9;
      if (k.hit.has(f) || f.x < from || f.x > to || above > 2.4 || above < ("kind" in f ? -1.4 : -2.1)) continue;
      k.hit.add(f);
      if (f === b && b.exposed <= 0 && b.shards.length) {
        this.blocked(b);
        b.grin = 0.5;
        this.emit("block", this.x, this.y + 0.9);
        this.say("Shard crown", "Break or dodge every shard, then strike him.", 3);
        continue;
      }
      this.afflict(f, k.element);
      if ("kind" in f) {
        f.flash = 0.14;
        f.waitForCounter = false;
        if (k.element === "Frost") {
          f.action = "idle";
          f.timer = 0.6;
        }
      }
      this.impacts.push({ x: f.x, y: f.y, at: this.time, amount: 0, element: k.element, target: f, secondary: false });
      this.emit(cues[k.element], f.x, f.y);
      // One charge pays for the whole dash, however many foes it crosses.
      if (!k.paid) {
        k.paid = true;
        if (--this.charges <= 0) this.element = null;
      }
    }
    if (this.dash - dt <= 0) k.end = this.time;
  }
  private afflict(target: Enemy | Simulation["boss"], element: Element) {
    if (element === "Frost") {
      target.frozenUntil = this.time + 1.65;
      if ("stun" in target) target.stun = Math.max(target.stun, 1.65);
      else if (target.exposed > 0) target.exposed += 0.2;
    } else if (element === "Ember") {
      if (!target.burnTicks) target.nextBurn = this.time + 0.45;
      target.burnTicks = 3;
    } else if (!target.shockAt) target.shockAt = this.time + 0.28;
  }
  press(action: Move) {
    if (this.story.watching) {
      // Jump is a tap or a hold, and that is told apart when it comes up again.
      if (action === "jump") this.story.arm();
      else this.story.tap();
      return;
    }
    if (this.won) return;
    if (this.finale.act === "clash") {
      if (action !== "jump" && action !== "dash") this.finale.strain();
      return;
    }
    if (this.iced) {
      this.ailment.frozenUntil -= iceChip;
      this.emit("chill", this.x, this.y + 0.9);
      return;
    }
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
  // Bites share the infusion without silently spending the player's charges.
  private hit(target: Enemy | Simulation["boss"], base: number, bite: boolean, tick?: Element) {
    const element = tick ?? this.element;
    if (!tick && !bite && this.storm) {
      this.cleaveCD -= 0.6;
      this.howlCD -= 0.6;
    }
    if (!tick && element) {
      base += element === "Ember" ? 2 : 1;
      this.afflict(target, element);
      if (!bite && --this.charges === 0) this.element = null;
    }
    const before = target.hp;
    target.hp = Math.max(0, before - base);
    this.impacts.push({ x: target.x, y: target.y, at: this.time, amount: before - target.hp,
      element, target, secondary: !!tick });
    if ("kind" in target) {
      const f = target;
      f.flash = 0.14;
      this.emit(f.hp <= 0 ? "break" : "hit", f.kind === 2 && f.hp > 0 ? f.x - f.face * 0.73 : f.x, f.y);
      if (f.hp <= 0) {
        const own = affinity[f.kind];
        if (own) this.emit(cues[own], f.x, f.y);
        const x = clamp(f.x, f.home.x + 1, f.home.end - 1);
        this.drops.push({ x, y: this.floor(f.home, x) + 0.85,
          born: this.time, item: affinity[f.kind] ?? "Heart" });
      }
    } else {
      const b = target;
      const wasFast = before <= bossHP / 2;
      b.hurt = 0.75;
      if (!wasFast && enragedAt(b) && b.hp > 0) {
        regrow(this, b, true);
        this.say("Dome Drop", "Watch the floor. Jump the shockwave!", 3);
      }
      b.flash = 0.15;
      this.emit("hit", b.x, b.y);
      if (b.hp <= 0) {
        this.finale.begin();
      }
    }
  }
  // Whatever is under way finishes by itself. Nothing new begins, and nothing lingers to hurt.
  hush() {
    this.immune = this.buffer = this.queuedHit = this.stagger = 0;
    Object.assign(this.ailment, status(), { shroudUntil: 0 });
    this.move = null;
    this.queuedDash = false;
    this.dog.stay = null;
    // Borrowed power gives way to her own light.
    this.element = null;
    this.charges = 0;
    this.hazards = [];
    for (const p of this.shots) p.life = Math.min(p.life, shotFade);
  }
  // Set the pair down, on the arena floor unless told otherwise.
  enter(x: number, ledge = this.platform) {
    this.place(ledge, x);
  }
  readonly platform = terrain.find((p) => p.x === arena)!;
  win() {
    this.messageTime = 0;
    this.won = true;
    this.wonAt = this.time;
    this.hush();
    this.emit("win", this.boss.x, this.boss.y);
    this.story.begin("credits");
  }
  private tickStatus(target: Enemy | Simulation["boss"]) {
    if (target.hp <= 0) return;
    if (!("kind" in target) && target.exposed <= 0 && target.shards.length) {
      target.burnTicks = target.shockAt = target.frozenUntil = 0;
      return;
    }
    if (target.burnTicks && this.time >= target.nextBurn) {
      target.burnTicks--;
      target.nextBurn += 0.45;
      this.hit(target, 1, false, "Ember");
    }
    if (target.hp > 0 && target.shockAt && this.time >= target.shockAt) {
      target.shockAt = 0;
      this.hit(target, 2, false, "Volt");
    }
  }
  private blocked(target: Enemy | Simulation["boss"]) {
    if (!this.impacts.some(i => i.target === target && !i.amount && !i.element && this.time - i.at < 0.38))
      this.impacts.push({ x: target.x, y: target.y, at: this.time, amount: 0, element: null, target, secondary: false });
  }
  private resolveHit(type: Move | "bite") {
    if (this.finale.peaceful || this.won) return;
    const howl = type === "howl",
      basic = type === "attack";
    const bite = type === "bite";
    const damage = bite ? 1 : (basic ? (this.combo === 3 ? 3 : 1) : howl ? 4 : 6) + Number(this.sun);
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
        else this.blocked(f);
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
      if (basic) f.shell = false;
      const guarded = (f.shell && (!bite || f.hp <= 1)) ||
        (f.kind === 1 && type !== "cleave" && !(basic && !this.ground)) ||
        (guardClosed(f) && !(f.kind === 4 && howl));
      if (guarded) {
        if (!bite) {
          this.blocked(f);
          f.block = 0.24;
          this.emit("block", f.x, f.y);
          this.say("Guarded", intros[f.kind], 2.5);
        }
        continue;
      }
      f.waitForCounter = false;
      this.hit(f, damage, bite);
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
    if (!bite) this.riddles.strike(type, hits);
    const b = this.boss;
    if (!this.fighting) return;
    const { finale } = this;
    if (finale.act) {
      if (!bite && finale.orb) finale.strike(basic ? finale.within(finale.orb) : hits(finale.orb, 0.8), basic);
      return;
    }
    if (sunk(b)) return;
    // Any attack can shatter the shards it reaches, orbiting or in flight.
    const reached = b.shards.filter((p) => p.grow >= 0.6 && hits(p, 0.34));
    // One howl takes the nearest half of the ring, and a second finishes it.
    if (howl) reached.sort((p, q) => hypot(p.x - this.x, p.y - this.y) - hypot(q.x - this.x, q.y - this.y)).splice(ringSize(b) / 2);
    for (const p of reached) {
      p.dead = true;
      b.wince = 0.4;
      this.emit("break", p.x, p.y);
    }
    b.shards = b.shards.filter((p) => !p.dead);
    if (hits(b, 1.12)) {
      if (b.exposed <= 0 && b.shards.length > 0) {
        // While any shard circles him, blows glance off.
        if (!bite) this.blocked(b);
        b.grin = 0.5;
        this.emit("block", b.x - this.face * 0.9, b.y);
        if (!bite && (this.title !== "Shard crown" || this.messageTime <= 0))
          this.say("Shard crown", "Break or dodge every shard, then strike him.", 3);
        return;
      }
      this.hit(b, damage, bite);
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
        if (this.element) this.pulses.push({ x: this.x, y: this.y + 0.88, at: this.time, element: this.element, howl: true });
        this.emit("howl", this.x, this.y + 0.88);
        this.resolveHit("howl");
      } else {
        this.wave = {
          element: this.element,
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
    this.time += dt;
    if (this.story.update(dt, held) || this.won) return;
    const { finale } = this;
    if (finale.act) {
      finale.update(dt, held);
      if (this.won) return;
      if (finale.scene) held = true;
    }
    while (this.impacts.length && this.time - this.impacts[0].at > 1) this.impacts.shift();
    while (this.pulses.length && this.time - this.pulses[0].at > 0.8) this.pulses.shift();
    for (const f of this.foes) if (f.burnTicks || f.shockAt) this.tickStatus(f);
    if (this.fighting) this.tickStatus(this.boss);
    while (this.disturbed.length && this.disturbed[0].at < this.time - 0.58) this.disturbed.shift();
    if (this.deathTime > 0) {
      this.deathTime -= dt;
      return;
    }
    if (finale.aloft) return;
    dir = finale.steer(dir);
    const priorY = this.y,
      priorX = this.x;
    this.landing = Math.max(0, this.landing - dt);
    if (this.ground && this.collapsed(this.ground)) this.emit("crack", this.x, this.y);
    this.pieces.advance(dt);
    this.ride();
    this.kick = Math.max(0, this.kick - dt);
    for (const [p, until] of this.crumble) if (this.time > until + branchReturn && !this.pieces.burnt.has(p)) this.crumble.delete(p);
    this.flight -= dt;
    if (this.tickAilment()) return;
    if (this.iced) {
      dir = 0;
      held = false;
      this.buffer = 0;
    }
    this.advanceSpell(dt);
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
        this.double = true;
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
    if (this.pieces.hang(dt, dir, this.buffer > 0, this.move === "dash")) {
      this.buffer -= dt;
      this.move = null;
      this.queuedHit = 0;
      const follow = 1 - Math.exp(-dt * 13);
      this.dog.x += (this.x - this.face * 0.98 - this.dog.x) * follow;
      this.dog.y += (this.y - 0.16 - this.dog.y) * follow;
      this.dog.speed *= 1 - follow;
      this.others(dt, held);
      return;
    }
    if (this.ground) {
      if (this.aloft && this.stood !== this.ground) this.arrived = this.time;
      this.stood = this.ground;
      this.aloft = false;
      this.coyote = 0.105;
      this.double = true;
      this.airDash = true;
    } else {
      this.coyote -= dt;
      this.aloft = true;
    }
    if (dir && this.kick <= 0 && this.dash <= 0 && this.swing <= 0 && this.special <= 0 && this.stagger <= 0)
      this.face = dir;
    if (this.stagger > 0) {
      // Hold an early dash until she finds her feet. It is the answer to burning and shock.
      if (this.move === "dash") this.queuedDash = true;
      this.move = null;
      this.queuedHit = 0;
    }
    else if (this.queuedDash) {
      this.queuedDash = false;
      this.move ??= "dash";
    }
    if (this.move === "dash" && this.dashCD <= 0 && this.airDash) {
      this.flight = 0;
      this.dash = 0.175;
      this.immune = Math.max(0.27, this.immune);
      this.dashCD = 0.52;
      this.airDash = false;
      this.vy = 0;
      this.emit("dash", this.x, this.y + 0.7);
      this.ailment.burnTicks = this.ailment.shockAt = this.ailment.shroudUntil = 0;
      if (this.element) {
        const at = { x: this.x, y: this.y };
        this.streak = { element: this.element, air: !this.ground, foot: 0, left: !this.ground, at: this.time, end: -1, face: this.face, from: at, to: at, hit: new Set(), paid: false };
        this.emit(cues[this.element], this.x, this.y + 0.7);
      }
    }
    if (this.special <= 0) {
      if (this.move === "cleave" && this.cleaveCD <= 0) this.attack("cleave");
      else if (this.move === "howl" && this.howlCD <= 0) this.attack("howl");
      else if (this.queuedHit > 0 && this.swing <= 0) this.attack("attack");
    }
    this.move = null;
    this.queuedHit -= dt;
    if (
      this.buffer > 0 &&
      this.stagger <= 0 &&
      (!this.wall || this.ground) &&
      this.dash <= 0 &&
      (this.coyote > 0 || this.pup || (this.wings && this.third))
    ) {
      this.flight = 0;
      const second = this.coyote <= 0;
      const winged = second && !this.pup;
      if (winged) {
        this.third = false;
        this.wingAt = this.time;
      } else if (second) {
        this.boostAt = this.time;
        this.double = false;
        this.boost = 0.46;
      }
      this.emit(winged ? "wing" : second ? "boost" : "jump", this.x, this.y);
      this.vy = 10.9;
      this.coyote = this.buffer = 0;
      this.ground = null;
    }
    this.buffer -= dt;

    if (this.kick > 0) this.vx = this.face * 7.95;
    else {
      if (dir * this.vx < 0) this.flight = 0;
      if (this.stagger > 0) this.vx *= Math.exp(-dt * 2.2);
      else if (this.flight <= 0) this.vx += clamp(dir * 5.3 - this.vx, -dt * this.pieces.drag(dir), dt * this.pieces.drag(dir));
    }
    this.x += dt * (this.dash > 0 ? this.face * 21 : this.vx);
    finale.shoal(dt);
    this.climb(dt, dir);
    const gate = this.activeGate;
    if (gate && this.x > gate.end - 0.83) {
      const guard = this.foes.find(f => f.home === gate && f.hp > 0);
      if (guard && (this.messageTime <= 0 || this.title === "Sealed path")) this.say("Sealed path", intros[guard.kind], 3);
    }
    this.x = clamp(
      this.x,
      this.fighting ? arena + 0.4 : shrines[0].x + 0.18,
      gate ? gate.end - 0.7 : end - 0.45,
    );
    if (this.dash <= 0 && !this.pieces.blow(dt, dir))
      this.vy -=
        dt * (this.vy > 0 && !held && !this.rebound && this.kick <= 0 && this.flight <= 0 ? 55 : 26);
    const support = this.ground;
    this.y += dt * this.vy;
    const stepUp = this.solids(priorX);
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
      this.thrown = false;
      if (this.streak && this.streak.end < 0) this.streak.end = this.time;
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
    if (this.pieces.grab()) {
      this.thrown = false;
      if (this.streak && this.streak.end < 0) this.streak.end = this.time;
      this.boost = this.dash = this.swing = this.strikeDelay = this.buffer = this.flight = this.kick = 0;
      this.dog.pounce = 0;
      this.dog.prey = null;
      return;
    }
    for (const p of [...this.pieces.decks, ...terrain]) {
      if (this.x < p.x - (p.joined ? 0 : 0.12) || this.x > p.end + (p.ramp ? 0 : 0.12)) continue;
      const top = this.floor(p);
      const deck = p.feature === "pad" || p.feature === "whale";
      const was = deck ? this.pieces.before(p, priorX) : altitude(p, this.time - dt) + relief(p, priorX);
      const walking =
        stepUp === p ||
        support === p ||
        (support?.ramp && support.end === p.x) ||
        (p.ramp && p.end === support?.x);
      if (
        this.vy > 0 ||
        (!walking && (priorY + 1e-7 < was || this.y > top)) ||
        this.collapsed(p)
      )
        continue;
      this.y = top;
      this.rebound = this.thrown = false;
      this.kick = this.flight = 0;
      this.released = null;
      if (p.feature === "spring") {
        this.vy = 17.45;
        this.rebound = true;
        this.coyote = this.buffer = 0;
        this.double = true;
        this.airDash = true;
        this.emit("spring", this.x, this.y);
        break;
      }
      if (p.feature === "brittle" && !this.crumble.has(p)) {
        // Boughs in the tide's path hold a little longer. The fire is hurry enough.
        this.crumble.set(p, this.time + (this.pieces.tide ? 2 : 1.26));
        // Let "Run!" be read first.
        if (!this.learned.has("brittle") && !(this.pieces.tide && this.messageTime > 0)) {
          this.learned.add("brittle");
          this.say("Falling branches", "Keep moving. These branches won't hold.", 3);
        }
      }
      if (p.tip && !this.learned.has(p.tip) && this.x > p.end - 5.4 && !this.activeGate) {
        this.learned.add(p.tip);
        this.say("", p.tip, 5);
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
        (!deck || p.landing) &&
        (!p.thorns || abs(this.x - (p.end + p.x) / 2) > 1.38)
      ) {
        this.safe = { x: this.x, y: top, platform: p };
        if (p.feature !== "brittle" && !deck) {
          const inset = Math.min(1.65, (p.end - p.x) * 0.4);
          this.refuge = { x: clamp(this.x, p.x + inset, p.end - inset), platform: p };
        }
      }
      if (p.bloom && !this.blooms.has(p) && abs(this.x - (p.x + p.end) / 2) < 0.88) {
        this.blooms.add(p);
        this.say("Golden bloom", this.gild(), 3);
        this.emit("bloom", this.x, top + 1.15);
      }
      if (p.save > this.save && this.x >= spawnX(p) - 0.95) {
        this.save = p.save;
        this.hp = this.fullHp;
        this.shots = [];
        this.emit("save", this.x, this.y + 1);
        this.say("", hints[this.save], 5);
      }
      break;
    }
    // A fall costs a heart only at the out of bounds line, which the camera never follows her past.
    if (this.y < fallLine(this.x)) {
      this.damage(true);
      if (this.safe.platform.tip && this.hp < this.fullHp) this.say("", this.safe.platform.tip);
      else if (
        this.hp < this.fullHp &&
        !this.dog.stay &&
        this.safe.platform.end - this.x < 1.2 &&
        !this.safe.platform.feature
      )
        this.say("Shadow Pounce", "Hold jump, jump again near the top, then dash.", 3.4);
      return;
    }
    if (this.x > arena + 0.5 && !this.fighting) {
      this.fighting = true;
      encounter(this, this.met);
      this.met = true;
    }
    this.carry(priorX, dt);
    if (this.drops.length) this.collect();
    this.riddles.update(dt);
    if (this.budding && this.petals === 1) {
      this.budding = false;
      this.emit("regrow", this.x, this.y + 0.9);
    }
    this.follow(dt);
    if (this.strikeDelay > 0) {
      this.strikeDelay -= dt;
      if (this.strikeDelay <= 0) this.resolveHit("attack");
    }
    if (this.pieces.threaten(dt)) return;
    this.others(dt, held);
    this.story.watch(dt);
  }
  // Everything that lives and moves besides the pair.
  private others(dt: number, held: boolean) {
    for (const f of this.foes) {
      if (f.hp > 0 && abs(this.x - f.x) < 13) this.enemy(f, dt);
    }
    if (this.fighting && !this.finale.act) battle(this, dt, held);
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
      // Icicles burst on the bank instead of sinking through it.
      if (p.element === "Frost" && this.ground && p.y < this.floor(this.ground, p.x) + 0.12 && p.x > this.ground.x && p.x < this.ground.end) {
        p.life = 0;
        this.emit("chill", p.x, p.y);
        continue;
      }
      if (!p.spent && abs(this.x - p.x) < 0.51 && this.y < p.y + 0.21 && this.y + 1.78 > p.y - 0.21) {
        this.damage(false, p.x - sign(p.vx), p.terrain ? 1.3 : 1, p.element);
        if (p.terrain) p.spent = true;
        else p.life = 0;
      }
    }
    this.shots = this.shots.filter((p) => p.life > 0);
    this.endanger();
  }
  private follow(dt: number) {
    const dog = this.dog;
    dog.recovery -= dt;
    const previous = dog.x;
    const post = this.finale.hound;
    if (post) {
      dog.pounce = 0;
      dog.prey = this.braceX = null;
      const pace = post.pace ?? (post.y === undefined ? 4.6 : 16);
      dog.x += clamp((post.x - dog.x) * (1 - Math.exp(-dt * (post.pace ?? 9))), -dt * pace, dt * pace);
      const y = post.y ?? (this.ground ? this.floor(this.ground, dog.x) : 0);
      dog.y += (y - dog.y) * (1 - Math.exp(-dt * 16));
      dog.speed = (dog.x - previous) / dt;
      dog.face = abs(post.x - dog.x) > 0.25 ? sign(post.x - dog.x) : post.face;
      return;
    }
    if (dog.stay && !(this.special > 0 && this.howling)) {
      // Left on his mark he waits there through everything but her howl. He won't let her out of reach.
      const { x, home } = dog.stay;
      if (abs(this.x - x) > leash) dog.stay = null;
      else {
        dog.pounce = 0;
        dog.prey = this.braceX = null;
        dog.x += clamp(x - dog.x, -dt * 7, dt * 7);
        dog.y += (this.floor(home, dog.x) - dog.y) * (1 - Math.exp(-dt * 16));
        dog.speed = (dog.x - previous) / dt;
        dog.face = sign(abs(x - dog.x) > 0.1 ? x - dog.x : this.x - dog.x) || dog.face;
        return;
      }
    }
    // Only hunt within the current clearing. Pits, overhead ledges and walls break pursuit.
    if (
      dog.rebuffed &&
      (dog.rebuffed.hp <= 0 ||
        dog.rebuffed.home !== this.ground ||
        (this.x - dog.rebuffed.x) * dog.rebuffed.face < 0)
    )
      dog.rebuffed = null;
    const hunt = this.ground && this.special <= 0 && this.dash <= 0 && !this.finale.act;
    if (!hunt) {
      // Her last blow leaves him to land the leap he is in.
      if (!this.finale.act || dog.pounce <= 0) dog.prey = null;
      if (!dog.prey) dog.pounce = 0;
    } else if (dog.pounce <= 0 && dog.recovery <= 0) {
      const candidates = this.foes.filter(
        (f) => !f.waitForCounter && f !== dog.rebuffed && f.hp > 0 && f.home === this.ground && abs(f.x - this.x) < 6.6,
      );
      candidates.sort((a, b) => abs(a.x - dog.x) - abs(b.x - dog.x));
      dog.prey =
        this.fighting && this.boss.exposed > 0 && abs(this.boss.x - this.x) < 6.6 ? this.boss : (candidates[0] ?? null);
    }
    if (dog.prey && dog.prey.hp <= 0 && !this.finale.act) {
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
          if (!dog.rebuffed && !this.finale.act) this.emit("bite", dog.x + dog.face * 0.52, dog.y + 0.77);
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
  fire(p: Point, vx: number, vy: number, wave = false, terrain?: Ledge, element?: Element | null) {
    this.shots.push({ x: p.x, y: p.y, vx, vy, wave, terrain, element, life: 4 });
  }
  // Foes that share a bank take turns winding up, so every warning can be read and answered.
  private stood: Ledge | null = null;
  private arrived = -1;
  private aloft = false;
  private mayAttack(f: Enemy) {
    if (this.won) return false;
    // Let her find her feet on a new bank before anything winds up.
    const bank = this.stood;
    if (bank && bank !== f.home) {
      // A charge never leaves its bank, so it waits until she is on it.
      const apart = bank.end < f.home.x - 0.1 || bank.x > f.home.end + 0.1;
      if (!this.ground || (f.kind === 0 && apart)) return false;
    } else if (this.time - this.arrived < landingGrace) return false;
    return !this.iced && !this.foes.some((o) => o !== f && o.home === f.home && o.hp > 0 && o.stun <= 0 && o.action === "tell");
  }
  private enemy(f: Enemy, dt: number) {
    const dx = this.x - f.x,
      dist = abs(dx);
    if (!this.seen.has(f.kind) && dist < 8 && abs(f.y - this.y) < 4.5) {
      this.seen.add(f.kind);
      this.say(names[f.kind], intros[f.kind]);
    }
    if (this.time >= f.frozenUntil) f.exposed -= dt;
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
      // A grounded moth sags into reach of the stick, then climbs as it recovers.
      if (moth && f.stun > 0.42) f.y += (base() - 1.12 - f.y) * (1 - Math.exp(-dt * 7));
      else f.y += (target - f.y) * Math.min(1, (dt * 2) / (f.stun + dt));
      return;
    }
    f.phase += dt * (squid ? 4.8 : moth ? 5.4 : 3.8);
    f.timer -= dt;
    if (f.action === "idle") {
      if (insect) {
        f.x += dt * f.face * 1.22;
        // It keeps back from the lips, leaving room to land.
        const room = Math.min(3.4, (right - left) / 2 - 0.6);
        if (f.x < left + room) f.face = 1;
        else if (f.x > right - room) f.face = -1;
      } else if (moth || squid) {
        const hover = f.origin + sin(f.phase * 0.43) * (moth ? 1.39 : 0.71);
        f.x += (clamp(hover, left, right) - f.x) * (1 - Math.exp(-dt * 3));
        f.face = sign(dx) || f.face;
      }
      if (dist < [4.3, 8.5, 5.15, 5.8, 7.2][f.kind] && f.timer <= 0 && (!frog || this.ground === f.home) && this.mayAttack(f)) {
        f.face = sign(dx) || f.face;
        f.action = "tell";
        f.timer = windup[f.kind];
        const element = affinity[f.kind];
        if (element) this.emit(cues[element], f.x, f.y);
        f.start = f.x;
        // Commit before takeoff. Sidestepping a marked dive must work.
        f.target = clamp(this.x + f.face * (moth ? 1.9 : 0.6), left, right);
      }
    } else if (f.action === "tell" && f.timer <= 0) {
      f.action = "strike";
      f.timer = strikeTime[f.kind];
      if (squid) {
        // A fan of icicles. The middle one is aimed, the outer pair punish a lazy step.
        this.emit("chill", f.x, f.y);
        const angle = Math.atan2(this.y + 1 - f.y, dx);
        for (const spread of [-0.36, 0, 0.36])
          this.fire(f, 4.7 * Math.cos(angle + spread), 4.7 * sin(angle + spread), false, undefined, "Frost");
      } else if (f.kind === 2) {
        this.emit("slam", f.x, this.floor(f.home, f.x));
        for (const side of [-1, 1])
          this.fire({ x: f.x, y: this.floor(f.home, f.x) + 0.31 }, side * 6.6, 0, true, f.home);
      } else if (insect) this.emit("ignite", f.x, f.y);
      else {
        this.emit("swoop", f.x, f.y);
        if (moth) {
          // Mark where she stands as the dive begins. The bolt lands behind the moth.
          const x = clamp(this.x, left, right);
          this.hazards.push({ x, y: this.floor(f.home, x), element: "Volt", born: this.time, at: this.time + boltWarning, until: this.time + boltWarning + 0.17 });
        }
      }
    } else if (f.action === "strike") {
      const u = clamp(1 - f.timer / strikeTime[f.kind], 0, 1);
      if (insect) {
        f.x = clamp(f.x + dt * f.face * 11.5, left, right);
        // The charge scorches the bank behind it.
        if (Math.floor(previous / 0.72) !== Math.floor(f.x / 0.72))
          this.hazards.push({ x: previous, y: this.floor(f.home, previous), element: "Ember", born: this.time, at: this.time + 0.16, until: this.time + 1.2 });
      }
      if (frog || moth) f.x = f.start + (f.target - f.start) * (frog ? u : ease(u));
      if (f.timer <= 0) {
        f.action = "idle";
        f.timer = [1.2, 1.9, 1.2, 1.37, 1.82][f.kind];
        if (frog) {
          f.exposed = 1.35;
          this.emit("land", f.x, base() - 0.42);
        }
      }
    }
    const u = f.action === "strike" ? clamp(1 - f.timer / strikeTime[f.kind], 0, 1) : 0;
    f.stride += abs(f.x - previous) * 9.8;
    f.heading += (f.face - f.heading) * (1 - Math.exp(-dt * 13));
    f.y = base();
    if (squid) f.y += 0.32 * sin(f.phase) - 0.08 * sin(2 * f.phase);
    if (frog) f.y += 4 * u * (1 - u) * 2.33;
    if (moth) f.y += 0.16 * sin(f.phase) - 1.89 * sin(Math.PI * u) ** 2;
    if (abs(this.x - f.x) < 0.69 && abs(this.y + 0.84 - f.y) < 1.14) 
      // Only an attack carries the element. Brushing past costs a heart and no more.
      this.damage(false, f.x, f.kind === 2 ? 1.35 : 1, f.action === "strike" ? affinity[f.kind] : null);
  }
}
