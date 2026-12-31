import * as T from "three";
import { dress } from "./Cast";
import { Boy, ease, swell, type Pose } from "./Acting";
import { ferns, log, Plan, pond, Sparks, stoneFist, thornRow, water } from "./Props";
import { scripts, type Act } from "./Script";
import { landed, places } from "./Story";
import { arena, course, nextLedge, relief, shrines, whaleAt, type Ledge } from "./level";
import { forest, glow, type World } from "./World";
import { crossingAt } from "./Vista";
import type { Simulation } from "./Simulation";

const { sin, cos, abs, max, PI, exp } = Math;
const mix = T.MathUtils.lerp;
export const behind = -11; // How far behind the trail he keeps.
const bigger = 1.35; // He would be lost back there at his real size.

// Quiet ground behind the trail, for somebody to be seen on.
interface Bank { ledge: Ledge; z: number; group?: T.Group }
const bank = (x: number, wide: number, y: number, z = behind): Bank => ({ ledge: { x, end: x + wide, y, zone: 0, foes: [], thorns: false, gate: false, save: -1 }, z });
const byShrine = (n: number) => bank(shrines[n].x + 1.5, 13, shrines[n].y + 1.5);
export const stands = {
  brows: bank(places.brows.x + 1, 12, places.brows.y + 1.1),
  skitter: bank(places.skitter.end - 6, 13, places.skitter.y + 1.5),
  whale: bank(1052, 13, 13.2, -15),
  1: byShrine(1), 2: byShrine(2), 3: byShrine(3), 4: byShrine(4), 5: byShrine(5),
};
export const spot = (b: Bank, u: number) => {
  const x = mix(b.ledge.x, b.ledge.end, u);
  return { x, y: b.ledge.y + relief(b.ledge, x), z: b.z };
};
const at = (act: Act, now: number) => (beat: string) => now - (scripts[act].at as Record<string, number>)[beat];

