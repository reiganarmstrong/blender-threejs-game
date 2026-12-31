import * as T from "three";
import { look, powers } from "./BossLook";
import { Swarm } from "./Wonder";

const { sin, cos, PI } = Math;
const locks = 168, along = 26, around = 6;

// Hair at last: long locks of living darkness, all in one draw. Each vertex knows its place along its lock
// (y) and around it (x, z). Everything else, from how they pour upward to how they burn, happens in the shader.
function hair() {
  const count = locks * along * around;
  const position = new Float32Array(count * 3), root = new Float32Array(count * 3), trait = new Float32Array(count * 4);
  const index: number[] = [];
  const golden = PI * (3 - Math.sqrt(5));
  let v = 0;
  for (let i = 0; i < locks; i++) {
    // Spread over the scalp, thickest along the hairline that never was.
    const h = 1 - (i + 0.5) / locks * 1.06, a = i * golden;
    const r = Math.sqrt(Math.max(0, 1 - h * h));
    const x = r * sin(a), z = r * cos(a);
    if (z > 0.62 && h < 0.52) {
      // Nothing falls over his face.
      continue;
    }
    const chance = (n: number) => { const s = sin(i * 127.1 + n * 311.7) * 43758.5453; return s - Math.floor(s); };
    // Whole swathes burn together, so what she has done to him shows from across the arena.
    const swathe = ((Math.floor((Math.atan2(x, h + 0.2) / PI + 1) * 3.5) * 0.618) % 1) * 0.72 + chance(4) * 0.28;
    const base = v;
    for (let j = 0; j < along; j++)
      for (let k = 0; k < around; k++, v++) {
        const b = (k / around) * 2 * PI;
        position.set([cos(b), j / (along - 1), sin(b)], v * 3);
        root.set([x, h, z], v * 3);
        trait.set([(1.75 + 1.15 * chance(1)) * (0.86 + 0.26 * Math.max(0, h)), chance(2) * 6.28, 0.13 + 0.13 * chance(3), swathe], v * 4);
        if (!j) continue;
        const c = base + (j - 1) * around, n = (k + 1) % around;
        index.push(c + k, c + around + k, c + n, c + n, c + around + k, c + around + n);
      }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(position.slice(0, v * 3), 3));
  geometry.setAttribute("root", new T.BufferAttribute(root.slice(0, v * 3), 3));
  geometry.setAttribute("trait", new T.BufferAttribute(trait.slice(0, v * 4), 4));
  geometry.setIndex(index);
  return geometry;
}

