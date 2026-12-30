import * as T from "three";
import { noise } from "./ElementNoise";
import { entrance } from "./Boss";
import { beats } from "./Finale";
import { arena, end } from "./level";
import { clashPoint } from "./Radiance";
import type { Simulation } from "./Simulation";
import { Swarm, petal, spark } from "./Wonder";
import { glow } from "./World";

const { smoothstep, lerp } = T.MathUtils;
const { sin, cos, PI } = Math;

// Darkness is worked out where it matters: at every fragment, from where that fragment is in the world.
// Each shader in the game ends with the same line, so the night is written into that line once.
// All of them read one shared list: how dark it is, what drinks the light, and every lamp still burning.
const lamps = 11;
const slots = 7 + lamps * 2;
const umbra = new Float32Array(slots * 4);
const shared = { value: umbra };
const put = (slot: number, x: number, y: number, z: number, w: number) => umbra.set([x, y, z, w], slot * 4);

T.ShaderChunk.colorspace_pars_fragment += `
  uniform vec4 umbra[${slots}]; // gloom, time, width, height | who drinks, hush | clip to world, four columns | shroud, her, recovery | lamps
  // Light from every lamp, softly wrapped around a surface facing n.
  vec3 lamplight(vec3 at, vec3 n, float wrap) {
    vec3 sum = vec3(0.);
    for (int i = 7; i < ${slots}; i += 2) {
      vec4 lamp = umbra[i], hue = umbra[i + 1];
      if (hue.w <= 0.) continue;
      vec3 d = lamp.xyz - at;
      float k = max(0., 1. - dot(d, d) / (lamp.w * lamp.w));
      sum += hue.rgb * hue.w * k * k * mix(1., max(0., dot(n, normalize(d))), wrap);
    }
    return sum;
  }
  #ifndef SPARED
  vec3 nightfall(vec3 c) {
    vec4 w = mat4(umbra[2], umbra[3], umbra[4], umbra[5]) * vec4(gl_FragCoord.xy / umbra[0].zw * 2. - 1., gl_FragCoord.z * 2. - 1., 1.);
    vec3 at = w.xyz / w.w;
    float time = umbra[0].y;
    // Colour runs out of the far wood first, in uneven tongues, and the last of it goes out at his feet.
    vec2 e = at.xy / (1. + max(0., -at.z) / 22.); // Tongues of one size on the screen, near or far.
    float wob = 2.4 * sin(e.x * .33 + e.y * .21 + time * .9) + 1.7 * sin(e.y * .47 - e.x * .16 - time * 1.3) + 1.1 * sin(e.x * 1.1 + 1.4 * sin(e.y * .8 + time));
    float d = min(46., length((at - umbra[1].xyz) * vec3(1., 1., .55))) + wob;
    float front = mix(64., -9., umbra[0].x);
    float dark = smoothstep(0., 9., d - front) * step(.0001, umbra[0].x);
    float close = umbra[6].x * .985 * smoothstep(2.3, 5.4, length(at.xy - umbra[6].yz) + wob * .12);
    dark = max(dark, close);
    // While he gathers, the whole wood holds its light back.
    dark = max(dark, umbra[1].w * (.84 + .04 * wob));
    if (dark <= 0.) return c;
    float lum = dot(c, vec3(.3, .55, .15));
    vec3 lamp = lamplight(at, vec3(0., 0., 1.), 0.);
    float seen = clamp(dot(lamp, vec3(.4)), 0., 1.);
    // What no lamp reaches keeps only a cold breath of itself, a little more after each round she wins.
    vec3 left = mix(vec3(min(lum, .8)) * vec3(.034, .034, .062), min(c, vec3(.8)) * vec3(.13, .15, .24), umbra[6].w * .62);
    vec3 lit = mix(vec3(lum), c, smoothstep(.0, .42, seen)) * lamp;
    float seam = exp(-pow((d - front - 3.) * .5, 2.)) * step(.001, umbra[0].x) * smoothstep(1., .8, umbra[0].x);
    return mix(c, left + lit, dark) + lum * vec3(.9, .34, .1) * seam * .6;
  }
  #endif`;
T.ShaderChunk.colorspace_fragment = `
  #ifndef SPARED
    if (umbra[0].x + umbra[6].x + umbra[1].w > 0.) gl_FragColor.rgb = nightfall(gl_FragColor.rgb);
  #endif
  ${T.ShaderChunk.colorspace_fragment}`;
// Built-in materials copy these lists and keep the reference. Custom shaders are handed it as they compile.
for (const { uniforms } of Object.values(T.ShaderLib)) uniforms.umbra = shared;
T.Material.prototype.onBeforeCompile = (shader) => {
  shader.uniforms.umbra = shared;
};

// Leave these out of the darkness: they are lights, or already drawn for it.
export function spare<K extends T.Object3D | T.Material>(it: K): K {
  const one = (m: T.Material) => {
    m.defines = { ...m.defines, SPARED: "" };
    m.needsUpdate = true;
  };
  if (it instanceof T.Material) one(it);
  else it.traverse((o) => [(o as T.Mesh).material ?? []].flat().forEach(one));
  return it;
}

type Uniforms = Record<string, { value: unknown }>;
const own = (uniforms: Uniforms, vertexShader: string, fragmentShader: string, extra: T.ShaderMaterialParameters = {}) =>
  spare(new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms, vertexShader, fragmentShader, ...extra }));

