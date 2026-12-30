import * as T from "three";
import { glow } from "./World";
import { noise } from "./ElementNoise";
import { choose } from "./Wonder";
import { palette, clamp, type Element, type Enemy } from "./Simulation";
import { strikeTime, windup } from "./level";

const { sin, cos, PI } = Math;
const shard = new T.OctahedronGeometry();
const node = new T.Object3D();
const a = new T.Vector3(),
  b = new T.Vector3(),
  along = new T.Vector3(),
  up = new T.Vector3(0, 1, 0);

// Each creature's "Living" meshes hold only its element. Distort them from the
// pivot outward so the roots stay seated in the body.
const living: Record<Element, { vertex: string; fragment: string }> = {
  Ember: {
    vertex: `
      float h = clamp(position.y / REACH, 0., 1.2);
      transformed.x += h * (.075 + .05 * power) * sin(t * 8.5 - position.y * 9. + position.z * 7.);
      transformed.z += h * (.06 * sin(t * 6.3 - position.y * 8. + position.x * 9.) - .16 * power);
      transformed.y += h * (.13 * (vnoise(vec3(position.xz * 5., t * 3.4)) - .3) + .3 * power * h);
    `,
    fragment: `
      float h = clamp(q.y / REACH, 0., 1.);
      float lick = vnoise(vec3(q.x * 9., q.y * 6. - t * 5.2, q.z * 9.));
      float fine = vnoise(vec3(q.x * 19., q.y * 13. - t * 8., q.z * 19.));
      // Eat ragged holes out of the tongues toward their tips.
      float body = 1.08 - h - (lick * .78 + fine * .36 - .4) * (.5 + h);
      if (body < .12) discard;
      outgoingLight = fireRamp(clamp(body * .93 - .12 + .2 * power, 0., 1.)) + totalEmissiveRadiance * .5;
    `,
  },
  Frost: {
    vertex: `
      float reach = length(position);
      float grow = sin(t * 2.1 + atan(position.z, position.x) * 3. + reach * 4.);
      transformed *= 1. + smoothstep(.12, .7, reach) * (.075 * grow + .24 * power);
    `,
    fragment: `
      float edge = pow(1. - abs(dot(normalize(vViewPosition), normal)), 1.7);
      float glint = pow(.5 + .5 * cos(dot(q, vec3(8., 6., 7.)) - t * 2.7), 22.);
      float vein = 1. - smoothstep(0., .055, abs(vnoise(q * 7.5 + vec3(0., t * .16, 0.)) - .5));
      outgoingLight = outgoingLight * .72 + vec3(.01, .07, .17) + edge * vec3(.24, .72, .95)
        + glint * vec3(.8, 1.1, 1.3) + vein * vec3(.16, .38, .5) * (.6 + power);
    `,
  },
  Volt: {
    vertex: `
      float reach = smoothstep(.12, .9, length(position.xy));
      float tick = floor(t * 17.);
      float kick = hash1(vec3(floor(length(position.xy) * 7.), tick, 3.)) - .5;
      float burst = step(.55, hash1(vec3(tick, 1., 7.))) + power;
      transformed += vec3(-position.y, position.x, 1.2 * kick) * reach * kick * .2 * burst;
    `,
    fragment: `
      float d = length(q.xy);
      float run = pow(.5 + .5 * sin(d * 11. - t * 24. + 2. * sin(t * 5.)), 5.);
      float flicker = .78 + .22 * hash1(vec3(floor(t * 21.), 4., 2.));
      outgoingLight = vColor.rgb * flicker * .95 + run * vec3(.95, .85, .5) * (.75 + power)
        + pow(1. - abs(normal.z), 2.) * vec3(.3, .1, .75) + totalEmissiveRadiance * .5;
    `,
  },
};
// The bodies hold the element in: magma seams, frost bloom, crawling current.
const bodies: Record<Element, string> = {
  Ember: `
    float hot = smoothstep(.3, .75, vColor.r);
    float churn = vnoise(q * 8. + vec3(0., -t * 1.1, t * .5));
    float seam = 1. - smoothstep(.0, .05, abs(vnoise(q * 6.2 + 4.) - .5));
    float beat = .72 + .28 * sin(t * 3.1 + q.z * 5.);
    outgoingLight = mix(outgoingLight + seam * fireRamp(.55 * beat + .4 * power) * (.75 + power),
      vColor.rgb * (.55 + churn * .75 + .5 * power) + outgoingLight * .25, hot);
  `,
  Frost: `
    float edge = pow(1. - abs(dot(normalize(vViewPosition), normal)), 2.2);
    float glint = pow(.5 + .5 * cos(dot(q, vec3(9., 7., 8.)) - t * 2.2), 26.);
    outgoingLight += edge * vec3(.1, .5, .74) + glint * vec3(.45, .75, .9) + vec3(.0, .03, .08) * (1. + 4. * power);
  `,
  Volt: `
    float lit = smoothstep(.45, .9, vColor.r);
    float tick = floor(t * 11.);
    float arc = 1. - smoothstep(0., .035, abs(vnoise(q * 7. + vec3(tick * 1.7, 0., tick)) - .5));
    arc *= step(.42 - .4 * power, hash1(vec3(tick, 2., 5.)));
    outgoingLight += lit * vColor.rgb * .5 + (1. - lit) * arc * vec3(.95, .72, 1.5)
      + pow(1. - abs(dot(normalize(vViewPosition), normal)), 2.4) * vec3(.24, .08, .62);
  `,
};
// How each body comes apart: embers climb away, ice bursts along its facets, a storm tears loose.
const partings: Record<Element, string> = {
  Ember: "transformed += vec3(sin(position.y * 9. + foeTime * 6.) * .16, .85 * gone, 0.) * gone;",
  Frost:
    "transformed += normal * gone * (.35 + 1.3 * hash1(floor(normal * 5.) + 2.)) - vec3(0., gone * gone * .7, 0.);",
  Volt: "transformed += (vec3(hash1(vec3(floor(position.y * 8.), floor(foeTime * 24.), 1.)) - .5, .2, 0.) + normal * .5) * gone * 1.1;",
};
const reaches: Record<string, string> = { LivingManePaint: ".74", LivingTorchPaint: ".52" };
// All of them share one fragment shader and pick from it by number: compiling one is far quicker than seven.
const elements: Element[] = ["Ember", "Frost", "Volt"];
const looks = choose("look", [...elements.map((e) => bodies[e]), ...elements.map((e) => living[e].fragment)]);
const burns = choose("mod(look, 3.)", ["edge = vec3(1.6, .5, .04);", "edge = vec3(.5, 1.1, 1.4);", "edge = vec3(1.4, 1.1, .4);"]);