export class Mane extends T.Mesh<T.BufferGeometry, T.ShaderMaterial> {
  constructor() {
    super(hair(), new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { ...look, grown: { value: 0 }, kept: { value: 1 }, cut: { value: 0 }, toss: { value: 0 }, drag: { value: new T.Vector3() }, rage: { value: 0 }, draw: { value: 0 } },
      vertexShader: `
        attribute vec3 root; attribute vec4 trait;
        uniform float grown, kept, cut, rage, draw, toss; uniform vec3 drag;
        varying vec3 n, eye; varying vec4 lock; varying float round;
        ${powers}
        // One lock's path. It leaves the scalp, is caught by a wind that isn't there, and coils at the end.
        vec3 path(float u, float reach) {
          vec3 p = root * vec3(.98, 1.2, .98) + vec3(0., .16, -.06);
          float ph = trait.y, s = u * reach, w = u * u * (3. - 2. * u);
          vec3 out1 = normalize(root * vec3(1.25, .8, .9) + vec3(0., .32, -.12));
          p += out1 * s * .82 + vec3(root.x * .16, .52, -.12) * s * w;
          float beat = time * (1. + .5 * rage);
          vec3 wave = vec3(sin(u * 5.2 - beat * 1.7 + ph) + .55 * sin(u * 10. - beat * 2.9 + ph * 2.3),
                           sin(u * 6. - beat * 2.1 + ph * 1.7) * .8 + .4 * sin(u * 12. - beat * 3.7 + ph),
                           cos(u * 4.6 - beat * 1.5 + ph * 1.3));
          p += wave * s * (.075 + .085 * w) * (1. + .5 * rage);
          p += drag * w * reach * .5;
          // Over one shoulder, and on, and on.
          p += vec3(2.6 + .9 * sin(ph * 3.), -.75 + .3 * sin(u * 7. - beat + ph), .25) * toss * w * s;
          // Reach forward when he gathers his strength.
          p += vec3(-.5, -.25, .35) * draw * w * s * .5;
          return p;
        }
        void main() {
          float u = position.y;
          float born = clamp(grown * 1.7 - trait.w * .5 - .1 * fract(trait.y), 0., 1.);
          float spring = 1. + .28 * sin(born * 3.14) * (1. - born);
          float reach = trait.x * born * spring;
          vec3 p = path(u, reach), ahead = path(min(1., u + .03), reach), behind = path(max(0., u - .03), reach);
          vec3 tangent = normalize(ahead - behind + vec3(0., .0001, 0.));
          vec3 side = normalize(cross(tangent, vec3(0., 0., 1.)) + vec3(.0001, 0., 0.)), up = cross(side, tangent);
          // A blade of hair: broad, thin, full at the root and drawn out to nothing.
          float r = trait.z * (.45 + .9 * sin(3.14 * pow(min(1., u * .92 + .06), .62))) * pow(1. - u, .55) * min(1., reach * .8 + .1);
          // Drawn in at the scalp, until there is a clean cut to show there.
          if (cut <= 0.) r *= .45 + .55 * smoothstep(0., .14, u);
          n = normalize(normalMatrix * (side * position.x * .55 + up * position.z));
          p += side * position.x * r + up * position.z * r * .5;
          if (cut > 0.) {
            // Loosed, it lifts off in one piece like a great wig, tips over, and only then opens like smoke.
            float off = 1.25 * (1. - exp(-cut * 2.6)), apart = max(0., cut - .95);
            float tip1 = -.24 * off - .22 * cut, cs = cos(tip1), sn = sin(tip1);
            p.xy = mat2(cs, sn, -sn, cs) * (p.xy - vec2(0., 1.)) + vec2(0., 1.);
            p += vec3(.25 * off + .2 * cut, .95 * off + .35 * cut, 0.);
            p += (vec3(-.35 - .5 * sin(trait.y), 1. + .7 * cos(trait.y * 3.), -.2) + normalize(root)) * apart * (.5 + .4 * apart);
          }
          lock = vec4(u, trait.w, trait.y, born);
          round = atan(position.z, position.x);
          vec4 view = modelViewMatrix * vec4(p, 1.);
          eye = -view.xyz;
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `
        varying vec3 n, eye; varying vec4 lock; varying float round;
        uniform float kept, cut, rage;
        ${powers}
        void main() {
          float u = lock.x;
          if (lock.w < .01) discard;
          float strand = vnoise(vec3(round * 2.2 + lock.z * 7., u * 3.2 - time * .9, lock.z));
          float fine = vnoise(vec3(round * 5. + lock.z * 3., u * 9. - time * 2.2, lock.z * 5.));
          // The ends fray into smoke.
          if (fine * .65 + strand * .35 < smoothstep(.55, 1.05, u) * .85 - .12) discard;
          // What her light has burnt away: each swathe goes up from its tips to a stub at the root.
          float left = clamp((kept - lock.y * .94) / .1, 0., 1.);
          float limit = mix(-.2, 1.3, left) - .12 * strand;
          if (left < 1. && u > limit) discard;
          float ember = left < 1. ? exp(-(limit - u) * mix(26., 9., left)) : 0.;
          vec3 m = normalize(gl_FrontFacing ? n : -n);
          float edge = pow(1. - abs(dot(m, normalize(eye))), 3.2);
          vec3 c = vec3(.006, .003, .018) + vec3(.05, .02, .13) * strand * (1. - u);
          // Currents of violet run through it, and a cold light catches the outside.
          float vein = pow(1. - abs(strand - .5) * 2., 9.) * (.35 + .65 * fine);
          c += mix(vec3(.2, .06, .62), vec3(.62, .42, 1.35), u) * vein * (.3 + .55 * rage) * (.35 + .65 * u);
          c += edge * mix(vec3(.17, .07, .55), vec3(.5, .52, 1.05), smoothstep(-.3, .9, m.y)) * (.3 + .75 * u) * (.55 + .75 * smoothstep(-.4, .8, sin(lock.z * 5.)));
          c += ember * mix(vec3(.9, .2, .05), vec3(1.7, .95, .4), ember * ember);
          if (cut > 0.) {
            float hold = vnoise(vec3(round, u * 7., lock.z * 4.)) * .75 + fine * .25 - max(0., cut - .9) * .62;
            if (hold < 0.) discard;
            c += smoothstep(.16, 0., hold) * mix(vec3(1.5, .75, .95), vec3(1.6, 1.35, .7), fine);
            c += exp(-u * 13.) * vec3(1.9, 1.5, .8) * exp(-cut * .8); // the clean line of the stroke
          }
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    }));
    this.frustumCulled = false;
    this.visible = false;
  }
}

