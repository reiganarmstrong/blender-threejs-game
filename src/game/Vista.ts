import * as T from "three";
import { Heavens } from "./Heavens";
import { dawnAt, dawnFront, monument, moonHaze, vistaDim, vistaSwell, vistaTime, type Look } from "./Monuments";
import { noise } from "./ElementNoise";
import { glow } from "./World";
import { Swarm, petal, spark } from "./Wonder";
import { arena, course, shrines, type Voyage } from "./level";
import { forestAt, forests } from "./Forest";
import { bossHP, type Simulation } from "./Simulation";

const { smoothstep, lerp, damp } = T.MathUtils;
const { sin } = Math;

// Heights are measured from the lowest bank nearby, so tall rooms rise past the same monuments.
const bank = (x: number) => Math.min(...course.filter((p) => p.end > x - 14 && p.x < x + 14).map((p) => p.y), 9);

interface Placement {
  form: string;
  x: number;
  y: number;
  z: number;
  size: number;
  look: Look;
  turn?: number;
  flip?: boolean;
  bob?: number;
  // How much of the camera's travel it shares. Zero is true parallax; more reads as further away.
  far?: number;
}
type Spot = [x: number, y: number, z: number, size: number, turn?: number, flip?: boolean];

const [glade, canopy, , hollow, heights] = shrines.map((p) => p.x);
export const crossingAt = course.find((p) => p.voyage)!.voyage as Voyage;
const giantX = lerp(crossingAt.from, crossingAt.to, 0.52);
const run = course.find((p) => p.chase)!;
const flight = { from: run.end, to: run.chase!.end };
const treeX = arena - 3;

function placements(): Placement[] {
  const all: Placement[] = [];
  const row = (form: string, look: (s: Spot) => Look, spots: Spot[], extra: Partial<Placement> = {}) => {
    for (const s of spots) {
      const [x, y, z, size, turn, flip] = s;
      all.push({ form, x, y: bank(x) + y, z, size, turn, flip, look: look(s), ...extra });
    }
  };
  const mist = (s: Spot) => Math.min(0.7, 0.02 - s[2] * 0.0125);
  // The glade keeps close: a few mushrooms no taller than its trees.
  row("Mushroom", (s) => ({ zone: 0, haze: mist(s), base: [-6, -1], light: 0.9, lit: 0.72 }), [
    [glade + 19, -0.6, -10, 0.36], [glade + 24, -1, -15, 0.62, 0.7], [glade + 52, -1, -13, 0.5, 2], [glade + 58, -1.6, -20, 0.85, 0.4],
    [glade + 90, -1, -17, 0.8, 1.4], [glade + 97, -1, -12, 0.42, 3], [glade + 131, -1.6, -20, 1.05, 0.2], [glade + 140, -1, -13, 0.55, 2.4],
    [glade + 171, -2, -22, 1.2, 1.1], [glade + 180, -1, -14, 0.7, 0], [glade + 200, -3, -28, 1.7, 2.2],
  ]);
  // Then the canopy lifts off: arches, falls and flowers bigger than houses.
  const c = canopy;
  row("Arch", (s) => ({ zone: 1, haze: mist(s), base: [-12, 2] }), [
    [c + 34, -5, -30, 0.8, 0.25], [c + 104, -7, -38, 1.1, -0.3, true], [c + 192, -7, -40, 1.25, 0.2], [c + 268, -8, -44, 1.45, -0.2, true], [c + 345, -8, -46, 1.6, 0.15],
  ]);
  row("Cliff", (s) => ({ zone: 1, haze: mist(s) + 0.06, base: [-10, 3] }), [
    [c + 62, -9, -46, 0.95, 0.2], [c + 142, -10, -50, 1.1, -0.25], [c + 232, -10, -52, 1.25, 0.2, true], [c + 306, -10, -54, 1.35, -0.2],
  ]);
  row("LanternFlower", (s) => ({ zone: 1, haze: mist(s) * 0.7, base: [-90, -80], light: 1, shine: 0xffa850 }), [
    [c + 16, 6, -20, 0.62], [c + 47, 7, -28, 0.85, 0, true], [c + 83, 5.5, -17, 0.6], [c + 89, 9, -30, 1], [c + 122, 7, -24, 0.9, 0, true],
    [c + 164, 6.5, -20, 0.8], [c + 174, 10, -34, 1.2, 0, true], [c + 212, 7, -25, 1], [c + 250, 7.5, -22, 1, 0, true], [c + 288, 8, -30, 1.25],
    [c + 297, 6, -19, 0.75], [c + 326, 8, -26, 1.15, 0, true], [c + 366, 8, -30, 1.3],
  ]);
  // The hollow has no ground left. Its gardens drift.
  const h = hollow;
  const petal = (s: Spot): Look => ({ zone: 2, haze: mist(s) + 0.1, base: [-60, -50], light: 0.55, sway: 1.5, stone: 0x7a86bd });
  row("Island", petal, [
    [h + 22, 5, -26, 0.75], [h + 100, 6, -34, 1, -0.4], [h + 128, 13, -52, 1.4, 0.3, true],
    [h + 178, 8, -36, 1.2, -0.2, true], [h + 206, 14, -54, 1.6], [heights + 40, 8, -40, 1.2, 0.4], [heights + 92, 9, -48, 1.5, -0.3, true],
  ], { bob: 0.7 });
  row("Gate", (s) => ({ zone: 2, haze: mist(s) + 0.1, base: [-9, 1], light: 0.5, sway: 1.4, stone: 0x8088ba }), [
    [h + 66, -4, -34, 0.95, 0.35], [h + 160, -5, -42, 1.3, -0.35, true], [heights + 66, -5, -46, 1.6, 0.25],
  ]);
  all.push({ form: "Guardian", x: giantX, y: -5.4, z: -52, size: 0.8, far: 0.3, look: { zone: 2, haze: 0.2, base: [-12, 3], light: 0, sway: 1.5, shine: 0xf4bdff, stone: 0x7f8cc4 } });
  // The burning wood, and the tree that everything grew from.
  row("Snag", (s) => ({ zone: 3, haze: mist(s) * 0.62, base: [-12, 0], light: 0.8, fire: 1, lit: 0.7, stone: 0x3a1a22 }), [
    [run.x - 4, -3, -22, 0.6], ...Array.from({ length: 8 }, (_, i): Spot =>
      [lerp(run.end + 14, flight.to - 6, i / 7), i % 2 ? -5 : -3, i % 2 ? -37 : -21, (i % 2 ? 1.02 : 0.6) + 0.05 * (i % 3), i * 1.3, i % 3 === 1]),
  ]);
  all.push({ form: "WorldTree", x: treeX, y: -9, z: -56, size: 1, far: 0.5, look: { zone: 3, haze: 0.08, base: [-4, 5], light: 1, fire: 1, lit: 0.8, stone: 0x40191f, sway: 2 } });
  return all;
}

