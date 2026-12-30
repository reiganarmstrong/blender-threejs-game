import * as T from "three";
import { noise } from "./ElementNoise";
import { colorsAt } from "./Forest";
import { course, type Wind } from "./level";
import { blowing } from "./SetPieces";
import type { Simulation } from "./Simulation";
import { glow } from "./World";
import { Swarm, living, petal, piece, shine } from "./Wonder";

const { sin, max } = Math;
const strands = 11;

// Ribbons that wind up the column. x is the ribbon, y the height, z the side of the band.
const ribbons = new T.BufferGeometry();
{
  const position: number[] = [], index: number[] = [];
  for (let k = 0; k < strands; k++)
    for (let i = 0; i <= 44; i++)
      for (const side of [-1, 1]) {
        const n = position.length / 3;
        position.push(k, i / 44, side);
        if (i && side > 0) index.push(n - 3, n - 2, n - 1, n - 1, n - 2, n);
      }
  ribbons.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  ribbons.setIndex(index);
}

const path = /* glsl */ `
  uniform float flow, power, time;
  uniform vec3 column; // Centre, foot and crown.
  uniform float width;
  vec3 wind(float seed, float v) {
    float r = width * .5 * (.34 + .6 * fract(seed * 7.31));
    // The air narrows in the throat, then rolls outward over the crown.
    float open = smoothstep(.8, 1., v);
    r *= .8 + .2 * smoothstep(0., .3, v) + 1.15 * open * open;
    float a = seed * 6.283 + v * (5.2 + 2. * fract(seed * 3.7)) - flow * (.7 + .3 * fract(seed * 5.3));
    float y = mix(column.y, column.z + .55, v - .1 * open * open);
    return vec3(column.x + r * cos(a) + .12 * sin(y * 1.3 + time * 2. + seed * 9.), y, r * .75 * sin(a));
  }`;

