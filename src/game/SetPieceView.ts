import * as T from "three";
import { EmberTide } from "./EmberTide";
import { course, type Swing, type Wheel } from "./level";
import { bob } from "./SetPieces";
import type { Simulation } from "./Simulation";
import { Updrafts } from "./Updrafts";
import { Whale } from "./Whale";
import { Swarm, living, piece, shine, spark } from "./Wonder";
import { glow } from "./World";

const { sin, cos, PI, exp } = Math;
const { smoothstep } = T.MathUtils;

// Three braided strands and their leaves. y runs from the bough (0) to the flower (1),
// while x and z are offsets across the vine.
function braid() {
  const position: number[] = [], normal: number[] = [], color: number[] = [], index: number[] = [];
  const dark = new T.Color(0x23573f), light = new T.Color(0xb4ec8a), c = new T.Color();
  const rows = 64, sides = 6;
  for (let k = 0; k < 3; k++) {
    const first = position.length / 3;
    for (let i = 0; i <= rows; i++) {
      const v = i / rows,
        a = v * 34 + (k * 2 * PI) / 3,
        r = 0.058 - 0.014 * v;
      for (let j = 0; j < sides; j++) {
        const b = (j / sides) * 2 * PI;
        position.push(0.054 * cos(a) + r * cos(b), v, 0.054 * sin(a) + r * sin(b));
        normal.push(cos(b), 0, sin(b));
        c.copy(dark).lerp(light, 0.3 + 0.25 * cos(b) + 0.25 * sin(b) + 0.35 * v * v);
        color.push(c.r, c.g, c.b, 0.05 + 0.5 * v ** 5);
        if (i) {
          const at = first + i * sides, next = (j + 1) % sides;
          index.push(at + j - sides, at + next - sides, at + j, at + j, at + next - sides, at + next);
        }
      }
    }
  }
  for (let i = 0; i < 46; i++) {
    const v = 0.03 + (i / 46) * 0.93,
      a = i * 2.4,
      l = 0.16 + 0.13 * ((i * 0.618) % 1);
    const first = position.length / 3;
    // Root, two shoulders and a drooping tip.
    for (const [out, side, drop, tone] of [[0.05, 0, 0, 0], [l * 0.55, l * 0.3, 0.012, 0.5], [l * 0.55, -l * 0.3, 0.012, 0.35], [l * 1.15, 0, 0.04, 1]]) {
      position.push(cos(a) * out - sin(a) * side, v + drop, sin(a) * out + cos(a) * side);
      normal.push(cos(a) * 0.3, 0.6, 0.7);
      c.copy(dark).lerp(light, tone);
      color.push(c.r, c.g, c.b, 0.1 * tone);
    }
    index.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(color, 4));
  geometry.setIndex(index);
  return geometry;
}

const hang = /* glsl */ `
  uniform float angle, lag, reach, twang;
  vec3 hang(float v) {
    // The middle trails the flower, and a second slower ripple follows the first.
    float bow = lag * sin(3.1416 * pow(v, .8)) + .05 * sin(6.2832 * v - time * 1.9) * v * (1. - v) * 4. + twang * sin(9.42 * v) * sin(time * 21.);
    vec2 down = vec2(sin(angle), -cos(angle));
    return vec3(down * v * reach + vec2(-down.y, down.x) * bow, .04 * sin(v * 7. + time) * (1. - v));
  }`;