// A dead sun hangs where the burning crown was, in a sky with nothing else left in it.
const skyShader = `
  varying vec2 screen;
  uniform float time, gloom, recover, aspect, crush;
  uniform vec3 halo;
  ${noise}
  float cloud(vec2 p){ return vnoise(vec3(p,time*.05))*.55+vnoise(vec3(p*2.3+4.,time*.07))*.3+vnoise(vec3(p*5.1+9.,time*.1))*.15; }
  void main(){
    vec2 p=(screen-.5)*vec2(aspect,1.);
    vec2 q=(p-halo.xy)/halo.z;
    float far=length(q),turn=atan(q.y,q.x);
    float smoke=cloud(vec2(p.x*2.2-time*.012,p.y*4.6+time*.02));
    // Black overhead, and a low corpse-light along the ground for the shapes to stand against.
    float low=smoothstep(.36,-.3,p.y);
    vec3 c=mix(vec3(.0035,.0035,.01),mix(vec3(.02,.023,.047),vec3(.03,.075,.12),recover),low*(.3+1.1*smoke));
    vec3 pale=mix(vec3(.5,.56,.74),vec3(1.,.8,.52),recover*.8);
    vec2 round=vec2(cos(turn),sin(turn));
    float hair=vnoise(vec3(round*5.5,far*1.3-time*.07))*.6+vnoise(vec3(round*15.,far*2.-time*.1))*.4;
    float out1=max(0.,far-1.);
    c+=pale*exp(-out1*24.)*1.05*smoothstep(.975,1.,far);
    c+=pale*exp(-out1*(3.4-1.6*hair))*smoothstep(.36,.78,hair)*.24;
    c+=pale*exp(-out1*1.35)*.045*(.6+.8*smoke);
    c*=mix(1.,.0,smoothstep(1.,.985,far));
    // Slow black cloud crosses its face.
    c*=1.-.62*smoothstep(.46,.72,cloud(vec2(p.x*1.7+time*.021,p.y*5.+3.)));
    // When he spends everything he has, even the dead sun is choked.
    c*=1.-.72*crush*smoothstep(.2,.6,smoke+.2);
    float hold=smoothstep(0.,1.1,far+1.1*(smoke-.5)-mix(6.5,-1.8,gloom));
    gl_FragColor=vec4(c,hold);
    #include <colorspace_fragment>
  }`;

