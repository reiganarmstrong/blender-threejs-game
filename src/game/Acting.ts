import * as T from "three";
import { dress, flowHair } from "./Cast";

const { sin, cos, abs, max, PI } = Math;
const { lerp } = T.MathUtils;
export const ease = (t: number, a = 0, b = 1) => T.MathUtils.smoothstep(t, a, b);
/** Up between a and b, and down again between c and d. */
export const swell = (t: number, a: number, b: number, c: number, d: number) => ease(t, a, b) * (1 - ease(t, c, d));

const plain = {
  lid: 0, // 1 is shut.
  big: 1,
  brow: 0, // Both up.
  sad: 0, // Inner ends up. Negative is cross.
  arch: 0, // The one eyebrow.
  smile: 0.9, // Below zero it turns down.
  wide: 1,
  open: 0,
};
export type Look = typeof plain;
const looks = {
  calm: {},
  soft: { smile: 0.8, sad: 0.35, lid: 0.1 },
  smug: { arch: 1, lid: 0.32, smile: 1.1, wide: 0.9 },
  grin: { smile: 1.7, wide: 1.25, lid: 0.18, arch: 0.6 },
  laugh: { smile: 1.5, wide: 1.2, open: 0.95, lid: 0.72, brow: 0.6 },
  sad: { sad: 1, smile: -0.8, lid: 0.32, wide: 0.75 },
  weep: { sad: 1.25, smile: -1.2, lid: 0.42, wide: 0.8, brow: 0.3 },
  meek: { sad: 0.75, smile: 0.35, wide: 0.6, big: 1.08 },
  cross: { sad: -1, smile: -0.9, lid: 0.3, wide: 0.9 },
  shout: { sad: -1.1, smile: -0.4, open: 1.5, wide: 1.1, big: 1.2 },
  shock: { brow: 1.1, big: 1.3, smile: 0.1, open: 0.55, wide: 0.55 },
  slack: { brow: 0.75, big: 1.12, smile: -0.35, open: 0.32, wide: 0.6, sad: 0.4 },
  wince: { lid: 0.9, sad: 0.7, smile: -1.3, wide: 1.2 },
  focus: { lid: 0.42, sad: -0.45, smile: -0.25, wide: 0.65 },
  proud: { lid: 0.62, brow: 0.5, smile: 1.4, wide: 0.95 },
  fond: { lid: 0.5, brow: 0.35, sad: 0.2, smile: 1.35 },
} satisfies Record<string, Partial<Look>>;
export type Mood = keyof typeof looks;
const maw = new T.SphereGeometry(1, 16, 10);

/** One face, worn by the spirit, by the body, and by both of them together. */
export class Face {
  readonly gaze = new T.Vector2();
  private now: Look = { ...plain };
  private eyes: T.Object3D[];
  private brows: { o: T.Object3D; y: number }[];
  private mouth: T.Object3D;
  private maw = new T.Mesh(maw, new T.MeshStandardMaterial({ color: 0x3a0f1a, roughness: 0.6 }));
  private at: T.Vector3[];
  constructor(root: T.Object3D, prefix: string) {
    const part = (name: string) => root.getObjectByName(prefix + name)!;
    this.eyes = [-1, 1].map((side) => part("Eye" + side));
    this.at = this.eyes.map((o) => o.position.clone());
    this.brows = [-1, 1].map((side) => ({ o: part("Brow" + side), y: part("Brow" + side).position.y }));
    this.mouth = part("Mouth");
    this.maw.position.copy(this.mouth.position).add(new T.Vector3(0, -0.012, 0.004));
    this.mouth.parent!.add(this.maw);
  }
  feel(mood: Mood, t: number, dt: number, extra?: Partial<Look>) {
    const { now } = this, goal: Look = { ...plain, ...looks[mood], ...extra };
    const k = 1 - Math.exp(-dt * 15);
    for (const key of Object.keys(now) as (keyof Look)[]) now[key] += (goal[key] - now[key]) * k;
    const blink = Math.pow(max(0, sin(t * 1.71 + 0.9)), 260);
    this.eyes.forEach((eye, i) => {
      eye.scale.set(now.big, max(0.07, now.big * (1 - max(now.lid, blink * 0.93))), 1);
      eye.position.set(this.at[i].x + this.gaze.x * 0.014, this.at[i].y + this.gaze.y * 0.012 - 0.012 * now.lid, this.at[i].z);
    });
    this.brows.forEach(({ o, y }, i) => {
      const side = i ? 1 : -1;
      o.position.y = y + 0.045 * now.brow + (i ? 0.075 * now.arch : -0.01 * now.arch) + 0.018 * abs(now.sad) * Math.sign(now.sad);
      o.rotation.z = -side * 0.42 * now.sad + (i ? 0.2 * now.arch : 0);
    });
    this.mouth.scale.set(1.3 * now.wide, 1.5 * now.smile, 1);
    this.maw.visible = now.open > 0.04;
    this.maw.scale.set(0.075 * now.wide, 0.075 * now.open, 0.03);
    // An open mouth takes over from the painted line.
    this.mouth.visible = now.open < 0.5;
  }
}

