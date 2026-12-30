import { chest, course, relief, sidePaths, type Boon, type Ledge, type RiddleKind } from "./level.ts";
import type { Effect, Element, Kept, Move, Simulation } from "./Simulation.ts";

const { abs, sin, cos, hypot, PI, min, max } = Math;
interface Point {
  x: number;
  y: number;
}
type Hits = (p: Point, r: number) => boolean;
const approach = (v: number, to: number, step: number) => v + max(-step, min(step, to - v));

const words: Record<RiddleKind, [string, string]> = {
  bells: ["Singing Stem", "Listen, then play it back. J rings the bell nearest your stick."],
  mirrors: ["Moonleaves", "J turns a leaf. Bounce the moonlight down into the sleeping flower."],
  basin: ["Frozen Spring", "Jump into a pod to borrow its magic. What would wake these roots?"],
  stars: ["Fallen Stars", "Touch every star before your boots touch the grass."],
  pods: ["Three Seedpods", "One swing of K, three pods. Wait for them to line up."],
  hound: ["Paw Stone", "The stone wants a steady weight. Stand on it and your hound will take over."],
};
const thanks: Record<Boon, [string, string]> = {
  heart: ["Golden Heart", ""], // What it does depends on whether she already has one.
  heartwood: ["Heartwood", "A sixth heart takes root. It is yours to keep."],
  shield: ["Leaf Aegis", "Living petals stop one hit, then grow back."],
  storm: ["Storm Bloom", "Every blow you land hurries K and L back."],
  wings: ["Leaf Wings", "Press Space once more in the air for a third jump."],
  sun: ["Sun Bloom", "Every blow lands harder."],
};
// The flower opens petal by petal before its gift rises.
export const giftDelay = 1.1;
export const giftRise = 0.9;

abstract class Sleeper {
  abstract readonly kind: RiddleKind;
  solvedAt = -1;
  takenAt = -1;
  readonly boon: Boon;
  flower: Point;
  readonly gift: Point = { x: 0, y: 0 };
  constructor(readonly ledge: Ledge, dx = 0) {
    this.boon = ledge.riddle!.boon;
    this.flower = this.at(dx, 0);
  }
  get solved() {
    return this.solvedAt >= 0;
  }
  get taken() {
    return this.takenAt >= 0;
  }
  // A place measured from the middle of the bank and the grass below it.
  at(dx: number, h: number): Point {
    const x = (this.ledge.x + this.ledge.end) / 2 + dx;
    return { x, y: this.ledge.y + relief(this.ledge, x) + h };
  }
  // What the guide whispers for as long as the riddle is open.
  hint(_s: Simulation): [string, string] {
    return words[this.kind];
  }
  protected solve(s: Simulation) {
    this.solvedAt = s.time;
    s.emit("solve", this.flower.x, this.flower.y + 1.4);
  }
  // Solved on an earlier visit. Each riddle also puts its own pieces in their final places.
  recall(taken: boolean) {
    this.solvedAt = 1;
    this.takenAt = taken ? 1 : -1;
  }
  // How far the gift has risen out of the open flower.
  rise(time: number) {
    const u = max(0, min(1, (time - this.solvedAt - giftDelay) / giftRise));
    return this.solved ? u * u * (3 - 2 * u) : 0;
  }
  abstract update(s: Simulation, dt: number): void;
  abstract strike(s: Simulation, type: Move, hits: Hits): void;
}

