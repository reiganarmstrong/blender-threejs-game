import * as T from "three";
import { noise } from "./ElementNoise";
import { whaleAt } from "./level";
import type { Simulation } from "./Simulation";
import { glow } from "./World";
import { Swarm, living, piece, shine } from "./Wonder";

const { sin, cos, max, exp, PI } = Math;
const { smoothstep } = T.MathUtils;

// Her body bends in the shader, so the wave runs unbroken from shoulder to fluke. Between
// x = -4 and 4 only `lean` acts, the same tilt the ground has under the girl's boots.
// `moor` turns the tail and the head away from the camera, behind a bank she rests against.
const swim = /* glsl */ `
  uniform vec2 moor;
  uniform float lean, slope;
  vec3 swim(vec3 p) {
    float k = max(0., -4.5 - p.x) / 9., h = max(0., p.x - 4.5) / 8.5;
    float beat = time * 1.15 + p.x * .3;
    p.y += lean * p.x + k * k * (1.15 * sin(beat) - slope * 5. - moor.x * 2.6) + h * h * (.24 * sin(time * .6 + 1.) + slope * 4. - moor.y * 2.4);
    p.y += -p.z * .2 * sin(beat - 1.) * smoothstep(-11.5, -15., p.x);
    // Where she lies against a bank she draws her near flank in.
    p.z *= 1. - .3 * moor.x * smoothstep(-2.6, -5.5, p.x) - .3 * moor.y * smoothstep(2.6, 5.5, p.x);
    p.z += .5 * k * k * sin(time * .47) - 6.2 * moor.x * smoothstep(-2.8, -9., p.x) - 6.8 * moor.y * smoothstep(2.8, 9.5, p.x);
    return p;
  }`;
const turn = `
  vec3 along = swim(position + vec3(.06, 0., 0.)) - swim(position - vec3(.06, 0., 0.));
  objectNormal = normalize(objectNormal - vec3(dot(objectNormal.yz, along.yz / .12), 0., 0.));`;