// Shoulder forward, shoulder out, elbow bend, elbow across, twist.
export type Limb = [number, number, number, number, number?];
const limbs = {
  rest: [0.04, 0.13, -0.28, 0],
  back: [0.55, 0.2, -0.3, 0],
  hip: [0.3, 0.8, -0.55, -1.55],
  fold: [-0.62, 0.02, -1.15, -1.35],
  forward: [-1.4, 0.06, -0.12, 0],
  pinch: [-1.55, 0.12, -0.75, -0.2],
  chin: [-1.0, 0.1, -1.75, -0.55],
  scalp: [-2.55, 0.3, -1.15, -0.5],
  high: [-2.75, 0.35, -0.2, 0],
  wave: [-2.35, 0.75, -0.35, 0.2],
  shove: [-1.5, 0.12, -0.05, -0.1],
  cup: [-1.05, -0.1, -0.85, -0.45],
  wide: [-0.35, 1.25, -0.25, 0.1],
  open: [-0.75, 1.15, -0.2, 0],
  hug: [-1.35, 0.45, -0.8, -1],
  fist: [-1.15, 0.2, -1.6, -0.1],
  low: [-0.62, 0.1, -0.35, -0.1],
  flat: [-1.5, 1.2, 0, 0],
} satisfies Record<string, Limb>;
export type Hold = keyof typeof limbs | Limb;
export interface Pose {
  x: number;
  y?: number;
  z?: number;
  yaw?: number;
  size?: number;
  lean?: number; // Forward, from the hips.
  tip?: number; // Sideways.
  crouch?: number;
  sit?: number; // 1 is cross-legged on the ground.
  speed?: number; // Metres a second.
  hop?: number; // One foot off the ground, 0 to 1.
  head?: [number, number, number];
  right?: Hold;
  left?: Hold;
  mood?: Mood;
  look?: Partial<Look>;
  gaze?: [number, number];
  rate?: number; // How sharply he moves into it.
  ruffle?: number;
}
const ways = ["Near", "Far"] as const; // His right arm, then his left.

