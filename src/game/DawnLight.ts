import * as T from "three";
import { spare } from "./Eclipse";
import { noise } from "./ElementNoise";

// The living stuff of the dawn form. Every shader here shares one clock and one set of winds.
export const winds = {
  t: { value: 0 },
  stream: { value: 0 }, // How fast she runs.
  rise: { value: 0 }, // Above 0 she falls and everything lifts.
  trail: { value: 1 }, // 1 to -1 as the hair swings round after a turn.
  foot: { value: 0 }, // The ground, which cloth and hair settle on and never sink through.
};
export type Kind = "hair" | "mane" | "gown" | "crown" | "wing" | "blade";

// How each kind moves. `w` grows from 0 at the root to 1 at the tip.
const sway: Record<Kind, string> = {
  hair: `
    float wave = sin(t * 2.1 - u * 5.2 + ph);
    float swing = 1. - trail * trail;
    p.x += ((.03 + .055 * stream) * wave + .2 * swing * u) * w;
    p.z += (-(.05 + .5 * stream + .14 * max(0., rise)) * trail + .045 * cos(t * 1.6 - u * 4. + ph)) * w;
    p.y += (.34 * stream + .72 * rise + .03 * sin(t * 1.5 + ph * 1.7)) * w;`,
  mane: `
    vec2 out_ = normalize(spine.xy - vec2(0., .5) + 1e-4);
    p.xy += out_ * (.02 * sin(t * 5.1 - u * 5. + ph) + .012 * sin(t * 8.3 + ph * 3.)) * w * (1. + stream);
    p.z -= (.03 * sin(t * 3.4 - u * 4. + ph) + .16 * stream) * w;
    p.y += (.16 * rise + .05 * stream) * w;`,
  gown: `
    vec2 out_ = normalize(spine.xz + 1e-4);
    float free = .16 + .84 * smoothstep(.9, .55, spine.y);
    float back = smoothstep(.1, -.5, spine.z);
    p.xz += out_ * w * free * (flare + .022 * sin(t * 2.6 - u * 4. + ph) * (1. + 2. * stream));
    p.z -= w * free * stream * (.05 + .16 * back);
    p.y += w * free * (.1 * stream * back + .3 * rise + .35 * flare);`,
  crown: `
    p += (p - spine) * .06 * sin(t * 1.7 + ph) * w;`,
  wing: `
    float turn_ = (1. - spread) * (-1.62 + .11 * order * 6. - (1.12 - 2.2 * order)) + .035 * sin(t * 1.9 - order * 5.);
    float c_ = cos(turn_), s_ = sin(turn_) * side;
    p.xy = mat2(c_, s_, -s_, c_) * p.xy;
    N.xy = mat2(c_, s_, -s_, c_) * N.xy;
    p.z += (bend + .03 * sin(t * 2.3 - u * 3. + ph)) * w;`,
  blade: "",
};

