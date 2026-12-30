import * as T from "three";
import { colorsAt } from "./Forest";
import type { Simulation } from "./Simulation";
import { arena, course, relief, type Ledge } from "./level";
import { dawnAt, dawnFront } from "./Monuments";

const { sin, cos, PI, max, min } = Math;
const tau = 2 * PI;
type Knot = [x: number, y: number, z: number, radius: number];
function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Seamless multi-scale texture. Compress V around the grain of a limb and
// stretch it over a cliff, so the same flecks read as wood fibres or lichen.
export const forestTime = { value: 0 };
// Footprints last just long enough for the bent grass to spring back after
// the hound follows. Sample by elapsed game time, independent of frame rate.
const footprints = {value: Array.from({length:16}, () => new T.Vector4())};
const footprintCount = {value:0};
let lastStamp = -1;
let previous: Simulation | undefined;
export function brushGrass(s: Simulation) {
  const feet = footprints.value;
  if (previous !== s || s.time < lastStamp || Math.abs(s.x - feet[0].x) > 4) {
    previous = s;
    footprintCount.value = 2;
    lastStamp = s.time;
  } else if (s.time - lastStamp >= 0.06) {
    footprintCount.value = Math.min(feet.length,footprintCount.value + 2);
    for(let i=footprintCount.value-1;i>=2;i--) feet[i].copy(feet[i-2]);
    lastStamp = s.time;
  }
  feet[0].set(s.x,s.y,s.dash > 0 ? 21*s.face : s.vx,s.time);
  feet[1].set(s.dog.x,s.dog.y,s.dog.speed,s.time);
}
// A slam sends two crests along the bank. The shader moves the same terrain
// vertices that carry the moss, turf and grass, in world space across joins.
const crests = { value: Array.from({ length: 4 }, () => new T.Vector4()) };
const crestCount = { value: 0 };
const suspensionHeight = 24;
export function positionLift(support: T.Object3D, deck: T.Object3D, travel: number) {
  // Scale only the vines. Both lower ends follow the deck, both tops stay put.
  deck.position.y = support.position.y = travel;
  support.scale.y = (suspensionHeight - travel) / suspensionHeight;
}
function surface() {
  const rand = random(823),
    size = 256;
  const field = new Float32Array(size * size);
  for (const n of [4, 8, 16, 32, 64, 128, 256]) {
    const grid = Float32Array.from({ length: n * n }, () => rand() - 0.5);
    const sample = (x: number, y: number) => grid[(x % n) + n * (y % n)];
    for (let i = 0; i < field.length; i++) {
      const u = ((i % size) * n) / size,
        v = (Math.floor(i / size) * n) / size;
      const x = Math.floor(u),
        y = Math.floor(v);
      const a = T.MathUtils.lerp(sample(x, y), sample(x + 1, y), u - x);
      const b = T.MathUtils.lerp(sample(x, y + 1), sample(x + 1, y + 1), u - x);
      field[i] += T.MathUtils.lerp(a, b, v - y) * (n === 256 ? 0.22 : 0.4);
    }
  }
  const data = new Uint8ClampedArray(field.length * 4);
  field.forEach((v, i) => {
    const value = 184 + v * 157 + (v - field[(i + size) % field.length]) * 137;
    data.set([value, value, value, 255], i * 4);
  });
  const tex = new T.DataTexture(new Uint8Array(data.buffer), size, size);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  const mat = new T.MeshBasicMaterial({ map: tex, vertexColors: true, side: T.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.forestTime = forestTime;
    shader.uniforms.dawnAt = dawnAt;
    shader.uniforms.dawnFront = dawnFront;
    shader.uniforms.footprints = footprints;
    shader.uniforms.footprintCount = footprintCount;
    shader.uniforms.crests = crests;
    shader.uniforms.crestCount = crestCount;
    shader.vertexShader =
      "attribute float flex; uniform float forestTime, dawnFront; uniform vec3 dawnAt; uniform vec4 footprints[16]; uniform int footprintCount; uniform vec4 crests[4]; uniform int crestCount;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      vec3 world=(modelMatrix*vec4(position,1.)).xyz;
      float breeze=sin(world.x*0.87+forestTime*1.8)+0.51*sin(world.y*1.67+forestTime*2.7);
      // A negative flex marks a blade, weighted from a pinned root to a free tip.
      if(flex<0.){
        // Read contact at the root, so even the tallest blades fold together.
        vec2 root=vec2(modelMatrix[3].x+uv.x,world.y+flex/uv.y+.05);
        float bend=0.,press=0.,spring=0.,glint=0.;
        for(int i=0;i<footprintCount;i++){
          vec4 foot=footprints[i];
          vec2 d=root-foot.xy;
          if(abs(d.x)>1.15 || abs(d.y)>.83) continue;
          float age=max(0.,forestTime-foot.w);
          float speed=clamp(foot.z/5.3,-1.,1.);
          float reach=1.-smoothstep(.2,1.08,length(vec2(d.x,1.34*d.y)));
          float contact=reach*(1.-smoothstep(.035,.28,age));
          if(contact>press){
            bend=contact*mix(.95*clamp(d.x*3.,-1.,1.),speed,.87*abs(speed));
            press=contact;
          }
          spring+=reach*speed*smoothstep(.13,.28,age)*(1.-smoothstep(.28,.46,age));
          glint=max(glint,reach*abs(speed)*(1.-smoothstep(.06,.36,age)));
        }
        float sway=breeze+.37*sin(root.x*4.2+forestTime*3.9+world.z);
        float curl=clamp(bend-.115*clamp(spring,-2.8,2.8)+.145*sway,-1.05,1.05);
        transformed.xy+=(-flex)*vec2(curl,-.57*press-.15*abs(curl));
        vColor.rgb*=1.+glint*uv.y*.94;
      }else transformed.xy+=flex*vec2(breeze,0.3*breeze);
      for(int i=0; i<crestCount; i++){
        vec4 crest=crests[i];
        vec2 d=world.xy-crest.xy;
        if(abs(d.x)>2.1 || abs(d.y)>1.65 || abs(world.z)>2.6) continue;
        float fracture=sin(14.*world.x+3.*world.z)*.55+sin(29.*world.x-7.*world.z)*.45;
        float u=d.x*crest.z + .078*fracture;
        float weight=crest.w*(1.-smoothstep(.68,1.65,abs(d.y)))*(1.-smoothstep(1.34,2.6,abs(world.z)));
        float heave=(1.-smoothstep(.035,.66,abs(u)))*weight;
        float trough=(1.-smoothstep(.03,.45,abs(u+.73)))*weight;
        float rebound=(1.-smoothstep(.03,.58,abs(u+1.31)))*weight;
        transformed.y+=heave*(.52+.113*fracture)-.14*trough+.063*rebound;
        transformed.x+=crest.z*(.085*heave-.061*trough+max(-flex,0.)*(heave-.62*trough));
        vColor.rgb*=1.+heave*.38-trough*.56;
        vColor.rgb+=vec3(.26,.085,.012)*heave*smoothstep(-.65,.22,fracture);
      }
      // Patches of skylight reach from the canopy down to the moss.
      float ray=world.x-world.y*0.55+0.39*breeze;
      float light=sin(ray*0.86)+0.51*cos(ray*2.14);
      vColor.rgb*=0.87+0.55*smoothstep(-0.58,1.43,light);
      vColor.rgb+=vec3(0.024,0.12,0.13)*smoothstep(0.65,1.49,light)*smoothstep(1.0,5.4,-world.z);
      if(dawnFront>0.){
        // Scorched turf greens again as the dawn passes over it.
        float day=smoothstep(-4.,4.,dawnFront-8.-abs(world.x-dawnAt.x)-1.4*breeze);
        vec3 c=vColor.rgb;
        // Bark is redder than it is gold. It warms to brown while the leaves turn green.
        vec3 bark=vec3(.7*c.r+.2*c.g,.4*c.r+.38*c.g,.2*c.r+.34*c.b),green=vec3(.46*c.r+.26*c.g,.66*c.r+.42*c.g,.16*c.r+.44*c.b);
        vColor.rgb=mix(c,mix(bark,green,smoothstep(-.01,.05,c.g-c.b)),day);
      }
    `,
      );
  };
  return mat;
}
const material = surface();

// Stitch successive cross-sections. Bake the canopy shade and sky light
// into one indexed mesh per stretch of forest.
class Weave {
  positions: number[] = [];
  colors: number[] = [];
  uv: number[] = [];
  flex: number[] = [];
  indices: number[] = [];
  vertex(x: number, y: number, z: number, c: T.Color, u: number, v: number, flex = 0) {
    this.positions.push(x, y, z);
    this.colors.push(c.r, c.g, c.b);
    this.uv.push(u, v);
    this.flex.push(flex);
  }
  stitch(count: number) {
    const base = this.positions.length / 3 - count * 2;
    for (let i = base; i < base + count - 1; i++)
      this.indices.push(i, i + 1, i + count, i + 1, i + count + 1, i + count);
  }
  mesh() {
    const geo = new T.BufferGeometry();
    for (const [name, data, n] of [
      ["position", this.positions, 3],
      ["uv", this.uv, 2],
      ["flex", this.flex, 1],
      ["color", this.colors, 3],
    ] as const)
      geo.setAttribute(name, new T.Float32BufferAttribute(data, n));
    geo.setIndex(this.indices);
    return new T.Mesh(geo, material);
  }
}

export function landscape(p: Ledge) {
  const width = p.end - p.x;
  const rand = random(1346 + Math.floor(p.x * 1961));
  const [deep, bark, shadow, moss, sun, mist] = colorsAt(p.x+width/2);
  const mix = (a: T.Color, b: T.Color, t: number) => a.clone().lerp(b, Math.max(0, Math.min(1, t)));
  const at = (x: number) => relief(p, p.x + x);
  const permanent = new Weave(),
    path = new Weave();
  let batch = permanent;

  // Sweep fluted, tapering roots along a Catmull-Rom spine. The control
  // radii describe the buttress, elbow and tip independently.
  function limb(points: Knot[], dark: T.Color, light: T.Color, sides = 10, steps = 18, fadeBase = false) {
    const spine = new T.CatmullRomCurve3(points.map(([x, y, z]) => new T.Vector3(x, y, z)));
    const seed = rand() * tau;
    let normal = new T.Vector3(0, 0, 1);
    const tangent = new T.Vector3(),
      center = new T.Vector3(),
      side = new T.Vector3();
    let length = 0;
    const prev = spine.getPoint(0);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        k = t * (points.length - 1),
        a = min(points.length - 2, Math.floor(k));
      const r = T.MathUtils.lerp(points[a][3], points[a + 1][3], k - a);
      spine.getPoint(t, center);
      length += center.distanceTo(prev);
      prev.copy(center);
      spine.getTangent(t, tangent);
      if (Math.abs(tangent.dot(normal)) > 0.999) normal.set(1, 0, 0);
      side.crossVectors(tangent, normal).normalize();
      normal.crossVectors(side, tangent).normalize();
      for (let j = 0; j <= sides; j++) {
        const v = j / sides,
          angle = v * tau + 0.31 * sin(t * 6 + seed);
        const flute = sin(v * tau * 5 + seed + t * 4) * 0.095 + sin(v * tau * 3 - t * 8) * 0.062;
        const radius = r * (1 + flute);
        const nx = cos(angle) * normal.x + sin(angle) * side.x;
        const ny = cos(angle) * normal.y + sin(angle) * side.y;
        const nz = cos(angle) * normal.z + sin(angle) * side.z;
        const c = mix(dark, light, 0.19 + ny * 0.58 - nx * 0.17 + nz * 0.14 + 1.73 * flute);
        if (fadeBase) c.lerp(mix(deep, mist, 0.19), 1 - T.MathUtils.smoothstep(t, 0.21, 0.78));
        batch.vertex(
          center.x + radius * nx,
          center.y + radius * ny,
          center.z + radius * nz,
          c,
          length / 4.8,
          v * 3,
        );
      }
      if (i) batch.stitch(sides + 1);
    }
  }

  // Creased blades with drooping tips, in fans of different heights.
  function frond(
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    arch: number,
    w: number,
    base: T.Color,
    tip: T.Color,
  ) {
    const len = Math.hypot(dx, dy) || 1;
    for (let i = 0; i <= 6; i++) {
      const t = i / 6,
        lift = sin(PI * t);
      const spread = w * lift ** 0.72 * (0.86 + 0.14 * sin(12 * t));
      const c = mix(base, tip, 0.04 + t * 0.76 + lift * 0.25);
      for (const side of [-1, 0, 1])
        batch.vertex(
          x + dx * t - ((side * dy) / len) * spread,
          y + dy * t + lift * arch + ((side * dx) / len) * spread,
          z + lift * (side === 0 ? w * 0.89 : 0) + w * t,
          c.clone().multiplyScalar(side < 0 ? 0.51 : side ? 0.82 : 1.28),
          t,
          0.09 * side,
          t * t * len * 0.064,
        );
      if (i) batch.stitch(3);
    }
  }
  function spray(x: number, y: number, z: number, h: number, base: T.Color, tip: T.Color, n = 9) {
    for (let i = 0; i < n; i++) {
      const k = (2 * (i + rand() * 0.77)) / n - 1;
      const a = h * (0.57 + rand() * 0.58);
      frond(
        x,
        y,
        z + rand() * 0.14,
        a * k * 1.33,
        a * (0.93 - 1.31 * Math.abs(k)),
        a * (0.14 + Math.abs(k) * 0.22),
        a * (0.061 + rand() * 0.093),
        base,
        mix(base, tip, 0.24 + 0.75 * rand()),
      );
    }
  }
  function vine(x: number, y: number, z: number, h: number, base: T.Color, tip: T.Color) {
    const bend = rand() * 0.53 - 0.26;
    limb(
      [
        [x, y, z, 0.034],
        [x + bend, y - h * 0.54, z + 0.07, 0.019],
        [x, y - h, z, 0.005],
      ],
      base,
      tip,
      4,
      8,
    );
    for (let j = 0, d = 0; d < h; d += 0.12 + rand() * 0.14, j++) {
      const a = (1 - (d / h) * 0.63) * (0.16 + rand() * 0.26);
      frond(
        x + bend * sin((d / h) * PI),
        y - d,
        z + 0.08,
        (j % 2 ? 1 : -1) * a * 0.67,
        -a,
        0.038,
        a * 0.27,
        base,
        mix(base, tip, rand()),
      );
    }
  }
  function fern(x: number, y: number, z: number, h: number, d: number, dark: T.Color, tip: T.Color) {
    // Paired leaflets gradually turn and shrink towards the tip.
    const spine: Knot[] = [];
    for (let i = 0; i <= 11; i++) {
      const t = i / 11;
      const u = x + d * h * (t * 0.74 + t * t * 0.36);
      const v = y + h * (t * 1.93 - t * t * 1.58);
      spine.push([u, v, z, 0.017 * h * (1 - 0.82 * t)]);
      if (i < 2) continue;
      const a = h * (0.07 + 0.28 * sin(PI * t) ** 0.8) * (1.04 - 0.43 * t);
      for (const k of [-1, 1]) {
        frond(
          u,
          v,
          z + 0.008,
          d * a * (0.62 + k * (t - 0.69) * 1.96),
          a * (k + 0.44 - t),
          a * 0.18,
          a * 0.16,
          dark,
          tip,
        );
      }
    }
    limb(spine, dark, tip, 3, 11);
  }
  function blossoms(x: number, y: number, z: number, scale: number) {
    const blood = new T.Color(p.zone === 1 ? 0xc64194 : 0xd12b38);
    const heart = new T.Color(0xffdc63).multiplyScalar(1.87);
    for (let j = 0; j < 3; j++) {
      const w = scale * (0.65 + rand() * 0.56),
        dx = (j - 1) * 0.34 * w;
      limb(
        [
          [x, y, z, 0.018],
          [x + dx * 0.27, y + w * 0.5, z, 0.015],
          [x + dx, y + w, z, 0.011],
        ],
        shadow,
        sun,
        4,
        6,
      );
      for (let i = 0; i < 5; i++) {
        const side = i % 2 ? 1 : -1;
        const k = 0.58 + 0.09 * i;
        frond(
          x + dx * k * k,
          y + w * k,
          z + 0.03,
          side * w * (0.26 - 0.032 * i),
          w * 0.19,
          -w * 0.048,
          w * 0.068,
          blood,
          mix(blood, heart, i * 0.19),
        );
      }
    }
  }
  function tree(x: number, y: number, z: number, lean: number, r: number) {
    const fog = z < -5 ? 0.36 : 0.096;
    const base = mix(deep, mist, fog),
      rim = mix(shadow, mist, fog + 0.38);
    const trunk = [
      [x - 1, y - 17, z, 2 * r],
      [x, y - 2, z, 1.83 * r],
      [x + lean * 0.38, y + 3, z + 0.36, 1.09 * r],
      [x + lean, y + 9, z, 0.91 * r],
      [x + lean - 1.5, y + 18, z, 0.61 * r],
      [x + lean + 2, y + 33, z, 0.48 * r],
    ] as Knot[];
    limb(trunk, base, rim, 24, 52);
    const crown = mix(moss, mist, 0.47);
    for (const d of [-1, 1]) {
      const h = y + 6 + rand() * 5,
        start = x + lean * 0.7;
      const range = 0.65 + rand() * 0.79;
      const a = d * range;
      limb(
        [
          [start, h - 3, z, r * 0.69],
          [start + 1.9 * a, h, z + 0.2, r * 0.52],
          [start + 5 * a, h + 1, z + 0.6, r * 0.29],
          [start + 7 * a, h + 3, z, 0.043],
        ],
        base,
        rim,
      );
      for (let j = 0; j < 9; j++) {
        const k = 1.45 + j * 0.67;
        const u = start + k * a,
          v = h + (k - 1.9) * 0.29 + max(0, k - 5) * 0.68;
        spray(u, v, z + 0.97, 0.7 + rand() * 1.24, base, mix(rim, crown, rand() * 0.68), 12);
        if (rand() < 0.5) vine(u, v - 0.14, z + 0.63, 0.64 + rand() * 3.31, base, rim);
      }
      for (let j = 0; j < 3; j++) {
        const offset = d * (j + 0.35) * r * 0.4;
        limb(
          [
            [x + lean * 0.64 + offset, y + 7, z + r * 0.58, 0.06 * r],
            [x + lean * 0.21 + offset, y + 2, z + r * 0.87, 0.29 * r],
            [x + offset * 1.52, y - 0.75, z + r * 1.31, 0.49 * r],
            [x + offset * 1.73, y - 4.2, z + 0.42, 0.03],
          ],
          base,
          rim,
        );
      }
    }
    // Ivy hugging the front ridges breaks up the silhouette of the bole.
    for (let i = 0; i < 4; i++) {
      const v = 1 + rand() * 7,
        u = x + (lean * (v + 2)) / 11 + r * (rand() * 1.5 - 0.75);
      spray(u, y + v, z + r * 1.32, 0.36 + rand() * 0.83, base, crown);
      vine(u, y + v, z + r * 1.36, 1 + rand() * 3, base, mix(rim, crown, 0.42));
    }
  }
  function arch(x: number) {
    for (const d of [-1, 1]) {
      const foot = x + 1.56 * d;
      const h = at(foot);
      limb(
        [
          [foot + d * 0.61, h - 1, -1.8, 0.66],
          [foot, h + 0.64, -1.57, 0.34],
          [foot + d * 0.04, 2.59, -1.54, 0.28],
          [x + d * 0.95, 3.58, -1.41, 0.2],
          [x - d * 0.18, 3.89, -1.55, 0.018],
        ],
        deep,
        moss,
        15,
      );
      limb(
        [
          [foot + d * 0.61, h - 0.16, -1.56, 0.22],
          [foot + d * 0.28, 1.41, -1.45, 0.14],
          [foot - d * 0.04, 2.38, -1.91, 0.12],
          [x + d * 1.24, 3.29, -1.23, 0.083],
          [x + d * 0.24, 3.81, -1.49, 0.013],
        ],
        shadow,
        sun,
      );
      spray(foot, h, -1.12, 0.83, shadow, moss);
      fern(x + d * 0.86, 3.54, -1.29, 0.71, d, shadow, moss);
      spray(x + d * 0.6, 3.65, -1.42, 0.62, shadow, moss);
      vine(x + 1.45 * d, 3.15, -1.26, 1.03, shadow, moss);
    }
  }
  function climbingTrees(height: number) {
    const amber = new T.Color(0xe4893a);
    for (const d of [-1, 1]) {
      const x = width - (d === 1 ? 0 : 4.35) + d * 0.56;
      limb(
        [
          [x - d * 1.6, -5, -0.97, 0.88],
          [x - d * 0.41, -1.1, -0.86, 1.03],
          [x, 0.9, -0.86, 0.68],
          [x, height * 0.57, -0.96, 0.65],
          [x, height - 1.1, -0.92, 0.73],
          [x + d * 1.8, height - 0.32, -1.06, 0.26],
        ],
        deep,
        bark,
        20,
        40,
      );
      for (let j = 0; j < 4; j++) {
        const offset = (j - 1.5) * 0.22;
        limb(
          [
            [x + offset - d * 1.8, -2.4, -0.27, 0.28],
            [x + offset, 0.6, -0.27, 0.14],
            [x + offset * 1.25, height * 0.39, -0.36, 0.096],
            [x + offset, height * 0.72, -0.37, 0.17],
            [x + offset + d * 0.57, height - 0.46, -0.27, 0.21],
          ],
          bark,
          j === 0 ? amber : moss,
          8,
        );
      }
      for (let h = 1.82; h < height; h += 1.36 + rand() * 1.08) {
        spray(x + d * 0.53, h, -0.34, 0.79, shadow, moss);
        fern(x + d * 0.53, h, -0.25, 1.03, d, shadow, moss);
        vine(x + d * 0.57, h, -0.24, 2.31, deep, moss);
      }
      spray(x, 0.16, -0.36, 0.67, shadow, moss);
    }
  }
  function bank() {
    const count = Math.ceil(width * 9);
    for (let i = 0; i <= count; i++) {
      const x = (width * i) / count,
        wx = x + p.x;
      const [deep,bark,shadow,moss,sun]=colorsAt(wx);
      const edge = min(p.joined ? 5 : x, p.ramp ? 5 : width - x);
      const y = at(x);
      const roll = 0.12 * sin(4 * wx) + 0.21 * sin(1.7 * wx) + 0.036 * sin(11 * wx);
      const lip = 0.98 + roll * 0.71;
      const wash = 0.5 + 0.3 * sin(2.5 * wx) + 0.13 * cos(wx * 8) + rand() * 0.22;
      const top = mix(moss, sun, 0.13 + wash * 0.54);
      if (p.thorns)
        top.lerp(new T.Color(0x8b2545), 1 - T.MathUtils.smoothstep(Math.abs(x - width / 2), 0.38, 1.59));
      const rim = mix(shadow, moss, wash);
      const soil = mix(deep, bark, 0.11 + 0.17 * wash);
      const cliff = mix(deep, shadow, 0.21);
      const section: [number, number, T.Color][] = [
        [-2.8, -13, deep],
        [-2.7, -0.7, cliff],
        [-2.1, 0.14 + roll, shadow],
        [-1.27, 0.05 + roll * 0.45, moss],
        [-0.58, 0.023, top],
        [0.28, -0.009, mix(top, sun, 0.23)],
        [lip * 0.82, 0.027 + roll * 0.11, top],
        [lip + 0.05, -0.065 + roll * 0.25, rim],
        [lip + 0.11, -0.19 + roll * 0.37, shadow],
        [lip + 0.08, -0.32 + roll * 0.49, cliff],
        [lip - 0.02, -0.47 + roll * 0.52, deep],
        [lip - 0.11, -0.58 + roll * 0.58, soil],
        [lip + roll * 0.59, -1.28 + roll, soil],
        [lip - 0.21, -2.4 + roll, cliff],
        [lip + 0.08, -4.3 + roll, deep],
        [lip - 0.41, -8, deep],
        [lip, -19, deep],
      ];
      for (const [z, h, c] of section) {
        const bevel = max(0, 1 - edge / 0.46) ** 2;
        const dy = h - bevel * (0.14 + max(0, -h) * 0.37);
        const dx = (i > count / 2 ? -1 : 1) * bevel * min(0.65, max(0, -h) * 0.28);
        batch.vertex(x + dx, y + dy, z, c, wx / 2.1, (z + dy * 1.45) / 2.8);
      }
      if (i) batch.stitch(section.length);
    }
    // Fill the exposed ends of the bank with gnarled roots.
    for (const d of [-1, 1]) {
      if (d === -1 ? p.joined : p.ramp) continue;
      const x = d === -1 ? 0 : width;
      limb(
        [
          [x - d * 1.3, at(x - d * 1.3) - 0.82, -0.33, 0.52],
          [x - d * 0.61, -1.09, -0.21, 0.82],
          [x - d * 0.76, -2, -0.42, 0.93],
          [x - d * 1.26, -5, -0.54, 0.98],
          [x - d * 0.69, -16, -0.53, 1],
        ],
        deep,
        bark,
        16,
      );
    }
    for (let i = 0.18; i < width; i += 1.2 + rand() * 1.6) {
      const d = rand() > 0.5 ? 1 : -1,
        h = at(i),
        reach = min(d > 0 ? width - i : i, 1 + rand() * 2.8);
      const end = i + reach * d;
      limb(
        [
          [i, h - 0.59, 0.43, 0.21],
          [i + reach * d * 0.24, at(i + reach * d * 0.24) - 0.86, 1.02, 0.23 + rand() * 0.21],
          [end, at(end) - 1.6, 1.36, 0.29],
          [end - 0.32 * d, at(end) - 3.76, 1.53, 0.23],
          [i, -8, 1.82, 0.08],
        ],
        deep,
        mix(shadow, bark, 0.7),
        13,
      );
    }
    if (width > 6 || p === course[1]) {
      // The last bank keeps its own tree beyond its far end, clear of the World Tree and of whoever looms there.
      const last = p.x >= arena;
      const x = p.save >= 0 ? 1.4 : last ? width + 3.6 : width * (rand() * 0.57 + 0.19);
      tree(x, at(x) - 0.3, last ? -6.2 : -4.1, last ? 4.5 : -3.2 + rand() * 6, 0.86 + rand() * 0.67);
      if (!last) for (const d of [-1, 1]) {
        const end = x + d * min(4, d === 1 ? width - x : x);
        limb(
          [
            [x, at(x) + 4, -4.15, 0.08],
            [x, at(x) + 2, -3.6, 0.32],
            [x + d * 1.14, at(x) + 0.29, -2.53, 0.49],
            [end, at(end) - 0.33, -1.46, 0.23],
            [end - d * 0.24, at(end) - 0.59, -0.77, 0.06],
          ],
          deep,
          mix(bark, moss, 0.4),
          14,
          20,
          true,
        );
      }
    }
    for (let x = 1.38; x < width - 0.62; x += 2.91 + rand() * 1.45) {
      const h = at(x),
        d = rand() > 0.5 ? 1 : -1;
      fern(x, h - 0.13, -1.25, 0.81 + rand() * 0.74, d, shadow, mix(moss, sun, 0.44));
      fern(x, h - 0.13, -1.25, 0.6 + rand() * 0.46, -d, shadow, moss);
      if (rand() < 0.71 && (!p.thorns || Math.abs(x - width / 2) > 1.6))
        blossoms(x, h, -1.04, 0.62 + rand() * 0.61);
      fern(x, h - 1.35 - rand(), 1.61, 0.84 + rand(), -d, deep, mix(shadow, moss, 0.33));
    }
    for (let i = 0.17; i < width; i += 0.56 + rand() * 1.17) {
      const h = at(i);
      spray(i, h - 0.14, -1.48, 0.4 + rand() * 1.05, shadow, moss);
      if (rand() < 0.66) vine(i, h - 0.22, 1.22, 0.41 + rand() * 2.63, deep, mix(shadow, moss, 0.46));
      if (rand() < 0.58) spray(i, h - 0.72 - rand() * 1.83, 1.61, 0.37 + rand() * 0.66, deep, shadow);
      if (rand() < 0.34) spray(i, h - 3.32, 3.72, 1.2 + rand() * 1.57, deep, mix(deep, shadow, 0.52));
    }
  }
  function canopy() {
    const mid = width / 2;
    if (p.feature === "lift") {
      // The support mesh stretches between the fixed canopy and the moving knots.
      const green = new T.Color(0x276267),
        bud = new T.Color(0x73d4be);
      for (const d of [-1, 1]) {
        const x = mid + d * (mid - 0.26);
        for (const side of [-1, 1]) {
          const rope: Knot[] = [];
          for (let i = 0; i <= 72; i++) {
            const h = (suspensionHeight * i) / 72;
            rope.push([
              x + d * 0.032 * h + side * 0.052 * cos(h * 3),
              h,
              -0.34 + side * 0.055 * sin(h * 3),
              0.064 + 0.016 * cos(h * 5),
            ]);
          }
          limb(rope, shadow, side < 0 ? green : bud, 7, 180);
        }
        for (let h = 0.37; h < 17; h += 0.85 + rand() * 1.53) {
          const u = x + d * 0.032 * h;
          for (let j = 0; j < 5; j++) {
            const a = 0.17 + rand() * 0.28;
            frond(u, h + j * 0.134, -0.2, (j % 2 ? -1 : 1) * a, -a * 0.83, a * 0.22, a * 0.32, green, bud);
          }
          vine(u, h, -0.32, 0.55 + rand() * 0.66, shadow, green);
        }
      }
      return;
    }
    // The switchback grows from one tree. Outer limbs reach back to a
    // second trunk across the ravine. The stumps stay when a tip breaks.
    const spring = p.feature === "spring" ? p : p.crown;
    const tx = p.trunkX != null ? p.trunkX - p.x : spring ? spring.end - p.x + 0.87 : -0.94;
    if (p === spring || (!spring && p.trunkX == null)) {
      tree(tx, -3, -4.47, rand() * 3.4 - 1.71, 0.78 + rand() * 0.34);
    }
    if (p.feature === "spring") {
      limb(
        [
          [tx, -9, -3.9, 1.41],
          [mid + 0.55, -4, -1.87, 1.04],
          [mid - 0.2, -2.21, -0.78, 0.69],
          [mid, -0.68, 0, 0.31],
        ],
        deep,
        new T.Color(0xf18973),
        18,
      );
      const blush = new T.Color(0xff8a9c),
        fruit = new T.Color(0xe63269),
        rim = new T.Color(0xffdaa2).multiplyScalar(1.84);
      for (let i = 0; i <= 64; i++) {
        const theta = (tau * i) / 64,
          w = width * 0.515;
        const fold = sin(22 * theta) * 0.025;
        for (const [r, h, c] of [
          [0.05, -0.88, bark],
          [0.46, -0.65 + fold, blush],
          [0.96, -0.43 + fold, fruit],
          [1, -0.36, rim],
          [0.99, -0.31, blush],
          [0.8, -0.151, fruit],
          [0.54, -0.063, fruit],
          [0.26, -0.019, blush],
          [0, 0, blush],
        ] as const) {
          batch.vertex(mid + w * r * cos(theta), h, r * sin(theta), c, r * cos(theta), r * sin(theta));
        }
        if (i) batch.stitch(9);
      }
      for (let j = 0; j < 25; j++) {
        const a = (j * PI) / 24;
        limb(
          [
            [mid, -0.83, 0, 0.028],
            [mid + cos(a), -0.59, 0.56 * sin(a), 0.057],
            [mid + cos(a) * 1.65, -0.42, sin(a) * 0.96, 0.018],
          ],
          fruit,
          rim,
          5,
          6,
        );
      }
      spray(mid, -2.23, -0.24, 1.39, shadow, moss);
      return;
    }
    const attach = p.feature === "brittle" ? 0.27 : mid;
    const joint = (tx + attach) * 0.5;
    const start = tx + (spring ? 0 : 0.16);
    const elbow = tx - attach > 5 ? -2.39 : -1.13;
    limb(
      [
        [start, -5, -4.67, 0.07],
        [start, -3.1, -4.01, 0.64],
        [start, -2.14, -3.49, 0.52],
        [joint, elbow, -2.21, 0.39],
        [attach, at(attach) - 0.42, -0.48, 0.28],
        [attach + 0.2, at(attach) - 0.28, -0.27, 0.03],
      ],
      deep,
      bark,
      14,
      24,
      true,
    );
    spray(joint, elbow, -1.9, 0.84, shadow, moss);
    fern(joint, elbow + 0.04, -1.84, 0.86, 1, shadow, moss);
    spray(start, -1.96, -2.99, 0.87, deep, shadow);
    vine(start, -1.92, -2.86, 1.9, deep, shadow);
    vine(joint, elbow - 0.2, -1.93, 2.57, deep, shadow);
  }
  function bramble() {
    const red = new T.Color(0xd02758),
      wine = new T.Color(0x741d4a);
    const hot = new T.Color(0xff507a).multiplyScalar(1.55);
    const crown = new T.Color(0xffdaa2).multiplyScalar(1.65);
    for (const d of [-1, 1]) {
      const roots: Knot[] = [];
      for (let j = 0; j <= 9; j++) {
        const x = width / 2 + d * j * 0.186;
        roots.push([x, at(x) + 0.068 + sin(j * 1.81) * 0.07, 0.26 + d * 0.12 * cos(j), 0.153 - j * 0.016]);
        if (j > 3)
          frond(
            x,
            at(x),
            0.32,
            d * 0.32,
            rand() * 0.27 + 0.12,
            0.03,
            0.093,
            shadow,
            mix(wine, moss, (j - 4) / 5),
          );
      }
      limb(roots, shadow, wine, 9, 22);
    }
    // Pink sap deepens at the tips. Only the tall central shoots are dangerous.
    for (let j = -4; j <= 4; j++) {
      const x = width / 2 + j * 0.205,
        h = at(x);
      const length = 0.55 + rand() * 0.27 - 0.13 * (Math.abs(j) / 4) ** 2;
      const curl = 0.057 * j + 0.065 * sin(6.91 * j);
      const z = 0.18 + (j % 2) * 0.125;
      const colors = [shadow, wine, red, hot, crown];
      for (let k = 0; k <= 8; k++) {
        const u = k / 8,
          r = 0.153 * (1 - u) ** 0.86;
        const c = mix(colors[Math.floor(k / 2)], colors[min(4, Math.floor(k / 2) + 1)], (k % 2) / 2);
        for (let i = 0; i <= 10; i++) {
          const a = (tau * i) / 10;
          batch.vertex(
            x + curl * u * u + cos(a) * r,
            h - 0.049 + u * length,
            z + r * sin(a),
            c.clone().multiplyScalar(0.72 + 0.3 * sin(a + 0.51)),
            i / 10,
            u,
          );
        }
        if (k) batch.stitch(11);
      }
      frond(x, h + 0.06, z + 0.11, 0.15 * (j % 2 ? 1 : -1), length * 0.35, 0.02, 0.054, shadow, red);
    }
  }

  function meadow() {
    const edge = p.feature ? 0.46 : 0.82;
    for (let x = 0.03; x < width - 0.024; x += 0.033 + rand() * 0.04) {
      const {shadow,base,light}=turfAt(x);
      const cluster = 0.78 + 0.26 * sin(x * 4.7) + 0.17 * sin(x * 12);
      const nearThorn = p.thorns ? 1 - T.MathUtils.smoothstep(Math.abs(x - width / 2), 0.73, 1.58) : 0;
      for (const row of [-1, 0, 1]) {
        const z = edge * (row + rand() * 0.22 - 0.11);
        const h =
          (0.29 + rand() * 0.48) *
          cluster *
          (row === -1 ? 1.39 : row === 0 ? 0.88 : 1) * (p.feature ? 0.75 : 1) *
          (1 - 0.61 * nearThorn);
        const lean = (rand() - 0.5) * 0.43 * h,
          w = 0.016 + rand() * 0.025;
        const tip = mix(mix(base, light, 0.24 + rand() * 0.74), new T.Color(0xb33754), nearThorn);
        for (let j = 0; j <= 3; j++) {
          const u = j / 3;
          for (const d of [-1, 1])
            batch.vertex(
              x + lean * u * u + w * d * (1 - u),
              at(x) - 0.05 + h * u,
              z + lean * u,
              mix(shadow, tip, u),
              x,
              u,
              -h * u * u,
            );
          if (j) batch.stitch(2);
        }
      }
    }
  }
  if (p.shaft) climbingTrees(p.shaft);
  if (p.save >= 0) arch(p.save === 0 ? 6 : 5);
  if (!p.feature) bank();
  else canopy();
  batch = path;
  if (p.thorns) bramble();
  if (p.feature === "lift") {
    // Lashings curl under the wood and up the face of the bough.
    for (const d of [-1, 1]) {
      const x = width / 2 + d * (width / 2 - 0.26);
      for (const k of [-1, 1]) {
        limb(
          [
            [x, 0.29, -0.34, 0.093],
            [x + k * 0.11, -0.14, -0.53, 0.09],
            [x + k * 0.15, -0.69, -0.13, 0.089],
            [x + k * 0.104, -0.53, 0.35, 0.084],
            [x, -0.12, 0.53, 0.075],
            [x, 0.16, -0.34, 0.067],
          ],
          shadow,
          new T.Color(0x73c6a8),
          8,
          27,
        );
      }
      spray(x, 0.023, -0.23, 0.45, shadow, new T.Color(0x6cc5b3));
    }
  }
  const brittle = p.feature === "brittle";
  const base = brittle ? new T.Color(0x9c2b26) : p.feature === "lift" ? new T.Color(0x158fbe) : moss;
  const light = brittle ? new T.Color(0xff7025) : p.feature === "lift" ? new T.Color(0x86ffff) : sun;
  // Keep the warning colors on lifts and brittle wood distinct in every grove.
  function turfAt(x: number) {
    const [, , shadow, grass, tip]=colorsAt(p.x+x);
    return brittle || p.feature === "lift" ? {shadow,base,light} : {shadow,base:grass,light:tip};
  }
  if (p.feature && p.feature !== "spring") {
    const knots: Knot[] = [];
    for (let i = 0; i <= 8; i++) {
      const x = (width * i) / 8;
      knots.push([x, at(x) - 0.37, -0.09, 0.33 + 0.073 * sin(x * 2)]);
    }
    limb(
      [[-0.32, at(0) - 0.56, -0.09, 0.018], ...knots, [width + 0.28, at(width) - 0.18, -0.1, 0.016]],
      deep,
      bark,
      15,
      32,
    );
    const n = Math.ceil(width * 13);
    for (let i = 0; i <= n; i++) {
      const x = (width * i) / n,
        h = at(x);
      const {shadow,base,light}=turfAt(x);
      for (const [z, y, c] of [
        [-0.55, -0.26, shadow],
        [-0.52, -0.03, base],
        [0, 0, light],
        [0.48, -0.032, base],
        [0.51, -0.17 - rand() * 0.12, shadow],
        [0.17, -0.41, deep],
      ] as const)
        batch.vertex(x, y + h, z, c, x / 1.4, z + y);
      if (i) batch.stitch(6);
    }
    if (brittle) {
      // A split in the bark distinguishes weak wood even against the amber canopy.
      const ember = new T.Color(0xff5b1e).multiplyScalar(1.55);
      const core = new T.Color(0xffe59a).multiplyScalar(1.8);
      for (const d of [-1, 1]) {
        const x = width * (0.5 + d * 0.22),
          h = at(x);
        limb(
          [
            [x - 0.14 * d, h + 0.023, 0, 0.022],
            [x, h - 0.048, 0.55, 0.047],
            [x - 0.116 * d, h - 0.24, 0.55, 0.04],
            [x + 0.048 * d, h - 0.28, 0.49, 0.043],
            [x - 0.11 * d, h - 0.57, 0.37, 0.006],
          ],
          ember,
          core,
          6,
          18,
        );
        limb(
          [
            [x - 0.074 * d, h - 0.21, 0.55, 0.026],
            [x - 0.26 * d, h - 0.27, 0.48, 0.012],
            [x - 0.36 * d, h - 0.44, 0.41, 0.002],
          ],
          ember,
          core,
          5,
          8,
        );
      }
    }
    fern(width * 0.24, at(width * 0.24) - 0.11, -0.57, 0.72, -1, shadow, base);
    for (let x = 0.25; x < width; x += 1.32 + rand()) {
      vine(x, at(x) - 0.15, 0.43, 0.37 + rand() * 0.83, deep, base);
      spray(x, at(x), -0.47, 0.35 + rand() * 0.37, shadow, base);
    }
  }
  if (p.feature !== "spring") {
    meadow();
    for (let x = 0.04; x < width; x += 0.086 + rand() * 0.136) {
      const h = at(x);
      const z = p.feature ? 0.51 : 1.04 + 0.083 * sin(4 * (x + p.x)) + 0.15 * sin(1.7 * (x + p.x));
      const {shadow,base,light}=turfAt(x);
      const color = mix(base, light, rand() * 0.84);
      for (let k = -1; k <= 1; k++) {
        const a = 0.08 + rand() * 0.28;
        frond(x, h - 0.101, z, k * a * 0.94, a * 0.73, 0.06, a * 0.23, shadow, color);
        frond(x, h - 0.031, -z, k * a * 0.88, a * 1.23, 0.046, a * 0.21, shadow, color);
      }
    }
  }
  return { support: permanent.mesh(), surface: path.mesh() };
}

// Clumps of dark soil, moss and torn leaves follow short ballistic paths,
// using the local height sampled at the moment each patch of ground broke.
export class UprootedTurf extends T.InstancedMesh {
  private piece = new T.Object3D();
  private colors = [0x453349, 0x946450, 0x3d8790, 0xa4e7ae, 0xf0b35f].map((c) => new T.Color(c));
  constructor() {
    super(
      new T.DodecahedronGeometry(1),
      new T.MeshStandardMaterial({ flatShading: true, roughness: 1 }),
      384,
    );
    this.setColorAt(0, this.colors[0]); // Colour is part of its shader from the start.
    this.frustumCulled = false;
    this.instanceMatrix.setUsage(T.DynamicDrawUsage);
  }
  update(s: Simulation) {
    crestCount.value = 0;
    for (const p of s.shots) {
      if (!p.terrain || crestCount.value === crests.value.length) continue;
      const bank = p.terrain,
        side = Math.sign(p.vx);
      const edge = side > 0 ? (bank.ramp ? 1 : bank.end - p.x) : bank.joined ? 1 : p.x - bank.x;
      const rise = T.MathUtils.smoothstep(4 - p.life, 0, 0.074);
      crests.value[crestCount.value++].set(
        p.x,
        p.y - 0.31,
        side,
        rise * T.MathUtils.smoothstep(edge, 0, 0.55),
      );
    }
    this.count = 0;
    const o = this.piece;
    for (const patch of s.disturbed) {
      const age = s.time - patch.at;
      for (let i = 0; i < 6; i++) {
        const seed = patch.x * 23.75 + i * 49.21;
        const size = 0.5 + 0.5 * sin(seed * 1.77);
        const clod = i < 2;
        const duration = clod ? 0.245 + 0.15 * size : 0.36 + 0.21 * size;
        const u = age / duration;
        if (u >= 1 || this.count === this.instanceMatrix.count) continue;
        const arc = 4 * u * (1 - u);
        const distance = patch.direction * (0.25 + 0.57 * sin(seed)) * u;
        const h = (clod ? 0.34 : 0.65) + size * 0.53;
        const r =
          (clod ? 0.116 + 0.094 * size : 0.034 + 0.039 * size) * (1 - T.MathUtils.smoothstep(u, 0.62, 1));
        o.position.set(
          patch.x + distance,
          patch.y + 0.31 * (1 - u) + arc * h,
          0.38 + 0.7 * cos(seed) + u * 0.28,
        );
        o.rotation.set(seed + u * 4, seed + u * 3.2, patch.direction * (0.47 + u * (3.2 + size * 5)));
        o.scale.set(r * (clod ? 1.2 : 1.65), r * (clod ? 0.77 : 0.39), r * 0.8);
        o.updateMatrix();
        this.setMatrixAt(this.count, o.matrix);
        this.setColorAt(this.count++, this.colors[i === 5 ? 0 : i]);
      }
    }
    this.visible = this.count > 0;
    if (this.visible) {
      this.instanceMatrix.needsUpdate = true;
      this.instanceColor!.needsUpdate = true;
    }
  }
}