/** The body, with or without anyone in it. */
export class Boy extends T.Group {
  readonly face: Face;
  readonly hair: T.Object3D;
  readonly sprout: T.Object3D;
  readonly head: T.Object3D;
  private model: T.Object3D;
  private parts = new Map<string, T.Object3D>();
  private now: Record<string, number> = {};
  private fresh = true;
  constructor(cast: T.Group) {
    super();
    this.model = dress(cast, "Boy");
    this.add(this.model);
    this.model.traverse((o) => this.parts.set(o.name, o));
    const part = (name: string) => this.parts.get(name)!;
    this.head = part("BoyHead");
    this.hair = part("BoyHair");
    this.sprout = part("BoySprout");
    this.face = new Face(this.model, "BoyHead");
    this.hair.visible = this.sprout.visible = false;
    this.visible = false;
  }
  hide() {
    this.visible = false;
    this.fresh = true;
  }
  hand(right: boolean, to = new T.Vector3()) {
    const fore = this.parts.get(right ? "BoyNearFore" : "BoyFarFore")!;
    fore.updateWorldMatrix(true, false);
    return fore.localToWorld(to.set(0, -0.25, 0.02));
  }
  /** Take up a pose, arriving a little late in every joint. */
  strike(p: Pose, t: number, dt: number) {
    const { now, parts, model } = this;
    if (!this.visible) this.fresh = true;
    this.visible = true;
    const rate = p.rate ?? 11, snap = this.fresh;
    const to = (key: string, goal: number, speed = rate) => (now[key] = snap || now[key] === undefined ? goal : lerp(now[key], goal, 1 - Math.exp(-dt * speed)));
    this.position.set(p.x, p.y ?? 0, p.z ?? 0);
    this.scale.setScalar(p.size ?? 1);
    const speed = abs(p.speed ?? 0), run = to("run", Math.min(1.25, speed / 5.3), 14);
    const stride = sin(14 * t) * run, breath = sin(t * 2.1);
    const crouch = to("crouch", p.crouch ?? 0), sit = to("sit", p.sit ?? 0, 9), hop = to("hop", p.hop ?? 0, 16);
    model.position.y = abs(stride) * 0.075 - 0.2 * crouch - 0.5 * sit;
    model.scale.y = 1 + 0.008 * breath * (1 - run);
    this.rotation.y = to("yaw", p.yaw ?? 0, 13);
    model.rotation.set(to("lean", (p.lean ?? 0) + 0.1 * run + 0.22 * crouch), 0, to("tip", p.tip ?? 0));
    const [hx, hy, hz] = p.head ?? [0, 0, 0];
    this.head.rotation.set(to("hx", hx) + 0.018 * breath, to("hy", hy), to("hz", hz));
    ways.forEach((way, i) => {
      const side = i ? 1 : -1, hold = (i ? p.left : p.right) ?? "rest", limb: Limb = typeof hold === "string" ? limbs[hold] : hold;
      const v = limb.map((value, k) => to(way + k, value!, rate * 1.15));
      const swing = -side * stride * 0.6 * (hold === "rest" ? 1 : 0.2);
      // Short arms stretch a little to reach the top of that head.
      parts.get(`Boy${way}Arm`)!.scale.setScalar(1 + 0.42 * ease(-v[0], 1.8, 2.6));
      parts.get(`Boy${way}Arm`)!.rotation.set(v[0] + swing, 0, side * v[1]);
      parts.get(`Boy${way}Fore`)!.rotation.set(v[2] - 0.3 * run, 0, side * v[3]);
      const leg = parts.get(`Boy${way}Leg`)!.rotation, boot = parts.get(`Boy${way}Boot`)!.rotation;
      const lifted = i ? hop : 0;
      leg.set(side * stride * 0.85 - 0.75 * crouch - 1.42 * sit - 0.9 * lifted - model.rotation.x * 0.6, 0, side * (0.03 + 0.62 * sit + 0.05 * crouch));
      boot.set(max(0, side * stride * 0.6) + 1.15 * crouch + 0.35 * sit + 1.5 * lifted, 0, -side * 0.9 * sit);
    });
    flowHair(this.model, t, Math.min(1, run * 0.8 + (p.ruffle ?? 0)), (p.ruffle ?? 0) * 0.3);
    this.sprout.rotation.z = 0.12 * sin(t * 2.3) - 0.35 * run;
    this.sprout.rotation.x = -0.3 * run + 0.05 * cos(t * 1.7);
    this.face.gaze.set(...(p.gaze ?? [0, 0]));
    this.face.feel(p.mood ?? "calm", t, snap ? 1 : dt, p.look);
    this.fresh = false;
  }
}
export const turnToward = (dx: number, most = 1.05) => Math.sign(dx) * most;
export const full = PI * 2;
