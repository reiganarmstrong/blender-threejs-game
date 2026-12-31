import type { Enemy, Simulation } from "./Simulation.ts";
import { arena, course, nextLedge, shrines, type Ledge } from "./level.ts";
import { appear, linger, unleash } from "./Boss.ts";
import { scripts, type Act, type Beat, type Script } from "./Script.ts";

// Where the story is. A scene stops the world and moves the pair itself. An aside plays over the action.
type Scene = "fetch" | "ledge" | "thorns" | "fire" | "thanks" | "confront" | "credits";
type Aside = Exclude<Act, Scene | "mane" | "reunion">;
// What she has lived through by the time she wakes at each shrine.
const chapters: Act[][] = [["fetch", "cinder", "brows"], ["ledge", "skitter", "sneak"], ["thorns"], ["grove"], ["paw", "whale"], ["fire"], ["thanks", "confront"]];
export const before = (shrine: number) => chapters.slice(0, shrine).flat();
export const isAct = (name: unknown): name is Act => typeof name === "string" && name in scripts;

const glade = shrines[0];
const landing = (test: (p: Ledge) => unknown) => nextLedge(course.find(test)!);
// Where each aside is played.
export const places = {
  cinder: course[2],
  brows: landing((p) => p.lights),
  skitter: course.find((p) => p.riddle?.kind === "mirrors")!,
  grove: course.find((p) => p.gate && p.x > shrines[3].x)!,
  paw: course.find((p) => p.riddle?.kind === "hound")!,
};
const { abs, max, min, sign, sin } = Math;
const clamp = (v: number, a: number, b: number) => max(a, min(b, v));
export const smooth = (t: number, from = 0, to = 1) => {
  const u = clamp((t - from) / (to - from), 0, 1);
  return u * u * (3 - 2 * u);
};
// A walk through [time, x] marks. She slows into each one.
type Track = [number, number][];
const along = (track: Track, t: number) => {
  let x = track[0][1];
  for (let i = 1; i < track.length; i++) x += (track[i][1] - track[i - 1][1]) * smooth(t, track[i - 1][0], track[i][0]);
  return x;
};
const { fetch: f, thanks, confront, reunion: r } = scripts;
const fetchEnds = 4.6;
const tracks = {
  girl: [[f.at.ferns, 0], [f.at.ferns + 1.5, 5.3], [f.at.offer - 0.1, 5.3], [f.at.offer + 0.5, fetchEnds]] as Track,
  // Straight in after the stick, and out again with something else.
  dog: [[0, -0.9], [0.75, -0.9], [2.15, 6.1], [f.at.yelp + 0.4, 6.1], [f.at.stop - 0.35, 1.15], [f.at.ferns + 0.5, 1.15], [f.at.help + 0.9, 2.5], [f.at.sit - 0.4, 2.5], [f.at.sit + 0.4, 3.25]] as Track,
};
const keepAway = {
  dog: [[0, 15.5], [2.1, 2], [2.4, 2], [4.6, 14.6], [5.2, 14.6], [7, 4], [7.6, 4], [9.6, 15.4], [10.4, 15.4], [12.6, 3], [13, 3], [15.4, 15.2], [15.9, 15.2], [18.6, 1]] as Track,
  girl: [[0.9, 14], [3.2, 7.6], [4, 7.6], [5.8, 11.6], [6.4, 11.6], [8.3, 7.4], [9, 7.4], [11, 12], [11.8, 12], [14, 6.6], [14.4, 6.6], [16.8, 12], [17.2, 12], [19, 7]] as Track,
  boy: [[1.6, 11.4], [3.6, 9.4], [10.8, 9.4], [12.8, 7.6], [14.2, 7.6], [16.4, 13.2], [17, 13.2], [19, 9]] as Track,
};

