import * as T from "three";
import { spare } from "./Eclipse";
import { noise } from "./ElementNoise";
import { winds } from "./DawnLight";

const plane = new T.PlaneGeometry(2, 2);
type Look = "crescent" | "beam" | "wreath" | "print" | "streak";
// Rose at the edges, gold inside, white at the heart. The same light in every stroke.
const light = `
  vec3 firstLight(float h) {
    vec3 c = mix(vec3(.5, .03, .2), vec3(1., .2, .3), smoothstep(0., .3, h));
    c = mix(c, vec3(1.05, .58, .2), smoothstep(.25, .62, h));
    return mix(c, vec3(1.1, 1.02, .8), smoothstep(.6, 1., h));
  }`;
const looks: Record<Look, string> = {
  // A young moon of light: a keen outer edge, petals and threads trailing off the inside.
  crescent: `
    float r = length(p), a = atan(p.y, p.x) / 1.75;
    float body = 1. - a * a;
    float back = length(p + vec2(.34 + .16 * age, 0.));
    float cut = max(0., body) * (1. - .2 * age);
    float skin = smoothstep(0., .03, .93 - r) * smoothstep(0., .05, back - .9 + .12 * age);
    float keen = exp(-abs(r - .91) * mix(30., 60., big)) * smoothstep(0., .25, body);
    float silk = vnoise(vec3(a * 6., r * 11. - age * 5., seed)) * .6 + vnoise(vec3(a * 17., r * 25. - age * 9., seed)) * .4;
    float haze = exp(-max(0., .9 - r) * 6.5) * step(r, .93) * smoothstep(0., .6, body) * smoothstep(.2, .8, silk + .25);
    // Petals torn from the inner edge.
    vec2 cell = vec2(a * mix(7., 15., big), r * mix(5., 10., big) + age * 3.), id = floor(cell), f = fract(cell) - .5;
    float turn = hash1(vec3(id, seed)) * 6.3 + age * 5.;
    f = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * f;
    float petal = step(.55, hash1(vec3(id, seed + 4.))) * smoothstep(.0, .06, .19 * (1. - pow(abs(f.y) * 2.6, 2.)) - abs(f.x)) * smoothstep(.96, .8, r) * smoothstep(.3, .6, r) * smoothstep(0., .4, body);
    // White at the edge, then gold, then a rose veil combed into threads.
    float deep = exp(-max(0., .93 - r) * 6.5);
    float comb = pow(.5 + .5 * sin(r * mix(44., 90., big) + silk * 7. + a * 3.), 5.);
    float heat = skin * cut * (.12 + .7 * deep * (.6 + .6 * silk) + .3 * comb) + keen;
    float gone = smoothstep(.35, 1., age);
    float burn = smoothstep(gone - .1, gone + .15, silk * .8 + .25 * body);
    alpha = clamp(skin * cut * (.22 + .85 * deep + .4 * comb + .3 * silk) + keen + haze * .4 + petal * .9, 0., 1.) * burn * smoothstep(0., .08, age) * (1. - smoothstep(.8, 1., age));
    col = firstLight(clamp(heat + haze * .3, 0., 1.)) ;
    col = mix(col, vec3(1., .62, .55), petal * (1. - skin) * .8);`,
  // Three ribbons of light wound round a bright heart, thickest where they meet the dark.
  beam: `
    float x = (p.x * .5 + .5) * size.x, y = p.y * size.y;
    float tip = size.x - x;
    float wide = (.16 + .34 * smoothstep(0., 2.5, x)) * (1. + .16 * sin(x * 2.4 - t * 17.)) * age;
    float core = exp(-pow(y / (wide * .62), 2.));
    float strands = 0.;
    for (int k = 0; k < 4; k++) {
      float f = float(k);
      float a = x * (1.5 + f * .21) - t * (9. + f) + f * 1.57;
      float at = sin(a) * wide * (1.7 + .35 * sin(x * .7 + f));
      strands += exp(-abs(y - at) * (26. - 3. * f)) * (.55 + .45 * cos(a));
    }
    float mist = exp(-abs(y) / (wide * 1.9)) * (.35 + .8 * vnoise(vec3(x * 1.5 - t * 9., y * 3., seed)));
    vec2 cell = vec2(x * 1.6 - t * 5., y * 2.6), id = floor(cell), f = fract(cell) - .5;
    float turn = hash1(vec3(id, 2.)) * 6.3 + t * 3.;
    f = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * f;
    float petal = step(.7, hash1(vec3(id, 1.))) * smoothstep(.0, .06, .13 * (1. - pow(abs(f.y) * 3.2, 2.)) - abs(f.x)) * exp(-abs(y) * 1.4);
    float ends = smoothstep(0., .3, x) * smoothstep(0., .25, tip);
    float heat = core * (.5 + .75 * vnoise(vec3(x * 1.9 - t * 13., y * 5., 3.))) + exp(-pow(y / (wide * .24), 2.)) * .45 + strands * .55 + mist * .4;
    col = firstLight(clamp(heat, 0., 1.));
    col = mix(col, vec3(1., .55, .5), petal * (1. - core));
    alpha = clamp(core + strands * .7 + mist * .55 + petal * .8, 0., 1.) * ends * age;`,
  // A flower of light that opens round her and lets go.
  wreath: `
    float r = length(p), a = atan(p.y, p.x) + age * .7;
    float open = smoothstep(0., .4, age);
    alpha = 0.; col = vec3(0.);
    for (int k = 0; k < 3; k++) {
      float n = 15. - 4. * float(k), R = (.82 - .21 * float(k)) * (.3 + .7 * open) + .12 * age;
      float s = (fract(a * n / 6.2832 + .5 * float(k)) - .5) * 6.2832 / n * r;
      float u = (r - R * .55) / (R * .55);
      float w = (.135 - .02 * float(k)) * sin(3.1416 * clamp(pow(max(u, 0.), .8), 0., 1.));
      float inside = smoothstep(0., .02, w - abs(s)) * step(0., u) * step(u, 1.);
      float silk = vnoise(vec3(s * 30., u * 3. - age * 3., float(k) * 5. + floor(a * n / 6.2832 + .5 * float(k))));
      float rim = inside * exp(-(w - abs(s)) * 55.) * .5;
      float body = inside * (.08 + .5 * u * u * (.4 + silk));
      alpha += body + rim;
      col += mix(vec3(.9, .04, .15), vec3(1., .27, .11), u * u + .3 * silk) * body * 1.1 + vec3(1., .4, .16) * rim;
    }
    float glow = exp(-r * r * 5.) * (1. - open) * 1.5;
    col += vec3(1., .4, .16) * glow; alpha += glow;
    col /= max(alpha, .001);
    alpha *= smoothstep(0., .1, age) * (1. - smoothstep(.45, 1., age));`,
  // One paw: a pad, four toes, and a glow that sinks into the moss.
  print: `
    float d = length((p - vec2(-.12, 0.)) * vec2(1.15, 1.)) - .3;
    for (int k = 0; k < 4; k++) {
      float a = (float(k) - 1.5) * .52;
      d = min(d, length((p - vec2(cos(a) * .56 - .1, sin(a) * .62)) * vec2(.8, 1.)) - .125);
    }
    float inside = smoothstep(.03, -.03, d);
    float left = 1. - age;
    col = firstLight(.3 + .5 * left * left + inside * .2);
    alpha = (inside * .8 + exp(-max(d, 0.) * 9.) * .4) * left * left * smoothstep(0., .06, age) * smoothstep(1., .8, length(p));`,
  // What a dash leaves behind: a silk ribbon that frays as it fades.
  streak: `
    float x = p.x * .5 + .5;
    float y = p.y + .1 * sin(x * 7. - t * 6.) * (1. - x);
    float wide = .85 * pow(x, .6) * sqrt(clamp((1. - x) * 9., 0., 1.));
    float silk = vnoise(vec3(x * size.x * .8 + t * 2., y * 7., seed)) * .6 + vnoise(vec3(x * size.x * 1.6 + t * 4., y * 17., seed)) * .4;
    float body = smoothstep(0., .5, wide - abs(y));
    float lines = pow(.5 + .5 * sin(y * 15. + silk * 5.), 6.);
    float heat = body * (.2 + .5 * silk + .35 * lines) * (.35 + .65 * x);
    alpha = clamp(heat * 1.2, 0., 1.) * smoothstep(age * 1.05, age * 1.05 + .3, silk + x * .4) * (1. - age);
    col = firstLight(clamp(heat * 1.2, 0., 1.));`,
};
// A flat stroke of light. `age` runs from 0 to 1 over its life.
export class Stroke extends T.Mesh<T.PlaneGeometry, T.ShaderMaterial> {
  constructor(look: Look, additive = false) {
    super(
      plane,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: additive ? T.AdditiveBlending : T.NormalBlending,
        uniforms: { t: winds.t, age: { value: 0 }, seed: { value: 0 }, big: { value: 0 }, size: { value: new T.Vector2(1, 1) } },
        vertexShader: `
        varying vec2 p;
        void main() { p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: `
        uniform float t, age, seed, big;
        uniform vec2 size;
        varying vec2 p;
        ${noise}
        ${light}
        void main() {
          vec3 col; float alpha;
          ${looks[look]}
          if (alpha < .004) discard;
          gl_FragColor = vec4(col, alpha);
          #include <colorspace_fragment>
        }`,
      }),
    );
    spare(this);
    this.visible = false;
    this.renderOrder = 2;
  }
  // Drawn over whatever stands between her and him.
  bare() {
    this.material.depthTest = false;
    this.renderOrder = 5;
    return this;
  }
  show(age: number, seed = 0, big = 0) {
    this.visible = age >= 0 && age < 1;
    const u = this.material.uniforms;
    u.age.value = age;
    u.seed.value = seed;
    u.big.value = big;
    return this.visible;
  }
}
