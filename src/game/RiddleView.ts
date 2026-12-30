import * as T from "three";
import { BoonView, emblem, gifts } from "./Boons";
import { noise } from "./ElementNoise";
import { Growth, Motes, Rays, living, lotus, type Knot, type Living, type Ray } from "./Flora";
import { colorsAt } from "./Forest";
import { giftDelay, phrase, type Basin, type Bells, type Hound, type Mirrors, type Pods, type Riddle, type Stars } from "./Riddles";
import { clamp, palette, Simulation } from "./Simulation";
import { glow } from "./World";

const { sin, cos, PI, abs, max, min, exp } = Math;
const { smoothstep, lerp } = T.MathUtils;
// How strongly something that happened at `at` still rings.
const echo = (s: Simulation, at: number, decay: number) => (s.time < at ? 0 : exp(-(s.time - at) * decay));
interface Scenery {
  group: T.Group;
  update(s: Simulation, r: Riddle, t: number, dt: number): void;
}
type Paints = Record<"deep" | "bark" | "shade" | "moss" | "leaf" | "bloom" | "light", T.Color>;
const paints = (x: number): Paints => {
  const [deep, bark, shade, moss, leaf, , bloom, light] = colorsAt(x);
  return { deep, bark, shade, moss, leaf, bloom, light };
};
// Uplift the grove's own bark so the piece stands clear of the trunks behind it.
const lit = (c: T.Color, k: number) => c.clone().multiplyScalar(1 + k * 2.2);

// High enough to hide where vines and light come from, even on a tall screen.
const canopy = 28;
// Roots grip the bank around a point, each with its own bend.
function roots(g: Growth, c: Paints, n: number, reach: number, thick: number, x = 0, y = 0, z = 0) {
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.3 * g.rand()) / n) * 2 * PI, d = reach * (0.7 + 0.5 * g.rand());
    g.limb(
      [[x, y + thick * 2.2, z, thick], [x + cos(a) * d * 0.45, y + thick * 1.6, z + sin(a) * d * 0.3, thick * 0.8], [x + cos(a) * d, y - 0.12, z + sin(a) * d * 0.5, thick * 0.25]],
      c.deep, lit(c.bark, 0.12), 7, 9,
    );
  }
}
function tuft(g: Growth, c: Paints, n: number, size: number, x = 0, y = 0, z = 0) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * PI + g.rand(), h = size * (0.7 + 0.5 * g.rand());
    g.leaf(x, y, z, cos(a) * h, h * (0.35 + 0.5 * g.rand()), sin(a) * h * 0.6 + 0.1, h * 0.2, 0.35, c.shade, i % 3 ? c.moss : c.leaf);
  }
}
// A climbing vine with paired leaves.
function vine(g: Growth, c: Paints, points: Knot[], leaves: number, size = 0.26, bright = 0.1) {
  g.limb(points, c.deep, lit(c.bark, bright), 7);
  const path = new T.CatmullRomCurve3(points.map(([x, y, z]) => new T.Vector3(x, y, z)));
  for (let i = 0; i < leaves; i++) {
    const p = path.getPoint((i + 0.6) / (leaves + 0.4)), d = i % 2 ? 1 : -1, h = size * (0.7 + 0.6 * g.rand());
    g.leaf(p.x, p.y, p.z, d * h, h * (0.6 - 1.2 * g.rand()), 0.35 * h, h * 0.27, 0.3, c.shade, i % 3 ? c.moss : c.leaf);
  }
}

// The flower that keeps a gift, from sleep to thanks.
class Bed {
  readonly group = new T.Group();
  private bud: ReturnType<typeof lotus>;
  private gift: T.Mesh<T.BufferGeometry, Living>;
  private shade: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>;
  private halo: T.Sprite;
  private rays = new T.Group();
  private z = -0.72;
  constructor(r: Riddle, private motes: Motes) {
    const c = paints(r.flower.x), look = gifts[r.boon];
    const g = new Growth(r.flower.x);
    roots(g, c, 7, 1.05, 0.1);
    g.limb([[0, -0.2, 0, 0.17], [0.05, 0.25, 0, 0.12], [0, 0.62, 0, 0.13]], c.shade, c.leaf, 9);
    for (const [a, h] of [[0.2, 1.1], [2.9, 1.15], [1.2, 0.8], [4.1, 0.75], [5.4, 0.8]])
      g.leaf(0, 0.12, 0, cos(a) * h, 0.42, sin(a) * h * 0.55 + 0.12, 0.27, 0.36, c.shade, lit(c.leaf, 0.05));
    this.bud = lotus(new T.Color(look.color).getHex());
    this.bud.position.y = 0.55;
    const shape = emblem(r.boon);
    this.gift = new T.Mesh(shape, living({ glow: look.color, gloss: 0.8, through: 0.3 }));
    const position = shape.attributes.position;
    const [dark, pale] = [new T.Color(look.color), new T.Color(look.light)];
    const tint = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) dark.clone().lerp(pale, clamp(position.getY(i) + 0.42 + position.getZ(i) * 2, 0, 1)).toArray(tint, i * 3);
    shape.setAttribute("color", new T.BufferAttribute(tint, 3));
    // Its silhouette shows through the closed petals.
    this.shade = new T.Mesh(shape, new T.MeshBasicMaterial({ color: look.color, transparent: true, opacity: 0.3, blending: T.AdditiveBlending, depthTest: false, depthWrite: false }));
    this.shade.renderOrder = 2;
    this.halo = glow(new T.Color(look.color).getHex(), 1, 0.6);
    for (let i = 0; i < 9; i++) {
      const ray = new T.Mesh(rayShape, new T.MeshBasicMaterial({ color: look.light, transparent: true, opacity: 0.2, blending: T.AdditiveBlending, depthWrite: false }));
      ray.rotation.z = (i / 9) * 2 * PI;
      ray.scale.set(0.8 + 0.4 * (i % 2), 1 + 0.35 * (i % 3), 1);
      this.rays.add(ray);
    }
    const plant = g.mesh();
    plant.position.z = this.bud.position.z = this.z;
    this.group.add(plant, this.bud, this.shade, this.halo, this.rays, this.gift);
    this.group.position.set(r.flower.x, r.flower.y, 0);
  }
  private burst = -9;
  private thanked = -9;
  update(s: Simulation, r: Riddle, t: number) {
    const age = r.solved ? s.time - r.solvedAt : -1;
    const open = r.solved ? smoothstep(age, 0.05, giftDelay + 0.35) : 0;
    const look = gifts[r.boon], hue = new T.Color(look.color).getHex(), pale = new T.Color(look.light).getHex();
    const u = this.bud.material.uniforms;
    const pulse = 0.5 + 0.5 * sin(t * 1.7);
    // Once the gift is gone the flower settles, half open and content.
    const spent = r.taken ? smoothstep(s.time - r.takenAt, 0, 2) : 0;
    u.open.value = open * (1 - 0.16 * spent);
    u.t.value = t;
    u.heart.value = r.solved ? lerp(1.5, 0.35, spent) : 0.55 + 0.4 * pulse;
    this.bud.rotation.set(lerp(0.12, 0.6, open), 0.25 * sin(t * 0.4), 0.05 * sin(t * 0.9) + 0.09 * sin(age * 21) * (age > 0 ? exp(-age * 4) : 0));
    this.bud.scale.setScalar(1.08 + 0.03 * pulse * (1 - open));
    const up = r.rise(s.time), away = r.taken ? clamp((s.time - r.takenAt) / 0.45, 0, 1) : 0;
    const showing = r.solved && up > 0 && away < 1;
    this.gift.visible = this.halo.visible = this.rays.visible = showing;
    this.shade.visible = age < 0.4;
    this.shade.position.set(0, 1.44 + 0.03 * sin(t * 1.7), this.z + 0.5);
    this.shade.scale.setScalar(0.6);
    this.shade.material.opacity = (0.2 + 0.2 * pulse) * (1 - open);
    if (showing) {
      const y = r.gift.y - r.flower.y;
      const size = (0.45 + 0.42 * up) * (1 - away * away);
      this.gift.position.set(lerp(0, s.x - r.flower.x, away), y + away * (s.y + 1 - r.gift.y), lerp(this.z, 0.55, up));
      this.gift.rotation.y = 0.75 * sin(t * 1.5) + (1 - up) * 6 + away * 5;
      this.gift.scale.setScalar(size);
      this.gift.material.uniforms.glow.value = 0.12 + 0.12 * pulse;
      this.halo.position.copy(this.gift.position).setZ(this.gift.position.z - 0.3);
      this.halo.scale.setScalar(3.1 * size + 0.3 * pulse);
      this.rays.position.copy(this.halo.position);
      this.rays.rotation.z = t * 0.24;
      this.rays.scale.setScalar(up * (1 - away) * (1 + 0.06 * pulse));
    }
    const { x, y } = r.flower;
    if (r.solvedAt !== this.burst) {
      this.burst = r.solvedAt;
      if (r.solved && age < 0.2) {
        this.motes.drift({ x, y: y + 1.3, size: 0.6, grow: 5, life: 0.9, color: pale, look: "ring", z: this.z });
        this.motes.burst(34, (i, a) => ({ x: x + cos(a) * 0.35, y: y + 1.1, z: this.z + 0.5 * sin(a), vx: cos(a) * (0.8 + (i % 5) * 0.55), vy: 1.4 + (i % 7) * 0.6, fall: 1.4, drag: 1.1, size: i % 4 ? 0.07 : 0.12, life: 1.2 + 0.2 * (i % 6), color: i % 3 ? hue : 0xffdcea, look: i % 4 ? "spark" : "petal", spin: 3, delay: 0.035 * i }));
      }
    }
    if (r.takenAt !== this.thanked) {
      this.thanked = r.takenAt;
      if (r.taken && s.time - r.takenAt < 0.2) {
        this.motes.drift({ x: s.x, y: s.y + 0.95, size: 0.5, grow: 5, life: 0.75, color: pale, look: "ring" });
        this.motes.burst(30, (i, a) => ({ x: s.x + cos(a) * 1.7, y: s.y + 0.95 + sin(a) * 1.7, z: 0.6, vx: -cos(a) * 3.4, vy: -sin(a) * 3.4 + 0.5, drag: 1.4, size: 0.07 + 0.02 * (i % 3), life: 0.6 + 0.05 * (i % 6), color: i % 3 ? hue : pale }));
      }
    }
  }
}
const rayShape = new T.BufferGeometry();
{
  // A wedge of light that thins to nothing.
  rayShape.setAttribute("position", new T.Float32BufferAttribute([0, 0.2, 0, -0.085, 0.75, 0, 0.085, 0.75, 0, 0, 1.25, 0], 3));
  rayShape.setIndex([0, 2, 1, 1, 2, 3]);
}