export class Story {
  scene: Scene | null = null;
  time = 0;
  aside: Aside | null = null;
  // Seconds into the aside, and where it began.
  clock = 0;
  from = { x: 0, y: 0 };
  private apart = { girl: 0, dog: 0, boy: 0 }; // From where they stood to where the credits want them.
  // Scenes and jokes she has already lived through. Null while nobody is telling a story.
  told: Set<Act> | null = null;
  skipping = 0; // How far the hold to skip has come, 0 to 1.
  finished = false; // The credits are over.
  finishedAt = 0;
  boy = { x: 0, vx: 0, face: 1 };
  private rush = -1; // A tap hurries on to here.
  private down = Infinity; // How long jump has been held. Infinite if it was down before we began.
  private calm = 0; // How long she has stood still.
  private due = -1;
  private waiting: Aside | null = null;
  private s: Simulation;
  constructor(s: Simulation) {
    this.s = s;
  }
  start(told: Iterable<Act>) {
    this.told = new Set(told);
    if (this.s.save === 0 && !this.told.has("fetch")) this.begin("fetch");
  }
  // Whatever script is running on the big screen.
  get reel(): { act: Act; script: Script; time: number } | null {
    const { finale } = this.s;
    if (this.scene) return { act: this.scene, script: scripts[this.scene], time: this.time };
    if (this.s.won) return null;
    if (finale.act === "fall") return { act: "mane", script: scripts.mane, time: finale.reel };
    if (finale.act === "free") return { act: "reunion", script: r, time: finale.time };
    return null;
  }
  // The world has stopped to watch.
  get watching() {
    return !!this.scene || this.s.finale.scene;
  }
  /** Seconds since a beat began. Negative before it, and before or after its scene. */
  since(act: Act, name = scripts[act].beats[0].name) {
    const now = this.aside === act ? this.clock : this.reel?.act === act ? this.reel.time : -Infinity;
    return now - (scripts[act].at as Record<string, number>)[name];
  }
  /** Inside this scene, from one beat up to another. */
  within(act: Act, from: string, to?: string) {
    return this.since(act, from) >= 0 && !(to && this.since(act, to) >= 0);
  }
  playing(act: Act) {
    return this.aside === act || this.reel?.act === act;
  }
  get beat(): Beat | null {
    const now = this.reel ?? (this.aside && { act: this.aside, script: scripts[this.aside], time: this.clock });
    return (now && (now.script as Script).beats.find((b) => now.time < b.end)) || null;
  }
  // A tap is hurrying the scene along. Nothing jumps; it only runs faster.
  get rushing() {
    return !!this.reel && this.reel.time < this.rush;
  }
  begin(scene: Scene) {
    this.scene = scene;
    this.time = this.skipping = 0;
    this.rush = -1;
    this.down = Infinity;
    this.aside = this.waiting = null;
    const { s } = this;
    s.vx = s.immune = 0;
    s.dog.speed = 0;
    this.from = { x: s.x, y: s.y };
    if (scene === "credits")
      this.apart = { girl: s.x - arena - keepAway.girl[0][1], dog: s.dog.x - arena - keepAway.dog[0][1], boy: this.boy.x - arena - keepAway.boy[0][1] };
    if (scene === "fetch") this.stage(0);
  }
  say(aside: Aside) {
    this.told?.add(aside);
    this.aside = aside;
    this.clock = 0;
    this.from = { x: this.s.x, y: this.s.y };
    this.cue(scripts[aside], -1, 0);
  }
  /** Jump has gone down afresh, however long the next frame takes to notice. */
  arm() {
    this.down = 0;
    this.s.finale.armed = true;
  }
  /** Finish this line, or go on to the next beat. */
  tap() {
    const { reel } = this;
    if (reel) {
      if (reel.time > 0.3) this.rush = reel.script.beats.find((b) => reel.time < b.end - 0.05)?.end ?? -1;
      return true;
    }
    if (!this.aside || !this.beat?.say) return false;
    this.clock = this.beat.end;
    return true;
  }
  // Runs first in every step. True while the world holds still.
  update(dt: number, held: boolean) {
    this.listen(dt, held);
    if (this.scene) {
      const was = this.time;
      if (was === 0) this.cue(scripts[this.scene], -1, 0);
      this.time += dt;
      this.cue(scripts[this.scene], was, this.time);
      if (this.skipping >= 1 || this.time >= scripts[this.scene].length) this.finish();
      else this.stage(dt);
      return true;
    }
    if (this.aside) {
      const was = this.clock;
      this.clock += dt;
      this.cue(scripts[this.aside], was, this.clock);
      if (this.clock >= scripts[this.aside].length || this.lost(this.aside)) this.aside = null;
    }
    return false;
  }
  // A short press moves on. A long one skips everything, unless it began before the scene did.
  private listen(dt: number, held: boolean) {
    if (!this.watching) {
      this.down = held ? Infinity : 0;
      this.skipping = 0;
      return;
    }
    if (held) this.down += dt;
    else {
      if (this.down > 0 && this.down < 0.35) this.tap();
      this.down = 0;
    }
    const long = held && this.down < 99 ? clamp((this.down - 0.2) / 0.7, 0, 1) : 0;
    this.skipping = this.scene ? long : 0;
  }
  /** Sound the beats that begin between two moments. */
  cue(script: Script, was: number, now: number) {
    const { s } = this;
    for (const b of script.beats) if (b.fx && b.at > was && b.at <= now) s.emit(b.fx, s.x, s.y + 1);
  }
  private finish() {
    const { s, scene } = this;
    if (!scene) return;
    this.told?.add(scene);
    this.scene = null;
    this.skipping = 0;
    s.vx = s.dog.speed = 0;
    if (scene === "fetch") {
      s.enter(fetchEnds, glade);
      // Her first lesson waits for the end of the story.
      s.messageTime = 6;
    } else if (scene === "confront") {
      s.enter(arena + 4.2);
      unleash(s);
    } else if (scene === "credits") {
      // Everyone takes their place for the title.
      this.finished = true;
      this.finishedAt = s.time;
      s.x = arena + 10.4;
      s.dog.x = arena + 11.7;
      this.lead(arena + 13.1, -1, 0);
      s.face = s.dog.face = 1;
    }
    else if (scene === "thanks") s.face = 1;
  }
  private walk(x: number, face: number, dt: number) {
    const { s } = this;
    s.vx = dt ? (x - s.x) / dt : 0;
    s.x = x;
    s.y = s.ground ? s.floor(s.ground, x) : s.y;
    if (abs(s.vx) < 0.05) s.vx = 0;
    s.face = abs(s.vx) > 0.4 ? sign(s.vx) : face;
  }
  private heel(x: number, face: number, dt: number) {
    const { dog, ground, floor } = { dog: this.s.dog, ground: this.s.ground, floor: this.s.floor.bind(this.s) };
    dog.speed = dt ? (x - dog.x) / dt : 0;
    dog.x = x;
    if (ground) dog.y = floor(ground, x);
    dog.face = abs(dog.speed) > 0.6 ? sign(dog.speed) : face;
    dog.pounce = 0;
    dog.prey = null;
  }
  // Put everyone where this moment of the scene wants them.
  private stage(dt: number) {
    const { s, time: t } = this;
    s.landing = max(0, s.landing - dt);
    for (const foe of s.foes) if (foe.hp > 0 && abs(foe.x - s.x) < 40) breathe(foe, s, dt);
    if (this.scene === "fetch") {
      const back = t > f.at.help - 0.3 && t < f.length;
      this.walk(along(tracks.girl, t), back ? -1 : 1, dt);
      this.heel(along(tracks.dog, t), t > f.at.wait && t < f.at.stop ? -1 : t < f.at.ferns && t > f.at.stop ? -1 : 1, dt);
    } else if (this.scene === "thanks") {
      const u = smooth(t, 0, 0.8);
      this.walk(this.from.x, t > 0.4 ? -1 : s.face, dt);
      this.heel(s.dog.x + (this.from.x - 1.2 + 0.12 * smooth(t, thanks.at.smile, thanks.at.smile + 0.6) - s.dog.x) * u, 1, dt);
    } else if (this.scene === "confront") {
      const { boss } = s;
      this.walk(this.from.x + (arena + 4.2 - this.from.x) * smooth(t, 0.2, 2.4), 1, dt);
      this.heel(s.dog.x + (s.x - 1.3 - s.dog.x) * (1 - Math.exp(-dt * 7)), 1, dt);
      linger(s, dt);
      // The first shard takes aim, and that is as far as it gets.
      if (t >= confront.at.snap) {
        const first = boss.shards.find((p) => p.state === "wind") ?? boss.shards.reduce((a, b) => (a.x < b.x ? a : b));
        first.state = "wind";
        first.t = min(0.24, first.t + dt);
      }
    } else if (this.scene === "credits") {
      const { apart } = this, off = 1 - smooth(t, 0, 1.4);
      this.walk(arena + along(keepAway.girl, t) + apart.girl * off, -1, dt);
      this.heel(arena + along(keepAway.dog, t) + apart.dog * off, 1, dt);
      this.lead(arena + along(keepAway.boy, t) + apart.boy * off, 1, dt);
    } else {
      this.walk(s.x, s.face, dt);
      this.heel(s.dog.x, s.dog.face, dt);
    }
  }
  /** Move the third of them. */
  lead(x: number, face: number, dt: number) {
    const { boy } = this;
    boy.vx = dt ? (x - boy.x) / dt : 0;
    boy.x = x;
    boy.face = abs(boy.vx) > 0.4 ? sign(boy.vx) : face;
  }
  // Runs last in every step of ordinary play, and looks for a good moment.
  watch(dt: number) {
    const { s, told } = this;
    if (!told || s.fighting || s.won) return;
    this.calm = s.ground && abs(s.vx) < 0.3 && s.swing <= 0 && s.special <= 0 ? this.calm + dt : 0;
    const on = s.ground;
    const safe = on && s.immune <= 0 && s.vy === 0 && s.dash <= 0 && s.special <= 0 && s.swing <= 0 && !s.iced && !s.ailment.burnTicks && !s.ailment.shockAt && !s.wave;
    const fresh = (act: Act) => !told.has(act);
    if (safe && on.save === s.save && s.x > on.x + 4 && s.x < on.end - 1.5) {
      const scene = ({ 1: "ledge", 2: "thorns", 5: "fire", 6: "thanks" } as Record<number, Scene | undefined>)[on.save];
      if (scene && fresh(scene)) {
        // Let the shrine finish waking.
        if (this.due < 0) this.due = s.time + 0.8;
        if (s.time >= this.due) {
          this.due = -1;
          this.begin(scene);
        }
        return;
      }
    }
    this.due = -1;
    if (this.waiting === "dance" && this.calm > 0.35 && safe) {
      this.waiting = null;
      this.say("dance");
      return;
    }
    if (this.aside || !safe) return;
    const cleared = (p: Ledge) => on === p && !s.foes.some((foe) => foe.home === p && foe.hp > 0);
    if (fresh("cinder") && cleared(places.cinder)) this.say("cinder");
    else if (fresh("brows") && on === places.brows) this.say("brows");
    else if (fresh("skitter") && on === places.skitter && s.x > on.end - 9) this.say("skitter");
    else if (fresh("sneak") && told.has("skitter") && this.calm > 0.7 && s.zone === 1 && !s.foes.some((foe) => foe.home === on && foe.hp > 0) && !s.riddles.frame) this.say("sneak");
    else if (fresh("grove") && cleared(places.grove)) this.say("grove");
    else if (fresh("paw") && on === places.paw && s.x > on.x + 1.4) this.say("paw");
    else if (fresh("whale") && s.pieces.voyage === "sailing" && s.pieces.sail > 0.31) this.say("whale");
  }
  // She lost her last heart and woke at the shrine. He has been watching.
  woke() {
    if (this.told?.has("ledge") && !this.told.has("dance") && this.s.save < 6) this.waiting = "dance";
    this.aside = null;
  }
  // She has moved on, or has something better to do.
  private lost(aside: Aside) {
    const { s } = this;
    if (aside === "whale") return s.pieces.voyage !== "sailing";
    if (aside === "sneak") return this.clock > 0.1 && (abs(s.vx) > 0.5 || !s.ground || s.swing > 0 || s.special > 0);
    if (abs(s.x - this.from.x) > (aside === "grove" ? 34 : 26) || abs(s.y - this.from.y) > 12 || s.pieces.tide) return true;
    // Nobody chats in a fight.
    return aside !== "brows" && aside !== "skitter" && aside !== "dance" && s.foes.some((foe) => foe.hp > 0 && abs(foe.x - s.x) < 7.5 && abs(foe.y - s.y) < 5);
  }
}
// Creatures keep breathing while the world waits.
function breathe(foe: Enemy, s: Simulation, dt: number) {
  foe.phase += dt * 3.8;
  if (foe.kind === 1 || foe.kind === 4) foe.y += 0.12 * dt * sin(s.time * 3 + foe.phase);
}
/** From here on Bald Boy, and then Boy, is a person her own size. */
export const landed = (s: Simulation) => s.won || (s.finale.act === "free" && s.finale.time >= r.at.plop);
/** The arena wakes. The first time, there is a lot to talk about. */
export function encounter(s: Simulation, met: boolean) {
  const { story } = s;
  const known = met || !!story.told?.has("confront");
  appear(s, known);
  if (story.told && !known) story.begin("confront");
}