export class DawnMaterial extends T.ShaderMaterial {
  constructor(readonly kind: Kind) {
    super({
      vertexColors: true,
      side: T.DoubleSide,
      transparent: kind === "wing",
      depthWrite: kind !== "wing",
      uniforms: {
        ...winds,
        grow: { value: 0 },
        flash: { value: 0 },
        flare: { value: 0 },
        spread: { value: 1 },
        bend: { value: 0 },
        side: { value: 1 },
      },
      vertexShader: `
      attribute vec3 spine;
      uniform float t, stream, rise, trail, foot, grow, flare, spread, bend, side;
      varying vec3 n, q, c;
      varying vec2 st;
      varying float reach, seed;
      void main() {
        float u = uv.x, order = color.a;
        // Each piece waits its turn, then draws itself out from the root with a narrowing tip.
        reach = clamp((grow * 1.5 - order) / .5, 0., 1.);
        reach = reach * reach * (3. - 2. * reach);
        vec3 p = mix(spine, position, smoothstep(0., .34, reach * 1.34 - u) * (1. + .5 * sin(3.1416 * reach)));
        float w = u * u, ph = order * 37. + spine.x * 2.;
        vec3 N = normal;
        ${sway[kind]}
        vec4 world = modelMatrix * vec4(p, 1.);
        float low = foot + .035 + .1 * fract(order * 7.);
        if (world.y < low + .14) world.y = low + .14 * exp((world.y - low - .14) / .14);
        c = color.rgb;
        st = uv;
        q = p;
        seed = order;
        n = normalize(normalMatrix * N);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
      fragmentShader: `
      uniform float t, grow, flash;
      varying vec3 n, q, c;
      varying vec2 st;
      varying float reach, seed;
      ${noise}
      void main() {
        float front = reach * 1.34 - st.x;
        if (reach <= 0. || front < 0.) discard;
        vec3 m = normalize(n) * (gl_FrontFacing ? 1. : -1.);
        float sky = .5 + .5 * dot(m, normalize(vec3(-.35, .75, .55)));
        float rim = pow(1. - abs(m.z), 2.2);
        float across = abs(st.y * 2. - 1.);
        float alpha = 1.;
        vec3 gold = vec3(1.1, .72, .25), col;
        // Light wells up from the root and runs out to the tip, a little at a time.
        float run = fract(st.x * .8 - t * .23 + seed * 3.7);
        float pulse = exp(-pow((run - .5) * 7., 2.));
        ${
          kind === "hair" || kind === "mane"
            ? `
        float fibre = vnoise(vec3(st.y * 9., st.x * 2.6 - t * .5, seed * 31.));
        float fine = vnoise(vec3(st.y * 24., st.x * 5. - t * .9, seed * 17.));
        col = c * (.3 + .82 * sky * sky) * (.55 + .5 * fibre + .4 * fine);
        col += c * rim * .55;
        col += c * pulse * (.35 + .8 * fine) + gold * pulse * pow(fine, 3.) * st.x * .9;
        // A soft band of shine, broken by the strands.
        col += vec3(1., .72, .6) * pow(max(0., dot(m, normalize(vec3(-.2, .62, .75)))), 16.) * (.08 + .3 * fine) * (.35 + st.x);`
            : kind === "wing"
              ? `
        float rib = exp(-across * 26.);
        float vein = smoothstep(.86, 1., sin((st.x * 15. - across * 5.5) * 3.1416)) * (1. - across) * .8;
        float glass = vnoise(vec3(st.x * 4. - t * .3, across * 3., seed * 9.));
        float edge = smoothstep(.8, .97, across);
        col = c * (.5 + .45 * sky + .35 * glass) + c * pulse * .45;
        col = mix(col, vec3(1., .66, .36), clamp(rib + vein * .55 + edge * .8, 0., 1.));
        col += gold * pulse * (rib + edge) * .7;
        // Clear between the veins, like a leaf held up to the sun.
        alpha = clamp(.5 + .3 * st.x + rib + vein * .4 + edge * .5 + .2 * pulse, 0., .96);`
              : kind === "blade"
                ? `
        float lum = dot(c, vec3(.3, .5, .2));
        float grain = vnoise(vec3(q * 9. - vec3(0., t * .7, t * .7)));
        // Embers of sunrise move under a clear skin, and the edges are keen.
        float keen = smoothstep(.7, 1., across) * step(.02, c.b);
        col = c * (.34 + .62 * sky) * (.62 + .7 * grain) + c * lum * pulse * .5;
        // Fine veins run up it to the tip.
        float vein = smoothstep(.8, 1., sin((st.x * 11. - across * 3.4 - t * .12) * 3.1416)) * (1. - across) * smoothstep(.05, .2, st.x);
        col += (gold * .5 + c * .3) * vein * (.45 + .55 * grain);
        col += rim * mix(vec3(.9, .24, .3), gold, lum) * .3 + vec3(1., .86, .6) * keen * .45;
        col += pow(max(0., dot(m, normalize(vec3(-.3, .6, .75)))), 30.) * .3;`
                : `
        // Petals are thin: they glow where light comes through, and are bound in gold thread.
        float rib = pow(abs(sin((st.y - .5) * (15. - 8. * st.x))), 10.) * (1. - st.x * .7);
        float silk = vnoise(vec3(st.y * 5., st.x * 3.4, seed * 23.));
        col = c * (.32 + .8 * sky * sky) * (.82 + .36 * silk);
        col = mix(col, col * vec3(.8, .52, .66), rib * .35);
        col += c * c * (.3 + .35 * rim) + c * pulse * .28;
        float hem = smoothstep(.82, .93, across) * smoothstep(.02, .2, st.x);
        col = mix(col, vec3(1., .7, .28) * (.62 + .62 * sky) + vec3(.7, .6, .35) * pow(silk, 2.) * pulse, hem);
        // Dew that catches the sun for a moment.
        vec2 cell = vec2(st.y * 6., st.x * 9.), id = floor(cell);
        float spark = step(.8, hash1(vec3(id, seed * 40.))) * exp(-dot(fract(cell) - .5, fract(cell) - .5) * 60.);
        col += vec3(1., .9, .66) * spark * pow(.5 + .5 * sin(t * 2.3 + hash1(vec3(id, 5.)) * 60.), 6.) * .9;`
        }
        // The growing tip burns brightest.
        col += (gold + .25) * exp(-front * 13.) * (1. - reach) * 2.2;
        col += c * vec3(1.3, .9, .55) * flash * (.35 + rim);
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }`,
    });
    spare(this);
  }
}

export type Role = "coat" | "hat" | "hair" | "arm" | "leg" | "face" | "bloom" | "stick" | "hound";
// How each part of the everyday pair is remade. `src` is its painted colour, `local` its place on the joint.
const remade: Record<Role, string> = {
  coat: `
    if (src.b > src.r) {
      // Her blue coat becomes the sky itself: night at the collar, first light at the hem.
      float y = local.y;
      c = mix(vec3(.95, .36, .2), vec3(.72, .09, .24), smoothstep(.44, .6, y));
      c = mix(c, vec3(.27, .035, .28), smoothstep(.58, .82, y));
      c = mix(c, vec3(.045, .025, .19), smoothstep(.8, 1.04, y));
      vec3 cell = local * 17., id = floor(cell);
      float star = step(.82, hash1(id)) * exp(-dot(fract(cell) - .5, fract(cell) - .5) * 34.);
      c += vec3(1., .82, .62) * star * smoothstep(.62, .84, y) * (.6 + .8 * sin(t * 2. + hash1(id + 3.) * 50.));
    } else c = src * 1.12 + vec3(.05, .01, .0);`,
  hat: `
    if (local.y > .138 && src.r > .14) {
      // The beret stays a knitted beret, in pearl over a rose-gold band.
      c = mix(vec3(.62, .09, .14), vec3(.92, .34, .26), smoothstep(.2, .33, local.y + src.b * .1));
      c = mix(c, vec3(1., .66, .42), smoothstep(.3, .52, local.y));
    } else if (src.r < .06) c = vec3(.08, .02, .075);
    else c = src;`,
  hair: `
    float u = clamp(-local.y / .8, 0., 1.);
    c = mix(vec3(.045, .012, .05), vec3(.22, .018, .11), smoothstep(.1, .5, u));
    c = mix(c, vec3(.72, .06, .16), smoothstep(.45, .9, u));`,
  arm: `c = src.r > .8 && src.g > .6 ? mix(vec3(1., .52, .44), vec3(1., .86, .68), smoothstep(-.3, 0., local.y)) : src * 1.06;`,
  leg: `
    float lum = dot(src, vec3(.4, .4, .2));
    c = src.b > src.r ? vec3(.17, .03, .2) : mix(vec3(.5, .06, .17), vec3(1., .74, .4), smoothstep(.03, .3, lum));`,
  face: `c = src.r > .2 && src.r < .5 && src.b < .08 ? vec3(1., .5, .1) : src;`,
  bloom: `c = src * 1.1;`,
  stick: `c = src;`,
  hound: `
    float grey = 1. - smoothstep(.02, .09, max(src.r, max(src.g, src.b)) - min(src.r, min(src.g, src.b)));
    if (grey > .5) c = mix(vec3(.028, .011, .036), vec3(.125, .047, .1), smoothstep(.02, .14, src.g));
    else if (src.r < .2 && src.b < .06 && src.r > .1) c = vec3(1., .46, .08);
    else {
      // The sweater holds its stripes, and the morning runs along them.
      float ripple = pow(.5 + .5 * sin(local.z * 9. - t * 2.6), 5.);
      c = pow(src, vec3(1.12)) * (1.02 + .5 * ripple) + vec3(.12, .045, .01) * ripple;
    }`,
};

// Light climbs through the everyday paint. `seam` is how far it has come along `axis`.
export interface Kindling {
  axis: { value: T.Vector4 };
  seam: { value: number };
  lit: { value: number };
  gloom: { value: number };
  ground: { value: number };
}
export const kindling = (): Kindling => ({ axis: { value: new T.Vector4(0, 1, 0, 0) }, seam: { value: -9 }, lit: { value: 0 }, gloom: { value: 0 }, ground: { value: 0 } });
export function kindle(plain: T.MeshStandardMaterial, role: Role, u: Kindling) {
  const material = plain.clone(),
    key = plain.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "dawn-" + role;
  material.onBeforeCompile = (shader, renderer) => {
    plain.onBeforeCompile(shader, renderer);
    Object.assign(shader.uniforms, u, { t: winds.t });
    const both = "varying vec3 dawnAt, dawnLocal;\n";
    shader.vertexShader =
      both +
      (role === "hair" ? "uniform float ground;\n" : "") +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        role === "hair"
          ? `
        // Her hair rests on the ground when she kneels.
        vec4 fall = modelMatrix * vec4(transformed, 1.);
        dawnLocal = position; dawnAt = fall.xyz;
        if (fall.y < ground + .15) fall.y = ground + .03 + .12 * exp((fall.y - ground - .15) / .12);
        vec4 mvPosition = viewMatrix * fall;
        gl_Position = projectionMatrix * mvPosition;`
          : "dawnLocal = position; dawnAt = (modelMatrix * vec4(transformed, 1.)).xyz;\n#include <project_vertex>",
      );
    shader.fragmentShader =
      both +
      `uniform vec4 axis; uniform float seam, lit, gloom, t;\n${noise}\n` +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
        // In the black the pair keep a little colour of their own, the sweater most of all.
        float night = smoothstep(.5, 1., gloom);
        outgoingLight *= 1. - .86 * night;
        outgoingLight += diffuseColor.rgb * vec3(.8, .92, 1.15) * night * ${role === "hound" ? "(.1 + .62 * smoothstep(.12, .4, max(vColor.r, vColor.g) - min(vColor.r, vColor.b)))" : ".17"} * (.4 + .6 * normal.y * normal.y + .3 * normal.x);
        if (lit > 0.) {
          vec3 src = vColor.rgb, local = dawnLocal, c;
          ${
            role === "stick"
              ? "float d = 1.3 - dot(local.yz, vec2(.64, .768)); d += .3;"
              : "float d = dot(dawnAt, axis.xyz) - axis.w;"
          }
          d += .09 * (vnoise(dawnAt * 7. + vec3(0., -t * 1.4, 0.)) - .5);
          ${role === "stick" ? "if (d < seam) discard;" : ""}
          float k = smoothstep(.07, -.07, d - seam);
          ${remade[role]}
          float weave = clamp(diffuseColor.g / max(vColor.g, .001), .6, 1.4);
          float skyLit = .5 + .5 * dot(normal, normalize(vec3(-.35, .75, .55)));
          float edgeLit = pow(1. - max(0., dot(normalize(vViewPosition), normal)), 2.6);
          vec3 self = c * (.36 + .84 * skyLit * skyLit) * weave;
          self += edgeLit * ${role === "hound" ? "vec3(1., .38, .26) * .34" : role === "hair" ? "vec3(1., .3, .3) * .4" : role === "face" || role === "hat" ? "vec3(1., .42, .3) * .2" : "vec3(1., .5, .3) * .4"};
          outgoingLight = mix(outgoingLight, self + totalEmissiveRadiance * .5, k);
          outgoingLight += vec3(1.5, .86, .4) * exp(-abs(d - seam) * 15.) * min(1., lit * 12.) * min(1., (1. - lit) * 12.);
        }
        #include <opaque_fragment>`,
      );
  };
  return spare(material);
}