const bellHues = [0x5a7dff, 0xb06bff, 0xff7fc4, 0xffc66b];
function bells(r: Bells, motes: Motes): Scenery {
  const group = new T.Group(), c = paints(r.flower.x), g = new Growth(5);
  const { x, y } = r.flower;
  group.position.set(x, y, -0.5);
  const arch: Knot[] = [[-6.5, -0.35, -0.2, 0.3], [-6.35, 1.3, -0.15, 0.2], [-5.7, 3.1, -0.05, 0.16], [-3.9, 4.7, 0, 0.135], [-1, 5.45, 0, 0.115], [2.2, 5.3, 0, 0.09], [4.6, 4.35, 0, 0.065], [5.7, 3.7, 0.05, 0.04], [6.15, 4, 0.1, 0.03], [5.9, 4.35, 0.1, 0.018], [5.65, 4.15, 0.1, 0.01]];
  vine(g, c, arch, 26, 0.55, 0.2);
  roots(g, c, 6, 1.15, 0.13, -6.5, 0, -0.2);
  tuft(g, c, 9, 0.8, -6.4, 0.05, 0.1);
  // A second shoot winds round the first and gives the arch its age.
  g.limb(arch.slice(0, 6).map(([ax, ay, , w], i) => [ax + 0.2 * sin(i * 2.4), ay + 0.16 * cos(i * 2.4), 0.16 * cos(i * 2.4), w * 0.42] as Knot), c.deep, c.moss, 6);
  const path = new T.CatmullRomCurve3(arch.map(([ax, ay, az]) => new T.Vector3(ax, ay, az)));
  const spots = path.getPoints(160).filter((p, i) => i > 30 && p.x < 5.8);
  const stem = living({ glow: 0x9ffff0 });
  group.add(g.mesh(stem));
  const flowers = r.bells.map((b, i) => {
    const bx = b.x - x, by = b.y - y + 0.5 * b.size;
    const top = spots.reduce((a, p) => (abs(p.x - bx) < abs(a.x - bx) ? p : a));
    const hang = new T.Group(), cup = new T.Group();
    hang.position.copy(top);
    const drop = top.y - by, h = new Growth(i + 2);
    vine(h, c, [[0, 0, 0, 0.035], [0.05, -drop * 0.5, 0.04, 0.026], [0, -drop, 0, 0.034]], Math.ceil(drop * 2.2), 0.24, 0.25);
    cup.position.y = -drop;
    const hue = new T.Color(bellHues[i]);
    const petals = living({ glow: bellHues[i], gloss: 0.4, through: 0.12 });
    const bell = new Growth(i).shell([[0.03, 0.02], [0.16, -0.02], [0.27, -0.16], [0.315, -0.38], [0.34, -0.6], [0.43, -0.8], [0.6, -0.95], [0.64, -0.97]], hue.clone().multiplyScalar(0.16), hue.clone().lerp(new T.Color(0xffffff), 0.16), 36, 6, 0.13).mesh(petals);
    const green = new Growth(i + 9);
    for (let k = 0; k < 5; k++) green.leaf(0, 0.03, 0, sin(k * 1.26) * 0.4, -0.16, cos(k * 1.26) * 0.4, 0.1, 0.5, c.shade, c.leaf);
    // The clapper is a drop of light.
    const tongue = new T.Group();
    const wick = new Growth(i).limb([[0, 0, 0, 0.02], [0, -0.7, 0, 0.018]], hue, 0xfff4cf, 5).shell([[0.02, -0.7], [0.1, -0.78], [0.12, -0.9], [0.07, -1.02], [0.01, -1.05]], 0xfff4cf, 0xffffff, 12).mesh(living({ glow: 0xfff0b8, through: 0.9 }));
    const shine = glow(bellHues[i], 1.5, 0.5);
    shine.position.set(0, -0.85, 0.35);
    tongue.add(wick);
    cup.add(bell, green.mesh(), tongue, shine);
    cup.scale.setScalar(b.size);
    hang.add(h.mesh(), cup);
    group.add(hang);
    return { hang, cup, petals, tongue, shine, heard: -9 };
  });
  return {
    group,
    update(s, riddle, t) {
      const r = riddle as Bells;
      const wrong = echo(s, r.wrongAt, 2.6);
      stem.uniforms.glow.value = 0.1 * echo(s, r.solvedAt, 0.4);
      flowers.forEach((f, i) => {
        const b = r.bells[i], age = s.time - b.rung, ring = exp(-age * 1.9) * b.force;
        const answered = r.solved || phraseHas(r, i);
        const swing = b.away * 0.62 * sin(age * (6.4 + i * 1.1)) * ring;
        f.hang.rotation.z = 0.014 * sin(t * 1.1 + i * 2) + swing * 0.12 + 0.03 * wrong * sin(s.time * 47 + i);
        f.cup.rotation.z = 0.05 * sin(t * 1.3 + i * 1.4) + swing + 0.12 * wrong * sin(s.time * 41 + i * 2);
        f.tongue.rotation.z = -1.25 * b.away * 0.5 * sin(age * (6.4 + i * 1.1) - 0.8) * ring;
        const flash = clamp(exp(-age * 2.6) * (0.75 + 0.5 * b.force), 0, 1.4);
        const steady = answered ? 0.5 + 0.08 * sin(t * 3 + i) : 0.05;
        f.petals.uniforms.glow.value = max(flash, steady) + 0.5 * wrong;
        (f.petals.uniforms.glowTint.value as T.Color).setHex(bellHues[i]).lerp(new T.Color(0xff2c4a), min(1, wrong * 1.4));
        f.shine.material.opacity = 0.16 + 0.75 * max(flash, steady * 0.8);
        f.shine.scale.setScalar(1.5 + 1.5 * flash);
        const squash = 1 + 0.09 * sin(age * 30) * ring;
        f.cup.scale.set(b.size * squash, b.size * (2 - squash), b.size * squash);
        if (b.rung !== f.heard) {
          f.heard = b.rung;
          if (age > 0.1) return;
          const my = b.y - 0.35 * b.size;
          for (const delay of [0, 0.13, 0.26]) motes.drift({ x: b.x, y: my, z: -0.2, size: 0.35 * b.size, grow: 4 + 2 * b.force, life: 0.8, color: bellHues[i], look: "ring", delay });
          motes.burst(b.force > 0.9 ? 16 : 8, (k, a) => ({ x: b.x + cos(a) * 0.3, y: my, z: 0, vx: cos(a) * 1.4, vy: 0.9 + (k % 4) * 0.45, drag: 1, size: 0.05 + 0.02 * (k % 3), life: 0.8 + 0.1 * (k % 5), color: k % 3 ? bellHues[i] : 0xfff4cf }));
        }
      });
    },
  };
}
// Bells she has already answered stay lit.
const phraseHas = (r: Bells, i: number) => phrase.indexOf(i) < r.answered;

