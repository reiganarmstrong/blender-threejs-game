import * as T from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { Growth, Motes, living } from "./Flora";
import type { Boon } from "./level";
import { clamp, type Simulation } from "./Simulation";

const { sin, cos, PI } = Math;
// The same drawing is the gift in the flower and the mark on the HUD.
const petal = (a: number) => {
  const at = (r: number, d: number) => `${(12 + r * sin(a + d)).toFixed(2)} ${(12 - r * cos(a + d)).toFixed(2)}`;
  return `M${at(5.4, -0.3)}Q${at(8.6, -0.34)} ${at(11.6, 0)}Q${at(8.6, 0.34)} ${at(5.4, 0.3)}Z`;
};
export const gifts: Record<Boon, { color: string; light: string; label: string; path: string }> = {
  heart: { color: "#ffc23d", light: "#fff3b8", label: "Golden heart", path: "M12 22C-6 10 6-2 12 6C18-2 30 10 12 22Z" },
  heartwood: {
    color: "#ff5f8f",
    light: "#ffe0d2",
    label: "Heartwood: a sixth heart",
    path: "M11.2 23C-5.6 12.4 3.6 2.4 11.2 9.4ZM12.8 23C29.6 12.4 20.4 2.4 12.8 9.4ZM11.8 7.4C10.6 3 13.6.2 19 0C19 4.6 16.2 7.2 11.8 7.4Z",
  },
  shield: {
    color: "#9be23c",
    light: "#f6ffb0",
    label: "Leaf aegis",
    path: "M12 1C17 7 17.4 17 12 23.4C6.6 17 7 7 12 1ZM7.4 21.4C1.4 18.6-.4 11.6 1.4 5.6C5 8 6 11.6 5.8 15Q6.2 18.6 7.4 21.4ZM16.6 21.4C22.6 18.6 24.4 11.6 22.6 5.6C19 8 18 11.6 18.2 15Q17.8 18.6 16.6 21.4Z",
  },
  storm: {
    color: "#ffd83a",
    light: "#fffbd0",
    label: "Storm: hits recharge Cleave and Howl",
    path: "M5.6 12.4C-.2 12-.2 5 5 4.6C6.4-.6 14.6-.8 16.4 3.8C22.6 2.4 25.2 10.6 19 12.4ZM13.4 9.4L7.8 17H11.2L9.4 23.6L17 14.8H13.2L15.6 9.4Z",
  },
  wings: {
    color: "#6ff2dc",
    light: "#f0fffb",
    label: "Leaf wings: a third jump",
    path: "M11.2 20C10.6 11 7 5 .4 2.6C.2 9 4.4 12.4 8 14.2ZM10.6 21.6C7.4 17 4.6 15.4 1.4 15C2.6 19.4 6.4 21.8 10.6 21.6ZM12.8 20C13.4 11 17 5 23.6 2.6C23.8 9 19.6 12.4 16 14.2ZM13.4 21.6C16.6 17 19.4 15.4 22.6 15C21.4 19.4 17.6 21.8 13.4 21.6Z",
  },
  sun: {
    color: "#ff9f2e",
    light: "#ffeeb0",
    label: "Sun: blows land harder",
    path: "M12 7.6C17.8 7.6 17.8 16.4 12 16.4C6.2 16.4 6.2 7.6 12 7.6Z" + Array.from({ length: 9 }, (_, i) => petal((i * 2 * PI) / 9)).join(""),
  },
};
export function emblem(boon: Boon) {
  const { paths } = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${gifts[boon].path}"/></svg>`);
  const shapes = paths.flatMap((p) => SVGLoader.createShapes(p));
  const geo = new T.ExtrudeGeometry(shapes, { depth: 1.6, bevelSize: 0.55, bevelThickness: 0.9, bevelSegments: 4, curveSegments: 14 });
  return geo.translate(-12, -12, -0.8).scale(1 / 24, -1 / 24, 1 / 24);
}

