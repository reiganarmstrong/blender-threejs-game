import * as T from "three";
import { glow } from "./World";
import { relief, type Ledge } from "./level";

const { sin, cos, PI, max, min } = Math;
const smooth = T.MathUtils.smoothstep;

/** A curl of light with somebody in it. */
export class Ribbon extends T.Group {
  private strip: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>;
  private motes = Array.from({ length: 7 }, (_, i) => glow(i % 2 ? 0xffe6a0 : 0x7dffe6, 0.3, 0));
  private bloom = glow(0x9affec, 1, 0);
  private steps = 46;
  constructor() {
    super();
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.BufferAttribute(new Float32Array(this.steps * 6), 3));
    geo.setAttribute("color", new T.BufferAttribute(new Float32Array(this.steps * 6), 3));
    const index = [];
    for (let i = 0; i < this.steps - 1; i++) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
    geo.setIndex(index);
    this.strip = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
    this.strip.frustumCulled = false;
    this.add(this.strip, this.bloom, ...this.motes);
    this.visible = false;
  }
  /** Pour from beside `to` into it, once around, and out along the grain. `heart` ends in a chest instead. */
  fold(x: number, y: number, to: T.Vector3, now: number, t: number, heart = false) {
    this.visible = now > 0 && now < 2.6;
    if (!this.visible) return;
    const path = (u: number, v = new T.Vector3()) => {
      // The first half crosses the air in one lazy loop. The second winds tight around the wood.
      if (u < 0.55) {
        const k = u / 0.55, e = k * k * (3 - 2 * k), a = k * PI * 2;
        return v.set(x + (to.x - x) * e + 0.2 * sin(a), y + (to.y - y) * e + 0.42 * sin(PI * k) + 0.1 * sin(a), to.z + 0.34 * sin(PI * k) * cos(a * 0.5));
      }
      const k = (u - 0.55) / 0.45, a = k * PI * 5, r = 0.09 * (1 - 0.7 * k);
      if (heart) return v.set(to.x + r * 3 * cos(a) * (1 - k), to.y + r * 3 * sin(a) * (1 - k), to.z + 0.1);
      const along = -0.75 + 1.7 * k;
      return v.set(to.x - 0.5 * along + r * cos(a), to.y + 0.06 * along + r * sin(a), to.z + 0.86 * along * 0.8);
    };
    const lead = smooth(now, 0, 1.75) * 1.25, tail = lead - 0.42;
    const { position, color } = this.strip.geometry.attributes;
    const a = new T.Vector3(), b = new T.Vector3();
    for (let i = 0; i < this.steps; i++) {
      const k = i / (this.steps - 1), u = min(1, max(0, tail + (lead - tail) * k));
      path(u, a);
      path(min(1, u + 0.01), b).sub(a).normalize();
      const w = 0.075 * sin(PI * k) ** 0.7 * (0.75 + 0.25 * sin(t * 9 + k * 14)) * (u > 0 && u < 1 ? 1 : 0);
      position.setXYZ(2 * i, a.x - b.y * w, a.y + b.x * w, a.z);
      position.setXYZ(2 * i + 1, a.x + b.y * w, a.y - b.x * w, a.z);
      const warm = k * k;
      for (const j of [0, 1]) color.setXYZ(2 * i + j, 0.35 + 0.65 * warm, 0.95, 0.85 - 0.25 * warm);
    }
    position.needsUpdate = color.needsUpdate = true;
    path(min(1, lead), a);
    const fade = 1 - smooth(now, 1.9, 2.6);
    this.bloom.position.copy(a);
    this.bloom.scale.setScalar(1.1 + 1.6 * smooth(now, 0.9, 1.5) * fade);
    this.bloom.material.opacity = 0.9 * fade * smooth(now, 0, 0.2);
    this.motes.forEach((mote, i) => {
      path(max(0, min(1, lead - 0.07 * i)), mote.position);
      mote.position.y += 0.06 * sin(t * 6 + i * 2);
      mote.scale.setScalar(0.4 - 0.035 * i);
      mote.material.opacity = 0.8 * fade;
    });
  }
}