function mirrors(r: Mirrors, motes: Motes): Scenery {
  const group = new T.Group(), c = paints(r.flower.x), g = new Growth(11);
  const { x, y } = r.flower;
  group.position.set(x, y, -0.35);
  const beam = new Rays(0xa9dcff, true), haze = glow(0xcfeaff, 3.4, 0.9);
  const silver = 0xe9fbff;
  const leaves = r.leaves.map((l, i) => {
    const lx = l.x - x, ly = l.y - y, low = i < 2;
    // Low leaves stand on curling stalks, high ones hang from the canopy.
    if (low) {
      vine(g, c, [[lx + 0.9, -0.3, -0.45, 0.15], [lx + 0.85, 0.35, -0.4, 0.1], [lx + 0.35, 0.72, -0.35, 0.07], [lx, ly, -0.28, 0.05]], 5, 0.34, 0.25);
      roots(g, c, 5, 0.6, 0.08, lx + 0.9, 0, -0.45);
      tuft(g, c, 6, 0.5, lx + 0.9, 0, -0.3);
    } else {
      vine(g, c, [[lx + 1.3, ly + canopy, -1.4, 0.16], [lx + 1.7, ly + 15, -1, 0.14], [lx + 0.8, ly + 8, -0.6, 0.12], [lx - 0.3, ly + 4.4, -0.5, 0.09], [lx + 0.55, ly + 1.6, -0.42, 0.07], [lx + 0.4, ly + 0.55, -0.36, 0.055], [lx, ly, -0.28, 0.045]], 34, 0.42, 0.25);
    }
    const blade = new T.Group();
    const paint = living({ glow: 0xbfe6ff, gloss: 1.6, through: 0.5 });
    const shape = new Growth(i + 3).leaf(-0.82, 0, 0, 1.64, 0, 0, 0.29, 0, 0x4f86b8, silver).mesh(paint);
    // Roll the blade towards the camera. Its long axis is still the true mirror.
    shape.rotation.x = -0.5;
    const back = new Growth(i + 7).leaf(-0.72, 0, 0, 1.5, 0, 0, 0.36, 0, c.shade, c.leaf).mesh();
    back.rotation.x = -0.5;
    back.position.set(0, -0.03, -0.1);
    const knot = new Growth(i).shell([[0.01, 0.1], [0.08, 0.07], [0.1, 0], [0.08, -0.07], [0.01, -0.1]], c.bark, c.leaf, 12).mesh();
    knot.position.z = -0.12;
    const dew = [-0.5, -0.16, 0.22, 0.52].map((d, k) => {
      const bead = new T.Mesh(dewDrop, dewPaint);
      bead.position.set(d, 0.06 * (k % 2 ? 1 : -1), 0.13);
      bead.scale.setScalar(0.035 + 0.014 * (k % 3));
      return bead;
    });
    const shine = glow(0xd8f3ff, 1.6, 0);
    blade.add(back, shape, knot, ...dew);
    blade.position.set(lx, ly, 0);
    shine.position.set(lx, ly, 0.25);
    group.add(blade, shine);
    return { blade, paint, shine, struck: -9 };
  });
  // The knee: a loop of old root the light cannot pass.
  const { knee } = r, kx = knee.x - x, ky = knee.y - y;
  for (const [dz, w] of [[0.05, 0.25], [-0.35, 0.3]])
    g.limb([[kx - 1.1, -0.4, dz, w], [kx - 0.62, ky + 0.12, dz, w * 1.1], [kx + 0.02, ky + 0.46, dz + 0.08, w * 1.2], [kx + 0.62, ky + 0.05, dz, w], [kx + 0.95, -0.4, dz, w * 0.8]], c.deep, lit(c.bark, 0.05), 10);
  g.shell([[0.01, 0.78], [0.4, 0.66], [0.66, 0.3], [0.72, -0.1], [0.6, -0.9]], c.moss, c.shade, 16, 5, 0.1, kx, ky - 0.05, -0.2);
  tuft(g, c, 9, 0.5, kx, ky + 0.55, 0);
  tuft(g, c, 7, 0.55, kx + 0.5, 0, 0.4);
  haze.position.set(r.leaves[0].x - x, 11, -0.4);
  haze.scale.set(5, 9, 1);
  group.add(g.mesh(), haze);
  const lights = new T.Group();
  group.add(lights);
  const splashes = Array.from({ length: 8 }, () => {
    const o = glow(0xd4f0ff, 1, 0.8);
    lights.add(o);
    return o;
  });
  const stage = new T.Group();
  stage.add(group, beam);
  let dust = 0;
  return {
    group: stage,
    update(s, riddle, t, dt) {
      const r = riddle as Mirrors;
      const rays: Ray[] = [];
      for (let i = 1; i < r.beam.length; i++) {
        const [a, b] = [r.beam[i - 1], r.beam[i]];
        // The first ray comes down from the moon itself.
        rays.push({ ax: a.x, ay: i === 1 ? a.y + canopy : a.y, bx: b.x, by: b.y, width: i === 1 ? 0.85 : 0.66, power: 0.95 - 0.05 * i + 0.4 * echo(s, r.solvedAt, 1.2) });
      }
      beam.set(rays, t, -0.32);
      splashes.forEach((o, i) => {
        const p = r.beam[i + 1];
        o.visible = !!p && i < r.beam.length - 1;
        if (!p) return;
        const last = i === r.beam.length - 2;
        o.position.set(p.x - x, p.y - y, 0.22);
        o.scale.setScalar((last ? 2.1 : 1.5) + 0.2 * sin(t * 5 + i * 2));
        o.material.opacity = last ? 0.85 : 0.62;
      });
      leaves.forEach((o, i) => {
        const l = r.leaves[i], lit = r.path.includes(i), hit = echo(s, l.struck, 5);
        o.blade.rotation.z = l.angle + 0.02 * sin(t * 1.6 + i) * (lit ? 0.3 : 1);
        o.blade.rotation.x = 0.16 * hit * sin((s.time - l.struck) * 26);
        o.paint.uniforms.glow.value = (lit ? 0.42 + 0.07 * sin(t * 4 + i) : 0.03) + 0.5 * hit;
        o.shine.material.opacity = 0.1 + 0.4 * hit;
        o.shine.scale.setScalar(1.6 + 2 * hit);
        if (l.struck !== o.struck) {
          o.struck = l.struck;
          if (s.time - l.struck > 0.1) return;
          motes.burst(12, (k, a) => ({ x: l.x + cos(l.angle) * (k / 6 - 1) * 0.7, y: l.y + sin(l.angle) * (k / 6 - 1) * 0.7, vx: cos(a) * 1.2, vy: 1 + (k % 4) * 0.5, fall: 7, size: 0.05 + 0.015 * (k % 3), life: 0.55 + 0.06 * (k % 4), color: 0xd8f6ff }));
        }
      });
      // Where the light ends, it scatters.
      dust += dt;
      const end = r.beam[r.beam.length - 1];
      if (dust > 0.11 && abs(end.x - s.x) < 18 && end.y < y + 9) {
        dust = 0;
        const a = Math.random() * PI;
        motes.drift({ x: end.x, y: end.y + 0.05, z: 0, vx: cos(a) * 0.8, vy: sin(a) * 0.8 + 0.3, drag: 0.8, size: 0.045, life: 1.1, color: r.arrives ? 0xfff2c0 : 0xbfe6ff });
      }
    },
  };
}
const dewDrop = new T.SphereGeometry(1, 10, 8);
const dewPaint = new T.MeshStandardMaterial({ color: 0xe6fbff, emissive: 0x5fb6e8, emissiveIntensity: 0.5, roughness: 0.08 });

