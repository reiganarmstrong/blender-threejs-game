import * as T from "three";
import { dress, wag } from "./Cast";
import { ease, Face, swell, type Look, type Mood } from "./Acting";
import { pond, Ribbon } from "./Props";
import { scripts } from "./Script";
import { clamp, type Simulation } from "./Simulation";

const { sin, cos, abs, max, min, PI, sign } = Math;
const mix = T.MathUtils.lerp;
const grain = new T.Vector3(0, 0.64, 0.768); // Which way the stick runs in its own space.
const across = new T.Vector3();
const spin = new T.Quaternion();
const spot = new T.Vector3();

export interface Ghost {
  x: number;
  y: number;
  z?: number;
  size: number;
  yaw: number;
  pitch?: number;
  roll?: number;
  mood?: Mood;
  look?: Partial<Look>;
  gaze?: [number, number];
  droop?: number; // How far his hair hangs.
  swept?: number; // How far it streams out behind him.
  quick?: boolean; rate?: number; // Goes straight there.
}
type Where = "none" | "stick" | "wood" | "palms" | "mouth" | "air";

// How the pair and the spirit act while the story is being told. Every pose is a weight over the
// everyday motion, so it can start in the middle of a stride and let go without a jolt.
export class StoryPoses {
  /** Where the spirit wants to be, or null while he keeps to the stick. */
  ghost: Ghost | null = null;
  /** Nobody is in the stick. */
  bare = false;
  /** It is only a branch. */
  empty = false;
  readonly wood: { hand: T.Object3D; mouth: T.Object3D; free: T.Object3D; lit: T.Object3D };
  readonly ribbon = new Ribbon();
  private joints = new Map<string, T.Object3D>();
  private face: Face;
  private now = { x: 0, y: 0, z: 0, size: 0, yaw: 0, pitch: 0, roll: 0 };
  private weights: Record<string, number> = {};
  private kept = new Map<T.Object3D, { turn: T.Quaternion; place: T.Vector3 }>();
  private grip = 0;
  private tear = new T.Mesh(new T.SphereGeometry(1, 10, 8), new T.MeshStandardMaterial({ color: 0xbff4ff, emissive: 0x4fc4e8, roughness: 0.15 }));
  private leaf = new T.Mesh(new T.OctahedronGeometry(1).scale(0.07, 0.13, 0.012), new T.MeshStandardMaterial({ color: 0x1c1210, emissive: 0x5a1a06, roughness: 0.9 }));
  private last: Simulation | null = null;
  private dt = 0;
  private t = 0;
  constructor(
    scene: T.Scene,
    model: T.Group,
    private hero: T.Object3D,
    private dog: T.Object3D,
    private spirit: T.Object3D,
  ) {
    for (const root of [hero, dog]) root.traverse((o) => this.joints.set(o.name, o));
    this.face = new Face(spirit, "Guide");
    const branch = () => dress(model, "Branch");
    this.wood = { hand: branch(), mouth: branch(), free: branch(), lit: dress(model, "Stick") };
    this.at("NearArm").add(this.wood.hand);
    // Crosswise between his teeth.
    this.wood.mouth.position.set(-0.1, -0.13, 0.36);
    this.wood.mouth.quaternion.setFromUnitVectors(grain, across.set(1, 0.05, -0.08).normalize());
    this.wood.mouth.scale.setScalar(0.84);
    this.at("Muzzle").add(this.wood.mouth);
    this.tear.scale.set(0.022, 0.034, 0.016);
    spirit.add(this.tear);
    this.at("FarArm").add(this.leaf);
    this.leaf.position.set(0, -0.42, 0.08);
    scene.add(this.wood.free, this.wood.lit, this.ribbon);
    for (const o of [...Object.values(this.wood), this.tear, this.leaf]) o.visible = false;
  }
  clear() {
    this.weights = {};
    this.grip = 0;
    this.ghost = null;
    this.now.size = 0;
    this.last = null;
  }
  /** The look on his face while he lends her his strength. */
  lend(t: number, dt: number, howling: boolean) {
    this.tear.visible = false;
    this.face.gaze.set(0.3, 0);
    this.face.feel(howling ? "shout" : "focus", t, dt);
  }
  private at(name: string) {
    return this.joints.get(name)!;
  }
  private turn(name: string, w: number, x: number, y?: number, z?: number) {
    if (w < 0.002) return;
    const r = this.at(name).rotation;
    r.x = mix(r.x, x, w);
    if (y !== undefined) r.y = mix(r.y, y, w);
    if (z !== undefined) r.z = mix(r.z, z, w);
  }
  // Weights that follow play rather than a clock.
  private settle(key: string, goal: number, rate = 9) {
    const was = this.weights[key] ?? 0;
    return (this.weights[key] = was + (goal - was) * (1 - Math.exp(-this.dt * rate)));
  }
  private near(w: number, x: number, out = 0) {
    this.turn("NearArm", w, x, undefined, -out);
  }
  private far(w: number, x: number, out = 0) {
    this.turn("FarArm", w, x, undefined, out);
  }
  private head(w: number, x: number, y = 0, z = 0) {
    this.turn("Head", w, x, y, z);
  }
  private shut(w: number) {
    for (const side of [-1, 1]) this.at("Lash" + side).scale.y *= 1 - 0.92 * clamp(w, 0, 1);
  }
  // Down onto both knees, so she is level with him.
  private kneel(w: number, lean = 0.08) {
    if (w < 0.002) return;
    const { hero } = this;
    hero.position.y -= 0.247 * w;
    hero.rotation.x = mix(hero.rotation.x, lean, w);
    for (const way of ["Near", "Far"]) {
      this.turn(way + "Leg", w, -0.3 - lean);
      this.turn(way + "Boot", w, 1.62);
    }
  }
  /** He sits for this. */
  sits(s: Simulation) {
    const { story } = s;
    if (story.scene === "confront") return story.since("confront", "you") > 0;
    return story.since("fetch", "sit") > 0 || story.since("fetch", "offer") > 1 || (story.within("thanks", "breath") && story.time > 0.5) || story.within("reunion", "embrace", "back") || (story.playing("paw") && abs(s.vx) < 0.5);
  }
  // The same half circle in the moss, every time he wants that stick.
  private sweep(w: number, quick = 1) {
    const { t } = this;
    this.turn("Tail", w, 0.5 + 0.06 * abs(sin(t * 5 * quick)), 0.95 * sin(t * 5 * quick), 0);
  }
  private chatter(who: string, s: Simulation) {
    const beat = s.story.beat;
    if (beat?.say?.[0] !== who) return 0;
    const now = s.story.reel?.time ?? s.story.clock;
    // A line's worth of small nods, dying away while it is read.
    return swell(now, beat.at, beat.at + 0.12, beat.at + min(1.7, (beat.end - beat.at) * 0.7), beat.end);
  }
  apply(s: Simulation, t: number, dt: number) {
    const { story } = s;
    if (this.last !== s) this.clear();
    this.last = s;
    this.dt = dt || 1;
    this.t = t;
    this.ghost = null;
    this.tear.visible = this.leaf.visible = false;
    this.hero.rotation.z = 0;
    let where: Where = "stick";
    const since = (beat: string) => (story.reel ? story.reel.time - (scripts[story.reel.act].at as Record<string, number>)[beat] : -1);
    const act = story.reel?.act ?? story.aside;
    this.ribbon.visible = false;
    if (act === "fetch") where = this.fetch(s, t, since);
    else if (act === "thanks") this.thanks(s, t, since);
    else if (act === "confront") this.confront(s, t, since);
    else if (act === "mane") this.weep(s, since);
    else if (act === "reunion") where = this.reunion(s, t, since);
    else if (act === "credits") where = this.credits(s, t);
    else if (s.won) {
      this.settled(s, t);
      where = "mouth";
    }
    this.asides(s, t);
    // She talks with her whole head, and a little with her hand.
    const talk = this.settle("talk", s.special > 0 || s.swing > 0 ? 0 : this.chatter("Girl", s), 14);
    this.at("Head").rotation.x += 0.055 * sin(t * 11) * talk;
    this.at("Head").rotation.z += 0.05 * sin(t * 4.3) * talk;
    this.at("FarArm").rotation.x += (-0.28 + 0.1 * sin(t * 6)) * talk;

    this.release(!!story.scene, s.won ? 1 : dt);
    this.empty = where !== "stick";
    this.bare = where !== "stick" || (!!this.ghost && s.special <= 0);
    const { hand, mouth, free, lit } = this.wood, stick = this.at("Stick");
    stick.visible = where === "stick";
    hand.visible = where === "wood";
    mouth.visible = where === "mouth";
    free.visible = where === "air" || (where === "palms" && !lit.visible);
    if (where !== "palms") lit.visible = false;
    if (hand.visible) {
      hand.position.copy(stick.position);
      hand.quaternion.copy(stick.quaternion);
      hand.scale.copy(stick.scale);
    }
    this.follow(s, t, dt);
  }
  // A scene lets go of her gently: whatever they were doing melts into standing there.
  private release(held: boolean, dt: number) {
    if (held) this.grip = 1;
    else if (this.grip <= 0) return;
    else this.grip -= dt / 0.35;
    const w = ease(this.grip);
    for (const o of this.joints.values()) {
      const kept = this.kept.get(o);
      if (!held && kept) {
        o.quaternion.slerp(kept.turn, w);
        if (o !== this.hero && o !== this.dog) o.position.lerp(kept.place, w);
      } else if (kept) {
        kept.turn.copy(o.quaternion);
        kept.place.copy(o.position);
      } else if (held) this.kept.set(o, { turn: o.quaternion.clone(), place: o.position.clone() });
    }
  }
  // Ease the spirit to wherever he is wanted.
  private follow(s: Simulation, t: number, dt: number) {
    const { now, spirit, ghost } = this;
    if (!ghost) {
      now.size = 0;
      return;
    }
    const fresh = now.size === 0;
    const k = fresh || ghost.quick ? 1 : 1 - Math.exp(-dt * (ghost.rate ?? 7));
    now.x += (ghost.x - now.x) * k;
    now.y += (ghost.y - now.y) * k;
    now.z += ((ghost.z ?? 0.16) - now.z) * k;
    now.size = max(0.001, now.size + (ghost.size - now.size) * (fresh ? 1 : k));
    now.yaw += (ghost.yaw - now.yaw) * (fresh ? 1 : 1 - Math.exp(-dt * 9));
    const talk = this.chatter("Spirit", s);
    now.pitch += ((ghost.pitch ?? 0) + 0.09 * sin(t * 10) * talk - now.pitch) * (fresh ? 1 : 1 - Math.exp(-dt * 12));
    now.roll += ((ghost.roll ?? 0) + 0.06 * sin(t * 4.1) * talk - now.roll) * (fresh ? 1 : 1 - Math.exp(-dt * 12));
    this.face.gaze.set(...(ghost.gaze ?? [0, 0]));
    this.face.feel(ghost.mood ?? "calm", t, fresh ? 1 : dt, ghost.look);
    spirit.position.set(now.x, now.y + 0.045 * sin(t * 2.6), now.z);
    spirit.scale.setScalar(now.size);
    spirit.rotation.set(now.pitch, now.yaw, now.roll);
  }