// Gnarled limbs, roots, pods and long locks of hair, all built as bent tubes in one mesh.
class Thicket {
  position: number[] = [];
  normal: number[] = [];
  limb: number[] = []; // How freely it moves, its own beat, and how pale it is.
  index: number[] = [];
  private seed: number;
  constructor(seed: number) {
    this.seed = seed;
  }
  rand(a = 0, b = 1) {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return a + ((b - a) * this.seed) / 4294967296;
  }
  tube(path: T.Vector3[], radius: (k: number) => number, loose: [number, number], beat: number, pale = 0, sides = 6) {
    const base = this.position.length / 3, along = new T.Vector3(), side = new T.Vector3(), up = new T.Vector3();
    path.forEach((p, i) => {
      along.subVectors(path[Math.min(i + 1, path.length - 1)], path[Math.max(0, i - 1)]).normalize();
      side.crossVectors(along, new T.Vector3(0, 0, 1)).normalize();
      if (!side.lengthSq()) side.set(1, 0, 0);
      up.crossVectors(side, along);
      const k = i / (path.length - 1), r = radius(k);
      for (let j = 0; j < sides; j++) {
        const a = (j / sides) * 2 * PI, x = cos(a), y = sin(a);
        const n = [side.x * x + up.x * y, side.y * x + up.y * y, side.z * x + up.z * y];
        // Bark is never quite round.
        const knot = r * (1 + 0.16 * sin(a * 3 + i * 1.7 + beat));
        this.position.push(p.x + n[0] * knot, p.y + n[1] * knot, p.z + n[2] * knot);
        this.normal.push(...n);
        this.limb.push(lerp(loose[0], loose[1], k * k), beat, pale);
        if (i) {
          const a0 = base + (i - 1) * sides + j, a1 = base + (i - 1) * sides + ((j + 1) % sides);
          this.index.push(a0, a0 + sides, a1, a1, a0 + sides, a1 + sides);
        }
      }
    });
  }
  // One limb that wanders, then splits into fingers.
  reach(from: T.Vector3, angle: number, length: number, r: number, depth: number, loose = 0, curl = 0) {
    const steps = depth ? 9 : 7, path = [from.clone()], beat = this.rand(0, 6.3);
    let a = angle;
    for (let i = 1; i <= steps; i++) {
      a += this.rand(-0.3, 0.3) + curl / steps;
      path.push(path[i - 1].clone().add(new T.Vector3(cos(a), sin(a), this.rand(-0.22, 0.22)).multiplyScalar(length / steps)));
    }
    const tip = loose + 0.16 * length;
    this.tube(path, (k) => r * lerp(1, depth ? 0.42 : 0.04, k), [loose, tip], beat);
    if (!depth) return;
    const fingers = 3 + +(this.rand() > 0.5);
    for (let i = 0; i < fingers; i++)
      this.reach(path[steps - (i % 3)], a + (i - (fingers - 1) / 2) * 0.62 + this.rand(-0.2, 0.2), length * this.rand(0.42, 0.7), r * 0.4, depth - 1, tip, (i % 2 ? 1 : -1) * this.rand(0.3, 1.1));
    if (depth > 1) this.reach(path[4], angle + (this.rand() > 0.5 ? 0.9 : -0.9), length * 0.5, r * 0.36, 0, loose + 0.2);
  }
  root(x: number, y: number, z: number, wide: number, tall: number, r: number) {
    const path = Array.from({ length: 12 }, (_, i) => {
      const k = i / 11;
      return new T.Vector3(x + wide * (k - 0.5) + 0.5 * sin(k * 7 + x), y + tall * sin(PI * k) ** 0.8 * (1 + 0.16 * sin(k * 13)), z + sin(k * 5 + x) * 0.6);
    });
    this.tube(path, (k) => r * (0.55 + 0.45 * Math.abs(k - 0.5) * 2), [0, 0.05], x, 0, 7);
    for (const k of [3, 6, 8]) this.reach(path[k], this.rand(0.7, 2.4), tall * 0.4, r * 0.34, 0, 0.1, this.rand(-1, 1));
  }
  // Something somebody lost. It turns slowly on the end of its thread.
  hang(x: number, y: number, z: number, length: number, kind: "lock" | "pod") {
    const beat = this.rand(0, 6.3), drop = (from: number, to: number, wave: number, spread = 0) =>
      Array.from({ length: 13 }, (_, i) => new T.Vector3(x + wave * sin(i * 0.8 + beat) * (i / 12) + spread * sin((PI * i) / 12), y - lerp(from, to, i / 12), z));
    // The thread runs up out of sight, even on a tall screen.
    this.tube([14, 9, 4.5, -0.3].map((up, i) => new T.Vector3(x + 0.1 * sin(i * 2 + beat), y + up, z)), () => 0.022, [0, 0], beat, 0, 4);
    if (kind === "lock") {
      for (let i = 0; i < 7; i++) this.tube(drop(0, length * this.rand(0.72, 1), this.rand(0.1, 0.26), (i - 3) * 0.085), (k) => 0.07 * sin(PI * Math.min(1, k * 0.86 + 0.14)) + 0.004, [0, 0.62], beat + i * 0.15, 0.12, 4);
      this.tube([0.2, 0.32].map((d) => new T.Vector3(x, y - d, z)), () => 0.2, [0.05, 0.06], beat, 0.4, 7);
    } else {
      this.tube(drop(0, length, 0.05), () => 0.018, [0, 0.5], beat, 0, 4);
      const pod = Array.from({ length: 10 }, (_, i) => new T.Vector3(x + 0.05 * sin(12 + beat), y - length - i * 0.13, z));
      this.tube(pod, (k) => 0.05 + 0.27 * sin(PI * k ** 0.75) * (1 - 0.3 * k), [0.5, 0.56], beat, 0.22, 8);
    }
  }
  geometry() {
    const g = new T.BufferGeometry();
    for (const [name, list] of Object.entries({ position: this.position, normal: this.normal, limb: this.limb })) g.setAttribute(name, new T.Float32BufferAttribute(list, 3));
    g.setIndex(this.index);
    return g;
  }
}
function thickets() {
  const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
  const back = new Thicket(77), front = new Thicket(4021);
  // Far roots heave out of the ground like the ribs of something, between her and the dead sun.
  for (const [x, wide, tall, z] of [[-6, 8, 5.2, -14], [2.5, 7, 3.6, -11], [11, 10, 6, -15], [20, 8, 4.6, -12], [26, 9, 6.6, -15]]) back.root(arena + x, -1.6, z, wide, tall, 0.42);
  // Hands of wood from both sides and from above.
  back.reach(v(arena - 12.5, -2.5, -8), 0.8, 10, 0.8, 2, 0, 0.3);
  back.reach(v(arena - 15, 7.5, -7), 0.1, 12, 0.7, 2, 0, -0.5);
  back.reach(v(end + 13.5, -3.5, -9), 2.25, 11, 0.85, 2, 0, -0.3);
  back.reach(v(end + 18, 9.5, -7), 3.2, 13, 0.75, 2, 0, 0.4);
  back.reach(v(arena + 5, 27, -9), -1.45, 15, 0.7, 2, 0, 0.4);
  back.reach(v(arena + 17, 27.5, -10), -1.75, 15, 0.75, 2, 0, -0.3);
  for (const [x, y, z, length, kind] of [[-2.5, 13, -6, 5, "lock"], [1.6, 13, -8, 4.6, "pod"], [4.6, 13, -5, 4.2, "lock"], [8.4, 14, -8, 5.8, "pod"], [9.6, 14, -6, 4.9, "lock"], [12.4, 13, -7, 4, "pod"], [16.4, 13, -5, 4.4, "lock"], [19.4, 13, -7, 5.6, "pod"], [21.6, 13, -6, 5.2, "lock"]] as const) back.hang(arena + x, y, z, length, kind);
  // The nearest ones only frame the picture. They stay above and beside the floor she fights on.
  front.reach(v(arena - 13, 15.5, 2.6), -0.45, 10, 0.5, 2, 0, -0.4);
  front.reach(v(end + 13, 15.5, 2.6), 3.6, 10, 0.5, 2, 0, 0.4);
  for (const [x, length, kind] of [[-1.6, 2.6, "lock"], [5.4, 1.7, "pod"], [13.2, 1.9, "lock"], [19.7, 2.7, "pod"]] as const) front.hang(arena + x, 12.2, 2.3, length, kind);
  return [back.geometry(), front.geometry()];
}
const thicketVertex = `
  attribute vec3 limb;
  uniform float time, gloom, creep;
  uniform vec2 her;
  varying vec3 at, n, eye;
  varying float pale;
  void main(){
    vec3 p=(modelMatrix*vec4(position,1.)).xyz;
    float loose=limb.x,beat=limb.y;
    p.xz+=loose*vec2(.3*sin(time*.53+beat)+.12*sin(time*1.27+beat*2.),.2*cos(time*.41+beat));
    // Every so often a hand forgets that it is a branch, and reaches for her.
    vec2 to=vec2(her-p.xy);
    float want=pow(.5+.5*sin(time*.31+beat*3.),4.);
    p.xy+=to/max(3.,length(to))*loose*creep*(.18+.95*want);
    at=p; pale=limb.z;
    n=normalize(normalMatrix*normal);
    vec4 view=viewMatrix*vec4(p,1.);
    eye=normalize(-view.xyz);
    gl_Position=projectionMatrix*view;
  }`;