// One surface for every state of the spring: `melt` runs from ice to water, `cloud` lifts it away.
function springWater(sheet: boolean) {
  return new T.ShaderMaterial({
    transparent: true,
    side: T.DoubleSide,
    uniforms: { t: { value: 0 }, melt: { value: 0 }, cloud: { value: 0 }, charge: { value: 0 } },
    vertexShader: `
    varying vec3 q;
    varying vec2 st;
    void main() { q = (modelMatrix * vec4(position, 1.)).xyz; st = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `
    varying vec3 q;
    varying vec2 st;
    uniform float t, melt, cloud, charge;
    ${noise}
    void main() {
      vec2 p = ${sheet ? "vec2(q.x * 7., q.y * 1.5 + t * 3.2 * melt)" : "vec2(q.x * 3.2 - t * .5 * melt, q.z * 6. + t * .7 * melt)"};
      float n = vnoise(vec3(p, t * .4 * melt)) * .65 + vnoise(vec3(p * 2.6, 5. + t * .8 * melt)) * .35;
      // Ice: pale facets split by white fractures.
      float crack = 1. - smoothstep(0., .05, abs(vnoise(vec3(q.x * 5., q.y * 5., q.z * 5.)) - .5));
      float facet = floor(vnoise(q * 6. + 9.) * 5.) / 5.;
      vec3 ice = mix(vec3(.13, .5, .86), vec3(.86, .98, 1.), .25 + facet * .5 + crack * .5);
      float foam = smoothstep(.6, .78, n);
      vec3 water = mix(vec3(.01, .2, .42), vec3(.1, .75, .85), n) + foam * vec3(.75, .95, 1.) * .8;
      vec3 col = mix(ice, water, melt);
      float arc = 1. - smoothstep(0., .04, abs(vnoise(vec3(q.xy * 4.5, floor(t * 14.))) - .5));
      col += vec3(1., .85, .3) * charge * (.35 + 2. * arc);
      float edge = ${sheet ? "smoothstep(0., .2, st.x) * smoothstep(1., .8, st.x) * smoothstep(0., .06, st.y)" : "1."};
      float a = mix(.94, ${sheet ? ".5 + .5 * foam" : ".9"}, melt) * edge * (1. - smoothstep(.2, .8, cloud + (n - .5) * .6));
      gl_FragColor = vec4(col, a);
      #include <colorspace_fragment>
    }`,
  });
}
const fruit = new T.SphereGeometry(1, 28, 20);
function elementFruit(kind: number) {
  return new T.ShaderMaterial({
    uniforms: { t: { value: 0 }, flash: { value: 0 } },
    vertexShader: `
    varying vec3 q, n;
    void main() { q = position; n = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `
    varying vec3 q, n;
    uniform float t, flash;
    ${noise}
    void main() {
      float rim = pow(1. - abs(normalize(n).z), 1.7);
      vec3 col;
      ${[
        `float heat = vnoise(vec3(q.x * 2.6, q.y * 2. - t * 1.7, q.z * 2.6)) * .7 + vnoise(q * 6. - vec3(0., t * 3.4, 0.)) * .5 - q.y * .22;
         col = fireRamp(clamp(heat * 1.15 - .08, 0., 1.)) + rim * vec3(1., .32, .05);`,
        `float crack = 1. - smoothstep(0., .05, abs(vnoise(q * 4.) - .5));
         float drift = vnoise(q * 3. + vec3(t * .3, 0., t * .2));
         col = mix(vec3(.05, .34, .85), vec3(.75, .97, 1.), drift * .7 + crack * .6) + rim * vec3(.5, .95, 1.);`,
        `float beat = floor(t * 11.);
         float arc = 1. - smoothstep(0., .05, abs(vnoise(q * 2.7 + beat * 1.7) + .3 * vnoise(q * 9. + beat) - .65));
         col = mix(vec3(.2, .04, .42), vec3(.8, .42, .02), smoothstep(-.6, .5, q.y)) + arc * vec3(1.1, .85, .15) + rim * vec3(.8, .5, .03);`,
      ][kind]}
      gl_FragColor = vec4(col + flash, 1.);
      #include <colorspace_fragment>
    }`,
  });
}
function basin(r: Basin, motes: Motes): Scenery {
  const group = new T.Group(), c = paints(r.flower.x), g = new Growth(17);
  const { x, y } = r.flower, bx = r.spring.x - x;
  group.position.set(x, y, 0);
  // A bowl of old roots, its lip tipped so the water shows.
  const bowl = new T.Group();
  bowl.position.set(bx, 0, -0.55);
  const b = new Growth(23), stone = { ...c, bark: lit(c.bark, 0.12) };
  b.shell([[0.5, -0.3], [0.62, 0], [0.86, 0.3], [1.04, 0.55], [1.12, 0.68], [1.02, 0.72], [0.9, 0.62], [0.5, 0.5], [0.01, 0.46]], c.deep, stone.bark, 30, 7, 0.05);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 2 * PI + 0.2, w = 0.1 + 0.05 * (i % 3);
    b.limb([[cos(a) * 1.5, -0.35, sin(a) * 1.1, w], [cos(a + 0.2) * 0.98, 0.16, sin(a + 0.2) * 0.9, w], [cos(a + 0.6) * 1.05, 0.52, sin(a + 0.6) * 1.03, w * 0.75], [cos(a + 1.1) * 1.12, 0.7, sin(a + 1.1) * 1.1, w * 0.4]], c.deep, i % 2 ? stone.bark : c.moss, 8, 16);
  }
  tuft(b, c, 7, 0.5, -1.15, 0.05, 0.5);
  tuft(b, c, 6, 0.42, 1.2, 0, 0.6);
  // The spring runs from a hollow root above.
  b.limb([[-1.5, -0.3, -0.7, 0.24], [-1.25, 1.1, -0.7, 0.2], [-0.75, 1.95, -0.5, 0.17], [-0.22, 2.02, -0.2, 0.16], [-0.02, 1.86, -0.05, 0.15]], c.deep, stone.bark, 10);
  tuft(b, c, 8, 0.42, -0.7, 2.05, -0.4);
  bowl.add(b.mesh());
  const pool = springWater(false), sheet = springWater(true);
  const surface = new T.Mesh(new T.CircleGeometry(1.02, 40), pool);
  surface.rotation.x = -PI / 2 + 0.3;
  surface.position.y = 0.66;
  const fall = new T.Mesh(new T.CylinderGeometry(0.12, 0.2, 1.24, 18, 6, true), sheet);
  fall.position.set(0, 1.24, 0);
  // It spills over the front lip as well, where it faces her.
  const spill = new T.PlaneGeometry(0.95, 0.72, 10, 10);
  const sp = spill.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const v = 0.5 - sp.getY(i) / 0.72, u = sp.getX(i);
    sp.setXYZ(i, u * (1 - 0.25 * v), 0.72 - v * 0.8, 1.0 + 0.3 * sin(min(1, v * 1.6) * PI * 0.5) - u * u * 0.3);
  }
  const front = new T.Mesh(spill, sheet);
  bowl.add(surface, fall, front);
  // Ice grows in shards out of the pool and hangs from the lip.
  const shards = new T.Group();
  const ice = new T.MeshStandardMaterial({ color: 0xa8e8ff, emissive: 0x1d6fb8, emissiveIntensity: 0.55, roughness: 0.12, flatShading: true });
  for (let i = 0; i < 17; i++) {
    const hang = i > 9, a = i * 2.4, d = hang ? 0 : 0.16 + 0.066 * i;
    const h = hang ? 0.24 + 0.2 * g.rand() : 0.75 - 0.05 * i + 0.3 * g.rand();
    const shard = new T.Mesh(icicle, ice);
    shard.scale.set(hang ? 0.055 : 0.1 + 0.05 * g.rand(), h, hang ? 0.055 : 0.1);
    if (hang) shard.position.set((i - 13) * 0.26, 0.6 - h * 0.5, 1.12 - 0.05 * (i - 13) ** 2);
    else shard.position.set(cos(a) * d, 0.66 + h * 0.42, sin(a) * d);
    shard.rotation.set(hang ? PI : sin(a) * 0.35 * d, a, -cos(a) * 0.7 * d);
    shard.userData = { size: shard.scale.clone(), order: g.rand() };
    shards.add(shard);
  }
  bowl.add(shards);
  // Three roots carry the current to the flower.
  const wires = new Growth(29), nerve = living({ glow: 0xffdf4a });
  for (const [dz, lift, w] of [[-0.05, 0.12, 0.1], [0.28, 0.02, 0.07], [-0.4, 0.3, 0.08]])
    wires.limb([[bx + 0.7, 0.4, -0.5 + dz, w * 1.2], [bx + 1.3, 0.1 + lift, -0.4 + dz, w], [bx * 0.42, 0.04 + lift * 1.6, -0.45 + dz, w * 0.95], [-0.7, 0.1 + lift, -0.55 + dz * 0.6, w * 0.9], [-0.1, 0.42, -0.68, w * 0.8]], c.deep, lit(c.bark, 0.2), 8, 34);
  group.add(bowl, wires.mesh(nerve));
  const kinds = ["Ember", "Frost", "Volt"];
  const hung = r.pods.map((p, i) => {
    const o = new T.Group();
    o.position.set(p.x - x, p.y - y, -0.1);
    const hue = palette[p.element];
    vine(g, c, [[o.position.x + 1.1, o.position.y + canopy, -1.6, 0.14], [o.position.x + 1.6, o.position.y + 15, -1.3, 0.12], [o.position.x + 0.7, o.position.y + 8, -0.9, 0.1], [o.position.x - 0.4, o.position.y + 4, -0.6, 0.075], [o.position.x + 0.25, o.position.y + 1.5, -0.25, 0.05], [o.position.x, o.position.y + 0.42, -0.1, 0.045]], 32, 0.38, 0.25);
    const berry = new T.Mesh(fruit, elementFruit(kinds.indexOf(p.element)));
    berry.scale.set(0.36, 0.42, 0.36);
    const husk = new Growth(i + 31);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * 2 * PI + 0.3;
      husk.leaf(sin(a) * 0.1, 0.44, cos(a) * 0.1, sin(a) * 0.52, -0.42, cos(a) * 0.52, 0.17, k % 2 ? 0.35 : 0.1, c.shade, c.leaf);
    }
    const aura = glow(hue, 2.6, 0.7);
    aura.position.z = -0.25;
    o.add(berry, husk.mesh(), aura);
    group.add(o);
    return { o, berry, aura, hue, picked: -9 };
  });
  group.add(g.mesh());
  let melt = 0, cloud = 0, puff = 0, changed = -9, touched = -9;
  return {
    group,
    update(s, riddle, t, dt) {
      const r = riddle as Basin;
      const k = 1 - exp(-dt * 5);
      melt += ((r.state === "ice" ? 0 : 1) - melt) * k;
      cloud += ((r.state === "steam" ? 1 : 0) - cloud) * k;
      const run = r.solved ? s.time - r.solvedAt : -1;
      const zap = max(r.touched.element === "Volt" ? echo(s, r.touched.at, 4) : 0, r.solved ? 0.35 + 0.2 * sin(t * 9) : 0);
      for (const m of [pool, sheet]) {
        m.uniforms.t.value = t;
        m.uniforms.melt.value = melt;
        m.uniforms.cloud.value = cloud;
        m.uniforms.charge.value = zap;
      }
      ice.emissive.setHex(0x1d6fb8).lerp(new T.Color(0xffc93c), r.state === "ice" ? min(1, zap) : 0);
      ice.emissiveIntensity = 0.55 + 0.7 * echo(s, r.touched.at, 5);
      for (const shard of shards.children) {
        const { size, order } = shard.userData as { size: T.Vector3; order: number };
        const left = 1 - smoothstep(melt, order * 0.5, order * 0.5 + 0.5);
        shard.visible = left > 0.01;
        shard.scale.copy(size).multiplyScalar(max(0.01, left));
      }
      nerve.uniforms.pulse.value = r.solved ? min(1.2, run * 1.6) : -1;
      nerve.uniforms.glow.value = r.solved ? 0.18 + 0.1 * sin(t * 6) : 0;
      const { x: px, y: py } = r.spring;
      puff += dt;
      if (r.state === "steam" && puff > 0.055) {
        puff = 0;
        const w = Math.random() - 0.5, late = s.time - r.changed > 1.35;
        if (late) motes.drift({ x: px + w * 2.2, y: py + 2.1 + Math.random() * 0.5, z: -0.2 + Math.random() * 0.6, vx: -w * 0.7, vy: -1.5, size: 0.055, life: 1.25, color: 0xe2f8ff, look: "glint", spin: 2 });
        else motes.drift({ x: px + w * 1.5, y: py + 0.1, z: -0.3 + Math.random() * 0.7, vx: w * 0.5, vy: 1.5, drag: 0.35, size: 0.34, grow: 2.6, life: 1.7, color: 0x9fc6d8, look: "puff" });
      } else if (r.state === "water" && puff > 0.16) {
        puff = 0;
        motes.drift({ x: px + (Math.random() - 0.5) * 0.5, y: py, z: 0.2, vx: (Math.random() - 0.5) * 1.2, vy: 1.1, fall: 5, size: 0.035, life: 0.5, color: 0xaef4ff });
      }
      if (r.changed !== changed) {
        changed = r.changed;
        if (s.time - changed < 0.1) {
          const hue = r.state === "water" ? 0xaef4ff : r.state === "steam" ? 0xffb46a : 0xd8f8ff;
          motes.drift({ x: px, y: py, size: 0.6, grow: 3, life: 0.5, color: hue, look: "ring" });
          motes.burst(18, (i, a) => ({ x: px + cos(a) * 0.5, y: py + 0.1, vx: cos(a) * 2.4, vy: 2 + (i % 5) * 0.6, fall: 9, size: 0.06 + 0.02 * (i % 3), life: 0.6 + 0.05 * (i % 6), color: hue, look: r.state === "ice" ? "glint" : "spark" }));
        }
      }
      if (r.touched.at !== touched) {
        touched = r.touched.at;
        // A current with nowhere to go skitters off the ice.
        if (r.touched.element === "Volt" && s.time - touched < 0.1)
          motes.burst(20, (i, a) => ({ x: px, y: py + 0.2, vx: cos(a) * 6, vy: abs(sin(a)) * 4.4, fall: 7, drag: 1.6, size: 0.06, life: 0.35 + 0.05 * (i % 5), color: 0xffe25a, look: "glint", spin: 9 }));
      }
      if (r.solved && run < 1.2)
        motes.drift({ x: lerp(px + 0.7, x, min(1, run * 1.6)), y: y + 0.25, z: 0, vx: (Math.random() - 0.5) * 3, vy: Math.random() * 3, fall: 5, size: 0.07, life: 0.4, color: 0xffe25a, look: "glint", spin: 8 });
      hung.forEach((h, i) => {
        const age = s.time - r.pods[i].picked, grown = smoothstep(age, 0.9, 2.2);
        h.o.rotation.z = 0.05 * sin(t * 1.2 + i * 2) + 0.3 * sin(age * 9) * exp(-max(0, age) * 3);
        h.berry.scale.set(0.36, 0.42, 0.36).multiplyScalar(max(0.05, grown));
        h.berry.material.uniforms.t.value = t;
        h.berry.material.uniforms.flash.value = 0.7 * echo(s, r.pods[i].picked + 0.9, 3) * (age < 3 ? 1 : 0);
        h.aura.material.opacity = 0.62 * grown + 0.1 * sin(t * 3 + i);
        if (r.pods[i].picked !== h.picked) {
          h.picked = r.pods[i].picked;
          if (age < 0.1) motes.burst(14, (k, a) => ({ x: r.pods[i].x, y: r.pods[i].y, vx: cos(a) * 3, vy: sin(a) * 3, drag: 2, size: 0.08, life: 0.5 + 0.04 * (k % 5), color: h.hue }));
        }
      });
    },
  };
}
const icicle = new T.CylinderGeometry(0.12, 1, 1, 5);