// Four bell flowers sing a phrase and wait to hear it back.
export const phrase = [1, 0, 3, 2];
const beat = 0.62;
export class Bells extends Sleeper {
  readonly kind = "bells";
  readonly bells = [
    { ...this.at(-5, 1.5), size: 1.3 },
    { ...this.at(-2.5, 2.55), size: 1.05 },
    { ...this.at(2.4, 3.35), size: 0.86 },
    { ...this.at(4.9, 2.3), size: 0.7 },
  ].map((b) => ({ ...b, rung: -9, force: 0, away: 1 }));
  answered = 0;
  wrongAt = -9;
  private listening = 0;
  private note = 0;
  private next = 0;
  private ring(s: Simulation, i: number, force: number, away = 1) {
    Object.assign(this.bells[i], { rung: s.time, force, away });
    s.emit(`note${i as 0 | 1 | 2 | 3}`, this.bells[i].x, this.bells[i].y);
  }
  update(s: Simulation) {
    if (this.solved || s.ground !== this.ledge || abs(s.x - this.flower.x) > 6.9) {
      if (s.ground && s.ground !== this.ledge) this.answered = this.note = 0;
      return;
    }
    if (this.answered) {
      // A long silence means she has lost her place, so they sing it again.
      if (s.time - this.listening < 6) return;
      this.answered = this.note = 0;
      this.next = s.time + 0.4;
    }
    if (s.time < this.next) return;
    this.ring(s, phrase[this.note], 0.55, this.note % 2 ? -1 : 1);
    this.note = (this.note + 1) % phrase.length;
    this.next = s.time + (this.note ? beat : 3.1);
  }
  strike(s: Simulation, type: Move, hits: Hits) {
    if (this.solved || type !== "attack") return;
    const tip = { x: s.x + s.face * 1.3, y: s.y + 1.1 };
    const reached = this.bells.map((b, i) => ({ i, d: hypot(b.x - tip.x, b.y - tip.y) })).filter(({ i }) => hits(this.bells[i], 0.3));
    if (!reached.length) return;
    const { i } = reached.reduce((a, b) => (b.d < a.d ? b : a));
    this.listening = s.time;
    this.note = 0;
    this.ring(s, i, 1, s.face);
    if (i === phrase[this.answered]) {
      if (++this.answered === phrase.length) this.solve(s);
      return;
    }
    this.answered = 0;
    this.wrongAt = s.time;
    this.next = s.time + 1.15;
    s.emit("discord", this.bells[i].x, this.bells[i].y);
  }
}

// Moonlight falls onto the first leaf. Each blow turns a leaf by an eighth.
export const leafReach = 0.72;
export class Mirrors extends Sleeper {
  readonly kind = "mirrors";
  readonly leaves = [
    { dx: -5.6, h: 1.25, turn: 1 },
    { dx: -2.3, h: 1.25, turn: 0 },
    { dx: -2.3, h: 4.05, turn: 3 },
    { dx: 2.1, h: 4.05, turn: 1 },
  ].map(({ dx, h, turn }) => ({ x: this.at(dx, 0).x, y: this.ledge.y + 0.2 + h, turn, angle: (turn * PI) / 4, struck: -9 }));
  // A mossy root knee keeps low light from reaching the flower sideways.
  readonly knee = { x: this.at(-0.35, 0).x, y: this.ledge.y + 0.95, r: 0.82 };
  readonly mouth = { x: this.flower.x, y: this.flower.y + 2 };
  beam: Point[] = [];
  lit = 0; // How long the light has rested in the flower.
  // Leaves the light touches, in order.
  path: number[] = [];
  arrives = false;
  constructor(ledge: Ledge) {
    super(ledge, 2.1);
    this.trace();
  }
  recall(taken: boolean) {
    super.recall(taken);
    [3, 1, 5, 3].forEach((turn, i) => Object.assign(this.leaves[i], { turn, angle: (turn * PI) / 4 }));
    this.trace();
  }
  trace() {
    let from = { x: this.leaves[0].x, y: this.ledge.y + 13 };
    let dx = 0,
      dy = -1,
      last = -1;
    this.beam = [from];
    this.path = [];
    this.arrives = false;
    for (let bounce = 0; bounce < 8; bounce++) {
      let reach = 26,
        hit = -1;
      this.leaves.forEach((l, i) => {
        // Solve from + d * t = leaf + along * u for a leaf seen as a thin blade.
        const ax = cos(l.angle),
          ay = sin(l.angle);
        const cross = dx * ay - dy * ax;
        if (i === last || abs(cross) < 0.02) return;
        const px = l.x - from.x,
          py = l.y - from.y;
        const t = (px * ay - py * ax) / cross,
          u = (px * dy - py * dx) / cross;
        if (t > 0.05 && t < reach && abs(u) < leafReach) [reach, hit] = [t, i];
      });
      const stop = this.blocked(from, dx, dy, reach);
      if (stop !== null) [reach, hit] = [stop, -1];
      from = { x: from.x + dx * reach, y: from.y + dy * reach };
      this.beam.push(from);
      if (hit < 0) {
        this.arrives = dy < -0.9 && abs(from.x - this.mouth.x) < 0.45 && abs(from.y - this.mouth.y) < 0.2;
        return;
      }
      this.path.push(hit);
      last = hit;
      const { angle } = this.leaves[hit];
      const along = dx * cos(angle) + dy * sin(angle);
      [dx, dy] = [2 * along * cos(angle) - dx, 2 * along * sin(angle) - dy];
    }
  }
  // March to the first thing that stops light: the flower, the knee or the bank.
  private blocked(from: Point, dx: number, dy: number, reach: number) {
    for (let t = 0.1; t < reach; t += 0.1) {
      const x = from.x + dx * t,
        y = from.y + dy * t;
      if (hypot(x - this.knee.x, y - this.knee.y) < this.knee.r) return t;
      if (abs(x - this.flower.x) < 0.5 && y < this.mouth.y) return t;
      if (x > this.ledge.x && x < this.ledge.end && y < this.ledge.y + relief(this.ledge, x)) return t;
    }
    return null;
  }
  update(s: Simulation, dt: number) {
    let moved = false;
    for (const l of this.leaves) {
      const goal = (l.turn * PI) / 4;
      if (l.angle === goal) continue;
      moved = true;
      l.angle = goal - l.angle < 0.004 ? goal : l.angle + (goal - l.angle) * (1 - Math.exp(-dt * 13));
    }
    if (moved) this.trace();
    if (this.solved) return;
    this.lit = this.arrives ? this.lit + dt : max(0, this.lit - dt * 2);
    if (this.lit > 0.55) this.solve(s);
  }
  strike(s: Simulation, type: Move, hits: Hits) {
    if (this.solved || type !== "attack") return;
    const tip = { x: s.x + s.face, y: s.y + 1 };
    const near = this.leaves.filter((l) => hits(l, 0.42)).sort((a, b) => hypot(a.x - tip.x, a.y - tip.y) - hypot(b.x - tip.x, b.y - tip.y))[0];
    if (!near) return;
    near.turn++;
    near.struck = s.time;
    s.emit("turn", near.x, near.y);
  }
}

