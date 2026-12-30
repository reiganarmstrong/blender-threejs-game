import * as T from "three";
import { DawnMaterial, kindle, kindling, winds, type Kind, type Role } from "./DawnLight";
import { Stroke } from "./DawnStrokes";
import { Motes } from "./Flora";
import { spare } from "./Eclipse";
import { beats } from "./Finale";
import { glow } from "./World";
import { clamp, type Simulation } from "./Simulation";

const { sin, cos, PI, abs, max } = Math;
const smooth = T.MathUtils.smoothstep;
const petals = [0xff7a8e, 0xffb38a, 0xffe0a6, 0xff5a7c];
// Where her light meets his dark. It crosses the arena as she pushes.
export function clashPoint(s: Simulation) {
  const k = 0.3 + 0.6 * smooth(s.finale.push, 0, 1);
  return { x: s.x + (s.boss.x - s.x) * k, y: T.MathUtils.lerp(s.y + 1.35, s.boss.y, k) };
}
// The end of the blossoming blade, in the space of the stick.
const bladeTip = new T.Vector3(0, 1.22, 1.13);
const prints = 14;

// Make the everyday paint able to turn to light. Run it before anything else keeps hold of the materials.
export function repaint(hero: T.Object3D, dog: T.Object3D) {
  const paint = { girl: kindling(), hound: kindling(), wood: kindling() };
  // Parts share one paint. Each role gets its own, so the coat can turn to sky and the boots to gold.
  const role = (name: string): Role =>
    name === "StickPaint" ? "stick" : name === "WandererPaint" ? "coat" : name === "HeadPaint" ? "hat" : /Mane|Fringe/.test(name) ? "hair" : /Arm/.test(name) ? "arm" : /Leg|Boot/.test(name) ? "leg" : /Rose/.test(name) ? "bloom" : "face";
  for (const root of [hero, dog]) {
    const made = new Map<string, T.Material>();
    root.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      const part = root === dog ? "hound" : role(o.name);
      const key = o.material.uuid + part;
      if (!made.has(key)) made.set(key, kindle(o.material, part, part === "hound" ? paint.hound : part === "stick" ? paint.wood : paint.girl));
      o.material = made.get(key);
    });
  }
  return paint;
}