const starShape = (() => {
  const shape = new T.Shape();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 2 * PI, b = a + PI / 5, p = a - PI / 5;
    if (!i) shape.moveTo(sin(p) * 0.36, cos(p) * 0.36);
    shape.quadraticCurveTo(sin(a - 0.16) * 0.62, cos(a - 0.16) * 0.62, sin(a), cos(a));
    shape.quadraticCurveTo(sin(a + 0.16) * 0.62, cos(a + 0.16) * 0.62, sin(b) * 0.36, cos(b) * 0.36);
  }
  const geo = new T.ExtrudeGeometry(shape, { depth: 0.05, bevelSize: 0.05, bevelThickness: 0.17, bevelSegments: 3, curveSegments: 5 });
  geo.translate(0, 0, -0.025);
  // Honey at the heart, dusk at the tips.
  const p = geo.attributes.position, tint = new Float32Array(p.count * 3);
  const [heart, tip] = [new T.Color(0xfff0c8), new T.Color(0x7f86ff)];
  for (let i = 0; i < p.count; i++) heart.clone().lerp(tip, smoothstep(Math.hypot(p.getX(i), p.getY(i)), 0.12, 0.72)).toArray(tint, i * 3);
  geo.setAttribute("color", new T.BufferAttribute(tint, 3));
  return geo;
})();
function stars(r: Stars, motes: Motes): Scenery {
  const group = new T.Group(), c = paints(r.flower.x), g = new Growth(37), thread = new Rays(0xffe39a, false);
  const { y } = r.flower;
  const silk = living({ glow: 0xcfd8ff, through: 0.25 });
  const lights = r.stars.map((star, i) => {
    // Each one is a wisteria star, let down from the canopy on a strand of silk.
    const top = y + canopy;
    g.limb([[star.x + 0.5, top, -0.7, 0.03], [star.x - 0.2, (top + star.y) / 2, -0.5, 0.018], [star.x, star.y + 0.36, -0.3, 0.012]], c.shade, c.bloom, 5, 18);
    const o = new T.Group(), paint = living({ glow: 0xffe08a, gloss: 0.8, through: 0.5 });
    const bloom = new T.Mesh(starShape, paint), halo = glow(0x9fb4ff, 2, 0.5), flare = glow(0xffe9a8, 1, 0);
    const calyx = new Growth(i + 41);
    for (let k = 0; k < 4; k++) calyx.leaf(0, 0.42, 0, (k - 1.5) * 0.14, -0.16, 0.05, 0.035, 0.1, c.shade, c.leaf);
    bloom.scale.setScalar(0.42);
    halo.position.z = -0.2;
    flare.position.z = 0.2;
    o.position.set(star.x, star.y, -0.3);
    o.add(bloom, halo, flare, calyx.mesh());
    group.add(o);
    return { o, bloom, halo, flare, paint, on: 0, at: -9 };
  });
  group.add(g.mesh(silk), thread);
  const cold = new T.Color(0x8fa6ff), warm = new T.Color(0xffd873);
  let lost: number[] = [];
  return {
    group,
    update(s, riddle, t, dt) {
      const r = riddle as Stars;
      if (r.thread.length) lost = r.thread;
      const fading = !r.thread.length && lost.length ? echo(s, r.faded, 3.2) : 1;
      const order = r.thread.length ? r.thread : lost;
      const rays: Ray[] = [];
      for (let i = 1; i < order.length; i++) {
        const a = r.stars[order[i - 1]], b = r.stars[order[i]];
        const drawn = r.thread.length ? smoothstep(s.time - b.at, 0, 0.16) : 1;
        // A cut thread sags as it dims.
        const sag = r.thread.length ? 0 : (1 - fading) * 0.7;
        rays.push({ ax: a.x, ay: a.y - sag, bx: lerp(a.x, b.x, drawn), by: lerp(a.y, b.y, drawn) - sag, width: 0.27, power: fading * (0.8 + (r.solved ? 0.25 * sin(t * 2.4 + i) : 0)) });
      }
      const last = r.thread.length && !r.solved ? r.stars[r.thread[r.thread.length - 1]] : null;
      // A faint lead ties her to the last star while the flight goes on.
      if (last && !s.ground) rays.push({ ax: last.x, ay: last.y, bx: s.x, by: s.y + 0.9, width: 0.24, power: 0.34 });
      thread.set(rays, t, -0.34);
      lights.forEach((l, i) => {
        const lit = r.thread.includes(i);
        l.on += ((lit ? 1 : 0) - l.on) * (1 - exp(-dt * (lit ? 26 : 4)));
        const age = s.time - r.stars[i].at, pop = lit ? exp(-max(0, age) * 5) : 0;
        const twinkle = 0.5 + 0.5 * sin(t * 2.3 + i * 1.9);
        l.o.position.x = r.stars[i].x + 0.03 * sin(t * 0.9 + i);
        l.bloom.rotation.set(0.12 * sin(t + i), 0.45 * sin(t * 0.8 + i * 2), 0.14 * sin(t * 0.7 + i) + pop * 2.4);
        l.bloom.scale.setScalar(0.52 + 0.03 * twinkle + 0.1 * l.on + 0.35 * pop);
        const tint = cold.clone().lerp(warm, l.on);
        l.paint.uniforms.glowTint.value = tint;
        l.paint.uniforms.glow.value = 0.16 + 0.16 * twinkle + 0.45 * l.on;
        l.paint.uniforms.through.value = 0.1 + 0.4 * l.on;
        l.halo.material.color.copy(tint);
        l.halo.material.opacity = 0.34 + 0.18 * twinkle + 0.1 * l.on;
        l.halo.scale.setScalar(2.4 + 0.3 * twinkle + 0.8 * l.on + 1.4 * pop);
        l.flare.material.opacity = 0.6 * pop;
        l.flare.scale.setScalar(1 + 3.4 * pop);
        if (r.stars[i].at !== l.at) {
          l.at = r.stars[i].at;
          if (age > 0.1) return;
          const { x: sx, y: sy } = r.stars[i];
          motes.drift({ x: sx, y: sy, size: 0.4, grow: 4, life: 0.5, color: 0xffe9a8, look: "ring" });
          motes.burst(18, (k, a) => ({ x: sx, y: sy, vx: cos(a) * (2 + (k % 3)), vy: sin(a) * (2 + (k % 3)), drag: 2.4, fall: 1, size: k % 3 ? 0.06 : 0.13, life: 0.6 + 0.07 * (k % 5), color: k % 2 ? 0xffe08a : 0xffffff, look: k % 3 ? "spark" : "glint", spin: 4 }));
        }
      });
    },
  };
}