// Borrowed elements are the tools. Only running water carries the current to the roots.
export class Basin extends Sleeper {
  readonly kind = "basin";
  readonly pods = [
    { ...this.at(-5.9, 3.3), element: "Ember" as Element },
    { ...this.at(-3, 4.1), element: "Frost" as Element },
    { ...this.at(6.2, 3.5), element: "Volt" as Element },
  ].map((p) => ({ ...p, picked: -9 }));
  readonly spring = this.at(-0.9, 0.75);
  state: "ice" | "water" | "steam" = "ice";
  changed = -9;
  // The last element that touched the spring, so every try has an answer.
  touched: { element: Element | null; at: number } = { element: null, at: -9 };
  private crossed: Simulation["streak"] = null;
  constructor(ledge: Ledge) {
    super(ledge, 2.6);
  }
  recall(taken: boolean) {
    super.recall(taken);
    this.state = "water";
  }
  private become(s: Simulation, state: Basin["state"], fx: Effect) {
    this.state = state;
    this.changed = s.time;
    s.emit(fx, this.spring.x, this.spring.y);
  }
  private react(s: Simulation, element: Element | null) {
    this.touched = { element, at: s.time };
    if (!element) s.emit("block", this.spring.x, this.spring.y);
    else if (element === "Ember") {
      if (this.state === "ice") this.become(s, "water", "melt");
      // The melt needs a moment, so one eager flurry doesn't boil it away.
      else if (this.state === "water" && s.time - this.changed > 0.7) this.become(s, "steam", "boil");
    } else if (element === "Frost") {
      if (this.state !== "ice") this.become(s, "ice", "Frost");
      else s.emit("chill", this.spring.x, this.spring.y);
    } else if (this.state === "water") {
      s.emit("Volt", this.spring.x, this.spring.y);
      this.solve(s);
    } else s.emit("zap", this.spring.x, this.spring.y);
  }
  update(s: Simulation) {
    for (const p of this.pods) {
      if (s.time - p.picked < 2.2 || hypot(s.x - p.x, s.y + chest - p.y) > 0.92) continue;
      p.picked = s.time;
      s.infuse(p.element, p.x, p.y);
    }
    if (this.solved) return;
    // The cloud gathers over the basin and snows itself solid again.
    if (this.state === "steam" && s.time - this.changed > 2.4) this.become(s, "ice", "chill");
    const k = s.streak;
    if (k && k !== this.crossed && min(k.from.x, k.to.x) < this.spring.x + 0.9 && max(k.from.x, k.to.x) > this.spring.x - 0.9 && abs(s.y + 0.6 - this.spring.y) < 1.4) {
      this.crossed = k;
      this.react(s, k.element);
    }
  }
  strike(s: Simulation, type: Move, hits: Hits) {
    if (!this.solved && hits(this.spring, 0.6)) this.react(s, (type === "cleave" && s.wave ? s.wave.element : s.element));
  }
}

