import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { colorsAt, fadeLength, forestAt, forests } from "./Forest";
import { UprootedTurf, landscape, forestTime, brushGrass, positionLift } from "./Terrain";
import {
  arena,
  course,
  terrain,
  nextLedge,
  lights,
  lanternReach,
  lanternContact,
  type Lantern,
  relief,
  altitude,
  branchReturn,
  type Ledge,
} from "./level";
import { RiddleView } from "./RiddleView";
import { SetPieceView } from "./SetPieceView";
import { Vista } from "./Vista";
import { Eclipse } from "./Eclipse";
import { centerTime, spawnX, type Simulation } from "./Simulation";

const backgrounds = ["forest", "canopy", "wisteria", "emberwood"];

const leaf = new T.OctahedronGeometry();

const cylinder = new T.CylinderGeometry(1, 1, 1, 8).toNonIndexed();
const moss = new T.IcosahedronGeometry(1);

const surface = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const bright = new T.MeshBasicMaterial({ vertexColors: true });

function falloff() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  for (const [r, a] of [
    [0, 1],
    [0.12, 0.61],
    [0.35, 0.22],
    [0.69, 0.053],
    [1, 0],
  ])
    g.addColorStop(r, `rgba(255,255,255,${a})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 96, 96);
  return new T.CanvasTexture(canvas);
}
const glowMap = falloff();
export function glow(color: number, size: number, opacity = 1) {
  const light = new T.Sprite(
    new T.SpriteMaterial({ map: glowMap, color, opacity, blending: T.AdditiveBlending, depthWrite: false }),
  );
  light.scale.setScalar(size);
  return light;
}
export function solid(geo: T.BufferGeometry, color: number) {
  return new T.Mesh(geo, new T.MeshBasicMaterial({ color }));
}
export function addAt(parent: T.Object3D, child: T.Object3D, x: number, y: number, z: number) {
  parent.add(child);
  child.position.set(x, y, z);
  return child;
}

// `lone` ground is scenery: nothing leads on from it.
export function forest(p: Ledge, lone = false) {
  const group = new T.Group(),
    root = new T.Group(),
    width = p.end - p.x;
  group.position.set(p.x, p.y, 0);
  const land = landscape(p);
  group.add(land.support, root);
  root.add(land.surface);
  const bloom = p.bloom ? new T.Group() : null;
  if (bloom) {
    root.add(bloom);
    bloom.position.set(width / 2, 1.26, 0.15);
    bloom.add(glow(0xffb620, 3.58, 0.91));
    for (let j = 0; j < 8; j++) {
      const petal = solid(leaf.clone(), j % 2 ? 0xffd34c : 0xffef97);
      const a = (Math.PI * j) / 4;
      petal.rotation.z = a;
      petal.scale.set(0.112, 0.252, 0.082);
      addAt(bloom, petal, -0.279 * Math.sin(a), 0.279 * Math.cos(a), 0);
    }
    const heart = solid(moss.clone(), 0xfffee4);
    heart.scale.setScalar(0.19);
    addAt(bloom, heart, 0, 0, 0.13);
  }
  const splinters = new T.Group();
  if (p.feature === "brittle") {
    group.add(splinters);
    for (let i = 0; i < 18; i++) {
      const chip = solid(leaf.clone(), i % 3 ? 0xffaa33 : 0x9a543e);
      chip.scale.set(0.038, 0.09 + (i % 5) * 0.032, 0.036);
      splinters.add(chip);
    }
  }
  const height = (x: number) => relief(p, p.x + x);
  const light = colorsAt(spawnX(p))[7].getHex();
  const batches: T.BufferGeometry[][] = [[], []];
  let seed = 314159 + Math.floor(p.x * 137);
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function piece(
    shape: T.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tilt = 0,
    lit = false,
  ) {
    const geo = shape.clone().scale(w, h, d).rotateZ(tilt).translate(x, y, z);
    const c = new T.Color(color);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    geo.setAttribute("color", new T.BufferAttribute(colors, 3));
    batches[+lit].push(geo);
  }
  if (p.feature === "spring") {
    for (let j = -4; j <= 4; j++) {
      const x = width / 2 + j * 0.358;
      const r = 0.057 + rand() * 0.063;
      piece(moss, 0xffde9d, x, height(x) - 0.068, 0.48, r, 0.029, r, 0, true);
    }
    for (const y of [0.55, 0.9])
      for (const sign of [-1, 1])
        piece(leaf, 0xffecb0, width / 2 + sign * 0.18, y, -0.44, 0.065, 0.266, 0.052, sign * 0.91, true);
    addAt(root, glow(0xff3689, 3.42), width / 2, -0.12, 0.34);
  } else if (p.feature) {
    if (p.feature === "brittle" || p.feature === "lift") {
      for (let j = 0.21; j < width; j += 0.34) {
        piece(
          leaf,
          p.feature === "lift" ? 0x86ffff : 0xffb04e,
          j,
          height(j) - 0.055,
          0.54,
          0.037,
          0.078,
          0.041,
          -0.52,
          true,
        );
      }
    }
    if (p.direction === -1 || course[course.indexOf(p) - 1]?.direction === -1) {
      const d = p.direction ?? 1;
      for (const side of [-1, 1])
        piece(
          leaf,
          0xffe592,
          width * 0.5 + d * 0.83,
          1.05 + side * 0.16,
          -0.58,
          0.051,
          0.25,
          0.05,
          d * side * 0.76,
          true,
        );
    }
  } else {
    for (let x = 0.69; x < width - 0.25; x += 1.9 + rand() * 2.6) {
      if (p.thorns && Math.abs(x + 0.35 - width / 2) < 1.6) continue;
      const palette = colorsAt(p.x + x);
      const grass = palette[6].getHex(), light = palette[7].getHex();
      const scale = 0.45 + rand() * 0.69;
      for (let j = 0; j < 4; j++) {
        const h = scale * (0.33 + rand() * 0.66),
          dx = x + rand() * 0.72;
        if (p.zone >= 2)
          piece(
            leaf,
            j === 0 ? light : grass,
            dx,
            height(dx) + h * 0.51,
            -0.83,
            h * 0.15,
            h * 0.76,
            h * 0.15,
            rand() - 0.5,
            j === 0,
          );
        else {
          piece(cylinder, grass, dx, height(dx) + h * 0.29, -0.88, 0.043, h * 0.65, 0.043);
          piece(
            moss,
            j % 2 ? grass : light,
            dx,
            height(dx) + h * 0.69,
            -0.88,
            h * 0.31,
            h * 0.17,
            h * 0.31,
            0,
            true,
          );
        }
      }
      addAt(root, glow(light, 2.23, 0.66), x + 0.31, height(x) + scale * 0.49, -0.59);
    }
  }
  const next = lone ? undefined : nextLedge(p);
  if (p.exit && p.y - p.exit.y > 4) {
    // Falling lights trace the walk-off arc towards the lower, safe branch.
    for (let i = 1; i <= 6; i++) {
      const k = i / 7;
      const x = width + ((p.exit.x + p.exit.end) / 2 - p.end) * k;
      const y = 0.33 + (p.exit.y - p.y) * k * k;
      piece(leaf, 0xffedac, x, y, -0.18, 0.042, 0.104, 0.042, 0.78 - 0.62 * k, true);
      addAt(root, glow(0xffbd42, 0.96, 0.92), x, y, -0.19);
    }
  } else if (next && !p.lights && next.x - p.end > 3) {
    const gap = next.x - p.end;
    for (let i = 1; i <= 5; i++) {
      const k = i / 6,
        h = 1.03 + (next.y - p.y) * k + Math.sin(Math.PI * k) * (gap > 5 ? 2.76 : 2.04);
      piece(leaf, 0xffedac, width + gap * k, h, -0.45, 0.045, 0.104, 0.044, -0.45, true);
      addAt(root, glow(0xffb142, 0.74, 0.85), width + gap * k, h, -0.48);
    }
  }
  if (p.shaft) {
    for (const side of [-1, 1]) {
      const wall = width - (side === 1 ? 0 : 4.35);
      const h = p.shaft;
      for (let j = 0; j < h - 0.25; j += 0.51) {
        piece(leaf, 0xffb43f, wall, j + 0.28, 0.016, 0.072, 0.23, 0.072, -side * 0.3, true);
      }

      addAt(root, glow(0xffac46, 1.3, 0.67), wall, h - 0.2, 0.18);
    }
  }
  if (p.thorns) {
    for (const dx of [-0.54, 0, 0.54])
      addAt(root, glow(0xff2059, 1.39, 0.57), width / 2 + dx, height(width / 2 + dx) + 0.31, 0.53);
  }
  if (p.save >= 0) {
    const x = spawnX(p) - p.x;
    for (const side of [-1, 1]) {
      for (let j = 0; j < 6; j++) {
        piece(
          leaf,
          light,
          x + side * (1.49 + 0.051 * Math.sin(j)),
          0.56 + j * 0.26,
          -1.01,
          0.021,
          0.065,
          0.04,
          side * 0.52,
          true,
        );
      }
    }
    for (let i = 0; i < 18; i++) {
      const a = (i * Math.PI) / 9;
      piece(leaf, light, x + 1.1 * Math.cos(a), 2.3 + 1.1 * Math.sin(a), -1, 0.044, 0.116, 0.07, a, true);
    }
    piece(leaf, light, x, 2.3, -1, 0.256, 0.603, 0.26, 0, true);
    addAt(root, glow(light, 4), x, 2.3, -0.9);
  }
  for (const [i, batch] of batches.entries()) {
    if (!batch.length) continue;
    const geo = mergeGeometries(batch);
    if (geo) root.add(new T.Mesh(geo, i ? bright : surface));
  }
  return {
    group,
    splinters,
    bloom,
    update(s: Simulation) {
      if (bloom) {
        bloom.visible = !s.blooms.has(p);
        bloom.position.y = 1.3 + 0.122 * Math.sin(3 * s.time);
        bloom.rotation.z = s.time * 0.76;
      }
      if (p.feature === "lift") {
        positionLift(land.support, root, altitude(p, s.time) - p.y);
      }
      if (p.feature !== "brittle") return;
      const deadline = s.crumble.get(p);
      const age = deadline === undefined ? -2 : s.time - deadline;
      // The lip gives way first. Grow a new tip from the fixed stump once
      // the broken piece has dropped out of sight.
      const drop = Math.max(0, age);
      const grow = T.MathUtils.smoothstep(age, branchReturn - 0.94, branchReturn);
      const falling = age >= 0 && age < branchReturn - 0.94;
      const tremor = age < 0 ? T.MathUtils.smoothstep(age, -1.26, 0) : 0;
      root.position.y = falling ? -17 * drop * drop : 0.043 * tremor * Math.sin(age * 44);
      root.position.x = falling ? drop * 0.87 : 0;
      root.rotation.z = falling ? -1.45 * drop : 0.025 * tremor * Math.sin(age * 33);
      const scale = age < 0 || falling ? 1 : grow;
      root.scale.set(scale, Math.sqrt(scale), Math.sqrt(scale));
      root.visible = scale > 0;
      splinters.visible = age >= 0 && age < 1.7;
      if (splinters.visible)
        splinters.children.forEach((chip, i) => {
          const x = (width * ((i * 7) % 18)) / 18;
          chip.position.set(
            x + Math.sin(i * 5) * drop * 1.52,
            height(x) + drop * ((i % 6) * 0.92) - drop * drop * (7 + (i % 5)),
            0.6 + drop * Math.cos(i),
          );
          chip.rotation.set(drop * i, drop * 7, i + drop * 5);
        });
    },
  };
}

const lanternRing = new T.TorusGeometry(1, 0.027, 8, 64);
function makeLantern(l: Lantern, index: number) {
  const root = new T.Group();
  root.position.set(l.x, l.y, -0.14);
  const aura = glow(0xff9a0a, 3);
  const rim = solid(lanternRing, 0xffdf84);
  const core = solid(leaf, 0xfff8cb);
  core.add(glow(0xffe256, 6));
  root.add(aura, rim, core);
  const petals = Array.from({ length: 8 }, (_, i) => {
    const petal = solid(leaf, i % 2 ? 0xffae42 : 0xffeb91);
    const mote = solid(leaf, 0xfff6b5);
    mote.add(glow(0xffcc3b, 8));
    root.add(petal, mote);
    return { petal, mote };
  });
  function animate(s: Simulation, t: number) {
    const { smoothstep } = T.MathUtils;
    const held = s.caught === l;
    const depart = s.released === l;
    const distance = s.lanternDistance(l);
    // Only the corolla reaches out. The central flame stays at the point of contact.
    const near = 1 - smoothstep(distance, lanternContact, lanternReach);
    const bloom = held
      ? smoothstep(s.catchTime, 0, centerTime)
      : depart
        ? 1 - smoothstep(distance, 0, 1.68)
        : 0;
    const beat = Math.sin(t * 4 + index);
    const radius = 0.5 + beat * 0.028 + 0.16 * near + 0.37 * bloom;
    rim.scale.setScalar(radius);
    aura.scale.setScalar(2.55 + 1.65 * near + 1.25 * bloom + beat * 0.14);
    aura.material.opacity = 0.84 + 0.16 * near;
    const size = (1 + 0.29 * near + beat * 0.074) * (1 - bloom);
    core.scale.set(0.159 * size, 0.317 * size, 0.16 * size);
    core.rotation.y = t * 2.7;
    petals.forEach(({ petal, mote }, i) => {
      const a = (i * Math.PI) / 4 + t * 0.67 + near * 0.85 + bloom * 0.42;
      const length = (i % 2 ? 0.054 : 0.115) + 0.1 * near + 0.096 * bloom;
      const r = radius + length * 0.79;
      petal.position.set(-Math.sin(a) * r, Math.cos(a) * r, 0);
      petal.rotation.z = a + 0.66 * (1 - near);
      petal.scale.set(length * 0.4, length, 0.048);
      const phase = (t * 0.75 + i * 0.381) % 1;
      const orbit = a + phase * 1.2;
      const spread = radius + (1 - phase) * 0.85;
      mote.position.set(-Math.sin(orbit) * spread, Math.cos(orbit) * spread, 0.085);
      const k = Math.sin(phase * Math.PI) * near;
      mote.scale.set(k * 0.041, k * 0.098, k * 0.041);
      mote.rotation.z = orbit + 0.57;
    });
  }
  return { root, animate };
}

export class World {
  // Ground the story has nudged a little, and how far.
  readonly nudged = new Map<Ledge, number>();
  private readonly tiles = new Map<Ledge, ReturnType<typeof forest>>();
  private readonly back = backgrounds.map(() => new T.Texture());
  // The painted skies, once they have all arrived.
  readonly pictures = Promise.all(
    backgrounds.map(async (name, i) => {
      const tex = this.back[i];
      tex.colorSpace = T.SRGBColorSpace;
      tex.image = await new T.ImageLoader().loadAsync("/assets/" + name + ".webp");
      tex.needsUpdate = true;
      return tex;
    }),
  );
  private readonly sky = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      current: { value: this.back[0] },
      following: { value: this.back[1] },
      center: { value: new T.Vector2() },
      span: { value: new T.Vector2() },
      fade: { value: new T.Vector2() },
      hazeFrom: { value: new T.Color() },
      hazeTo: { value: new T.Color() },
      exposure: { value: 0.36 },
      dawn: { value: 0 },
    },
    vertexShader: `
      varying vec2 screen;
      void main(){
        screen=uv;
        gl_Position=vec4(position.xy,1.,1.);
      }`,
    fragmentShader: `
      varying vec2 screen;
      uniform sampler2D current, following;
      uniform vec2 center,span;
      uniform float exposure, dawn;
      uniform vec2 fade;
      uniform vec3 hazeFrom,hazeTo;

      // Crossfade the two outer margins of each panorama so the trees
      // keep drifting in the same direction across the entire course.
      vec3 panorama(sampler2D image,vec2 p){
        // Measure the pixel footprint before wrapping and branching at the seam.
        vec2 dx=dFdx(p)*exp2(1.3),dy=dFdy(p)*exp2(1.3);
        float u=mod(p.x,0.83);
        vec3 c=textureGrad(image,vec2(u,p.y),dx,dy).rgb;
        if(u<0.17) c=mix(textureGrad(image,vec2(u+0.83,p.y),dx,dy).rgb,c,smoothstep(0.,0.17,u));
        return c;
      }
      void main(){
        vec2 p=center+(screen-0.5)*span;
        float transition=smoothstep(0.,1.,fade.x+screen.x*fade.y);
        vec3 sky=panorama(current,p);
        if(transition>0.)sky=mix(sky,panorama(following,p),transition);
        float haze=1.-smoothstep(0.,0.68,screen.y);
        sky=mix(sky,mix(hazeFrom,hazeTo,transition),haze*0.28);
        sky=mix(sky,vec3(1.,.62,.5)*(.2+1.1*dot(sky,vec3(.5,.4,.1))),dawn*.8);
        gl_FragColor=vec4(sky*exposure,1.);
        #include <colorspace_fragment>
      }`,
  });
  private readonly turf = new UprootedTurf();
  private readonly lanterns = lights.map(makeLantern);
  private readonly seal = new T.Group();
  private readonly riddles: RiddleView;
  readonly pieces: SetPieceView;
  readonly vista: Vista;
  readonly eclipse: Eclipse;
  private readonly motes = new T.Group();
  private readonly reach = new T.Vector3();
  constructor(private scene: T.Scene) {
    const sky = new T.Mesh(new T.PlaneGeometry(2, 2), this.sky);
    sky.frustumCulled = false;
    sky.renderOrder = -100;
    this.riddles = new RiddleView(scene);
    this.pieces = new SetPieceView(scene);
    this.vista = new Vista(scene);
    this.eclipse = new Eclipse(scene);
    scene.add(sky, this.turf, this.seal, this.motes, ...this.lanterns.map((l) => l.root));
    for (let j = 0; j < 18; j++) {
      const gem = solid(leaf, 0xff5661);
      gem.scale.set(0.092, 0.137, 0.07);
      addAt(this.seal, gem, 0, j * 0.34, 0);
    }
    const aura = glow(0xff202f, 1);
    aura.scale.set(1, 11, 1);
    addAt(this.seal, aura, 0, 2.5, 0);
    for (let i = 0; i < 80; i++) {
      const dot = solid(leaf, i % 3 ? 0xffe08b : 0x96fff9);
      this.motes.add(dot);
      if (i % 5 === 0) dot.add(glow(0xffc648, 16));
    }
  }
  // Work to do before play begins, in steps short enough to keep the loading screen alive.
  plantings() {
    return this.riddles.plantings();
  }
  // One of everything that only joins the scene later.
  spares(): T.Object3D[] {
    return this.vista.spares();
  }
  draw(s: Simulation, x: number, y: number, aspect: number, t: number, z: number) {
    forestTime.value = t;
    this.turf.update(s);
    brushGrass(s);
    const sky = this.sky.uniforms;
    const distance = z + 48;
    const h = 2 * distance * Math.tan((19 * Math.PI) / 180);
    // Project a distant plane through the same moving camera as the roots.
    sky.span.value.set((h * aspect) / 144, h / 62);
    sky.center.value.set(0.48 + x / 144, Math.min(1 - h / 124, 0.48 + (y - 2.3) / 96));
    // Match the background at each screen column to the trail below it.
    const width = (h * aspect * z) / distance;
    const left = x - width / 2;
    const {from, to, start} = forestAt(left);
    sky.current.value = this.back[from];
    sky.following.value = this.back[to];
    sky.hazeFrom.value.copy(forests[from][5]);
    sky.hazeTo.value.copy(forests[to][5]);
    sky.fade.value.set(from === to ? -1 : (left - start) / fadeLength, width / fadeLength);
    sky.exposure.value = 0.39 - 0.2 * this.vista.dusk + 0.3 * this.vista.dawn;
    sky.dawn.value = this.vista.dawn;
    for (const p of terrain) {
      const visible = p.x < x + 26 && p.end > x - 26;
      if (visible && !this.tiles.has(p)) {
        const tile = forest(p);
        this.tiles.set(p, tile);
        this.scene.add(tile.group);
      }
      const chunk = this.tiles.get(p);
      if (chunk && visible) {
        chunk.update(s);
        chunk.group.position.x = p.x + (this.nudged.get(p) ?? 0);
      }
      if (chunk && !visible) {
        const tile = chunk.group;
        this.scene.remove(tile);
        tile.traverse((o) => {
          if (o instanceof T.Mesh) {
            o.geometry.dispose();
            if (o.parent === chunk.splinters || o.parent === chunk.bloom) o.material.dispose();
          }
          if (o instanceof T.Sprite) o.material.dispose();
        });
        this.tiles.delete(p);
      }
    }
    for (const lantern of this.lanterns) {
      lantern.root.visible = Math.abs(lantern.root.position.x - x) < 22;
      if (lantern.root.visible) lantern.animate(s, t);
    }
    this.riddles.update(s, x, t);
    // Half of what the camera sees at the trail, with room to spare, and how far back it stands.
    const tall = 1.2 * z * Math.tan((19 * Math.PI) / 180);
    this.pieces.update(s, x, y, t, this.reach.set(tall * aspect, tall, z));
    this.vista.update(s, x, y, t, this.reach);
    // It has slipped out from behind the trunk, on the side he leaves free.
    this.eclipse.sun.copy(this.vista.sun).add(this.reach.set(-15, 0.5, 0));
    this.eclipse.sunSize = this.vista.sunSize * 0.52;
    const gate = s.activeGate;
    this.seal.visible = !!gate || (s.fighting && !s.finale.act);
    this.seal.position.set(gate ? gate.end - 0.36 : arena, gate ? s.floor(gate, gate.end - 0.36) : 0, 0.7);
    this.seal.children.forEach((gem, i) => {
      if (i < 18) gem.rotation.y = t * 3 + i;
    });
    this.motes.children.forEach((m, i) => {
      m.position.set(
        ((i * 17.82 + 1024 - x * 0.68 + sinus(t, i)) % 32) - 16 + x,
        y + ((i * 1.71 + t * 0.27) % 14) - 7,
        (i % 4) - 1.7,
      );
      m.scale.setScalar(0.023 + 0.014 * sinus(2 * t, i));
    });
  }
}
const sinus = (t: number, i: number) => Math.sin(t + i * 2.71);