function pods(r: Pods, motes: Motes): Scenery {
  const group = new T.Group(), c = paints(r.ledge.x), g = new Growth(43);
  const { level } = r, reach = 8.4;
  const x0 = r.ledge.x;
  // An old stem climbs from the mist behind the bough and leans over the drop to hold the tendrils.
  const top = level + reach;
  vine(g, c, [[x0 - 1.2, top - 5.5, -2, 0.55], [x0 + 0.4, top - 1.6, -1.7, 0.42], [x0 + 2.8, top + 0.35, -1.2, 0.32], [x0 + 6, top + 0.5, -0.5, 0.22], [x0 + 9.6, top - 0.1, -0.3, 0.1], [x0 + 11, top - 0.9, -0.3, 0.03]], 26, 0.75, 0.05);
  g.limb([[x0 - 3.6, top - 40, -3, 1.25], [x0 - 2.1, top - 25, -2.7, 0.95], [x0 - 2.5, top - 13, -2.3, 0.72], [x0 - 1.2, top - 5.5, -2, 0.55], [x0 + 0.4, top - 1.6, -1.7, 0.43]], c.deep, lit(c.bark, 0.05), 11, 60);
  group.add(g.mesh());
  const hues = [0xffcf5a, 0xff9d6b, 0xff7fa8];
  const hung = r.pods.map((p, i) => {
    const o = new T.Group(), hue = new T.Color(hues[i]);
    const paint = living({ glow: hues[i], gloss: 0.7, through: 0.35 });
    // Two halves meet along the line the cleave will take.
    const halves = [1, -1].map((side) => {
      const half = new T.Group();
      const rows: [number, number][] = side > 0 ? [[0.02, 0.72], [0.1, 0.62], [0.24, 0.42], [0.33, 0.18], [0.35, 0]] : [[0.35, 0], [0.34, -0.14], [0.28, -0.36], [0.14, -0.56], [0.02, -0.68]];
      half.add(new Growth(i + 3).shell(rows, side > 0 ? hue.clone().multiplyScalar(0.2) : hue.clone().lerp(new T.Color(0xffffff), 0.3), side > 0 ? hue.clone().lerp(new T.Color(0xffffff), 0.3) : hue.clone().multiplyScalar(0.35), 30, 6, 0.06).mesh(paint));
      const seed = glow(0xfff0b0, 0.7, 0);
      seed.position.z = 0.25;
      half.add(seed);
      return { half, seed, side };
    });
    const husk = new Growth(i + 53);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * 2 * PI;
      husk.leaf(0, 0.76, 0, sin(a) * 0.36, -0.42, cos(a) * 0.36, 0.13, k % 2 ? 0.1 : 0.5, c.shade, lit(c.leaf, 0.1));
    }
    halves[0].half.add(husk.mesh());
    const aura = glow(hues[i], 2.2, 0.5);
    aura.position.z = -0.3;
    // A sprung tendril, coiled more tightly near the pod.
    const coil = new Growth(i + 61);
    coil.limb(Array.from({ length: 64 }, (_, k): Knot => {
      const u = k / 63, w = 0.05 + 0.17 * sin(PI * u) ** 0.6 * (0.45 + 0.55 * u);
      return [cos(u * 50) * w, 1 - u, sin(u * 50) * w, 0.032 - 0.009 * u];
    }), c.shade, c.moss, 6, 300);
    const tendril = coil.mesh(living({ glow: hues[i], through: 0.2 }));
    tendril.position.set(p.x, 0, -0.1);
    o.add(...halves.map((h) => h.half), aura);
    o.position.set(p.x, level, -0.1);
    group.add(o, tendril);
    return { o, halves, aura, paint, tendril, last: 0, cut: -9 };
  });
  // Dew on a strand of silk marks the height of her swing.
  const silk = new Rays(0xfff0c4, false);
  group.add(silk);
  return {
    group,
    update(s, riddle, t) {
      const r = riddle as Pods;
      const from = r.ledge.end - 0.1, to = r.pods[2].x + 1;
      silk.set([{ ax: from, ay: level, bx: to, by: level, width: 0.2, power: r.solved ? 0.5 * echo(s, r.solvedAt, 2) : 0.5 }], t, -0.25);
      const near = r.pods.map((p) => exp(-(((p.y - level) / 1.1) ** 2)));
      const together = near[0] * near[1] * near[2];
      hung.forEach((h, i) => {
        const p = r.pods[i], cut = p.cut > 0, age = s.time - p.cut;
        const healing = !cut ? echo(s, r.healed, 4) : 0;
        const nudge = 0.4 * sin((s.time - p.nudged) * 14) * echo(s, p.nudged, 4);
        h.o.position.y = p.y;
        // Squash against the ends of the swing.
        const speed = (p.y - h.last) * 6;
        h.last = p.y;
        h.o.rotation.z = nudge + 0.07 * sin(t * 1.7 + i);
        h.o.scale.set(1 - 0.05 * clamp(abs(speed), 0, 1), 1 + 0.08 * clamp(abs(speed), 0, 1), 1);
        const gone = r.solved ? smoothstep(age, 0.5, 1.5) : 0;
        const split = cut ? smoothstep(age, 0, 0.14) : healing;
        for (const { half, seed, side } of h.halves) {
          half.position.y = side * 0.17 * split - (side < 0 ? 7 * gone * gone : 0);
          half.rotation.z = side * 0.16 * split + (side < 0 ? gone * 2 : 0);
          half.visible = side > 0 || gone < 1;
          seed.material.opacity = split * (1 - gone);
          seed.scale.setScalar(0.7 + 1.3 * split);
        }
        h.paint.uniforms.glow.value = 0.04 + 0.42 * near[i] + 0.5 * together + (cut ? 0.4 * (1 - gone) : 0);
        h.aura.material.opacity = (0.2 + 0.5 * near[i] + 0.3 * split) * (1 - 0.8 * gone);
        h.aura.scale.setScalar(2 + 0.9 * near[i] + together);
        h.tendril.position.y = p.y + 0.7;
        h.tendril.scale.y = top + 0.3 - p.y - 0.7;
        if (p.cut !== h.cut) {
          h.cut = p.cut;
          if (cut && age < 0.1) {
            motes.drift({ x: p.x, y: p.y, size: 1.3, life: 0.22, color: 0xffffff, look: "glint" });
            motes.burst(20, (k, a) => ({ x: p.x, y: p.y, vx: 1.5 + cos(a) * 3, vy: sin(a) * 3, drag: 1.6, fall: 3, size: 0.07 + 0.02 * (k % 3), life: 0.6 + 0.08 * (k % 5), color: k % 2 ? hues[i] : 0xfff2c0, look: k % 4 ? "spark" : "petal", spin: 5 }));
          }
        }
      });
      // Freed light streams back to the flower that was waiting for it.
      if (r.solved && s.time - r.solvedAt < 1)
        for (const p of r.pods) motes.drift({ x: p.x, y: p.y, vx: (r.flower.x - p.x) * 1.5, vy: (r.flower.y + 1.3 - p.y) * 1.5 + 0.6, fall: 0.8, size: 0.09, life: 0.7, color: 0xffd873 });
    },
  };
}