const thicketFragment = `
  varying vec3 at, n, eye;
  varying float pale;
  uniform float time, gloom, recover, near;
  ${noise}
  void main(){
    // They were always there. The last of the fire only stops hiding them.
    float show=smoothstep(.5,.96,gloom+.24*(vnoise(at*.6)-.5));
    if(show<.01) discard;
    vec3 m=normalize(n);
    float grain=vnoise(at*vec3(5.,1.3,5.))*.6+vnoise(at*9.)*.4;
    float edge=pow(1.-abs(dot(m,normalize(eye))),2.6);
    vec3 cold=mix(vec3(.036,.039,.072),vec3(.05,.11,.15),recover);
    float depth=clamp(-at.z/15.,0.,1.);
    vec3 c=mix(vec3(.0035,.0032,.007),vec3(.008,.009,.018),depth)+cold*edge*(.4+.8*grain)*(1.-near*.8);
    c+=cold*pale*.35*grain;
    vec3 light=lamplight(at,m,.8);
    c+=light*mix(vec3(.2,.125,.12),vec3(.34,.24,.26),pale)*(.35+grain)*(1.-near*.85);
    gl_FragColor=vec4(c,show);
    #include <colorspace_fragment>
  }`;

// Pale eyes, in pairs. They open one after another, blink, follow her, and shut wherever light reaches.
function watchers(uniforms: Uniforms) {
  const g = new T.InstancedBufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  const spots: number[] = [], seeds: number[] = [], sides: number[] = [];
  const places = [
    [-6.5, 2.2, -6, 0.3], [-4.6, 5.8, -6, 0.2], [-3, 8.6, -7, 0.26], [-1, 3.4, -10, 0.36], [0.6, 6.7, -9, 0.2], [2.6, 9.4, -8, 0.24], [4.2, 5, -12, 0.42],
    [5.6, 1.9, -8, 0.2], [6.9, 8.2, -10, 0.3], [8.3, 3.6, -9, 0.23], [9.8, 6.2, -13, 0.5], [10.6, 10, -8, 0.24], [12.2, 2.2, -8, 0.24], [13.4, 7.8, -9, 0.22],
    [15, 4.4, -12, 0.4], [16.3, 9.4, -9, 0.28], [18.2, 2.5, -8, 0.3], [19.6, 6.4, -9, 0.24], [21.4, 4, -8, 0.3], [22.6, 8.4, -10, 0.36], [24, 1.8, -9, 0.24], [-8.5, 4.2, -9, 0.4], [-7.4, 7.6, -8, 0.25], [25.6, 5.8, -9, 0.3],
  ];
  places.forEach(([x, y, z, size], i) => {
    for (const side of [-1, 1]) {
      spots.push(arena + x, y, z, size);
      seeds.push((i * 0.618) % 1);
      sides.push(side);
    }
  });
  g.setAttribute("spot", new T.InstancedBufferAttribute(new Float32Array(spots), 4));
  g.setAttribute("seed", new T.InstancedBufferAttribute(new Float32Array(seeds), 1));
  g.setAttribute("side", new T.InstancedBufferAttribute(new Float32Array(sides), 1));
  g.instanceCount = seeds.length;
  const mesh = new T.Mesh(g, own(uniforms, `
    attribute vec4 spot;
    attribute float seed, side;
    uniform float time;
    varying vec2 q;
    varying float own_, lean;
    varying vec3 at;
    void main(){
      q=position.xy; own_=seed; lean=side; at=spot.xyz;
      // Heads tilt while they think about her.
      float tilt=.35*(seed-.5)+.12*sin(time*.4+seed*40.);
      mat2 turn=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt));
      vec2 p=turn*(vec2(side*1.35,0.)+position.xy*vec2(1.3,1.1))*spot.w*.74;
      vec3 w=spot.xyz+vec3(p+.12*vec2(sin(time*.27+seed*30.),cos(time*.35+seed*20.)),0.);
      gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
    }`, `
    varying vec2 q;
    varying float own_, lean;
    varying vec3 at;
    uniform float time, gloom, recover;
    uniform vec2 her;
    ${noise}
    void main(){
      float awake=smoothstep(.62+.34*own_,.72+.34*own_,gloom*1.06);
      float beat=fract(time/(3.6+4.*own_)+own_*7.);
      float blink=1.-smoothstep(.955,.972,beat)*smoothstep(1.,.985,beat);
      vec3 glare=lamplight(at,vec3(0.,0.,1.),0.);
      float shy=1.-smoothstep(.03,.2,glare.r+glare.g+glare.b);
      float open=awake*blink*shy*(.55+.45*smoothstep(-.4,.5,sin(time*.22+own_*31.)))*(1.-.55*recover*step(.45,own_));
      vec2 p=q*vec2(1.3,1.1);
      p.y+=.16*lean*p.x*(own_-.3);
      float lid=max(0.,1.-p.x*p.x);
      float edge=open*pow(lid,.62)*(p.y>0.?.74:.6)-abs(p.y);
      float inside=smoothstep(0.,.07,edge)*step(.02,open);
      vec2 look=normalize(her-at.xy+vec2(.001))*vec2(.4,.22);
      float r=length(p-look);
      vec3 c=mix(vec3(.86,.9,.8),vec3(.5,.58,.66),smoothstep(.15,.95,length(p)));
      c*=.62+.38*smoothstep(.15,.27,r);
      c=mix(c,vec3(.008,.006,.02),smoothstep(.25,.2,length((p-look)*vec2(1.5,.85))));
      float halo=exp(-4.6*length(p*vec2(.8,1.2)))*open*.2;
      float a=max(inside*.92,halo);
      if(a<.004) discard;
      gl_FragColor=vec4(mix(vec3(.55,.62,.8),c,inside)*mix(.85,.55,clamp(-at.z/16.,0.,1.)),a);
      #include <colorspace_fragment>
    }`));
  mesh.frustumCulled = false;
  return mesh;
}

