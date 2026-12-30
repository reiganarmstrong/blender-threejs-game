import * as T from "three";
import { bury, coat, look, powers } from "./BossLook";
import { clamp } from "./Simulation";

const { sin, abs, min, max, exp } = Math;

// Everything his face can do. Each number eases toward its goal on a spring, so moods blend and overshoot a little.
export const calm = {
  scowl: 0.1, // Inner ends of the brows: down is positive.
  arch: 0, // One raised eyebrow.
  lift: 0, // Both brows up.
  lid: 0.4, // 0 wide open, 1 shut.
  pouch: 0.12, // Lower lids pushed up.
  slant: 0.1, // Lids tilt toward the nose.
  wide: 1,
  curve: 0.3, // Smile, or frown when negative.
  open: 0,
  sneer: 0.2, // One corner of the mouth climbs.
  size: 1, // Of the eyes.
  cross: 0,
};
export type Mood = typeof calm;
const moods = {
  smug: { lid: 0.44, scowl: 0.12, arch: 0.5, curve: 0.42, sneer: 0.45, pouch: 0.2 },
  sneer: { scowl: 0.5, lid: 0.36, slant: 0.42, curve: 0.25, sneer: 1, open: 0.22, wide: 1.12, pouch: 0.35 },
  frown: { scowl: 0.75, lid: 0.42, slant: 0.5, curve: -0.75, sneer: 0, wide: 0.9, open: 0.08, pouch: 0.3 },
  wince: { scowl: 0.62, lid: 0.86, slant: 0.25, curve: -0.35, wide: 1.2, open: 0.3, pouch: 0.7, sneer: 0 },
  alarm: { scowl: -0.55, lift: 0.8, lid: 0.04, pouch: 0, slant: -0.2, curve: -0.5, wide: 0.72, open: 0.55, size: 1.12, sneer: 0 },
  daze: { scowl: -0.35, lift: 0.3, lid: 0.58, pouch: 0.1, slant: -0.25, curve: -0.25, wide: 0.8, open: 0.32, sneer: 0.3 },
  effort: { scowl: 0.85, lid: 0.4, slant: 0.55, curve: -0.2, wide: 1.25, open: 0.3, pouch: 0.45, sneer: 0.1 },
  roar: { scowl: 0.95, lid: 0.12, slant: 0.6, curve: -0.12, wide: 1.12, open: 1, pouch: 0.4, sneer: 0.15 },
  gasp: { scowl: -0.2, lift: 0.7, lid: 0.1, curve: 0, wide: 0.62, open: 1, sneer: 0, slant: 0 },
  aghast: { scowl: -0.75, lift: 1.25, lid: -0.05, pouch: 0, curve: -0.25, wide: 0.55, open: 0.85, sneer: 0, slant: -0.25, size: 1.3 },
  hollow: { scowl: 0.8, lid: 0.16, slant: 0.62, curve: 0.55, wide: 1.32, open: 0.34, pouch: 0.35, sneer: 0.2 },
  meek: { scowl: -0.5, lift: 0.45, lid: 0.1, pouch: 0.05, slant: -0.2, curve: -0.1, wide: 0.55, open: 0, sneer: 0, size: 1.45 },
  tickled: { scowl: -0.2, lift: 0.6, lid: 0.78, pouch: 0.65, slant: 0, curve: 0.8, wide: 0.85, open: 0.25, sneer: 0, size: 1.4 },
  joy: { scowl: -0.35, lift: 0.75, lid: 0.02, pouch: 0.3, slant: -0.1, curve: 1, wide: 1.05, open: 0.42, sneer: 0, size: 1.5, cross: 1 },
  content: { scowl: -0.25, lift: 0.3, lid: 0.5, pouch: 0.45, slant: -0.1, curve: 0.85, wide: 0.85, open: 0, sneer: 0, size: 1.4 },
} satisfies Record<string, Partial<Mood>>;
export type Feeling = keyof typeof moods;

const eyeAt = new T.Vector3(0.43, 0.04, 0.73);
const span = 26; // Steps along the mouth.
const lipRows = 9;