const cloth = (color: number, rough = 0.85) => new T.MeshStandardMaterial({ color, roughness: rough, flatShading: true });
/** A drift of tall ferns, deep enough to lose a mastiff in. Each clump sways by itself. */
export function ferns(count: number, width: number, height: number, tones = [0x1c6b58, 0x2f8f6b, 0x57b87c, 0x174f55]) {
  const group = new T.Group();
  const leaflet = new T.BufferGeometry();
  leaflet.setAttribute("position", new T.Float32BufferAttribute([0, 0, 0, 0.5, 0.12, 0.02, 1, 0, -0.03, 0.5, -0.12, 0.02], 3));
  leaflet.setIndex([0, 1, 2, 0, 2, 3]);
  leaflet.computeVertexNormals();
  const o = new T.Object3D(), tint = new T.Color();
  for (let i = 0; i < count; i++) {
    const clump = new T.Group(), fronds = 9, pairs = 9;
    const mesh = new T.InstancedMesh(leaflet, new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.75 }), fronds * pairs * 2);
    let n = 0;
    for (let f = 0; f < fronds; f++) {
      const turn = (f / fronds) * PI * 2 + i, tall = height * (0.75 + 0.4 * ((f * 7 + i * 3) % 5) * 0.2), reach = tall * 0.72;
      for (let j = 0; j < pairs; j++)
        for (const side of [-1, 1]) {
          const u = (j + 0.6) / pairs;
          // Up, over, and down again at the tip.
          const r = reach * u ** 1.35, y = tall * (1.18 * u - 0.42 * u ** 3.2);
          o.position.set(cos(turn) * r, y, sin(turn) * r * 0.62);
          o.rotation.set(0.25 * side, -turn + side * (1.35 - 0.7 * u), side * -0.12 - 0.35 * u, "YZX");
          o.scale.setScalar(height * 0.34 * sin(PI * (0.16 + 0.8 * u)));
          o.updateMatrix();
          mesh.setMatrixAt(n, o.matrix);
          mesh.setColorAt(n++, tint.setHex(tones[(i + f) % tones.length]).multiplyScalar(0.72 + 0.55 * u));
        }
    }
    clump.add(mesh);
    clump.position.set(-width / 2 + (width * (i + 0.5)) / count, 0, i % 2 ? 0.62 : -0.28);
    group.add(clump);
  }
  return group;
}

/** A fist of root and stone, on the end of an arm that goes a long way down. */
export function stoneFist() {
  const group = new T.Group(), rock = cloth(0x3b5674, 0.95), pale = cloth(0x5f83a0, 0.95), moss = cloth(0x2d7a68, 1);
  const put = (geo: T.BufferGeometry, m: T.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, rz = 0) => {
    const mesh = new T.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.z = rz;
    group.add(mesh);
  };
  const lump = new T.IcosahedronGeometry(1, 1), column = new T.CylinderGeometry(0.62, 0.95, 1, 9, 3);
  put(column, rock, 0, -4, 0, 1, 7.4, 1);
  put(lump, rock, 0, 0.15, 0, 1.18, 1.05, 0.95);
  for (let i = 0; i < 4; i++) {
    put(lump, i % 2 ? pale : rock, -0.84 + i * 0.55, 0.68 - 0.05 * i, 0.42, 0.33, 0.5, 0.62, 0.1);
    put(lump, pale, -0.82 + i * 0.55, 0.12, 0.84, 0.29, 0.34, 0.3);
  }
  put(lump, rock, 0.98, -0.02, 0.56, 0.34, 0.66, 0.38, 0.7);
  for (let i = 0; i < 7; i++) put(lump, moss, -0.7 + i * 0.24, 0.98 + 0.12 * sin(i * 3), -0.1 + 0.2 * cos(i * 5), 0.34, 0.12, 0.4);
  return group;
}