  private fetch(s: Simulation, t: number, at: (beat: string) => number): Where {
    const now = s.story.time, { hero, dog } = this;
    // Wind up and throw.
    const wind = swell(now, 0, 0.26, 0.3, 0.44), fling = swell(now, 0.3, 0.42, 0.62, 1.1);
    this.near(wind, -3.15, 0.1);
    this.near(fling, -1.15, 0);
    hero.rotation.x += -0.16 * wind + 0.2 * fling;
    this.far(wind, -0.9, 0.3);
    // His whole back end waits for it.
    const bow = swell(now, 0, 0.1, 0.68, 0.82);
    dog.rotation.x += 0.24 * bow;
    dog.rotation.y += 0.07 * sin(t * 21) * bow;
    // Hand out, certain of what comes next.
    const hand = swell(at("plunge"), 0.35, 0.8, 1.9 + 0.7, 3.3), start = at("yelp") > 0 ? Math.exp(-at("yelp") * 5) : 0;
    this.near(hand, -1.05 - 0.05 * sin(t * 5), 0.05);
    this.head(hand, -0.04, -0.3, 0.13 * sin(t * 1.4));
    hero.rotation.x -= 0.18 * start;
    this.near(start, -0.4, 0.7);
    this.far(start, -0.4, 0.7);
    const lean = swell(at("what"), 0, 0.35, 1.6, 2.6);
    hero.rotation.x += 0.2 * lean;
    this.head(lean, -0.12, -0.2, 0.16);
    // Out he comes, pleased with himself.
    const proud = swell(at("trot"), -0.5, 0, 2.6, 3.4);
    this.at("Muzzle").rotation.x -= 0.34 * proud;
    this.at("Jaw").rotation.x = max(this.at("Jaw").rotation.x, 0.2 * proud * (0.7 + 0.3 * sin(t * 13)));
    // The knot in the sweater.
    const free = swell(at("untangle"), -0.25, 0.2, 1, 1.35);
    this.kneel(free * 0.75, 0.32);
    this.near(free, -1.12 + 0.12 * sin(t * 13), 0.02);
    this.far(free, -1.18 + 0.12 * sin(t * 13 + 2), 0.02);
    this.head(free, 0.22, 0, 0);
    // Behind him. Under him.
    const behind = swell(at("search"), 0, 0.35, 0.65, 0.95), under = swell(at("search"), 0.75, 1.15, 1.45, 1.9);
    this.head(behind, -0.12, -0.2, -0.34);
    hero.rotation.z -= 0.12 * behind;
    hero.position.y += 0.05 * behind;
    this.head(under, 0.34, -0.2, 0.42);
    hero.rotation.x += 0.42 * under;
    hero.rotation.z += 0.08 * under;
    const far = swell(at("tree"), 0.3, 0.9, 3.8, 4.7);
    this.head(far, -0.16, 0.25, 0);
    const below = swell(at("below"), 0, 0.35, 0.8, 1.2);
    this.head(below, 0.3, -0.15, 0.1);
    const shrug = swell(at("long"), 0.05, 0.3, 0.9, 1.4);
    this.near(shrug, -0.5, 0.55);
    this.far(shrug, -0.5, 0.55);
    // Shoulder first through the ferns.
    const push = swell(at("ferns"), 0.45, 0.75, 1.3, 1.6);
    this.near(push, -1.35 + 0.4 * sin(t * 9), 0.3);
    this.far(push, -1.35 - 0.4 * sin(t * 9), 0.3);
    hero.rotation.x += 0.2 * push;
    const pick = swell(at("ferns"), 1.45, 1.75, 1.85, 2.3);
    this.kneel(pick, 0.5);
    this.near(pick, -0.9, 0);

    // Held out on both palms.
    const offer = swell(at("help"), 0.1, 0.6, 60, 61) * (1 - ease(at("hush"), 0.1, 0.7));
    const folding = at("fold");
    this.near(offer, -1.12, -0.12);
    this.far(offer, -1.12, -0.12);
    const watch = swell(at("fold"), 0, 0.4, 3.2, 3.8);
    this.head(watch * 0.8, 0.2, 0, 0.05);
    if (at("hush") > 0) {
      const close = swell(at("hush"), 0.1, 0.6, 1.3, 2.2);
      this.far(close, -0.95, -0.35);
    }
    // Up, out of reach. The other hand finds the soft place under his chin.
    const lift = ease(at("sit"), 0.1, 0.6);
    if (lift > 0) {
      this.near(lift, -2.2, 0.75);
      this.turn("Stick", lift, 1.5);
      this.far(lift, -1.02 + 0.13 * sin(t * 12), -0.06);
      hero.rotation.x = mix(hero.rotation.x, 0.24, lift);
      this.head(lift, 0.1, 0, 0.12);
    }
    this.beg(s, max(ease(at("offer"), 1.4, 2.4) * 0.75, ease(at("sit"), -0.2, 0.3)), 0.32);

    // The spirit: dragged in, set free, and on his dignity ever since.
    const lead = at("trot") > -0.55;
    if (lead && folding < 2.2) {
      const dragged = 1 - ease(at("untangle"), 0.7, 1.2), jerk = (1 - ease(at("stop"), 0, 0.5)) * dragged;
      const tug = dog.position.x + 1.35 + 0.16 * sin(t * 17) * jerk;
      const g: Ghost = { x: mix(2.45, tug, dragged), y: s.floor(s.ground!, 2) + 1.62 + 0.12 * sin(t * 23) * jerk + 0.2 * dragged, size: 1.13 * ease(at("trot"), -0.55, -0.25), yaw: -0.72, swept: jerk, quick: dragged > 0.98, mood: "wince" };
      if (jerk > 0.3) Object.assign(g, { roll: 0.35 * sin(t * 15), mood: "shock", pitch: -0.2 });
      else if (dragged > 0.5) g.mood = "cross";
      if (at("untangle") > 0.95) {
        // A lock out of place is an emergency.
        const smooth = swell(at("untangle"), 0.95, 1.1, 1.6, 2);
        g.roll = -0.3 * smooth * sin((at("untangle") - 0.95) * 6);
        g.mood = "calm";
      }
      if (at("search") > 0.2) g.mood = "smug";
      if (behind > 0.3) g.gaze = [1, 0];
      if (under > 0.3) Object.assign(g, { gaze: [0, -1], mood: "shock" });
      if (at("rest") > 1) g.mood = "sad";
      if (at("why") > 0.4) g.look = { arch: 1 };
      if (at("creative") > 0) Object.assign(g, { mood: "smug", yaw: -0.62 });
      if (at("tree") > 0 && at("below") < 0) Object.assign(g, { yaw: 0.9, mood: "sad", pitch: -0.12, look: { arch: 0.6 } });
      if (at("below") > 0) Object.assign(g, { yaw: -0.72, mood: "slack", gaze: [0, -0.6] });
      if (at("yes") > 0) g.mood = "sad";
      if (at("ferns") > 0) {
        // Up out of her way, then after her.
        g.y += 1.05 * swell(at("ferns"), 0, 0.3, 0.75, 1.5);
        g.yaw = mix(-0.72, 0.75, ease(at("ferns"), 0.2, 0.7));
        g.x = mix(2.45, 3.05, ease(at("ferns"), 1, 1.8));
        g.mood = at("help") > 0.5 ? "soft" : "shock";
      }
      if (at("offer") > 0) Object.assign(g, { x: 3.1, y: g.y - 0.12, yaw: 0.75, mood: at("offer") > 2.6 ? "fond" : "meek", gaze: [0.5, -0.5] });
      if (folding > 0) {
        const into = ease(folding, 0.55, 1.5);
        Object.assign(g, { mood: "fond", x: mix(3.1, 4.05, into), y: mix(g.y, this.palm().y + 0.1, into), z: 0.4, size: 1.13 * (1 - ease(folding, 0.7, 1.55)), roll: 0.3 * into });
      }
      this.ghost = g;
    }
    const { free: wood, lit } = this.wood;
    // Follow the grain, tip to tip.
    if (folding > 0.5 && at("hush") < 0.9) {
      const palm = this.palm();
      this.ribbon.fold(this.now.x || 3.1, s.y + 1.5, palm, folding - 0.55, t);
    }
    if (now < 1.5 && now > 0.42) {
      // Away it goes, end over end, with one skip off a root.
      const u = (now - 0.42) / 0.62, hop = (now - 1.04) / 0.4;
      const y = hop > 0 ? mix(-0.45, -0.75, hop) + 2.2 * hop * (1 - hop) : mix(2, -0.45, u * u) + 1.1 * u * (1 - u);
      wood.position.set(hop > 0 ? mix(4.7, 6.1, hop) : mix(0.75, 4.7, u), y, 0.35);
      wood.rotation.set(0, 0.5, -now * 15);
      wood.scale.setScalar(1);
      wood.visible = hop < 1;
      return hop < 1 ? "air" : "none";
    }
    if (now < 0.42) return "wood";
    if (at("help") < -0.1) return "none";
    if (at("hush") > 0.75) return "stick";
    const palm = this.palm(), rise = ease(at("help"), -0.1, 0.5);
    for (const o of [wood, lit]) {
      o.position.set(mix(this.hero.position.x - 0.1, palm.x, rise), mix(s.y + 0.3, palm.y, rise), palm.z);
      o.quaternion.setFromUnitVectors(grain, across.set(-0.5, 0.06 + 0.02 * sin(t * 2), 0.86).normalize());
      o.position.addScaledVector(across, -0.35);
      o.scale.setScalar(1);
    }
    lit.visible = folding > 1.35;
    const take = ease(at("hush"), 0.1, 0.75);
    if (take > 0) {
      // Into her hand, where it stays.
      const stick = this.at("Stick");
      stick.updateWorldMatrix(true, false);
      lit.position.lerp(stick.getWorldPosition(spot), take);
      lit.quaternion.slerp(stick.getWorldQuaternion(spin), take);
    }
    return "palms";
  }
  // Between her two hands.
  private palm() {
    const { hero } = this;
    hero.updateWorldMatrix(true, true);
    const a = this.at("NearArm").localToWorld(new T.Vector3(0, -0.4, 0.06)), b = this.at("FarArm").localToWorld(new T.Vector3(0, -0.4, 0.06));
    return a.lerp(b, 0.5);
  }
  // Eyes on the stick. Everything else about him is on its best behaviour.
  private beg(s: Simulation, w: number, high = 0.2) {
    if (w < 0.002) return;
    this.sweep(w, 1 + 0.6 * high);
    this.turn("Muzzle", w, -0.28 - high + 0.02 * sin(this.t * 7), -s.dog.face * 0.1);
    for (const side of [-1, 1]) this.at("Ear" + side).rotation.x -= 0.3 * w;
  }