/** The mane coming apart: a storm of moths first, petals once the light has been at them. */
export class Moths extends Swarm {
  constructor(private at = { value: new T.Vector3() }, private since = { value: -1 }) {
    super(320, { at, since, clock: look.time }, `
      float late = seed.x * 1.5, k = clamp((since - late) / (3.6 + 3.4 * seed.y), 0., 1.);
      float turn = seed.z * 6.283, up = sqrt(seed.y);
      vec3 start = at + vec3(cos(turn) * (1.2 + 3.4 * seed.x), 1.6 + 4.2 * up, sin(turn) * 1.4);
      float go = 1. - pow(1. - k, 1.8);
      world = start + vec3((seed.x - .62) * 17. * go + sin(clock * 1.1 + turn) * 1.3 * k, 3.2 * go - 5.8 * k * k + .5 * sin(clock * 2.3 + turn * 3.), (seed.z - .3) * 5. * go);
      size = (.17 + .17 * seed.z) * smoothstep(0., .1, k);
      fade = since > late ? smoothstep(1., .72, k) : 0.;
      spin = seed.x < .5 ? .5 * sin(clock * 1.7 + turn) : clock * (.7 + seed.y) + turn;`,
    `float bright = smoothstep(.2, 2.6, seed.y + seed.z);
      if (seed.x < .5) {
        // Two pairs of wings that beat by narrowing.
        float beat = .3 + .7 * abs(sin(fade * 40. + seed.z * 20. + spin * 9.));
        vec2 w = vec2(abs(q.x) / beat, q.y);
        float upper = length((w - vec2(.46, .22)) * vec2(1., 1.45) * mat2(.86, .5, -.5, .86)), lower = length((w - vec2(.34, -.36)) * vec2(1.35, 1.1));
        float d = min(upper - .44, lower - .3), body = length(vec2(q.x * 9., q.y * 1.7));
        if (min(d, body - .8) > 0.) discard;
        vec3 c = mix(vec3(.12, .05, .3), vec3(1., .82, .95), bright) * (.7 + .5 * smoothstep(-.2, 0., d));
        c += vec3(1.1, .8, .45) * smoothstep(.1, .04, abs(length(w - vec2(.5, .24)) - .13));
        gl_FragColor = vec4(c, fade);
      } else {
        q.x *= 1.9 + sin(spin * 1.7);
        float w = .82 * (1. - q.y * q.y) * (.8 + .3 * q.y);
        if (abs(q.x) > w) discard;
        gl_FragColor = vec4(mix(vec3(.55, .16, .5), vec3(1.15, .85, .9), .5 + .5 * q.y) * (.7 + .6 * bright) * (.75 + .5 * smoothstep(0., .5, abs(q.x))), fade);
      }`, false);
    this.visible = false;
  }
  show(at: T.Vector3 | null, since: number) {
    this.visible = !!at && since > 0 && since < 9;
    if (at) this.at.value.copy(at);
    this.since.value = since;
  }
}

/** The light of the whole wood, streaming into his mouth. */
export class Breath extends Swarm {
  constructor(private at = { value: new T.Vector3() }, private pull = { value: 0 }) {
    super(420, { at, pull, clock: look.time }, `
      float k = fract(clock * (.34 + .25 * seed.y) + seed.z), e = k * k * (.35 + .65 * k);
      float turn = seed.x * 6.283 + seed.y * 9.;
      // Half of it comes out of the burning tree, the rest from lamps and grass all around.
      vec3 from = seed.x < .55 ? vec3(at.x - 8.5 + 3. * sin(turn), 1.5 + 9. * seed.y, -6.5) : vec3(at.x + (seed.y - .62) * 26., .3 + 9. * seed.z * seed.z, -3. + 4.5 * seed.z);
      vec3 across = vec3(-sin(turn), cos(turn), 0.);
      world = mix(from, at, e) + across * sin(k * 3.14) * (1.6 + 1.2 * seed.y) * (1. - .7 * e);
      size = mix(.42, .16, e) * (.6 + .7 * seed.z);
      fade = pull * smoothstep(0., .15, k) * smoothstep(1., .93, k);
      spin = 0.;`,
    `float d = dot(q, q);
      gl_FragColor = vec4(mix(vec3(1.4, .5, .1), vec3(1.3, 1.1, .6), seed.y), fade * (exp(-d * 5.) * .5 + exp(-d * 34.)) * smoothstep(1., .6, d));`);
    this.visible = false;
  }
  show(at: T.Vector3, pull: number) {
    this.visible = pull > 0;
    this.at.value.copy(at);
    this.pull.value = pull;
  }
}