/** A plan that is mostly detours. It hangs from a pair of hands and keeps on coming. */
export class Plan extends T.Group {
  private sheet: T.Mesh<T.PlaneGeometry, T.MeshStandardMaterial>;
  private roll: T.Mesh;
  private flat: Float32Array;
  readonly wad: T.Mesh;
  constructor() {
    super();
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 1536;
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#f0dca6";
    c.fillRect(0, 0, 256, 1536);
    c.strokeStyle = "#c99b5b";
    for (let i = 0; i < 90; i++) c.strokeRect((i * 71) % 256, (i * 137) % 1536, 26, 1);
    c.lineWidth = 9;
    c.lineCap = c.lineJoin = "round";
    c.strokeStyle = "#8d2f3b";
    c.setLineDash([22, 16]);
    c.beginPath();
    c.moveTo(40, 40);
    for (let i = 1; i < 26; i++) c.bezierCurveTo(i % 2 ? 300 : -40, i * 57 - 60, i % 2 ? 20 : 240, i * 57 - 20, i % 2 ? 214 : 42, i * 57 + 12);
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = "#2f5a6b";
    for (let i = 0; i < 12; i++) {
      const x = i % 2 ? 60 : 190, y = 90 + i * 122;
      c.beginPath();
      if (i % 3) c.moveTo(x - 24, y + 24), c.lineTo(x, y - 26), c.lineTo(x + 24, y + 24);
      else c.arc(x, y, 20, 0, 7);
      c.fill();
    }
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    const paper = new T.MeshStandardMaterial({ map, side: T.DoubleSide, roughness: 0.9, emissive: 0x4a3a1c });
    this.sheet = new T.Mesh(new T.PlaneGeometry(0.86, 5, 1, 40).translate(0, -2.5, 0), paper);
    this.flat = (this.sheet.geometry.attributes.position.array as Float32Array).slice();
    this.roll = new T.Mesh(new T.CylinderGeometry(0.13, 0.13, 0.92, 14).rotateZ(PI / 2), new T.MeshStandardMaterial({ color: 0xe6cb8c, roughness: 0.9 }));
    this.wad = new T.Mesh(new T.IcosahedronGeometry(0.2, 1), new T.MeshStandardMaterial({ color: 0xf0dca6, flatShading: true, emissive: 0x3a2a10, roughness: 1 }));
    const { position } = this.wad.geometry.attributes;
    for (let i = 0; i < position.count; i++) position.setXYZ(i, position.getX(i) * (0.8 + ((i * 7) % 5) * 0.1), position.getY(i) * (0.75 + ((i * 3) % 4) * 0.14), position.getZ(i));
    this.add(this.sheet, this.roll);
  }
  /** `out` metres of it so far. It spills over the edge of the floor and lies there in folds. */
  unroll(out: number, floor: number, t: number) {
    const { position } = this.sheet.geometry.attributes;
    const end = new T.Vector3();
    for (let i = 0; i < position.count; i++) {
      const x = this.flat[3 * i], down = (-this.flat[3 * i + 1] / 5) * out, past = max(0, down - floor);
      const y = -min(down, floor) + (past ? 0.05 + 0.04 * sin(past * 5) : 0), z = past * 0.92 + 0.06 * sin(down * 3 - t * 3) * min(1, down);
      position.setXYZ(i, x, y, z);
      if (i === position.count - 1) end.set(0, y + 0.12, z);
    }
    position.needsUpdate = true;
    this.sheet.geometry.computeVertexNormals();
    this.roll.position.copy(end);
    this.roll.rotation.x = -out * 4;
  }
}

/** Fire he did not mean to start. */
export class Sparks extends T.Group {
  private flames = Array.from({ length: 26 }, (_, i) => glow([0xff7a1e, 0xffc23a, 0xff3d14][i % 3], 1, 0));
  constructor() {
    super();
    this.add(...this.flames);
  }
  /** Spread from the middle outward: `size` metres either way, `heat` 0 to 1. */
  burn(size: number, heat: number, t: number, floor: (x: number) => number) {
    this.visible = heat > 0.01;
    this.flames.forEach((flame, i) => {
      const at = ((i * 0.618) % 1) * 2 - 1, life = (t * (0.9 + 0.5 * ((i * 0.37) % 1)) + i * 0.29) % 1;
      const x = at * size;
      flame.position.set(x + 0.1 * sin(t * 5 + i), floor(x) + 0.12 + life * (0.65 + 0.7 * heat), 0.25 - 0.6 * ((i * 0.43) % 1));
      flame.scale.setScalar((0.55 + 1.15 * heat) * (1 - 0.7 * life));
      flame.material.opacity = heat * sin(PI * min(1, life + 0.12)) * 0.95;
    });
  }
}