/** His features, moving over the sculpted head. */
export class BossFace extends T.Group {
  readonly gaze = new T.Vector2(); // Where he looks, from -1 to 1 each way.
  readonly burn = { value: 0 }; // His eyes catch white fire.
  readonly unmade = { value: 0 }; // 1 while there is nothing of the face but the eyes.
  wake = 1; // How far those have opened, before there are any lids.
  private now: Mood = { ...calm };
  private speed: Mood = { ...calm };
  private feeling: Mood = { ...calm };
  private jaw = { jaw: { value: 0 }, smile: { value: 0 }, knit: { value: 0 } };
  private eyes: { group: T.Group; ball: T.Mesh; upper: T.Mesh; lower: T.Mesh; look: { value: T.Vector2 } }[] = [];
  private brows: T.Mesh[] = [];
  private brow = new T.Vector3();
  private lips: T.Mesh<T.BufferGeometry>;
  private maw: T.Mesh<T.BufferGeometry>;
  private relief = new Float32Array(33 * 33);
  private blink = 0;

  constructor(model: T.Object3D) {
    super();
    const shape = (name: string) => (model.getObjectByName(name) as T.Mesh).geometry;
    const gone = this.unmade;
    for (const key of Object.keys(this.speed) as (keyof Mood)[]) this.speed[key] = 0;
    const skin = coat({
      key: "skin", kind: "skin", rough: 0.46, extra: { ...this.jaw, gone },
      head: "uniform float jaw, smile, knit;",
      // The sculpt follows the features: the chin drops, the cheeks bunch, the brow folds.
      bend: `
        float face = smoothstep(.1, .6, position.z), side = abs(position.x);
        transformed.y -= jaw * .3 * smoothstep(-.6, -.86, position.y) * smoothstep(-.4, .3, position.z);
        transformed.z -= jaw * .05 * smoothstep(-.6, -1., position.y) * face;
        float cheek = exp(-pow((side - .6) / .24, 2.) - pow((position.y + .3) / .2, 2.)) * face;
        transformed += vec3(sign(position.x) * .03, .06, .07) * cheek * smile;
        float fold = exp(-pow((side - .3) / .3, 2.) - pow((position.y - .36) / .16, 2.)) * face;
        transformed.y -= fold * .09 * knit; transformed.z += fold * .05 * abs(knit);
        // The little one is all forehead and cheeks.
        transformed.y *= 1. - small * .24 * smoothstep(-.1, -.9, position.y);
        transformed.xz *= 1. + small * .1 * exp(-pow((position.y + .35) / .4, 2.));`,
    });
    const head = new T.Mesh(shape("Head"), skin);
    head.name = "UnhairedHead";
    this.survey(head);
    const inlay = coat({ key: "inlay", kind: "inlay", extra: { gone } });
    this.add(head, new T.Mesh(shape("Inlay"), inlay));

    const eyeball = shape("Eye"), lid = shape("Lid"), wood = coat({ key: "brow", kind: "plain", extra: { gone } });
    for (const side of [-1, 1]) {
      const look2 = { value: new T.Vector2() };
      const group = new T.Group();
      const ball = new T.Mesh(eyeball, iris(look2, this.burn));
      const upper = new T.Mesh(lid, wood), lower = new T.Mesh(lid, wood);
      lower.scale.y = -1;
      group.add(ball, upper, lower);
      group.position.set(eyeAt.x * side, eyeAt.y, eyeAt.z);
      this.add(group);
      this.eyes.push({ group, ball, upper, lower, look: look2 });
      const brow = new T.Mesh(shape("Brow"), wood);
      brow.scale.x = side;
      this.brows.push(brow);
      this.add(brow);
    }
    this.brow.set(0.43, 0.34, this.surface(0.43, 0.34) + 0.02);

    this.lips = new T.Mesh(sheet(span, lipRows), coat({ key: "lips", kind: "plain", rough: 0.4, extra: { gone } }));
    const hues = new Float32Array(span * lipRows * 4);
    const dark = new T.Color("#3d1520"), lit = new T.Color("#93453f"), c = new T.Color();
    for (let i = 0; i < span * lipRows; i++) {
      c.lerpColors(dark, lit, sin((Math.PI * (Math.floor(i / span) + 0.5)) / lipRows)).toArray(hues, i * 4);
    }
    this.lips.geometry.setAttribute("color", new T.BufferAttribute(hues, 4));
    this.maw = new T.Mesh(sheet(span, 7), mouth);
    for (const o of [this.lips, this.maw]) o.frustumCulled = false;
    this.add(this.maw, this.lips);
  }
  // Read how far the sculpt stands out, so soft features can lie on it.
  private survey(head: T.Mesh) {
    head.updateMatrixWorld();
    const { index, attributes: { position } } = head.geometry, p = [0, 1, 2].map(() => new T.Vector3());
    // Lay each triangle on the grid and keep the nearest. Casting a ray per spot took a second.
    for (let k = 0; k < (index ?? position).count; k += 3) {
      const [a, b, c] = p.map((v, n) => {
        v.fromBufferAttribute(position, index ? index.getX(k + n) : k + n).applyMatrix4(head.matrixWorld);
        return v.set((v.x + 0.8) / 0.05, (v.y + 1.1) / 0.05, v.z);
      });
      const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
      if (!area) continue;
      for (let j = max(0, Math.ceil(min(a.y, b.y, c.y))); j <= min(32, max(a.y, b.y, c.y)); j++)
        for (let i = max(0, Math.ceil(min(a.x, b.x, c.x))); i <= min(32, max(a.x, b.x, c.x)); i++) {
          const v = ((i - a.x) * (c.y - a.y) - (c.x - a.x) * (j - a.y)) / area, w = ((b.x - a.x) * (j - a.y) - (i - a.x) * (b.y - a.y)) / area;
          if (v >= 0 && w >= 0 && v + w <= 1) this.relief[j * 33 + i] = max(this.relief[j * 33 + i], a.z + v * (b.z - a.z) + w * (c.z - a.z));
        }
    }
  }
  private surface(x: number, y: number) {
    const u = clamp((x + 0.8) / 0.05, 0, 31.99), v = clamp((y + 1.1) / 0.05, 0, 31.99);
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, r = this.relief, k = j * 33 + i;
    return (r[k] * (1 - a) + r[k + 1] * a) * (1 - b) + (r[k + 33] * (1 - a) + r[k + 34] * a) * b;
  }
  feel(name: Feeling, extra?: Partial<Mood>) {
    this.feeling = { ...calm, ...moods[name], ...extra };
  }
  update(t: number, dt: number, snap: boolean) {
    const { now, speed, feeling } = this;
    for (const key of Object.keys(now) as (keyof Mood)[]) {
      if (snap) {
        now[key] = feeling[key];
        speed[key] = 0;
        continue;
      }
      // Two short steps keep the spring steady on slow frames.
      for (let i = 0; i < 2; i++) {
        speed[key] += ((feeling[key] - now[key]) * 420 - speed[key] * 27) * (dt / 2);
        now[key] += speed[key] * (dt / 2);
      }
    }
    // Blinks come at uneven intervals, sometimes twice.
    const beat = t % 3.7;
    this.blink = this.burn.value > 0.3 ? 0 : max(exp(-(((beat - 0.12) / 0.055) ** 2)), Math.floor(t / 3.7) % 3 ? 0 : exp(-(((beat - 0.42) / 0.05) ** 2)));
    const j = this.jaw;
    j.jaw.value = max(0, now.open);
    j.smile.value = max(0, now.curve) + abs(now.sneer) * 0.3;
    j.knit.value = now.scowl;
    this.eyes.forEach((e, i) => {
      const side = i ? 1 : -1;
      const shut = clamp(max(now.lid + side * now.arch * 0.12, this.blink), -0.1, 1);
      e.group.scale.set(0.25 * now.size, 0.215 * now.size * max(0.02, this.wake), 0.18 * now.size);
      e.group.visible = this.wake > 0;
      e.group.position.z = eyeAt.z + 0.02 * (now.size - 1);
      e.upper.rotation.set(-0.95 + shut * 1.5, 0, 0);
      e.lower.rotation.set(0.95 - clamp(now.pouch + this.blink * 0.4, 0, 1) * 0.85, 0, 0);
      e.group.rotation.z = side * (now.slant * 0.32);
      e.look.value.set(clamp(this.gaze.x * 0.42 * (1 - now.cross) - side * now.cross * 0.5, -0.55, 0.55), clamp(this.gaze.y * 0.36 * (1 - now.cross) + now.cross * 0.5, -0.45, 0.5));
      const brow = this.brows[i];
      brow.position.set(side * this.brow.x, this.brow.y + 0.09 * now.lift - 0.07 * max(0, now.scowl) + (side > 0 ? 0.09 * now.arch : -0.01 * now.arch), this.brow.z + 0.02 * now.scowl);
      brow.rotation.set(0, side * 0.12, side * (0.42 * now.scowl + (side > 0 ? -0.12 * now.arch : 0.05 * now.arch)));
    });
    this.speak();
  }
  // Lay the lips and the hole between them over the muzzle.
  private speak() {
    const m = this.now;
    const lips = this.lips.geometry.attributes.position as T.BufferAttribute, maw = this.maw.geometry.attributes.position as T.BufferAttribute;
    const uv = this.maw.geometry.attributes.uv as T.BufferAttribute;
    const half = 0.4 * m.wide;
    for (let i = 0; i < span; i++) {
      const u = (i / (span - 1)) * 2 - 1, k = 1 - u * u;
      const x = half * u;
      const center = -0.63 + m.curve * 0.24 * (u * u - 0.32) + 0.1 * m.sneer * max(0, u) ** 1.5 + 0.02 * m.sneer * u;
      const gap = max(0.004, m.open * 0.46 * k ** 0.62);
      const upper = center + gap * 0.26, lower = center - gap * 0.74;
      const full = 0.012 + k ** 0.55;
      for (let r = 0; r < lipRows; r++) {
        const top = r < 4.5, s = top ? r / 4 : (r - 5) / 3; // Outer edge to parting, then parting to outer edge.
        const reach = top ? 1 - s : s;
        const bow = top ? 1 + 0.35 * exp(-((abs(u) - 0.16) ** 2) / 0.012) - 0.3 * exp(-(u * u) / 0.004) : 1;
        const y = top ? upper + 0.075 * full * reach * bow : lower - 0.105 * full * reach;
        lips.setXYZ(r * span + i, x, y, this.surface(x, y) + 0.012 + 0.075 * full * sin(Math.PI * (0.14 + 0.8 * reach)));
      }
      for (let r = 0; r < 7; r++) {
        const y = upper + (lower - upper) * (r / 6);
        maw.setXYZ(r * span + i, x, y, this.surface(x, y) + 0.016);
        uv.setXY(r * span + i, x, r / 6);
      }
    }
    mouth.uniforms.gap.value = max(0.004, m.open * 0.46);
    this.maw.visible = m.open > 0.03 && this.unmade.value < 0.3;
    lips.needsUpdate = maw.needsUpdate = uv.needsUpdate = true;
    this.lips.geometry.computeVertexNormals();
  }
}
// A grid of points stitched into a sheet, filled in later.
function sheet(columns: number, rows: number) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(new Float32Array(columns * rows * 3), 3).setUsage(T.DynamicDrawUsage));
  geometry.setAttribute("normal", new T.BufferAttribute(new Float32Array(columns * rows * 3), 3));
  geometry.setAttribute("uv", new T.BufferAttribute(new Float32Array(columns * rows * 2), 2));
  const index = [];
  for (let r = 0; r < rows - 1; r++)
    for (let i = 0; i < columns - 1; i++) {
      const a = r * columns + i;
      index.push(a, a + columns, a + 1, a + 1, a + columns, a + columns + 1);
    }
  geometry.setIndex(index);
  return geometry;
}
// Behind his teeth, one of them gold, burns whatever he is wielding.
const mouth = new T.ShaderMaterial({
  side: T.DoubleSide,
  uniforms: { ...look, gap: { value: 0.1 } },
  ...bury({ vertexShader: `varying vec2 at; varying float wide; void main() { at = uv; wide = position.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `varying vec2 at; varying float wide; uniform float gap; ${powers}
    void main() {
      float down = at.y * gap, up = (1. - at.y) * gap;
      vec3 q = vec3(at.x, at.y * gap, 0.);
      float throat = smoothstep(.42, 0., length(vec2(at.x * .9, (at.y - .55) * gap * 1.3)));
      vec3 c = mix(vec3(.03, .004, .012), vec3(.2, .03, .05), smoothstep(.6, 1., at.y) * .8);
      c += hue() * throat * throat * smoothstep(.08, .3, gap) * (.55 + .9 * surge + .3 * vnoise(q * 9. - vec3(0., time * 2., 0.))) * (1. - small);
      float cell = (at.x + .3) / .098, tooth = abs(fract(cell) - .5);
      float height = min(.1, gap * .34) * (1. - .5 * at.x * at.x * 6.) - .02 * smoothstep(.3, .5, tooth);
      float bite = smoothstep(.012, 0., down - height) * smoothstep(.49, .44, tooth) * step(abs(at.x), .34);
      vec3 ivory = floor(cell) == 1. ? vec3(1., .62, .12) : vec3(1., .92, .76);
      c = mix(c, ivory * mix(.92, .3, gloom) * (.7 + .3 * smoothstep(0., .03, down)), bite);
      float low = min(.07, gap * .2) * (1. - at.x * at.x * 5.);
      float under = smoothstep(.012, 0., up - low) * smoothstep(.49, .42, abs(fract(cell * 1.1 + .4) - .5)) * step(abs(at.x), .27);
      c = mix(c, vec3(.86, .74, .6) * mix(.8, .25, gloom), under);
      gl_FragColor = vec4(c, 1.);
      #include <colorspace_fragment>
    }` }),
});
function iris(gaze: { value: T.Vector2 }, burn: { value: number }) {
  return new T.ShaderMaterial({
    uniforms: { ...look, gaze, burn },
    ...bury({ vertexShader: `varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec3 p; uniform vec2 gaze; uniform float burn; ${powers}
      void main() {
        vec2 d = p.xy - gaze;
        float r = length(d), a = atan(d.y, d.x);
        // Bloodshot at the corners, shaded under the lid.
        vec3 c = mix(vec3(.98, .9, .78), vec3(.78, .42, .34), smoothstep(.55, 1.05, length(p.xy)) * .7) * mix(.62, 1., smoothstep(.75, -.1, p.y));
        vec3 glow = hue();
        float ray = .75 + .25 * sin(a * 17.) * sin(a * 7. + 2.);
        vec3 lens = mix(vec3(.16, .07, .05), mix(glow, vec3(.55, .3, .16), small), smoothstep(.5, .2, r) * ray + .25 * surge);
        lens *= mix(1., .35, smoothstep(.42, .5, r));
        c = mix(c, lens, smoothstep(.52, .48, r));
        float pupil = mix(r, length(d * vec2(2.2, .75)), step(2.5, now) * (1. - small));
        c = mix(c, vec3(.012, .004, .015), smoothstep(.27, .23, pupil - .07 * small));
        c += vec3(1.) * smoothstep(.13, .08, length(p.xy - gaze * .7 - vec2(-.17, .22))) + .55 * small * smoothstep(.08, .04, length(p.xy - gaze * .7 - vec2(.16, -.16)));
        // In the dark there is only fire behind the lids.
        float n = vnoise(vec3(p.xy * 4. - vec2(0., time * 4.), time));
        vec3 white = mix(vec3(.75, .72, 1.5), vec3(1.6, 1.6, 1.7), smoothstep(1., .35, length(p.xy) + .3 * n));
        gl_FragColor = vec4(mix(c, white, burn), 1.);
        #include <colorspace_fragment>
      }` }),
  });
}