export const wingbeat = 0.62;
// One pair of leaf wings. They snap open, beat down, then fold away as they fade.
export class LeafWings extends T.Group {
  private feathers = living({ glow: 0x59ffe0, through: 0.9 });
  // How far apart they grow, their size, and how deep they beat. A broad back needs a shallower stroke.
  constructor(private apart = 0.2, private span = 1, private depth = 1) {
    super();
    this.visible = false;
    for (const side of [-1, 1]) {
      const wing = new T.Group();
      for (const [angle, length, width] of [[0.25, 1.5, 0.23], [0.75, 1.3, 0.21], [1.22, 1.02, 0.18], [1.7, 0.72, 0.14]]) {
        const feather = new Growth(angle).leaf(0, 0, 0, 0, length, 0, width, -0.04, 0x0f8f86, 0xdffff2).mesh(this.feathers);
        feather.userData.angle = angle;
        wing.add(feather);
      }
      wing.userData.side = side;
      this.add(wing);
    }
  }
  // Facing eases through 0 on a turn, which folds the feathers together on the way round.
  beat(age: number, x: number, y: number, z: number, face: number) {
    this.visible = age >= 0 && age < wingbeat;
    if (!this.visible) return;
    const open = T.MathUtils.smoothstep(age, 0, 0.09);
    const stroke = T.MathUtils.smoothstep(age, 0.08, 0.3);
    const fade = 1 - T.MathUtils.smoothstep(age, 0.32, wingbeat);
    this.feathers.uniforms.glow.value = 0.35 + 1.1 * (1 - stroke);
    this.position.set(x, y, z);
    for (const wing of this.children) {
      const side = wing.userData.side as number;
      wing.position.z = side * this.apart;
      wing.rotation.x = side * (0.5 - 0.35 * stroke);
      const size = this.span * open * (0.72 + 0.28 * fade) * (side < 0 ? 1.06 : 0.92);
      wing.scale.set(size * fade ** 0.4, size, size);
      for (const feather of wing.children) {
        const angle = feather.userData.angle as number;
        feather.rotation.z = face * (angle * (0.55 + 0.6 * open) + 0.95 * this.depth * stroke * (1.2 - angle * 0.3) + 0.12);
      }
    }
  }
}