const fallMaterial = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: T.DoubleSide,
  uniforms: { time: vistaTime, dim: vistaDim, tint: { value: forests[1][5].clone().lerp(new T.Color(0xffe2cc), 0.45) } },
  vertexShader: `varying vec2 at; varying float seed;
    void main(){ at=uv; seed=modelMatrix[3].x; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `varying vec2 at; varying float seed; uniform float time,dim; uniform vec3 tint; ${noise}
    void main(){
      float down=1.-at.y;
      // Threads speed up and thin out as they fall, then burst into spray.
      float y=sqrt(down+.03)*9.-time*.85;
      float thread=vnoise(vec3(at.x*13.,y,seed))*.55+vnoise(vec3(at.x*34.,y*2.1,seed))*.45;
      float side=abs(at.x-.5)*2.;
      float body=1.-smoothstep(.5+.3*thread,.98,side);
      float spray=smoothstep(.6,1.,down);
      float a=body*mix(.42+.58*smoothstep(.3,.68,thread),.4*thread,spray)*smoothstep(1.,.72,down)*smoothstep(0.,.03,down);
      gl_FragColor=vec4(tint*(.5+.62*thread)*dim,a*.72);
      #include <colorspace_fragment>
    }`,
});

// Slanted moonlight between the trees of the glade.
const shaftMaterial = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
  uniforms: { time: vistaTime },
  vertexShader: `varying vec2 at; varying float seed;
    void main(){ at=uv; seed=modelMatrix[3].x; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `varying vec2 at; varying float seed; uniform float time; ${noise}
    void main(){
      float beam=vnoise(vec3(at.x*7.+seed,time*.09,seed))*vnoise(vec3(at.x*17.,time*.13,seed+4.));
      float a=smoothstep(0.,.3,at.x)*smoothstep(1.,.7,at.x)*smoothstep(0.,.55,at.y)*smoothstep(1.,.86,at.y);
      gl_FragColor=vec4(vec3(.36,.86,.82)*beam*a*.95,1.);
      #include <colorspace_fragment>
    }`,
});

