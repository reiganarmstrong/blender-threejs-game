import * as T from "three";
import { noise } from "./ElementNoise";

const { sin, cos, PI, max, min } = Math;
export type Knot = [x: number, y: number, z: number, radius: number];
const color = (c: T.ColorRepresentation) => new T.Color(c);

// Gathers roots, leaves and shells into one painted mesh. U runs along the length of each
// piece, so light can travel down it.
export class Growth {
  private positions: number[] = [];
  private colors: number[] = [];
  private uv: number[] = [];
  private indices: number[] = [];
  private seed: number;
  constructor(seed = 1) {
    this.seed = Math.floor(seed * 7919) | 1;
  }
  rand() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  private vertex(p: T.Vector3, c: T.Color, u: number, v: number) {
    this.positions.push(p.x, p.y, p.z);
    this.colors.push(c.r, c.g, c.b);
    this.uv.push(u, v);
  }
  private stitch(count: number) {
    const base = this.positions.length / 3 - count * 2;
    for (let i = base; i < base + count - 1; i++) this.indices.push(i, i + 1, i + count, i + 1, i + count + 1, i + count);
  }
  // A fluted limb that tapers from knot to knot.
  limb(points: Knot[], dark: T.ColorRepresentation, light: T.ColorRepresentation, sides = 8, steps = points.length * 7) {
    const spine = new T.CatmullRomCurve3(points.map(([x, y, z]) => new T.Vector3(x, y, z)));
    const [a, b] = [color(dark), color(light)];
    const phase = this.rand() * 6;
    const tangent = new T.Vector3(), centre = new T.Vector3(), side = new T.Vector3(), normal = new T.Vector3(0.1, 0.2, 1), p = new T.Vector3();
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, k = u * (points.length - 1), j = min(points.length - 2, Math.floor(k));
      const r = T.MathUtils.lerp(points[j][3], points[j + 1][3], k - j);
      spine.getPoint(u, centre);
      spine.getTangent(u, tangent);
      side.crossVectors(tangent, normal).normalize();
      normal.crossVectors(side, tangent).normalize();
      for (let s = 0; s <= sides; s++) {
        const angle = (s / sides) * 2 * PI;
        const flute = sin(angle * 3 + phase + u * 5) * 0.12;
        p.copy(centre).addScaledVector(normal, cos(angle) * r * (1 + flute)).addScaledVector(side, sin(angle) * r * (1 + flute));
        this.vertex(p, a.clone().lerp(b, max(0, min(1, 0.45 + (0.45 * (p.y - centre.y)) / (r + 1e-4) + flute * 2))), u, s / sides);
      }
      if (i) this.stitch(sides + 1);
    }
    return this;
  }
  // A creased blade. It leaves along (dx, dy, dz) and droops under its own weight.
  leaf(x: number, y: number, z: number, dx: number, dy: number, dz: number, width: number, droop: number, dark: T.ColorRepresentation, light: T.ColorRepresentation) {
    const along = new T.Vector3(dx, dy, dz), length = along.length();
    const across = new T.Vector3().crossVectors(along, new T.Vector3(0, 0.25, 1)).normalize();
    const lift = new T.Vector3().crossVectors(across, along).normalize();
    const [a, b] = [color(dark), color(light)];
    const p = new T.Vector3();
    for (let i = 0; i <= 8; i++) {
      const u = i / 8, w = width * sin(PI * u ** 0.78) ** 0.8;
      for (const s of [-1, -0.45, 0, 0.45, 1]) {
        p.set(x, y, z).addScaledVector(along, u).addScaledVector(across, s * w).addScaledVector(lift, Math.abs(s) * w * 0.38);
        p.y -= droop * length * u * u;
        this.vertex(p, a.clone().lerp(b, 0.12 + 0.6 * u + (s === 0 ? 0.28 : 0) - 0.12 * Math.abs(s)), u, s);
      }
      if (i) this.stitch(5);
    }
    return this;
  }
  // A turned shell. `flute` scallops it more towards the end of the profile.
  shell(profile: [r: number, y: number][], inner: T.ColorRepresentation, outer: T.ColorRepresentation, sides = 28, lobes = 0, flute = 0, x = 0, y = 0, z = 0) {
    const [a, b] = [color(inner), color(outer)];
    const p = new T.Vector3();
    profile.forEach(([r, h], i) => {
      const u = i / (profile.length - 1);
      for (let s = 0; s <= sides; s++) {
        const angle = (s / sides) * 2 * PI, wave = cos(angle * lobes) * flute * u * u;
        p.set(x + sin(angle) * r * (1 + wave), y + h - wave * r * 0.6, z + cos(angle) * r * (1 + wave));
        this.vertex(p, a.clone().lerp(b, u), u, s / sides);
      }
      if (i) this.stitch(sides + 1);
    });
    return this;
  }
  build() {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(this.colors, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    geo.setIndex(this.indices);
    geo.computeVertexNormals();
    return geo;
  }
  mesh(material = living()) {
    return new T.Mesh(this.build(), material);
  }
}