  private thanks(s: Simulation, t: number, at: (beat: string) => number) {
    const { hero, dog } = this, now = s.story.time;
    const down = ease(now, 0.15, 0.7) * (1 - ease(at("smile"), 0.95, 1.35));
    const puff = 1 - ease(at("leaf"), -0.4, 0.2);
    this.kneel(down, 0.14 + 0.05 * sin(t * 5) * puff);
    this.far(down * puff, -1.05 + 0.08 * sin(t * 6), 0);
    this.head(down * puff, 0.26, -0.1, 0);
    this.near(down, -0.28, 0.12);
    // A bit of the fire came with him.
    const pull = ease(at("leaf"), 0, 0.35);
    this.far(down * pull, mix(-1.35, -1.75, ease(at("leaf"), 0.3, 0.7)), mix(-0.1, 0.35, ease(at("leaf"), 0.3, 0.7)));
    this.leaf.visible = at("leaf") > 0.3 && at("thanks") < 1;
    const look = ease(at("thanks"), 0, 0.5);
    this.far(down * look, -0.6, 0.12);
    this.head(down * look, -0.1, -0.35, 0.1);
    const smile = ease(at("smile"), 0, 0.5);
    this.head(down * smile, -0.02, -0.2, 0.26);
    this.shut(0.75 * swell(at("smile"), 0.15, 0.45, 1.1, 1.4));
    hero.rotation.z += 0.06 * smile;
    // Turned out a little, so everybody gets to see it.
    hero.rotation.y *= 1 - 0.55 * smile;
    this.at("Muzzle").rotation.x += 0.35 * smile;
    dog.rotation.z -= 0.1 * smile * s.dog.face;
    this.at("Muzzle").rotation.z -= 0.22 * smile;
    // He lowers himself until he is level with both of them.
    const low = ease(at("leaf"), 0, 1.1);
    this.ghost = {
      x: s.dog.x - 0.98, y: s.y + mix(1.95, 1.2, low), size: 1.1 * ease(now, 0.4, 0.8), yaw: 0.74, z: 0.2,
      mood: at("thanks") < -0.3 ? "soft" : at("smile") > 0.3 ? "fond" : "meek", gaze: [0.6, 0],
    };
  }

