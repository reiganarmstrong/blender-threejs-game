import * as T from "three";
import { noise } from "./ElementNoise";
import { choose } from "./Wonder";
import type { Power } from "./Simulation";

export const order: Power[] = ["Ember", "Frost", "Volt", "Dark"];
// One set of numbers drives every surface of him, so a change of power sweeps through all of them together.
export const look = {
  time: { value: 0 },
  was: { value: 0 }, // The power he is leaving, as an index into `order`,
  now: { value: 0 }, // the one he is taking up,
  turn: { value: 1 }, // and how far the change has climbed through him.
  surge: { value: 0 }, // Tells and blows burn brighter.
  gloom: { value: 0 },
  flash: { value: 0 },
  gone: { value: 0 }, // The regalia falls away once the mane is off.
  small: { value: 0 }, // 1 when he is the little one.
  ground: { value: -99 }, // While he sinks, nothing of him shows below this height.
};
const uniforms = Object.keys(look).map((name) => `uniform float ${name};`).join("\n");

// Cut a shader off at the ground. Works from the position every one of them ends up with.
export function bury(shader: { vertexShader: string; fragmentShader: string }) {
  shader.vertexShader = shader.vertexShader
    .replace("void main() {", "varying float level;\nvoid main() {")
    .replace(/gl_Position = projectionMatrix \* (.+?);|#include <project_vertex>/, (whole, place) =>
      (place ? `vec4 seen = ${place}; gl_Position = projectionMatrix * seen;` : `${whole} vec4 seen = mvPosition;`) + " level = dot(viewMatrix[1].xyz, seen.xyz - viewMatrix[3].xyz);");
  shader.fragmentShader = shader.fragmentShader.replace("void main() {", "varying float level;\nvoid main() {\n  if (level < ground) discard;");
  return shader;
}

export const powers = /* glsl */ `
  ${uniforms}
  ${noise}
  vec3 tint(float id) {
    return id < .5 ? vec3(1.3, .4, .045) : id < 1.5 ? vec3(.3, .8, 1.25) : id < 2.5 ? vec3(1.25, .9, .16) : vec3(.52, .2, 1.2);
  }
  // What each power looks like where it breaks through him. m is how deep the spot is in the seam.
  vec3 essence(float id, vec3 q, float m) {
    if (id < .5) return fireRamp(clamp(m * (.42 + .72 * vnoise(q * 5. + vec3(0., -time * 1.8, time * .6))) + .22 * surge, 0., 1.)) * 1.15;
    if (id < 1.5) {
      float glint = pow(.5 + .5 * cos(dot(q, vec3(6., 5., 6.)) - time * 2.4), 18.);
      return mix(vec3(.03, .22, .8), vec3(.62, 1.05, 1.25), m) + glint * vec3(.7, .9, 1.);
    }
    if (id < 2.5) {
      float run = pow(.5 + .5 * sin(q.y * 9. + q.x * 5. - time * 15. + 2. * sin(time * 5.)), 5.);
      return mix(vec3(.42, .12, 1.), vec3(1.25, .92, .2), smoothstep(.2, .7, m)) * (.55 + .9 * run) + run * vec3(.4, .4, .3);
    }
    return mix(vec3(.12, .025, .36), vec3(.74, .46, 1.45), m * (.4 + .8 * vnoise(q * 3. + vec3(time * .2, -time * .8, 0.))));
  }
  // The new power climbs out of the clasp at his throat.
  float climbed(vec3 q) {
    return turn > .999 ? 1. : smoothstep(0., .3, turn * 2.1 - .2 - length(q - vec3(0., -1., .8)) * .4 - .4 * vnoise(q * 3.));
  }
  vec3 wield(vec3 q, float m) {
    float k = climbed(q);
    vec3 c = k < 1. ? mix(essence(was, q, m), essence(now, q, m), k) : essence(now, q, m);
    return c + tint(now) * 5. * k * (1. - k) * (.25 + m);
  }
  vec3 hue() { return mix(tint(was), tint(now), turn); }
`;