// Every star gives her jump and dash back. Only the ground breaks the thread.
export class Stars extends Sleeper {
  readonly kind = "stars";
  readonly stars = [
    [-6.1, 3.1],
    [-3.4, 5.1],
    [0.3, 6.9],
    [3.6, 5.5],
    [6.2, 3.3],
    [0.5, 3.9],
  ].map(([dx, h]) => ({ x: this.at(dx, 0).x, y: this.ledge.y + h, at: -9 }));
  thread: number[] = [];
  faded = -9;
  recall(taken: boolean) {
    super.recall(taken);
    this.thread = this.stars.map((_, i) => i);
  }
  update(s: Simulation) {
    if (this.solved) return;
    if (s.ground) {
      if (!this.thread.length) return;
      this.thread = [];
      this.faded = s.time;
      s.emit("fade", s.x, s.y);
      return;
    }
    this.stars.forEach((star, i) => {
      if (this.thread.includes(i) || hypot(s.x - star.x, s.y + chest - star.y) > 0.9) return;
      star.at = s.time;
      s.emit(`note${this.thread.length as 0 | 1 | 2 | 3 | 4 | 5}`, star.x, star.y);
      this.thread.push(i);
      s.double = s.airDash = true;
      s.dashCD = 0;
      // A little lift lets her see where to go next.
      if (s.dash <= 0) s.vy = max(s.vy, 7);
      if (this.thread.length === this.stars.length) this.solve(s);
    });
  }
  strike() {}
}

// The pods bob at one, two and three beats, so they keep meeting at the thread.
const tempo = 0.92;
export const sway = 3.5;
export class Pods extends Sleeper {
  readonly kind = "pods";
  readonly pods = [0, 1, 2].map((i) => ({ x: this.ledge.end + 1.55 + i * 1.5, y: 0, cut: -9, nudged: -9 }));
  readonly level = this.at(1.94, 1).y;
  healed = -9;
  private wave: Simulation["wave"] = null;
  constructor(ledge: Ledge) {
    super(ledge, -0.85);
  }
  recall(taken: boolean) {
    super.recall(taken);
    for (const p of this.pods) Object.assign(p, { y: this.level, cut: 1 });
  }
  update(s: Simulation) {
    if (this.solved) return;
    this.pods.forEach((p, i) => (p.y = this.level + sway * sin(s.time * tempo * (i + 1))));
    if (!this.wave || s.wave === this.wave) return;
    this.wave = null;
    if (this.pods.some((p) => p.cut > 0)) {
      for (const p of this.pods) p.cut = -9;
      this.healed = s.time;
      s.emit("fade", s.x, s.y);
    }
    // A miss is a lesson, not a five second wait.
    s.cleaveCD = min(s.cleaveCD, 0.25);
  }
  strike(s: Simulation, type: Move, hits: Hits) {
    if (this.solved) return;
    if (type === "cleave") {
      this.wave = s.wave;
      if (s.ground && s.ground !== this.ledge) return;
      for (const p of this.pods) {
        if (p.cut > 0 || !hits(p, 0.3)) continue;
        p.cut = s.time;
        s.emit("snip", p.x, p.y);
      }
      if (this.pods.every((p) => p.cut > 0)) this.solve(s);
    } else
      for (const p of this.pods) if (hits(p, 0.3)) p.nudged = s.time;
  }
}