// Slow fog creeps along the floor and pours over the broken edge. It takes the colour of any light in it.
function fogs(uniforms: Uniforms) {
  return [[-9, 34, 8.5, 1.9, 0], [-1.35, 40, 4.4, 0.75, 1], [1.7, 42, 6, -1.9, 2]].map(([z, wide, tall, y, layer]) => {
    const mesh = new T.Mesh(new T.PlaneGeometry(wide, tall), own({ ...uniforms, layer: { value: layer } }, `
      varying vec3 at; varying vec2 k;
      void main(){ k=uv; vec4 w=modelMatrix*vec4(position,1.); at=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`, `
      varying vec3 at; varying vec2 k;
      uniform float time, gloom, recover, layer;
      uniform vec2 her;
      ${noise}
      void main(){
        float drift=time*(.22+.1*layer);
        float roll=vnoise(vec3(at.x*.23-drift*.5,at.y*.5+drift*.12,time*.06+layer*5.));
        float wisp=vnoise(vec3(at.x*.62-drift+roll*2.,at.y*1.35-roll*1.6,time*.11+layer*3.))*.62+vnoise(vec3(at.x*1.5-drift*1.6,at.y*2.9+roll*2.,time*.16))*.38;
        float body=smoothstep(0.,.3,k.y)*smoothstep(1.,.38,k.y+.3*(roll-.5))*smoothstep(0.,.1,k.x)*smoothstep(1.,.9,k.x);
        float a=body*smoothstep(.34,.78,wisp+.24*(1.-k.y))*smoothstep(.45,1.,gloom);
        // It draws back from her feet.
        a*=mix(1.,smoothstep(.8,3.2,length(at.xy-her)),step(.5,layer)*.75);
        a*=(layer<.5?.5:.5)*(1.-.45*recover);
        if(a<.004) discard;
        vec3 c=mix(vec3(.02,.022,.043),vec3(.03,.065,.095),recover)*(.3+wisp)+lamplight(at,vec3(0.,0.,1.),0.)*vec3(.24,.21,.23)*(.3+wisp);
        gl_FragColor=vec4(c,a);
        #include <colorspace_fragment>
      }`));
    mesh.position.set((arena + end) / 2, y, z);
    mesh.renderOrder = layer < 1 ? -20 : layer * 2;
    mesh.frustumCulled = false;
    return mesh;
  });
}

// A great flower of light. Each round she wins, one breaks the black ground and opens.
const blossomSpots = [arena + 3.4, arena + 9.2, arena + 15];
function blossomShape() {
  const position: number[] = [], blade: number[] = [], index: number[] = [];
  const sheet = (kind: number, angle: number, size: number, rows: number, columns: number) => {
    const base = position.length / 3;
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j <= columns; j++) {
        position.push((j / columns) * 2 - 1, i / rows, size);
        blade.push(kind, angle, (kind * 0.37 + angle * 0.159) % 1);
        if (i < rows && j < columns) {
          const a = base + i * (columns + 1) + j;
          index.push(a, a + columns + 1, a + 1, a + 1, a + columns + 1, a + columns + 2);
        }
      }
  };
  for (const [ring, count, size] of [[0, 9, 1.75], [1, 8, 1.38], [2, 6, 0.95]]) for (let i = 0; i < count; i++) sheet(ring, ((i + ring * 0.5) / count) * 2 * PI, size, 9, 6);
  for (let i = 0; i < 13; i++) sheet(3, (i / 13) * 2 * PI, 0.9, 8, 2); // Stamens.
  for (let i = 0; i < 3; i++) sheet(4, (i / 3) * 2 * PI, 1, 14, 2); // The stem is three ribbons, so it is never flat.
  for (let i = 0; i < 7; i++) sheet(5, (i / 7) * 2 * PI + 0.3, 1.5, 8, 4); // Leaves at its foot.
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("blade", new T.Float32BufferAttribute(blade, 3));
  g.setIndex(index);
  return g;
}
const blossomVertex = `
  attribute vec3 blade;
  uniform float wake, time, own_;
  varying vec3 at, n, eye;
  varying vec2 k;
  varying float kind, open;
  const float stem=3.15;
  vec3 crown(float up){ return vec3(.42*sin(up*2.2+own_*2.)*up+.1*sin(time*.6+own_*3.)*up*up,stem*up,.25*up*up); }
  vec3 shape(vec2 u){
    float ring=blade.x,a=blade.y,size=position.z;
    float grow=smoothstep(0.,.42,wake);
    if(ring>4.5){
      float w=.24*sin(3.14*pow(u.y,.7))*size*grow;
      float r=u.y*size*grow;
      vec3 p=vec3(r,1.05*sin(u.y*2.3)*grow*(.55+.3*sin(a*3.)),u.x*w);
      p.y+=.1*abs(u.x)*w;
      return vec3(p.x*cos(a)-p.z*sin(a),p.y,(p.x*sin(a)+p.z*cos(a))*.7);
    }
    if(ring>3.5){
      float up=u.y*grow;
      vec3 c=crown(up); c.y*=mix(.3,1.,grow);
      float r=mix(.16,.07,u.y)*grow,b=a+u.y*3.+u.x*1.05;
      return c+vec3(cos(b),0.,sin(b))*r;
    }
    vec3 top=crown(grow); top.y*=mix(.3,1.,grow);
    // Outer petals fall open first, the heart last, each past its rest and back again.
    float late=ring>2.5?.2:ring*.09;
    float o=clamp((wake-.36-late)/.4,0.,1.); o=1.-pow(1.-o,3.)*cos(o*5.);
    float breathe=.045*sin(time*.9+a*2.+ring);
    float splay=mix(-.05,ring>2.5?.42:1.62-.42*ring,o)+breathe;
    float len=size*grow*mix(.62,1.,o);
    float w=ring>2.5?.035*(1.+3.2*smoothstep(.82,.95,u.y)):.5*len*pow(max(0.,sin(3.14*pow(u.y*.94+.03,.72))),.8)*mix(.62,1.,o);
    // Follow the petal outwards along a curve that leans further the longer it gets.
    float lean=splay*(.42+.75*u.y)-.55*(1.-o)*(u.y-.45);
    float r=.12*grow+len*u.y*sin(lean),y=len*u.y*cos(lean)-(ring>2.5?0.:.22*o*u.y*u.y*len);
    float belly=(1.-o)*.34*sin(3.14*u.y)*grow;
    vec3 p=vec3(r+belly,y,u.x*w);
    p.x-=abs(u.x)*abs(u.x)*w*.36*mix(1.4,.6,o);
    p.y+=.05*sin(u.y*9.+a*4.+u.x*3.)*abs(u.x)*o;
    p=vec3(p.x*cos(a)-p.z*sin(a),p.y,p.x*sin(a)+p.z*cos(a));
    // Turn the open face toward the player.
    float bow=.95*o; p.yz=mat2(cos(bow),sin(bow),-sin(bow),cos(bow))*p.yz;
    return top+p;
  }
  void main(){
    kind=blade.x; open=wake; k=position.xy;
    vec3 p=shape(position.xy),du=shape(position.xy+vec2(.04,0.))-p,dv=shape(position.xy+vec2(0.,.03))-p;
    n=normalize(normalMatrix*(cross(du,dv)+vec3(0.,0.,1e-5)));
    vec4 w=modelMatrix*vec4(p,1.);
    at=w.xyz;
    vec4 view=viewMatrix*w;
    eye=normalize(-view.xyz);
    gl_Position=projectionMatrix*view;
  }`;