function hound(r: Hound, motes: Motes): Scenery {
  const group = new T.Group(), c = paints(r.flower.x), g = new Growth(67);
  const { x, y } = r.flower;
  group.position.set(x, y, 0);
  const sx = r.stone.x - x, sy = r.stone.y - y, lx = r.lift.x - x, ly = r.lift.y - y;
  // The stone: a broad root burl worn smooth, with a paw print that lights under weight.
  const plate = new T.Group();
  plate.position.set(sx, sy, 0.05);
  const slab = living({ glow: 0xffb347 });
  plate.add(new Growth(71).shell([[0.01, 0.16], [0.7, 0.16], [0.98, 0.12], [1.12, 0.02], [1.1, -0.2]], lit(c.bark, 0.3), c.bark, 30, 9, 0.03).mesh(slab));
  // The print tips towards the camera on the raised back of the stone.
  const sign = new T.Group();
  const back = new Growth(73).shell([[0.01, 0.1], [0.5, 0.08], [0.72, 0], [0.76, -0.12], [0.6, -0.2]], lit(c.bark, 0.18), c.bark, 26, 7, 0.05);
  back.leaf(-0.6, -0.1, 0.2, -0.5, 0.05, -0.5, 0.14, 0.3, c.shade, c.leaf).leaf(0.6, -0.1, 0.2, 0.5, 0.05, -0.5, 0.14, 0.3, c.shade, c.leaf);
  sign.add(back.mesh());
  const ink = new T.MeshBasicMaterial({ color: 0xffd27a });
  for (const [px, py, w, h, a] of [[0, 0.16, 0.25, 0.2, 0], [-0.31, -0.1, 0.095, 0.13, 0.5], [-0.12, -0.27, 0.1, 0.15, 0.15], [0.12, -0.27, 0.1, 0.15, -0.15], [0.31, -0.1, 0.095, 0.13, -0.5]]) {
    const pad = new T.Mesh(dewDrop, ink);
    pad.scale.set(w, 0.04, h);
    pad.position.set(px, 0.1, py);
    pad.rotation.y = -a;
    sign.add(pad);
  }
  sign.rotation.x = 1.12;
  sign.position.set(-0.55, 0.75, -0.95);
  sign.scale.setScalar(0.92);
  g.limb([[sx - 0.55, -0.3, -1.1, 0.3], [sx - 0.55, 0.5, -1.15, 0.24]], c.deep, c.bark, 9, 5);
  const paw = glow(0xffb347, 2.4, 0.3);
  paw.position.set(-0.55, 0.8, -0.6);
  plate.add(sign, paw);
  tuft(g, c, 8, 0.42, sx - 1.1, sy, -0.2);
  tuft(g, c, 8, 0.42, sx + 1.15, sy, -0.2);
  // A runner carries the weight across the bank to the great leaf.
  const nerve = living({ glow: 0xffc862 });
  const runner = new Growth(79);
  const along: Knot[] = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12, px = lerp(sx + 0.8, lx, u);
    along.push([px, r.at(px + 0.6, 0).y - y + 0.08 + 0.05 * sin(i * 2.3), 0.62 + 0.14 * sin(i * 1.7) - 0.6 * u ** 6, 0.085 + 0.03 * sin(i)]);
  }
  runner.limb(along, c.deep, lit(c.bark, 0.25), 8, 70);
  group.add(plate, runner.mesh(nerve));
  // The lift: a lily pad as broad as a table on a sprung stalk.
  const pad = new T.Group(), padPaint = living({ glow: 0xd4ff8a, gloss: 0.3, through: 0.1 });
  const [rind, flesh] = [new T.Color(0x0f5a4a), new T.Color(0x9fdc6a)];
  const disc = new Growth(83).shell([[0.02, -0.06], [0.5, -0.03], [1.05, 0], [1.5, 0.05], [1.72, 0.17], [1.76, 0.2]], flesh, rind, 40, 9, 0.02);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * 2 * PI;
    disc.limb([[0, -0.03, 0, 0.045], [cos(a) * 0.8, 0.01, sin(a) * 0.8, 0.03], [cos(a) * 1.6, 0.1, sin(a) * 1.6, 0.012]], rind, 0xe9ffb0, 5, 6);
  }
  disc.shell([[0.1, -0.5], [0.16, -0.25], [0.4, -0.1], [0.9, -0.05]], c.shade, rind, 18, 5, 0.1);
  const leafMesh = disc.mesh(padPaint);
  leafMesh.scale.z = 0.62;
  pad.add(leafMesh);
  const stalk = new Growth(89).limb(Array.from({ length: 40 }, (_, k): Knot => {
    const u = k / 39;
    return [cos(u * 19) * 0.17 * sin(PI * min(1, u * 1.25)), u, sin(u * 19) * 0.17 * sin(PI * min(1, u * 1.25)), 0.15 - 0.05 * u];
  }), c.shade, c.leaf, 9, 160).mesh(nerve);
  stalk.position.set(lx, ly - 0.35, -0.1);
  roots(g, c, 7, 1.5, 0.1, lx, ly - 0.2, -0.1);
  tuft(g, c, 10, 0.55, lx, ly, -0.5);
  group.add(pad, stalk);
  // The sun hangs where no jump from the bank can reach.
  const top = r.at(4.5, 9.7).y - y;
  vine(g, c, [[lx + 0.9, top + canopy - 8, -1.8, 0.2], [lx + 2.2, top + 12, -1.4, 0.17], [lx + 1.6, top + 6, -1, 0.14], [lx - 0.5, top + 3.4, -0.7, 0.1], [lx + 0.35, top + 1.4, -0.4, 0.07], [lx, top + 0.45, -0.25, 0.05]], 28, 0.5, 0.2);
  const seed = new T.Group();
  const honey = living({ glow: 0xff9020, gloss: 0.6, through: 0.42 });
  const ribs = new Growth(97).shell([[0.02, 0.44], [0.2, 0.4], [0.36, 0.22], [0.42, 0], [0.36, -0.22], [0.2, -0.38], [0.02, -0.44]], 0xffb33a, 0xe85c10, 36, 9, 0.07);
  for (let k = 0; k < 7; k++) ribs.leaf(0, 0.4, 0, sin(k * 0.9) * 0.36, 0.12, cos(k * 0.9) * 0.36, 0.1, 0.4, c.moss, c.leaf);
  const sun = glow(0xffa030, 4.4, 0.7), core = glow(0xffd070, 1.3, 0.2);
  sun.position.z = -0.3;
  core.position.z = 0.4;
  seed.add(ribs.mesh(honey), sun, core);
  group.add(seed, g.mesh());
  let state = "hung";
  return {
    group,
    update(s, riddle, t) {
      const r = riddle as Hound;
      const since = s.time - r.pressedAt, wobble = exp(-since * 5) * sin(since * 22);
      const down = r.pressed ? smoothstep(since, 0, 0.12) : 1 - smoothstep(since, 0, 0.3);
      plate.position.y = sy - 0.11 * down + 0.02 * wobble;
      sign.position.y = 0.75 + 0.11 * down;
      ink.color.setHex(0x9a6a3c).lerp(new T.Color(0xffedb0), 0.35 + 0.1 * sin(t * 2) + 0.55 * down);
      paw.material.opacity = 0.16 + 0.05 * sin(t * 2) + 0.55 * down;
      slab.uniforms.glow.value = 0.2 * down;
      nerve.uniforms.pulse.value = r.pressed ? min(1.2, since * 2) : since < 0.4 ? 1.2 * (1 - since / 0.4) : -1;
      const h = r.deck.y - y;
      // The pad dips under her boots and when the sun lands on it.
      const load = s.ground === r.deck ? 0.05 + 0.1 * exp(-max(0, 0.19 - s.landing) * 9) * (s.landing > 0 ? 1 : 0) : 0;
      // At rest it lies on top of the grass, face up to the light.
      const rest = 1 - smoothstep(h - ly, 0.1, 1.2);
      pad.position.set(lx, h - 0.14 + 0.32 * rest - load, 0);
      pad.rotation.x = 0.1 + 0.2 * rest;
      pad.rotation.z = 0.02 * sin(t * 1.4) + (s.ground === r.deck ? clamp((r.lift.x - s.x) * 0.035, -0.06, 0.06) : 0);
      padPaint.uniforms.glow.value = 0.03 + 0.13 * down;
      stalk.scale.y = max(0.12, h - ly + 0.35 - 0.3);
      const d = r.seed;
      seed.visible = d.state !== "home" || s.time - d.at < 0.25;
      seed.position.set(d.x - x, d.y - y, d.state === "roll" || d.state === "home" ? lerp(0, -0.6, clamp((s.time - d.at) / 0.85, 0, 1)) : -0.05);
      seed.rotation.z = d.state === "hung" ? 0.07 * sin(t * 1.3) : d.state === "roll" ? (s.time - d.at) * 7 : 0;
      const breath = 0.5 + 0.5 * sin(t * 2.2);
      honey.uniforms.glow.value = 0.08 + 0.1 * breath;
      sun.scale.setScalar(4.1 + 0.6 * breath);
      if (d.state !== state) {
        state = d.state;
        if (s.time - d.at < 0.1 && state !== "roll")
          motes.burst(22, (k, a) => ({ x: d.x, y: d.y - 0.2, vx: cos(a) * 3, vy: abs(sin(a)) * 2.4 + 0.4, drag: 1.6, fall: 3, size: 0.07 + 0.02 * (k % 3), life: 0.6 + 0.08 * (k % 5), color: k % 3 ? 0xffc24a : 0xfff2c0, look: k % 4 ? "spark" : "petal", spin: 4 }));
      }
      if (d.state === "fall" || d.state === "roll") motes.drift({ x: d.x, y: d.y, z: -0.2, vx: Math.random() - 0.5, vy: 0.6, size: 0.12, life: 0.5, color: 0xffb13d });
    },
  };
}