// One of them has to stay behind. Then he has to be called home.
// With him away from her side she has no Pup Boost, so one plain jump reaches the waiting leaf,
// and one more from its full height reaches the sun.
const waiting = 1.5;
const climb = 5.5;
const settling = 0.6; // How long she stands on the stone before he takes her place.
export class Hound extends Sleeper {
  readonly kind = "hound";
  readonly stone = this.at(-5.2, 0);
  readonly lift = this.at(4.5, 0);
  readonly deck: Ledge = {
    x: this.lift.x - 1.6,
    end: this.lift.x + 1.6,
    y: this.lift.y,
    zone: this.ledge.zone,
    foes: [],
    thorns: false,
    gate: false,
    save: -1,
    feature: "pad",
    exit: course[course.indexOf(this.ledge) + 1],
  };
  height = 0;
  private speed = 0;
  pressed = false;
  pressedAt = -9;
  private hung = () => ({ ...this.at(4.5, 9.7), vy: 0, state: "hung" as "hung" | "fall" | "leaf" | "roll" | "home", at: -9 });
  seed = this.hung();
  private stood = 0;
  private fresh = true; // She has stepped off the stone since he last sat there.
  private aboard = false;
  // The leaf only tips for a hound who was called off the stone, not for one who gave up waiting.
  private called = false;
  constructor(ledge: Ledge) {
    super(ledge, 0.6);
  }
  recall(taken: boolean) {
    super.recall(taken);
    this.seed.state = "home";
  }
  update(s: Simulation, dt: number) {
    const near = (p: Point) => abs(p.x - this.stone.x) < 0.95 && abs(p.y - this.stone.y) < 0.4;
    const pressed = (s.ground === this.ledge && near(s)) || near(s.dog);
    if (pressed !== this.pressed) {
      this.pressed = pressed;
      this.pressedAt = s.time;
      if (abs(s.x - this.stone.x) < 20) s.emit(pressed ? "press" : "release", this.stone.x, this.stone.y);
    }
    this.post(s, dt);
    if (s.ground) this.aboard = s.ground === this.deck;
    // The leaf rises to meet her, then carries her up once she is on it. It gathers speed and settles softly.
    const goal = pressed ? (this.aboard ? climb : waiting) : 0;
    const want = max(-3.6, min(3.1, (goal - this.height) * 4));
    this.speed = approach(this.speed, want, dt * 16);
    this.height = max(0, min(climb, this.height + this.speed * dt));
    this.deck.y = this.lift.y + this.height;
    const decks = s.pieces.decks,
      up = this.height > 0.3,
      i = decks.indexOf(this.deck);
    if (up && i < 0) decks.push(this.deck);
    else if (!up && i >= 0) {
      decks.splice(i, 1);
      if (s.ground === this.deck) {
        s.ground = this.ledge;
        s.y = s.floor(this.ledge);
      }
    }
    this.drop(s, dt);
  }
  private drop(s: Simulation, dt: number) {
    const d = this.seed;
    if (d.state === "fall") {
      d.vy -= 17 * dt;
      d.y += d.vy * dt;
      if (d.y < this.deck.y + 0.42) {
        d.state = "leaf";
        d.at = s.time;
        s.emit("land", d.x, d.y);
      }
    }
    if (d.state === "leaf") {
      d.y = this.deck.y + 0.42;
      // Coming back to him is as good as a howl.
      if (s.dog.stay && this.fresh && s.ground === this.ledge && abs(s.x - this.stone.x) < 1) this.release(s);
      // Left behind, the seed grows back where no one can see it.
      if (!s.dog.stay && abs(s.x - this.flower.x) > 26) this.seed = this.hung();
      else if (this.called && this.height < 0.35) {
        d.state = "roll";
        d.at = s.time;
      }
    } else if (d.state === "roll") {
      // Off the tilted leaf and into the flower in one hop.
      const u = min(1, (s.time - d.at) / 0.85);
      d.x = this.lift.x + (this.flower.x - this.lift.x) * u;
      d.y = this.lift.y + 0.6 + (this.flower.y - this.lift.y + 1.1) * u + sin(PI * u) * 1.5;
      if (u === 1) {
        d.state = "home";
        d.at = s.time;
        this.solve(s);
      }
    }
  }
  private release(s: Simulation) {
    s.dog.stay = null;
    this.called = true;
    this.fresh = false;
  }
  // She only has to show him where the weight belongs. Running across the stone is not enough.
  private post(s: Simulation, dt: number) {
    // He won't be left behind on another bank, where she needs his boost again.
    if (s.dog.stay && s.ground && s.ground !== this.ledge && s.ground !== this.deck) s.dog.stay = null;
    const on = s.ground === this.ledge && abs(s.x - this.stone.x) < 0.95;
    if (abs(s.x - this.stone.x) > 1.1) this.fresh = true;
    const done = this.solved || s.dog.stay || (this.called && this.seed.state !== "hung");
    this.stood = on && !done && s.special <= 0 ? this.stood + dt : 0;
    // Howled off while she stands there, he gives her a moment before sitting down again.
    if (this.stood < (this.fresh ? settling : 2)) return;
    this.stood = 0;
    this.fresh = this.called = false;
    s.dog.stay = { x: this.stone.x, home: this.ledge };
  }
  hint(s: Simulation): [string, string] {
    if (!s.dog.stay && !this.called) return words.hound;
    if (this.seed.state !== "hung") return [words.hound[0], "Now bring the sun down to the flower. L calls your hound home."];
    if (!s.dog.stay) return words.hound;
    return [words.hound[0], "He'll hold it, but can't boost your jumps. Ride the leaf to the top, then jump high and hit the sun with J."];
  }
  strike(s: Simulation, type: Move, hits: Hits) {
    const dog = s.dog;
    if (type === "howl") {
      if (dog.stay) this.release(s);
    } else if ((type === "attack" || (type === "cleave" && this.aboard)) && this.seed.state === "hung" && hits(this.seed, 0.45)) {
      this.seed.state = "fall";
      this.seed.at = s.time;
      this.seed.vy = 2.4;
      // The answer needs a howl, so don't make her wait for it.
      s.howlCD = min(s.howlCD, 1.5);
      s.emit("snip", this.seed.x, this.seed.y);
    }
  }
}