const surfaceVertex = `
  varying vec3 n, q, tint;
  varying vec2 st;
  void main() {
    q = position;
    st = uv;
    tint = color;
    n = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`;
// Painted bark, moss and leaf, lit like the banks. `glow` warms the whole piece and
// `pulse` sends light along it, leaving a lit trail behind.
export type Living = T.ShaderMaterial;
export function living({ glow = 0xffffff as T.ColorRepresentation, gloss = 0, through = 0 } = {}): Living {
  return new T.ShaderMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    uniforms: { glowTint: { value: color(glow) }, glow: { value: 0 }, pulse: { value: -1 }, gloss: { value: gloss }, through: { value: through } },
    vertexShader: surfaceVertex,
    fragmentShader: `
    varying vec3 n, q, tint;
    varying vec2 st;
    uniform vec3 glowTint;
    uniform float glow, pulse, gloss, through;
    ${noise}
    void main() {
      vec3 m = normalize(n) * (gl_FrontFacing ? 1. : -1.);
      float sky = .5 + .5 * dot(m, normalize(vec3(-.4, .8, .45)));
      // Fibres run the length of bark and blade alike.
      float fibre = vnoise(vec3(st.y * 11., st.x * 9., q.z * 2.)) * .6 + vnoise(vec3(st.y * 27., st.x * 16., q.x)) * .4;
      float grain = vnoise(q * 6.) * .45 + fibre * .55;
      float rim = pow(1. - abs(m.z), 2.6);
      vec3 col = tint * (.17 + .92 * sky * sky + through) * (.38 + 1.12 * grain);
      col += tint * rim * (.12 + sky * .6);
      col += gloss * pow(max(0., dot(m, normalize(vec3(-.45, .7, .8)))), 24.) * vec3(1., 1., .94);
      col += glowTint * glow * (.35 + .65 * rim + tint * 1.3);
      col += glowTint * (2.2 * exp(-abs(st.x - pulse) * 15.) + .4 * step(st.x, pulse)) * step(0., pulse);
      gl_FragColor = vec4(col, 1.);
      #include <colorspace_fragment>
    }`,
  });
}