const build = (r: Riddle, motes: Motes) => {
  switch (r.kind) {
    case "bells": return bells(r, motes);
    case "mirrors": return mirrors(r, motes);
    case "basin": return basin(r, motes);
    case "stars": return stars(r, motes);
    case "pods": return pods(r, motes);
    case "hound": return hound(r, motes);
  }
};

export class RiddleView {
  private built = new Map<number, Scenery & { bed: Bed }>();
  private motes = new Motes();
  private boons = new BoonView();
  private last = 0;
  constructor(private scene: T.Scene) {
    scene.add(this.motes, this.boons);
  }
  private plant(r: Riddle, i: number) {
    const view = { ...build(r, this.motes), bed: new Bed(r, this.motes) };
    this.built.set(i, view);
    this.scene.add(view.group, view.bed.group);
    view.group.visible = view.bed.group.visible = false;
    return view;
  }
  // Every riddle grows before play begins, one step at a time.
  plantings() {
    return new Simulation().riddles.all.map((r, i) => () => void (this.built.has(i) || this.plant(r, i)));
  }
  update(s: Simulation, x: number, t: number) {
    const dt = clamp(s.time - this.last, 0, 0.1);
    if (s.time < this.last) this.motes.empty();
    this.last = s.time;
    s.riddles.all.forEach((r, i) => {
      const near = abs(r.flower.x - x) < 27;
      const view = this.built.get(i) ?? this.plant(r, i);
      view.group.visible = view.bed.group.visible = near;
      if (!near) return;
      view.bed.update(s, r, t);
      view.update(s, r, t, dt);
    });
    this.motes.update(dt);
    this.boons.update(s, t);
  }
}