class Vine {
  readonly root = new T.Group();
  private look = shine(0xb9ffd0);
  private petals = shine(0xffc58a);
  private uniforms = { ...this.look, angle: { value: 0 }, lag: { value: 0 }, reach: { value: 0 }, twang: { value: 0 } };
  private grip: T.Object3D;
  private halo = glow(0xffa340, 3, 0.7);
  private arc = { time: this.look.time, sweep: { value: new T.Vector3() }, near: { value: 0 } };
  private hint: Swarm;
  private held = 0;
  private freed = -9;
  constructor(readonly swing: Swing, model: T.Object3D, geometry: T.BufferGeometry, bark: T.Material, mirror: number) {
    const bough = piece(model, "Bough", bark);
    bough.scale.x = mirror;
    const vine = new T.Mesh(geometry, living(this.uniforms, {
      key: "vine", head: hang, grain: 0.5,
      bend: "vec3 mid = hang(position.y); vec2 lie = normalize(hang(position.y + .02).xy - mid.xy); transformed = mid + vec3(-lie.y * position.x, lie.x * position.x, position.z);",
    }));
    vine.frustumCulled = false;
    this.uniforms.reach.value = swing.length;
    this.grip = piece(model, "Grip", living(this.petals, { key: "grip", grain: 0.1, paint: "breathe" }));
    this.halo.position.set(0, -0.15, -0.25);
    this.grip.add(this.halo);
    // Fireflies trace where the flower is going to swing.
    this.arc.sweep.value.set(swing.amp, swing.length, 0);
    this.hint = new Swarm(27, this.arc, `
      float u = floor(seed.x * 27.) / 26. * 2. - 1.;
      float a = u * sweep.x;
      world = (modelMatrix * vec4(sin(a) * sweep.y, -cos(a) * sweep.y, -.35, 1.)).xyz;
      size = .13 + .1 * exp(-8. * abs(u - sweep.z / sweep.x));
      fade = near * (.18 + .75 * exp(-9. * pow(u - sweep.z / sweep.x, 2.))) * (.75 + .25 * sin(time * 3. + u * 9.));`,
      spark("1., .78, .38"));
    this.root.position.set(swing.x, swing.y, 0);
    this.root.add(bough, vine, this.grip, this.hint);
  }
  update(s: Simulation, t: number) {
    const w = this.swing,
      at = bob(w, s.time);
    const rate = w.amp * w.speed * cos(w.speed * s.time + w.phase);
    const mine = s.pieces.hanging === w;
    if (this.held && !mine) this.freed = t;
    this.held = +mine;
    // Her weight pulls the vine straighter. Letting go sets it quivering.
    const lag = -rate * (mine ? 0.13 : 0.24);
    this.look.time.value = this.petals.time.value = t;
    this.uniforms.angle.value = at.angle;
    this.uniforms.lag.value = lag;
    const since = t - this.freed;
    this.uniforms.twang.value = since >= 0 ? 0.13 * exp(-since * 4) : 0;
    const near = 1 - smoothstep(Math.hypot(at.x - s.x, at.y - s.y - 1.3), 1, 6);
    this.grip.position.set(at.x - w.x, at.y - w.y, 0);
    this.grip.rotation.z = at.angle - (lag * 2.5) / w.length;
    this.grip.scale.setScalar(1 + 0.16 * near + 0.03 * sin(t * 4) - 0.12 * this.held);
    this.petals.shine.value = 0.72 + 0.6 * near;
    this.halo.scale.setScalar(2.3 + 1.7 * near + 0.2 * sin(t * 4));
    this.halo.material.opacity = 0.5 + 0.45 * near;
    this.arc.sweep.value.z = at.angle;
    this.arc.near.value += ((mine ? 0.35 : 1 - smoothstep(Math.abs(w.x - s.x), 5, 9)) - this.arc.near.value) * 0.1;
  }
}