const leafy = new T.IcosahedronGeometry(1, 1);
/** Fifteen thorns in a very neat row. */
export function thornRow(count: number, gap: number) {
  const group = new T.Group(), dark = cloth(0x4a1f4f, 0.6), tip = cloth(0xe0597a, 0.5);
  for (let i = 0; i < count; i++) {
    const thorn = new T.Group(), body = new T.Mesh(new T.ConeGeometry(0.1, 0.42, 6), dark), point = new T.Mesh(new T.ConeGeometry(0.036, 0.15, 6), tip);
    body.position.y = 0.2;
    point.position.y = 0.36;
    thorn.add(body, point);
    thorn.position.x = i * gap;
    group.add(thorn);
  }
  return group;
}
export function log(length: number) {
  const group = new T.Group(), bark = cloth(0x3d4a5c), wood = cloth(0xb99a70), moss = cloth(0x2f8a6c, 1);
  const trunk = new T.Mesh(new T.CylinderGeometry(0.42, 0.48, length, 11, 5).rotateZ(PI / 2), bark);
  const cut = new T.Mesh(new T.CylinderGeometry(0.36, 0.36, 0.04, 11).rotateZ(PI / 2), wood);
  cut.position.x = -length / 2;
  group.add(trunk, cut);
  for (let i = 0; i < 9; i++) {
    const tuft = new T.Mesh(leafy, moss);
    tuft.position.set(-length * 0.42 + i * length * 0.105, 0.38 + 0.05 * sin(i * 5), 0.1 * cos(i * 3));
    tuft.scale.set(0.3, 0.1, 0.24);
    group.add(tuft);
  }
  group.position.y = 0.4;
  return group;
}

/** Where he used to comb it. A long way back down the trail. */
const shore: Ledge = { x: -66, end: -54, y: 0, zone: 0, foes: [], thorns: false, gate: false, save: -1 };
export const pond = { ledge: shore, x: -60, y: relief(shore, -60), line: relief(shore, -60) - 0.16 };

/** Still water, as a low camera sees it: a sheet hanging from the far shore line, with the world upside down in it. */
export function water(width: number, depth: number) {
  const uniforms = { time: { value: 0 }, stir: { value: 0 }, cx: { value: 0 } };
  // First paint out whatever is under the bank, and push it far away, so the reflection has somewhere to be.
  const bed = new T.Mesh(new T.PlaneGeometry(width, depth).translate(0, -depth / 2, 1.06), new T.ShaderMaterial({
    side: T.DoubleSide,
    depthFunc: T.AlwaysDepth,
    vertexShader: "varying float down; void main(){ down=-position.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z=.9999*gl_Position.w; }",
    fragmentShader: `varying float down; void main(){
      gl_FragColor=vec4(mix(vec3(.62,.5,.42),vec3(.05,.2,.27),smoothstep(0.,2.6,down)),1.);
      #include <colorspace_fragment>
    }`,
  }));
  bed.renderOrder = 5;
  const sheet = new T.Mesh(
    new T.PlaneGeometry(width, depth).translate(0, -depth / 2, 1.06),
    new T.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms,
      vertexShader: "varying vec2 at; void main(){ at=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: `varying vec2 at; uniform float time, stir, cx;
        void main(){
          float near=-at.y;
          // Rings are wide and shallow from down here.
          float r=length(vec2(at.x-cx,(near-.42)*4.2));
          float ring=pow(.5+.5*sin(r*8.-time*5.5),8.)*exp(-r*.5)*stir;
          float glint=pow(.5+.5*sin(at.x*2.3+near*31.+sin(at.x*4.1+time*.8)*1.6+time*.6),22.)*.3*smoothstep(.02,.3,near);
          float lip=exp(-near*26.);
          vec3 c=mix(vec3(.16,.42,.46),vec3(.03,.13,.2),smoothstep(0.,2.4,near));
          c+=vec3(1.,.86,.66)*(ring*.8+glint+lip*.7);
          gl_FragColor=vec4(c,clamp(.3+.3*smoothstep(.3,2.2,near)+ring*.6+glint+lip,0.,1.));
          #include <colorspace_fragment>
        }`,
    }),
  );
  sheet.renderOrder = 9;
  const group = new T.Group();
  group.add(bed, sheet);
  return { group, uniforms };
}