const blossomFragment = `
  varying vec3 at, n, eye;
  varying vec2 k;
  varying float kind, open;
  uniform float time, day;
  ${noise}
  void main(){
    vec3 m=normalize(n)*(gl_FrontFacing?1.:-1.);
    float sun=.5+.5*dot(m,normalize(vec3(-.3,.75,.6)));
    float edge=pow(1.-abs(dot(m,normalize(eye))),2.);
    vec3 c;
    if(kind>3.5){
      float vein=smoothstep(.12,.0,abs(k.x))+.5*smoothstep(.1,0.,abs(fract(k.y*6.-abs(k.x)*1.4)-.5)-.36);
      c=mix(vec3(.02,.12,.11),vec3(.1,.42,.3),sun)+vec3(.75,.95,.5)*vein*.5*(.6+.4*sin(time*1.4-k.y*6.));
      c+=vec3(.4,.9,.6)*edge*.25;
    }else if(kind>2.5) c=mix(vec3(1.,.62,.2),vec3(1.2,1.1,.75),smoothstep(.6,.95,k.y));
    else{
      float inner=kind*.5;
      vec3 deep=mix(vec3(.88,.27,.44),vec3(1.,.55,.26),inner),pale=mix(vec3(1.,.82,.86),vec3(1.,.95,.74),inner);
      float vein=vnoise(vec3(k.x*7.*(1.2-k.y*.5),k.y*1.6,kind*5.+floor(at.x)));
      float tone=clamp(.16+.62*k.y+.3*(sun-.5)+.22*(vein-.5),0.,1.);
      c=mix(deep,pale,tone);
      // The light lives in its throat and runs out along the veins.
      c+=vec3(1.,.72,.3)*exp(-k.y*3.8)*.9;
      c+=vec3(1.,.85,.55)*smoothstep(.6,.9,vein)*smoothstep(.3,1.,.5+.5*sin(k.y*5.-time*1.7))*.22;
      c+=vec3(1.,.7,.75)*edge*.3;
      c*=.72+.42*sun;
    }
    gl_FragColor=vec4(c*mix(1.,.86,day),smoothstep(0.,.05,open));
    #include <colorspace_fragment>
  }`;