class GreatWheel {
  readonly root = new T.Group();
  private look = shine(0xffb0d8);
  private turning = new T.Group();
  private corona: T.Object3D;
  private pads: T.Object3D[];
  private rain;
  constructor(readonly wheel: Wheel, model: T.Object3D) {
    const wood = living(this.look, { key: "wheel", grain: 0.6 });
    this.turning.add(piece(model, "Wheel", wood), piece(model, "WheelGlass", living(this.look, { key: "glass", grain: 0.5, opacity: 0.86, paint: "pulse" })));
    this.turning.position.z = -1.9;
    this.corona = piece(model, "Corona", living(this.look, {
      key: "corona", grain: 0.45, paint: "pulse",
      bend: "float r = length(position.xy); transformed.z += .16 * (r - 3.6) * sin(time * .8 + atan(position.y, position.x) * 3.);",
    }));
    this.corona.position.z = -2.5;
    const stem = piece(model, "WheelStem", wood);
    stem.position.z = -3.3;
    const back = glow(0xff7fc8, 21, 0.34);
    back.position.z = -4.2;
    const heart = glow(0xffd98a, 5, 0.75);
    heart.position.z = -1;
    this.pads = Array.from({ length: wheel.pads }, () => piece(model, "Pad", living(this.look, { key: "pad", grain: 0.3 })));
    this.rain = { time: this.look.time, spin: { value: 0 }, hub: { value: new T.Vector3(wheel.x, wheel.y, wheel.radius) } };
    // Drops of light gather on the rim, let go, and stretch as they fall.
    const drops = new Swarm(84, { time: this.look.time, turn: this.rain.spin, hub: this.rain.hub }, `
      float life = 2.6 + 1.8 * seed.y;
      float k = fract(time / life + seed.x) * life;
      float a = floor(seed.z * 12.) * .5236 - turn * k / 1. + seed.y * .2 + floor(time / life + seed.x) * 1.9;
      float r = mix(hub.z * .55, hub.z - .3, step(.3, seed.y));
      float fall = max(0., k - .7);
      world = vec3(hub.x + r * cos(a), hub.y + r * sin(a) - 1.5 * fall * fall, -1.5 + .5 * seed.y);
      size = .2 + .1 * seed.z; spin = min(1., fall);
      fade = smoothstep(0., .6, k) * smoothstep(life, life * .5, k);`,
      `q = gl_PointCoord * 2. - 1.;
      q.x *= 1.5 + 3. * spin;
      float d = dot(q, q);
      gl_FragColor = vec4(mix(vec3(1., .55, .8), vec3(1., .95, .75), exp(-d * 6.)), fade * (exp(-d * 5.) + .3 * exp(-d * 1.5)) * smoothstep(1., .5, d));`);
    this.root.add(back, stem, this.corona, this.turning, heart, ...this.pads, drops);
    // Drops are placed in the world, so only the rest of the wheel moves with its hub.
    for (const o of [back, stem, this.corona, this.turning, heart]) o.position.add(new T.Vector3(wheel.x, wheel.y, 0));
  }
  update(s: Simulation, t: number) {
    const w = this.wheel;
    this.look.time.value = t;
    this.rain.spin.value = w.speed;
    this.turning.rotation.z = -w.speed * s.time;
    this.corona.rotation.z = w.speed * t * 0.32;
    const leaves = s.pieces.decks.filter((p) => p.feature === "pad");
    this.pads.forEach((pad, i) => {
      const p = leaves[i];
      pad.position.set((p.x + p.end) / 2, p.y, 0);
      // A breath of sway, small enough that her boots stay on the leaf.
      pad.rotation.x = 0.03 * sin(t * 1.3 + i * 2);
    });
  }
}

// Everything that moves the pair. All of it reads the simulation and never writes to it.
export class SetPieceView {
  private parts?: { vines: Vine[]; wheels: GreatWheel[]; whale: Whale; drafts: Updrafts; tide: EmberTide };
  constructor(private scene: T.Scene) {}
  load(model: T.Object3D) {
    const wood = shine(0xc89cd8);
    const bark = living(wood, {
      key: "bough", grain: 0.7,
      bend: "transformed.y += .02 * sin(time * 1.3 + position.x) * smoothstep(.5, 1., abs(position.z + position.y * .1));",
    });
    const geometry = braid();
    const vines = course.flatMap((p) => p.swings ?? []).map((w, i) => new Vine(w, model, geometry, bark, i % 2 ? -1 : 1));
    const wheels = course.flatMap((p) => (p.wheel ? [new GreatWheel(p.wheel, model)] : []));
    this.scene.add(...vines.map((v) => v.root), ...wheels.map((w) => w.root));
    this.parts = { vines, wheels, whale: new Whale(this.scene, model), drafts: new Updrafts(this.scene, model), tide: new EmberTide(this.scene) };
  }
  update(s: Simulation, x: number, y: number, t: number, reach: T.Vector3) {
    if (!this.parts) return;
    const { vines, wheels, whale, drafts, tide } = this.parts;
    for (const v of vines) {
      v.root.visible = Math.abs(v.swing.x - x) < 24;
      if (v.root.visible) v.update(s, t);
    }
    for (const w of wheels) {
      w.root.visible = Math.abs(w.wheel.x - x) < 27;
      if (w.root.visible) w.update(s, t);
    }
    whale.update(s, x, y, t, reach);
    drafts.update(s, x, t);
    tide.update(s, x, y, t, reach);
  }
}