function gale(uniforms: Record<string, { value: unknown }>) {
  const mesh = new T.Mesh(ribbons, new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    uniforms,
    vertexShader: `
      varying float v, side, seed;
      ${path}
      void main() {
        seed = fract(position.x * .618 + .13);
        v = position.y;
        side = position.z;
        vec3 p = wind(seed, v);
        float open = smoothstep(.86, 1., v), wide = side * (.13 + .2 * fract(seed * 11.)) * (.65 + .45 * sin(v * 5. + seed * 20.));
        // Over the crown the band lies flat, so it turns with the curl.
        p.x += wide * (1. - open);
        p.y += wide * open;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `
      uniform float flow, power, time;
      uniform vec3 cool, warm;
      varying float v, side, seed;
      ${noise}
      void main() {
        // Bright combed fibres run up each band and tear at its edges.
        float n = vnoise(vec3(side * 3.2 + seed * 30., v * 7. - flow * 1.1, seed * 9.));
        float fibre = vnoise(vec3(side * 11. + seed * 50., v * 5. - flow * 1.6, 3.));
        float band = smoothstep(1., .3, abs(side) + n * .45);
        float a = band * (.25 + .95 * smoothstep(.4, .85, fibre) + .35 * n) * smoothstep(0., .14, v) * smoothstep(1., .9, v);
        vec3 c = mix(cool, warm, smoothstep(.15, 1., v + (n - .5) * .5));
        gl_FragColor = vec4(c * (.8 + .7 * smoothstep(.6, .9, fibre)), a * mix(.1, .62, power));
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

// The hollow of the column: soft vertical streaks that fill the lane she can stand in.
const lane = new T.PlaneGeometry(1, 1).translate(0, 0.5, 0);
function shaft(uniforms: Record<string, { value: unknown }>) {
  const mesh = new T.Mesh(lane, new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms,
    vertexShader: `
      uniform vec3 column;
      uniform float width;
      varying vec2 p;
      varying float y;
      void main() {
        p = vec2(position.x * 2.5, position.y);
        y = mix(column.y, column.z + .7, position.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(column.x + position.x * width * 1.25, y, -.95, 1.);
      }`,
    fragmentShader: `
      uniform float flow, power;
      uniform vec3 cool, warm;
      varying vec2 p;
      varying float y;
      ${noise}
      void main() {
        float streak = vnoise(vec3(p.x * 5., y * .45 - flow * 1.3, 1.)) * .6 + vnoise(vec3(p.x * 13., y * .8 - flow * 2.2, 5.)) * .4;
        float wall = smoothstep(1.2, .75, abs(p.x) + .2 * (streak - .5)) * (.45 + .55 * smoothstep(.2, 1., abs(p.x)));
        float a = wall * (.18 + smoothstep(.35, .8, streak)) * smoothstep(0., .2, p.y) * smoothstep(1., .86, p.y + .1 * streak);
        gl_FragColor = vec4(mix(cool, warm, p.y), a * mix(.05, .34, power));
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

class Draft {
  readonly root = new T.Group();
  private look = shine(0xb8a0ff);
  private swell = { value: 0 };
  private uniforms;
  private mouth: T.Object3D;
  private halo;
  private last = -1;
  constructor(readonly wind: Wind, model: T.Object3D) {
    const tones = colorsAt(wind.x);
    const horn = living({ ...this.look, swell: this.swell }, {
      key: "horn", head: "uniform float swell;",
      // The trumpet fills from the stem upward before it blows.
      bend: `float up = smoothstep(-3.2, 0., position.y);
        float puff = swell * (.3 * sin(3.14 * up) + .12 * up) + .025 * sin(time * 1.7 + position.y);
        transformed.xz *= 1. + puff * step(-3.4, position.y);
        transformed.y += .16 * swell * up;`,
      paint: "throat",
    });
    this.mouth = piece(model, "Horn", horn);
    this.mouth.position.set(wind.x, wind.bottom + 2.7, -0.7);
    this.halo = glow(tones[7].getHex(), 4.4, 0.6);
    this.halo.position.set(wind.x, wind.bottom + 2.8, -0.5);
    this.uniforms = {
      time: this.look.time, flow: { value: 0 }, power: { value: 0 }, width: { value: wind.width },
      column: { value: new T.Vector3(wind.x, wind.bottom + 2.1, wind.top) },
      cool: { value: tones[8].clone().lerp(new T.Color(0x7ff4ff), 0.6) }, warm: { value: tones[4].clone() },
    };
    const petals = new Swarm(52, this.uniforms, `
      float k = fract(seed.x + flow * (.035 + .03 * seed.y));
      float v = min(1., k * 1.28), out_ = max(0., k - .78) / .22;
      float r = width * .5 * (.25 + .7 * seed.z) * (1. + 1.4 * smoothstep(.72, 1., v));
      float a = seed.y * 40. + k * 13. - flow * .25;
      float y = mix(column.y, column.z + .5, v);
      world = vec3(column.x + r * cos(a) * (1. + .5 * out_), y - out_ * out_ * 1.5, r * .8 * sin(a));
      size = .11 + .1 * seed.z; spin = a * 1.4 + time;
      fade = smoothstep(0., .08, k) * smoothstep(1., .9, k) * mix(.35, 1., power);`,
      petal("vec3(.55, .2, .7)", "vec3(1., .82, 1.)"), false);
    const motes = new Swarm(60, this.uniforms, `
      float k = fract(seed.x + flow * (.09 + .07 * seed.y));
      float r = width * .5 * seed.z * (1. + 1.3 * smoothstep(.85, 1., k));
      float a = seed.y * 40. + k * 9.;
      world = vec3(column.x + r * cos(a), mix(column.y, column.z + .7, k), r * sin(a));
      size = .1 + .16 * seed.y;
      fade = smoothstep(0., .1, k) * smoothstep(1., .85, k) * mix(.15, 1., power);`,
      `float d = dot(q * vec2(2.6, 1.), q * vec2(2.6, 1.));
      gl_FragColor = vec4(.86, 1., 1., fade * exp(-d * 4.));`);
    this.root.add(this.mouth, this.halo, shaft(this.uniforms), gale(this.uniforms), petals, motes);
  }
  update(t: number) {
    const w = this.wind,
      power = blowing(w, t);
    // The next breath gathers in the flower just before it comes.
    const gather = max(0, blowing(w, t + 0.55) - power) * (1 - power);
    const dt = this.last < 0 ? 0 : T.MathUtils.clamp(t - this.last, 0, 0.1);
    this.last = t;
    this.look.time.value = t;
    this.look.shine.value = 0.6 + 0.6 * power + 0.8 * gather;
    this.swell.value += (gather * 1.25 - this.swell.value) * (dt ? 1 - Math.exp(-dt * 13) : 1);
    this.uniforms.power.value = power;
    // The wind's own clock runs down in a lull, so nothing jumps when it returns.
    this.uniforms.flow.value += dt * (0.55 + 5 * power);
    this.halo.material.opacity = 0.25 + 0.4 * power + 0.6 * gather;
    this.halo.scale.setScalar(3.4 + 1.1 * power + 2 * gather);
    this.mouth.rotation.z = 0.03 * sin(t * 1.1 + w.x);
  }
}

export class Updrafts {
  private drafts: Draft[];
  constructor(scene: T.Scene, model: T.Object3D) {
    this.drafts = course.flatMap((p) => p.winds ?? []).map((w) => new Draft(w, model));
    scene.add(...this.drafts.map((d) => d.root));
  }
  update(_s: Simulation, x: number, t: number) {
    for (const d of this.drafts) {
      d.root.visible = Math.abs(d.wind.x - x) < 20;
      if (d.root.visible) d.update(t);
    }
  }
}