  private confront(s: Simulation, t: number, at: (beat: string) => number) {
    if (at("ripple") > 0 && at("shaved") < -0.02) {
      // They are somewhere else entirely, and one of them is leaving at speed.
      const out = at("yank") - 0.26, u = clamp(out / 2.9, 0, 1);
      if (out > 0 && at("stare") < 0)
        this.ghost = {
          x: pond.x + 0.35 + 7.6 * u ** 0.72, y: pond.y + 1.2 + 3.1 * u * (1 - 0.72 * u), z: 0.55, size: 1.16 * ease(out, 0, 0.14), yaw: mix(-0.35, 0.3, ease(u)),
          roll: -0.5 * ease(u, 0.1, 1) + 0.16 * sin(t * 3), pitch: -0.15, swept: 1.5, quick: true, mood: u > 0.55 ? "smug" : "shock", gaze: [-0.6, -0.2],
        };
      return;
    }
    const { hero } = this, stick = this.at("Stick");
    const awe = swell(s.story.time, 1.2, 2.2, 5.6, 6.8);
    this.head(awe, -0.3, 0, 0);
    hero.rotation.x -= 0.07 * awe;
    // A thumb at the head beside her.
    const point = swell(at("said"), 0.1, 0.4, 2.2, 2.8);
    this.far(point, -1.25, 0.2);
    const hip = swell(at("shaved"), 0, 0.4, 7, 7.6);
    this.far(hip, -0.35, 0.85);
    hero.rotation.z -= 0.05 * hip;
    this.head(swell(at("shaved"), 0, 0.3, 1.6, 2.2), 0.06, -0.5, 0.14);
    this.head(swell(at("path"), 0, 0.4, 2.8, 3.4), -0.16, 0, 0.12);
    this.head(swell(at("waits"), 0, 0.3, 0.8, 1.4), 0.02, -0.55, 0.05);
    // She has met both of them now.
    const enough = ease(at("twitch"), 0.15, 0.5) * (1 - ease(at("snap"), 0.45, 0.8));
    this.shut(enough);
    this.head(enough, 0.24, -0.1, 0.05 * sin(t * 4));
    this.far(enough, -2.3, -0.42);
    if (at("dog") > 0 && at("dog") < 3.4) {
      const joy = swell(at("dog"), 0.2, 0.5, 2.6, 3.4);
      this.sweep(joy, 2.4);
      this.turn("Muzzle", joy, -0.3, 0, 0.22 * sin(t * 3));
    }
    stick.updateWorldMatrix(true, false);
    const tip = stick.localToWorld(spot.set(0, 0.75, 0.9));
    const out = at("hello") > -0.5 && at("ripple") < 0 ? ease(at("hello"), -0.5, 0) : 0;
    const sink = ease(at("sink"), 0.1, 1.55);
    const float = { x: s.x + 1.02, y: s.y + 1.78 };
    const base = { size: 1.12, yaw: 0.72, z: 0.45 } as const;
    if (out && sink < 0.99) {
      const eyebrow = at("eyebrow") > 0;
      this.ghost = { ...base, x: mix(float.x, tip.x, sink * 0.9), y: mix(float.y, tip.y - 0.25, sink), size: base.size * out * (1 - 0.86 * ease(sink, 0.55, 1)), quick: sink > 0,
        mood: sink > 0.05 ? "shock" : eyebrow ? "calm" : at("hello") < 1.1 ? "meek" : at("everyone") > 0 ? "smug" : at("friends") > 0 ? "calm" : "meek",
        look: eyebrow && !sink ? { arch: 1.5, lid: 0.35 } : undefined, gaze: [at("dog") > 0 && at("everyone") < 1 ? -0.8 : 0.7, sink > 0 ? 0.6 : 0.2] };
    } else if (at("shaved") > 0.2) {
      const all = ease(at("waits"), 0.1, 0.8);
      this.ghost = { ...base, x: mix(tip.x + 0.05, float.x, all), y: mix(tip.y + 0.22, float.y, all), size: mix(0.62, base.size, all), quick: all < 0.02,
        yaw: at("wanted") > 0 && at("wanted") < 1.6 ? -0.4 : 0.72,
        mood: at("face") > 0 ? "grin" : at("entire") > 0 ? "wince" : at("sorry") > 0 ? "sad" : at("waits") > 0 ? "sad" : at("wanted") > 0 && at("wanted") < 1.6 ? "meek" : "slack",
        pitch: at("sorry") > 0 && at("entire") < 0 ? 0.14 : 0, gaze: [0.6, 0.35] };
      if (at("twitch") > 0.5) Object.assign(this.ghost, { mood: "wince", y: float.y - 0.3 * ease(at("twitch"), 0.5, 1.2) });
    }
  }
  private weep(s: Simulation, at: (beat: string) => number) {
    // The bow itself belongs to the dawn. This is only his face.
    const now = at("tear"), t = this.t;
    if (at("grow") < 0) return;
    this.face.gaze.set(now < -0.4 ? 0.8 : -0.2, now < -0.4 ? 0.8 : -0.7);
    this.face.feel(now < 2.4 ? "weep" : "soft", t, this.dt);
    const roll = clamp(now / 1.2, 0, 1);
    this.tear.visible = now > 0.05 && now < 1.35;
    this.tear.position.set(0.145 + 0.03 * roll, -0.07 - 0.2 * roll * roll, 0.3 - 0.05 * roll);
    this.tear.scale.set(0.02, 0.034, 0.016).multiplyScalar(1.25 * ease(now, 0.05, 0.3));
    void s;
  }

