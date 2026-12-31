import type { Simulation } from "./Simulation.ts";
import { arena, end } from "./level.ts";
import { scripts } from "./Script.ts";

// The last showdown. It begins when Bald Boy's own strength runs out, and ends in the morning.
//   fall  (scene) he drinks the light out of the wood, grows a mane of darkness, and the pair take up the light
//   dark  (play)  three rounds in the black: read his attack, then strike his dark orb back at him
//   clash (play)  light against darkness: every press of attack pushes
//   cut   (scene) one great stroke of light takes the mane off
//   free  (scene) what is left is small and bald, two become one, and the morning comes
export type Act = "fall" | "dark" | "clash" | "cut" | "free";
export const scenes: Record<"fall" | "cut" | "free", number> = { fall: 13, cut: 6.4, free: scripts.reunion.length };
export const rounds = 3;
// The fall holds here while he enjoys his hair.
export const toss = { at: 5.3, for: 2.6 };
// When things happen in each scene, in seconds since the act began.
export const beats = {
  fall: { inhale: 1.5, mane: 4.3, knock: 5.5, guard: 6.3, gift: 8.5, radiance: 9, rise: 11.4, ready: 12 },
  // She is down and still on the far side of him while the mane lifts off. Only then does everything turn white.
  cut: { leap: 0.7, peak: 1.9, sever: 2.4, land: 3.1, white: 3.85 },
  free: scripts.reunion.at,
};
// In the dark: silence, his attack, the orb gathering in his hand, its flight, and his recoil when it comes back.
export type Phase = "still" | "threat" | "wind" | "orb" | "reel";
export const orbWind = 1.1;
export interface Orb { x: number; y: number; vx: number; vy: number; born: number; returned: boolean }
// A hand of shadow sweeps the floor from one side; thorns break out of the ground between x and end.
export interface Threat { kind: "hand" | "thorns"; x: number; end: number; side: number; born: number; at: number; until: number }
export const thornHeight = 1.6;
const { abs, hypot, max, min, sign, sin } = Math;
const clamp = (v: number, a: number, b: number) => max(a, min(b, v));
const smooth = (t: number, from = 0, to = 1) => {
  const u = clamp((t - from) / (to - from), 0, 1);
  return u * u * (3 - 2 * u);
};
// Where the sweeping hand is now.
export const handX = (h: Threat, time: number) => h.x + (h.end - h.x) * clamp((time - h.at) / (h.until - h.at), 0, 1);
// Where the last act is played.
const mark = arena + 4.5; // She stands here for the clash.
const loom = arena + 14.6; // He looms here in the dark,
const brink = arena + 12.6; // and leans in to here for the clash. The mane comes off here too.
const shore = arena + 11.4; // The dark around him turns her back here.
const landing = arena + 16.8;
const vast = 2.4; // His size at the height of the clash.