/** Bald Boy on the ground, everything he fiddles with, and the places only the story goes. */
export class StoryView {
  private boy: Boy;
  private twin: Boy;
  private mirror = new T.Group();
  private shore = new T.Group();
  private pool = water(26, 9);
  private birds: T.Object3D[] = [];
  private razor: T.Object3D;
  private comb: T.Object3D;
  private limb = log(5);
  private ferns = ferns(9, 2.9, 1.1);
  private fists: T.Group[] = [];
  private mist: T.Sprite[] = [];
  private rope = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 1, 8), new T.MeshStandardMaterial({ color: 0x4f9c5c, roughness: 0.8, emissive: 0x123a20 }));
  private thorns = thornRow(15, 0.3);
  private plan = new Plan();
  private sparks = new Sparks();
  private trunk = log(4.4);
  private pet: T.Object3D;
  private ball = glow(0xff9a2e, 1, 0);
  private rootfire = Array.from({ length: 9 }, (_, i) => glow(i % 2 ? 0xff5a1a : 0xffa53a, 3, 0));
  private poof = Array.from({ length: 10 }, (_, i) => glow(i % 2 ? 0xffe3b8 : 0xb8a2ff, 1, 0));
  private banks = Object.values(stands);
  private brush = 0;
  constructor(
    private scene: T.Scene,
    model: T.Group,
    private world: World,
  ) {
    this.boy = new Boy(model);
    this.twin = new Boy(model);
    this.mirror.add(this.twin);
    this.mirror.scale.y = -1;
    this.twin.traverse((o) => (o.renderOrder = 6));
    this.razor = dress(model, "Razor");
    this.comb = dress(model, "Comb");
    this.pet = dress(model, "Skitter");
    for (let i = 0; i < 2; i++) this.birds.push(dress(model, "Bird"));
    this.pool.group.position.set(pond.x, pond.line, 0);
    this.limb.scale.set(1.25, 0.32, 0.4);
    this.limb.position.set(pond.x + 3.6, pond.y + 2.25, -0.4);
    this.shore.add(this.pool.group, this.mirror, this.limb, ...this.birds);
    // A low sun behind the reeds.
    const sun = glow(0xffb978, 13, 0.75), sun2 = glow(0xfff0c8, 4.5, 0.9);
    sun.position.set(pond.x + 1.5, pond.y + 3.4, -9);
    sun2.position.copy(sun.position);
    this.shore.add(sun, sun2);
    for (let i = 0; i < 5; i++) {
      const fist = stoneFist(), puff = glow(0x7fa6c4, 6, 0);
      puff.material.blending = T.NormalBlending;
      this.fists.push(fist);
      this.mist.push(puff);
    }
    const row = stands[2];
    this.thorns.children.forEach((thorn, i) => {
      // One neat line, curling round on itself.
      const a = 0.35 + (i / 14) * (PI * 2 - 0.7), home = spot(row, 0.62), x = home.x + 1.75 * cos(a), z = 0.62 * sin(a);
      thorn.position.set(x, row.ledge.y + relief(row.ledge, x) - 0.03, home.z + 0.1 + z);
      thorn.scale.setScalar(1.35);
    });
    this.scene.add(this.boy, this.shore, this.ferns, ...this.fists, ...this.mist, this.rope, this.thorns, this.plan, this.plan.wad, this.sparks, this.trunk, this.pet, this.ball, ...this.rootfire, ...this.poof, this.razor, this.comb);
    this.idle();
  }
  /** Just over his head. */
  crown(to: T.Vector3) {
    return this.boy.visible ? this.boy.head.getWorldPosition(to).setY(to.y + 0.62 * this.boy.scale.y) : null;
  }
  /** The next pose is taken up at once, behind the white. */
  settle() {
    this.boy.hide();
  }
  // The quiet banks grow as she comes to them. One is enough to warm up with.
  spares(): T.Object3D[] {
    return [forest(pond.ledge, true).group];
  }
  private idle() {
    for (const o of [this.shore, ...this.fists, ...this.mist, this.rope, this.plan, this.plan.wad, this.sparks, this.pet, this.ball, ...this.rootfire, ...this.poof, this.razor, this.comb]) o.visible = false;
  }
  private grow(b: Bank, x: number) {
    const near = b.ledge.x < x + 34 && b.ledge.end > x - 34;
    if (near && !b.group) {
      b.group = forest(b.ledge, true).group;
      b.group.position.z = b.z;
      this.scene.add(b.group);
    } else if (!near && b.group) {
      b.group.traverse((o) => {
        if (o instanceof T.Mesh) o.geometry.dispose();
        if (o instanceof T.Sprite) o.material.dispose();
      });
      this.scene.remove(b.group);
      b.group = undefined;
    }
  }
  // Runs before the world is drawn, with the camera already in place.
  update(s: Simulation, t: number, dt: number, x: number) {
    const { story } = s, { world } = this;
    this.idle();
    world.nudged.clear();
    world.vista.vision = null;
    const now = story.reel?.time ?? story.clock, act = story.reel?.act ?? story.aside;
    const inPond = act === "confront" && story.within("confront", "ripple", "shaved");
    if (inPond) x = pond.x;
    for (const b of this.banks) this.grow(b, x);
    if (inPond || this.pondBank) this.grow((this.pondBank ??= { ledge: pond.ledge, z: 0 }), x);
    this.trunk.visible = abs(places.brows.x - x) < 40;
    const rest = spot(stands.brows, 0.5);
    this.trunk.position.set(rest.x, rest.y + 0.62, rest.z + 0.1);
    this.trunk.scale.set(1, 1.42, 1);
    this.thorns.visible = abs(shrines[2].x - x) < 40;
    this.foliage(s, act === "fetch" ? now : -1, t, dt, x);

    let pose: Pose | null = null;
    this.boy.hair.visible = false;
    const pick = (name: Act) => at(name, now);
    if (act === "fetch") this.tower(pick("fetch"), t);
    else if (act === "ledge") pose = this.ledge(pick("ledge"), t);
    else if (act === "thorns") pose = this.prick(pick("thorns"), t);
    else if (act === "fire") pose = this.fire(pick("fire"), t);
    else if (act === "brows") pose = this.peek(pick("brows"));
    else if (act === "skitter") pose = this.train(pick("skitter"), t, s);
    else if (act === "whale") pose = this.wave(pick("whale"), t, s);
    else if (act === "dance") pose = this.dance(pick("dance"), t, s);
    else if (inPond) pose = this.pond(pick("confront"), t);
    if (landed(s)) pose = this.whole(s, t);
    if (!(act === "thorns" && now < scripts.thorns.at.last + 0.75)) this.last14(1);
    if (act !== "fire" && story.told?.has("fire") && abs(x - shrines[5].x) < 40) this.blaze(1, t);
    if (!pose) this.boy.hide();
    else this.boy.strike(pose, t, dt);
    this.after(act, now, t, s);
  }
  private pondBank?: Bank;
  private last14(size: number) {
    this.thorns.children[14].scale.setScalar(1.35 * max(0.001, size));
  }

  private foliage(s: Simulation, now: number, t: number, dt: number, x: number) {
    const { ferns } = this, home = course[0];
    ferns.visible = x < 40 && x > -30;
    if (!ferns.visible) return;
    ferns.position.set(6.45, 0, 0);
    const f = scripts.fetch.at;
    // The wet bank a dog has just gone through, and a face-high thicket before that.
    const tall = now >= 0 ? 1 - 0.38 * ease(now, f.ferns + 1.3, f.help + 1) : 0.62;
    const rummage = now >= 0 ? swell(now, 1.9, 2.1, f.sneeze + 0.5, f.trot + 0.7) * (0.6 + 0.4 * sin(t * 3.7)) + 0.9 * swell(now, f.sneeze, f.sneeze + 0.05, f.sneeze + 0.15, f.sneeze + 0.6) : 0;
    this.brush += (0 - this.brush) * (1 - exp(-dt * 4));
    ferns.children.forEach((clump, i) => {
      const cx = 6.45 + clump.position.x;
      clump.position.y = home.y + relief(home, cx) - 0.06;
      const past = (px: number, v: number) => exp(-((px - cx) ** 2) * 2.4) * T.MathUtils.clamp(v / 4, -1, 1);
      const push = past(s.x, s.vx) * +(s.y < 1.4) + 1.2 * past(s.dog.x, s.dog.speed) * +(s.dog.y < 1.4);
      const key = "lean", lean = (clump.userData[key] = mix(clump.userData[key] ?? 0, push, 1 - exp(-dt * 9)));
      clump.rotation.z = -0.5 * lean + 0.035 * sin(t * 1.6 + i * 1.3) + rummage * 0.2 * sin(t * 19 + i * 2.1);
      clump.rotation.x = rummage * 0.12 * sin(t * 23 + i);
      clump.scale.set(1 + 0.12 * (1 - tall), tall * (1 + rummage * 0.1 * sin(t * 27 + i)), 1);
    });
  }
  // The long way round, all at once.
  private tower(at: (b: string) => number, t: number) {
    const now = at("tree");
    if (now < -0.02 || at("below") > 0) return;
    this.world.vista.vision = { tree: 0.5 };
    this.fists.forEach((fist, i) => {
      const due = 0.55 + 0.33 * i, up = ease(now, due, due + 0.3), over = 0.5 * exp(-max(0, now - due - 0.3) * 6) * +(now > due + 0.3);
      fist.visible = up > 0;
      const high = 1.1 + i * 1.25, z = -6 - i * 2.4;
      fist.position.set(9.4 + i * 2.7, mix(-8, high + over, up), z);
      fist.rotation.set(0, -0.5 + 0.13 * i, 0.05 * sin(i * 4) + 0.05 * exp(-max(0, now - due - 0.2) * 5) * sin(now * 40));
      fist.scale.setScalar(1.02 + 0.08 * i);
      const puff = this.mist[i];
      puff.visible = true;
      puff.position.set(fist.position.x + 0.3 * sin(t + i), -2.1 + 0.4 * i + 0.8 * up, z + 1.7);
      puff.scale.set(8 + 2.5 * up, 3 + 1.4 * up, 1);
      puff.material.opacity = 0.3 + 0.4 * swell(now, due, due + 0.15, due + 0.4, due + 1.5);
    });
  }

  private ledge(at: (b: string) => number, t: number): Pose {
    const far = nextLedge(shrines[1])!, now = at("stretch");
    // The real landing never moves. It starts out too close and is dragged to where it has always been.
    const drag = ease(at("push"), 0.25, 0.8), shift = -0.8 * (1 - drag);
    this.world.nudged.set(far, shift);
    const x = far.x + 0.95 + shift;
    const pose: Pose = { x, y: far.y + relief(far, far.x + 0.95), z: 0.1, yaw: -0.72, mood: "focus", gaze: [-0.4, -0.3], rate: 14 };
    if (at("pinch") < 0) return { ...pose, right: "flat", left: "cup", lean: 0.2, crouch: 0.35, head: [0.2, 0, 0.05] };
    if (at("push") < 0) return { ...pose, right: "pinch", left: "hip", head: [0.05, 0, 0.16], look: { lid: 0.55 } };
    if (at("check") < 0) {
      const heave = swell(at("push"), 0.1, 0.3, 0.75, 0.95);
      return { ...pose, right: "low", left: "low", crouch: 0.9, lean: mix(0.35, -0.3, heave), mood: "wince", yaw: -0.95, x: x + 0.012 * sin(t * 60) * heave };
    }
    void now;
    const pleased = at("check") > 0.45;
    return { ...pose, right: "pinch", left: "hip", head: [0, 0, 0.14], mood: pleased ? "smug" : "focus", look: pleased ? { arch: 1.6 } : { lid: 0.55 } };
  }
  private prick(at: (b: string) => number, t: number): Pose {
    const home = spot(stands[2], 0.62), last = this.thorns.children[14];
    const set = at("last"), back = ease(at("admire"), 0.35, 0.95), hop = at("hop");
    this.last14(ease(set, 0.35, 0.8));
    const x0 = last.position.x - 0.78;
    const base: Pose = { x: mix(x0, last.position.x - 2.35, back), y: home.y - 0.05, z: home.z, size: 1.1, yaw: 0.85, mood: "focus" };
    base.y = stands[2].ledge.y + relief(stands[2].ledge, base.x);
    if (at("admire") < 0) return { ...base, crouch: 0.85 * (1 - ease(set, 0.85, 1.15)), right: "low", left: "low", head: [0.25, 0, 0], lean: 0.25, look: { lid: 0.4 } };
    if (at("heel") < 0) return { ...base, right: "chin", left: "hip", mood: "proud", head: [-0.08, 0, 0.12], speed: -1.1 * swell(at("admire"), 0.3, 0.4, 0.85, 0.95) };
    if (hop < 0) return { ...base, right: "wide", left: "wide", mood: "shock", y: base.y! + 0.1 * ease(at("heel"), 0, 0.08), rate: 40, gaze: [0, 0.6] };
    // From here on he is somebody else's problem, and very small.
    const away = base.x - 2.5 * hop;
    return { ...base, x: away, y: stands[2].ledge.y + relief(stands[2].ledge, away) + 0.3 * abs(sin(hop * 8)), yaw: -0.8, hop: 1, right: "low", left: "low", mood: "wince", lean: 0.15, tip: 0.12 * sin(t * 8) };
  }
  private blaze(heat: number, t: number, spread = 1) {
    const b = stands[5], mid = spot(b, 0.62);
    this.sparks.visible = heat > 0;
    this.sparks.position.set(mid.x, 0, mid.z + 0.25);
    this.sparks.burn(mix(0.5, 5, spread), heat, t, (dx) => b.ledge.y + relief(b.ledge, mid.x + dx));
    this.rootfire.forEach((o, i) => {
      // It runs down out of the moss and along the roots.
      const k = ease(spread, i * 0.06, 0.45 + i * 0.06);
      o.visible = k > 0;
      const x = b.ledge.x + 0.8 + ((i * 5.3) % 13) * 0.94;
      o.position.set(x, b.ledge.y + relief(b.ledge, x) + 0.35 - 0.5 * (i % 3), mid.z + 1.1);
      o.scale.setScalar(3.4 + 0.8 * sin(t * 2.1 + i));
      o.material.opacity = heat * k * (0.5 + 0.18 * sin(t * 5 + i * 2));
    });
  }
  private fire(at: (b: string) => number, t: number): Pose {
    const mid = spot(stands[5], 0.62), { wad } = this.plan;
    const base: Pose = { x: mid.x, y: mid.y, z: mid.z, size: 1.1, yaw: -0.35 };
    const hold = at("spark") < 1.2 || at("smother") > 0.1;
    wad.visible = at("crumple") > 0.4 && hold;
    this.plan.visible = at("crumple") < 0.4;
    this.blaze(max(0.25 * swell(at("spark"), 0.1, 0.25, 0.7, 0.9), 0.7 * ease(at("spread"), 0.1, 0.7), ease(at("smother"), 0.3, 1)), t, 0.12 * ease(at("spread"), 0, 1) + 0.88 * ease(at("smother"), 0.35, 2.2));
    if (at("crumple") < 0) {
      // That hand did not ask first.
      const caught = at("catch") > 0.4;
      return { ...base, yaw: 0.55, right: caught ? "fold" : "rest", left: caught ? "fold" : "wave", mood: caught ? "cross" : "slack", gaze: [0.6, 0.6] };
    }
    if (at("spark") < 0) return { ...base, right: "cup", left: "cup", mood: "cross", lean: 0.12, tip: 0.05 * sin(t * 25), x: base.x + 0.015 * sin(t * 43) };
    if (at("spread") < 0) return { ...base, right: "cup", left: "cup", mood: at("spark") < 0.3 ? "cross" : "shock", gaze: [0, -0.9], head: [0.25, 0, 0], hop: at("spark") > 0.5 ? abs(sin(t * 15)) : 0 };
    if (at("smother") < 0) return at("spread") < 0.45 ? { ...base, yaw: 0.2, mood: "proud", right: "hip", left: "hip", hop: 0 } : { ...base, yaw: 0.95, mood: "slack", right: "rest", left: "rest", gaze: [0.4, -0.8], head: [0.15, 0.35, 0] };
    if (at("wide") < 0) {
      const beat = sin(t * 18);
      return { ...base, yaw: 0.7, mood: "shock", crouch: 0.4 + 0.2 * beat, right: beat > 0 ? "forward" : "low", left: beat > 0 ? "forward" : "low", lean: 0.35, rate: 24 };
    }
    return { ...base, yaw: 0, mood: "slack", right: "scalp", left: "scalp", look: { big: 1.3, open: 0.5 } };
  }
  private peek(at: (b: string) => number): Pose {
    const b = stands.brows, home = spot(b, 0.5);
    const up = ease(at("rise"), 0.1, 0.9) * (1 - ease(at("sink"), 0, 0.75));
    return { x: home.x, y: home.y + mix(-1.5, -0.42, up), z: home.z - 0.75, size: bigger, yaw: -0.3, mood: "calm", look: { big: 1.15, arch: at("rise") > 1.4 ? 1.4 : 0, lid: 0.15 }, gaze: [-0.8, -0.2] };
  }
  private train(at: (b: string) => number, t: number, s: Simulation): Pose {
    const b = stands.skitter, home = spot(b, 0.55), { ball, pet } = this;
    const base: Pose = { x: home.x, y: home.y, z: home.z, size: bigger, yaw: -0.45 };
    const born = ease(at("unfold"), 0, 0.8), floor = (x: number) => b.ledge.y + relief(b.ledge, x);
    // It practises its charge once, then has a better idea.
    const show = at("show"), climb = at("climb");
    const px = home.x - 1.25 - 0.9 * swell(show, 0.55, 0.85, 1, 1.3) + 0.75 * ease(climb, 0, 0.35), on = ease(climb, 0.3, 1.1), gone = ease(climb, 1.2, 1.7);
    const arm = this.boy.visible ? this.boy.hand(true) : new T.Vector3(px, home.y, home.z);
    pet.visible = born > 0.02 && gone < 0.98;
    pet.position.set(mix(px, mix(arm.x, home.x - 0.15, on), ease(climb, 0.25, 0.5)), mix(floor(px) + 0.04 * abs(sin(t * 19)), mix(arm.y, home.y + 1.55, on), ease(climb, 0.25, 0.5)), home.z + 0.42);
    pet.rotation.set(0, -1 + 1.9 * ease(at("draw"), 0, 0.4) * (1 - ease(show, 0.3, 0.5)), -1.2 * swell(climb, 0.25, 0.5, 1.4, 1.7));
    pet.scale.setScalar(0.62 * born * (1 - 0.8 * gone));
    for (const side of [-1, 1]) for (let j = 0; j < 3; j++) pet.getObjectByName(`Coxa${side}_${j}`)?.rotation.set(0, side * 0.4 * sin(t * 24 + j * 2), 0.2 * max(0, sin(t * 24 + j * 2 + side)));
    ball.visible = at("unfold") < 0.6;
    ball.position.set(home.x - 0.32, home.y + 1.18 - 0.9 * ease(at("unfold"), 0, 0.5), home.z + 0.75);
    ball.scale.setScalar(0.35 + 1.1 * ease(at("roll"), 0.1, 1.4) + 0.12 * sin(t * 31));
    ball.material.opacity = 1 - ease(at("unfold"), 0.25, 0.6);
    void s;
    if (at("unfold") < 0) return { ...base, right: [-1.05, -0.1 + 0.1 * sin(t * 13), -0.85, -0.45 + 0.18 * sin(t * 13)], left: [-1.05, -0.1 - 0.1 * sin(t * 13), -0.85, -0.45 - 0.18 * sin(t * 13)], mood: "grin", gaze: [0, -0.5], head: [0.18, 0, 0] };
    if (at("draw") < 0) return { ...base, right: "open", left: "open", mood: "proud", lean: 0.12, head: [0.22, 0, 0] };
    if (show < 0) {
      // A line in the dirt. Then: her.
      const point = at("draw") > 0.95;
      return point ? { ...base, yaw: -0.7, right: "forward", left: "hip", mood: "focus", gaze: [-0.6, -0.5] } : { ...base, crouch: 0.9, lean: 0.3, right: [-0.7, 0.3 + 0.35 * sin(t * 6), -0.2, 0], left: "low", mood: "focus", head: [0.25, 0, 0] };
    }
    if (climb < 0) return { ...base, x: base.x - 0.55 * swell(show, 0.1, 0.5, 0.8, 1.2), yaw: -1.1, lean: 0.5, right: "back", left: "back", mood: "cross", speed: 5 * swell(show, 0.05, 0.2, 0.55, 0.8) };
    const itch = ease(climb, 0.4, 0.8);
    return { ...base, yaw: 0.1, mood: climb < 0.5 ? "slack" : "shock", x: base.x + 0.08 * itch * sin(t * 22), right: [-1.5 + 1.1 * itch * sin(t * 21), 0.7, -0.3, 0], left: climb > 1.2 ? "scalp" : "wide", tip: 0.16 * itch * sin(t * 17), hop: 0.7 * itch * max(0, sin(t * 14)), rate: 24 };
  }
  private wave(at: (b: string) => number, t: number, s: Simulation): Pose | null {
    const b = stands.whale, home = spot(b, 0.55), out = 0.5 + 15 * ease(at("unroll"), 0.1, 5.3);
    const base: Pose = { x: home.x, y: home.y, z: home.z, size: 1.75, yaw: -0.5 };
    const { plan } = this;
    plan.visible = true;
    plan.scale.setScalar(1.55);
    plan.position.set(home.x - 0.5, home.y + 2.15, home.z + 1.15);
    plan.unroll(out, 1.35, t);
    // She does not take the long way round.
    const passing = at("pass") > 0 || whaleAt(crossingAt, s.pieces.sail).x > home.x - 13;
    if (!passing) return { ...base, right: [-1.6, 0.1, -0.25, 0], left: [-1.25 + 0.3 * sin(t * 2.3), 0.35 + 0.3 * sin(t * 1.4), -0.3, -0.2], mood: "focus", gaze: [0, -0.7], head: [0.16, 0, 0] };
    const look = T.MathUtils.clamp((s.x - home.x) / 9, -1.2, 1.2);
    const hello = at("pass") > 1.3 && at("wave") < 3.2;
    return { ...base, yaw: look, right: "low", left: hello ? [-2.35, 0.75 + 0.35 * sin(t * 11), -0.35, 0.2] : "rest", mood: hello ? "soft" : "slack", head: [-0.12, 0, 0], gaze: [look * 0.5, 0.4], look: hello ? undefined : { arch: 0.6, big: 1.2 } };
  }
  private dance(at: (b: string) => number, t: number, s: Simulation): Pose | null {
    const b = stands[s.save as 1 | 2 | 3 | 4 | 5];
    if (!b) return null;
    const home = spot(b, 0.62), beat = t * 9.5, base: Pose = { x: home.x, y: home.y, z: home.z, size: bigger };
    if (at("seen") < 0) {
      const flip = sin(beat / 2) > 0;
      return { ...base, x: home.x + 0.5 * sin(beat / 4), y: home.y + 0.22 * abs(sin(beat)), yaw: 0.7 * sin(beat / 4), right: flip ? "high" : "hip", left: flip ? "hip" : "high", mood: "laugh", tip: 0.16 * sin(beat / 2), hop: flip ? 0.7 : 0, rate: 20 };
    }
    if (at("wilt") < 0) return { ...base, yaw: -0.5, right: "high", left: "high", mood: "shock", rate: 24, gaze: [-0.7, -0.4] };
    const down = ease(at("wilt"), 0.1, 1.3);
    return { ...base, yaw: -0.5 + 1.2 * ease(at("wilt"), 1.1, 1.7), right: [mix(-2.75, 0.04, down), mix(0.35, 0.13, down), -0.25, 0], left: [mix(-2.75, 0.04, down), mix(0.35, 0.13, down), -0.25, 0], mood: "meek", rate: 24, gaze: [mix(-0.7, 0.8, down), 0.3] };
  }

  private pond(at: (b: string) => number, t: number): Pose {
    this.shore.visible = true;
    this.world.vista.vision = { morning: 0.55 };
    const { uniforms } = this.pool;
    uniforms.time.value = t;
    uniforms.stir.value = max(1.2 * swell(at("ripple"), 0, 0.01, 0.7, 2), 0.16, 0.9 * swell(at("yank"), 0, 0.1, 0.6, 1.6));
    const shaved = at("laugh") > -0.05;
    this.boy.hair.visible = !shaved;
    const base: Pose = { x: pond.x, y: pond.y, z: 0.12, yaw: 0.32, crouch: 0.25 };
    const scrape = at("birds");
    this.birds.forEach((bird, i) => {
      // They have seen a lot of things from this branch. Not this.
      const lean = swell(scrape, 0.6 + 0.12 * i, 0.85 + 0.12 * i, 2.4, 2.8), start = swell(scrape, 2.25, 2.32, 2.45, 2.8);
      bird.position.set(pond.x + 3.72 + 0.72 * i, pond.y + 2.4 + 0.07 * start, -0.38);
      bird.rotation.set(0.42 * lean, -0.5 - 0.18 * i + 0.2 * sin(t * 1.1 + i * 2) * (1 - lean), (i ? 0.2 : -0.16) * lean);
      bird.scale.setScalar(1);
      for (const side of [-1, 1]) {
        const wing = bird.getObjectByName("BirdWing" + side);
        if (wing) wing.rotation.z = side * 0.9 * start * abs(sin(t * 40));
      }
    });
    const comb = at("grin") < 0.1, knot = at("finished") > 0;
    this.comb.visible = comb;
    this.razor.visible = at("grin") > 0.55 && at("laugh") < 0.2;
    const pull = (t * 0.9) % 1;
    if (at("grin") < 0) return { ...base, right: [mix(-2.05, -0.95, ease(pull)), 0.42, mix(-1.4, -0.9, ease(pull)), -0.35], left: "low", mood: knot ? "proud" : "focus", tip: -0.08, head: [0.1, 0.12, -0.18 + 0.05 * sin(t * 5.6)], ruffle: 0.3 * swell(pull, 0.1, 0.3, 0.6, 0.9) };
    if (at("birds") < 0) return { ...base, right: at("grin") > 0.55 ? [-1.65, 0.45, -1.35, -0.3] : "low", left: "rest", mood: at("grin") > 0.35 ? "grin" : "calm", look: { arch: at("grin") > 0.35 ? 1.5 : 0, smile: mix(0.9, 1.9, ease(at("grin"), 0.35, 1)) }, head: [0.16, 0, 0.06], gaze: [0, -0.8] };
    if (at("laugh") < 0) return { ...base, right: "scalp", left: "rest" };
    if (at("feel") < 0) {
      const turn = 0.55 * sin(at("laugh") * 4.2) * (1 - ease(at("laugh"), 0.9, 1.3)), ha = ease(at("laugh"), 0.95, 1.25);
      return { ...base, right: ha ? "hip" : "chin", left: ha ? "low" : "hip", mood: ha ? "laugh" : "smug", head: [0.1 - 0.26 * ha + 0.05 * sin(t * 19) * ha, turn, 0.08], lean: -0.1 * ha, y: base.y! + 0.025 * abs(sin(t * 17)) * ha };
    }
    if (at("yank") < -0.02) return { ...base, right: "scalp", left: "scalp", mood: at("grow") > 0 ? "cross" : at("feel") > 0.5 ? "shock" : "slack", head: [0.05, 0, 0.05 * sin(t * 9)], crouch: 0, gaze: [0, 0.8] };
    if (at("sail") < 0) {
      const out = ease(at("yank"), 0.28, 0.45);
      return { ...base, crouch: 0.2, right: out ? "flat" : "chin", left: out ? "flat" : "chin", lean: mix(-0.25, 0.35, out), mood: "shout", rate: 26, tip: 0.02 * sin(t * 60) };
    }
    if (at("stare") < 0) return { ...base, yaw: 0.8, right: "fist", left: "fist", mood: "cross", gaze: [0.8, 0.5] };
    if (at("keep") < 0) {
      const pat = swell(at("stare"), 0.45, 0.65, 0.9, 1.15);
      return { ...base, yaw: 0.75, right: pat > 0.3 ? [-2.55 + 0.25 * sin(t * 20) * pat, 0.3, -1.15, -0.5] : "low", left: "rest", mood: "slack", gaze: [0.9, 0.4] };
    }
    return { ...base, yaw: 0.8, right: "fist", left: "fist", mood: "shout", lean: 0.25, head: [-0.12, 0, 0.03 * sin(t * 45)], x: base.x + 0.012 * sin(t * 70) };
  }

  // Boy, from the moment there is a body to be.
  private whole(s: Simulation, t: number): Pose {
    const { boy, scene } = s.story, act = at("reunion", s.won ? 999 : s.finale.time);
    const one = act("whole") > 0, up = ease(act("sprout"), 0.35, 1.3), { sprout } = this.boy;
    sprout.visible = up > 0.01;
    // It uncurls: up first, then open.
    sprout.scale.set(0.3 * up + 0.7 * ease(up, 0.5, 1), up, 0.3 * up + 0.7 * ease(up, 0.5, 1));
    const base: Pose = { x: boy.x, y: 0, z: 0, yaw: boy.face * 0.85, speed: boy.vx };
    if (s.won) {
      if (scene !== "credits") return { ...base, x: boy.x, yaw: -0.42, sit: 1, right: "low", left: [-0.35, 0.3, -0.4, -0.2], mood: sin(t * 0.7) > 0.55 ? "laugh" : "fond", gaze: [-0.5, -0.5], head: [0.06 + 0.02 * sin(t * 1.2), -0.16 + 0.1 * sin(t * 0.6), 0.05 * sin(t * 0.9)] };
      // Nothing happens to this one.
      const near = abs(s.dog.x - boy.x) < 3 && abs(boy.vx) < 1;
      return abs(boy.vx) > 1 ? { ...base, mood: "laugh", right: "forward", left: "forward" } : near ? { ...base, mood: "shock", right: "scalp", left: "scalp", crouch: 0.35, yaw: 0.2 } : { ...base, mood: "laugh", right: "hip", left: "wave" };
    }
    const pop = act("plop"), bounce = exp(-pop * 5) * abs(sin(pop * 13)) * 0.32;
    const size = 0.72 + 0.28 * ease(pop, 0, 0.16) + 0.12 * exp(-pop * 7) * sin(pop * 25);
    base.y = bounce;
    base.size = size;
    const wide = sin(t * 5) * 0.03;
    if (act("lick") < 0) return { ...base, mood: act("sniff") > 0 ? "slack" : "meek", right: act("sniff") > 0 ? "fold" : "scalp", left: "low", gaze: [0.4, act("sniff") > 0 ? 0.1 : 0.7], lean: act("sniff") > 0 ? -0.12 : 0 };
    if (act("wipe") < 0) {
      const lap = (t * 1.75) % 1;
      return { ...base, mood: "wince", look: { smile: 0.5, lid: 0.95 }, right: "wide", left: "forward", tip: 0.14 + 0.07 * sin(lap * 6.3), head: [-0.15, -0.35, 0.22 * sin(lap * 6.3)], lean: -0.14 };
    }
    if (act("out") < 0) return { ...base, right: [-1.75, 0.25, -1.75, -0.6 + 0.35 * sin(t * 13)], left: "low", mood: "wince", head: [0.05, 0.1, 0.08 * sin(t * 13)] };
    if (act("arms") < 0) return { ...base, right: "low", left: "low", mood: act("sorry") > 0 ? "slack" : "meek", look: act("sorry") > 0 ? { open: 0, arch: 0.3 } : undefined, gaze: [0.6, 0.3], head: act("sorry") > 1.4 ? [0.08, -0.1, 0.08] : [0, 0, 0] };
    if (act("fine") < 0) {
      // Arms folded, nose in the air. Then one of them opens. Slightly.
      const open = act("arms") > 1.25;
      return { ...base, yaw: act("arms") < 1.1 ? 0.1 : 0.4, right: "fold", left: open ? [-0.75, 0.85, -0.3, 0] : "fold", mood: "cross", look: { arch: 0.7, sad: -0.5 }, head: [-0.12, -0.6 * (1 - ease(act("arms"), 1.2, 1.7)), -0.06], gaze: [open ? 0.9 : -0.6, 0.2] };
    }
    if (act("embrace") < 0) return { ...base, yaw: 0.55, right: act("fine") > 1.2 ? "scalp" : "fold", left: [-0.75, 0.9 + wide, -0.3, 0], mood: "cross", look: { arch: 1.2, sad: -0.35, smile: 0.2 }, gaze: [0.8, 0.2] };
    if (!one) {
      const hug = ease(act("embrace"), 0.55, 1.1);
      return { ...base, yaw: 0.6 - 0.5 * hug, right: hug > 0.2 ? "hug" : "open", left: hug > 0.2 ? "hug" : "open", mood: hug > 0.5 ? "fond" : "meek", look: hug > 0.5 ? { lid: 0.95 } : undefined, head: [0.14 * hug, 0, 0.1 * hug] };
    }
    if (act("groove") < 0) {
      const cup = act("sprout") > 0.95;
      return { ...base, yaw: 0.28, right: act("whole") > 0.55 ? "scalp" : "hug", left: cup ? "scalp" : "low", mood: cup ? "grin" : act("sprout") > 0.1 ? "slack" : "calm", gaze: [0, 0.9], head: [0.1, 0, 0.05 * sin(t * 2)] };
    }
    if (act("thump") < 0) return { ...base, yaw: 0.85, right: [-0.95, 0.05 + 0.12 * sin(t * 2.2), -0.35, -0.1], left: act("now") > 1.2 ? "chin" : "low", mood: act("now") > 1 ? "focus" : "soft", gaze: [0.6, -0.5], head: [0.14, 0, act("now") > 1.2 ? 0.12 : 0] };
    if (act("give") < 0) {
      const nod = act("nod") > 0 ? 0.16 * swell(act("nod"), 0.35, 0.5, 0.55, 0.75) : 0;
      return { ...base, yaw: 0.8, right: "low", left: "low", mood: act("nod") > 0 ? "soft" : "calm", look: { arch: act("beg") > 0.4 && act("nod") < 0 ? 1.1 : 0 }, gaze: [0.5, act("nod") > 0 ? 0.3 : -0.8], head: [0.1 * (1 - ease(act("nod"), 0, 0.2)) + nod, 0, 0] };
    }
    const joy = act("bolt") > 0.35, ha = sin(t * 16);
    return { ...base, yaw: joy ? 0.55 : 0.8, right: joy ? "hip" : "low", left: joy ? [-0.5, 0.15, -1.2, -0.9] : "low", mood: joy ? "laugh" : "fond", lean: joy ? -0.08 + 0.04 * ha : 0, y: joy ? 0.02 * abs(ha) : 0, gaze: [0.4, -0.4], head: joy ? [-0.12 + 0.05 * ha, 0.1, 0.08] : [0.1, 0, 0] };
  }
  // Things that hang from his hands, once his hands are where they are going to be.
  private after(act: Act | null, now: number, t: number, s: Simulation) {
    const { boy, rope, twin } = this, a = new T.Vector3(), b = new T.Vector3();
    if (act === "ledge" && boy.visible && now < scripts.ledge.at.pinch + 0.15) {
      const slip = ease(now, scripts.ledge.at.pinch - 0.1, scripts.ledge.at.pinch + 0.15);
      a.set(shrines[1].end - 0.12, shrines[1].y + relief(shrines[1], shrines[1].end) + 0.02, 0.35);
      boy.hand(true, b);
      b.lerp(a, slip);
      rope.visible = slip < 0.95;
      rope.position.copy(a).lerp(b, 0.5);
      rope.scale.set(1, max(0.01, a.distanceTo(b)), 1);
      rope.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      rope.position.z += 0.02 * sin(t * 47) * swell(now, 0.35, 0.5, 0.8, 1);
    }
    if (act === "fire" && this.plan.wad.visible) {
      const { wad } = this.plan;
      boy.hand(true, a).lerp(boy.hand(false, b), 0.5);
      wad.position.copy(a);
      wad.rotation.set(t * 2, t * 3, 0);
      const squash = ease(now, scripts.fire.at.crumple + 0.4, scripts.fire.at.crumple + 0.95);
      wad.scale.setScalar(mix(1.7, 1, squash));
    }
    if (act === "fire" && this.plan.visible) {
      this.plan.scale.setScalar(1);
      this.plan.position.copy(boy.hand(true, a));
      this.plan.position.z += 0.2;
      this.plan.unroll(2.2, 0.8, t);
    }
    if (this.shore.visible) {
      // The water agrees with everything he does, up to a point.
      const beat = at("confront", now), still = beat("laugh") > 0.9;
      twin.hair.visible = boy.hair.visible;
      if (!still) twin.strike(this.pond(beat, t), t, 0.05);
      else twin.strike({ x: pond.x, y: pond.y, z: 0.12, yaw: 0.32, crouch: 0.25, right: "low", left: "low", mood: beat("feel") > 0 ? "cross" : "slack", look: { open: 0 }, gaze: [0, 0.8] }, t, 0.05);
      this.mirror.position.y = 2 * pond.line;
      for (const [tool, right] of [[this.comb, true], [this.razor, true]] as const) {
        if (!tool.visible) continue;
        tool.position.copy(boy.hand(right, a));
        tool.position.z += 0.12;
        tool.rotation.set(0, 0.3, tool === this.razor ? 0.5 : 1.15);
        tool.scale.setScalar(1);
      }
    }
    // One of them goes and the other arrives, inside the same breath.
    const pop = s.finale.act === "free" && !s.won ? s.finale.time - scripts.reunion.at.plop : -1;
    if (pop > -0.16 && pop < 0.7)
      this.poof.forEach((o, i) => {
        const k = ease(pop, -0.16, 0.7), turn = i * 2.4;
        o.visible = true;
        o.position.set(arena + 12.6 + cos(turn) * (0.25 + 1.1 * k), 0.75 + sin(turn) * (0.25 + 0.7 * k) + 0.3 * k, 0.6);
        o.scale.setScalar(1.7 - 0.9 * k);
        o.material.opacity = 0.95 * swell(pop, -0.16, 0, 0.12, 0.7);
      });
  }
}