/** Turns a dressed creature into a body with a restless element inside it. */
export class FoeSpirit {
  private clock = { value: Math.random() * 20 };
  private power = { value: 0 };
  private gone = { value: 0 };
  private halo: T.Sprite;
  private specks: T.InstancedMesh<T.OctahedronGeometry, T.MeshBasicMaterial>;
  private reduced = matchMedia("(prefers-reduced-motion: reduce)");

  constructor(
    body: T.Object3D,
    private element: Element,
  ) {
    const swaps = new Map<string, T.Material>();
    body.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      const alive = o.name.startsWith("Living");
      const key = alive ? (reaches[o.name] ?? "1.") : "";
      if (!swaps.has(key)) swaps.set(key, this.material(o.material as T.MeshStandardMaterial, alive, key));
      o.material = swaps.get(key)!;
    });
    this.halo = glow(palette[element], element === "Frost" ? 2.9 : 2.6, 0.4);
    this.halo.position.set(0, element === "Ember" ? 0.8 : 0.1, -0.45);
    this.specks = new T.InstancedMesh(
      shard,
      new T.MeshBasicMaterial({
        color: { Ember: 0xffa13c, Frost: 0xc8f8ff, Volt: 0xffe77c }[element],
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
      element === "Volt" ? 16 : 13,
    );
    this.specks.frustumCulled = false;
    this.specks.instanceMatrix.setUsage(T.DynamicDrawUsage);
    body.add(this.halo, this.specks);
  }

  private material(source: T.MeshStandardMaterial, alive: boolean, reach: string) {
    const { element } = this;
    const material = source.clone();
    material.roughness = element === "Frost" ? 0.24 : 0.6;
    if (alive) material.side = T.DoubleSide;
    material.customProgramCacheKey = () => ["foe", element, alive, reach].join();
    material.onBeforeCompile = (shader, renderer) => {
      source.onBeforeCompile(shader, renderer);
      Object.assign(shader.uniforms, { foeTime: this.clock, power: this.power, gone: this.gone,
        look: { value: elements.indexOf(element) + (alive ? 3 : 0) }, REACH: { value: Number(reach) || 1 } });
      const head = `uniform float foeTime, power, gone, look, REACH;\nvarying vec3 q;\n${noise}`;
      shader.vertexShader =
        head +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          q = position;
          { float t = foeTime; ${alive ? living[element].vertex : ""} }
          if (gone > 0.) { ${partings[element]} }`,
        );
      shader.fragmentShader =
        head +
        shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `{ float t = foeTime; ${looks} }
          if (gone > 0.) {
            float left = vnoise(q * (abs(look - 2.5) == 1.5 ? 4. : 9.) + 3.) - gone * 1.15 + .1;
            if (left < 0.) discard;
            vec3 edge = vec3(0.);
            ${burns}
            outgoingLight += smoothstep(.16, 0., left) * edge;
          }
          #include <opaque_fragment>`,
        );
    };
    return material;
  }

  update(f: Enemy, now: number, dt: number) {
    // Ice holds even fire still.
    const held = f.frozenUntil > now;
    this.clock.value += dt * (held ? 0.08 : this.reduced.matches ? 0.35 : 1);
    this.gone.value = 0;
    const t = this.clock.value;
    const coil = f.action === "tell" ? clamp(1 - f.timer / windup[f.kind], 0, 1) : 0;
    const burst = f.action === "strike" ? 1 - 0.7 * clamp(1 - f.timer / strikeTime[f.kind], 0, 1) : 0;
    const power = Math.max(coil * coil, burst);
    this.power.value += (power - this.power.value) * (1 - Math.exp(-dt * 16));
    const surge = this.power.value;
    this.halo.material.opacity =
      0.3 + 0.35 * surge + (this.element === "Volt" ? 0.16 * Math.max(0, sin(t * 23) * sin(t * 7)) : 0.07 * sin(t * 6));
    this.specks.visible = !this.reduced.matches;
    if (this.specks.visible) this.scatter(t, surge);
  }

  /** Plays the parting after a killing blow. k runs from 0 to 1. */
  part(k: number, dt: number) {
    this.clock.value += dt;
    this.gone.value = k;
    this.power.value = 1 - k;
    this.halo.material.opacity = 0.7 * (1 - k);
    this.specks.visible = !this.reduced.matches;
    if (this.specks.visible) this.scatter(this.clock.value, 1);
  }

  // Cinders leave the mane, snow orbits the bell, and arcs jump between wing tips.
  private scatter(t: number, surge: number) {
    const mesh = this.specks,
      n = mesh.count;
    if (this.element === "Volt") {
      const beat = Math.floor(t * 3.3);
      mesh.material.opacity = (t * 3.3) % 1 < 0.42 + 0.5 * surge ? 0.95 : 0;
      const side = beat % 2 ? 1 : -1;
      const ends = [
        [-0.95, 0.85, 0.95, 0.85],
        [side * 1, 0.38, side * 0.42, 0.98],
        [side * 0.62, -0.55, 0, -1.15],
      ][beat % 3];
      a.set(ends[0], ends[1], 0.1);
      for (let i = 0; i < n; i++) {
        const u = (i + 1) / n;
        const j = sin(PI * u) * 0.3 * sin((i + 1) * (i + 3) * 2.17 + Math.floor(t * 22) * 9);
        b.set(ends[0] + (ends[2] - ends[0]) * u + j, ends[1] + (ends[3] - ends[1]) * u + j * 1.4 - 0.2 * sin(PI * u), 0.12);
        along.subVectors(b, a);
        node.position.copy(a).addScaledVector(along, 0.5);
        const r = 0.014 + 0.012 * surge;
        node.scale.set(r, along.length() * 0.7, r);
        node.quaternion.setFromUnitVectors(up, along.normalize());
        node.updateMatrix();
        mesh.setMatrixAt(i, node.matrix);
        a.copy(b);
      }
    } else {
      const fire = this.element === "Ember";
      for (let i = 0; i < n; i++) {
        const seed = i * 2.4;
        const age = (t * (fire ? 0.95 : 0.42) + i * 0.618) % 1;
        if (fire)
          node.position.set(0.26 * cos(seed) + 0.1 * sin(t * 4 + seed), 0.7 + (0.95 + 0.4 * surge) * age, 0.05 - 0.5 * (i / n) - 0.35 * age);
        else {
          const angle = seed + t * (1.1 + 2 * surge);
          const r = 0.55 + 0.45 * sin(PI * age);
          node.position.set(r * cos(angle), 0.75 - 1.5 * age, r * sin(angle));
        }
        const r = (0.021 + 0.009 * sin(seed) + 0.012 * surge) * sin(PI * age);
        node.rotation.set(0, seed + t, fire ? 0.3 * sin(seed + t * 3) : seed + t);
        node.scale.set(r, r * (fire ? 2.4 : 1.3), r);
        node.updateMatrix();
        mesh.setMatrixAt(i, node.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}