// Painted, lit surfaces. `m` is how much power shows at a spot; the rest runs before the night falls on him.
// They share one fragment shader and pick from it by number, which compiles far quicker than nine of them.
const coats = {
  skin: `
    float spot = pow(max(0., dot(normal, normalize(vec3(-.3, .8, .55)))), 26.);
    outgoingLight += vec3(1., .74, .5) * spot * .42 * smoothstep(.4, 1., q.y); // that polish
    float blush = exp(-pow((abs(q.x) - .62) / .2, 2.) - pow((q.y + .3) / .14, 2.)) * smoothstep(.2, .6, q.z);
    outgoingLight = mix(outgoingLight, outgoingLight * 1.35 + vec3(.05, .02, .015) + blush * vec3(.3, .04, .06), small);
    m = m * m * (.5 + .6 * surge) * .8;`,
  // The cuts close over once the dark has left him.
  inlay: "if (small > .02 && vnoise(q * 9.) < small * 1.3) discard;",
  plain: "m = 0.;",
  bark: "m *= .55 + .45 * vnoise(q * 4. + time * .6);",
  gilt: "m *= .5 * (1. - small);",
  leaf: "m = 0.; outgoingLight += vColor.rgb * vColor.a * .7;",
  hand: `
    m = max(m, smoothstep(.72, 1.9, q.y) * (.24 + .5 * surge) * smoothstep(.3, .75, vnoise(q * vec3(7., 3.5, 7.) - vec3(0., time * 1.4, 0.))));
    if (q.y < -.06 && vnoise(vec3(q.xz * 6., q.y * 4. + time * 1.5)) < smoothstep(-.05, -.34, q.y)) discard;`,
  roots: `
    m = 0.;
    float u = vColor.a, frays = vnoise(vec3(q.xz * 5., q.y * 3. + time * 1.6));
    if (frays < u * 1.25 - .32) discard;
    outgoingLight = mix(outgoingLight, vec3(.012, .004, .03), u * .8) + hue() * smoothstep(.12, 0., frays - (u * 1.25 - .32)) * step(.2, u) * .55;`,
};
interface Coat { key: string; kind: keyof typeof coats; head?: string; bend?: string; rough?: number; extra?: Record<string, { value: unknown }> }
// `bend` moves `transformed`.
export function coat({ key, kind, head = "", bend = "", rough = 0.62, extra = {} }: Coat) {
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: rough, side: T.DoubleSide });
  material.customProgramCacheKey = () => "unhaired-" + key;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, look, extra, { kind: { value: Object.keys(coats).indexOf(kind) } });
    shader.vertexShader = `varying vec3 q;\n${powers}\n${head}\n` + shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>\nq = position;\n${bend}`);
    shader.fragmentShader = `varying vec3 q;\nuniform float kind;\n${powers}\n` + shader.fragmentShader.replace("#include <opaque_fragment>", `
      float m = vColor.a;
      float edge = pow(1. - abs(dot(normalize(vViewPosition), normal)), 2.6);
      ${choose("kind", Object.values(coats))}
      // Lit from below by whatever he is wielding, and from behind by the eclipse.
      outgoingLight += hue() * edge * (.32 + .5 * surge) * smoothstep(.7, -.6, normal.y) * (1. - small);
      outgoingLight += vec3(.34, .14, .6) * edge * smoothstep(-.2, 1., normal.y) * (1. - small) * .55;
      // A blow lights him up. In the dark it catches only his edges, like a flash behind him.
      vec3 night = outgoingLight * vec3(.05, .04, .1) + edge * mix(vec3(.3, .12, .85), vec3(.62, .66, 1.1), smoothstep(-.3, .9, normal.y)) * .95;
      outgoingLight = mix(outgoingLight, night, gloom * (1. - small));
      outgoingLight = mix(outgoingLight, wield(q, m), clamp(m * (1.05 + .3 * surge), 0., 1.) * (1. - small));
      outgoingLight = outgoingLight * (1. + flash * vec3(1.5, 1.05, .55) * (1. - .8 * gloom)) + vec3(1.25, .82, .34) * flash * (.85 * edge + (.05 + .3 * smoothstep(.2, 1., normal.y)) * (1. - .8 * gloom));
      if (gone > 0.) {
        float left = vnoise(q * 5. + 3.) * .7 + vnoise(q * 13.) * .3 - gone * 1.1 + .05;
        if (left < 0.) discard;
        outgoingLight += smoothstep(.14, 0., left) * vec3(1.5, 1., .5);
      }
      #include <opaque_fragment>`);
    bury(shader);
  };
  return material;
}

// Smoke and light in one layer: rgb is what it adds, alpha is how much it hides.
export function veil(extra: Record<string, { value: unknown }>, vertexShader: string, fragmentShader: string, side: T.Side = T.FrontSide) {
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false, side,
    blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendEquation: T.AddEquation,
    uniforms: { ...look, ...extra },
    ...bury({ vertexShader: powers + vertexShader, fragmentShader: powers + fragmentShader }),
  });
}

