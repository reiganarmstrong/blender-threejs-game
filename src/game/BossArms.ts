import * as T from "three";
import { look, order, powers, veil } from "./BossLook";
import { clamp, shotFade, type Shard, type Simulation } from "./Simulation";
import { entrance, icicleFall, icicleY, windTime } from "./Boss";
import { arena } from "./level";
import { handX, orbWind, thornHeight, type Threat } from "./Finale";

const { sin, cos, PI, max, min, hypot, atan2, floor } = Math;
const node = new T.Object3D();
const smooth = (v: number, a = 0, b = 1) => {
  const k = clamp((v - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
const chance = (n: number) => {
  const s = sin(n * 127.1 + 311.7) * 43758.5453;
  return s - floor(s);
};

// Weapons are drawn as white hearts in dark shells, the one combination that reads against both a burning
// tree and a black arena.
const edged = (shell: boolean) =>
  new T.ShaderMaterial({
    side: shell ? T.BackSide : T.DoubleSide,
    uniforms: { ...look, kind: { value: 0 } },
    vertexShader: `attribute float heat; varying vec3 n, q; varying float hot; uniform float kind; ${powers}
      void main() {
        q = position; hot = heat;
        vec3 p = position;
        if (kind < .5) p.xz += .09 * vec2(sin(time * 9. - p.y * 7.), cos(time * 8. - p.y * 6.)) * smoothstep(-.6, 1., p.y);
        if (kind > 1.5 && kind < 2.5) p.x += .1 * (hash1(vec3(floor(p.y * 4.), floor(time * 17.), 1.)) - .5);
        mat3 turned = mat3(instanceMatrix);
        ${shell ? "" : "n = normalize(normalMatrix * (turned * normal / vec3(dot(turned[0], turned[0]), dot(turned[1], turned[1]), dot(turned[2], turned[2]))));"}
        vec4 at = modelViewMatrix * instanceMatrix * vec4(p, 1.);
        ${shell ? `// Swell the shell on screen by the same few centimetres all round.
        vec4 middle = modelViewMatrix * instanceMatrix * vec4(0., p.y * .4, 0., 1.);
        at.xy += normalize(at.xy - middle.xy + .0001) * .1 * min(1., length(turned[1]) * 4.); at.z -= .05;` : ""}
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: `varying vec3 n, q; varying float hot; uniform float kind; ${powers}
      void main() {
        ${shell ? `vec3 c = kind < .5 ? vec3(.11, .012, .02) : kind < 1.5 ? vec3(.008, .03, .15) : kind < 2.5 ? vec3(.055, .012, .16) : kind < 3.5 ? vec3(.022, .004, .055) : vec3(.42, .2, 1.) * (.5 + .7 * hot);
          if (kind < 3.5) c = mix(c, tint(kind) * 1.1, .8 * gloom + .3 * smoothstep(.5, 2., hot));` : `
        vec3 m = normalize(n); float face = abs(m.z), lean = .5 + .5 * m.y;
        vec3 c = kind < .5 ? mix(vec3(1.25, .3, .03), vec3(1.4, 1.2, .78), smoothstep(.45, 1., face * .7 + .5 * vnoise(q * 4. - vec3(0., time * 3., 0.))))
          : kind < 1.5 ? mix(vec3(.12, .5, 1.05), vec3(1.1, 1.3, 1.4), smoothstep(.45, 1., face * .62 + .3 * lean + .28 * (vnoise(q * vec3(16., 5., 16.)) - .5)) + smoothstep(.12, .02, abs(q.y + .15)) * .25)
          : kind < 2.5 ? mix(vec3(1.2, .62, .04), vec3(1.45, 1.35, .8), smoothstep(.5, 1., face)) * (.86 + .3 * hash1(vec3(floor(time * 18.), 2., q.y)))
          : kind < 3.5 ? mix(vec3(.45, .22, 1.05), vec3(1.25, 1.15, 1.45), smoothstep(.3, .92, face))
          // Thorns stay black, with a lit tip and a cold edge.
          : vec3(.014, .006, .035) + pow(1. - face, 2.) * vec3(.3, .16, .75) + smoothstep(.55, 1., q.y) * vec3(.7, .55, 1.3) * (.5 + .5 * hot);
        c *= .92 + .28 * hot;`}
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
class Blades {
  readonly core: T.InstancedMesh<T.BufferGeometry, T.ShaderMaterial>;
  readonly shell: T.InstancedMesh<T.BufferGeometry, T.ShaderMaterial>;
  private heat: T.InstancedBufferAttribute;
  constructor(source: T.BufferGeometry, kind: number, limit: number) {
    // Facets, not curves: split the corners apart so each face has its own light.
    const geometry = source.toNonIndexed();
    geometry.computeVertexNormals();
    this.heat = new T.InstancedBufferAttribute(new Float32Array(limit), 1).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute("heat", this.heat);
    [this.core, this.shell] = [edged(false), edged(true)].map((material) => {
      material.uniforms.kind.value = kind;
      const mesh = new T.InstancedMesh(geometry, material, limit);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.frustumCulled = false;
      return mesh;
    });
    this.shell.instanceMatrix = this.core.instanceMatrix;
    this.clear();
  }
  clear() {
    this.core.count = this.shell.count = 0;
  }
  add(heat: number) {
    if (this.core.count >= this.core.instanceMatrix.count) return;
    node.updateMatrix();
    this.heat.setX(this.core.count, heat);
    this.core.setMatrixAt(this.core.count++, node.matrix);
  }
  send() {
    this.shell.count = this.core.count;
    this.core.visible = this.shell.visible = this.core.count > 0;
    this.core.instanceMatrix.needsUpdate = this.heat.needsUpdate = true;
  }
}

// Every flat patch of light, smoke or warning he leaves in the world: one quad each, one draw for all.
const marks = { glow: 0, ring: 1, bolt: 2, stain: 3, crack: 4, frost: 5, burst: 6, flare: 7, smoulder: 8, orb: 9, wave: 10 };
export class Marks extends T.InstancedMesh<T.PlaneGeometry, T.ShaderMaterial> {
  private kind: T.InstancedBufferAttribute;
  private tone: T.InstancedBufferAttribute;
  constructor(limit: number) {
    super(new T.PlaneGeometry(2, 2), veil({}, `
      attribute vec3 kind; attribute vec4 tone; varying vec2 p; varying vec3 k; varying vec4 c;
      void main() { p = position.xy; k = kind; c = tone; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`, `
      varying vec2 p; varying vec3 k; varying vec4 c; // k: which mark, how far along it is (0 to 1), its own seed
      void main() {
        float r = length(p), a = atan(p.y, p.x), u = k.y, id = k.z;
        vec4 o = vec4(0.);
        if (k.x < .5) o = vec4(c.rgb * (exp(-r * r * 5.) * .6 + exp(-r * r * 24.) * .7) * smoothstep(1., .6, r), 0.);
        else if (k.x < 1.5) {
          // A ring of the element that closes on the moment it strikes, over a scorched shadow.
          float close = mix(1., .34, u), line = smoothstep(.13, .0, abs(r - close)), core = smoothstep(.07, .02, abs(r - .32));
          float wobble = .6 + .4 * vnoise(vec3(a * 3., time * 3., id));
          o = vec4(c.rgb * (line * wobble * 1.1 + core * (.6 + .6 * u) + smoothstep(.36, 0., r) * (.2 + .6 * u)), smoothstep(1., .2, r) * .62);
        } else if (k.x < 2.5) {
          // One stroke of lightning with a forked partner, white in a violet sheath.
          float y = p.y * 6., beat = floor(time * 24.) + id * 7.;
          float near = 1. - smoothstep(.75, 1., p.y), taper = smoothstep(-1., -.93, p.y);
          float x = p.x + ((vnoise(vec3(y * .8, beat, id)) - .5) * .75 + (vnoise(vec3(y * 3.1, beat, 4.)) - .5) * .28) * min(1., (p.y + 1.) * 1.4);
          float x2 = p.x + ((vnoise(vec3(y * .9, beat + 3., id)) - .5) * 1.5 + (vnoise(vec3(y * 3.7, beat, 8.)) - .5) * .4) * min(1., (p.y + 1.) * 1.2);
          float main1 = exp(-abs(x) * 34.) * 1.5 + smoothstep(.042, .025, abs(x)) * 1.6, side = smoothstep(.024, .01, abs(x2)) * step(.2, vnoise(vec3(y * .7, beat, 2.)));
          float sheath = exp(-abs(x) * 8.);
          float live = c.a * near;
          o = vec4((vec3(1.3, 1.15, .7) * (main1 + side) + vec3(.42, .16, 1.1) * sheath + vec3(1.2, .85, .2) * exp(-abs(x) * 17.) * .7) * live, sheath * .75 * live);
          o.rgb += vec3(1.3, 1., .5) * exp(-length(vec2(p.x * 1.3, (p.y + 1.) * 7.)) * 3.2) * live;
        } else if (k.x < 3.5) {
          // A pool of night, wider than he is, with something turning in it.
          float shore = .74 + .16 * vnoise(vec3(cos(a) * 2., sin(a) * 2., time * .9)) + .07 * sin(a * 5. + time * 2.);
          float inside = smoothstep(shore, shore - .12, r / max(.01, u));
          float swirl = vnoise(vec3(vec2(cos(a + r * 4. - time * 1.5), sin(a + r * 4. - time * 1.5)) * r * 4., time * .5));
          float lip = smoothstep(.1, 0., abs(r / max(.01, u) - shore + .04));
          o = vec4(vec3(.16, .05, .46) * pow(swirl, 3.) * inside + tint(3.) * lip * (.75 + .7 * c.a), inside * .97);
        } else if (k.x < 4.5) {
          // Ground splitting: a glowing seam with dust of the dark breathing out of it.
          float n = vnoise(vec3(p.x * 9. + id, 1., 0.)) - .5, fine = vnoise(vec3(p.x * 26., id, 0.)) - .5;
          float ends = smoothstep(1., .9, abs(p.x)), seam = abs(p.y + .55 - n * .3 - fine * .16);
          float haze = vnoise(vec3(p.x * 5., p.y * 1.6 - time * 1.3, id)) * smoothstep(1., -.7, p.y) * smoothstep(-.8, -.5, p.y);
          o = vec4((vec3(1.2, 1., 1.5) * smoothstep(.09, .02, seam) + c.rgb * (exp(-seam * 6.) * (.5 + .7 * u) + haze * haze * .8)) * ends * u, (smoothstep(.3, .05, seam) * .8 + haze * .55) * ends * u);
        } else if (k.x < 5.5) {
          // Frost spreading over the moss where ice is about to land.
          float needles = pow(abs(sin(a * 9. + 2. * vnoise(vec3(r * 4., id, 0.)))), 6.);
          float reach = u * (.55 + .4 * needles);
          float inside = smoothstep(reach, reach - .14, r);
          o = vec4(mix(vec3(.05, .3, .6), vec3(.7, 1.05, 1.2), needles * .7 + .3 * smoothstep(.2, 0., abs(r - reach + .05))) * inside * .85, inside * .5);
        } else if (k.x < 6.5) {
          // A blow landing: spikes of light or splinters thrown up from the ground.
          float rays = pow(vnoise(vec3(a * 5.4, id * 3., 0.)), 2.) * 1.6 + .25, out1 = 1. - pow(1. - u, 3.);
          float d = r / max(.05, out1 * rays);
          float body = smoothstep(1., .75, d) * smoothstep(out1 * .9 - .5, out1 * .9, d + .35 * (1. - u)) * smoothstep(-.12, .05, p.y + .06);
          o = vec4(mix(c.rgb, vec3(1.4, 1.35, 1.3), .55 * (1. - u)) * body * (1. - u * u), body * .35 * (1. - u));
        } else if (k.x < 7.5) {
          // White fire standing in his eyes, dragged back as he moves.
          vec2 e = vec2(p.x, p.y * .8 + .24);
          float flick = vnoise(vec3(p.x * 4., p.y * 3. - time * 5., id)) - .5;
          float flame = 1. - length(vec2(e.x * 2.6 + flick * .8 * smoothstep(-.2, .9, p.y), e.y * mix(3., 1.05, step(0., e.y))));
          float star = exp(-abs(p.y + .3) * 26.) * exp(-abs(p.x) * 3.) * .8;
          o = vec4((mix(vec3(.3, .2, 1.1), vec3(1.5, 1.5, 1.7), smoothstep(.2, .75, flame)) * smoothstep(0., .35, flame) + star * vec3(.8, .8, 1.3) + vec3(.2, .15, .6) * exp(-r * r * 5.) * .7) * c.a, 0.);
        } else if (k.x < 8.5) {
          // Embers waking under the moss before the flames stand up.
          float bed = smoothstep(1., .1, r) , n = vnoise(vec3(p.x * 5. + id, p.y * 2., time * 1.4));
          float vein = smoothstep(.16, 0., abs(n - .5));
          o = vec4(fireRamp(.35 + .5 * u * n) * bed * (vein * 1.1 + .35 * u) * (.4 + .8 * u), bed * .4);
        } else if (k.x > 9.5) {
          // A breaker of his own power running along the moss, curling over as it goes. The seed's sign is its way.
          float x = p.x * sign(id), y = .5 + .5 * p.y;
          float churn = vnoise(vec3(x * 2.6 + time * 7., y * 3.4 - time * 2.4, id)), fine = vnoise(vec3(x * 7. + time * 12., y * 9. - time * 5., 2.));
          float front = .22 + .62 * pow(y, 2.4) + .1 * (churn - .5), back = front - .95 * pow(1. - y, 1.3) - .1 - .5 * churn * (1. - y);
          float body = smoothstep(back - .12, back + .16, x) * smoothstep(front + .02, front - .06, x) * smoothstep(.98, .8, y + .26 * (fine - .4));
          float lip = exp(-max(0., front - x) * 9.) * smoothstep(front + .05, front - .02, x) * smoothstep(1., .82, y);
          // What it tears loose streams out behind.
          float spray = pow(vnoise(vec3(x * 2. + time * 9., y * 8. + x * 2., id + 5.)), 3.) * smoothstep(-1., -.1, x) * smoothstep(front, back, x) * smoothstep(.75, .05, y);
          vec3 glow1 = wield(vec3(x * 1.4, y * 1.2, id), clamp(.25 + .7 * fine + .5 * lip, 0., 1.));
          o = vec4(glow1 * (body * (.35 + .75 * churn) + spray * 1.3) + mix(hue(), vec3(1.4, 1.3, 1.2), .55) * lip * 1.15 + hue() * exp(-length(vec2(x * 1.6, y * 4.)) * 2.) * .5, body * .8 + spray * .3) * c.a;
        } else {
          // The orb. u is how far it has turned to light.
          float n = vnoise(vec3(p * 5., time * .8)), spinning = a + 5. * log(max(.03, r)) * .5 + time * mix(2.2, -4., u);
          float arms = pow(.5 + .5 * sin(spinning * 3. + n * 2.4), 3.) * smoothstep(1., .42, r) * smoothstep(.3, .44, r);
          float wisps = pow(vnoise(vec3(cos(spinning) * 2., sin(spinning) * 2., r * 4. + time)), 2.) * smoothstep(1., .35, r);
          float disc = smoothstep(.45, .42, r), hoop = exp(-pow((r - .46) * 18., 2.));
          vec4 night1 = vec4(vec3(.36, .13, 1.) * arms * .9 + vec3(.3, .1, .8) * wisps * .55 + vec3(.95, .8, 1.6) * hoop * (.75 + .4 * n) + vec3(.1, .03, .3) * smoothstep(.2, .45, r) * disc, max(disc, max(wisps, arms) * .8) * .97);
          float core = exp(-r * r * 9.);
          vec4 day = vec4(vec3(1.4, 1.15, .62) * core * 1.5 + vec3(1.3, .78, .3) * (arms * 1.1 + wisps * .5) + vec3(1.5, 1.35, 1.) * hoop, core * .5);
          o = mix(night1, day, u) * c.a;
        }
        if (dot(o, vec4(1.)) < .004) discard;
        gl_FragColor = o;
        #include <colorspace_fragment>
      }`), limit);
    this.kind = new T.InstancedBufferAttribute(new Float32Array(limit * 3), 3).setUsage(T.DynamicDrawUsage);
    this.tone = new T.InstancedBufferAttribute(new Float32Array(limit * 4), 4).setUsage(T.DynamicDrawUsage);
    this.geometry.setAttribute("kind", this.kind);
    this.geometry.setAttribute("tone", this.tone);
    this.frustumCulled = false;
    this.count = 0;
  }
  put(kind: keyof typeof marks, x: number, y: number, z: number, w: number, h: number, u: number, color: T.Color, strength = 1, seed = 0, tilt = 0) {
    if (this.count >= this.instanceMatrix.count) return;
    node.position.set(x, y, z);
    node.rotation.set(0, 0, tilt);
    node.scale.set(w, h, 1);
    node.updateMatrix();
    this.kind.setXYZ(this.count, marks[kind], u, seed);
    this.tone.setXYZW(this.count, color.r * strength, color.g * strength, color.b * strength, strength);
    this.setMatrixAt(this.count++, node.matrix);
  }
  send() {
    this.visible = this.count > 0;
    this.instanceMatrix.needsUpdate = this.kind.needsUpdate = this.tone.needsUpdate = true;
  }
}
export const tones = [new T.Color(1.3, 0.42, 0.06), new T.Color(0.4, 0.9, 1.3), new T.Color(1.2, 0.9, 0.2), new T.Color(0.6, 0.28, 1.3)];
const orange = new T.Color(1.4, 0.45, 0.12), dawn = new T.Color(1.4, 1.1, 0.6), white = new T.Color(1.2, 1.2, 1.5);

/** Everything he throws, drops, grows or marks. */
export class BossArms extends T.Group {
  private shards: Blades[];
  private spears: Blades;
  private brambles: Blades;
  // Marks behind the pair lie under everything; those in front are light only.
  readonly low = new Marks(110);
  readonly high = new Marks(90);
  readonly beam: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>;
  private falling = new Map<number, number>(); // Icicles still in the air, by when they land.
  private bursts: { x: number; y: number; at: number; tone: T.Color; size: number }[] = [];
  constructor(model: T.Object3D) {
    super();
    const shape = (name: string) => (model.getObjectByName(name) as T.Mesh).geometry;
    this.shards = order.map((power, i) => new Blades(shape("Shard" + power), i, 60));
    this.spears = new Blades(shape("Icicle"), 1, 24);
    this.brambles = new Blades(shape("Thorn"), 4, 130);
    this.beam = new T.Mesh(new T.PlaneGeometry(1, 2).translate(0.5, 0, 0), veil({ force: { value: 0 }, run: { value: 1 } }, `
      varying vec2 at; uniform float force, run;
      void main() {
        at = vec2(position.x * run, position.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`, `
      varying vec2 at; uniform float force, run;
      void main() {
        // It writhes as it comes, but his mouth and her light hold its two ends.
        float left = run - at.x, held = smoothstep(0., 1.2, at.x) * smoothstep(0., 1., left);
        float line = at.y + held * (.12 * sin(at.x * 1.9 - time * 9.) + .05 * sin(at.x * 4.3 - time * 17.)), y = abs(line);
        float n = vnoise(vec3(at.x * .8 - time * 6., line * 2.6, time)), fine = vnoise(vec3(at.x * 2.1 - time * 15., line * 7., time * 2.));
        // It leaves his mouth narrow, and is blunted where her light holds it.
        float width = (.44 + .24 * (n - .5) + .1 * force) * mix(.3, 1., smoothstep(0., 1.6, at.x)) * sqrt(clamp(left / .7 + .15 * fine, 0., 1.));
        // Hair and smoke around a black heart. Its sides fray into long loose strands.
        float across = line / max(.1, width), rim = smoothstep(.35, 1., abs(across)), warp = vnoise(vec3(at.x * .9 - time * 5., across * 1.6, time * .8));
        float fray = vnoise(vec3(at.x * .55 - time * 5., line * 13. + warp * 2., time * .9)), wisp = vnoise(vec3(at.x * .9 - time * 8., line * 24. + warp * 3., 7.));
        float edge = width - y + (.75 * fray * fray + .3 * wisp - .3) * rim * smoothstep(0., .5, at.x);
        float body = smoothstep(0., .13, edge) * smoothstep(1., .8, y);
        float lock = 1. - abs(vnoise(vec3(at.x * .42 - time * 3.4, across * 4.2 + warp * 2.6, time * .6)) - .5) * 2.;
        float strand = 1. - abs(vnoise(vec3(at.x * .8 - time * 7., across * 9. + warp * 4., 3.)) - .5) * 2.;
        float cord = (pow(lock, 26.) * .9 + pow(strand, 22.) * (.15 + .5 * rim)) * body;
        float lip = body * smoothstep(.2, .03, edge) * (.25 + .9 * fine);
        // The front of it breaks into white where the two lights meet.
        float meet = exp(-max(0., left) * 2.6) * (.4 + fine) * body;
        float haze = pow(max(0., 1. - y), 2.) * n * smoothstep(0., .8, left), ends = smoothstep(0., .5, at.x);
        vec3 c = vec3(.62, .34, 1.5) * cord + vec3(.6, .36, 1.45) * lip + vec3(1.2, .85, 1.5) * meet + vec3(.16, .05, .5) * haze * (1. - .8 * body);
        gl_FragColor = vec4(c * ends * min(1., force * 1.4), max(body * .97, haze * .55) * ends * min(1., force * 2.));
        #include <colorspace_fragment>
      }`));
    this.beam.frustumCulled = false;
    this.beam.position.z = 0.35;
    for (const b of [...this.shards, this.spears, this.brambles]) this.add(b.shell, b.core);
    this.add(this.low, this.high, this.beam);
    this.low.renderOrder = -1;
  }
  burst(x: number, y: number, now: number, tone: T.Color, size: number) {
    this.bursts.push({ x, y, at: now, tone, size });
  }
  reset() {
    this.bursts = [];
    this.falling.clear();
  }
  draw(s: Simulation, t: number, shown: boolean, eyes: T.Vector3[], burning: number, size: number) {
    const b = s.boss, f = s.finale, now = s.time, { low, high } = this;
    low.count = high.count = 0;
    for (const blades of [...this.shards, this.spears, this.brambles]) blades.clear();
    const kind = order.indexOf(b.power);
    if (shown && !f.act) this.ring(b.shards, s, t, kind);

    // Where the drop will land.
    if (b.action === "rise" && !f.act) low.put("ring", b.target, 0.16, 0.5, 2, 0.36, clamp(1 - b.timer / 1.05, 0, 1), orange);
    // His pool of night: it swallows him, hunts under the floor, trembles, and throws him out again.
    if (b.action === "sink") {
      const { stage, timer } = b;
      const open = stage === "down" ? smooth(0.6 - timer, 0, 0.35) : stage === "up" ? smooth(timer, 0.1, 0.6) : 1;
      const mark = stage === "mark" ? 1 - timer / 0.8 : 0;
      const wide = (stage === "travel" ? 1.55 : 2 + 0.25 * mark) * open;
      low.put("stain", b.x + (stage === "mark" ? 0.05 * sin(t * 53) * mark : 0), 0.12, 0.45, wide, 0.46 * open + 0.02, 1, tones[3], 0.4 + mark, 2);
      if (stage === "travel") for (let i = 1; i < 4; i++) low.put("stain", b.x - Math.sign(s.x - b.x || 1) * i * 0.75, 0.1, 0.42, 1.1 - i * 0.22, 0.24, 1, tones[3], 0.1, i);
      if (stage === "mark") high.put("glow", b.x, 0.35, 0.8, 2.4, 0.8, 0, tones[3], 0.8 * mark);
    }
    if (b.action === "arrive" && !f.act) {
      // Shade runs along the ground from the World Tree and pools where he will stand.
      const { pool, eyes, head, powers: whole, name } = entrance, a = b.arrival;
      const open = smooth(a, pool, eyes + 0.2) * (1 - smooth(a, whole, name));
      low.put("stain", b.x, 0.12, 0.45, 2.5 * open, 0.55 * open + 0.01, 1, tones[3], 0.35 + 0.5 * smooth(a, eyes, head), 2);
      for (let i = 0; i < 7; i++) {
        const k = smooth(a, i * 0.13, 0.75 + i * 0.13);
        if (k <= 0 || k >= 1 || b.brisk) continue;
        low.put("stain", arena - 0.5 + (b.x - arena + 0.5) * k, 0.1, 0.4 + 0.02 * i, (0.7 + 0.5 * sin(k * PI)) * (1 + 0.1 * (i % 3)), 0.22, 1, tones[3], 0.25, i);
      }
      const rising = smooth(a, eyes - 0.2, eyes + 0.2) * (1 - smooth(a, whole - 0.2, whole + 0.2));
      if (rising) high.put("glow", b.x, 0.5, 0.3, 2.6, 1.6, 0, tones[3], 0.5 * rising);
      // Each power flares off him as it passes through.
      const beat = (name - whole) / 4, turn = (a - whole) / beat, step = clamp(floor(turn), 0, 3), age = turn - step;
      if (turn > 0) low.put("glow", b.x, b.y, -2.2, 5.2, 5.2, 0, tones[order.indexOf(b.wielding)], 1.1 * Math.exp(-age * 2.2));
    }
    for (const [i, p] of s.shots.entries())
      if (p.wave && !p.terrain) high.put("wave", p.x, 0.62, 0.62, 1.05, 0.66, 0, white, min(1, p.life / shotFade) * smooth(4 - p.life, 0, 0.12), Math.sign(p.vx) * (i + 1));
    this.ice(s, t);
    for (const h of s.hazards) {
      if (now < h.born || Math.abs(h.x - s.x) > 20) continue;
      if (h.element === "Ember" && now < h.at) low.put("smoulder", h.x, h.y + 0.14, 0.45, 0.72, 0.24, smooth(now, h.born, h.at), tones[0], 1, h.x);
      if (h.element === "Volt" && s.fighting) {
        if (now < h.at) {
          const k = clamp((now - h.born) / (h.at - h.born), 0, 1);
          low.put("ring", h.x, h.y + 0.16, 0.5, 1.15, 0.27, k, tones[2]);
          // A leader feels its way down before the stroke.
          if (k > 0.45 && sin(t * 47 + h.x) > -0.2) high.put("bolt", h.x, h.y + 6, 0.5, 0.6, 6, 0, tones[2], 0.12 + 0.2 * k, h.x);
        } else {
          const k = clamp((now - h.at) / (h.until - h.at), 0, 1);
          high.put("bolt", h.x, h.y + 6.05, 0.6, 1.7, 6.1, 0, tones[2], 1.15 - 0.5 * k, h.x);
          high.put("burst", h.x, h.y + 0.1, 0.7, 1.5, 1.5, 0.25 + 0.6 * k, tones[2], 1, h.x);
        }
      }
    }
    for (const h of [...b.thorns, ...f.threats]) if (h.kind === "thorns") this.thorns(h, now);
    for (const h of f.threats) if (h.kind === "hand") {
      // The floor he is about to rake darkens ahead of his claws.
      const k = smooth(now, h.born, h.at), x = handX(h, now);
      if (now < h.at) low.put("crack", (h.x + h.end) / 2, 0.2, 0.5, Math.abs(h.end - h.x) / 2, 0.42, k * 0.55, tones[3], 0.7, 3);
      else for (let i = 0; i < 4; i++) high.put("burst", x + h.side * (0.2 + i * 0.75), 0.05, 0.8, 0.9 - i * 0.13, 0.8 - i * 0.1, 0.2 + i * 0.2, tones[3], 0.75, floor(now * 9) + i);
    }
    if (f.orb) {
      const o = f.orb, born = smooth(now - o.born, 0, orbWind), r = (0.15 + 0.85 * born) * (1 + 0.05 * sin(t * 9));
      const turned = o.returned ? smooth(now - f.parryAt, 0, 0.12) : 0;
      high.put("glow", o.x, o.y, 0.55, 3.1 * r, 3.1 * r, 0, turned ? dawn : tones[3], turned ? 0.75 : 0.5);
      const fast = hypot(o.vx, o.vy);
      for (let i = o.returned ? 5 : 3; i > 0; i--) {
        const back = i * (o.returned ? 0.042 : 0.09);
        high.put("glow", o.x - o.vx * back, o.y - o.vy * back, 0.55, (1.15 - i * 0.13) * r, (1.15 - i * 0.13) * r, 0, turned ? dawn : tones[3], min(1, fast) * (0.75 - i * 0.1));
      }
      high.put("orb", o.x, o.y, 0.7, 1.75 * r, 1.75 * r, turned, white, 1, 1);
    }
    if (shown && burning > 0.02)
      for (const [i, eye] of eyes.entries()) high.put("flare", eye.x, eye.y + 0.12 * size, eye.z + 0.2, 0.52 * size, 0.66 * size, 0, white, burning * (0.85 + 0.15 * sin(t * 13 + i)), i + 1);
    this.bursts = this.bursts.filter((p) => now - p.at < 0.42 && now >= p.at);
    for (const p of this.bursts) high.put("burst", p.x, p.y, 0.75, p.size, p.size, (now - p.at) / 0.42, p.tone, 1, p.x);
    for (const blades of [...this.shards, this.spears, this.brambles]) blades.send();
    low.send();
    high.send();
  }
  // They orbit point out, shudder and turn toward her while winding up, then fly with a fading tail.
  private ring(shards: Shard[], s: Simulation, t: number, kind: number) {
    const b = s.boss, blades = this.shards[kind], { high } = this, chest = s.y + 0.9;
    const wide = [0.4, 0.34, 0.36, 0.4][kind], tall = [0.47, 0.5, 0.5, 0.46][kind];
    shards.forEach((p, i) => {
      if (p.y < -0.35) return;
      const grow = smooth(p.grow);
      let { x, y } = p, angle = atan2(p.y - b.y, p.x - b.x) - PI / 2, stretch = 1, heat = 0.4;
      if (p.state === "wind") {
        const k = clamp(p.t / windTime, 0, 1);
        x += sin(t * 61 + i) * 0.05 * k;
        y += sin(t * 47 + i * 2) * 0.05 * k;
        const aim = atan2(chest - p.y, s.x - p.x) - PI / 2;
        angle += ((((aim - angle + PI) % (2 * PI)) + 2 * PI) % (2 * PI) - PI) * k;
        stretch = 1 + 0.35 * k;
        heat = 0.4 + 1.6 * k;
        high.put("glow", x, y, 0.5, 0.5 + 0.6 * k, 0.5 + 0.6 * k, 0, tones[kind], k);
      } else if (p.state === "fly") {
        angle = atan2(p.vy, p.vx) - PI / 2;
        stretch = 1.35;
        heat = 2;
        for (let j = 4; j > 0; j--) {
          const back = j * 0.042, k = 1 - j * 0.19;
          node.position.set(p.x - p.vx * back, p.y - p.vy * back, 0.5 - j * 0.04);
          node.rotation.set(0, t * 18 + j, angle, "ZYX");
          node.scale.set(wide * k, tall * k * 1.2, wide * k);
          blades.add(1);
        }
        high.put("glow", x, y, 0.7, 1.05, 1.05, 0, tones[kind], 0.9);
      }
      node.position.set(x, y, 0.62);
      // Lightning and claws keep their broad side to the player.
      node.rotation.set(0, p.state === "fly" ? t * 18 : kind > 1 ? 0.5 * sin(t * 2.2 + p.slot) : t * 2.2 + p.slot, angle, "ZYX");
      node.scale.set(wide * grow, tall * grow * stretch, wide * grow);
      blades.add(heat);
    });
  }
  // They sprout from a breath of cold high above, tremble, then let go one after another.
  private ice(s: Simulation, t: number) {
    const { low, high } = this, now = s.time, kept = new Set<number>();
    for (const p of s.boss.icicles) {
      kept.add(p.at);
      this.falling.set(p.at, p.x);
      const grow = smooth(now, p.born, p.born + 0.7), y = icicleY(p, now);
      const loose = clamp((now - (p.at - icicleFall)) / icicleFall, 0, 1), near = smooth(now, p.at - icicleFall - 0.4, p.at - icicleFall);
      const shiver = loose ? 0 : near * 0.05 * sin(t * 70 + p.x);
      node.position.set(p.x + shiver, y + 1.75 * grow, 0.35);
      node.rotation.set(0, p.x * 3, 0);
      node.scale.set(1.15 * grow, 1.75 * grow * (1 + 0.18 * loose), 1.15 * grow);
      this.spears.add(0.3 + 1.2 * near);
      if (!loose) high.put("glow", p.x, y + 1.75, 0.1, 1.1, 0.62, 0, tones[1], 0.55 * grow);
      low.put("frost", p.x, 0.14, 0.48, 0.66, 0.2, 0.3 * grow + 0.7 * smooth(now, p.at - 1, p.at), tones[1], 1, p.x);
    }
    for (const [at, x] of this.falling)
      if (!kept.has(at)) {
        this.falling.delete(at);
        if (now >= at - 0.3 && now < at + 0.4) this.burst(x, 0.05, now, tones[1], 1.15);
      }
  }
  // First the seams, then the points, then all of it at once, a little out of step.
  private thorns(h: Threat, now: number) {
    const u = clamp((now - h.born) / (h.at - h.born), 0, 1), wide = h.end - h.x;
    const out = clamp((h.until - now) / 0.28, 0, 1);
    this.low.put("crack", (h.x + h.end) / 2, 0.24, 0.55, wide / 2, 0.5, (0.35 + 0.65 * u) * out, tones[3], 1, h.x);
    const count = max(5, Math.round(wide / 0.34));
    for (let i = 0; i < count; i++) {
      const c = chance(i + h.x), d = chance(i * 3.7 + h.x + 5);
      const x = h.x + (wide * (i + 0.3 + 0.4 * c)) / count;
      const since = now - h.at - 0.05 * d;
      const up = since < 0 ? 0.13 * smooth(u, 0.35 + 0.3 * d, 1) : (1 - Math.exp(-since * 26) * cos(since * 24)) * 1;
      const tall = thornHeight * (0.72 + 0.42 * d) * up * out;
      if (tall < 0.02) continue;
      node.position.set(x, -0.1, -0.45 + 1.15 * c);
      node.rotation.set(0.2 * (c - 0.5), c < 0.5 ? 0.3 * d : PI + 0.3 * d, (d - 0.5) * 0.5 * (since < 0 ? 1.8 : 1), "ZYX");
      node.scale.set(0.78 * min(1, 0.45 + up), tall, 0.78);
      this.brambles.add(since < 0 ? 1.4 * u : 1.6 * Math.exp(-since * 3) + 0.3);
    }
  }
}