// Banks of moonlit cloud. Each layer stands at its own depth and keeps its own shape.
function sea(uniforms: Record<string, { value: unknown }>) {
  const depths = [-19, -11.5, -6, 3.6];
  const position: number[] = [], index: number[] = [];
  depths.forEach((z, i) => {
    for (const [x, y] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) position.push(x, y, z);
    index.push(...[0, 1, 2, 2, 1, 3].map((j) => j + i * 4));
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  const mesh = new T.Mesh(geometry, new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: `
      uniform vec2 eye;
      uniform float level;
      uniform vec3 reach;
      varying vec3 p;
      varying float up;
      void main() {
        float far = 1. - position.z / reach.z;
        p = vec3(eye.x + position.x * max(19., reach.x) * far, 0., position.z);
        float top = level + (position.z > 0. ? -1.5 : -.4 - position.z * .1);
        up = position.y * 9. - 5.6;
        p.y = top + up;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `
      uniform float time;
      uniform vec2 span;
      varying vec3 p;
      varying float up;
      ${noise}
      float billow(vec2 q) {
        float n = vnoise(vec3(q, time * .06 + p.z)) * .56 + vnoise(vec3(q * 2.3, time * .1 - p.z)) * .29;
        return n + vnoise(vec3(q * 5.3, time * .16)) * .15;
      }
      void main() {
        float near = smoothstep(-20., 4., p.z);
        vec2 q = vec2(p.x * mix(.13, .24, near) + time * mix(.03, .12, near), up * .34);
        float n = billow(q), shoulder = billow(q + vec2(.12, .2));
        float d = -up * .42 + (n - .5) * 5.2 - .3;
        float body = smoothstep(0., 1.15, d);
        // Light rakes over the tops from behind her.
        float lit = clamp(.42 + (n - shoulder) * 4.2, 0., 1.) * exp(-max(0., d) * .42);
        vec3 c = mix(vec3(.07, .03, .2), vec3(.27, .15, .56), exp(-max(0., d) * .5));
        c = mix(c, vec3(.88, .68, 1.1), lit * mix(.95, .6, near));
        c += vec3(.55, .5, .8) * smoothstep(.55, 0., abs(d - .2)) * .3 * lit;
        float shore = smoothstep(span.x, span.x + 13., p.x) * smoothstep(span.y, span.y - 13., p.x);
        gl_FragColor = vec4(c * mix(.62, .9, near), body * shore * mix(.9, .62, step(0., p.z)) * smoothstep(-5.6, -4.6, up));
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

const place = new T.Object3D();

export class Whale {
  private look = shine(0x7fa8ff);
  private bend = { ...this.look, moor: { value: new T.Vector2() }, lean: { value: 0 }, slope: { value: 0 } };
  private body = new T.Group();
  private eye = new T.Group();
  private lid: T.Object3D;
  private fins: T.Object3D[];
  private water = { time: this.look.time, eye: { value: new T.Vector2() }, level: { value: 0 }, span: { value: new T.Vector2() }, reach: { value: new T.Vector3() } };
  private clouds = sea(this.water);
  private vent = { time: this.look.time, at: { value: new T.Vector3() }, burst: { value: 99 } };
  private mist: Swarm;
  private fish: T.InstancedMesh;
  private jellies: T.InstancedMesh;
  private barbs: { knot: T.Object3D; halo: T.Sprite; look: ReturnType<typeof shine> }[] = [];
  private lean = 0;
  private last = -1;

  constructor(scene: T.Scene, model: T.Object3D) {
    const skin = living(this.bend, {
      key: "whale", head: swim, turn, bend: "transformed = swim(transformed);", grain: 0.2,
      paint: "rivers",
    });
    const garden = living(this.bend, {
      key: "garden", head: swim, grain: 0.35,
      bend: `
        float ridge = .7 * (cos(clamp(position.x, -4.5, 4.5) * .349) - 1.);
        float tall = clamp(position.y - ridge - .06, 0., 3.), hung = clamp(ridge - 1.5 - position.y, 0., 2.);
        float gust = sin(time * 1.7 + position.x * .9) + .5 * sin(time * 3.1 + position.x * 2.3 + position.z);
        transformed.x -= tall * (.05 + .035 * gust) + hung * .05 * gust;
        transformed = swim(transformed);`,
      paint: "garden",
    });
    const fin = living(this.look, {
      key: "fin", grain: 0.2,
      bend: "float out_ = abs(position.z) / 4.6; transformed.y += out_ * out_ * .8 * sin(time * .92 - 1.15 - out_); transformed.x -= out_ * out_ * .22 * cos(time * .92 - out_);",
    });
    const plain = living(this.look, { key: "eye", grain: 0 });
    this.fins = ["FinNear", "FinFar"].map((name) => piece(model, name, fin));
    this.lid = piece(model, "WhaleLid", plain);
    const ball = piece(model, "WhaleEye", plain);
    this.eye.position.copy(ball.position);
    ball.position.set(0, 0, 0);
    this.lid.position.set(0, 0, 0);
    this.eye.userData.home = this.eye.position.clone();
    this.eye.add(ball, this.lid);
    this.body.add(piece(model, "Whale", skin), piece(model, "WhaleGarden", garden), this.eye, ...this.fins);
    this.body.traverse((o) => { o.frustumCulled = false; });

    this.mist = new Swarm(46, this.vent, `
      float age = burst - seed.x * 1.5;
      float k = age / (1.9 + seed.y);
      world = at + vec3(-.5 - 1.7 * k * (.5 + seed.y), 3.1 * (1. - exp(-2.6 * k)) * (.45 + .55 * seed.z), 0.);
      world.xz += (seed.yz - .5) * (.12 + 1.7 * sqrt(max(0., k)));
      size = .3 + 1.05 * sqrt(max(0., k)); spin = seed.y * 6. + k;
      fade = step(0., age) * smoothstep(0., .08, k) * smoothstep(1., .2, k) * mix(.12, .26, smoothstep(0., .3, k));`,
      `float n = vnoise(vec3(q * 1.6, seed.x * 40.));
      gl_FragColor = vec4(mix(vec3(.5, .42, .85), vec3(.86, .88, 1.), n), fade * smoothstep(1., .1, dot(q, q) + n * .9));`, false);

    // Fish beat their tails. Jellies draw in, then drift.
    this.fish = this.shoal(model, "Lightfish", 44, `
      float tail = clamp(.3 - position.x, 0., 1.);
      transformed.z += tail * tail * .55 * sin(time * 9. + instanceMatrix[3].x * 3. - tail * 3.);`);
    this.jellies = this.shoal(model, "Jelly", 12, `
      float pulse = sin(time * 1.7 + instanceMatrix[3].z * 7.);
      float hem = smoothstep(.36, -.1, position.y);
      transformed.xz *= 1. + .16 * pulse * hem * step(-.12, position.y);
      transformed.y *= 1. - .07 * pulse;
      float drop = max(0., -.05 - position.y);
      transformed.x += drop * (.16 * sin(time * 1.9 + position.y * 4. + position.z * 5.) - .28);`);
    scene.add(this.body, this.clouds, this.mist, this.fish, this.jellies);
    for (let i = 0; i < 4; i++) {
      const look = shine(0xff4a7a);
      const knot = piece(model, "Barb", living(look, { key: "barb", paint: "throb" }));
      const halo = glow(0xff2459, 5.4, 0.7);
      const heart = glow(0xff6b88, 1.8, 0.8);
      halo.position.z = -0.7;
      heart.position.z = 0.5;
      const group = new T.Group();
      group.add(halo, knot, heart);
      scene.add(group);
      this.barbs.push({ knot: group, halo, look });
    }
    this.hide();
  }
  private shoal(model: T.Object3D, name: string, count: number, bend: string) {
    const source = piece(model, name, living(this.look, { key: name, bend, grain: 0, paint: "bright" }));
    const mesh = new T.InstancedMesh(source.geometry, source.material, count);
    mesh.frustumCulled = false;
    return mesh;
  }
  private hide() {
    for (const o of [this.body, this.clouds, this.mist, this.fish, this.jellies, ...this.barbs.map((b) => b.knot)]) o.visible = false;
  }
  update(s: Simulation, x: number, y: number, t: number, reach: T.Vector3) {
    const { pieces } = s,
      deck = pieces.whale,
      { from, to } = pieces.swim;
    this.hide();
    if (x < from - 34 || x > to + 34) return;
    const middle = (deck.x + deck.end) / 2;
    const dt = this.last < 0 || t < this.last ? 0 : Math.min(0.1, t - this.last);
    this.last = t;
    this.look.time.value = t;

    this.water.eye.value.set(x, y);
    this.water.reach.value.copy(reach);
    this.water.level.value = pieces.swim.y - 4.1 + (deck.y - pieces.swim.y) * 0.5;
    this.water.span.value.set(from - 9, to + 11);
    this.clouds.visible = true;

    if (Math.abs(middle - x) < 32) {
      this.swim(s, middle, t, dt);
      this.school(middle, deck.y, t);
    }
    // Jellies hang along the whole route, so they slide past at her true speed.
    this.jellies.visible = true;
    for (let i = 0; i < this.jellies.count; i++) {
      const u = (i + 0.5) / this.jellies.count;
      const path = whaleAt(pieces.swim, u);
      const deep = -3.4 - ((i * 2.7) % 5);
      place.position.set(path.x + sin(t * 0.21 + i) * 1.4, path.y + 1.1 + ((i * 3.7) % 5.4) + 0.5 * sin(t * 0.6 + i * 2), deep);
      place.rotation.set(0.1, 0, 0.16 * sin(t * 0.5 + i));
      place.scale.setScalar(1.25 + 0.5 * sin(i * 5));
      place.updateMatrix();
      this.jellies.setMatrixAt(i, place.matrix);
    }
    this.jellies.instanceMatrix.needsUpdate = true;

    this.barbs.forEach(({ knot, halo, look }, i) => {
      const barb = pieces.swim.barbs[i];
      if (!barb || Math.abs(barb.x - x) > 24) return;
      knot.visible = true;
      knot.position.set(barb.x, barb.y, 0);
      knot.rotation.set(0, 0, 0.012 * sin(t * 1.1 + i));
      // It flares as she bears down on it.
      const near = 1 - smoothstep(Math.abs(barb.x - s.x), 1.5, 11);
      const beat = 0.5 + 0.5 * sin(t * (3 + 3 * near));
      look.time.value = t;
      look.shine.value = 0.9 + near * (0.5 + 0.4 * beat);
      halo.scale.setScalar(4.6 + near * (1.2 + 0.7 * beat));
      halo.material.opacity = 0.42 + 0.4 * near;
    });
  }
  private swim(s: Simulation, middle: number, t: number, dt: number) {
    const { pieces } = s,
      deck = pieces.whale;
    this.body.visible = true;
    this.body.position.set(middle, deck.y, 0);
    const run = pieces.swim.to - pieces.swim.from;
    const gone = pieces.sail * run,
      left = run - gone;
    const { moor, lean, slope } = this.bend;
    moor.value.set(1 - smoothstep(gone, 0, 13), 1 - smoothstep(left, 0, 17));
    lean.value = deck.tilt ?? 0;
    slope.value = lean.value * 0.9;
    // Rolling about the ridge itself keeps the path level underfoot.
    const goal = 0.035 * sin(t * 0.52) + lean.value * 0.5;
    this.lean += (goal - this.lean) * (dt ? 1 - exp(-dt * 2) : 1);
    this.body.rotation.x = this.lean;
    this.fins.forEach((fin, i) => {
      const side = i ? -1 : 1;
      fin.rotation.set(side * (0.12 - 0.26 * sin(t * 0.92)), side * 0.05 * cos(t * 0.92), 0);
      fin.position.y = -4.1 + lean.value * 4.4;
    });
    // The eye sits on moving skin, so it follows the same curve as the shader's.
    const home: T.Vector3 = this.eye.userData.home;
    const h = max(0, home.x - 4.5) / 8.5;
    this.eye.position.set(
      home.x,
      home.y + lean.value * home.x + h * h * (0.24 * sin(t * 0.6 + 1) + slope.value * 4 - moor.value.y * 2.4),
      home.z * (1 - 0.3 * moor.value.y) - 6.8 * moor.value.y * smoothstep(home.x, 2.8, 9.5),
    );
    this.eye.rotation.y = 0.75 * moor.value.y;
    // She blinks slowly, and glances back now and then at who is aboard.
    const blink = Math.pow(max(0, sin(t * 0.73 + 0.4)), 60);
    this.lid.scale.y = 1 - 2.05 * blink;
    this.lid.position.y = 0.02 * blink;
    this.eye.children[0].rotation.set(0.05 * sin(t * 0.4), -0.16 * smoothstep(sin(t * 0.31), 0.3, 0.8), 0);
    // One long breath after another.
    this.vent.burst.value = (t + 5.6) % 7.4;
    this.vent.at.value.set(middle + 6.3, deck.y - 1.12 + lean.value * 6.3, -0.2);
    this.mist.visible = moor.value.y < 0.5;
  }
  private school(middle: number, y: number, t: number) {
    this.fish.visible = true;
    for (let i = 0; i < this.fish.count; i++) {
      // Two loose shoals weave above her tail and beneath her chin.
      const shoal = i % 2,
        row = i / this.fish.count;
      const a = t * (0.17 + 0.02 * shoal) + shoal * PI - row * 1.5;
      const swell = 0.5 + 0.35 * sin(t * 0.6 + i * 1.7);
      const px = 11 * sin(a) + 1.3 * sin(i * 4.3 + t * 0.5),
        depth = cos(a);
      // Passing behind they rise over the garden. In front they keep well below it.
      place.position.set(
        middle + 1.5 + px,
        y + (depth < 0 ? 2.9 : -3.6) * smoothstep(Math.abs(depth), 0, 0.7) + swell * 2.6 * sin(i * 2.9) + 0.25 * sin(t * 1.9 + i) - 0.4,
        depth * 5.2 + sin(i * 7.1) * 0.8 - 0.6,
      );
      const ahead = cos(a);
      place.rotation.set(0, ahead > 0 ? 0.35 * sin(a) : PI - 0.35 * sin(a), 0.22 * sin(t * 1.9 + i + 1.2));
      place.scale.setScalar((0.5 + 0.35 * ((i * 0.37) % 1)) * (1 - 0.25 * depth));
      place.updateMatrix();
      this.fish.setMatrixAt(i, place.matrix);
    }
    this.fish.instanceMatrix.needsUpdate = true;
  }
}