// A lotus that opens petal by petal. Every petal is an arc whose lean and curl unwind together.
export function lotus(accent: number) {
  const data: number[] = [], uv: number[] = [], indices: number[] = [];
  const rings = [
    { n: 5, ring: 0, turn: 0.3 },
    { n: 7, ring: 1, turn: 0 },
    { n: 6, ring: 2, turn: 0.5 },
    { n: 5, ring: 3, turn: 0.2 },
  ];
  const total = rings.reduce((sum, r) => sum + r.n, 0);
  let petal = 0;
  for (const { n, ring, turn } of rings)
    for (let k = 0; k < n; k++, petal++) {
      const base = data.length / 3;
      for (let i = 0; i <= 14; i++)
        for (let j = 0; j <= 6; j++) {
          data.push(((k + turn) / n) * 2 * PI, ring, petal / (total - 1));
          uv.push(j / 3 - 1, i / 14);
          if (i < 14 && j < 6) {
            const v = base + i * 7 + j;
            indices.push(v, v + 1, v + 7, v + 1, v + 8, v + 7);
          }
        }
    }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(data, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  const mesh = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { open: { value: 0 }, t: { value: 0 }, heart: { value: 0 }, accent: { value: color(accent) } },
      vertexShader: `
      uniform float open, t;
      varying vec3 n;
      varying vec2 st;
      varying float ring, bloom;
      vec3 petal(vec2 p, float a, float o) {
        // Lean and curl of the closed and the open petal, then length and width.
        vec4 pose = ring < .5 ? vec4(.86, -1.42, 1.5, .5) : ring < 1.5 ? vec4(.76, -1.5, 1.42, -.62) : ring < 2.5 ? vec4(.64, -1.3, 1.02, -.5) : vec4(.5, -1., .6, -.42);
        vec2 size = ring < .5 ? vec2(.98, .27) : ring < 1.5 ? vec2(1.62, .46) : ring < 2.5 ? vec2(1.46, .42) : vec2(1.2, .33);
        float lean = mix(pose.x, pose.z, o), curl = mix(pose.y, pose.w, o);
        if (abs(curl) < .03) curl = .03;
        float r = .05 + size.x * (cos(lean) - cos(lean + curl * p.y)) / curl;
        float h = size.x * (sin(lean + curl * p.y) - sin(lean)) / curl;
        float w = size.y * pow(max(0., sin(3.14159 * pow(p.y, 1.12))), .72) + .05 * (1. - p.y);
        float wrap = a + p.x * w / (abs(r) + .17);
        vec3 closed = vec3(sin(wrap) * r, h, cos(wrap) * r);
        vec3 radial = vec3(sin(a), 0., cos(a)), side = vec3(cos(a), 0., -sin(a));
        float slope = lean + curl * p.y;
        vec3 inward = vec3(0., sin(slope), 0.) - radial * cos(slope);
        vec3 flat_ = radial * r + vec3(0., h, 0.) + side * p.x * w + inward * p.x * p.x * w * .42;
        return mix(closed, flat_, o * .9);
      }
      void main() {
        float a = position.x;
        ring = position.y;
        st = uv;
        float order = position.z * .64;
        float o = clamp((open - order) / .36, 0., 1.);
        bloom = o = o * o * (3. - 2. * o);
        // A slow breath, stronger at the tips.
        o += (.028 + .02 * open) * sin(t * 1.3 + a * 2. + ring) * uv.y;
        vec3 p = petal(uv, a, o);
        vec3 du = petal(uv + vec2(.02, 0.), a, o) - p, dv = petal(uv + vec2(0., uv.y > .97 ? -.02 : .02), a, o) - p;
        n = normalize(normalMatrix * cross(du, dv) * (uv.y > .97 ? -1. : 1.));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
      fragmentShader: `
      uniform float t, heart, open;
      uniform vec3 accent;
      varying vec3 n;
      varying vec2 st;
      varying float ring, bloom;
      ${noise}
      void main() {
        vec3 m = normalize(n);
        if (m.z < 0.) m = -m;
        float sky = .5 + .5 * dot(m, normalize(vec3(-.4, .8, .5)));
        float rim = pow(1. - abs(m.z), 2.2);
        float vein = pow(abs(sin((st.x * (1.6 - .7 * st.y)) * 9.)), 14.) * (1. - st.y);
        vec3 deep = ring < .5 ? vec3(.012, .1, .07) : vec3(.24, .02, .22);
        vec3 pale = ring < .5 ? vec3(.12, .42, .13) : mix(vec3(.86, .2, .46), vec3(1., .8, .74), smoothstep(.35, 1., st.y));
        vec3 col = mix(deep, pale, smoothstep(0., .72, st.y + .1 * vnoise(vec3(st * 7., ring))));
        col *= .22 + .84 * sky * sky;
        col = mix(col, deep, vein * .45);
        // What sleeps inside shines through where the petals are thin.
        float lamp = exp(-pow((st.y - .42) * 2.7, 2.)) * (1. - .55 * abs(st.x));
        col += accent * lamp * heart * (ring < .5 ? .35 : 1.) * (1. - .85 * bloom);
        col += accent * exp(-st.y * 6.) * bloom * heart * .8;
        col += rim * mix(vec3(.42, .3, .5), accent, .3) * .5;
        gl_FragColor = vec4(col, 1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  mesh.frustumCulled = false;
  return mesh;
}

// Loose sparks, rings, petals and puffs. One draw call, premultiplied so soft smoke and
// bright light can share it.
export type Mote = {
  x: number; y: number; z?: number; vx?: number; vy?: number; fall?: number; drag?: number;
  size: number; grow?: number; life: number; color: number; look?: "spark" | "ring" | "petal" | "puff" | "glint"; spin?: number; delay?: number;
};
const looks = { spark: 0, ring: 1, petal: 2, puff: 3, glint: 4 };
const capacity = 420;
const matrix = new T.Matrix4(), turn = new T.Matrix4();
export class Motes extends T.InstancedMesh<T.PlaneGeometry, T.ShaderMaterial> {
  private live: (Mote & { age: number; angle: number })[] = [];
  private tints = new T.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(T.DynamicDrawUsage);
  private looks = new T.InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(T.DynamicDrawUsage);
  constructor() {
    super(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.OneMinusSrcAlphaFactor,
        vertexShader: `
        attribute vec3 hue;
        attribute vec2 look;
        varying vec2 p, k;
        varying vec3 c;
        void main() {
          p = position.xy;
          c = hue;
          k = look;
          gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.);
        }`,
        fragmentShader: `
        varying vec2 p, k;
        varying vec3 c;
        ${noise}
        void main() {
          float r = length(p), u = k.y, fade = (1. - u) * smoothstep(0., .08, u), a = 0., solid = 0.;
          if (k.x < .5) a = (exp(-r * r * 26.) * 1.6 + exp(-r * r * 5.) * .5) * smoothstep(1., .6, r);
          else if (k.x < 1.5) { float w = mix(.07, .018, u); a = exp(-pow((r - .86) / w, 2.)) * .42 + .05 * smoothstep(.3, .86, r) * step(r, .86); }
          else if (k.x < 2.5) {
            float w = .42 * pow(max(0., 1. - p.y * p.y), .8);
            solid = a = smoothstep(w, w - .12, abs(p.x)) * (.75 + .5 * smoothstep(.0, .1, abs(p.x)));
            fade = smoothstep(0., .1, u) * (1. - smoothstep(.6, 1., u));
          } else if (k.x < 3.5) {
            float n = vnoise(vec3(p * 1.7 + c.xy * 9., u * 1.6)) * .6 + vnoise(vec3(p * 4., u * 2.)) * .4;
            a = smoothstep(1., .1, r + (n - .5) * .9) * .3;
            solid = a * .95;
          } else a = max(0., 1. - pow(abs(p.x * p.y) * 34., .4)) * smoothstep(1., .1, r) * 1.7;
          gl_FragColor = vec4(c * a * fade, solid * fade);
          #include <colorspace_fragment>
        }`,
      }),
      capacity,
    );
    this.geometry.setAttribute("hue", this.tints);
    this.geometry.setAttribute("look", this.looks);
    this.frustumCulled = false;
    this.count = 0;
    this.renderOrder = 3;
  }
  drift(m: Mote) {
    if (this.live.length < capacity) this.live.push({ ...m, age: -(m.delay ?? 0), angle: Math.random() * 6 });
  }
  burst(n: number, make: (i: number, angle: number) => Mote) {
    for (let i = 0; i < n; i++) this.drift(make(i, i * 2.39996));
  }
  empty() {
    this.live = [];
  }
  update(dt: number) {
    const c = new T.Color();
    this.count = 0;
    this.live = this.live.filter((m) => {
      m.age += dt;
      if (m.age >= m.life) return false;
      if (m.age < 0) return true;
      const slow = Math.exp(-(m.drag ?? 0) * dt);
      m.vx = (m.vx ?? 0) * slow;
      m.vy = (m.vy ?? 0) * slow - (m.fall ?? 0) * dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      const u = m.age / m.life;
      const size = m.size * (1 + ((m.grow ?? 1) - 1) * (1 - (1 - u) ** 2));
      const angle = m.look === "petal" || m.look === "glint" ? m.angle + (m.spin ?? 0) * m.age : 0;
      const flip = m.look === "petal" ? 0.35 + 0.65 * Math.abs(cos(m.age * 5 + m.angle)) : 1;
      matrix.makeScale(size * flip, size, 1).premultiply(turn.makeRotationZ(angle)).setPosition(m.x, m.y, m.z ?? 0.3);
      this.setMatrixAt(this.count, matrix);
      c.setHex(m.color).toArray(this.tints.array, this.count * 3);
      this.looks.setXY(this.count++, looks[m.look ?? "spark"], u);
      return true;
    });
    this.instanceMatrix.needsUpdate = this.tints.needsUpdate = this.looks.needsUpdate = true;
  }
}

// Shafts and threads of light between points.
export interface Ray { ax: number; ay: number; bx: number; by: number; width: number; power: number }
const rayLimit = 12;
export class Rays extends T.Mesh<T.BufferGeometry, T.ShaderMaterial> {
  // `shaft` is a dusty beam of moonlight, otherwise a fine thread with a running glimmer.
  constructor(tint: number, shaft: boolean) {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.BufferAttribute(new Float32Array(rayLimit * 12), 3).setUsage(T.DynamicDrawUsage));
    geo.setAttribute("span", new T.BufferAttribute(new Float32Array(rayLimit * 16), 4).setUsage(T.DynamicDrawUsage));
    geo.setIndex(Array.from({ length: rayLimit }, (_, i) => [0, 1, 2, 2, 1, 3].map((k) => k + i * 4)).flat());
    super(
      geo,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
        uniforms: { t: { value: 0 }, tint: { value: color(tint) }, shaft: { value: shaft ? 1 : 0 } },
        vertexShader: `
        attribute vec4 span;
        varying vec4 s;
        varying vec2 w;
        void main() { s = span; w = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: `
        varying vec4 s; // Distance along, across, length, power.
        varying vec2 w;
        uniform float t, shaft;
        uniform vec3 tint;
        ${noise}
        void main() {
          float d = abs(s.y);
          float ends = smoothstep(0., .22, s.x) * smoothstep(0., .22, s.z - s.x);
          float a;
          vec3 col = tint;
          if (shaft > .5) {
            float mist = vnoise(vec3(w * 1.5 + vec2(t * .22, -t * .3), t * .25)) * .65 + vnoise(vec3(w * 4.2 - vec2(0., t * .5), t * .4)) * .35;
            float body = exp(-d * d * 4.4) * (.22 + .95 * mist * mist);
            float core = exp(-d * d * 34.) * (.6 + .5 * mist);
            float streak = .75 + .25 * sin(s.y * 26. + 2. * vnoise(vec3(s.x * .6, s.y * 3., t * .4)) * 6.);
            // Dust crosses the light and flares for a moment.
            vec2 cell = w * 5. + vec2(t * .3, -t * .55), id = floor(cell);
            float seed = hash1(vec3(id, 3.));
            float dust = step(.86, seed) * exp(-dot(fract(cell) - .5, fract(cell) - .5) * 90.) * (.5 + .5 * sin(t * 3. + seed * 80.)) * smoothstep(1., .3, d);
            a = body * .8 * streak + core * .42 + dust * 1.5;
            col = mix(tint, vec3(1.), core * .5 + dust);
            ends = 1.;
          } else {
            float run = fract(s.x * .32 - t * .5);
            a = exp(-d * d * 90.) * 1.1 + exp(-d * d * 7.) * .3 + exp(-pow((run - .5) * 9., 2.)) * exp(-d * d * 22.) * 1.3;
            col = mix(tint, vec3(1.), exp(-d * d * 60.) * .6);
          }
          a *= s.w * ends * smoothstep(1., .75, d);
          gl_FragColor = vec4(col, a);
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.frustumCulled = false;
    this.renderOrder = 2;
  }
  set(rays: Ray[], t: number, z: number) {
    const { position, span } = this.geometry.attributes as Record<string, T.BufferAttribute>;
    rays.slice(0, rayLimit).forEach((r, i) => {
      const dx = r.bx - r.ax, dy = r.by - r.ay, length = Math.hypot(dx, dy) || 1;
      const nx = (-dy / length) * r.width, ny = (dx / length) * r.width;
      [[r.ax, r.ay, 0, 1], [r.ax, r.ay, 0, -1], [r.bx, r.by, length, 1], [r.bx, r.by, length, -1]].forEach(([x, y, along, side], j) => {
        position.setXYZ(i * 4 + j, x + nx * side, y + ny * side, z);
        span.setXYZW(i * 4 + j, along, side, length, r.power);
      });
    });
    position.needsUpdate = span.needsUpdate = true;
    this.geometry.setDrawRange(0, min(rays.length, rayLimit) * 6);
    this.material.uniforms.t.value = t;
  }
}