  private reunion(s: Simulation, t: number, at: (beat: string) => number): Where {
    const { hero, dog } = this, { boy } = s.story;
    // Side by side, and trying not to look as if they are listening.
    const hope = swell(at("sorry"), 0.6, 1.2, 12, 13) * (1 - ease(at("embrace"), 1.6, 2.4));
    this.far(hope, -1.25, -0.42);
    // The blade goes down. This is no time to be pointing it at anybody.
    this.near(hope, 0.15, 0.1);
    this.turn("Stick", hope, 2.1);
    this.head(hope, -0.03, -0.1, 0.12);
    const g = at("out");
    if (g > 0 && at("embrace") < 1.7) {
      const out = ease(g, 0, 1.1), into = ease(at("embrace"), 0.75, 1.5);
      const stick = this.at("Stick");
      stick.updateWorldMatrix(true, false);
      const tip = stick.localToWorld(spot.set(0, 0.6, 0.75));
      const turned = swell(at("arms"), 0.2, 0.5, 1.3, 1.7);
      this.ghost = {
        x: mix(mix(tip.x, boy.x + 1.18, out), boy.x + 0.28, into), y: mix(mix(tip.y, s.y + 1.52, out), s.y + 1.12, into) + 0.35 * sin(PI * out) * (1 - into),
        z: 0.24, size: 1.13 * ease(g, 0, 0.5) * (1 - ease(at("embrace"), 0.95, 1.55)), yaw: -0.72, quick: into > 0,
        mood: at("fine") > 0.9 ? "fond" : at("arms") > 0 ? (turned > 0.4 ? "sad" : "meek") : at("again") > 0 ? "meek" : "sad",
        pitch: at("sorry") > 0 && at("again") < 0 ? 0.16 : 0, gaze: [-0.4, at("sorry") > 0.9 && at("again") < 0 ? -0.8 : 0],
      };
    }
    if (at("embrace") > 0.7 && at("whole") < 1) this.ribbon.fold(boy.x + 1.1, s.y + 1.5, spot.set(boy.x + 0.05, s.y + 0.95, 0.3).clone(), at("embrace") - 0.75, t, true);

    // Only a branch again. She turns it over to be sure.
    const hold = swell(at("groove"), 0, 0.45, 50, 51) * (1 - ease(at("give"), 0.6, 1.1));
    const lift = 0.5 * swell(at("beg"), 0.25, 0.65, 0.85, 1.2) + 0.5 * swell(at("beg"), 0.95, 1.25, 1.5, 1.9);
    const lower = swell(at("give"), 0, 0.6, 1, 1.5);
    this.near(hold, -1.05 - 0.7 * lift + 0.45 * lower, 0.02);
    this.far(hold * (1 - lower), -1.0 - 0.7 * lift, -0.3);
    this.turn("Stick", hold, 0.35 + 0.55 * lower + 0.25 * sin(at("groove") * 2.4) * (1 - ease(at("thump"), 0, 0.4)), 0, 0);
    this.head(hold * (1 - lower), 0.2 - 0.2 * lift, -0.05, 0.1 * sin(t * 1.3));
    hero.rotation.x += 0.24 * lower;
    this.head(swell(at("thump"), 0.4, 0.8, 1.4, 1.9), 0.3, 0.1, 0.1);
    this.head(swell(at("nod"), 0, 0.3, 1, 1.4), -0.05, -0.35, 0.05);

    // Upright, hopeful, and only half attached to the ground.
    const want = ease(at("thump"), -0.6, 0) * (1 - ease(at("give"), 1, 1.2));
    this.beg(s, want, 0.12 + 0.25 * lift);
    if (lift > 0) {
      dog.rotation.x -= 0.62 * lift;
      dog.position.y += 0.1 * lift;
      dog.position.x -= 0.12 * lift * s.dog.face;
      for (const side of [-1, 1]) this.turn("Fore" + side, lift, -0.7 + 0.12 * sin(t * 9 + side));
    }
    const take = swell(at("give"), 0.3, 0.7, 0.8, 1.05);
    this.at("Jaw").rotation.x = max(this.at("Jaw").rotation.x, 0.6 * take);
    this.at("Muzzle").rotation.x += 0.25 * take;
    this.flop(s, swell(at("chew"), -0.25, 0.1, 1.2, 1.4), t);
    if (at("bolt") > 0) {
      // He takes the near side round them, and leans into the turns.
      dog.position.z += 1.15 * ease(at("bolt"), 0, 0.5);
      this.laugh(ease(at("bolt"), 0.4, 1), t, s.face);
    }
    return at("embrace") < 1.55 ? "stick" : at("give") < 0.9 ? "wood" : "mouth";
  }
  private laugh(w: number, t: number, face: number) {
    const shake = sin(t * 17) * (0.55 + 0.45 * sin(t * 2.7));
    this.hero.rotation.x += (-0.06 + 0.022 * shake) * w;
    this.hero.position.y += 0.01 * abs(shake) * w;
    this.head(w, -0.14 + 0.05 * shake, -0.2 * face, 0.09 * face);
    this.far(w, -1.3 + 0.04 * shake, -0.5);
    this.near(w, -0.35, 0.2);
    this.shut(0.8 * w * (0.7 + 0.3 * sin(t * 2.7)));
  }
  // Down on his belly with the stick between his paws.
  flop(_s: Simulation, w: number, t: number) {
    if (w < 0.002) return;
    const { dog } = this, gnaw = sin(t * 15);
    dog.position.y -= 0.36 * w;
    for (const side of [-1, 1]) {
      this.turn("Fore" + side, w, -1.45, undefined, side * 0.12);
      this.turn("Hind" + side, w, -1.3, undefined, side * 0.4);
      this.at("Fore" + side).scale.y = 1;
    }
    this.turn("Muzzle", w, 0.12 + 0.12 * gnaw, 0.1, 0.24 * sin(t * 3.1));
    this.at("Jaw").rotation.x = mix(this.at("Jaw").rotation.x, 0.28 + 0.26 * gnaw, w);
  }
  // Two friends in the moss, and one busy dog.
  private settled(s: Simulation, t: number) {
    const { hero, dog } = this;
    hero.position.y = s.y - 0.36;
    hero.rotation.set(-0.06 + 0.012 * sin(t * 1.9), 0.5, 0);
    for (const [way, side] of [["Near", 1], ["Far", -1]] as const) {
      this.turn(way + "Leg", 1, -1.44, undefined, side * -0.1);
      this.turn(way + "Boot", 1, 0.16 + 0.1 * sin(t * 2.2 + side));
    }
    this.near(1, 0.42, 0.3);
    this.far(1, -0.75 + 0.05 * sin(t * 1.3), -0.3);
    const laugh = max(0, sin(t * 0.7) - 0.45) * 1.6;
    this.head(1, 0.1 + 0.03 * sin(t * 12) * laugh, 0.28 + 0.14 * sin(t * 0.55), 0.07 * sin(t * 0.8));
    this.shut(0.75 * laugh);
    this.flop(s, 1, t);
    dog.position.z = 0.55;
    dog.rotation.y = 0.2;
    wag(dog, t * 0.8, 1, 0.5);
  }
  private credits(s: Simulation, t: number): Where {
    const { dog, hero } = this;
    dog.position.z = 0.75;
    // Nearly. Every time.
    const gap = s.dog.x - s.x, grab = this.settle("grab", abs(gap) < 2.6 ? 1 : 0, 10);
    this.near(grab, -1.5 + 0.2 * sin(t * 9), 0.15);
    this.far(grab, -1.5 - 0.2 * sin(t * 9), 0.15);
    hero.rotation.x += 0.16 * grab;
    const puff = this.settle("puff", abs(s.vx) < 0.5 ? 1 : 0, 6);
    if (puff > 0.01) this.laugh(puff * (1 - grab), t, s.face);
    // He stops to make sure they are still coming.
    const wait = this.settle("dare", abs(s.dog.speed) < 0.6 ? 1 : 0, 10);
    dog.rotation.x += 0.22 * wait;
    this.at("Muzzle").rotation.x -= 0.2 * wait;
    dog.position.y += 0.04 * abs(sin(t * 12)) * wait;
    wag(dog, t * 1.3, s.dog.face, 0.4);
    return "mouth";
  }