const eyeShader = `varying vec2 at; uniform float open,time,dim; uniform vec2 gaze; ${noise}
  void main(){
    vec2 p=(at-.5)*vec2(3.,2.);
    p.y+=.12*p.x*p.x; // The lids part along the sleeping crease.
    float lid=max(0.,1.-p.x*p.x/1.5);
    float edge=open*pow(lid,.55)*(p.y>0.?.5:.62)-abs(p.y);
    float inside=smoothstep(0.,.06,edge)*step(.01,open);
    // A great round iris, moonlit at its heart, with a kindly wide pupil.
    vec2 q=p-gaze*vec2(.3,.06);
    float r=length(q);
    float fibre=vnoise(vec3(normalize(q+.0001)*5.,r*3.-time*.25));
    vec3 c=mix(vec3(1.,.84,.5),vec3(.72,.3,.74),smoothstep(.2,.85,r+.24*(fibre-.5)));
    c=mix(c,vec3(.32,.14,.46),smoothstep(.8,.95,r));
    c=mix(c,vec3(.12,.05,.24),smoothstep(.33,.25,r));
    c+=.9*smoothstep(.12,.06,length(q-vec2(-.18,.17)));
    c*=.5+.5*smoothstep(0.,.36,edge+.12*step(p.y,0.));
    // Light leaks past the lids before they part.
    float leak=exp(-9.*max(0.,-edge))*lid*open*.75;
    gl_FragColor=vec4(mix(vec3(1.,.66,.95),c,inside)*dim,max(inside,leak));
    #include <colorspace_fragment>
  }`;

