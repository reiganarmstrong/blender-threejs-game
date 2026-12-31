import { Forms } from "./Forms";
import { grade, connectedGround, species, hitCenter, windup as warningTime, strikeTime } from "./level";
import * as T from "three";
import { bob as flowerAt, handHeight } from "./SetPieces";
import { addAt, glow, solid } from "./World";
import { Cleave } from "./Cleave";
import { Blaze } from "./Blaze";
import { Shield } from "./Shield";
import { DashWake } from "./DashWake";
import { DawnPoses } from "./DawnPoses";
import { StoryPoses } from "./StoryPoses";
import { Radiance, repaint } from "./Radiance";
import { FoeSpirit } from "./FoeMotion";
import { noise } from "./ElementNoise";
import { LeafWings, wingbeat } from "./Boons";
import { affinity, guardClosed, iceTime, palette, type Element, castTime, chargeTime, clamp, howlRadius, shotFade, type Effect, type Enemy, type Simulation } from "./Simulation";
const { sin, cos, PI, abs } = Math;
const diamond = new T.OctahedronGeometry();
const orb = new T.SphereGeometry(1, 12, 8);
const violet = 0xb270ff;
// Riddles and boons throw their own sparks.
const quiet = /^(note|discord|solve|turn|melt|boil|fade|snip|press|release|petals|regrow|wing|falter|inhale|mane|knock|growl|gift|radiance|ready|loom|sweep|stir|thorns|orb|hurl|splash|burst|blossom|parry|rescue|clash|push|gather|leap|sever|moths|plop|sniff|lick|sprout|beam|attune|arrive|eyes|assemble|wake|reveal|win|cast|sink|stain|erupt|icicle|shroud|say|toss|ferns|sneeze|yelp|tug|fold|wag|stretch|shove|hm|plant|prick|crumple|spark|stamp|pluck|warm|slide|pond|scrape|laugh|pat|yank|sail|grumble|lock|sob|peek|whole|whine|bolt|chew|skid|sigh|call|cheer)/;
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
// A six-sided crystal that closes over the girl. Each tap on a button opens the cracks.
const iceShape = new T.LatheGeometry(
  [[0, -0.12], [0.62, -0.08], [0.74, 0.5], [0.6, 1.62], [0.3, 2.14], [0, 2.42]].map(([x, y]) => new T.Vector2(x, y)),
  6,
).toNonIndexed();
iceShape.computeVertexNormals();
function iceBlock() {
  const mesh = new T.Mesh(
    iceShape,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { cracks: { value: 0 } },
      vertexShader: `
        varying vec3 n, q;
        void main() {
          q = position;
          n = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        varying vec3 n, q;
        uniform float cracks;
        ${noise}
        void main() {
          float rim = pow(1. - abs(normalize(n).z), 1.5);
          float line = 1. - smoothstep(0., .012 + .05 * cracks, abs(vnoise(q * 4.6) - .5));
          float bloom = vnoise(q * 11.);
          vec3 col = mix(vec3(.04, .3, .92), vec3(.82, 1., 1.), clamp(rim + line * cracks + bloom * .25, 0., 1.));
          gl_FragColor = vec4(col, .38 + rim * .62 + line * (.2 + .8 * cracks) + bloom * .12);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.visible = false;
  return mesh;
}
const partingTime = 0.55;
const forward = new T.Vector3(0, 0, 1);
const tiltAbout = new T.Quaternion();
const firstLight = new T.Color(0xff9c62);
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
  BoyDriftPaint: [0.15, 0.52, 0.8],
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
          float w = smoothstep(hairSpan.x, hairSpan.y, ${child.name.endsWith("DriftPaint") ? "length(position)" : "-position.y"}) * hairSpan.z;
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
    o.scale.set(1.16, 1.16 * (1 + 0.048 * sin(phase) + 0.042 * sin(2 * f.stride) - coil * 0.2), 1.16);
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
    // The torch rears back over the shell, then whips forward into the charge.
    joint(o, "Stinger").rotation.set(
      -0.1 + 0.09 * sin(phase * 1.3) - 0.5 * coil + 0.75 * kick,
      0,
      0.13 * sin(phase * 0.9) - 0.1 * sin(f.stride),
    );
  } else if (kind === 1) {
    const pump = Math.cos(phase);
    const bell = 1 - pump * 0.138 + 0.16 * coil;
    o.scale.set(bell, 1 + 0.138 * pump - 0.15 * coil, bell);
    o.rotation.z += 0.13 * sin(phase * 0.43) + 0.16 * kick * f.face;
    // Its loose crystals close in while it draws breath and fly wide on release.
    const halo = joint(o, "LivingHalo");
    halo.rotation.set(0.16 * sin(phase * 0.5), phase * 0.33 + 2.6 * coil, 0.12 * Math.cos(phase * 0.4));
    halo.scale.setScalar(1 - 0.3 * coil + 0.42 * kick);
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
    joint(o, "LivingTail").rotation.set(0.24 * sin(phase * 1.7) - 0.7 * kick, 0, 0.2 * sin(phase * 1.2) + 0.3 * f.face * kick);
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
  // How far she has settled into hanging from a vine, or into floating on the wind.
  private hanging = 0;
  private floating = 0;
  private vineAngle = 0;
  private vineSwing = 0;
  private bodyFace = 1;
  private trails: T.Object3D[] = [];
  private sit = 0;
  private dogFace = 1;
  private dogWings = new LeafWings(0.42, 0.86, 0.25);
  private flown = -99;
  private flies = false; // He was at her side when the wings opened.
  private posted = 0; // 1 while he keeps a paw stone, out in front where she never hides him
  private tired = 0; // Eases from 0 when she is well to 1 on her last heart.
  private sweat = [0, 1].map(() => solid(orb, 0xb4f0ff));
  private puffs = [0, 1].map(() => glow(0xdcecff, 0.3, 0));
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
  private spirits: (FoeSpirit | null)[];
  // When each creature on screen was last alive, so a defeated one can come apart.
  private alive = new WeakMap<Enemy, number>();
  private wake = new DashWake();
  private blaze = new Blaze();
  private ice = iceBlock();
  private cleave = new Cleave();
  private charge = glow(violet, 1);
  private bond = new T.Group();
  private trail = solid(new T.BufferGeometry(), 0xffde84);
  constructor(
    private scene: T.Scene,
    model: T.Group,
    forms: T.Group,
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
    scene.add(this.trail, this.bond, this.cleave, this.charge, this.dogWings, this.wake, this.blaze, this.ice, ...this.puffs);
    for (let i = 0; i < 20; i++) {
      const spark = solid(diamond, i % 3 ? mint : 0xffed91);
      if (i % 4 === 0) spark.add(glow(mint, 11));
      this.bond.add(spark);
    }
    this.heroine = actor("Wanderer");
    this.dog = actor("Hound");
    this.paint = repaint(this.heroine, this.dog);
    this.guide = actor("Guide");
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
    this.forms = new Forms(forms, this.dog, joint(this.heroine, "Stick"), this.trails);
    joint(this.heroine, "Head").add(...this.sweat);
    this.poses = new DawnPoses(this.heroine, this.dog);
    this.acting = new StoryPoses(scene, model, this.heroine, this.dog, this.guide);
    tint(this.guide, 0x24eaca, 0.28);
    this.guide.add(glow(mint, 2.5, 0.51));
    this.spirits = [];
    this.enemies = simulation.foes.map((f) => {
      const o = actor(species[f.kind]);
      const element = affinity[f.kind];
      this.spirits.push(element && new FoeSpirit(o, element));
      if (f.kind === 2) {
        const seed = joint(o, "Seed");
        addAt(seed, glow(0xff501a, 1.96, 0.96), 0, 0, -0.22);
        for (const side of [-1, 1]) addAt(seed, glow(0xffad32, 1.16, 0.85), side * 0.334, 0.02, -0.205);
      }
      if (f.kind === 3) {
        const shield = new Shield("leaf");
        shield.position.y = 0.46;
        shield.size.set(0.92, 0.8, 0.9);
        o.add(shield);
      } else if (f.kind === 4) {
        const shield = new Shield("storm");
        shield.size.set(1.34, 1.2, 0.95);
        o.add(shield);
      }
      addAt(o, glow(element ? palette[element] : orange, element ? 3.6 : 2.76), 0, f.kind === 1 || f.kind === 4 ? 0 : 0.56, element ? -0.5 : 0.45);
      return o;
    });
    this.wisp.scale.set(0.096, 0.142, 0.1);
    this.wisp.add(glow(mint, 16));
    scene.add(this.wisp, this.light, ...this.shadows);
    this.shadows.forEach((o) => {
      o.rotation.x = -PI / 2;
      o.scale.set(1.54, 0.73, 1);
    });
  }
  private forms: Forms;
  private radiance?: Radiance;
  private paint: ReturnType<typeof repaint>;
  private poses: DawnPoses;
  private acting: StoryPoses;
  // The dawn form grows on the pair already on stage. Call once, before the first draw.
  radiate(model: T.Group) {
    this.radiance = new Radiance(model, this.heroine, this.dog, this.paint);
    this.scene.add(this.radiance);
    return this.radiance;
  }
  /** Just over somebody's head. */
  crown(who: "girl" | "dog" | "spirit", to: T.Vector3) {
    const [of, up] = ({ girl: [this.heroine, 1.95], dog: [this.dog, 1.3], spirit: [this.guide, 0.62] } as const)[who];
    if (!of.visible) return who === "spirit" ? this.heroine.localToWorld(to.set(0.4, 1.9, 0.4)) : null;
    return of.getWorldPosition(to).setY(to.y + up * of.scale.y);
  }
  spares(): T.Object3D[] {
    return this.forms.spares();
  }
  burst(event: Effect, x: number, y: number, element: Element | null) {
    if (event === "Frost" || event === "Ember" || event === "Volt") return;
    if (
      event === "slam" ||
      event === "attack" ||
      event === "approach" ||
      event === "charge" ||
      event === "cleave" ||
      event === "land" ||
      event === "spit" ||
      event === "swoop" ||
      event === "crack" ||
      quiet.test(event)
    )
      return;
    const color = element && (event === "howl" || event === "bite") ? palette[element] :
      event === "howl"
        ? gold
        : event === "ignite"
        ? palette.Ember
        : event === "chill"
        ? palette.Frost
        : event === "zap"
        ? palette.Volt
        : event === "block"
        ? 0x98eeff
        : event === "catch" || event === "launch"
          ? 0xffc54c
          : event === "hurt" || event === "drop"
            ? orange
            : event === "bloom" || event === "heartwood" || event === "hit" || event === "break"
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
            : 1.19;
    const count =
      event === "howl" ? 40 : nearDog ? 8 : event === "save" || event === "break" ? 32 : 10;
    if (event === "howl") {
      // A bright core ring and a trailing shell race outward together, then the
      // grit flies out past the shockwave to the full hit radius.
      for (const [delay, scale, life, tint] of [
        [0, howlRadius + 0.3, 0.62, 0xfff2a8],
        [0.05, (howlRadius + 0.3) * 0.72, 0.5, element ? palette[element] : gold],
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
          event === "howl" ? (i ? 0.46 + 0.07 * (i % 7) : 0.45) : i ? 0.24 + 0.075 * (i % 7) : 0.45,
        x,
        y,
        vx: i ? cos(angle) * speed : 0,
        vy: i ? sin(angle) * speed + 1 : 0,
        size: i ? 0.043 + 0.012 * (i % 4) : size,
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
    this.radiance?.empty();
    this.sit = this.posted = this.tired = 0;
    this.acting.clear();
  }
  private breath = 0;
  private lungs = 0; // How far through a breath she is, 0 to 1. Kept as a running count, so her pace can change smoothly.
  private slump = 0;
  // Low on hearts she stoops, hangs her head, blinks slowly and pants. Every move still snaps to full strength:
  // `free` drops to 0 while a pose of its own needs her body.
  private tire(s: Simulation, t: number, dt: number, run: number, free: number) {
    this.tired += (s.weary / 2 - this.tired) * (1 - Math.exp(-dt * 3));
    // Moves shed the slump at once and it settles back slowly afterwards.
    const goal = free * (s.ground ? 1 - 0.55 * Math.min(1, run) : 0.25);
    this.slump += (goal - this.slump) * (1 - Math.exp(-dt * (goal < this.slump ? 16 : 5)));
    const hero = this.heroine,
      k = this.tired * this.slump;
    // Two breaths in the time the heart takes to beat three times. In quickly, out slowly.
    const phase = (this.lungs = (this.lungs + dt * (0.62 + 0.3 * this.tired)) % 1);
    this.breath = phase < 0.36 ? sin((PI / 2) * (phase / 0.36)) : 0.5 + 0.5 * cos((PI * (phase - 0.36)) / 0.64);
    const breath = this.breath;
    hero.rotation.x += k * (0.34 - 0.1 * breath);
    hero.scale.y *= 1 - k * (0.05 - 0.06 * breath);
    hero.scale.x *= 1 + k * 0.02 * breath;
    const head = joint(hero, "Head").rotation;
    head.x += k * (0.3 - 0.2 * breath);
    head.z += k * 0.07 * sin(t * 0.9);
    // Heavy lids, and a flush on her cheeks.
    for (const side of [-1, 1]) {
      joint(hero, "Lash" + side).scale.y *= 1 - 0.46 * this.tired;
      joint(hero, "Blush" + side).scale.setScalar(1 + 0.45 * this.tired);
    }
    // Each breath out leaves a small cloud.
    const out = clamp((phase - 0.36) / 0.6, 0, 1);
    this.puffs.forEach((puff, i) => {
      const age = clamp(out * 1.25 - i * 0.25, 0, 1);
      puff.material.opacity = 0.5 * clamp(this.tired * 2 - 0.6, 0, 1) * free * sin(PI * age);
      puff.visible = puff.material.opacity > 0.01;
      puff.position.set(s.x + this.bodyFace * (0.42 + 0.42 * age + i * 0.07), s.y + 1.24 + 0.2 * age, 0.35);
      puff.scale.setScalar(0.2 + 0.36 * age);
    });
    // Beads of sweat roll down the cheek she shows us.
    this.sweat.forEach((bead, i) => {
      const age = (t * 0.55 + i * 0.5) % 1;
      const size = clamp(this.tired * 2 - i, 0, 1) * sin(PI * age) ** 0.5;
      bead.visible = size > 0.02;
      bead.scale.set(0.026, 0.042, 0.02).multiplyScalar(size);
      bead.position.set(-Math.sign(this.bodyFace || 1) * (0.255 - i * 0.05), 0.09 - 0.26 * age * age, 0.262 + i * 0.03);
    });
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
    this.forms.update(s, t, Math.max(windup, pulse, sin(PI * clamp(s.dog.pounce / 0.48, 0, 1))));
    const infused = s.element ? palette[s.element] : 0;
    const dawn = s.finale.light;
    this.trail.material.color.setHex(infused || (dawn > 0.5 ? 0xffb072 : 0xffde84));
    this.charge.material.color.setHex(infused || violet);
    if (this.radiance?.lit) this.radiance.tip(this.forms.tip);
    this.cleave.update(s.wave, dawn);
    this.wake.update(s, t);
    this.blaze.update(s, t);
    const snap = sin(PI * clamp(s.dog.pounce / 0.48, 0, 1));
    const dogRun = clamp(abs(s.dog.speed) / 5.3, 0, 1);
    const post = !!s.dog.stay && !(casting && s.howling);
    const bound = !post && (jump || s.dog.pounce > 0 || (casting && s.howling));
    const pitch = (x: number, on = s.ground) => (on ? Math.atan(grade(connectedGround(on, x), x)) : 0);
    const hisGround = post ? s.dog.stay!.home : s.ground;
    const hero = this.heroine,
      dog = this.dog;
    blink(hero, dog, t);
    const lift = clamp(s.vy / 11, -1, 1);
    const push = s.boost > 0 ? sin(PI * (1 - s.boost / 0.46) ** 0.72) : 0;
    const settle = sin(PI * clamp(s.landing / 0.19, 0, 1));
    const gather =
      jump && s.pup && !dash && !s.caught && !s.wall ? 1 - T.MathUtils.smoothstep(abs(s.vy), 0, 6) : 0;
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
      this.bodyFace * (0.86 + run * 0.34 + windup * 0.44 + extend * 0.43 - raise * 0.24 + (infused && s.howling ? pulse * 0.42 : 0)),
      0,
      "YXZ",
    );
    hero.rotation.x += 0.16 * extend - 0.11 * raise;
    // Recoil: thrown back on her heels while a hit carries her away.
    const recoil = clamp(s.stagger / 0.34, 0, 1);
    hero.rotation.x -= 0.5 * recoil * recoil;
    const { hanging: vine, gust } = s.pieces;
    const toward = (now: number, goal: number, rate: number) => now + (goal - now) * (1 - Math.exp(-dt * rate));
    this.hanging = toward(this.hanging, vine ? 1 : 0, vine ? 20 : 9);
    this.floating = toward(this.floating, gust && !vine && !dash ? 1 : 0, gust ? 7 : 5);
    const grip = this.hanging,
      drift = this.floating * (1 - grip);
    if (vine) {
      const at = flowerAt(vine, s.time);
      this.vineAngle = at.angle;
      this.vineSwing = toward(this.vineSwing, vine.amp * vine.speed * cos(vine.speed * s.time + vine.phase), 9);
    } else this.vineSwing = toward(this.vineSwing, 0, 6);
    if (grip > 0.004 || drift > 0.004) {
      // Swing the whole body about her hands, a little behind the vine.
      const lean = grip * (this.vineAngle * 0.8 - this.vineSwing * 0.13) + drift * 0.07 * sin(t * 1.7);
      hero.rotation.x *= 1 - 0.8 * grip;
      hero.rotation.x -= drift * (0.16 + 0.05 * sin(t * 2.1));
      hero.quaternion.premultiply(tiltAbout.setFromAxisAngle(forward, lean));
      if (vine) hero.position.set(s.x + sin(lean) * handHeight * grip, s.y + handHeight * (1 - cos(lean)) * grip, 0);
      // Hanging at arm's length, her beret clears the flower.
      hero.position.y += drift * 0.07 * sin(t * 2.6) - 0.42 * grip;
    }
    joint(hero, "Head").rotation.set(
      0.055 * sin(t * 3) - lift * 0.093 + settle * 0.092 - 0.24 * grip - 0.12 * drift,
      -0.22 * s.face,
      -0.049 * sin(t * 3),
    );
    this.tire(s, t, dt, run, 1 - Math.max(windup, grip, drift, +casting, +dash, recoil));
    // Ease the hair toward its target so dashes and stops ripple through it.
    const ease = 1 - Math.exp(-dt * 7);
    this.stream += (clamp(run + (dash ? 0.8 : 0) + push * 0.4, 0, 1.4) - this.stream) * ease;
    this.rise += (Math.max(clamp(-lift, -0.35, 1) * (1 - grip), 0.62 * drift + 0.12 * drift * sin(t * 3.1)) - this.rise) * ease;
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
    if (grip > 0.004 || drift > 0.004) {
      // On a vine the legs trail the swing and tuck at the turn. On the wind they paddle softly.
      const along = this.vineSwing * Math.sign(this.bodyFace || 1);
      for (const [side, name] of [[1, "Near"], [-1, "Far"]] as const) {
        const leg = joint(hero, name + "Leg").rotation,
          boot = joint(hero, name + "Boot").rotation;
        leg.x = leg.x * (1 - grip - drift) + grip * (0.34 * along + side * 0.17 - 0.1) + drift * (0.12 + side * (0.24 + 0.16 * sin(t * 2.3)));
        boot.x = boot.x * (1 - grip - drift) + grip * (0.5 + 0.2 * abs(along) + side * 0.14) + drift * (0.5 + 0.2 * sin(t * 2.3 + side));
      }
    }
    const arm = joint(hero, "NearArm"),
      stick = joint(hero, "Stick"),
      far = joint(hero, "FarArm").rotation;
    far.x =
      -0.57 * stride +
      (jump ? 0.4 + lift * 0.49 - push * 0.42 : 0) +
      windup * 0.62 +
      extend * 0.89 -
      raise * 0.55;
    // Too tired to hold it up, she lets the free arm hang and swing with her breath.
    if (!jump) far.x += this.tired * this.slump * (0.34 + 0.1 * this.breath);
    // Both hands reach up for the flower. On the wind both arms open like wings.
    far.x = far.x * (1 - grip - drift) - 2.5 * grip - 0.25 * drift;
    far.z = 0.2 * grip + drift * (1.05 + 0.12 * sin(t * 2.6));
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
        v.copy(this.forms.tip).applyMatrix4(stick.matrixWorld);
        positions.setXYZ(2 * i, v.x, v.y, v.z);
        v.lerp(hero.position.clone().setY(s.y + 1), 0.15 * sin(f * PI));
        positions.setXYZ(2 * i + 1, v.x, v.y, v.z);
      }
      positions.needsUpdate = true;
      this.trail.visible = progress > 0.19 && progress < edge + 0.22;
      this.trail.material.opacity = (0.83 - 0.6 * dawn) * (1 - T.MathUtils.smoothstep(progress, edge, edge + 0.22));
    } else {
      stick.scale.setScalar(1);
      arm.rotation.x =
        s.wall && jump
          ? -0.72
          : casting
            ? s.howling
              ? pulse * (infused ? -0.52 : -1.22)
              : -0.95 * raise - 0.18 * extend
            : jump
              ? -0.28 * lift + 0.13 * push
              : stride * 0.19;
      stick.rotation.x =
        s.wall && jump
          ? -0.32
          : casting
            ? 0.43 + (s.howling ? pulse * (infused ? 0.16 : -0.12) : -0.68 * raise + 0.16 * extend)
            : 0.43 + sin(t * 4) * 0.06;
    }
    // The branch sags in a tired hand until there is something to swing it at.
    if (!swing && !casting && !jump) {
      const sag = this.tired * this.slump;
      arm.rotation.x += 0.2 * sag;
      stick.rotation.x += (0.5 - 0.1 * this.breath) * sag;
      // Its tip comes to rest on the moss, never under it.
      if (sag > 0.01 && s.ground)
        for (let i = 0; i < 3; i++) {
          stick.updateWorldMatrix(true, false);
          const tip = stick.localToWorld(this.forms.tip.clone());
          const under = s.floor(s.ground, tip.x) + 0.12 - tip.y;
          if (under <= 0) break;
          stick.rotation.x -= under / Math.max(0.4, this.forms.tip.length());
        }
    }
    if (!swing) {
      arm.rotation.x += grip * (-2.5 - arm.rotation.x);
      stick.rotation.x += grip * (2.5 - stick.rotation.x);
    }
    arm.rotation.z = -drift * (0.85 + 0.12 * sin(t * 2.6 + 0.6)) - 0.2 * grip;
    // Short arms stretch to reach past her hair.
    arm.scale.setScalar(1 + 0.65 * grip);
    joint(hero, "FarArm").scale.setScalar(1 + 0.65 * grip);
    stick.scale.divideScalar(1 + 0.65 * grip);
    // Left on the stone he keeps still. Only at her side does he share her jumps and blows.
    const his = post ? { lift: 0, push: 0, gather: 0, settle: 0, raise: 0, extend: 0, bark: 0, snap: 0 } : { lift, push, gather, settle, raise, extend, bark, snap };
    this.dogFace += (s.dog.face - this.dogFace) * (1 - Math.exp(-dt * 18));
    this.posted += (+post - this.posted) * (1 - Math.exp(-dt * 7));
    const passing = (1 - T.MathUtils.smoothstep(abs(s.dog.x - s.x), 0.66, 1.49)) * (1 - this.posted);
    if (s.wingAt !== this.flown) {
      this.flown = s.wingAt;
      this.flies = !post && !s.finale.hound;
    }
    const aloft = this.flies && !post ? s.time - s.wingAt : -1;
    // Under his own wings he lifts his nose and stretches out long.
    const soar = jump && aloft >= 0 && aloft < wingbeat ? sin(PI * (aloft / wingbeat) ** 0.6) : 0;
    const tuck = 0.5 + 0.5 * Math.cos(his.lift * PI);
    const rebound = sin(PI * clamp((0.46 - s.boost) / 0.46, 0, 1)) * +!post;
    const compress = 0.09 * his.settle + 0.075 * his.gather + 0.12 * his.raise + 0.047 * his.extend;
    dog.scale.set(1 + compress, 1 - compress, 1 + his.push * 0.055);
    dog.position.set(
      s.dog.x,
      s.dog.y + (bound ? 0 : 0.074 * abs(sin(t * 15)) * dogRun),
      0.39 - (0.91 - 0.36 * his.push) * passing + 0.42 * his.bark + 0.26 * this.posted,
    );
    dog.rotation.set(
      dash && !post
        ? -0.08
        : jump && !post
          ? -his.lift * 0.24 + 0.43 * his.push - 0.19 * rebound - 0.16 * soar
          : his.snap * 0.076 - pitch(s.dog.x, hisGround) * this.dogFace * (1 - his.snap),
      this.dogFace * (1.07 + dogRun * 0.33),
      0,
      "YXZ",
    );
    joint(dog, "Muzzle").rotation.set(
      s.howling && casting
        ? -0.74 * pulse
        : 0.072 * sin(4 * t) - his.bark * 0.65 + his.snap * 0.17 - his.lift * 0.086 + his.gather * 0.22,
      -this.dogFace * (0.25 - 0.21 * dogRun),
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
    joint(dog, "Jaw").rotation.x = 0.95 * bite + 0.22 * his.bark;
    wag(dog, t, s.dog.face, his.lift);
    for (const side of [-1, 1]) {
      joint(dog, "Ear" + side).rotation.x =
        -0.28 * abs(sin(15 * t)) * dogRun - 0.58 * his.snap - his.bark * 0.68 - 0.58 * his.push + his.lift * 0.24 - 0.4 * soar;
      const gallop = t * 15 + side * 0.68;
      const reach = 0.58 + 0.29 * his.snap - 0.54 * tuck + 0.44 * his.push + 0.62 * soar;
      joint(dog, "Fore" + side).rotation.x = bound
        ? -reach + side * 0.11 + 0.31 * his.lift
        : -0.73 * sin(gallop) * dogRun + his.settle * 0.14;
      joint(dog, "Hind" + side).rotation.x = bound
        ? reach + 0.38 * his.lift - 0.42 * rebound - side * 0.09
        : 0.69 * sin(gallop - 0.64) * dogRun - his.settle * 0.21;
    }
    // Told to stay, he sits up on his haunches and watches her.
    const wait = (post || (this.acting.sits(s) && s.special <= 0)) && abs(s.dog.speed) < 0.4 ? 1 : 0;
    this.sit += (wait - this.sit) * (1 - Math.exp(-dt * 9));
    if (this.sit > 0.01) {
      const k = this.sit;
      dog.rotation.x -= 0.46 * k;
      dog.position.y -= 0.05 * k;
      joint(dog, "Muzzle").rotation.x += 0.36 * k;
      for (const side of [-1, 1]) {
        joint(dog, "Fore" + side).rotation.x += 0.46 * k;
        joint(dog, "Fore" + side).scale.y = 1 + 0.42 * k;
        joint(dog, "Hind" + side).rotation.x += -1.02 * k;
        joint(dog, "Ear" + side).rotation.x -= 0.16 * k * (0.5 + 0.5 * sin(t * 2.1));
      }
    }
    this.poses.apply(s, t, dt);
    this.acting.apply(s, t, dt);
    // Rooted in his back, they tilt with him.
    const tilt = -dog.rotation.x * this.dogFace,
      ahead = this.dogFace * 0.12;
    this.dogWings.beat(aloft, dog.position.x + ahead * cos(tilt) - 0.9 * sin(tilt), dog.position.y + ahead * sin(tilt) + 0.9 * cos(tilt), dog.position.z, this.dogFace);
    this.dogWings.rotation.z = tilt;
    this.radiance?.update(s, t, dt, { stream: Math.max(this.stream, 0.35 * (1 - this.hairTrail)), rise: this.rise, trail: this.hairTrail });
    // Keep the element of the dash even if its last charge was just spent.
    const dashing = dash && s.streak && s.streak.end < 0 ? s.streak.element : null;
    this.trails.forEach((ghost, i) => {
      ghost.visible = dash && !post;
      if (!ghost.visible) return;
      ghost.position.copy(dog.position);
      ghost.position.x -= s.face * (i + 1) * 0.62;
      ghost.rotation.copy(dog.rotation);
      const veil = dawn > 0.5 ? 0xff8a5a : dashing ? palette[dashing] : mint;
      ghost.traverse((o) => {
        if (o instanceof T.Mesh && !(o instanceof T.InstancedMesh)) (o.material as T.MeshBasicMaterial).color.setHex(veil);
      });
      wag(ghost, t - (i + 1) * 0.03, s.dog.face, lift);
      for (const side of [-1, 1]) {
        joint(ghost, "Fore" + side).rotation.x = -0.95;
        joint(ghost, "Hind" + side).rotation.x = 0.94;
      }
    });
    const flashing = s.immune > 0 && !s.finale.scene && !s.won && sin(t * 29) > 0;
    const ailing = s.iced ? "Frost" : s.ailment.burnTicks ? "Ember" : s.ailment.shockAt ? "Volt" : null;
    if (dashing) tint(hero, palette[dashing], 0.34);
    else if (ailing) tint(hero, palette[ailing], 0.26 + 0.16 * sin(t * (ailing === "Volt" ? 37 : 13)));
    else tint(hero, dash ? (dawn > 0.5 ? 0xff9a6a : mint) : 0xffbfc3, dash ? 0.45 : flashing ? 0.32 : 0);
    const left = clamp((s.ailment.frozenUntil - s.time) / iceTime, 0, 1);
    this.ice.visible = s.iced;
    this.ice.position.set(s.x + 0.035 * sin(t * 61) * (1 - left), s.y, 0);
    this.ice.rotation.y = s.x;
    this.ice.material.uniforms.cracks.value = 1 - left;
    tint(dog, infused || (dawn > 0.5 ? 0xff7a50 : slash ? violet : mint), infused ? 0.04 + 0.35 * bite : dash && !post ? 0.68 - 0.5 * dawn : flashing && !post ? 0.33 : 0.126 * his.push + his.bark * 0.25);
    for (const [i, body] of [hero, dog].entries()) {
      const shade = this.shadows[i], on = i ? hisGround : s.ground;
      shade.visible = i === 0 ? !jump : !bound;
      shade.position.set(
        body.position.x,
        (on ? s.floor(on, body.position.x) : s.y) + 0.045,
        body.position.z,
      );
      shade.rotation.set(-PI / 2, 0, pitch(body.position.x, on), "ZXY");
    }
    const spirit = this.guide;
    const summon = slash ? T.MathUtils.smoothstep(pulse, 0, 0.58) : 0;
    const { ghost } = this.acting;
    // He comes out to lend a hand, or because he has something to say. Otherwise he stays in.
    spirit.visible = casting || (!!ghost && ghost.size > 0.02);
    if (casting) {
      spirit.position.set(
        s.x - s.face * (slash ? 1.33 - 0.35 * summon : 0.62),
        s.y + (slash ? 2.39 + 0.45 * summon : 2.83) + sin(t * 3) * 0.115,
        0.16,
      );
      spirit.scale.setScalar(slash ? 1.44 * summon : 2.05);
      spirit.rotation.set(0, s.face * 0.46, 0);
      this.acting.lend(t, dt, !slash);
    }
    const streaming = casting ? 0 : (ghost?.swept ?? 0);
    flowHair(spirit, t * 0.9, 0.08 + 0.12 * summon + 1.1 * streaming, 0.04 * sin(t * 1.3) + 0.35 * streaming - 0.16 * (casting ? 0 : (ghost?.droop ?? 0)));
    tint(spirit, slash ? violet : 0x24eaca, 0.28);
    const gift = this.poses.spirit;
    if (gift && gift.size > 0.01) {
      // The last light there is.
      tint(spirit, 0x24eaca, 0.55);
      // It leans down out of the dark and lets its light go.
      spirit.visible = true;
      spirit.position.set(s.x - s.face * 0.75, s.y + 2.72 - 0.16 * gift.bow + 0.07 * sin(t * 2), 0.16);
      spirit.scale.setScalar(gift.size);
      spirit.rotation.set(0.42 * gift.bow, s.face * 0.46, 0);
    }
    const tip = stick.localToWorld(this.forms.tip.clone());
    this.charge.visible = slash;
    this.charge.position.copy(tip);
    this.charge.scale.setScalar(2.9 * (raise + extend * 0.64));
    this.bond.visible = casting && !post && (s.howling || age < chargeTime + 0.07);
    if (this.bond.visible) {
      const muzzle = joint(dog, "Muzzle").localToWorld(new T.Vector3(0, 0, 0.39));
      this.bond.children.forEach((o, i) => {
        const k = (i / 20 + age * (s.howling ? 2 / castTime : 6)) % 1;
        if (o instanceof T.Mesh)
          o.material.color.setHex(i % 3 ? infused || (s.howling ? gold : violet) : 0xfffafa);
        const halo = o.children[0];
        if (halo instanceof T.Sprite) halo.material.color.setHex(infused || (s.howling ? gold : violet));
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
    const still = s.story.watching;
    if (!run && !s.fighting && !s.caught && !swing && !still) this.wisp.position.x += 0.52 + 0.38 * sin(t * 2);
    // Keep the idle light clear of the hound's face when it has braced in front.
    if (!jump && !swing && !casting && !still) {
      const separation = abs(this.wisp.position.x - dog.position.x);
      this.wisp.position.y += 0.65 * (1 - T.MathUtils.smoothstep(separation, 0.4, 1.26));
    }
    this.wisp.visible = !this.acting.bare && !infused && !s.caught && !casting && dawn < 0.05 && s.finale.gloom < 0.6;
    this.light.color.setHex(infused || (slash ? violet : mint));
    // An empty branch lights nobody's face.
    this.light.intensity = this.acting.empty ? 0 : (infused ? 4 : 2) + 7 * raise + 4 * extend;
    this.light.position.copy(slash || infused ? tip : this.wisp.position);
    this.light.position.z += 0.46;
    if (dawn > 0) {
      this.light.color.lerp(firstLight, dawn);
      this.light.intensity += 5 * dawn;
      this.light.position.z += 0.5 * dawn;
    }
    this.enemies.forEach((o, i) => {
      const f = s.foes[i];
      // It would only stand in his light.
      o.visible = f.hp > 0 && abs(f.x - s.x) < 20 && s.story.scene !== "ledge";
      if (o.visible) this.alive.set(f, s.time);
      const spirit = this.spirits[i];
      const last = this.alive.get(f);
      if (f.hp <= 0 && spirit && last !== undefined && s.time - last < partingTime) {
        o.visible = true;
        o.children.at(-1)!.visible = false;
        const shield = o.getObjectByName("Shield");
        if (shield) shield.visible = false;
        spirit.part((s.time - last) / partingTime, dt);
        return;
      }
      if (!o.visible) return;
      const tell = f.action === "tell";
      animateCreature(o, f);
      const element = affinity[f.kind];
      spirit?.update(f, s.time, dt);
      // The shield is the whole tell: up while nothing gets through, gone once it does.
      const shielded = f.kind === 3 || f.kind === 4;
      if (shielded) {
        const shield = joint(o, "Shield") as Shield;
        // Burns and lightning carried in by a dash hurt through it, so it flares for those too.
        shield.update(guardClosed(f), Math.max(f.block / 0.24, f.flash > 0 ? 0.35 : 0), t, dt);
        // The body squashes and stretches inside. The shield keeps its shape.
        shield.scale.divide(o.scale);
      }
      o.children.at(-1)!.visible = tell;
      tint(
        o,
        shielded && f.flash > 0 ? 0xfff1d6 : f.stun > 0 ? mint : element ? palette[element] : orange,
        // Elemental bodies light themselves, so a light wash keeps their markings readable.
        f.flash > 0 ? (shielded ? 0.6 : 0.94) : tell ? (element ? 0.13 : f.kind === 2 ? 0.18 : 0.16) : f.stun > 0 && !shielded ? 0.17 : 0,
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
    while (this.shots.length < s.shots.length) {
      const shot = solid(orb, 0xffec9b);
      shot.add(glow(0xff4328, 8));
      this.scene.add(shot);
      this.shots.push(shot);
    }
    this.shots.forEach((o, i) => {
      const p = s.shots[i];
      // His breakers and the guardians' crests are drawn where the rest of their magic is.
      o.visible = !!p && !p.terrain && !p.wave;
      if (p && o.visible) {
        const ice = p.element === "Frost";
        const mesh = o as ReturnType<typeof solid>;
        mesh.geometry = ice ? diamond : orb;
        mesh.material.color.setHex(ice ? 0xd9fbff : 0xffec9b);
        (o.children[0] as T.Sprite).material.color.setHex(ice ? palette.Frost : 0xff4328);
        o.position.set(p.x, p.y, 0.63);
        // Icicles fly point first and spin about their length.
        o.rotation.set(0, ice ? t * 9 : 0, ice ? Math.atan2(p.vy, p.vx) - PI / 2 : 0, "ZYX");
        if (ice) o.scale.set(0.15, 0.44, 0.15);
        else o.scale.setScalar(0.211);
        o.scale.multiplyScalar(clamp(p.life / shotFade, 0.01, 1));
        // The glow is a child, so undo the stretch.
        o.children[0].scale.set(1.7 / o.scale.x, 1.7 / o.scale.y, 1).multiplyScalar(clamp(p.life / shotFade, 0.01, 1));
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