// The dawn form. Everything grows out of the everyday pair, joint by joint, so there is no moment
// when one model is swapped for another, and the same light can run backwards in the morning.
export class Radiance extends T.Group {
  readonly heart = new T.Vector3(); // Where her light sits.
  private parts: Record<string, T.Mesh<T.BufferGeometry, DawnMaterial>> = {};
  private motes = new Motes();
  private halo = glow(0xff9a62, 1, 0);
  private bright = glow(0xffc47a, 1, 0);
  private warm = glow(0xff8a4a, 1, 0);
  private gift = glow(0xffd590, 1, 0);
  private crescents = [0, 1, 2, 3].map(() => ({ stroke: new Stroke("crescent"), born: -99, x: 0, y: 0, face: 1, tilt: 0, size: 1 }));
  private great = new Stroke("crescent").bare();
  private beam = new Stroke("beam").bare();
  private wreath = new Stroke("wreath", true);
  private streak = new Stroke("streak");
  private paws = Array.from({ length: prints }, () => ({ stroke: new Stroke("print", true), born: -99 }));
  private paw = 0;
  private trod = 0;
  private swing = 0;
  private light = 0;
  private spread = 0.5;
  private flare = 0;
  private flap = 0;
  private drip = 0;
  private from = { x: 0, y: 0, at: -99 };
  private dashing = false;
  private caught = -99;
  private wrapped = -99;
  private stick: T.Object3D;
  private last = 0;
  constructor(
    model: T.Group,
    private hero: T.Object3D,
    private dog: T.Object3D,
    private paint: ReturnType<typeof repaint>,
  ) {
    super();
    const at = (root: T.Object3D, name: string) => root.getObjectByName(name)!;
    this.stick = at(hero, "Stick");
    const grow = (kind: Kind, name: string, joint: T.Object3D, key = name) => {
      const source = model.getObjectByName(name) as T.Mesh;
      const geometry = source.geometry;
      geometry.setAttribute("spine", geometry.attributes._spine ?? geometry.attributes.spine);
      const mesh = new T.Mesh(geometry, new DawnMaterial(kind));
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.name = key;
      joint.add(mesh);
      this.parts[key] = mesh;
      return mesh;
    };
    grow("hair", "DawnHair", at(hero, "Head"));
    grow("crown", "DawnCrown", at(hero, "Head"));
    grow("gown", "DawnGown", hero);
    for (const side of [-1, 1]) {
      const wing = grow("wing", "DawnWing" + side, hero);
      wing.position.set(side * 0.075, 1.0, -0.235);
      wing.scale.setScalar(1.26);
      wing.material.uniforms.side.value = side;
    }
    grow("blade", "DawnStaff", this.stick);
    grow("mane", "DawnMane", dog);
    grow("mane", "DawnAntlers", at(dog, "Muzzle"));
    grow("mane", "DawnTail", at(dog, "Tail"));
    for (const leg of ["Fore1", "Fore-1", "Hind1", "Hind-1"]) grow("mane", "DawnPaw", at(dog, leg), "DawnPaw" + leg);

    for (const c of this.crescents) this.add(c.stroke);
    for (const p of this.paws) this.add(p.stroke);
    this.halo.renderOrder = -1;
    this.add(this.great, this.beam, this.wreath, this.streak, this.halo, this.bright, this.warm, this.gift, this.motes);
    spare(this);
  }
  // The blade's end, blended from the stick's while it grows.
  tip(plain: T.Vector3) {
    return plain.lerp(bladeTip, smooth(this.light, 0.05, 0.34));
  }
  get lit() {
    return this.light;
  }
  empty() {
    this.motes.empty();
    for (const c of [...this.crescents, ...this.paws]) c.born = -99;
    this.from.at = this.caught = this.wrapped = -99;
  }
  update(s: Simulation, t: number, dt: number, pose: { stream: number; rise: number; trail: number }) {
    const { finale } = s,
      { hero, dog } = this;
    const L = finale.light,
      change = L - this.light;
    if (s.time < this.last || abs(s.x - this.heart.x) > 9) this.empty();
    this.last = s.time;
    this.light = L;
    hero.updateMatrixWorld();
    dog.updateMatrixWorld();
    const floor = s.ground ? s.floor(s.ground, s.x) : Math.min(winds.foot.value, s.y);
    const surge = sin(PI * L);
    winds.t.value = t;
    winds.stream.value = pose.stream;
    winds.rise.value = pose.rise + 0.34 * surge;
    winds.trail.value = pose.trail;
    winds.foot.value = floor;
    this.heart.set(s.x, s.y + 1, 0.4);

    // The order of the change: stick, coat from the boots up, gown, hair, crown and wings.
    // His sweater catches from the tail, then paws, plume, mane and antlers.
    const set = (name: string, from: number, to: number) => {
      const part = this.parts[name];
      const g = L >= 1 ? 1 : smooth(L, from, to);
      part.visible = g > 0;
      part.material.uniforms.grow.value = g;
      part.material.uniforms.flash.value = 0.5 * surge * (1 - smooth(L, to - 0.1, to + 0.12));
      return part.material.uniforms;
    };
    set("DawnStaff", 0.02, 0.34);
    const gown = set("DawnGown", 0.2, 0.7);
    set("DawnHair", 0.38, 0.88);
    set("DawnCrown", 0.52, 0.94);
    set("DawnTail", 0.22, 0.58);
    for (const leg of ["Fore1", "Fore-1", "Hind1", "Hind-1"]) set("DawnPaw" + leg, 0.24, 0.6);
    set("DawnMane", 0.4, 0.86);
    set("DawnAntlers", 0.54, 0.98);
    for (const k of Object.values(this.paint)) {
      k.lit.value = L;
      k.gloom.value = finale.gloom;
      k.ground.value = floor;
    }
    this.paint.girl.axis.value.set(0, 1, 0, s.y);
    this.paint.girl.seam.value = L >= 1 ? 9 : -0.25 + 2.7 * smooth(L, 0.08, 0.76);
    const along = new T.Vector3(0, 0, 1).applyQuaternion(dog.quaternion);
    this.paint.hound.axis.value.set(along.x, along.y, along.z, along.dot(dog.position));
    this.paint.hound.seam.value = L >= 1 ? 9 : -0.8 + 2.2 * smooth(L, 0.14, 0.64);
    this.paint.wood.seam.value = 2.2 * smooth(L, 0, 0.3);

    const ease = (now: number, goal: number, rate: number) => now + (goal - now) * (1 - Math.exp(-dt * rate));
    const air = !s.ground,
      dash = s.dash > 0,
      kneeling = finale.act === "fall" && finale.time > beats.fall.knock && finale.time < beats.fall.rise + 0.3;
    // Half open at rest, swept back at a run, wide in the air.
    const swinging = s.swing > 0 || s.special > 0 || finale.act === "clash";
    const run = clamp(abs(s.vx) / 5.3, 0, 1);
    const wide = dash ? 0.3 : air ? (s.vy > 0 ? 1.12 : 0.98) : swinging ? 0.92 : kneeling ? 0.35 + 0.8 * smooth(L, 0.7, 1) : s.resting ? 0.34 : 0.74 - 0.2 * run;
    this.spread = ease(this.spread, wide, air || dash ? 13 : 5);
    this.flap = ease(this.flap, dash ? 1.05 : air ? 0.32 - clamp(s.vy / 11, -1, 1) * 0.42 : 0.3 + 0.38 * run + 0.045 * sin(t * 1.7), 11);
    this.flare = ease(this.flare, (kneeling ? 0.2 : 0) + (air ? 0.07 : 0) + 0.05 * +swinging + 0.1 * surge, 6);
    gown.flare.value = this.flare;
    for (const side of [-1, 1]) {
      const u = set("DawnWing" + side, 0.56, 1);
      u.spread.value = this.spread * (0.3 + 0.7 * smooth(L, 0.6, 0.98));
      u.bend.value = -0.1 - 0.3 * pose.stream + clamp(s.vy / 11, -1, 1) * -0.16;
      this.parts["DawnWing" + side].rotation.set(-0.12, side * this.flap, 0);
    }
    this.strokes(s, t, dt, L);
    this.glows(s, t, L, surge);
    this.shed(s, dt, L, change, surge);
    this.motes.update(dt);
  }
  private point(o: T.Object3D, x: number, y: number, z: number) {
    return o.localToWorld(new T.Vector3(x, y, z));
  }
  private strokes(s: Simulation, t: number, dt: number, L: number) {
    const { finale } = s,
      now = s.time;
    const able = L > 0.95;
    // Every swing throws a young moon ahead of her.
    if (able && s.swing > Math.max(0, this.swing) + 1e-6) {
      const c = this.crescents.reduce((a, b) => (a.born < b.born ? a : b));
      const last = s.combo === 3;
      Object.assign(c, { born: now + 0.05, x: s.x, y: s.y + 1, face: s.face, tilt: s.combo === 2 ? 0.42 : last ? 0 : -0.42, size: last ? 1.75 : 1.28 });
    }
    this.swing = s.swing;
    for (const c of this.crescents) {
      const age = (now - c.born) / 0.46;
      if (!c.stroke.show(age, c.born % 7)) continue;
      const fly = 1 - (1 - age) ** 2;
      c.stroke.position.set(c.x + c.face * (0.15 + 3.1 * fly), c.y + 0.12 * fly, 0.62);
      c.stroke.scale.set(c.face * c.size * (0.62 + 0.4 * fly), c.size * (0.8 + 0.3 * fly), 1);
      c.stroke.rotation.z = c.tilt * c.face * (1 - 0.5 * age);
    }
    // The stroke that ends it. It opens above her blade and passes right through him.
    const cut = beats.cut;
    const age = finale.act === "cut" ? (finale.time - cut.sever + 0.32) / 1.15 : -1;
    if (this.great.show(age, 3.1, 1)) {
      const open = 1 - (1 - clamp(age / 0.45, 0, 1)) ** 3;
      const aim = Math.atan2(s.boss.y + 1.2 - (s.y + 1), s.boss.x - s.x);
      this.great.scale.set(2.6 + 3 * open, 2.8 + 3.9 * open, 1);
      this.great.position.set(s.boss.x - 5.6 + 4.2 * open + 4 * age * age, s.boss.y + 1.9 - 0.6 * open, 1.2);
      this.great.rotation.z = clamp(aim, -0.5, 0.3) - 0.34 + 0.5 * open;
    }
    const clash = finale.act === "clash" ? smooth(finale.time, 1.15, 1.7) : finale.act === "cut" ? 1 - smooth(finale.time, 0, 0.12) : 0;
    this.beam.visible = clash > 0.01 && able;
    if (this.beam.visible) {
      const from = this.point(this.stick, bladeTip.x, bladeTip.y, bladeTip.z),
        to = clashPoint(s);
      const dx = (to.x - from.x) * (finale.act === "clash" ? smooth(finale.time, 1.15, 1.45) : 1),
        dy = to.y - from.y,
        long = Math.hypot(dx, dy);
      this.beam.position.set(from.x + dx / 2, from.y + dy / 2, 0.5);
      this.beam.rotation.z = Math.atan2(dy, dx);
      this.beam.scale.set(long / 2, 2, 1);
      this.beam.material.uniforms.size.value.set(long, 2);
      this.beam.material.uniforms.age.value = clash * (0.86 + 0.24 * finale.push + 0.3 * finale.effort);
    }
    // The hound's light closes round her when her last heart would have gone.
    if (finale.caughtAt !== this.caught) {
      this.caught = finale.caughtAt;
      if (now - this.caught < 0.2) {
        this.wrapped = this.caught;
        const nose = this.point(this.dog, 0, 1, 0.4);
        this.motes.burst(34, (i, a) => ({
          x: nose.x, y: nose.y, z: 0.5, vx: (s.x - nose.x) * 2.4 + cos(a) * 1.5, vy: 1.6 + sin(a) * 1.8, drag: 2.2, size: i % 3 ? 0.09 : 0.06,
          life: 0.8 + 0.1 * (i % 6), color: petals[i % 4], look: i % 3 ? "petal" : "spark", spin: i % 2 ? 6 : -5, delay: 0.012 * i,
        }));
      }
    }
    if (L >= 1 && this.wrapped < 0 && finale.act === "fall") this.wrapped = now;
    if (this.wreath.show((now - this.wrapped) / 1.25, 0)) {
      this.wreath.position.set(s.x, s.y + 1.05, -0.5);
      this.wreath.scale.setScalar(2.2);
    }
    const dash = s.dash > 0 && able;
    if (dash && !this.dashing) this.from = { x: s.x - s.face * 0.4, y: s.y + 0.95, at: now };
    this.dashing = dash;
    if (dash) this.from.at = now;
    if (this.streak.show((now - this.from.at) / 0.5 + 0.001, 2)) {
      if (dash || this.streak.userData.x === undefined) this.streak.userData.x = s.x + s.face * 0.3;
      const x = this.streak.userData.x as number,
        long = x - this.from.x;
      this.streak.position.set(this.from.x + long / 2, this.from.y, -0.4);
      this.streak.scale.set(long / 2, 0.95, 1);
      this.streak.material.uniforms.size.value.set(abs(long), 1);
    }
    // His paws leave light in the moss.
    const { dog } = s;
    if (able && s.ground && dog.pounce <= 0 && abs(dog.y - s.floor(s.ground, dog.x)) < 0.1 && abs(dog.x - this.trod) > 0.4) {
      const p = this.paws[this.paw++ % prints];
      this.trod = dog.x;
      p.born = now;
      p.stroke.position.set(dog.x - dog.face * 0.1, s.floor(s.ground, dog.x) + 0.05, this.dog.position.z + (this.paw % 2 ? 0.2 : -0.13));
      p.stroke.rotation.set(-PI / 2, 0, 0);
      p.stroke.scale.set(0.2 * dog.face, 0.17, 1);
    }
    for (const p of this.paws) p.stroke.show((now - p.born) / 2.6);
    // The spirit gives its light: a spark that swings out and falls into her stick.
    const g = finale.act === "fall" ? (finale.time - beats.fall.gift + 0.25) / 0.95 : -1;
    this.gift.visible = g > 0 && g < 1.3;
    if (this.gift.visible) {
      const k = clamp(g, 0, 1) ** 1.7;
      const tip = this.point(this.stick, 0, 0.5, 0.6);
      const x = T.MathUtils.lerp(s.x - 0.75, tip.x, k) + 0.7 * sin(k * PI) * (1 - k),
        y = T.MathUtils.lerp(s.y + 2.75, tip.y, k) + 0.35 * sin(k * PI);
      this.gift.position.set(x, y, 0.75);
      this.gift.material.opacity = smooth(g, 0, 0.2) * (1 - smooth(g, 1, 1.3));
      this.gift.scale.setScalar(1 + 0.2 * sin(t * 13) + 1.6 * smooth(g, 0.95, 1.2));
      if (dt > 0) this.motes.drift({ x, y, z: 0.7, vx: sin(t * 40) * 0.4, vy: cos(t * 31) * 0.3, size: 0.07, life: 0.7, color: 0xffd48a });
    }
  }
  private glows(s: Simulation, t: number, L: number, surge: number) {
    const breath = 1 + 0.05 * sin(t * 2.1);
    const { hero, dog } = this;
    this.halo.visible = this.bright.visible = this.warm.visible = L > 0;
    if (!L) return;
    this.halo.position.set(hero.position.x, hero.position.y + 1.15, -0.9);
    this.halo.scale.setScalar((4.4 + 2.4 * surge) * breath);
    this.halo.material.opacity = 0.2 * L + 0.35 * surge;
    this.warm.position.set(dog.position.x + 0.2 * s.dog.face, dog.position.y + 0.95, dog.position.z - 0.5);
    this.warm.scale.setScalar(3 * breath);
    this.warm.material.opacity = 0.2 * smooth(L, 0.3, 0.9);
    this.bright.position.copy(this.point(this.stick, 0, 0.8, 0.86));
    this.bright.position.z += 0.2;
    this.bright.scale.setScalar((1.5 + 1.8 * surge) * breath + 0.6 * s.finale.effort);
    this.bright.material.opacity = 0.34 * smooth(L, 0, 0.2) + 0.3 * surge;
  }
  // Petals drift from hair, gown and blade, pour off while the form takes hold, and carry it away at dawn.
  private shed(s: Simulation, dt: number, L: number, change: number, surge: number) {
    if (!L || dt <= 0) return;
    const leaving = change < 0;
    this.drip += dt * (4.5 * L + 7 * clamp(abs(s.vx) / 5.3, 0, 1) * L + (s.dash > 0 ? 50 : 0) + (change ? 46 * surge : 0));
    const from: [T.Object3D, number, number, number][] = [
      [this.parts.DawnHair, 0.3, -0.75, -0.6],
      [this.parts.DawnGown, 0.42, 0.42, -0.25],
      [this.parts.DawnStaff, 0, 0.8, 0.85],
      [this.parts.DawnMane, 0.2, 1.05, 0.1],
      [this.parts.DawnWing1, 0.6, 0.5, -0.15],
    ];
    for (; this.drip > 1; this.drip--) {
      const k = Math.floor(Math.random() * 97),
        [part, x, y, z] = from[k % from.length];
      const at = this.point(part, x * (Math.random() * 2 - 1), y + (Math.random() - 0.5) * 0.4, z + (Math.random() - 0.5) * 0.3);
      const petal = k % 4 > 0;
      this.motes.drift({
        x: at.x, y: max(at.y, s.y + 0.1), z: at.z > 0 ? 0.75 : at.z,
        vx: -s.vx * 0.08 - s.face * 0.25 + (Math.random() - 0.5) * 0.8,
        vy: leaving ? 0.7 + Math.random() * 1.3 : change > 0 ? 0.9 + Math.random() * 1.8 : 0.1 + Math.random() * 0.35,
        fall: leaving ? -0.25 : change > 0 ? 0.5 : 0.22, drag: 0.7, size: petal ? 0.045 + Math.random() * 0.045 : 0.05,
        life: 1.3 + Math.random() * 1.4, color: petals[k % 4], look: petal ? "petal" : "spark", spin: k % 2 ? 2.4 : -2,
      });
    }
  }
}