const wreath = 18;
const place = new T.Object3D();
// A wreath of living leaves frames her while the shield is whole. The wings open for one beat of the third jump.
export class BoonView extends T.Group {
  private motes = new Motes();
  private leaves: T.InstancedMesh;
  private wings = new LeafWings();
  private popped = -99;
  private flown = -99;
  private turn = 1;
  private whole = 0;
  private x = 0;
  private last = 0;
  constructor() {
    super();
    const blade = new Growth(3).leaf(0, 0, 0, 0, 1, 0.12, 0.27, 0, 0x2f8a1c, 0xf2f27a).build();
    this.leaves = new T.InstancedMesh(blade, leafLight(), wreath);
    this.leaves.frustumCulled = false;
    this.add(this.leaves, this.wings, this.motes);
  }
  update(s: Simulation, t: number) {
    const dt = clamp(s.time - this.last, 0, 0.1);
    if (s.time < this.last || Math.abs(s.x - this.x) > 8) this.motes.empty();
    this.last = s.time;
    this.x = s.x;
    this.guard(s, t, dt);
    this.fly(s, dt);
    this.motes.update(dt);
  }
  private guard(s: Simulation, t: number, dt: number) {
    const age = s.time - s.aegisAt;
    if (s.aegis && s.aegisAt !== this.popped) {
      this.popped = s.aegisAt;
      if (age >= 0 && age < 0.1) {
        this.motes.drift({ x: s.x, y: s.y + 0.95, size: 0.7, grow: 2.6, life: 0.42, color: 0xf2ff9a, look: "ring" });
        this.motes.drift({ x: s.x, y: s.y + 0.95, size: 1.9, life: 0.2, color: 0xd9ff70 });
        this.motes.burst(26, (i, a) => ({
          x: s.x + cos(a) * 0.8, y: s.y + 0.95 + sin(a) * 1.05, z: i % 3 ? 0.7 : -0.5, vx: cos(a) * (3 + (i % 5)), vy: sin(a) * (3 + (i % 4)) + 1.4,
          drag: 2.8, fall: 3.4, size: 0.1 + 0.025 * (i % 4), life: 0.9 + 0.12 * (i % 5), color: [0x9be23c, 0xffe25e, 0x5fc236][i % 3], look: "petal", spin: i % 2 ? 7 : -6,
        }));
      }
    }
    const grown = s.petals;
    this.whole += ((grown === 1 ? 1 : 0) - this.whole) * (1 - Math.exp(-dt * 9));
    this.leaves.visible = s.aegis && !(age >= 0 && age < 0.35) && s.dawn < 1.4;
    if (!this.leaves.visible) return;
    const u = (this.leaves.material as T.ShaderMaterial).uniforms;
    u.t.value = t;
    u.whole.value = this.whole;
    for (let i = 0; i < wreath; i++) {
      // Leaves bud one after another around the wreath, like a clock filling up.
      const order = i / wreath;
      const size = grown === 1 ? 1 : 0.18 + 0.82 * T.MathUtils.smoothstep(grown, order * 0.86, order * 0.86 + 0.14);
      const a = PI / 2 - order * 2 * PI - t * 0.34 * this.whole;
      const breath = 1 + 0.03 * sin(t * 2.2 + i) + 0.12 * (1 - this.whole) * sin(PI * grown);
      place.position.set(s.x + cos(a) * 0.86 * breath, s.y + 0.97 + sin(a) * 1.13 * breath, 0.34 * sin(a * 2 + t * 0.6) - 0.1);
      // Each leaf lies along the wreath, tipped a little in or out.
      place.rotation.set(0.5 * sin(t * 1.4 + i * 1.7), 0.5 * cos(t * 1.1 + i), a - PI + (i % 2 ? 0.42 : -0.3));
      place.scale.setScalar(0.52 * size * (1 - T.MathUtils.smoothstep(s.dawn, 0.4, 1.4)));
      place.updateMatrix();
      this.leaves.setMatrixAt(i, place.matrix);
    }
    this.leaves.instanceMatrix.needsUpdate = true;
  }
  private fly(s: Simulation, dt: number) {
    this.turn += (s.face - this.turn) * (1 - Math.exp(-dt * 18));
    const age = s.time - s.wingAt;
    if (s.wingAt !== this.flown) {
      this.flown = s.wingAt;
      if (age >= 0 && age < 0.1) {
        // The hound flies too, unless he was left on his stone.
        for (const { x, y } of s.dog.stay ? [s] : [s, s.dog]) {
          this.motes.drift({ x, y: y + 0.4, size: 0.5, grow: 2.8, life: 0.4, color: 0x6ff2dc, look: "ring" });
          this.motes.burst(18, (i, a) => ({
            x: x - s.face * 0.3 + cos(a) * 0.3, y: y + 0.8 + 0.3 * sin(a), z: -0.3, vx: -s.face * (1 + (i % 4)) + cos(a), vy: -1.6 - (i % 5) * 0.7,
            drag: 2, size: i % 3 ? 0.07 : 0.11, life: 0.5 + 0.09 * (i % 5), color: i % 2 ? 0x8ffff0 : 0xf4ffd0, look: i % 3 ? "spark" : "petal", spin: 5,
          }));
        }
      }
    }
    this.wings.beat(age, s.x - this.turn * 0.2, s.y + 1.02, -0.22, this.turn);
  }
}
// Sunlit green with a gold glimmer that travels round the finished wreath.
function leafLight() {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    transparent: true,
    vertexColors: true,
    uniforms: { t: { value: 0 }, whole: { value: 0 } },
    vertexShader: `
    varying vec3 n, c;
    varying vec2 st;
    varying float turn;
    void main() {
      st = uv;
      c = color;
      vec4 world = instanceMatrix * vec4(position, 1.);
      turn = float(gl_InstanceID);
      n = normalize(mat3(viewMatrix) * mat3(instanceMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * world;
    }`,
    fragmentShader: `
    varying vec3 n, c;
    varying vec2 st;
    varying float turn;
    uniform float t, whole;
    void main() {
      vec3 m = normalize(n);
      float light = .5 + .5 * abs(dot(m, normalize(vec3(-.3, .7, .6))));
      float glint = pow(.5 + .5 * cos(turn * .349 - t * 1.9), 18.) * whole;
      float edge = smoothstep(.62, 1., abs(st.y));
      vec3 col = c * (.35 + .95 * light) * (.55 + .45 * whole) + vec3(1., .86, .3) * (glint * .75 + edge * .32 * whole);
      gl_FragColor = vec4(col, .72 + .28 * whole);
      #include <colorspace_fragment>
    }`,
  });
}
