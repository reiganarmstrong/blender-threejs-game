import * as T from "three";
import { beats, scenes } from "./Finale";
import { clashPoint } from "./Radiance";
import { type Simulation } from "./Simulation";

const { sin, cos, PI, abs, max } = Math;
const smooth = T.MathUtils.smoothstep;
const mix = T.MathUtils.lerp;
// The way the stick points out of her hand: this far round from straight up.
const lean = Math.atan2(0.768, 0.64);
const span = (t: number, a: number, b: number, c: number, d: number) => smooth(t, a, b) * (1 - smooth(t, c, d));

// The last act is mostly acting. Each beat is a weight laid over the everyday motion, so a pose
// can begin in the middle of a stride and let go again without a jolt.
export class DawnPoses {
  private joints = new Map<string, T.Object3D>();
  private rest: T.Vector3;
  private tongue: T.Mesh;
  // Weights that follow play rather than a scene's clock.
  private held = { kneel: 0, knee: 0, guard: 0, ready: 0, brace: 0, leap: 0, laugh: 0, beside: 0, lean: 0 };
  // How strongly the spirit shows while it gives its light away, or null outside that moment.
  spirit: { size: number; bow: number } | null = null;
  constructor(
    private hero: T.Object3D,
    private dog: T.Object3D,
  ) {
    for (const root of [hero, dog]) root.traverse((o) => this.joints.set(o.name, o));
    this.rest = this.at("Stick").position.clone();
    this.tongue = new T.Mesh(
      new T.SphereGeometry(1, 14, 10).translate(0, 0, 0.8),
      new T.MeshStandardMaterial({ color: 0xe0566c, roughness: 0.45, emissive: 0x5a1420 }),
    );
    this.tongue.position.set(0, -0.012, 0.12);
    this.tongue.visible = false;
    this.at("Jaw").add(this.tongue);
  }
  private at(name: string) {
    return this.joints.get(name)!;
  }
  private turn(name: string, w: number, x: number, y?: number, z?: number) {
    const r = this.at(name).rotation;
    r.x = mix(r.x, x, w);
    if (y !== undefined) r.y = mix(r.y, y, w);
    if (z !== undefined) r.z = mix(r.z, z, w);
  }
  // Runs over the pose the pair already hold.
  apply(s: Simulation, t: number, dt: number) {
    const { finale: f } = s,
      { hero, held } = this;
    const stick = this.at("Stick");
    const now = f.time,
      act = s.won ? null : f.act;
    const ease = (key: keyof typeof held, goal: number, rate: number) =>
      (held[key] += (goal - held[key]) * (1 - Math.exp(-dt * rate)));
    this.tongue.visible = false;
    this.spirit = null;
    if (!f.act) {
      for (const key in held) held[key as keyof typeof held] = 0;
      stick.position.copy(this.rest);
      return;
    }
    const fall = beats.fall,
      cut = beats.cut,
      free = beats.free;
    const inFall = act === "fall" ? now : -1;
    const still = !!s.ground && abs(s.vx) < 0.4 && s.swing <= 0 && s.special <= 0 && s.dash <= 0;

    // Knocked down onto both knees, then up through one.
    const down = act === "fall" ? span(now, fall.knock, fall.knock + 0.42, fall.rise - 0.45, fall.rise + 0.2) : 0;
    const half = act === "fall" ? span(now, fall.rise - 0.45, fall.rise + 0.05, fall.rise + 0.1, fall.ready + 0.15) : act === "cut" ? span(now, cut.land - 0.03, cut.land + 0.13, cut.land + 0.45, scenes.cut) : 0;
    const kneel = ease("kneel", down, 16),
      knee = ease("knee", half, 16);
    const settle = Math.min(1, kneel + knee);
    const hope = act === "fall" ? smooth(now, fall.gift - 0.5, fall.gift + 0.4) : 1;
    const breath = sin(t * mix(3.6, 2, hope));
    // The jolt of landing on her knees rings through her once.
    const jolt = inFall > fall.knock ? Math.exp(-(inFall - fall.knock) * 5) * sin((inFall - fall.knock) * 19) : 0;
    if (settle > 0.002) {
      const deep = 0.247 * kneel + 0.24 * knee;
      hero.position.y -= deep - 0.006 * breath * settle;
      hero.rotation.x = mix(hero.rotation.x, mix(0.3, 0.1, hope) + 0.025 * breath + 0.1 * jolt, settle);
      this.turn("Head", settle, mix(0.3, -0.16, hope) + 0.03 * breath - 0.2 * jolt, -0.42 * s.face, 0);
      // Knees down and shins laid back, or the far foot planted to push up from.
      const rock = hero.rotation.x;
      this.turn("NearLeg", settle, -0.3 - rock);
      this.turn("NearBoot", settle, 1.62);
      this.turn("FarLeg", settle, mix(-0.3 - rock, -1.36 - rock, knee / max(0.001, settle)), undefined, mix(0, -0.05, knee));
      this.turn("FarBoot", settle, mix(1.62, 1.38, knee / max(0.001, settle)));
    } else this.at("FarLeg").rotation.z = 0;

    // Stick planted at arm's length and leaning away, so nothing comes between her face and us.
    const prop = act === "fall" ? kneel + 0.75 * knee : 0.0;
    const arm = -0.72 - 0.06 * hope;
    if (prop > 0.002) {
      this.turn("NearArm", prop, arm, undefined, 0.12);
      this.turn("FarArm", prop, mix(-0.2, -0.75, hope), undefined, -0.3);
      this.turn("Stick", prop, -lean - arm - hero.rotation.x + mix(0.95, 1.2, hope));
    }
    stick.position.copy(this.rest);
    stick.position.y -= 0.64 * 0.3 * prop;
    stick.position.z -= 0.768 * 0.3 * prop;

    // Ready: weight low, blade forward, wings lifting. She falls into it whenever she stands in the dark.
    const ready = ease("ready", f.light > 0.9 && !s.won && still && settle < 0.3 && (act === "dark" || inFall > fall.rise) ? 1 : 0, 7);
    if (ready > 0.002) {
      const b = sin(t * 2.2);
      hero.position.y -= (0.03 - 0.007 * b) * ready;
      hero.rotation.x += (0.07 + 0.012 * b) * ready;
      this.turn("NearLeg", ready, 0.32);
      this.turn("NearBoot", ready, 0.1);
      this.turn("FarLeg", ready, -0.42);
      this.turn("FarBoot", ready, 0.3);
      this.turn("NearArm", ready, -0.34 + 0.035 * b);
      this.turn("FarArm", ready, 0.42 - 0.03 * b, undefined, 0.3);
      this.turn("Stick", ready, 0.24 + 0.04 * b);
      this.turn("Head", ready, -0.07, undefined, 0);
    }

    // The clash: braced behind the beam with both hands, driven back a little by every surge.
    const brace = ease("brace", act === "clash" && still ? smooth(now, 0.35, 0.9) : 0, act === "clash" ? 9 : 6);
    if (brace > 0.002) {
      const point = clashPoint(s);
      const aim = Math.atan2(point.y - (s.y + 1), max(1, point.x - s.x));
      const live = smooth(now, 1.1, 1.5);
      const kick = live * (0.5 + 0.5 * sin(t * 7.3)) * 0.05 + live * 0.012 * sin(t * 47);
      const drive = mix(0.06, 0.24, f.push) + 0.07 * f.effort - kick;
      hero.position.y -= 0.085 * brace;
      hero.position.x -= s.face * (0.02 + kick * 0.6) * brace;
      hero.rotation.x = mix(hero.rotation.x, drive, brace);
      hero.rotation.y = mix(hero.rotation.y, s.face * 1.12, brace);
      // The feet stay where they are planted while the body works over them.
      this.turn("NearLeg", brace, 0.72 - drive);
      this.turn("NearBoot", brace, 0.02);
      this.turn("FarLeg", brace, -0.72 - drive);
      this.turn("FarBoot", brace, 0.66);
      const reach = -1.02 + kick * 1.6 - 0.12 * f.effort;
      this.turn("NearArm", brace, reach, undefined, 0.42);
      this.turn("FarArm", brace, reach - 0.1, undefined, -0.52);
      this.turn("Stick", brace, PI / 2 - lean - aim - reach - drive);
      this.turn("Head", brace, 0.06 - drive * 0.7, -0.16 * s.face, 0);
      this.at("NearArm").scale.setScalar(1 + 0.12 * brace);
    }

    // The leap: a deep breath, up with the blade behind her, and one stroke all the way through.
    const leap = ease("leap", act === "cut" && now < cut.land ? 1 : 0, 14);
    if (leap > 0.002 && act === "cut") {
      const gather = span(now, 0, 0.45, cut.leap, cut.leap + 0.16);
      const rise = span(now, cut.leap, cut.leap + 0.3, cut.peak - 0.1, cut.sever - 0.05);
      const wind = smooth(now, 0.1, 1.1);
      const slash = smooth(now, cut.peak + 0.05, cut.sever + 0.12) ** 1.4;
      const after = smooth(now, cut.sever + 0.1, cut.land - 0.2);
      hero.position.y -= 0.15 * gather;
      hero.scale.y *= 1 + 0.05 * rise - 0.02 * gather;
      const arch = span(now, cut.leap + 0.45, cut.peak - 0.1, cut.peak + 0.05, cut.sever - 0.05);
      const body = 0.3 * gather + 0.34 * rise * (1 - arch) - 0.34 * arch + 0.66 * slash - 0.52 * after;
      hero.rotation.x = mix(hero.rotation.x, body, leap);
      // Hips and shoulders turn through the cut, and the follow-through carries her round.
      hero.rotation.y = mix(hero.rotation.y, s.face * (1.12 - 0.34 * wind * (1 - slash) + 0.3 * slash - 0.3 * after), leap);
      this.turn("NearLeg", leap, 0.5 * gather + 0.95 * rise - 0.35 * slash + 0.5 * after);
      this.turn("NearBoot", leap, 0.5 * gather + 0.55 * rise + 0.9 * slash + 0.1);
      this.turn("FarLeg", leap, -0.8 * gather - 0.95 * rise + 0.9 * slash - 1.1 * after);
      this.turn("FarBoot", leap, 0.95 * gather + 1.35 * rise + 0.2 * slash + 0.5 * after);
      // The blade starts low behind her, passes overhead, and ends low in front.
      const reach = mix(mix(0.35, -2.55, smooth(now, cut.leap - 0.1, cut.peak - 0.5)), -0.15, slash);
      const blade = mix(mix(-1.7, -0.75, smooth(now, cut.leap, cut.peak - 0.2)), 1.95, slash);
      this.turn("NearArm", leap, reach, undefined, 0.2);
      this.turn("FarArm", leap, mix(reach - 0.05, 0.6, after), undefined, -0.3 + 0.9 * after);
      this.turn("Stick", leap, blade - lean - reach - body);
      this.at("Stick").scale.setScalar(1 + 0.28 * span(now, cut.leap, cut.peak, cut.sever + 0.3, cut.land));
      this.turn("Head", leap, -0.3 * rise + 0.1 * slash - 0.1 * after, -0.1 * s.face, 0);
    } else if (act !== "cut" && leap < 0.01) held.leap = 0;

    // Afterwards: a long breath out, then the giggles when the licking starts.
    if (act === "free") {
      const relief = span(now, 0.9, 1.7, 2.6, 3.4);
      hero.rotation.x += 0.07 * relief;
      this.at("Head").rotation.x += 0.24 * relief;
      this.at("FarArm").rotation.x += 0.1 * relief;
    }
    const laugh = ease("laugh", act === "free" && still ? span(now, free.lick + 0.35, free.lick + 0.9, free.sprout + 0.2, free.sprout + 1) : 0, 7);
    if (laugh > 0.002) {
      const shake = sin(t * 17) * (0.55 + 0.45 * sin(t * 2.7));
      hero.rotation.x += (-0.07 + 0.022 * shake) * laugh;
      hero.position.y += 0.009 * abs(shake) * laugh;
      this.turn("Head", laugh, -0.16 + 0.05 * shake, undefined, 0.09 * s.face);
      this.turn("FarArm", laugh, -1.35 + 0.04 * shake, undefined, -0.75);
    }
    // Eyes squeeze shut on the blow, and curve up as she laughs.
    const wince = inFall > fall.knock ? span(inFall, fall.knock, fall.knock + 0.08, fall.knock + 0.7, fall.knock + 1.2) : 0;
    const shut = max(0.85 * laugh * (0.7 + 0.3 * sin(t * 2.7)), 0.9 * wince, 0.35 * kneel * (1 - hope));
    for (const side of [-1, 1]) this.at("Lash" + side).scale.y *= 1 - 0.8 * shut;

    this.hound(s, t, now, act, inFall, ease);

    // Morning: she tips her head toward him, and he leans his in to her.
    const together = ease("lean", s.resting ? 1 : 0, 2.2);
    if (together > 0.002) {
      const side = Math.sign(s.dog.x - s.x) || 1;
      this.at("Head").rotation.z += 0.13 * together * side;
      this.at("Muzzle").rotation.z = -0.16 * together * side;
    } else this.at("Muzzle").rotation.z = 0;

    // The spirit keeps out of the last act until its light is needed.
    const shown = span(inFall, fall.gift - 1, fall.gift - 0.45, fall.radiance + 0.5, fall.radiance + 1.5);
    if (s.special <= 0)
      this.spirit = { size: shown * mix(1.2, 0.8, smooth(now, fall.gift, fall.radiance)), bow: span(now, fall.gift - 0.55, fall.gift - 0.1, fall.radiance + 0.2, fall.radiance + 1) };
  }
  private hound(s: Simulation, t: number, now: number, act: string | null, inFall: number, ease: (key: "guard" | "beside", goal: number, rate: number) => number) {
    const { dog } = this,
      { finale: f } = s;
    const c = beats.fall;
    const calm = abs(s.dog.speed) < 0.6 && s.dog.pounce <= 0 && s.special <= 0;
    // He plants himself over her, head low, and growls until it shakes him.
    const guarding = act === "fall" ? smooth(now, c.guard + 0.25, c.guard + 0.7) : act === "clash" ? smooth(now, 0.4, 1) : act === "dark" ? 0.55 : 0;
    const guard = ease("guard", calm && s.ground ? guarding : 0, 9);
    if (guard > 0.002) {
      const proud = act === "fall" ? smooth(now, c.rise - 0.2, c.rise + 0.3) : 0;
      const growl = (act === "fall" ? 1 - proud : act === "clash" ? 1 : 0.25) * guard;
      const tremble = sin(t * 53) * 0.008 * growl;
      const pace = sin(t * 2.4);
      dog.position.y -= 0.035 * guard;
      dog.position.x += tremble;
      dog.rotation.x += (0.05 * growl - 0.07 * proud) * guard;
      this.at("Muzzle").rotation.x += (0.17 * growl - 0.28 * proud * guard) + 0.03 * pace * guard + tremble * 2;
      this.at("Jaw").rotation.x = max(this.at("Jaw").rotation.x, (0.26 + 0.07 * sin(t * 31)) * growl);
      if (growl > 0.4) this.at("BiteTeeth").visible = true;
      for (const side of [-1, 1]) {
        this.turn("Fore" + side, guard, -0.2 + side * 0.1);
        this.turn("Hind" + side, guard, 0.26 - side * 0.12);
        this.at("Ear" + side).rotation.x -= 0.34 * growl;
      }
      this.at("Tail").rotation.x = mix(this.at("Tail").rotation.x, -0.35, 0.7 * growl);
    }
    // The light takes hold of him and he throws his head back.
    const cry = inFall > 0 ? span(now, c.ready - 0.75, c.ready - 0.35, c.ready + 0.3, c.ready + 0.8) : 0;
    this.at("Muzzle").rotation.x -= 0.62 * cry;
    this.at("Jaw").rotation.x = max(this.at("Jaw").rotation.x, 0.5 * cry);
    if (act === "cut") {
      // He stretches out beside her, forelegs reaching, and gathers them to land.
      const fly = span(now, beats.cut.leap, beats.cut.leap + 0.3, beats.cut.land - 0.7, beats.cut.land - 0.05);
      const fall = smooth(now, beats.cut.peak, beats.cut.sever + 0.4);
      dog.rotation.x = mix(dog.rotation.x, mix(-0.42, 0.3, fall), fly);
      for (const side of [-1, 1]) {
        this.turn("Fore" + side, fly, -1.25 + side * 0.14 + 0.35 * fall);
        this.turn("Hind" + side, fly, 1.15 - side * 0.12 - 0.3 * fall);
        this.turn("Ear" + side, fly, -0.75);
      }
      // One roar with the stroke.
      const roar = span(now, beats.cut.peak, beats.cut.peak + 0.25, beats.cut.sever + 0.5, beats.cut.sever + 0.9);
      this.at("Jaw").rotation.x = max(this.at("Jaw").rotation.x, 0.75 * roar);
      this.at("Muzzle").rotation.x -= 0.25 * roar;
      if (roar > 0.3) this.at("BiteTeeth").visible = true;
    }
    const caught = s.time - f.caughtAt;
    if (caught < 1.1) {
      const k = span(caught, 0, 0.12, 0.6, 1.1);
      this.at("Muzzle").rotation.x -= 0.55 * k;
      this.at("Jaw").rotation.x = max(this.at("Jaw").rotation.x, 0.45 * k);
    }
    // He comes round the far side of the little one, so neither face hides the other.
    dog.position.z -= 0.72 * ease("beside", act === "free" ? smooth(now, 0.6, 2.4) : 0, 5);
    if (act !== "free") return;
    const b = beats.free;
    const near = calm ? 1 : 0.2;
    const sniff = span(now, b.sniff, b.sniff + 0.4, b.lick - 0.2, b.lick + 0.1) * near;
    const lick = span(now, b.lick, b.lick + 0.3, b.sprout - 0.35, b.sprout) * near;
    const wonder = smooth(now, b.sprout, b.sprout + 0.5);
    const muzzle = this.at("Muzzle").rotation;
    // Three quick breaths and a pause, nose travelling over him.
    const nose = sin(t * 23) * max(0, sin(t * 4.2));
    muzzle.x += sniff * (0.3 + 0.045 * nose + 0.13 * sin(t * 2.1));
    muzzle.y += sniff * 0.12 * sin(t * 2.9);
    dog.rotation.x += 0.07 * sniff;
    // Each lick starts under the chin and finishes at the brow.
    const beat = (t * 1.75) % 1;
    const sweep = smooth(beat, 0.1, 0.55),
      back = smooth(beat, 0.62, 1);
    muzzle.x += lick * (0.34 - 0.62 * sweep * (1 - back));
    muzzle.y += lick * 0.08 * sin(t * 1.3);
    const out = lick * span(beat, 0.02, 0.2, 0.55, 0.8);
    this.at("Jaw").rotation.x = max(this.at("Jaw").rotation.x, 0.34 * lick * (0.4 + 0.6 * out));
    this.tongue.visible = out > 0.02;
    this.tongue.scale.set(0.062, 0.018, 0.05 + 0.12 * out);
    this.tongue.rotation.set(0.35 - 0.95 * sweep, 0, 0);
    dog.position.y += 0.018 * abs(sin(t * 11)) * lick;
    // Then he tilts his head at the flower.
    muzzle.z = 0.3 * wonder;
    muzzle.x += 0.06 * wonder + 0.03 * cos(t * 2) * wonder;
  }
}