// The element itself, grown out of his mantle and his broken crown. A vertex colour's alpha runs from root to tip.
const growing = [
  { bend: `transformed.x += a * (.1 + .06 * surge) * sin(time * 8.5 - position.y * 7. + position.z * 6.);
      transformed.y += a * (.16 * (vnoise(vec3(position.xz * 4., time * 3.4)) - .3) + .3 * surge * a);
      transformed.z += a * .07 * sin(time * 6.3 - position.y * 8. + position.x * 7.);`,
    paint: `float lick = vnoise(vec3(q.x * 6., q.y * 4. - time * 5., q.z * 6.)), fine = vnoise(vec3(q.x * 14., q.y * 9. - time * 8., q.z * 14.));
      float body = 1.1 - a - (lick * .8 + fine * .4 - .42) * (.5 + a);
      if (body < .12 + (1. - gate)) discard;
      outgoingLight = fireRamp(clamp(body * .92 - .08 + .22 * surge, 0., 1.));` },
  { bend: `transformed += normalize(position * vec3(1., .3, 1.)) * a * (.03 * sin(time * 2. + position.x * 5.) + .2 * surge * a);`,
    paint: `float edge = pow(1. - abs(dot(normalize(vViewPosition), normal)), 1.5);
      float glint = pow(.5 + .5 * cos(dot(q, vec3(7., 5., 6.)) - time * 2.6), 20.);
      float vein = 1. - smoothstep(0., .05, abs(vnoise(q * 6. + vec3(0., time * .15, 0.)) - .5));
      if (gate + .2 * vnoise(q * 9.) < a) discard;
      outgoingLight = outgoingLight * .62 + vec3(.01, .09, .24) + edge * vec3(.3, .78, 1.) + glint * vec3(.8, 1.1, 1.3) + vein * vec3(.12, .34, .5) * (.6 + surge);` },
  { bend: `float tick = floor(time * 16.);
      float kick = hash1(vec3(floor(position.x * 3.), floor(position.y * 5.), tick)) - .5;
      transformed.xy += vec2(kick, hash1(vec3(tick, floor(position.x * 4.), 2.)) - .5) * (.1 + .22 * surge);`,
    paint: `float beat = hash1(vec3(floor(time * 13.), floor(q.x * 2.), floor(q.z * 2.)));
      if (gate * 1.2 < beat * (.9 - .5 * surge) + .25) discard;
      float run = pow(.5 + .5 * sin(q.y * 11. - time * 24.), 4.);
      outgoingLight = vColor.rgb * (.85 + .4 * beat) + run * vec3(.9, .8, .5) + pow(1. - abs(normal.z), 2.) * vec3(.3, .1, .8);` },
  { bend: `transformed.x += a * (.17 * sin(time * 1.7 - a * 4. + position.z * 4.) + .08 * sin(time * 3.1 + position.y * 5.));
      transformed.z += a * .15 * cos(time * 1.4 - a * 3. + position.x * 4.);
      transformed.y += a * a * .32 * surge;`,
    paint: `float edge = pow(1. - abs(dot(normalize(vViewPosition), normal)), 1.8);
      if (gate + .25 * vnoise(q * 7.) - .1 < a) discard;
      outgoingLight = vec3(.012, .004, .03) + edge * mix(vec3(.3, .1, .85), vec3(.85, .7, 1.5), a) + a * a * vec3(.35, .18, .8) * (.7 + .5 * sin(time * 3. + q.x * 4.));` },
];
export function sprouting(power: number, grown: { value: number }) {
  // Ice alone has facets, so it keeps a shader to itself.
  const { bend, paint } = growing[power], soft = growing.filter((_, i) => i !== 1).map((g) => g.paint);
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: power === 1 ? 0.2 : 0.6, flatShading: power === 1, side: T.DoubleSide });
  material.customProgramCacheKey = () => "unhaired-grown" + power;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, look, { gate: grown, kind: { value: power > 1 ? power - 1 : 0 } });
    shader.vertexShader = `varying vec3 q; varying float a;\nuniform float gate;\n${powers}\n` + shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      q = position; a = color.a;
      ${bend}
      transformed *= .8 + .2 * gate;`);
    shader.fragmentShader = `varying vec3 q; varying float a;\nuniform float gate, kind;\n${powers}\n` + shader.fragmentShader.replace("#include <opaque_fragment>", `${power === 1 ? `{ ${paint} }` : choose("kind", soft)}\n#include <opaque_fragment>`);
    bury(shader);
  };
  return material;
}
