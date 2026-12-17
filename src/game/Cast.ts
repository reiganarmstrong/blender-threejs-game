import { grade, connectedGround, species, hitCenter, windup as warningTime, strikeTime } from "./level";
import * as T from "three";
import { addAt, glow, solid } from "./World";
import { Cleave } from "./Cleave";
import { castTime, chargeTime, clamp, howlRadius, windTime, type Effect, type Enemy, type Simulation } from "./Simulation";
const { sin, cos, PI, abs } = Math;
const diamond = new T.OctahedronGeometry();
const orb = new T.SphereGeometry(1, 12, 8);
const violet = 0xb270ff;
const ring = new T.RingGeometry(0.974, 1, 64);
const shadow = new T.PlaneGeometry(1, 1);
const shadowMaterial = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  vertexShader: `varying vec2 vUv;
  void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
  fragmentShader: `varying vec2 vUv;
  void main(){
    float alpha=0.69*(1.-smoothstep(0.11,0.5,length(vUv-0.5)));
    gl_FragColor=vec4(0.003,0.008,0.019,alpha);
    #include <colorspace_fragment>
  }`,
});
const mint = 0x6cfff2,
  gold = 0xffd23a,
  orange = 0xff643e;

function joint(o: T.Object3D, name: string) {
  const node = o.getObjectByName(name);
  if (!node) throw Error("Missing joint " + name);
  return node;
}
function tint(o: T.Object3D, color: number, intensity: number) {
  o.traverse((child) => {
    if (child instanceof T.Mesh && child.material.isMeshStandardMaterial) {
      // Hair keeps its dark mass under a glow so it still reads as dark hair.
      child.material.emissive.setHex(color).multiplyScalar(intensity * (child.name in hairSpans ? 0.3 : 1));
    }
  });
}

// Where each hair mesh starts to move freely: [rigid distance, free distance, strength].
const hairSpans: Record<string, [number, number, number]> = {
  ManePaint: [0.32, 1.08, 1],
  FringePaint: [0.34, 0.92, 0.6],
  DriftPaint: [0.15, 0.52, 0.8],
};
export function flowHair(o: T.Object3D, t: number, stream: number, rise: number, trail = 1) {
  const flow = o.userData.hair;
  flow.hairTime.value = t;
  flow.hairStream.value = stream;
  flow.hairRise.value = rise;
  flow.hairTrail.value = trail;
}
export function dress(model: T.Group, name: string) {
  const o = joint(model, name).clone();
  o.position.set(0, 0, 0);
  if (name === "Hound") joint(o, "BiteTeeth").visible = false;
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.66 });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `
      float rim=pow(1.-max(0.,dot(normalize(vViewPosition),normal)),3.);
      outgoingLight+=rim*vec3(.14,.37,.44)*smoothstep(-.5,1.,normal.y+.42*normal.x);
      #include <opaque_fragment>
    `,
    );
  };
  const flow = { hairTime: { value: 0 }, hairStream: { value: 0 }, hairRise: { value: 0 }, hairTrail: { value: 1 } };
  o.userData.hair = flow;
  o.traverse((child) => {
    if (!(child instanceof T.Mesh)) return;
    child.material = material;
    const span = hairSpans[child.name];
    if (span) {
      // Bend each lock more toward its tip: a travelling wave plus drag that
      // trails behind the run and lifts the ends during a fall.
      const hair = material.clone();
      hair.customProgramCacheKey = () => "hair-" + child.name;
      hair.onBeforeCompile = (shader, renderer) => {
        material.onBeforeCompile(shader, renderer);
        Object.assign(shader.uniforms, flow, { hairSpan: { value: new T.Vector3(...span) } });
        shader.vertexShader =
          "uniform float hairTime, hairStream, hairRise, hairTrail; uniform vec3 hairSpan;\n" +
          shader.vertexShader.replace(
            "#include <begin_vertex>",
            `
          #include <begin_vertex>
          float w = smoothstep(hairSpan.x, hairSpan.y, ${child.name === "DriftPaint" ? "length(position)" : "-position.y"}) * hairSpan.z;
          float ph = position.x * 7. + position.z * 4.;
          float wave = sin(hairTime * 2.4 - w * 5. + ph);
          // hairTrail runs from -1 to 1 after a turn: the drag starts on the
          // old side and swings round through an outward arc.
          float swing = 1. - hairTrail * hairTrail;
          transformed.x += (.022 + .04 * hairStream) * wave * w + .14 * swing * w * w;
          transformed.z += (-(.03 + .2 * hairStream + .1 * max(0., hairRise)) * w * hairTrail + .028 * cos(hairTime * 1.9 - w * 4. + ph)) * w;
          transformed.y += (.13 * hairStream + .46 * hairRise + .06 * swing + .012 * wave) * w * w;
        `,
          );
      };
      child.material = hair;
      return;
    }
    if (child.name === "SeedPaint" || child.name === "ShellPaint") {
      child.material = material.clone();
      child.material.onBeforeCompile = material.onBeforeCompile;
      return;
    }
    if (child.name === "TailPaint") {
      // At gameplay distance the nub is only a few pixels wide. Broaden the
      // sky highlight there while keeping the close-up fur the same shade.
      const nub = material.clone();
      nub.onBeforeCompile = (shader, renderer) => {
        material.onBeforeCompile(shader, renderer);
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `
          float skyLight = smoothstep(6., 13., length(vViewPosition)) * smoothstep(-.1, .8, normal.y);
          outgoingLight += vec3(.18, .32, .42) * skyLight;
          #include <opaque_fragment>
          `,
        );
      };
      child.material = nub;
      return;
    }
    // Local coordinates keep the knitted pattern on the fabric as the joints move.
    const hat = child.name === "HeadPaint";
    if (!hat && child.name !== "HoundPaint" && child.name !== "WandererPaint") return;
    const knit = material.clone();
    knit.customProgramCacheKey = () => "knit-" + child.name;
    knit.onBeforeCompile = (shader, renderer) => {
      material.onBeforeCompile(shader, renderer);
      shader.vertexShader =
        "varying vec3 localPoint;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `
        #include <begin_vertex>
        localPoint=position;
      `,
        );
      shader.fragmentShader =
        "varying vec3 localPoint;\n" +
        shader.fragmentShader.replace(
          "#include <color_fragment>",
          `
        #include <color_fragment>
        vec2 uvCloth=vec2(localPoint.x+localPoint.z,localPoint.y)*40.;
        vec2 pixel=fwidth(uvCloth);
        float visible=1.-smoothstep(.24,.65,max(pixel.x,pixel.y));
        float stitch=sin(6.283*(uvCloth.y+abs(fract(uvCloth.x)-.5)*.91));
        if(${hat ? "localPoint.y>.15" : child.name === "HoundPaint" ? "localPoint.y>.38" : "diffuseColor.b>diffuseColor.r"})
          diffuseColor.rgb*=.966+visible*(stitch*.081+cos(6.283*uvCloth.x)*.054);
      `,
        );
    };
    child.material = knit;
  });
  return o;
}
// Lift the nub on the inward stroke so the wag also reads in side view.
export function wag(dog: T.Object3D, t: number, facing: number, lift = 0) {
  const phase = t * 11 + 0.54 * sin(t * 3.4);
  const sweep = 0.88 + 0.12 * sin(t * 2.3);
  joint(dog, "Tail").rotation.set(
    0.08 + 0.32 * sweep * sin(phase - 0.45) + 0.13 * lift,
    -facing * 0.52 * sweep * sin(phase),
    0,
    "YXZ",
  );
}

export function blink(hero: T.Object3D, dog: T.Object3D, t: number) {
  for (const side of [-1, 1]) {
    joint(hero, "Lash" + side).scale.y = 1 - 0.94 * Math.pow(Math.max(0, sin(t * 1.58 + 0.35)), 280);
    joint(dog, "DogEye" + side).scale.y = 1 - 0.94 * Math.pow(Math.max(0, sin(t * 1.9 - 0.3)), 250);
  }
}

// Fold before a strike and release the stored motion down each chain of joints.
function animateCreature(o: T.Object3D, f: Enemy) {
  const { kind, phase } = f;
  const t = f.action === "tell" ? 1 - clamp(f.timer / warningTime[kind], 0, 1) : 0;
  const u = f.action === "strike" ? 1 - clamp(f.timer / strikeTime[kind], 0, 1) : 0;
  const coil =
    T.MathUtils.smoothstep(t, 0, 0.8) + (f.action === "strike" ? 1 - T.MathUtils.smoothstep(u, 0, 0.2) : 0);
  const kick = sin(PI * u);
  const stagger = clamp(f.stun * 3, 0, 1);
  const slope = Math.atan(grade(f.home, f.x));
  const y = f.y - (kind === 1 || kind === 4 ? 0 : hitCenter[kind]);
  o.position.set(f.x, y, 0);
  o.rotation.set(0, f.heading * [0.94, 0.28, 0.33, 0.67, 0.45][kind], stagger * 0.27, "ZXY");
  o.scale.set(1, 1, 1);
  if (kind === 0) {
    o.rotation.z += slope + sin(f.stride) * 0.044 - f.heading * 0.09 * kick;
    o.scale.y = 1 + 0.048 * sin(phase) + 0.042 * sin(2 * f.stride) - coil * 0.23;
    for (const side of [-1, 1])
      for (let j = 0; j < 3; j++) {
        // Each tripod has two planted feet on one side, one on the other.
        const beat = f.stride + (j + (side === 1 ? 1 : 0)) * PI;
        const lift = Math.max(0, sin(beat));
        const key = side + "_" + j;
        const swing = Math.cos(beat) * 0.59 * (1 - stagger);
        joint(o, "Coxa" + key).rotation.set(-lift * 0.24, side * swing, side * (lift * 0.44 + coil * 0.31));
        joint(o, "Shin" + key).rotation.set(
          -swing * 0.31,
          -side * swing * 0.86,
          -side * (lift * 0.61 + coil * 0.23),
        );
      }
  } else if (kind === 1) {
    const pump = Math.cos(phase);
    const bell = 1 - pump * 0.138 + 0.16 * coil;
    o.scale.set(bell, 1 + 0.138 * pump - 0.15 * coil, bell);
    o.rotation.z += 0.13 * sin(phase * 0.43) + 0.16 * kick * f.face;
    for (const side of [-1, 1])
      for (let j = 0; j < 3; j++) {
        const key = side + "_" + j;
        for (let k = 0; k < 3; k++) {
          const name = k ? "Curl" + k + "_" + key : "Tendril" + key;
          const ripple = phase - k * 0.84 + j * 0.61;
          joint(o, name).rotation.set(
            0.25 * sin(ripple + side),
            0,
            side * ((k === 0 ? 0.24 + j * 0.101 : -0.09) + sin(ripple) * 0.31 + 0.2 * coil) +
              0.18 * sin(ripple * 1.41 + side),
          );
        }
      }
  } else if (kind === 2) {
    const smooth = T.MathUtils.smoothstep;
    // The downstroke ends on the simulation's impact frame. Keep the fists
    // planted through the compression, then slowly straighten the trunk.
    const raise = smooth(t, 0, 0.68) * (1 - smooth(t, 0.79, 1));
    const plant = smooth(t, 0.83, 1) + (f.action === "strike" ? 1 - smooth(u, 0.17, 0.92) : 0);
    const deflect = sin((PI * f.block) / 0.24);
    o.scale.y = 1 + 0.018 * sin(phase) + 0.054 * raise - 0.17 * plant;
    o.rotation.set(
      0,
      f.heading * 1.085,
      slope * 0.85 + f.face * (0.101 * raise - 0.11 * plant + 0.07 * deflect - 0.17 * stagger),
      "ZXY",
    );
    const shell = joint(o, "Shell");
    shell.position.z = -0.087 * deflect;
    shell.rotation.x = -0.067 * raise + 0.074 * plant;
    const seed = joint(o, "Seed");
    // Keep the seed proud of the shoulder even at the far edge of the camera.
    seed.position.z = -0.735 - 0.055 * raise;
    seed.scale.setScalar(1.18 + 0.088 * sin(phase * 1.82) + 0.135 * raise + 0.12 * stagger);
    for (const side of [-1, 1]) {
      const fist = joint(o, "Fist" + side);
      fist.rotation.set(
        -2.63 * raise - 0.075 - 0.07 * sin(phase + side) * (1 - plant),
        0,
        side * (0.34 * raise + 0.04),
        "ZXY",
      );
      fist.position.y = 1.32 - 0.09 * plant;
    }
  } else if (kind === 3) {
    const leap = 4 * u * (1 - u);
    o.scale.set(1 + 0.18 * coil - 0.1 * leap, 1 + 0.061 * sin(phase) - 0.36 * coil + 0.15 * leap, 1);
    o.rotation.z += slope * (1 - leap) + f.face * 0.36 * sin(2 * PI * u);
    for (const side of [-1, 1]) {
      joint(o, "Haunch" + side).rotation.x = 1.29 * leap - 0.44 * coil;
      joint(o, "Reach" + side).rotation.x = -1.06 * leap + 0.22 * coil;
    }
  } else {
    const stroke = sin(phase * 4.13);
    o.rotation.z += -f.face * 0.64 * sin(2 * PI * u) + 0.096 * sin(phase);
    for (const d of [-1, 1]) {
      joint(o, "Petal" + d).rotation.set(
        0,
        d * (0.94 * stroke * (1 - 0.78 * kick) + 0.94 * coil),
        d * (0.29 * sin(phase * 4.13 - 0.83) - 0.31 * kick),
      );
    }
  }
}

export class Cast {
  private heroine: T.Object3D;
  private dog: T.Object3D;
  private guide: T.Object3D;
  private stream = 0;
  private rise = 0;
  private hairTrail = 1;
  private hairFace = 1;
  private bodyFace = 1;
  private trails: T.Object3D[] = [];
  private boss: T.Object3D;
  private gems: { gem: T.Mesh<T.OctahedronGeometry, T.MeshStandardMaterial>; halo: T.Sprite; trail: T.Mesh[] }[] = [];
  private face = { brow: 0, mouthX: 1, mouthY: 1, eye: 1 };
  private wisp = solid(orb, 0xf2ffcd);
  private light = new T.PointLight(mint, 2, 3);
  private shadows = [0, 1].map(() => new T.Mesh(shadow, shadowMaterial));
  private enemies: T.Object3D[];
  private shots: T.Object3D[] = [];
  private fx: {
    mesh: ReturnType<typeof solid>;
    time: number;
    life: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    expand: boolean;
    depth: number;
  }[] = [];
  private cleave = new Cleave();
  private charge = glow(violet, 1);
  private bond = new T.Group();
  private trail = solid(new T.BufferGeometry(), 0xffde84);
  private marker = solid(ring, orange);
  constructor(
    private scene: T.Scene,
    model: T.Group,
    simulation: Simulation,
  ) {
    function actor(name: string) {
      const o = dress(model, name);
      scene.add(o);
      return o;
    }
    const trace = this.trail.geometry;
    trace.setAttribute("position", new T.BufferAttribute(new Float32Array(13 * 6), 3));
    const triangles = [];
    for (let j = 0; j < 24; j += 2) triangles.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
    trace.setIndex(triangles);
    this.trail.material.side = T.DoubleSide;
    this.trail.material.transparent = true;
    this.trail.material.depthWrite = false;
    this.trail.material.blending = T.AdditiveBlending;
    this.trail.frustumCulled = false;
    scene.add(this.trail, this.bond, this.cleave, this.charge);
    for (let i = 0; i < 20; i++) {
      const spark = solid(diamond, i % 3 ? mint : 0xffed91);
      if (i % 4 === 0) spark.add(glow(mint, 11));
      this.bond.add(spark);
    }
    this.heroine = actor("Wanderer");
    this.dog = actor("Hound");
    this.guide = actor("Guide");
    this.boss = actor("Crownless");
    for (let i = 0; i < 3; i++) {
      const ghost = this.dog.clone();
      const material = new T.MeshBasicMaterial({
        color: mint,
        transparent: true,
        opacity: 0.24 - i * 0.066,
        blending: T.AdditiveBlending,
        depthWrite: false,
      });
      ghost.traverse((o) => {
        if (o instanceof T.Mesh) o.material = material;
      });
      this.trails.push(ghost);
      scene.add(ghost);
    }
    tint(this.guide, 0x24eaca, 0.28);
    this.guide.add(glow(mint, 2.5, 0.51));
    this.boss.scale.setScalar(3.45);
    for (const side of [-1, 1]) addAt(this.boss, glow(orange, 0.34), 0.137 * side, -0.02, 0.312);
    this.enemies = simulation.foes.map((f) => {
      const o = actor(species[f.kind]);
      if (f.kind === 2) {
        const seed = joint(o, "Seed");
        addAt(seed, glow(0xff501a, 1.96, 0.96), 0, 0, -0.22);
        for (const side of [-1, 1]) addAt(seed, glow(0xffad32, 1.16, 0.85), side * 0.334, 0.02, -0.205);
      }
      addAt(o, glow(orange, 2.76), 0, f.kind === 1 || f.kind === 4 ? 0 : 0.56, 0.45);
      const bar = solid(new T.PlaneGeometry(1, 0.068), 0xff8c67);
      addAt(o, bar, 0, [1.21, 0.81, 2.76, 1.25, 0.86][f.kind], 0.35);
      return o;
    });
    this.wisp.scale.set(0.096, 0.142, 0.1);
    this.wisp.add(glow(mint, 16));
    scene.add(this.marker, this.wisp, this.light, ...this.shadows);
    this.shadows.forEach((o) => {
      o.rotation.x = -PI / 2;
      o.scale.set(1.54, 0.73, 1);
    });
  }
  burst(event: Effect, x: number, y: number) {
    if (
      event === "slam" ||
      event === "attack" ||
      event === "approach" ||
      event === "charge" ||
      event === "cleave" ||
      event === "land" ||
      event === "spit" ||
      event === "swoop" ||
      event === "crack"
    )
      return;
    const color =
      event === "howl"
        ? gold
        : event === "block"
        ? 0x98eeff
        : event === "catch" || event === "launch"
          ? 0xffc54c
          : event === "hurt" || event === "drop"
            ? orange
            : event === "bloom" || event === "hit" || event === "break" || event === "win"
              ? 0xffcf69
              : mint;
    // Let the hound silhouette against the sparks when a hit lands beside him.
    const nearDog =
      (event === "break" || event === "hit" || event === "bite") &&
      Math.hypot(x - this.dog.position.x, y - this.dog.position.y - 0.7) < 1.35;
    const size =
      event === "block"
        ? 0.54
        : event === "bite"
          ? 0.34
          : event === "howl"
            ? howlRadius + 0.3
            : event === "win"
              ? 8
              : 1.19;
    const count =
      event === "howl" ? 40 : nearDog ? 8 : event === "win" ? 96 : event === "save" || event === "break" ? 32 : 10;
    if (event === "howl") {
      // A bright core ring and a trailing shell race outward together, then the
      // grit flies out past the shockwave to the full hit radius.
      for (const [delay, scale, life, tint] of [
        [0, howlRadius + 0.3, 0.62, 0xfff2a8],
        [0.05, (howlRadius + 0.3) * 0.72, 0.5, gold],
      ] as const) {
        const mesh = solid(ring, tint);
        mesh.material.transparent = true;
        mesh.material.depthWrite = false;
        mesh.material.side = T.DoubleSide;
        mesh.material.blending = T.AdditiveBlending;
        this.fx.push({ mesh, time: -delay, life, x, y, vx: 0, vy: 0, size: scale, expand: true, depth: 0.87 });
        this.scene.add(mesh);
      }
    }
    for (let i = 0; i <= count; i++) {
      const mesh = solid(i ? diamond : ring, color);
      mesh.material.transparent = true;
      mesh.material.depthWrite = false;
      mesh.material.side = T.DoubleSide;
      mesh.material.blending = T.AdditiveBlending;
      const angle = i * 2.4,
        speed = event === "howl" ? 6 + (i % 7) * 1.1 : 1 + (i % 7) * 0.57;
      this.fx.push({
        mesh,
        time: 0,
        life:
          (event === "howl" ? (i ? 0.46 + 0.07 * (i % 7) : 0.45) : i ? 0.24 + 0.075 * (i % 7) : 0.45) *
          (event === "win" ? 3 : 1),
        x,
        y,
        vx: i ? cos(angle) * speed : 0,
        vy: i ? sin(angle) * speed + 1 : 0,
        size: i ? (0.043 + 0.012 * (i % 4)) * (event === "win" ? 2.15 : 1) : size,
        expand: !i,
        depth: nearDog ? this.dog.position.z - 0.4 : 0.87,
      });
      this.scene.add(mesh);
    }
  }
  clear() {
    for (const f of this.fx) {
      this.scene.remove(f.mesh);
      f.mesh.material.dispose();
    }
    this.fx = [];
  }
  // Faceted amber crystals: they orbit point-out, shudder and turn toward the
  // girl while winding up, then spin along their flight with a fading trail.
  private drawShards(s: Simulation, t: number) {
    const b = s.boss,
      list = s.fighting && !s.won ? b.shards : [];
    while (this.gems.length < list.length) {
      const gem = new T.Mesh(
        diamond,
        new T.MeshStandardMaterial({ color: 0xffc057, emissive: 0xff8a1e, emissiveIntensity: 0.6, roughness: 0.25, metalness: 0.1, flatShading: true }),
      );
      const halo = glow(0xffa53a, 1.5, 0.55);
      gem.add(halo);
      const trail = [0, 1, 2, 3].map((i) => {
        const ghost = new T.Mesh(
          diamond,
          new T.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.32 - i * 0.07, blending: T.AdditiveBlending, depthWrite: false }),
        );
        this.scene.add(ghost);
        return ghost;
      });
      this.scene.add(gem);
      this.gems.push({ gem, halo, trail });
    }
    const chestY = s.y + 0.9;
    this.gems.forEach(({ gem, halo, trail }, i) => {
      const p = list[i];
      gem.visible = !!p;
      trail.forEach((g) => (g.visible = !!p && p.state === "fly"));
      if (!p) return;
      const grow = p.grow * p.grow * (3 - 2 * p.grow);
      let x = p.x,
        y = p.y,
        angle = Math.atan2(p.y - b.y, p.x - b.x) - PI / 2,
        stretch = 1,
        heat = 0.6;
      if (p.state === "wind") {
        const k = clamp(p.t / windTime, 0, 1);
        x += sin(t * 61 + i) * 0.05 * k;
        y += sin(t * 47 + i * 2) * 0.05 * k;
        const aim = Math.atan2(chestY - p.y, s.x - p.x) - PI / 2;
        angle += ((((aim - angle + PI) % (2 * PI)) + 2 * PI) % (2 * PI) - PI) * k;
        stretch = 1 + 0.3 * k;
        heat = 0.6 + 2.2 * k;
      } else if (p.state === "fly") {
        angle = Math.atan2(p.vy, p.vx) - PI / 2;
        stretch = 1.45;
        heat = 2.4;
        trail.forEach((g, j) => {
          const back = (j + 1) * 0.045;
          g.position.set(p.x - p.vx * back, p.y - p.vy * back, 0.5);
          g.rotation.set(0, 0, angle);
          g.scale.set(0.15 * (1 - j * 0.18), 0.45 * (1 - j * 0.12), 0.15);
        });
      }
      gem.position.set(x, y, 0.55);
      gem.rotation.set(0, p.state === "fly" ? t * 18 : t * 2.2 + p.slot, angle, "ZYX");
      gem.scale.set(0.2 * grow, 0.42 * grow * stretch, 0.2 * grow);
      gem.material.emissiveIntensity = heat;
      halo.material.opacity = 0.35 + 0.18 * heat;
    });
  }
  // The boss's face: a smug default, a frown when struck, a sneer as he
  // throws, a wince when a shard breaks and alarm while he is exposed.
  private emote(s: Simulation, dt: number) {
    const b = s.boss;
    const goal =
      b.hurt > 0
        ? { brow: 0.48, mouthX: 1.1, mouthY: -1.5, eye: 0.5 }
        : b.exposed > 0
          ? { brow: -0.42, mouthX: 0.75, mouthY: -1.1, eye: 1.25 }
          : b.wince > 0
            ? { brow: -0.28, mouthX: 0.9, mouthY: -0.7, eye: 0.7 }
            : b.grin > 0 || b.shards.some((p) => p.state === "wind")
              ? { brow: 0.34, mouthX: 1.45, mouthY: 1.9, eye: 0.8 }
              : { brow: 0.14, mouthX: 1, mouthY: 1, eye: 1 };
    const k = 1 - Math.exp(-dt * 18);
    const f = this.face;
    for (const key of ["brow", "mouthX", "mouthY", "eye"] as const) f[key] += (goal[key] - f[key]) * k;
    for (const side of [-1, 1]) {
      joint(this.boss, "CrownlessBrow" + side).rotation.z = side * f.brow;
      joint(this.boss, "CrownlessEye" + side).scale.y = f.eye;
    }
    joint(this.boss, "CrownlessMouth").scale.set(f.mouthX, f.mouthY, 1);
  }
  draw(s: Simulation, t: number, dt: number) {
    const run = abs(s.vx) / 5.3,
      stride = sin(14 * t) * run;
    const jump = !s.ground,
      dash = s.dash > 0;
    const swing = clamp(s.swing / (s.combo === 3 ? 0.4 : 0.27), 0, 1);
    const windup = sin(PI * swing);
    const casting = s.special > 0;
    const pulse = casting ? sin((PI * s.special) / castTime) : 0;
    const slash = casting && !s.howling;
    const age = castTime - s.special;
    const raise = slash
      ? T.MathUtils.smoothstep(age, 0, 0.15) * (1 - T.MathUtils.smoothstep(age, 0.15, chargeTime))
      : 0;
    const extend = slash
      ? T.MathUtils.smoothstep(age, 0.15, chargeTime) * (1 - T.MathUtils.smoothstep(age, 0.35, castTime))
      : 0;
    const bark = slash ? Math.sin(PI * clamp((age - 0.055) / 0.29, 0, 1)) : 0;
    this.cleave.update(s.wave);
    const snap = sin(PI * clamp(s.dog.pounce / 0.48, 0, 1));
    const dogRun = clamp(abs(s.dog.speed) / 5.3, 0, 1);
    const bound = jump || s.dog.pounce > 0 || (casting && s.howling);
    const pitch = (x: number) => (s.ground ? Math.atan(grade(connectedGround(s.ground, x), x)) : 0);
    const hero = this.heroine,
      dog = this.dog;
    blink(hero, dog, t);
    const lift = clamp(s.vy / 11, -1, 1);
    const push = s.boost > 0 ? sin(PI * (1 - s.boost / 0.46) ** 0.72) : 0;
    const settle = sin(PI * clamp(s.landing / 0.19, 0, 1));
    const gather =
      jump && s.double && !dash && !s.caught && !s.wall ? 1 - T.MathUtils.smoothstep(abs(s.vy), 0, 6) : 0;
    const crouch = 0.09 * settle + 0.07 * gather + 0.065 * raise;
    hero.scale.set(1 + crouch * 0.46, 1 - crouch + 0.026 * push, 1);
    // Turn through a three-quarter view over a few frames instead of snapping.
    this.bodyFace += (s.face - this.bodyFace) * (1 - Math.exp(-dt * 18));
    // A dash commits at once, so its lean never tips toward the camera.
    if (dash) this.bodyFace = s.face;
    const bob = jump ? 0 : abs(stride) * 0.079 + 0.014 * sin(t * 3);
    hero.position.set(s.x + s.face * windup * 0.127, s.y + bob, 0);
    hero.rotation.set(
      dash
        ? 0.49
        : jump
          ? -0.13 * lift + 0.17 * gather - 0.09 * push
          : settle * 0.16 + run * 0.091 + windup * 0.09 - pitch(s.x) * s.face * 0.27,
      this.bodyFace * (0.86 + run * 0.34 + windup * 0.44 + extend * 0.43 - raise * 0.24),
      0,
      "YXZ",
    );
    hero.rotation.x += 0.16 * extend - 0.11 * raise;
    // Recoil: thrown back on her heels while a hit carries her away.
    const recoil = clamp(s.stagger / 0.34, 0, 1);
    hero.rotation.x -= 0.5 * recoil * recoil;
    joint(hero, "Head").rotation.set(
      0.055 * sin(t * 3) - lift * 0.093 + settle * 0.092,
      -0.22 * s.face,
      -0.049 * sin(t * 3),
    );
    // Ease the hair toward its target so dashes and stops ripple through it.
    const ease = 1 - Math.exp(-dt * 7);
    this.stream += (clamp(run + (dash ? 0.8 : 0) + push * 0.4, 0, 1.4) - this.stream) * ease;
    this.rise += (clamp(-lift, -0.35, 1) - this.rise) * ease;
    // The hair's own facing lags the body's, so after the body passes
    // front-on the drag is still on the old side and swings round.
    this.hairFace += (s.face - this.hairFace) * (1 - Math.exp(-dt * 4.5));
    this.hairTrail = clamp(this.hairFace * Math.sign(this.bodyFace || s.face), -1, 1);
    flowHair(hero, t, Math.max(this.stream, 0.35 * (1 - this.hairTrail)), this.rise, this.hairTrail);
    for (const [side, name] of [
      [1, "Near"],
      [-1, "Far"],
    ] as const) {
      joint(hero, name + "Leg").rotation.x = jump
        ? side * (0.36 + 0.25 * lift + 0.17 * gather) + push * 0.27 + 0.1
        : side * stride * 0.85 - settle * 0.22;
      joint(hero, name + "Boot").rotation.x = jump
        ? 0.34 + 0.28 * lift + 0.34 * gather - 0.17 * push
        : Math.max(0, side * stride * 0.56) - pitch(s.x) * s.face * 0.73;
    }
    const arm = joint(hero, "NearArm"),
      stick = joint(hero, "Stick");
    joint(hero, "FarArm").rotation.x =
      -0.57 * stride +
      (jump ? 0.4 + lift * 0.49 - push * 0.42 : 0) +
      windup * 0.62 +
      extend * 0.89 -
      raise * 0.55;
    this.trail.visible = false;
    if (swing > 0) {
      // Sweep the real branch tip through earlier poses for a tapered trail.
      const progress = 1 - swing,
        reverse = s.combo === 2;
      const positions = this.trail.geometry.attributes.position;
      const v = new T.Vector3();
      const edge = s.combo === 3 ? 0.58 : 0.64;
      for (let i = 0; i <= 12; i++) {
        const f = i / 12;
        const k = clamp(progress - (1 - f) * 0.29, 0, 1);
        const bend = T.MathUtils.smoothstep(k, 0, 0.18);
        const cut = T.MathUtils.smoothstep(k, 0.18, edge);
        const settle = 1 - T.MathUtils.smoothstep(k, edge, 1);
        arm.rotation.x = settle * bend * (reverse ? 0.49 - 1.38 * cut : -0.96 + 1.39 * cut);
        stick.rotation.x =
          0.43 * (1 - settle * bend) + settle * bend * (reverse ? 0.75 - 1.18 * cut : -0.37 + 1.14 * cut);
        stick.scale.setScalar(1 + (s.combo === 3 ? 0.35 : 0.19) * sin(k * PI));
        stick.updateWorldMatrix(true, false);
        v.set(-0.028, 0.726, 0.874).applyMatrix4(stick.matrixWorld);
        positions.setXYZ(2 * i, v.x, v.y, v.z);
        v.lerp(hero.position.clone().setY(s.y + 1), 0.15 * sin(f * PI));
        positions.setXYZ(2 * i + 1, v.x, v.y, v.z);
      }
      positions.needsUpdate = true;
      this.trail.visible = progress > 0.19 && progress < edge + 0.22;
      this.trail.material.opacity = 0.83 * (1 - T.MathUtils.smoothstep(progress, edge, edge + 0.22));
    } else {
      stick.scale.setScalar(1);
      arm.rotation.x =
        s.wall && jump
          ? -0.72
          : casting
            ? s.howling
              ? pulse * -1.22
              : -0.95 * raise - 0.18 * extend
            : jump
              ? -0.28 * lift + 0.13 * push
              : stride * 0.19;
      stick.rotation.x =
        s.wall && jump
          ? -0.32
          : casting
            ? 0.43 + (s.howling ? pulse * -0.12 : -0.68 * raise + 0.16 * extend)
            : 0.43 + sin(t * 4) * 0.06;
    }
    const passing = 1 - T.MathUtils.smoothstep(abs(s.dog.x - s.x), 0.66, 1.49);
    const tuck = 0.5 + 0.5 * Math.cos(lift * PI);
    const rebound = sin(PI * clamp((0.46 - s.boost) / 0.46, 0, 1));
    const compress = 0.09 * settle + 0.075 * gather + 0.12 * raise + 0.047 * extend;
    dog.scale.set(1 + compress, 1 - compress, 1 + push * 0.055);
    dog.position.set(
      s.dog.x,
      s.dog.y + (bound ? 0 : 0.074 * abs(sin(t * 15)) * dogRun),
      0.39 - (0.91 - 0.36 * push) * passing + 0.42 * bark,
    );
    dog.rotation.set(
      dash
        ? -0.08
        : jump
          ? -lift * 0.24 + 0.43 * push - 0.19 * rebound
          : snap * 0.076 - pitch(s.dog.x) * s.dog.face * (1 - snap),
      s.dog.face * (1.07 + dogRun * 0.33),
      0,
      "YXZ",
    );
    joint(dog, "Muzzle").rotation.set(
      s.howling && casting
        ? -0.74 * pulse
        : 0.072 * sin(4 * t) - bark * 0.65 + snap * 0.17 - lift * 0.086 + gather * 0.22,
      -s.dog.face * (0.25 - 0.21 * dogRun),
      0,
    );
    // The hound's jaw: it gapes wide as it lunges, snaps shut on the bite, then
    // gives a couple of quick chomps before settling. It also works while barking.
    const lunge = s.dog.pounce > 0 ? 1 - s.dog.pounce / 0.48 : 0;
    const gape = clamp((lunge - 0.15) / 0.25, 0, 1);
    const wideOpen = gape * gape * (3 - 2 * gape) * (1 - clamp((lunge - 0.46) / 0.06, 0, 1));
    const chomping = lunge > 0.52 && lunge < 0.95 ? Math.max(0, sin(((lunge - 0.52) / 0.43) * 2 * PI * 1.5)) : 0;
    const bite = Math.max(wideOpen, 0.85 * chomping);
    joint(dog, "BiteTeeth").visible = bite > 0.25;
    joint(dog, "Jaw").rotation.x = 0.95 * bite + 0.22 * bark;
    wag(dog, t, s.dog.face, lift);
    for (const side of [-1, 1]) {
      joint(dog, "Ear" + side).rotation.x =
        -0.28 * abs(sin(15 * t)) * dogRun - 0.58 * snap - bark * 0.68 - 0.58 * push + lift * 0.24;
      const gallop = t * 15 + side * 0.68;
      const reach = 0.58 + 0.29 * snap - 0.54 * tuck + 0.44 * push;
      joint(dog, "Fore" + side).rotation.x = bound
        ? -reach + side * 0.11 + 0.31 * lift
        : -0.73 * sin(gallop) * dogRun + settle * 0.14;
      joint(dog, "Hind" + side).rotation.x = bound
        ? reach + 0.38 * lift - 0.42 * rebound - side * 0.09
        : 0.69 * sin(gallop - 0.64) * dogRun - settle * 0.21;
    }
    this.trails.forEach((ghost, i) => {
      ghost.visible = dash;
      if (!dash) return;
      ghost.position.copy(dog.position);
      ghost.position.x -= s.face * (i + 1) * 0.62;
      ghost.rotation.copy(dog.rotation);
      wag(ghost, t - (i + 1) * 0.03, s.dog.face, lift);
      for (const side of [-1, 1]) {
        joint(ghost, "Fore" + side).rotation.x = -0.95;
        joint(ghost, "Hind" + side).rotation.x = 0.94;
      }
    });
    const flashing = s.immune > 0 && sin(t * 29) > 0;
    tint(hero, dash ? mint : 0xffbfc3, dash ? 0.45 : flashing ? 0.32 : 0);
    tint(dog, slash ? violet : mint, dash ? 0.68 : flashing ? 0.33 : 0.126 * push + bark * 0.25);
    for (const [i, body] of [hero, dog].entries()) {
      const shade = this.shadows[i];
      shade.visible = i === 0 ? !jump : !bound;
      shade.position.set(
        body.position.x,
        (s.ground ? s.floor(s.ground, body.position.x) : s.y) + 0.045,
        body.position.z,
      );
      shade.rotation.set(-PI / 2, 0, pitch(body.position.x), "ZXY");
    }
    const spirit = this.guide;
    const summon = slash ? T.MathUtils.smoothstep(pulse, 0, 0.58) : 0;
    const guideSize = slash
      ? s.messageTime > 0
        ? 1.15 + 0.29 * summon
        : 1.44 * summon
      : casting
        ? 2.05
        : 1.15;
    spirit.visible = s.special > 0 || s.messageTime > 0;
    spirit.position.set(
      s.x - s.face * (slash ? 1.33 - 0.35 * summon : casting ? 0.62 : 1.33),
      s.y + (slash ? 2.39 + 0.45 * summon : casting ? 2.83 : 2.39) + sin(t * 3) * 0.115,
      0.16,
    );
    spirit.scale.setScalar(guideSize);
    flowHair(spirit, t * 0.9, 0.08 + 0.12 * summon, 0.04 * sin(t * 1.3));
    tint(spirit, slash ? violet : 0x24eaca, 0.28);
    spirit.rotation.y = s.face * 0.46;
    const tip = joint(hero, "Stick").localToWorld(new T.Vector3(0, 0.72, 0.87));
    this.charge.visible = slash;
    this.charge.position.copy(tip);
    this.charge.scale.setScalar(2.9 * (raise + extend * 0.64));
    this.bond.visible = casting && (s.howling || age < chargeTime + 0.07);
    if (this.bond.visible) {
      const muzzle = joint(dog, "Muzzle").localToWorld(new T.Vector3(0, 0, 0.39));
      this.bond.children.forEach((o, i) => {
        const k = (i / 20 + age * (s.howling ? 2 / castTime : 6)) % 1;
        if (o instanceof T.Mesh)
          o.material.color.setHex(s.howling ? (i % 3 ? gold : 0xfff2a8) : i % 3 ? violet : 0xffebff);
        const halo = o.children[0];
        if (halo instanceof T.Sprite) halo.material.color.setHex(s.howling ? gold : violet);
        o.position.lerpVectors(tip, muzzle, s.howling ? k : 1 - k);
        o.position.y += sin(k * PI) * (s.howling ? 1.04 : 0.58);
        o.position.z += sin(k * PI) * (slash ? 0.61 : 0.27);
        o.scale.setScalar(
          (s.howling ? 0.029 * pulse : 0.046 * Math.sin((PI * age) / (chargeTime + 0.07))) *
            (1 + sin(3 * k * PI) * 0.45),
        );
      });
    }
    this.wisp.position.copy(tip);
    this.wisp.position.y += 0.19 + 0.105 * sin(t * 4);
    if (!run && !s.fighting && !s.caught && !swing) this.wisp.position.x += 0.52 + 0.38 * sin(t * 2);
    // Keep the idle light clear of the hound's face when it has braced in front.
    if (!jump && !swing && !casting) {
      const separation = abs(this.wisp.position.x - dog.position.x);
      this.wisp.position.y += 0.65 * (1 - T.MathUtils.smoothstep(separation, 0.4, 1.26));
    }
    this.wisp.visible = !s.caught && !casting;
    this.light.color.setHex(slash ? violet : mint);
    this.light.intensity = 2 + 7 * raise + 4 * extend;
    this.light.position.copy(slash ? tip : this.wisp.position);
    this.light.position.z += 0.46;
    this.enemies.forEach((o, i) => {
      const f = s.foes[i];
      o.visible = f.hp > 0 && abs(f.x - s.x) < 20;
      if (!o.visible) return;
      const tell = f.action === "tell";
      animateCreature(o, f);
      const bar = o.children.at(-1)!;
      bar.visible = f.hp < f.max;
      bar.quaternion.copy(o.quaternion).invert();
      bar.scale.x = f.hp / f.max;
      o.children.at(-2)!.visible = tell;
      tint(
        o,
        f.stun > 0 ? mint : orange,
        f.flash > 0 ? 0.94 : tell ? (f.kind === 2 ? 0.18 : 0.4) : f.stun > 0 ? 0.17 : 0,
      );
      if (f.kind === 2) {
        tint(joint(o, "Shell"), 0x7edcff, 1.55 * (f.block / 0.24) ** 2);
        tint(
          joint(o, "Seed"),
          f.flash > 0 ? 0xffed9a : 0xff4324,
          f.flash > 0 ? 1.34 : 0.29 + 0.13 * sin(f.phase * 1.82),
        );
      }
    });
    const b = s.boss;
    this.boss.visible = s.fighting && !s.won;
    this.boss.position.set(b.x, b.y, 0);
    this.boss.rotation.y = clamp((s.x - b.x) * 0.128, -0.78, 0.78);
    const tell = b.action === "aim" || b.action === "rise" || (b.action === "hover" && b.timer < 0.5);
    const waking = b.action === "daze" && b.exposed < 0.75 && sin(t * 26) > 0;
    // A light flash keeps his frown readable when struck.
    tint(this.boss, orange, b.flash > 0 ? 0.22 : tell || waking ? 0.3 : 0.028);
    this.boss.children.slice(-2).forEach((o) => (o.visible = tell));
    this.drawShards(s, t);
    this.emote(s, dt);
    this.marker.visible = b.action === "rise";
    this.marker.position.set(b.target, 0.13, 0.3);
    this.marker.scale.set(1.73, 0.23, 1);
    while (this.shots.length < s.shots.length) {
      const shot = solid(orb, 0xffec9b);
      shot.add(glow(0xff4328, 8));
      this.scene.add(shot);
      this.shots.push(shot);
    }
    this.shots.forEach((o, i) => {
      const p = s.shots[i];
      o.visible = !!p && !p.terrain;
      if (p && !p.terrain) {
        o.position.set(p.x, p.y, 0.63);
        o.scale.set(0.211, p.wave ? 0.427 : 0.211, 0.211);
      }
    });
    this.fx = this.fx.filter((f) => {
      f.time += dt;
      // Delayed rings wait off-stage until their moment comes.
      if (f.time < 0) {
        f.mesh.visible = false;
        return true;
      }
      f.mesh.visible = true;
      const k = f.time / f.life;
      if (k >= 1) {
        this.scene.remove(f.mesh);
        f.mesh.material.dispose();
        return false;
      }
      f.mesh.scale.setScalar(f.size * (f.expand ? Math.sqrt(k) : 1 - k));
      if (!f.expand) {
        f.mesh.scale.y *= 1.9;
        f.mesh.rotation.z = Math.atan2(f.vy, f.vx) - PI / 2;
      }
      f.mesh.position.set(f.x + f.vx * f.time, f.y + f.vy * f.time, f.depth);
      f.mesh.material.opacity = 1 - k;
      return true;
    });
  }
}