function emberWreath() {
  const geo = new T.InstancedBufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute([-0.5, 0, 0, 0, -1, 0, 0.5, 0, 0, 0, 1, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const count = 460;
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) for (let k = 0; k < 4; k++) seeds[i * 4 + k] = (sin((i * 4 + k + 1) * 78.233) * 43758.5453) % 1;
  geo.setAttribute("seed", new T.InstancedBufferAttribute(seeds.map(Math.abs), 4));
  geo.instanceCount = count;
  const mesh = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { time: vistaTime, swell: vistaSwell, strength: { value: 1 } },
      vertexShader: `attribute vec4 seed; uniform float time, swell; varying float heat; varying vec2 at;
        void main(){
          at=position.xy;
          // Sparks leave the burning heart, wind around the trunk and are drawn out over the arena.
          float life=fract(seed.x+time*(.016+.022*seed.y));
          float turn=seed.z*6.283+life*(7.+4.*seed.w)+time*.05;
          float reach=5.+life*(18.+34.*seed.w)+3.*sin(life*9.+seed.z*20.);
          vec3 p=vec3(cos(turn)*reach,1.+life*38.,sin(turn)*reach*.6);
          heat=sin(life*3.1416)*(.45+.55*sin(time*(2.+5.*seed.y)+seed.z*30.));
          float size=(.13+.3*seed.y*seed.y)*(1.2-.6*life)*(1.+.7*swell);
          vec4 view=modelViewMatrix*vec4(p,1.);
          float lean=turn+1.2;
          view.xy+=mat2(cos(lean),sin(lean),-sin(lean),cos(lean))*position.xy*size;
          gl_Position=projectionMatrix*view;
        }`,
      fragmentShader: `uniform float strength; varying float heat; varying vec2 at;
        void main(){
          float core=1.-abs(at.x)*2.-abs(at.y);
          gl_FragColor=vec4(mix(vec3(.9,.16,.03),vec3(1.,.72,.26),smoothstep(.1,.8,core*heat))*max(0.,heat)*(.4+core)*strength,1.);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.frustumCulled = false;
  return mesh;
}

// Sparks lift off the bank behind the last fight, more of them as the tree burns higher.
const updraft = (uniforms: Record<string, { value: unknown }>) => new Swarm(110, uniforms, `
  float life = 3. + 3. * seed.y;
  float k = fract(time / life + seed.x);
  float n = floor(time / life + seed.x);
  world = vec3(eye.x + reach.x * 1.3 * (2. * fract(seed.z * 7. + n * .618) - 1.), eye.y - reach.y + 2.1 * reach.y * k, -9. + 6.4 * seed.z);
  world.x += .8 * sin(time * .7 + seed.y * 30.) * k;
  size = (.07 + .13 * seed.z * seed.z) * (1.3 - .7 * k);
  fade = smoothstep(seed.y, seed.y + .15, swell * 1.1) * smoothstep(0., .15, k) * smoothstep(1., .5, k) * (1. - dawn) * (.6 + .4 * sin(time * 7. + seed.x * 40.));`,
  spark("vec3(1., .4, .08)"));
// Then blossom comes down over the whole valley.
const petals = (uniforms: Record<string, { value: unknown }>) => new Swarm(230, uniforms, `
  float life = 7. + 5. * seed.y;
  float k = fract(time / life + seed.x);
  float n = floor(time / life + seed.x);
  float z = -.9 - 22. * seed.z * seed.z; // Behind the faces, never across them.
  float wide = 1. - z / 20.;
  world = vec3(eye.x + wide * reach.x * 1.15 * (2. * fract(seed.z * 7. + n * .618) - 1.), eye.y + wide * reach.y * (1.1 - 2.2 * k), z);
  world.x += 1.1 * sin(time * .8 + seed.y * 30.) - 1.8 * k;
  size = (.1 + .09 * seed.y) * (1. + .5 * wide); spin = time * (.8 + seed.z) + seed.x * 30.;
  fade = .95 * smoothstep(seed.y, seed.y + .2, dawn * 1.2) * smoothstep(0., .08, k) * smoothstep(1., .9, k);`,
  petal("vec3(.8, .3, .42)", "vec3(1., .82, .8)"), false);

interface Whale { mesh: T.Mesh; x: number; y: number; z: number; size: number; pace: number }

// Everything between the trail and the painted sky. Each stretch is built around one idea, larger than the last.
export class Vista {
  private heavens = new Heavens(vistaTime, vistaDim, vistaSwell);
  private stands: { mesh: T.Mesh; p: Placement }[] = [];
  private whales: Whale[] = [];
  private eyes: T.ShaderMaterial[] = [];
  private giant?: T.Mesh;
  private tree?: T.Mesh;
  private embers = emberWreath();
  private tint = new T.Color();
  private air = { time: vistaTime, swell: vistaSwell, dawn: this.heavens.uniforms.dawn, eye: { value: new T.Vector2() }, reach: { value: new T.Vector3() } };
  private updraft = updraft(this.air);
  private petals = petals(this.air);
  // How far the last fight has darkened the wood, and how far the morning has come, 0 to 1.
  dusk = 0;
  /** What a scene sees from somewhere else on the trail: the tree from afar, or an ordinary morning. */
  vision: { tree?: number; morning?: number } | null = null;
  get dawn(): number {
    return this.heavens.uniforms.dawn.value;
  }
  // Where the crown burns, or the dead sun hangs.
  get sun() {
    return this.heavens.haloAt;
  }
  get sunSize() {
    return this.heavens.haloSize;
  }
  private open = 0;
  private last = 0;
  constructor(private scene: T.Scene) {
    scene.add(this.heavens, this.updraft, this.petals);
  }
  load(model: T.Object3D) {
    const shape = (name: string) => (model.getObjectByName(name) as T.Mesh).geometry;
    for (const p of placements()) {
      const mesh = monument(shape(p.form), p.look);
      mesh.scale.set(p.flip ? -p.size : p.size, p.size, p.size);
      mesh.rotation.y = p.turn ?? 0;
      // Paint from the horizon forward, always before the trail's own lights.
      mesh.renderOrder = -80 + (p.z + 60) * 0.1;
      if (p.form === "Cliff") {
        const water = new T.Mesh(new T.PlaneGeometry(6.4, 44), fallMaterial);
        water.position.set(0.4, 5.4, 2.2);
        water.renderOrder = mesh.renderOrder + 0.05;
        mesh.add(water);
      }
      if (p.form === "LanternFlower") {
        const halo = glow(0xff8c2a, 19, 0.5);
        halo.position.set(0, 1.6, 5);
        halo.renderOrder = mesh.renderOrder + 0.05;
        mesh.add(halo);
      }
      if (p.form === "Guardian") this.wake(mesh);
      if (p.form === "WorldTree") {
        this.tree = mesh;
        this.embers.renderOrder = mesh.renderOrder + 0.05;
        mesh.add(this.embers);
      }
      this.stands.push({ mesh, p });
      this.scene.add(mesh);
    }
    for (const [i, x] of [22, 52, 74, 100, 126, 150, 176, 198].entries()) {
      const shaft = new T.Mesh(new T.PlaneGeometry(7 + (i % 3) * 2.4, 30), shaftMaterial);
      shaft.position.set(x, bank(x) + 8, -8 - (i % 2) * 5);
      shaft.rotation.z = -0.42;
      shaft.renderOrder = -72;
      this.stands.push({ mesh: shaft, p: { form: "", x, y: shaft.position.y, z: shaft.position.z, size: 1, look: { zone: 0, haze: 0, base: [0, 0] } } });
      this.scene.add(shaft);
    }
    for (const [x, y, z, size, pace] of [[-46, 17, -48, 0.8, 0.5], [-20, 12, -57, 0.5, 0.32], [34, 19, -55, 0.62, 0.4], [66, 13, -44, 0.95, 0.55]]) {
      const mesh = monument(shape("Whale"), { zone: 2, haze: 0.4, base: [-90, -80], light: 0.75, sway: 0.4 });
      mesh.renderOrder = -80 + (z + 60) * 0.1;
      this.whales.push({ mesh, x: giantX + x, y, z, size, pace });
      this.scene.add(mesh);
    }
  }
  spares() {
    return this.heavens.spares();
  }
  private wake(mesh: T.Mesh) {
    this.giant = mesh;
    for (const side of [-1, 1]) {
      const material = new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { time: vistaTime, dim: vistaDim, open: { value: 0 }, gaze: { value: new T.Vector2() } },
        vertexShader: "varying vec2 at; void main(){ at=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
        fragmentShader: eyeShader,
      });
      const eye = new T.Mesh(new T.PlaneGeometry(7.4, 4.9), material);
      eye.position.set(side * 4.4, 15.5, 8.2);
      eye.rotation.set(-0.08, side * 0.2, side * 0.06);
      eye.renderOrder = mesh.renderOrder + 0.05;
      this.eyes.push(material);
      mesh.add(eye);
    }
  }
  update(s: Simulation, x: number, y: number, t: number, reach: T.Vector3) {
    const dt = t - this.last;
    const jump = dt < 0 || dt > 0.4;
    this.last = vistaTime.value = t;
    const settle = (from: number, to: number, rate: number) => (jump ? to : damp(from, to, rate, dt));
    // The tree answers every blow: the lower he sinks, the higher it burns.
    // In the end he drinks it all, and it never comes back.
    const { act, time, gloom } = s.finale;
    const spent = act === "free" || (act === "cut" && time > 3.1);
    vistaSwell.value = settle(vistaSwell.value, spent ? 0.1 : s.fighting ? (0.12 + 0.88 * (1 - Math.max(0, s.boss.hp) / bossHP)) * (1 - gloom) : 0, spent || gloom > 0 ? 3 : 0.9);
    // The first grey-rose of the morning is already there when the dark comes off. The rest waits for them.
    const early = act === "free" ? lerp(0.2, 0.46, smoothstep(time, 0, 16)) : spent ? 0.2 : 0;
    const dawn = (this.heavens.uniforms.dawn.value = this.vision?.morning ?? (s.won ? lerp(0.46, 1, smoothstep(s.dawn, 0.4, 5.6)) : early));
    dawnFront.value = 78 * dawn;
    this.dusk = smoothstep(vistaSwell.value, 0.3, 0.75) * (1 - dawn);
    vistaDim.value = 1 - 0.38 * this.dusk;
    this.air.eye.value.set(x, y);
    this.air.reach.value.copy(reach);
    this.updraft.visible = vistaSwell.value > 0.01;
    this.petals.visible = dawn > 0;

    for (const { mesh, p } of this.stands) {
      const far = p.far ?? 0;
      mesh.visible = Math.abs(p.x - x) * (1 - far) < 92;
      if (!mesh.visible) continue;
      mesh.position.set(p.x + (x - p.x) * far, p.y + (p.bob ? p.bob * sin(t * 0.32 + p.x) : 0) + (y - 2.3) * far * 0.8, p.z);
      if (p.bob) mesh.rotation.z = 0.022 * sin(t * 0.21 + p.x * 2);
      else if (p.form === "LanternFlower") mesh.rotation.z = (p.flip ? -1 : 1) * 0.045 * sin(t * 0.44 + p.x);
      else if (p.form === "Mushroom") mesh.scale.y = p.size * (1 + 0.018 * sin(t * 0.8 + p.x));
    }

    const sky = this.heavens.uniforms;
    sky.night.value = smoothstep(x, heights - 26, heights + 86) * (1 - smoothstep(x, crossingAt.to + 40, flight.to - 60));
    sky.aurora.value = smoothstep(x, heights + 40, crossingAt.from) * (1 - smoothstep(x, crossingAt.to, crossingAt.to + 60));
    sky.blaze.value = smoothstep(x, crossingAt.to + 30, flight.to - 30);
    sky.drift.value.set(x * 0.0016, (y - 2.3) * 0.004);
    const { from, to, blend } = forestAt(x);
    const veil = [0, 0.22, 0.42, 0];
    const hue = (zone: number) => (zone === 2 ? moonHaze : forests[zone][5]);
    this.tint.copy(hue(from)).lerp(hue(to), blend).multiplyScalar(0.34);
    sky.mist.value.set(this.tint.r, this.tint.g, this.tint.b, lerp(veil[from], veil[to], blend));
    this.heavens.choose();

    if (this.giant?.visible) {
      const giant = this.giant;
      // It stirs well before she arrives and watches her go, taking several seconds over each.
      const wake = smoothstep(s.x, giantX - 34, giantX - 2) * (1 - 0.55 * smoothstep(s.x, giantX + 34, giantX + 58));
      this.open = settle(this.open, wake, 0.9);
      const blink = this.open > 0.9 ? 1 - Math.max(0, 1 - Math.abs((t % 9.3) - 4) * 3.2) : 1;
      giant.scale.y = 0.8 * (1 + 0.007 * sin(t * 0.7));
      (giant.material as T.ShaderMaterial).uniforms.light.value = 0.12 + 0.8 * this.open;
      for (const eye of this.eyes) {
        eye.uniforms.open.value = this.open * blink;
        eye.uniforms.gaze.value.set(T.MathUtils.clamp((s.x - giant.position.x) / 26, -1, 1), -0.6);
      }
    }
    // The moon rises along the trail and comes to rest between the antlers.
    const rise = smoothstep(x, heights - 26, giantX);
    this.heavens.moonAt.set(giantX + (x - giantX) * lerp(0.93, 0.3, smoothstep(x, giantX - 70, giantX)), lerp(9, 25, rise) + (y - 2.3) * 0.5, -53);
    this.heavens.moonSize = lerp(6.4, 9.6, rise);

    if (this.tree) {
      const near = smoothstep(x, run.x, arena + 2);
      this.tree.scale.setScalar(lerp(0.36, 1, near));
      this.tree.visible = near > 0;
      this.heavens.haloAt.set(this.tree.position.x, this.tree.position.y + lerp(7, 18.5, near), -57);
      dawnAt.value.set(this.tree.position.x, this.tree.position.y + 9, -56);
      this.heavens.haloSize = lerp(7, 18.5, near) * (1 + 0.1 * vistaSwell.value);
      (this.embers.material as T.ShaderMaterial).uniforms.strength.value = near * (0.75 + 0.6 * vistaSwell.value) * (1 - dawn) * (1 - gloom);
    }
    const { vision } = this;
    if (vision?.tree && this.tree) {
      this.tree.visible = true;
      this.tree.scale.setScalar(vision.tree);
      this.tree.position.set(x + 5.5, y - 7.5, -52);
      this.heavens.haloAt.set(x + 5.5, y + 4.5, -57);
      this.heavens.haloSize = 11;
      sky.blaze.value = 0.75;
      (this.embers.material as T.ShaderMaterial).uniforms.strength.value = 0.8;
    }
    if (vision?.morning) dawnAt.value.set(x, y + 6, -20);
    for (const w of this.whales) {
      const swim = w.x + ((((t * w.pace + 90) % 180) + 180) % 180) - 90;
      w.mesh.position.set(swim, w.y + 1.3 * sin(t * 0.17 + w.x), w.z);
      w.mesh.rotation.z = 0.07 * Math.cos(t * 0.17 + w.x);
      const seen = smoothstep(90 - Math.abs(swim - w.x), 0, 14);
      w.mesh.scale.setScalar(w.size * seen);
      w.mesh.visible = seen > 0 && Math.abs(swim - x) < 92 && sky.night.value > 0.3;
    }
  }
}