export type Riddle = Bells | Mirrors | Basin | Stars | Pods | Hound;
const shapes = { bells: Bells, mirrors: Mirrors, basin: Basin, stars: Stars, pods: Pods, hound: Hound };
const fresh = (): Riddle[] => [...course, ...sidePaths].filter((p) => p.riddle).map((p) => new shapes[p.riddle!.kind](p));
// How the camera frames each riddle: view height, and how far its middle sits above the bank.
const frames: Record<RiddleKind, [number, number, number]> = {
  bells: [11.4, 2.5, 0.3],
  mirrors: [12.6, 3, 0.3],
  basin: [12.4, 2.9, 0.3],
  stars: [14, 4.1, 0.3],
  pods: [13, 1.1, 0.4],
  hound: [15, 4.6, 0],
};

// The six riddles and the gifts they hold.
export class Riddles {
  all = fresh();
  private last?: Riddle;
  constructor(private s: Simulation) {}
  // Death undoes unfinished riddles and the ones that gave a heart she can spend.
  reset() {
    this.all = fresh().map((f, i) => {
      const r = this.all[i];
      if (r.solved && r.boon !== "heart") return r;
      if (r.kind === "hound") this.s.pieces.decks = this.s.pieces.decks.filter((d) => d !== r.deck);
      return f;
    });
  }
  recall({ boons, solved }: Kept) {
    for (const r of this.all) if (r.boon !== "heart" && (solved.includes(r.kind) || boons.includes(r.boon))) r.recall(boons.includes(r.boon));
  }
  // The riddle she is standing at.
  private get here() {
    const p = this.s.safe.platform;
    return this.all.find((r) => r.ledge === p || (r.kind === "hound" && r.deck === p));
  }
  // Stays up beside an unsolved riddle, and comes back whenever she does.
  get hint() {
    const r = this.here;
    return r && !r.solved && !this.s.fighting ? r.hint(this.s) : null;
  }
  // An open riddle holds the view on its whole puzzle.
  get frame() {
    const r = this.here;
    if (!r || (r.taken && r.kind !== "hound")) return null;
    const [height, rise, follow] = frames[r.kind];
    const x = (r.ledge.x + r.ledge.end) / 2 + (r.kind === "pods" ? 2.6 : 0);
    return { height, x, y: r.ledge.y + rise + (this.s.y - r.ledge.y) * follow };
  }
  // Once per step, after she has moved.
  update(dt: number) {
    const s = this.s, here = this.here;
    // Whatever the last bank had to say makes way for the riddle on this one.
    if (here !== this.last && here && !here.solved) s.messageTime = min(s.messageTime, 0);
    this.last = here;
    for (const r of this.all) {
      if (abs(s.x - r.flower.x) > 34) continue;
      r.update(s, dt);
      r.gift.x = r.flower.x;
      r.gift.y = r.flower.y + 1.1 + 0.95 * r.rise(s.time) + 0.08 * sin(s.time * 2.6);
      if (!r.taken && s.time > r.solvedAt + giftDelay + giftRise && r.solved && hypot(s.x - r.gift.x, s.y + chest - r.gift.y) < 1.45) {
        r.takenAt = s.time;
        const [title, line] = thanks[r.boon];
        s.say(title, s.bless(r.boon) ?? line, 5);
        s.emit(r.boon === "heartwood" ? "heartwood" : "bloom", r.gift.x, r.gift.y);
      }
    }
  }
  // Called when an attack lands. `hits` tests any point against its real reach.
  strike(type: Move, hits: Hits) {
    for (const r of this.all) if (abs(this.s.x - r.flower.x) < 20) r.strike(this.s, type, hits);
  }
}
