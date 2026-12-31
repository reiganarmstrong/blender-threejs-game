import * as T from "three";
import { bossHP, clamp, windTime, type Simulation } from "./Simulation";
import { entrance } from "./Boss";
import { beats, handX, scenes, toss } from "./Finale";
import { landed } from "./Story";
import { scripts } from "./Script";
import { clashPoint } from "./Radiance";
import { coat, look, order, sprouting, veil } from "./BossLook";
import { BossFace, type Feeling, type Mood } from "./BossFace";
import { BossHands, breathe, rest, type Pose } from "./BossHands";
import { Breath, Mane, Moths } from "./BossMane";
import { BossArms, tones } from "./BossArms";

const { sin, cos, abs, sign, max, min, exp, PI } = Math;
const smooth = (v: number, a = 0, b = 1) => {
  const k = clamp((v - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
const swell = (t: number, a: number, b: number, c: number, d: number) => smooth(t, a, b) * (1 - smooth(t, c, d));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const turnTime = 1.15; // How long a new power takes to climb through him.

// A number on a spring.
class Spring {
  speed = 0;
  constructor(public now = 0) {}
  to(goal: number, dt: number, stiff: number, damp = 1.1, snap = false) {
    if (snap) {
      this.speed = 0;
      return (this.now = goal);
    }
    const h = dt / 2;
    for (let i = 0; i < 2; i++) {
      this.speed += ((goal - this.now) * stiff - this.speed * damp * Math.sqrt(stiff)) * h;
      this.now += this.speed * h;
    }
    return this.now;
  }
}

/** Bald Boy with all his magic about him, from his first smirk until he is only himself again. Drawn only from the simulation's state. */
export class BossView extends T.Group {
  readonly head = new T.Vector3(); // The middle of his face, in the world.
  size = 1; // 1 through the fight, 2 in the dark, 0.3 at the end.
  private body = new T.Group(); // Placed and sized.
  private tilt = new T.Group(); // Leans and squashes.
  private skull = new T.Group(); // Turns on his neck, a beat ahead of the rest.
  private regalia = new T.Group();
  private face!: BossFace;
  private hands!: BossHands;
  private mane = new Mane();
  private moths = new Moths();
  private breath = new Breath();
  private arms!: BossArms;
  private aura!: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>;
  private motes!: T.InstancedMesh;
  private halo!: T.Mesh;
  private hoops: T.Object3D[] = [];
  private grown: { mesh: T.Mesh; gate: { value: number } }[] = [];
  private roots = { drag: { value: new T.Vector3() }, floor: { value: -9 } };
  private yaw = new Spring();
  private pitch = new Spring();
  private lean = new Spring();
  private squash = new Spring();
  private swing = new Spring();
  private trail = [new Spring(), new Spring()];
  private past = new T.Vector3();
  private shift = new T.Vector2();
  private seen = false;
  private power = 0;
  private turnedAt = -99;
  private struck = 0; // Blows he has taken, as his lost health.
  private burnt = 0; // Rounds of the last act he has lost.
  private thrown = 0;
  private threw = { side: 1, at: -99 };
  private action = "";
  private actedAt = 0;
  private eyes = [new T.Vector3(), new T.Vector3()];
  private anchor = new T.Vector3();
  private reduced = matchMedia("(prefers-reduced-motion: reduce)");

  load(model: T.Group) {
    const shape = (name: string) => (model.getObjectByName(name) as T.Mesh).geometry;
    const part = (name: string, material: T.Material, parent: T.Object3D) => {
      const mesh = new T.Mesh(shape(name), material);
      mesh.position.copy(model.getObjectByName(name)!.position);
      mesh.frustumCulled = false;
      parent.add(mesh);
      return mesh;
    };
    const bark = coat({ key: "bark", kind: "bark" });
    this.face = new BossFace(model);
    this.skull.add(this.face, this.mane);
    this.mane.scale.setScalar(1.02);
    const gilt = coat({ key: "gilt", kind: "gilt", extra: { gone: this.face.unmade }, rough: 0.3 });
    this.hoops = [-1, 1].map((side) => part("Earring" + side, gilt, this.skull));
    part("Mantle", bark, this.regalia);
    this.halo = part("Halo", bark, this.regalia);
    part("Roots", coat({
      key: "roots", kind: "roots", extra: this.roots,
      head: "uniform vec3 drag; uniform float floor;",
      // Loose ends swing behind him, and spread over the ground instead of sinking into it.
      bend: `float u = color.a;
        transformed += vec3(sin(time * 1.7 + position.z * 4. - u * 4.), 0., cos(time * 1.4 + position.x * 4. - u * 3.)) * u * u * .24 + drag * u * u;
        float under = max(0., floor + .1 - transformed.y);
        transformed.y += under * .96; transformed.xz *= 1. + under * .34;`,
    }), this.regalia);
    order.forEach((power, i) => {
      const gate = { value: 0 };
      this.grown.push({ mesh: part("Regalia" + power, sprouting(i, gate), this.regalia), gate });
    });

    // The eclipse he carries behind him, and the smoke that never stops leaving him. One layer.
    this.aura = new T.Mesh(new T.PlaneGeometry(9, 9), veil({ wind: { value: new T.Vector2() }, crown: { value: 1 }, mane: { value: 0 } }, `
      varying vec2 p; void main() { p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, `
      varying vec2 p; uniform vec2 wind; uniform float crown, mane;
      void main() {
        float far = length(p);
        vec2 s = p - wind * far * far * .045;
        float r = length(s * vec2(1., .94)), a = atan(s.y, s.x);
        vec2 dir = s / max(.01, r);
        // Smoke pours outward and up, combed into strands.
        // Low smoke curls up around him, so the strands bend skyward as they leave.
        vec2 up = normalize(dir + vec2(.35 * sin(r * 2.2 - time * .8), .16 + .34 * max(0., r - 1.2)));
        float slow = vnoise(vec3(up * 1.9, r * .7 - time * .5));
        float strand = vnoise(vec3(up * 6.5 + slow * 1.6, r * .9 - time * .95));
        float fine = vnoise(vec3(up * 15. + slow * 3., r * 2.4 - time * 2.));
        float reach = 1.55 + 2.3 * strand * strand + .9 * slow * slow + .75 * max(0., dir.y) + .4 * surge;
        // Each power shapes the edge of it.
        float hot = mix(step(was, .5), step(now, .5), turn), cold = mix(step(abs(was - 1.), .5), step(abs(now - 1.), .5), turn), live = mix(step(abs(was - 2.), .5), step(abs(now - 2.), .5), turn);
        reach += hot * .5 * (fine - .35) * (1. + dir.y) + cold * .55 * (pow(abs(sin(a * 7. + slow)), 5.) - .3) + live * .4 * (hash1(vec3(floor(a * 7.), floor(time * 12.), 1.)) - .5);
        reach += gloom * .55;
        float depth = reach - r;
        float smoke = smoothstep(0., .7, depth + .7 * (fine - .5)) * (.5 + .5 * smoothstep(.2, .62, strand + slow * .35));
        float rim = exp(-abs(depth - .15) * 5.) * pow(fine, 2.) * strand * 2.2;
        float disc = smoothstep(1.78, 1.72, length(p)) * crown;
        float hoop = length(p) - 1.76, broken = smoothstep(.2, .55, vnoise(vec3(dir * 2.2, time * .25)) + .3 * dir.y + .25);
        float corona = (exp(-abs(hoop) * 22.) * 1.25 + exp(-max(0., hoop) * 3.4) * step(0., hoop) * (.2 + .5 * strand)) * broken * crown;
        float fade = smoothstep(4.4, 3.4, length(p));
        vec3 c = mix(vec3(.016, .005, .03), vec3(.008, .004, .022), gloom) * smoke;
        c += mix(vec3(.16, .05, .42), mix(hue(), vec3(.4, .16, 1.1), live), .6) * rim * (.34 + .5 * surge) + hue() * corona * (.62 + .5 * surge) + vec3(.55, .42, 1.05) * corona * (.35 + .5 * gloom);
        // In the black, a breath of cold light behind him keeps his outline.
        c += vec3(.045, .035, .14) * exp(-pow(r / 2.9, 2.)) * gloom * (1. + strand);
        float hides = max(disc * .92, smoke * .86);
        c *= 1. - disc * .82;
        gl_FragColor = vec4(c, hides) * fade * (1. - gone) * (1. - small);
        #include <colorspace_fragment>
      }`));
    this.aura.position.z = -1.45;
    this.aura.renderOrder = -2;
    this.aura.frustumCulled = false;
    this.regalia.add(this.aura);

    // Splinters of night circling him.
    const chip = new T.InstancedBufferGeometry().copy(new T.OctahedronGeometry(1) as unknown as T.InstancedBufferGeometry);
    this.motes = new T.InstancedMesh(chip, veil({}, `
      varying vec3 n; varying float dim;
      void main() {
        float i = float(gl_InstanceID), h = fract(i * .618), g = fract(i * .7548), turn1 = i * 2.4 + time * (.25 + .3 * g) * (1. + surge);
        float r = 1.95 + 1.15 * h + .3 * surge;
        vec3 at = vec3(cos(turn1) * r, sin(turn1) * r * .92 + .2 * sin(time + i), sin(turn1 * 1.7 + i) * .8 - .5);
        float spin = time * (.6 + g) + i, cs = cos(spin), sn = sin(spin);
        vec3 p = position * vec3(.045, .15, .045) * (.6 + 1.1 * g);
        p.xz = mat2(cs, sn, -sn, cs) * p.xz;
        p.xy = mat2(cos(i), sin(i), -sin(i), cos(i)) * p.xy;
        n = normalMatrix * vec3(normal.x * cs - normal.z * sn, normal.y, normal.x * sn + normal.z * cs);
        dim = 1. - gone;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(at + p * dim, 1.);
      }`, `
      varying vec3 n; varying float dim;
      void main() {
        float edge = 1. - abs(normalize(n).z);
        gl_FragColor = vec4(vec3(.015, .005, .04) + (hue() * .7 + vec3(.2, .1, .5)) * edge * edge, 1.) * step(.02, dim);
        #include <colorspace_fragment>
      }`), 26);
    for (let i = 0; i < 26; i++) this.motes.setMatrixAt(i, new T.Matrix4());
    this.motes.frustumCulled = false;
    this.regalia.add(this.motes);

    this.tilt.add(this.regalia, this.skull);
    this.body.add(this.tilt);
    this.hands = new BossHands(model, this.body, this);
    this.arms = new BossArms(model);
    this.add(this.body, this.arms, this.moths, this.breath);
    this.traverse((o) => {
      o.castShadow = o.receiveShadow = false;
    });
    this.visible = false;
  }
  /** Everything that only appears later, for the first draw behind the title. */
  spares(): T.Object3D[] {
    // Nothing: every part is already in the scene, and the rehearsal draws hidden ones too.
    return [];
  }
  reset() {
    this.seen = false;
    this.power = 0;
    this.turnedAt = -99;
    this.arms.reset();
  }

  draw(s: Simulation, t: number, dt: number) {
    const b = s.boss, f = s.finale, act = f.act;
    this.visible = (s.fighting || !!f.freed) && !(landed(s) && f.time > scripts.reunion.at.lick);
    if (!this.visible) {
      this.seen = false;
      return;
    }
    dt = min(dt, 0.05);
    const small = f.freed ? smooth(1.5 - f.swell, 0.35, 1.15) : 0;
    // Time since the great stroke, on through the next scene.
    const severed = act === "cut" ? f.time - beats.cut.sever : act === "free" ? f.time + scenes.cut - beats.cut.sever : -1;
    // The stroke lays her light on his bare head at once, whatever the sky is doing.
    const dusk = act === "cut" ? 1 - 0.9 * smooth(severed, 0.02, 0.4) : f.gloom;
    const jumped = !this.seen || Math.hypot(b.x - this.past.x, b.y - this.past.y) > 3.5;
    const snap = jumped;
    const vx = snap ? 0 : clamp((b.x - this.past.x) / max(dt, 1e-3), -22, 22), vy = snap ? 0 : clamp((b.y - this.past.y) / max(dt, 1e-3), -22, 22);
    if (dt > 0 || snap) this.past.set(b.x, b.y, 0);
    const ease = 1 - exp(-dt * 14);
    this.shift.x += (vx - this.shift.x) * ease;
    this.shift.y += (vy - this.shift.y) * ease;
    if (this.action !== b.action + b.stage) {
      this.action = b.action + b.stage;
      this.actedAt = s.time;
    }
    const since = s.time - this.actedAt;
    // How far into his entrance he is, or long past it.
    const come = b.action === "arrive" && !act ? b.arrival : 99;

    // His power, climbing through him when it changes.
    const power = act ? 3 : order.indexOf(b.wielding);
    if (snap) {
      this.power = power;
      this.turnedAt = -99;
      this.struck = bossHP - b.hp;
      this.burnt = f.lit;
    }
    if (power !== this.power) {
      look.was.value = this.power;
      this.power = power;
      this.turnedAt = s.time;
      this.squash.speed -= 2.2;
    }
    const turn = clamp((s.time - this.turnedAt) / (come < 99 ? 0.24 : turnTime), 0, 1);
    if (turn === 1) look.was.value = power;
    look.now.value = power;
    look.turn.value = turn;
    look.time.value = this.reduced.matches ? t * 0.4 : t;
    look.gloom.value = dusk;
    look.ground.value = (b.action === "sink" && !act) || come < entrance.powers ? 0.06 : -99;
    // Eyes, then hands, then the rest of him knits together out of the smoke.
    look.gone.value = severed > 0 ? smooth(severed, 0.7, 3) : 1 - smooth(come, entrance.head, entrance.powers + 0.15);
    this.hands.gone.value = severed > 0 ? look.gone.value : 1 - smooth(come, entrance.hands - 0.1, entrance.hands + 0.55);
    this.face.unmade.value = 1 - smooth(come, entrance.head - 0.15, entrance.powers - 0.1);
    this.face.wake = smooth(come, entrance.eyes, entrance.eyes + 0.45);
    look.small.value = small;
    this.grown.forEach(({ mesh, gate }, i) => {
      const was = look.was.value === i, now = power === i;
      gate.value = (now ? smooth(turn, was ? -1 : 0.25, 1) : was ? 1 - smooth(turn, 0, 0.55) : 0) * (1 - smooth(severed, 0, 0.8)) * smooth(come, entrance.powers - 0.1, entrance.powers + 0.1);
      mesh.visible = gate.value > 0.01;
    });

    // How hard he is burning: tells swell, blows flare and fade.
    const winding = b.shards.find((p) => p.state === "wind");
    const tell =
      b.action === "aim" ? smooth(0.82 - b.timer, 0, 0.8)
      : b.action === "rise" ? smooth(1.05 - b.timer, 0, 1)
      : b.action === "cast" ? 0.8
      : b.action === "rush" || b.action === "drop" ? 1
      : b.action === "sink" ? (b.stage === "up" ? 1 : 0.7)
      : winding ? clamp(winding.t / windTime, 0, 1)
      : b.action === "daze" ? (b.exposed < 0.75 ? 0.5 + 0.5 * sin(t * 26) : -0.35) : 0;
    const strain = come < 99 ? 0.25 + 0.5 * smooth(come, entrance.head, entrance.powers) + 0.6 * smooth(come, entrance.powers, entrance.name) : act === "fall" ? smooth(f.time, 1.5, 5) * (1 - 0.4 * smooth(f.time, 7, 9)) : act === "clash" ? 0.75 + 0.25 * f.effort : act === "dark" ? (f.phase === "threat" ? 0.7 : f.phase === "wind" ? 0.6 : 0.2) : 0;
    look.surge.value += (max(tell, strain, 1.4 * sin(PI * turn) * +(turn < 1)) - look.surge.value) * (snap ? 1 : 1 - exp(-dt * 12));

    // A blow lands: he flinches away from it.
    const lost = bossHP - b.hp;
    const parted = f.lit > this.burnt;
    if (lost > this.struck || parted) {
      const away = sign(b.x - s.x) || 1;
      if (lost - this.struck > 0.5 || parted) {
        this.squash.speed -= parted ? 5 : 3;
        this.lean.speed -= away * (parted ? 5 : 3);
        this.pitch.speed -= parted ? 5 : 3;
        for (const hand of this.hands.hands) hand.jolt({ x: away * 5, y: 4, curl: 9 });
      }
    }
    this.struck = lost;
    this.burnt = f.lit;
    const flash = max(0, b.flash > 0 ? 1 : 0, 1.3 * exp(-(s.time - f.struckAt) * 4) * +(s.time >= f.struckAt), severed > 0 ? 1.6 * exp(-severed * 3) : 0);
    look.flash.value = this.reduced.matches ? min(0.4, flash) : flash;

    this.body.visible = !landed(s);
    this.place(s, t, dt, snap, since, small, severed, come);
    this.express(s, t, dt, snap, small, severed, come);
    this.gesture(s, t, dt, snap, since, severed, come);

    // Hair.
    const m = this.mane, u = m.material.uniforms;
    const growing = act === "fall" ? f.mane : 1;
    m.visible = act === "fall" ? f.mane > 0.001 : act === "dark" || act === "clash" || ((act === "cut" || act === "free") && severed < 4.2);
    u.grown.value = growing;
    u.kept.value = act === "dark" || act === "clash" ? 1.1 * f.mane : 1.1;
    u.toss.value = this.flaunt(f);
    u.cut.value = max(0, severed);
    u.rage.value = look.surge.value;
    u.draw.value = act === "clash" ? 0.5 * smooth(f.time, 0.4, 1.8) : f.phase === "wind" && act === "dark" ? 0.6 * smooth(s.time - f.phaseAt, 0, 0.9) : 0;
    u.drag.value.set(-this.trail[0].now * 0.12, -this.trail[1].now * 0.1, 0);
    this.anchor.set(b.x, b.y + 0.4, -0.4);
    this.moths.show(severed > 0 ? this.anchor : null, severed - 0.5);
    this.breath.show(this.head, act === "fall" ? smooth(f.time, 1.3, 2.4) * (1 - smooth(f.time, 5, 6.2)) : 0);

    // Whatever he aims, throws or marks. Hidden with him while he is only the little one.
    this.arms.draw(s, look.time.value, !small, this.eyes, this.face.burn.value * this.face.wake * (1 - small), this.size);
    const beam = this.arms.beam, clash = act === "clash" ? smooth(f.time, 1, 1.5) : act === "cut" ? 1 - smooth(f.time, 0, 0.35) : 0;
    beam.visible = clash > 0;
    if (beam.visible) {
      const at = clashPoint(s), dx = at.x - this.head.x, dy = at.y - this.head.y + 0.55 * this.size;
      const long = Math.hypot(dx, dy) * clash;
      beam.position.set(this.head.x, this.head.y - 0.55 * this.size, 0.45);
      beam.rotation.z = Math.atan2(dy, dx);
      beam.scale.set(long, (1.25 + 0.95 * (1 - f.push)) * clash, 1);
      beam.material.uniforms.force.value = clash * (0.75 + 0.25 * sin(t * 17));
      beam.material.uniforms.run.value = long;
      // It spends itself against her light.
      for (let i = 0; i < 2; i++) this.arms.high.put("glow", at.x + 0.1, at.y, 0.8, (1.5 + 0.9 * i) * (1 + 0.12 * sin(t * (31 + 12 * i))), 1.7 + 0.5 * i, 0, tones[3], clash * (1 - 0.4 * i));
      this.arms.high.send();
    }
    this.seen = true;
  }

  // The great toss of the hair, and the letting go.
  private flaunt(f: Simulation["finale"]) {
    return f.act === "fall" ? smooth(f.vanity, 0.35, 0.95) * (1 - smooth(f.time, toss.at + 0.15, toss.at + 1)) : 0;
  }
  // Where his weight is.
  private place(s: Simulation, t: number, dt: number, snap: boolean, since: number, small: number, severed: number, come: number) {
    const b = s.boss, f = s.finale, { body, tilt, skull } = this;
    this.size = f.act ? f.swell : 1;
    const big = max(0, this.size - 1);
    const quake = this.reduced.matches ? 0 : 1;
    const breathing = sin(t * (b.action === "rest" && !f.act ? 3.4 : 1.7));
    // He gathers himself backward before he moves, and arrives late.
    let lean = clamp(-this.shift.x * 0.028, -0.5, 0.5), pitch = 0, squash = clamp(abs(this.shift.y) * 0.012, 0, 0.2) - clamp(abs(this.shift.x) * 0.004, 0, 0.08);
    let ox = 0, oy = 0;
    const toward = sign(b.target - b.x) || 1, k = b.action === "aim" ? smooth(0.82 - b.timer, 0, 0.75) : 0;
    if (!f.act) {
      if (come < 99) {
        // He rises out of the pool with his chin on his chest, then throws his head back as the powers take hold.
        const c = entrance, wake = smooth(come, c.powers - 0.25, c.powers + 0.2);
        oy = -1.9 * (1 - smooth(come, c.eyes, c.powers));
        pitch = 0.5 * smooth(come, c.eyes, c.head) * (1 - wake) - 0.34 * wake * (1 - smooth(come, c.name, c.name + 0.2)) + 0.1 * smooth(come, c.name, c.name + 0.2);
        squash = 0.1 * wake - 0.2 * smooth(come, c.name - 0.05, c.name + 0.05) * exp(-max(0, come - c.name) * 7);
        ox = 0.035 * wake * (1 - smooth(come, c.name, c.whole)) * sin(t * 59) * quake;
      } else if (b.action === "aim") {
        lean = toward * 0.42 * k;
        ox = -toward * 0.55 * k + 0.035 * k * k * sin(t * 57) * quake;
        squash = -0.13 * k;
      } else if (b.action === "rush") {
        lean = -toward * 0.42;
        pitch = 0.12;
      } else if (b.action === "rise") {
        pitch = 0.42;
        squash = 0.1 * smooth(since, 0.5, 1);
        ox = 0.03 * smooth(since, 0.6, 1) * sin(t * 61) * quake;
      } else if (b.action === "drop") {
        pitch = 0.2;
        squash = 0.24;
      } else if (b.action === "rest" && since < 0.5 && b.timer > 1) squash = -0.18 * exp(-since * 7);
      else if (b.action === "cast") {
        pitch = -0.3;
        lean = 0.06 * sin(t * 2.2);
      } else if (b.action === "sink") {
        pitch = b.stage === "down" ? -0.45 : b.stage === "up" ? -0.3 : 0;
        squash = b.stage === "up" ? 0.22 * exp(-since * 4) : 0.12;
      } else if (b.action === "daze") {
        lean = 0.24 * sin(t * 1.9) + 0.05 * sin(t * 4.3);
        pitch = 0.2 + 0.1 * sin(t * 2.7);
      }
    } else if (f.act === "fall") {
      const inhale = smooth(f.time, 1.3, 2.4) * (1 - smooth(f.time, 4, 4.5));
      const erupt = smooth(f.time, 4.1, 4.5) * (1 - smooth(f.time, 5.8, 7));
      lean = 0.12 * sin(t * 2.4) * (1 - smooth(f.time, 1, 2)) ;
      pitch = 0.32 * (1 - smooth(f.time, 1, 1.6)) - 0.42 * inhale + 0.5 * smooth(f.time, 3.9, 4.2) * (1 - smooth(f.time, 4.25, 4.6)) - 0.5 * erupt;
      squash = 0.08 * inhale - 0.15 * smooth(f.time, 3.9, 4.25) * (1 - smooth(f.time, 4.3, 4.5)) + 0.1 * erupt;
      const calm = f.vanity > 0 ? 1 - smooth(f.vanity, 0, 0.3) * +(f.time <= toss.at) : 1, flick = swell(f.vanity, 0.15, 0.35, 0.4, 0.9);
      lean -= 0.45 * flick;
      pitch = pitch * calm + 0.1 * (1 - calm) - 0.2 * flick;
      ox = 0.04 * (inhale + 2 * erupt * calm) * sin(t * 53) * quake;
      oy = 0.03 * (inhale + erupt) * sin(t * 47) * quake;
    } else if (f.act === "dark") {
      pitch = f.phase === "reel" ? -0.3 : f.phase === "wind" ? -0.12 : 0.1;
      lean = 0.05 * sin(t * 0.9) + (f.phase === "reel" ? -0.2 * exp(-(s.time - f.phaseAt) * 1.6) : 0);
      squash = 0.02 * sin(t * 1.1);
      ox = f.phase === "reel" ? 0.6 * exp(-(s.time - f.phaseAt) * 2) : 0;
    } else if (f.act === "clash") {
      pitch = 0.12;
      lean = 0.1 + 0.14 * f.push;
      ox = (0.02 + 0.03 * f.effort) * sin(t * 67) * quake;
      oy = 0.02 * sin(t * 59) * quake;
    } else if (f.act === "cut") {
      const dread = smooth(f.time, 0.4, 1.4) * (1 - smooth(severed, 0, 0.2));
      pitch = -0.22 * dread - (severed > 0 ? 0.4 * exp(-severed * 1.6) * cos(severed * 5) : 0);
      lean = severed > 0 ? 0.4 * exp(-severed) * sin(severed * 6) : 0;
    } else {
      // Shrinking tickles.
      lean = 0.05 * sin(t * 1.6) * small + 0.1 * small * sin(t * 13);
      squash = 0.08 * small * sin(t * 19);
    }
    this.squash.to(squash + 0.018 * breathing, dt, 190, 0.62, snap);
    this.lean.to(lean, dt, 95, 0.75, snap);
    this.pitch.to(pitch, dt, 80, 0.8, snap);
    this.trail[0].to(this.shift.x, dt, 60, 0.7, snap);
    this.trail[1].to(this.shift.y, dt, 60, 0.7, snap);
    const facing = f.freed ? smooth(1 - small, 0, 1) * -0.4 + 0.12 : f.act ? -0.5 : clamp((s.x - b.x) * 0.128, -0.72, 0.72);
    this.yaw.to(b.action === "rush" && !f.act ? toward * 0.62 : facing, dt, 60, 0.9, snap);

    // Always behind her, and well back while she leaps across him, so nothing of his hides her.
    const z = -1.15 * (1 - small) - 0.3 * big - 1.6 * (f.act === "clash" ? 0.4 * smooth(f.time, 0, 1) : f.act === "cut" ? 0.4 + 0.6 * smooth(f.time, 0, 0.7) : f.act === "free" ? 1 - smooth(f.time, 0.2, 2) : 0);
    body.position.set(b.x + ox, b.y + oy, z);
    body.scale.setScalar(this.size);
    const q = this.squash.now;
    tilt.scale.set(1 - q * 0.55, 1 + q, 1 - q * 0.55);
    tilt.rotation.z = this.lean.now;
    // The collar follows his head late, so the turn reads through his whole weight.
    this.regalia.rotation.set(this.pitch.now * 0.3, this.yaw.now * 0.45, 0);
    skull.rotation.set(this.pitch.now, this.yaw.now, -this.lean.now * 0.25);
    this.regalia.visible = look.gone.value < 0.995;
    this.aura.visible = come > entrance.head;
    this.halo.rotation.z = 0.12 * sin(t * 0.6) - this.lean.now * 0.5 + (this.reduced.matches ? 0 : 0.03 * look.surge.value * sin(t * 37));
    this.halo.scale.setScalar(1 + 0.05 * sin(t * 1.3) + 0.12 * look.surge.value + 0.16 * smooth(this.trail[1].now, 4, 16));
    this.aura.rotation.y = -this.regalia.rotation.y;
    const wind = this.aura.material.uniforms.wind.value as T.Vector2;
    wind.set(-this.trail[0].now * 0.16, 0.3 - this.trail[1].now * 0.14);
    this.roots.drag.value.set(-this.trail[0].now * 0.09, -this.trail[1].now * 0.06, 0);
    this.roots.floor.value = (0 - body.position.y) / this.size + 1.05;
    const sway = this.swing.to(-this.shift.x * 0.05 - this.lean.now + 0.05 * sin(t * 2.1), dt, 70, 0.22, snap);
    this.hoops.forEach((hoop, i) => (hoop.rotation.z = clamp(sway, -1, 1) + i * 0.02));

    body.updateMatrixWorld(true);
    this.head.set(0, 0, 0.9).applyMatrix4(skull.matrixWorld);
    this.eyes.forEach((eye, i) => eye.set((i ? 1 : -1) * 0.43, 0.04, 0.95).applyMatrix4(skull.matrixWorld));
  }

  // What he makes of it all.
  private express(s: Simulation, t: number, dt: number, snap: boolean, small: number, severed: number, come: number) {
    const b = s.boss, f = s.finale, { face } = this;
    let mood: Feeling = "smug", extra: Partial<Mood> | undefined;
    if (come < 99) {
      mood = come < entrance.powers ? "hollow" : come < entrance.name + 0.25 ? "roar" : "smug";
    } else if (f.act === "fall") {
      mood = f.time < 0.9 ? "frown" : f.time < 1.4 ? "alarm" : f.time < 3.9 ? "gasp" : f.time < 4.3 ? "wince" : f.time < 6.2 && !f.vanity ? "roar" : "hollow";
      if (mood === "gasp") extra = { wide: 0.7 + 0.08 * sin(t * 31), open: 1.05 };
      // For one long moment he has everything he wanted. Then it will not stop.
      const back = f.vanity;
      if (back > 0 && f.time <= toss.at) {
        mood = "content";
        extra = { lid: 0.72, arch: 0.6, open: this.murmur(s, t) };
      } else if (back > 0 && f.time < 6.6) mood = "alarm";
    } else if (f.act === "dark")
      mood = f.phase === "reel" ? (s.time - f.phaseAt < 1.3 ? "wince" : "frown") : f.phase === "threat" ? "roar" : f.phase === "wind" ? "effort" : "hollow";
    else if (f.act === "clash") {
      mood = f.push > 0.75 ? "alarm" : "roar";
      extra = { open: 0.95 + 0.06 * sin(t * 43) };
    } else if (f.act === "cut") mood = severed > 0.12 ? "aghast" : f.time > 0.5 ? "alarm" : "roar";
    else if (f.act === "free") mood = "meek";
    else if (s.story.scene === "confront") ({ mood, extra } = this.talk(s, t));
    else if (b.hurt > 0) mood = "frown";
    else if (b.exposed > 0) mood = b.exposed < 0.75 ? "effort" : "daze";
    else if (b.wince > 0) mood = "wince";
    else if (b.action === "cast") mood = "effort";
    else if (b.action === "rush" || b.action === "drop" || (b.action === "sink" && b.stage === "up")) mood = "roar";
    else if (b.action === "aim" || b.action === "rise") mood = "effort";
    else if (b.action === "sink" || b.grin > 0 || b.shards.some((p) => p.state === "wind")) mood = "sneer";
    face.feel(mood, extra);
    // He cannot look at her and say this.
    const shy = s.story.within("confront", "away", "entire") ? swell(s.story.since("confront", "away"), 0.05, 0.4, 3.6, 4.6) : 0;
    // His eyes find her before his head does.
    const dx = s.x - this.head.x, dy = s.y + 1 - this.head.y, d = max(2.5, Math.hypot(dx, dy));
    const wander = b.exposed > 0.75 && !f.act;
    const gx = wander ? 0.8 * cos(t * 4.6) : clamp((dx / d) * 1.25 - this.yaw.now * 0.95, -1, 1), gy = wander ? 0.8 * sin(t * 4.6) : clamp((dy / d) * 1.3 + this.pitch.now * 0.8, -1, 1);
    const k = snap ? 1 : 1 - exp(-dt * 11);
    // Where did it go?
    const lost = f.act === "cut" && severed > 0.35;
    face.gaze.x += ((lost ? 0.25 : mix(gx, 0.95, shy)) - face.gaze.x) * k;
    face.gaze.y += ((lost ? 1 : mix(gy, -0.75, shy)) - face.gaze.y) * k;
    const lit = come < 99 ? 1 - smooth(come, entrance.name, entrance.whole) : f.act === "fall" ? smooth(f.time, beats.fall.mane - 0.2, beats.fall.mane + 0.5) : f.act === "dark" || f.act === "clash" ? 1 : f.act === "cut" ? 1 - smooth(severed, 0, 0.25) : 0;
    face.burn.value = lit * (f.phase === "reel" && f.act === "dark" ? 0.55 + 0.45 * abs(sin(t * 19)) : 1) * (1 - small);
    face.update(t, dt, snap);
  }

  // How far a line of his has his mouth open.
  private murmur(s: Simulation, t: number) {
    const { beat, reel } = s.story;
    if (beat?.say?.[0] !== "Bald Boy" || !reel) return 0;
    const said = min(1.8, (beat.end - beat.at) * 0.75);
    return (0.16 + 0.34 * abs(sin(t * 8.7)) * abs(sin(t * 3.1 + 1))) * swell(reel.time, beat.at, beat.at + 0.08, beat.at + said, beat.at + said + 0.2);
  }
  // Old friends, talking.
  private talk(s: Simulation, t: number): { mood: Feeling; extra: Partial<Mood> } {
    const name = s.story.beat?.name ?? "", open = this.murmur(s, t);
    const moods: Record<string, [Feeling, Partial<Mood>?]> = {
      you: ["frown", { lid: 0.5 }], hello: ["frown", { lid: 0.55, scowl: 0.4 }], friends: ["smug", { lift: 0.25, curve: 0.1 }], did: ["smug", { curve: 0 }],
      dog: ["frown", { scowl: 0.1, lid: 0.3, curve: -0.15 }], like: ["content", { lid: 0.35 }], everyone: ["content", { lid: 0.45 }],
      // The very same eyebrow, at the very same time.
      eyebrow: ["smug", { arch: 1.75, lid: 0.5, curve: 0.25 }], tell: ["smug", { arch: 1.5, lid: 0.42 }], sink: ["sneer", { arch: 0.9, open: 0 }],
      shaved: ["frown"], wanted: ["frown", { lid: 0.3 }], monsters: ["smug"], walk: ["smug", { arch: 0.9 }], path: ["meek", { size: 1.1, scowl: 0 }],
      away: ["meek", { size: 1.05, lid: 0.35 }], thought: ["meek", { size: 1.05, lid: 0.4, curve: -0.3 }], waits: ["meek", { size: 1.15 }], sorry: ["meek", { size: 1.2, lift: 0.6 }],
      entire: ["roar"], face: ["frown", { open: 0.1, lid: 0.25 }], twitch: ["frown", { lid: 0.45 + 0.3 * +(sin(t * 31) > 0.3), curve: -0.9, scowl: 0.95 }], snap: ["roar"],
    };
    const [mood, extra] = moods[name] ?? ["smug"];
    return { mood, extra: { ...extra, ...(open || mood !== "roar" ? { open: max(open, extra?.open ?? 0) } : {}), ...(name === "entire" ? { open: 0.6 + 0.4 * abs(sin(t * 7)) } : {}) } };
  }
  // His hands say what he is about to do.
  private gesture(s: Simulation, t: number, dt: number, snap: boolean, since: number, severed: number, come: number) {
    const b = s.boss, f = s.finale, { hands } = this;
    hands.visible = hands.gone.value < 0.99;
    if (!hands.visible) return;
    const toward = sign(b.target - b.x) || 1, her = sign(s.x - b.x) || 1;
    // Remember which hand throws, and when it lets go.
    const flying = b.shards.filter((p) => p.state === "fly").length;
    if (flying > this.thrown) this.threw = { side: her, at: s.time };
    this.thrown = flying;
    const winding = b.shards.find((p) => p.state === "wind");
    const floor = (0.42 - b.y) / this.size;
    for (const [i, hand] of hands.hands.entries()) {
      const side = i ? 1 : -1;
      let stiff = 70, from: T.Vector3 | null = null;
      let p: Pose = rest(side, { y: -1.15 + breathe(t, side) - this.shift.y * 0.02, x: side * 2.55 - this.shift.x * 0.035 });
      if (!f.act) {
        const thrown = s.time - this.threw.at;
        if (come < 99) {
          // Up out of the pool, a grip on either bank, and a heave.
          const c = entrance, grip = smooth(come, c.hands, c.hands + 0.35), up = smooth(come, c.powers - 0.15, c.powers + 0.3), last = smooth(come, c.name, c.name + 0.25);
          const ground = (0.35 - this.body.position.y) / this.size;
          p = { ...p, x: side * (1.5 + 0.75 * grip + 0.5 * up - 0.2 * last), y: ground - 1.6 + 2.5 * sin(grip * 2.3) - 0.35 * grip + (1.75 - 0.9 * last) * up, z: 0.55, roll: 0.2 + 1.15 * grip - 0.75 * up, pitch: 0.75 * grip * (1 - up) - 0.2 * up, yaw: 0, curl: 0.05 + 0.5 * grip * (1 - up) + 0.08 * up * sin(t * 27 + side) + 0.25 * last, spread: 0.6 };
          stiff = 190;
        } else if (s.story.scene === "confront") {
          const { story } = s, now = (name: string) => story.since("confront", name);
          // Up to smooth down hair that is not there. He stops halfway, every time.
          const groom = side > 0 ? max(swell(now("friends"), 0.1, 0.6, 1, 1.7), swell(now("walk"), 0.2, 0.7, 1.2, 1.9)) : 0;
          const worry = side < 0 ? swell(now("away"), 0, 0.5, 5, 6) : 0, tantrum = swell(now("entire"), 0, 0.15, 1.6, 2.2);
          const show = swell(now("tell"), 0, 0.4, 2, 2.8), shake = tantrum * 0.1 * sin(t * 31 + side);
          p = {
            ...p,
            x: side * (2.35 - 0.6 * groom - 0.75 * worry - 1.05 * tantrum) + shake,
            y: -1.05 + breathe(t, side) + 1.75 * groom + 0.35 * worry + 2.2 * tantrum + 0.7 * show,
            z: 0.45 + 0.2 * worry, roll: 0.55 - 1.05 * groom - 0.35 * worry - 1.35 * tantrum + 0.35 * show, pitch: 0.1 + 0.35 * groom + 0.4 * tantrum - 0.3 * show,
            yaw: 0.45 * worry, curl: 0.35 - 0.1 * groom + worry * (0.3 + 0.12 * sin(t * 6)) - 0.2 * show, spread: 0.35,
          };
          stiff = 90;
        } else if (winding && side === her) {
          const k = smooth(winding.t / windTime);
          p = { ...p, x: side * (2.2 - 0.5 * k), y: 0.2 + 0.7 * k, z: 0.5 - 0.6 * k, roll: 0.5 - 0.9 * k, pitch: -0.5 * k, curl: 0.35 + 0.35 * k, spread: 0.2 };
          stiff = 160;
        } else if (thrown < 0.42 && side === this.threw.side) {
          p = { ...p, x: side * 2.9, y: 0.05, z: 0.7, roll: 1.15, pitch: 0.5, curl: 0.04, spread: 0.5 };
          stiff = 420;
        } else if (b.action === "aim") {
          const k = smooth(0.82 - b.timer, 0, 0.7), front = side === toward;
          // The leading hand digs into the moss; the other is drawn back and high.
          p = front ? { ...p, x: side * (2.35 + 0.25 * k), y: floor + 0.35 - 0.25 * k, z: 0.35, pitch: 0.9 * k, roll: 1.5 * k, yaw: 0.2, curl: 0.3 + 0.35 * k, spread: 0.45 }
            : { ...p, x: side * (2.1 + 0.6 * k), y: 0.7 * k, z: -0.1, roll: 0.9 * k, pitch: -0.4 * k, curl: 0.9 * k, spread: 0.1 };
          stiff = 130;
        } else if (b.action === "rush") {
          p = side === toward ? { ...p, x: side * 1.75, y: -0.35, z: 0.55, roll: 1.25, pitch: 0.4, curl: 0.18, spread: 0.6 } : { ...p, x: side * 2.35, y: floor + 0.4, z: 0.4, roll: 1.75, pitch: 0.3, curl: 0.5, spread: 0.5 };
          stiff = 260;
        } else if (b.action === "rise") {
          const k = smooth(since, 0.1, 0.8);
          p = { ...p, x: side * (1.9 - 1.15 * k), y: 0.2 + 1.75 * k, z: 0.5, roll: -0.5 * k + 0.1, pitch: -0.2, yaw: 0.6, curl: 0.25 + 0.75 * k, spread: 0 };
          stiff = 110;
        } else if (b.action === "drop") {
          p = { ...p, x: side * 1.1, y: -1.35, z: 0.8, roll: 2.7, pitch: 0, yaw: 0, curl: 0.95, spread: 0 };
          stiff = 700;
        } else if (b.action === "cast") {
          // Palms up to the sky. Each strike and each spear is pulled down by a hand.
          const next = b.wielding === "Volt" ? s.hazards.find((h) => h.element === "Volt" && h.at > s.time - 0.12) : b.icicles[0];
          const beat = next ? exp(-max(0, abs(next.at - 0.1 - s.time)) * 9) : 0, mine = next && Math.floor(next.x) % 2 === (side > 0 ? 0 : 1) ? 1 : 0.35;
          p = { ...p, x: side * (2.2 + 0.1 * sin(t * 3 + side)), y: 1.15 - 0.75 * beat * mine, z: 0.35, roll: 0.42 + 0.5 * beat * mine, pitch: -0.35 + 0.8 * beat * mine, yaw: 0, curl: 0.1 + 0.05 * sin(t * 23 + side * 2) + 0.4 * beat * mine, spread: 0.55 };
          stiff = 150;
        } else if (b.action === "sink") {
          const going = b.stage === "down";
          p = going ? { ...p, x: side * 1.35, y: 1.4 + 1.8 * smooth(since, 0.1, 0.6), z: 0.3, roll: 0.15 + 0.2 * sin(t * 13 + side), pitch: 0, yaw: 0.3, curl: 0.15 + 0.3 * smooth(since, 0.3, 0.6), spread: 0.5 }
            : b.stage === "up" ? { ...p, x: side * 2.05, y: 1.35, z: 0.5, roll: 0.3, pitch: 0.35, yaw: 0, curl: 0.5 - 0.3 * smooth(since, 0, 0.3), spread: 0.6 }
              : { ...p, x: side * 1.4, y: 1.2, curl: 0.6 };
          stiff = 200;
        } else if (b.exposed > 0) {
          const waking = b.exposed < 0.75;
          // One hand keeps going back to that bare scalp.
          p = side < 0 || waking
            ? { ...p, x: side * (waking ? 2.2 : 2.15), y: waking ? -0.1 : floor + 0.35 + 0.1 * sin(t * 1.9), z: 0.2, roll: waking ? 0.4 : 1.9, pitch: 0.3, curl: waking ? 0.9 : 0.55, spread: 0.1 }
            : { ...p, x: 1.25 + 0.12 * sin(t * 5), y: 1.32 + 0.05 * sin(t * 10), z: 0.55, roll: -1.3 + 0.12 * sin(t * 5), pitch: 0.55, yaw: -0.5, curl: 0.42, spread: 0.2 };
          stiff = 45;
        } else if (b.action === "rest" && since < 0.7 && b.timer > 0.9) p = { ...p, x: side * 1.85, y: max(-1.35, floor + 0.3), z: 0.6, roll: 1.9, pitch: 0.8, curl: 0.3, spread: 0.5 };
        if (b.wince > 0 && b.exposed <= 0 && !winding) p = { ...p, curl: 0.95, spread: 0 };
      } else if (f.act === "fall") {
        const a = f.time;
        if (a < 1.2) p = { ...p, x: side * 1.55, y: side > 0 ? 1.05 : -0.9, z: 0.5, roll: side > 0 ? -1.1 : 0.4, pitch: 0.5, curl: 0.5 };
        else if (a < 3.9) p = { ...p, x: side * (2.5 - 0.5 * smooth(a, 1.4, 3.8)) , y: 0.35 + 0.15 * sin(t * 2 + side), z: 0.7, roll: 0.75 + 0.1 * sin(t * 9 + side), pitch: 0.25, yaw: 0.2, curl: 0.12 + 0.12 * sin(t * 7 + side * 2) + 0.3 * smooth(a, 2, 3.8), spread: 0.7 };
        else if (a < 4.35) (p = { ...p, x: side * 0.92, y: 1.12, z: 0.35, roll: -0.75, pitch: 0.35, yaw: 0.4, curl: 0.62, spread: 0.3 }), (stiff = 260);
        else if (a < 6.8) (p = { ...p, x: side * 2.75, y: 0.75 + 0.1 * sin(t * 13 + side), z: 0.55, roll: 0.95, pitch: -0.15, yaw: -0.1, curl: 0.12 + 0.05 * sin(t * 29 + side), spread: 0.85 }), (stiff = 230);
        else p = this.looming(side, t);
      } else if (f.act === "dark") {
        p = this.looming(side, t);
        const reach = f.threats.find((h) => h.kind === "hand" && h.side === side), stir = f.threats.find((h) => h.kind === "thorns");
        if (reach) {
          const x = handX(reach, s.time), ready = smooth(s.time, reach.born, reach.at), gone = smooth(s.time, reach.until - 0.12, reach.until);
          // Claws rake the floor where they can hurt. The arm comes down out of the dark behind them.
          const hover = 1 - smooth(s.time, reach.at - 0.22, reach.at - 0.02);
          const edge = x - reach.side * hover * 1.1;
          p = { x: (edge + side * 1.05 - b.x) / this.size, y: (1.62 + 1.5 * hover * ready - b.y + 0.08 * sin(t * 31) * (1 - hover)) / this.size, z: 0.62, pitch: 0.62, yaw: 0, roll: 2.36 - 0.25 * hover, curl: 0.55 - 0.42 * hover * ready, spread: 0.7 };
          stiff = 520;
          if (gone) stiff = 300;
          from = this.anchor.set(x + side * 6.4, 8.6, -2.4);
        } else if (stir) {
          const k = smooth(s.time, stir.born, stir.at - 0.1), up = s.time > stir.at - 0.06;
          p = up ? { ...p, x: side * 1.95, y: 1.15, z: 0.6, roll: 0.35, pitch: -0.2, curl: 0.62, spread: 0.6 }
            : { ...p, x: side * 1.7, y: floor + 0.15, z: 0.75, roll: 1.75 + 0.1 * k * sin(t * 37 + side), pitch: 0.9, curl: 0.2 + 0.4 * k, spread: 0.6 };
          stiff = up ? 380 : 110;
        } else if (f.phase === "wind" && f.orb) {
          // The orb swells between his hands.
          const gap = 0.55 + 0.35 * smooth(s.time - f.phaseAt, 0, 1);
          p = { ...p, x: (f.orb.x - b.x) / this.size + side * gap, y: (f.orb.y - b.y) / this.size - 0.62, z: 0.55, roll: -0.12, pitch: -0.05, yaw: 0.95, curl: 0.24 + 0.05 * sin(t * 19 + side), spread: 0.45 };
          stiff = 120;
        } else if (f.phase === "orb" && s.time - f.phaseAt < 0.6) {
          p = side < 0 ? { ...p, x: -2.5, y: -0.1, z: 0.95, roll: 1.2, pitch: 0.55, curl: 0.03, spread: 0.65 } : { ...p, x: 1.7, y: 0.6, roll: 0.4, curl: 0.4 };
          stiff = 300;
        } else if (f.phase === "reel") {
          const k = exp(-(s.time - f.phaseAt) * 1.1);
          p = { ...p, x: side * (2 - 0.95 * k), y: -0.35 + 1.05 * k, z: 0.95, roll: -0.55 * k, pitch: 0.2, yaw: 0.2, curl: 0.4, spread: 0.35 };
          stiff = 170;
        }
      } else if (f.act === "clash") {
        const shake = 0.04 * sin(t * 47 + side * 2);
        p = { ...p, x: -0.75 + shake + 0.3 * f.push, y: side > 0 ? 1.6 + shake : floor + 0.3, z: 0.3, roll: side > 0 ? -1.75 : 1.75, pitch: 0.1, yaw: 0.3, curl: 0.3 + 0.08 * f.effort, spread: 0.75 };
        stiff = 160;
      } else {
        const loose = severed > 0;
        // Raised too late to stop her, then dropped, clean forgotten.
        p = loose ? { ...p, x: side * 2.15, y: -1.6, z: 0.1, roll: 1.5, pitch: 0.2, curl: 0.35, spread: 0.3 } : { ...p, x: side * 2.35, y: -0.75, z: 0.1, roll: 0.9, pitch: -0.2, curl: 0.3, spread: 0.7 };
        stiff = loose ? 40 : 120;
      }
      hand.pose(p, dt, t, stiff, snap);
      hand.link(from ?? this.shoulder(side), this.size * (from ? 0.95 : 0.62));
    }
  }
  private looming(side: number, t: number): Pose {
    return rest(side, { x: side * 2.45, y: -0.55 + 0.14 * sin(t * 1.1 + side), z: 0.55, roll: 0.75 + 0.06 * sin(t * 0.9 + side * 2), pitch: 0.35, yaw: 0.1, curl: 0.42 + 0.1 * sin(t * 1.3 + side), spread: 0.5 });
  }
  private shoulder(side: number) {
    return this.anchor.set(side * 0.95, -1.05, -0.35).applyMatrix4(this.tilt.matrixWorld);
  }
}