export class Finale {
  act: Act | null = null;
  time = 0; // Seconds since the act began.
  vanity = 0; // Seconds he has spent enjoying it.
  gloom = 0; // 0 the burning wood, 1 pitch black.
  light = 0; // 0 the everyday pair, 1 the dawn form.
  lit = 0; // Rounds won. Each wakes one great blossom of light in the arena.
  push = 0; // The clash, from 0 to 1.
  orb: Orb | null = null;
  threats: Threat[] = [];
  mane = 0; // How much of the darkness grows from his scalp.
  swell = 1; // His size. He fills out in the dark and ends up small.
  phase: Phase = "still";
  phaseAt = 0; // When the phase began, on the simulation's clock.
  haven: { x: number; end: number } | null = null; // Lit ground the thorns leave alone.
  misses = 0; // Orbs that got past her this round.
  holding = false; // The player is holding an attack button. The app sets this.
  effort = 0; // How hard she is pushing now, 0 to 1.
  skipping = 0; // How far the hold to skip has come, 0 to 1.
  // Moments, on the simulation's clock.
  struckAt = -99; // The orb came back and hit him.
  parryAt = -99; // She, or the hound, struck it.
  caughtAt = -99; // The hound's light caught her last heart.
  freed: { x: number; y: number } | null = null; // The small one, from the moment the mane is off.
  // Where the hound has been told to be.
  hound: { x: number; y?: number; face: number; pace?: number } | null = null;
  private s: Simulation;
  private was = 0;
  armed = false; // Jump has been let go, or pressed again, since the scene began.
  private queue: Threat["kind"][] = [];
  private swingUntil = 0;
  private from = { x: 0, y: 0 };
  private start = 0;
  private batting = false;
  constructor(s: Simulation) {
    this.s = s;
  }
  // Nobody can act, and nothing can hurt.
  get scene() {
    return !this.s.won && (this.act === "fall" || this.act === "cut" || this.act === "free");
  }
  // The act's clock with the pause counted in.
  get reel() {
    return this.time + this.vanity;
  }
  get peaceful() {
    return this.scene || this.act === "clash";
  }
  // The great leap is flown here rather than by the usual physics.
  get aloft() {
    return this.act === "cut";
  }
  begin() {
    if (this.act) return;
    const { s } = this;
    if (s.x < arena + 0.5) s.enter(arena + 5);
    s.fighting = true;
    s.hush();
    const b = s.boss;
    Object.assign(b, { hp: 0, shards: [], icicles: [], thorns: [], exposed: 0, action: "hover", power: "Dark", hurt: 1.5, burnTicks: 0, shockAt: 0, frozenUntil: 0 });
    if (b.y < 1.2) b.y = 1.2;
    this.start = clamp(s.x, arena + 3, arena + 7.5);
    this.go("fall");
  }
  // Straight to the end of a scene. Returns false if there is none, or it has only just begun.
  skip() {
    if (!this.scene || this.time < 1) return false;
    this.finish(true);
    return true;
  }
  private go(act: Act) {
    const { s } = this;
    this.act = act;
    this.time = this.was = this.vanity = 0;
    this.skipping = 0;
    this.armed = false;
    this.from = { x: s.boss.x, y: s.boss.y };
    this.hound = null;
    if (act === "dark") this.enter("still");
    if (act === "clash") {
      this.threats = [];
      this.orb = this.haven = null;
      this.effort = 0;
      s.hush();
      s.say("Together", "Hold on to the light!", 5);
    }
    if (act === "cut") {
      s.hush();
      this.start = s.x;
      this.from.y -= this.drift;
      s.face = 1;
    }
  }
  // He never hangs quite still.
  private get drift() {
    return 0.18 * sin(this.s.time * 1.7);
  }
  private enter(phase: Phase) {
    this.phase = phase;
    this.phaseAt = this.s.time;
  }
  private at(moment: number) {
    return this.was < moment && this.time >= moment;
  }
  private finish(skipped = false) {
    const { s } = this,
      b = s.boss;
    if (this.act === "fall") {
      if (skipped) {
        s.enter(this.start);
        s.messageTime = 0;
      }
      this.gloom = this.light = this.mane = 1;
      this.swell = 2;
      b.x = loom;
      s.face = 1;
      this.go("dark");
    } else if (this.act === "cut") {
      this.gloom = this.mane = 0;
      this.swell = 1.5;
      s.enter(landing);
      s.dog.x = landing - 0.95;
      s.face = s.dog.face = -1;
      this.go("free");
    } else if (this.act === "free") {
      this.swell = 0.3;
      this.rest(b, 1);
      s.story.boy.x = b.x;
      if (skipped) {
        s.enter(b.x + 2.7);
        s.dog.x = end - 1;
        this.light = 0;
        s.dog.face = -1;
        s.face = 1;
      }
      this.hound = null;
      this.skipping = 0;
      s.win();
    }
  }
  // The small one drifts down to the moss.
  private rest(b: Simulation["boss"], u: number) {
    b.x = brink;
    b.y = this.from.y + (0.5 - this.from.y) * u;
    this.freed = { x: b.x, y: b.y };
  }
  // Runs before the pair move.
  update(dt: number, held: boolean) {
    const { s } = this,
      b = s.boss;
    this.was = this.time;
    const before = this.reel;
    if (this.act === "fall" && this.time + dt > toss.at && this.vanity < toss.for) {
      this.time = toss.at;
      this.vanity += dt;
    } else this.time += dt;
    const t = this.time;
    b.flash -= dt;
    b.hurt -= dt;
    b.wince -= dt;
    if (this.scene) {
      // A button still down from the fight doesn't count, and a tap only hurries.
      if (!held) this.armed = true;
      this.skipping = held && this.armed && t > 1 ? this.skipping + dt / 0.9 : 0;
      if (this.skipping >= 1) return this.finish(true);
    }
    const { drift } = this;
    if (this.act === "fall") {
      const c = beats.fall;
      if (this.at(0.05)) s.emit("falter", b.x, b.y);
      s.story.cue(scripts.mane, before, this.reel);
      if (this.at(c.inhale)) s.emit("inhale", b.x, b.y);
      if (this.at(c.mane)) s.emit("mane", b.x, b.y);
      if (this.at(c.knock)) {
        s.emit("knock", s.x, s.y + 0.8);
        s.vx = -5;
        s.stagger = 0.5;
      }
      if (this.at(c.guard)) s.emit("growl", s.dog.x, s.dog.y + 0.8);
      if (this.at(c.gift)) s.emit("gift", s.x, s.y + 1.4);
      if (this.at(c.radiance)) s.emit("radiance", s.x, s.y + 1);
      if (this.at(c.ready)) s.emit("ready", s.x, s.y + 1);
      this.gloom = smooth(t, 1.5, 6);
      this.mane = smooth(t, c.mane, toss.at);
      this.swell = 1 + smooth(t, 3.4, 6.6);
      this.light = smooth(t, 9, 11.5);
      // He sinks, then swims up and back as he fills with the dark.
      const u = smooth(t, 1.4, 5);
      b.x = this.from.x + (loom - this.from.x) * u;
      b.y = this.from.y + (1.7 - this.from.y) * smooth(t, 0, 1.2) + 1.9 * u + drift * u;
      if (t > c.guard) this.hound = { x: s.x + (t < c.rise ? 0.95 : 1.1), face: 1 };
      if (t >= scenes.fall) this.finish();
    } else if (this.act === "dark") {
      b.x += (loom - b.x) * (1 - Math.exp(-dt * 2));
      b.y += (3.6 + drift * 2 - (this.phase === "reel" ? 0.7 : 0) - b.y) * (1 - Math.exp(-dt * 3));
      this.mane += (1 - 0.22 * this.lit - this.mane) * (1 - Math.exp(-dt * 3));
      // He trots back to her side. Nobody streaks through anybody.
      if (t < 0.9) this.hound = { x: s.x - 1.3, face: 1, pace: 6 };
      else if (this.was < 0.9) this.hound = null;
      this.round(dt);
    } else if (this.act === "clash") {
      const u = smooth(t, 0, 1.6);
      b.x = this.from.x + (brink - this.from.x) * u;
      b.y = this.from.y + (3.4 - this.from.y) * u + drift * u;
      if (this.at(1.2)) s.emit("clash", (s.x + b.x) / 2, 2.4);
      // He pours in everything he has left: the whole mane burns back, and he has never been larger.
      this.mane += (1 - this.mane) * (1 - Math.exp(-dt * 1.7));
      this.swell = 2 + (vast - 2) * smooth(t, 0.2, 2.6);
      // Every press is a shove; holding on is nearly as good, and the light never gives ground.
      this.effort = clamp(this.holding ? max(this.effort, 0.8) : this.effort - dt * 1.5, 0, 1);
      if (t > 1.4) this.push = min(1, this.push + dt * (0.065 + 0.105 * this.effort));
      if (this.push === 1 && s.ground && abs(s.x - mark) < 0.4) this.go("cut");
    } else if (this.act === "cut") {
      const c = beats.cut;
      s.messageTime -= dt;
      if (this.at(0.02)) s.emit("gather", s.x, s.y);
      if (this.at(c.leap)) s.emit("leap", s.x, s.y);
      if (this.at(c.sever)) {
        s.emit("sever", b.x, b.y + 1.4);
        b.hurt = 2;
      }
      const soar = (at: number) => (at < c.peak ? 1 - (1 - max(0, (at - c.leap) / (c.peak - c.leap))) ** 2 : 1 - min(1, (at - c.peak) / (c.land - c.peak)) ** 2);
      const along = (at: number) => {
        // Faster and faster, and a long slide on one knee to finish.
        const u = clamp((at - c.leap) / (c.land - c.leap), 0, 1), slide = 1 - Math.exp(-max(0, at - c.land) * 5);
        return this.start + (landing - 1.5 - this.start) * u ** 1.6 + 1.5 * slide;
      };
      const { dog } = s,
        before = dog.x;
      const y = 5.4 * soar(t);
      s.vx = (along(t) - s.x) / dt;
      s.vy = t < c.land ? (y - s.y) / dt : 0;
      s.x = along(t);
      if (this.at(c.land)) s.emit("land", s.x, 0);
      s.y = max(0, y);
      s.ground = t > c.leap && t < c.land ? null : s.platform;
      // He gathers on her heels and flies just behind.
      dog.x += (along(t - 0.08) - 0.95 - dog.x) * (1 - Math.exp(-dt * 14));
      dog.y = max(0, 5 * soar(t - 0.1));
      dog.speed = (dog.x - before) / dt;
      dog.face = 1;
      if (t > c.sever) this.gloom = 1 - smooth(t, c.white - 0.35, c.white + 0.35);
      this.mane = t < c.sever ? this.mane : 0;
      this.swell = vast + (1.5 - vast) * smooth(t, c.white, scenes.cut);
      b.y = this.from.y + drift;
      if (t >= scenes.cut) this.finish();
    } else if (this.act === "free") {
      this.reunite(dt, beats.free);
      if (t >= scenes.free) this.finish();
    }
  }
  private reunite(dt: number, c: typeof beats.free) {
    const { s, time: t } = this, b = s.boss, { story } = s;
    story.cue(scripts.reunion, this.was || -1, t);
    this.swell = 1.5 - 1.2 * smooth(t, 0.2, c.plop);
    this.rest(b, smooth(t, 0.2, c.plop));
    // Her light goes back where it came from once there is somebody whole to hold it.
    this.light = 1 - smooth(t, c.embrace + 0.5, c.whole + 0.6);
    const back = t > c.back, x = b.x;
    // Dog looks him over, makes room for the two of them, and sits down in the middle to wait his turn.
    this.hound = t < c.wipe ? { x: x + 0.95, face: -1 } : t < c.embrace + 1 ? { x: x + 2.35, face: -1 } : t < c.groove ? { x: x + 1.9, face: -1 } : t < c.back ? { x: x + 1.42, face: 1 }
      // Two careful steps. Then all the way round the clearing, a chew, and past them again.
      : t < c.bolt ? { x: x + 0.7, face: 1, pace: 1.3 } : t < c.chew - 0.5 ? { x: x - 6.6, face: -1, pace: 1.3 + 7.7 * smooth(t, c.bolt, c.bolt + 0.45) } : t < c.tear ? { x: x - 4.4, face: 1, pace: 5 } : { x: end + 4, face: 1, pace: 9.5 };
    s.dog.stay = null;
    if (back) s.dog.recovery = 1;
    story.lead(x, 1, dt);
  }
  // Which way she walks, and which way she looks, when it isn't the player's call.
  steer(dir: number) {
    const { s } = this;
    if (!this.peaceful) return dir;
    const goal =
      this.act === "clash" ? mark : this.act === "fall" ? (this.time < beats.fall.knock ? this.start : s.x) : this.time > 1 ? brink + (this.time > beats.free.embrace + 1 ? 2.7 : 3.35) : s.x;
    if (abs(goal - s.x) > 0.2 && s.stagger <= 0) return sign(goal - s.x);
    if (s.ground && abs(s.vx) < 1) s.face = this.act === "free" ? (this.time > beats.free.bolt && s.dog.x > s.x ? 1 : -1) : 1;
    return 0;
  }
  // The dark around him is thick. It turns her back without stopping her short.
  shoal(dt: number) {
    const { s } = this;
    if (this.act === "dark" && s.x > shore) s.x -= (s.x - shore) * (1 - Math.exp(-dt * 9));
  }
  // An attack button in the clash.
  strain() {
    if (this.time < 1.4) return;
    this.effort = min(1, this.effort + 0.3);
    this.s.emit("push", this.s.x + 1, this.s.y + 1.2);
  }
  // Her last heart: the hound's light catches her.
  rescue() {
    const { s } = this;
    s.hp = 3;
    s.immune = 2.6;
    this.caughtAt = s.time;
    s.emit("rescue", s.x, s.y + 1);
  }
  // Any of her attacks. The light she throws reaches well beyond the stick, and lingers a moment.
  strike(reached: boolean, basic: boolean) {
    if (reached) this.parry();
    else if (basic) this.swingUntil = this.s.time + 0.22;
  }
  private parry() {
    const { s, orb } = this,
      b = s.boss;
    if (!orb || orb.returned || this.phase !== "orb") return;
    const d = hypot(b.x - orb.x, b.y - orb.y) || 1;
    orb.returned = true;
    orb.vx = ((b.x - orb.x) / d) * 15;
    orb.vy = ((b.y - orb.y) / d) * 15;
    this.parryAt = s.time;
    this.swingUntil = 0;
    s.emit("parry", orb.x, orb.y);
  }
  private threaten(kind: Threat["kind"]) {
    const { s } = this,
      born = s.time;
    if (kind === "hand") {
      const side = this.lit === 0 ? 1 : -1;
      const [x, to] = side > 0 ? [end + 1, arena - 1] : [arena - 1, end + 1];
      this.threats.push({ kind, x, end: to, side, born, at: born + 1.25, until: born + 3.05 });
      s.emit("loom", x, 1);
      if (this.lit === 0) s.say("The dark reaches", "Jump his hand.", 2.6);
      return;
    }
    // The light she wakes keeps a patch of ground for her, a few steps away.
    const c = clamp(s.x + (s.x > arena + 6.5 ? -3 : 3), arena + 2.6, shore - 1.4);
    this.haven = { x: c - 1.9, end: c + 1.9 };
    const at = born + 1.7;
    for (const [x, to] of [[arena - 1, this.haven.x], [this.haven.end, end + 1]])
      this.threats.push({ kind, x, end: to, side: 0, born, at, until: at + 0.9 });
    s.emit("stir", c, 0);
    if (this.lit === 1) s.say("The ground stirs", "Stand in the light.", 2.4);
  }
  private round(dt: number) {
    const { s } = this,
      b = s.boss,
      now = s.time,
      since = now - this.phaseAt,
      before = now - dt;
    for (const h of this.threats) {
      if (before < h.at && now >= h.at) s.emit(h.kind === "hand" ? "sweep" : "thorns", h.kind === "hand" ? h.x : s.x, 0.4);
      if (now < h.at || now > h.until) continue;
      if (h.kind === "hand") {
        const x = handX(h, now);
        if (abs(x - s.x) < 0.6 && s.y < 0.7) s.damage(false, x + h.side, 0.8);
      } else if (s.x > h.x && s.x < h.end && s.y < thornHeight) {
        // Thrown toward the light, not deeper into the thorns.
        s.damage(false, h.x < arena ? h.x : h.end, 0.7);
      }
    }
    this.threats = this.threats.filter((h) => now < h.until);
    if (!this.threats.length) this.haven = null;
    if (this.phase === "still") {
      if (since < (this.lit ? 1 : 2.6)) return;
      this.misses = 0;
      this.queue = [["hand" as const], ["thorns" as const], ["hand" as const, "thorns" as const]][this.lit];
      this.threaten(this.queue.shift()!);
      this.enter("threat");
    } else if (this.phase === "threat") {
      if (this.threats.length) {
        this.phaseAt = now;
      } else if (since > 0.45) {
        const next = this.queue.shift();
        if (next) this.threaten(next);
        else this.gather();
      }
    } else if (this.phase === "wind") {
      const o = this.orb!;
      o.x = b.x - 2.3;
      o.y = b.y + 0.3;
      if (since < orbWind) return;
      const d = hypot(s.x - o.x, s.y + 1 - o.y) || 1;
      o.vx = ((s.x - o.x) / d) * 3;
      o.vy = ((s.y + 1 - o.y) / d) * 3;
      this.enter("orb");
      s.emit("hurl", o.x, o.y);
    } else if (this.phase === "orb") this.fly(dt, since);
    else if (since > 2.8) {
      if (this.lit === rounds) this.go("clash");
      else this.enter("still");
    }
  }
  private gather() {
    const { s } = this,
      b = s.boss;
    this.orb = { x: b.x - 2.3, y: b.y + 0.3, vx: 0, vy: 0, born: s.time, returned: false };
    this.enter("wind");
    s.emit("orb", this.orb.x, this.orb.y);
    if (this.lit === 0 || this.misses) s.say("His own darkness", "Strike it back at him!", 2.6);
  }
  private fly(dt: number, since: number) {
    const { s } = this,
      b = s.boss,
      o = this.orb!;
    if (o.returned) {
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      if (this.batting) this.hound = s.time - this.parryAt < 0.3 ? { x: s.x + 1.1, y: s.y + 0.5, face: 1 } : null;
      if (hypot(b.x - o.x, b.y - o.y) > 1.7) return;
      this.orb = this.hound = null;
      this.batting = false;
      this.lit++;
      this.struckAt = s.time;
      Object.assign(b, { hurt: 1.4, flash: 0.2, wince: 0.8 });
      s.emit("burst", b.x, b.y);
      s.emit("blossom", b.x, 0.5);
      this.enter("reel");
      return;
    }
    // It follows her lazily, and each one that gets past is followed by a slower one.
    const speed = [6, 5, 4.2][min(2, this.misses)];
    const dx = s.x - o.x,
      dy = s.y + 1 - o.y,
      d = hypot(dx, dy) || 1;
    const turn = 1 - Math.exp(-dt * 2.2);
    o.vx += ((dx / d) * speed - o.vx) * turn;
    o.vy += ((dy / d) * speed - o.vy) * turn;
    o.x += o.vx * dt;
    o.y = max(0.7, o.y + o.vy * dt);
    if (s.time < this.swingUntil && this.within(o)) return this.parry();
    // After three, the hound has had enough of it.
    if (this.misses >= 3 && d < 2.3) {
      this.batting = true;
      s.emit("bite", o.x, o.y);
      return this.parry();
    }
    const hit = d < 0.95 && s.immune <= 0;
    if (!hit && since < 6) return;
    if (hit) s.damage(false, o.x, 0.8);
    s.emit("splash", o.x, o.y);
    this.misses++;
    this.gather();
  }
  // The crescent her stick throws, easier to land after a miss.
  within(o: { x: number; y: number }) {
    const { s } = this;
    const dx = (o.x - s.x) * s.face,
      ease = 0.5 * min(2, this.misses);
    return dx > -1 - ease && dx < 3.4 + ease && abs(o.y - s.y - 1) < 2 + ease;
  }
}