  // The small things that happen while the player carries on.
  private asides(s: Simulation, t: number) {
    const { story } = s, act = story.reel ? null : story.aside, now = story.clock;
    const busy = s.swing > 0 || s.special > 0 || s.dash > 0 || !s.ground;
    const at = (beat: string) => (act ? now - (scripts[act].at as Record<string, number>)[beat] : -1);
    const free = +!busy;
    const beside = (extra: Partial<Ghost>): Ghost => ({ x: s.x - s.face * 1.12, y: s.y + 2.08, size: 1.05 * ease(now, 0, 0.35), yaw: s.face * 0.72, ...extra });

    const cinder = this.settle("cinder", act === "cinder" ? free : 0);
    if (act === "cinder") {
      const low = ease(at("pensive"), 0.15, 0.7);
      this.ghost = beside({ mood: at("pensive") > 0 ? "sad" : at("technically") > 0 && at("him") < 0 ? "smug" : "meek", pitch: 0.3 * low, droop: ease(at("pensive"), 0.7, 1.3), gaze: [0.4, -low], size: 1.05 * ease(now, 0, 0.35) * (1 - ease(at("pensive"), 1.95, 2.3)) });
      this.head(cinder * swell(now, 0.2, 0.6, 5, 6), -0.14, -0.75, 0.08);
    }
    // Two eyebrows. Only one of them noticed.
    const seen = this.settle("brows", act === "brows" ? 1 : 0, 6);
    this.turn("Muzzle", seen, -0.12, s.dog.face * 0.75, 0.16);
    for (const side of [-1, 1]) this.at("Ear" + side).rotation.x -= 0.4 * seen;

    const lap = this.settle("lap", act === "sneak" ? free : 0, 8);
    if (lap > 0.01) {
      this.kneel(lap, 0.12);
      const caught = act === "sneak" ? ease(at("caught"), 0, 0.2) : 1;
      this.near(lap, -0.62, -0.05);
      this.turn("Stick", lap, 0.5, 0, 0);
      this.far(lap, -0.85 + 0.14 * sin(t * 12) * (1 - caught), -0.25);
      this.head(lap, 0.26 - 0.2 * caught, -0.1, 0.05);
      // Very slowly. Nothing to see.
      const reach = act === "sneak" ? ease(now, 0.2, 1.4) * (1 - ease(at("innocent"), 0, 0.5)) : 0;
      this.dog.position.x += s.dog.face * 0.46 * reach;
      this.turn("Muzzle", reach, 0.34, 0.12);
      const leafy = act === "sneak" ? ease(at("innocent"), 0.1, 0.45) : 0;
      this.turn("Muzzle", leafy, -0.35, -s.dog.face * 0.95, 0.12);
      if (act === "sneak" && at("caught") > 0) this.ghost = { x: s.x + s.face * 0.55, y: s.y + 1.72, size: 0.95 * ease(at("caught"), 0, 0.16) * (1 - ease(at("innocent"), 1.6, 2)), yaw: -s.face * 0.85, mood: at("innocent") > 0.4 ? "smug" : "shock", gaze: [0, -0.5] };
    }

    const walk = act === "grove";
    const wrist = this.settle("wrist", walk && at("keep") < 0 && abs(s.vx) < 0.6 ? free : 0, 8);
    this.near(wrist, -0.95, -0.25);
    this.far(wrist, -0.98 + 0.1 * sin(t * 9), -0.42);
    if (walk) {
      const drop = ease(at("down"), 1.1, 1.9), back = ease(at("stroll"), 4.4, 5), steps = abs(s.vx) / 5.3;
      const bob = sin(14 * t);
      const up = beside({ mood: at("stroll") > 0.6 ? "grin" : at("keep") > 0 ? "smug" : "soft", rate: 7 + 45 * ease(at("down"), 1.5, 2.8) });
      // One shoulder, then the other. He has no shoulders.
      this.ghost = { ...up, x: mix(up.x, s.x + s.face * 0.42, drop), y: mix(up.y, s.y + 0.56 + (0.05 + 0.08 * steps) * abs(bob), drop), z: mix(0.16, 0.95, drop), size: up.size * mix(1, 0.92, drop) * (1 - back), roll: 0.24 * bob * drop * min(1, 0.25 + steps), yaw: s.face * mix(0.72, 0.95, drop) };
      this.head(drop * (1 - back) * free * (1 - steps * 0.5), 0.2, -0.1, 0.08);
    }

    const tease = this.settle("tease", act === "paw" ? free : 0, 8);
    if (act === "paw" && !s.dog.stay) {
      const tips = swell(now, 0.05, 0.3, 0.75, 0.95) - swell(at("right"), 0.05, 0.3, 1.5, 1.7);
      const turn = at("round") * 3.6, circle = swell(at("round"), 0, 0.3, 1.35, 1.7);
      const still = ease(at("stop"), 0, 0.2);
      this.near(tease, -0.95 + 0.2 * circle * sin(turn), 0.1);
      this.turn("Stick", tease, 0.1 + 0.2 * circle * cos(turn), 0, 0.62 * tips + 0.42 * circle * sin(turn));
      // Exactly as far, exactly as fast.
      const nod = (0.55 * tips + 0.5 * circle * sin(turn - 0.3)) * tease;
      this.at("Muzzle").rotation.z += nod;
      this.at("Muzzle").rotation.x += 0.16 * circle * cos(turn - 0.3) * tease - 0.15 * tease;
      this.dog.rotation.z += 0.16 * nod * circle;
      this.far(tease * still, -1.2, -0.32);
      this.head(tease * still, 0.06, -0.55, 0.12);
      const { x, y } = this.at("Stick").localToWorld(spot.set(0, 0.62, 0.75));
      this.ghost = { x: x + 0.05, y: y + 0.18, z: 0.5, size: 0.6 * ease(now, 0, 0.3) * (1 - ease(at("stop"), 0.9, 1.2)), yaw: -s.face * 0.5, mood: still ? "meek" : "grin", roll: 0.5 * tips, quick: true };
    }
    const hail = this.settle("hail", act === "whale" && at("pass") > 0.4 && at("wave") < 1.6 ? free : 0, 9);
    this.far(hail, -2.75, 0.28 + 0.4 * sin(t * 10));
    this.head(hail, -0.12, 0.35 * sign(s.face), 0.1);
  }
}