export class Eclipse {
  private root = new T.Group();
  private uniforms = {
    time: { value: 0 }, gloom: { value: 0 }, recover: { value: 0 }, creep: { value: 0 }, crush: { value: 0 }, day: { value: 0 }, pull: { value: 0 },
    aspect: { value: 1 }, halo: { value: new T.Vector3() }, her: { value: new T.Vector2() }, him: { value: new T.Vector3() },
  };
  private sky: T.Mesh;
  private dark: T.Object3D[];
  private streams: Swarm;
  private flowers: { mesh: T.Mesh; wake: { value: number }; aura: T.Sprite; core: T.Sprite }[] = [];
  private pollen: Swarm;
  private lit = { a: { value: 0 }, b: { value: 0 }, c: { value: 0 } };
  private last = 0;
  private hush = 0;
  private slot = 0;
  // Where the sun stands, set by the vista each frame.
  readonly sun = new T.Vector3();
  sunSize = 18;
  constructor(scene: T.Scene) {
    const u = this.uniforms;
    this.sky = new T.Mesh(new T.PlaneGeometry(2, 2), own(u, "varying vec2 screen; void main(){ screen=uv; gl_Position=vec4(position.xy,1.,1.); }", skyShader));
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -86;
    const thicket = thickets().map((g, i) => {
      const mesh = new T.Mesh(g, own({ ...u, near: { value: i } }, thicketVertex, thicketFragment, { depthWrite: true }));
      mesh.renderOrder = i ? 20 : -22;
      mesh.frustumCulled = false;
      return mesh;
    });
    const eyes = watchers(u);
    eyes.renderOrder = -21;
    // All that burned leaves its place in long threads, winds around him once and is swallowed.
    this.streams = spare(new Swarm(260, { time: u.time, pull: u.pull, him: u.him }, `
      float life = 1.25 + 1.2 * seed.y;
      float k = fract(time / life + seed.x);
      float n = floor(time / life + seed.x);
      vec3 from = vec3(fract(seed.z * 7. + n * .618), fract(seed.y * 5. + n * .381), fract(seed.x * 9. + n * .73));
      // Most of it comes from the great tree. The rest is grass and lamps.
      bool tree = seed.z > .42;
      from = tree ? vec3(him.x - 14. + 13. * (from.x - .5), 1. + 13. * from.y, -13. + 5. * from.z) : vec3(him.x - 19. + 24. * from.x, .15 + 1.5 * from.y * from.y, -1.5 + 2.6 * from.z);
      float e = k * k * (1.6 - .6 * k);
      world = mix(from, him, e);
      float swirl = 6.28 * (seed.x + 1.3 * k), wide = 2.6 * sin(3.1416 * k) * (1. - .55 * k);
      world += vec3(cos(swirl) * wide * .7, sin(swirl) * wide, sin(swirl * .7) * wide * .5);
      size = (.09 + .2 * seed.z * seed.z) * (1.25 - .7 * k);
      fade = pull * smoothstep(0., .16, k) * smoothstep(1., .93, k);`,
      spark("mix(vec3(1., .22, .03), vec3(1., .6, .2), seed.x) * .8")));
    this.streams.renderOrder = 8;
    this.dark = [this.sky, ...thicket, eyes, ...fogs(u)];
    const shape = blossomShape();
    const waking = Object.values(this.lit);
    blossomSpots.forEach((x, i) => {
      const wake = waking[i];
      const mesh = new T.Mesh(shape, own({ ...u, wake, own_: { value: i } }, blossomVertex, blossomFragment, { side: T.DoubleSide, depthWrite: true }));
      mesh.position.set(x, -0.12, -2.3);
      mesh.rotation.set(0, [0.3, -0.1, -0.35][i], [0.07, -0.05, 0.04][i]);
      mesh.scale.setScalar([0.88, 1.14, 1][i]);
      mesh.renderOrder = -10;
      mesh.frustumCulled = false;
      const aura = spare(glow(0xffb070, 1, 0)), core = spare(glow(0xffe9b0, 1, 0));
      aura.renderOrder = -11;
      core.renderOrder = -9;
      aura.position.set(x, 3.4, -2.6);
      core.position.set(x + 0.2, 3.3, -1.4);
      this.flowers.push({ mesh, wake, aura, core });
      this.root.add(mesh, aura, core);
    });
    this.pollen = spare(new Swarm(150, { time: u.time, a: this.lit.a, b: this.lit.b, c: this.lit.c }, `
      float life = 3.6 + 3. * seed.y;
      float k = fract(time / life + seed.x);
      float which = floor(seed.z * 2.999), on = which < .5 ? a : which < 1.5 ? b : c;
      float turn = seed.y * 40. + time * .35;
      float r = .3 + 4.4 * k * (.35 + seed.x);
      world = vec3(${blossomSpots[0]} + 5.8 * which + cos(turn) * r, 3.1 + 2.6 * k * seed.y - 1.7 * k * (1. - seed.y) + .3 * sin(time + seed.x * 30.), -1.5 + sin(turn) * r * .5);
      size = .05 + .11 * seed.x;
      fade = smoothstep(.7, 1., on) * smoothstep(0., .12, k) * smoothstep(1., .5, k);`,
      spark("vec3(1., .78, .42)")));
    this.root.add(...this.dark, this.streams, this.pollen);
    // Petals of the same light burst out as each one opens.
    this.root.add(this.burst = spare(new Swarm(90, { age: this.burstAge, spot: this.burstAt }, `
      float k = clamp(age / (1.6 + 1.4 * seed.y), 0., 1.);
      float turn = seed.x * 6.283, up = seed.z * 1.7 - .3;
      world = spot + vec3(cos(turn) * cos(up), sin(up), .35 * sin(turn)) * (1.6 + 7. * seed.y) * (1. - pow(1. - k, 2.6)) - vec3(0., 1.9 * k * k, 0.);
      size = .13 + .12 * seed.z; spin = age * (3. * seed.y + 1.) + seed.x * 30.;
      fade = step(0., age) * smoothstep(0., .05, k) * smoothstep(1., .6, k);`,
      petal("vec3(1., .42, .5)", "vec3(1.1, .92, .7)"), false)));
    scene.add(this.root);
    // The night needs to know where each fragment is, whichever camera is looking.
    const size = new T.Vector2(), clip = new T.Matrix4();
    scene.onBeforeRender = (renderer, _scene, camera) => {
      renderer.getDrawingBufferSize(size);
      umbra[2] = size.x;
      umbra[3] = size.y;
      clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert().toArray(umbra, 8);
      const cam = camera as T.PerspectiveCamera, depth = cam.position.z - this.sun.z, at = u.halo.value;
      at.copy(this.sun).project(cam);
      at.set((at.x * cam.aspect) / 2, at.y / 2, this.sunSize / (2 * depth * Math.tan(T.MathUtils.degToRad(cam.fov / 2))));
      u.aspect.value = cam.aspect;
    };
  }
  private burst: Swarm;
  private burstAge = { value: -1 };
  private burstAt = { value: new T.Vector3() };
  private lamp(x: number, y: number, z: number, reach: number, color: number, strength: number) {
    if (this.slot >= lamps || strength <= 0) return;
    hue.set(color);
    put(7 + this.slot * 2, x, y, z, reach);
    put(8 + this.slot++ * 2, hue.r, hue.g, hue.b, strength);
  }
  // `head` is his face, `size` how large he is.
  update(s: Simulation, t: number, head: T.Vector3, size: number) {
    const f = s.finale, u = this.uniforms, dt = t - this.last, jump = dt < 0 || dt > 0.4;
    this.last = t;
    const day = smoothstep(s.dawn, 0.4, 4);
    const { boss } = s, arriving = boss.action === "arrive" && s.fighting && !f.act;
    u.time.value = t;
    u.gloom.value = f.gloom;
    u.day.value = day;
    u.her.value.set(s.x, s.y + 1);
    u.him.value.copy(head);
    // In the clash the night surges back over everything she has won, and gives way as she pushes.
    const won = f.act === "clash" ? smoothstep(f.push, 0.05, 1) : f.act === "cut" ? 1 - 0.45 * smoothstep(f.time, 0, 0.8) : 0;
    const crush = (u.crush.value = f.act === "clash" ? smoothstep(f.time, 0.1, 1.5) * (1 - 0.8 * won) : f.act === "cut" ? 0.4 : 0);
    // The flowers fold up and hide until the mane is off.
    const hiding = f.act === "clash" || (f.act === "cut" && f.time < beats.cut.white + 0.4);
    u.creep.value = f.gloom * (1 - 0.6 * (f.lit / 3) + crush);
    const waking = Object.values(this.lit);
    waking.forEach((w, i) => {
      const before = w.value;
      const on = f.act && f.lit > i, open = hiding ? 0.17 : 1;
      w.value = jump ? (on ? open : 0) : on && before <= open ? Math.min(open, before + dt / 2.7) : Math.max(on ? open : 0, before - dt / 1.1);
      if (!jump && on && f.act === "dark" && before < 0.42 && w.value >= 0.42) {
        this.burstAge.value = 0;
        this.burstAt.value.set(blossomSpots[i], 3.3, -1);
      }
    });
    if (this.burstAge.value >= 0) this.burstAge.value = jump || this.burstAge.value > 3.2 ? -1 : this.burstAge.value + dt;
    this.burst.visible = this.burstAge.value >= 0;
    const recover = (u.recover.value = waking.reduce((sum, w) => sum + smoothstep(w.value, 0.35, 1), 0) / 3);
    u.pull.value = f.act === "fall" ? smoothstep(f.time, 1.1, 2.2) * (1 - smoothstep(f.time, 4.6, 5.8)) : arriving ? smoothstep(boss.arrival, 0, 0.3) * (1 - smoothstep(boss.arrival, 1.5, 2.3)) * +!boss.brisk : 0;
    this.streams.visible = u.pull.value > 0;
    this.pollen.visible = waking[0].value > 0.6;
    const black = f.gloom > 0.02;
    for (const o of this.dark) o.visible = black;
    this.flowers.forEach(({ mesh, wake, aura, core }, i) => {
      mesh.visible = aura.visible = core.visible = wake.value > 0.002;
      const burn = smoothstep(wake.value, 0.4, 0.8), flare = burn + 1.4 * smoothstep(wake.value, 0.36, 0.5) * (1 - smoothstep(wake.value, 0.5, 0.95));
      const breath = 1 + 0.05 * sin(t * 1.1 + i * 2);
      aura.scale.setScalar(10.5 * breath * (0.4 + 0.6 * burn));
      aura.material.opacity = 0.42 * flare * (0.35 + 0.65 * f.gloom) * (1 - 0.6 * day);
      core.scale.setScalar(2.6 * breath);
      core.material.opacity = 0.5 * flare * (1 - 0.5 * day);
    });

    const shroud = f.act ? 0 : s.shroud;
    put(0, f.gloom, t, umbra[2], umbra[3]);
    const hush = arriving ? smoothstep(boss.arrival, boss.brisk ? 1.2 : 0, boss.brisk ? 1.8 : 0.9) * (1 - 0.85 * smoothstep(boss.arrival, entrance.name - 0.1, entrance.whole)) : 0;
    this.hush = jump ? hush : this.hush + (hush - this.hush) * (1 - Math.exp(-dt * 9));
    if (this.hush < 0.003) this.hush = 0;
    put(1, head.x, head.y, head.z, this.hush);
    put(6, shroud, s.x, s.y + 1, recover);

    this.slot = 0;
    umbra.fill(0, 28);
    if (f.gloom + shroud + this.hush <= 0) return;
    const light = f.light, flicker = 1 + 0.035 * sin(t * 7.3) + 0.025 * sin(t * 11.9);
    // On her knees there is only enough left to see her by. The spark gives it all back.
    const spark = f.act === "fall" ? smoothstep(f.time, 8.3, 9.4) : 1;
    const ember = f.act ? lerp(0.5, 0.85, spark * (1 - light)) : 0.9;
    this.lamp(s.x + 0.15 * s.face, s.y + 1.15, 1.3, lerp(3.5 + spark, 8.8 - 4.4 * crush, light), light > 0.5 ? 0xffe2ae : 0xe9dcff, lerp(ember, 1.5, light) * flicker);
    this.lamp(s.dog.x, s.dog.y + 0.8, 1.1, lerp(2.4, 5, light), light > 0.5 ? 0xffd08a : 0xf0d8ff, lerp(0.42, 0.75, light) * flicker);
    if (arriving) {
      // The powers running through him are the only light on that side of the arena.
      const k = smoothstep(boss.arrival, entrance.powers - 0.1, entrance.powers + 0.1);
      this.lamp(boss.x, 2.4, 2, 9, glare[boss.wielding], 1.1 * k);
      this.lamp(boss.x, 2.6, 2.2, 3.4, 0xb9a4ff, 0.5 * smoothstep(boss.arrival, entrance.eyes, entrance.hands) * (1 - k));
    }
    if (!f.act) return;
    if (f.orb) this.lamp(f.orb.x, f.orb.y, 0.9, f.orb.returned ? 7.5 : 4.2, f.orb.returned ? 0xffe2a0 : 0x8f7bff, f.orb.returned ? 1.6 : 0.7);
    if (f.act === "clash") {
      const { x, y } = clashPoint(s);
      this.lamp(x, y, 1.4, lerp(5, 13, won), 0xfff0d0, 0.95 + 0.5 * won + 0.3 * sin(t * 23) * sin(t * 9.1));
    }
    if (f.act === "cut") this.lamp(s.x, s.y + 1.2, 2, 14, 0xfff2d6, 1.1 * smoothstep(f.time, 0.8, 2.4));
    // His eyes lay a cold sheen on whatever stands close to him.
    const cold = f.act === "fall" ? smoothstep(f.time, 3.6, 5) : 1;
    this.lamp(head.x - size * 0.4, head.y, head.z + size + 0.8, size * 2.4, 0xa9b4ff, 0.42 * cold * f.gloom);
    waking.forEach((w, i) => this.lamp(blossomSpots[i], 3, 1.6, lerp(4, 9.4, smoothstep(w.value, 0.4, 0.95)), 0xffc98e, 1.28 * smoothstep(w.value, 0.38, 0.72)));
  }
}
const hue = new T.Color();
const glare = { Ember: 0xff7a2a, Frost: 0x6fd0ff, Volt: 0xffd24a, Dark: 0x8a55ff };
