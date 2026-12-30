import * as T from "three";
import { noise } from "./ElementNoise";
import type { Simulation } from "./Simulation";

const fade = 0.5;
const kinds = { Ember: 0, Frost: 1, Volt: 2 };

// The infused Shadow Pounce. A comet of fire, a rising ice trail or a lightning
// run, drawn in world units from takeoff to the girl and left to burn out.
export class DashWake extends T.Mesh<T.PlaneGeometry, T.ShaderMaterial> {
  constructor() {
    super(
      new T.PlaneGeometry(1, 1, 1, 1).translate(0.5, 0.5, 0),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        uniforms: {
          from: { value: new T.Vector2() },
          to: { value: new T.Vector2() },
          t: { value: 0 },
          out_: { value: 0 },
          kind: { value: 0 },
          air: { value: 0 },
          foot: { value: 0 },
          flip: { value: 1 },
        },
        vertexShader: `
        uniform vec2 from, to;
        uniform float flip;
        varying vec2 p;
        varying float len;
        void main() {
          len = abs(to.x - from.x);
          p = vec2(mix(-.4, len + .95, position.x), mix(-.35, 2.75, position.y));
          float u = clamp(p.x / max(len, .01), 0., 1.);
          vec3 world = vec3(from.x + flip * p.x, mix(from.y, to.y, u) + p.y, -.42);
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
        }`,
        fragmentShader: `
        uniform float t, out_, kind, air, foot;
        varying vec2 p;
        varying float len;
        ${noise}
        // Straight runs between random corners, the way a spark travels.
        float zig(float x, float seed) {
          float i = floor(x);
          return mix(hash1(vec3(i, seed, 11.)), hash1(vec3(i + 1., seed, 11.)), fract(x)) - .5;
        }
        void main() {
          float u = clamp(p.x / max(len, .01), 0., 1.);
          float nose = len + .72 - p.x;
          vec3 col = vec3(0.);
          float alpha = 0.;
          // The rounded head trails into a thinning tail. The head goes first as it fades.
          float width = sqrt(clamp(nose / 1.05, 0., 1.)) * (.22 + .78 * smoothstep(-.3, 1., p.x / max(len, .6)));
          if (kind < .5) {
            float lift = out_ * .75;
            float y = p.y - lift * .5;
            float n = vnoise(vec3(p.x * 2.6 + t * 7., y * 3.1 - t * 5., 1.)) * .62 + vnoise(vec3(p.x * 6.4 + t * 11., y * 7. - t * 9., 5.)) * .38;
            float comet = 1. - abs(y - .86) / (1.02 * width + .02);
            // Low flames keep licking along the ground she crossed.
            float tongues = 1. - p.y / (.3 + .85 * vnoise(vec3(p.x * 3.4, t * 3.2, 9.)));
            float inside = smoothstep(-.4, .1, p.x) * smoothstep(-.1, .3, nose) * smoothstep(-.3, -.05, p.y) * (1. - air) * smoothstep(foot + .1, foot - .25, p.x);
            float tail = 1. - smoothstep(-.35, 1.3 + n, p.x);
            float heat = max(comet * (1. - out_ * 1.3), mix(-1., tongues * .74, inside)) + (n - .5) * 1.25 - out_ * .95 - tail * .85 - .9 * smoothstep(.5 + .3 * n, 0., nose);
            alpha = smoothstep(.02, .2, heat) * step(0., nose);
            col = fireRamp(clamp(heat * 1.12, 0., 1.));
          } else if (kind < 1.5) {
            float melt = smoothstep(.35, 1., out_);
            // Icicles burst out of the trail one after another behind her.
            for (int k = 0; k < 2; k++) {
              float f = float(k);
              float cell = floor(p.x * (3.1 + f) + f * .5);
              float x = fract(p.x * (3.1 + f) + f * .5) - .5;
              float rnd = hash1(vec3(cell, f, 2.));
              float root = mix(p.y, abs(p.y - .88) * 1.9, air);
              float tall = (.22 + 1.25 * rnd * rnd) * mix(1., .35 + .75 * width, air) * smoothstep(-.1, .5, len - (cell + .5 - f * .5) / (3.1 + f) + out_ * 3.) * (1. - melt) * max(air, step((cell + .5 - f * .5) / (3.1 + f), foot - .1));
              x += (rnd - .5) * .75 * root + (hash1(vec3(cell, f, 7.)) - .5) * .3;
              float side = ((.24 + .22 * rnd) * (1. - root / max(tall, .001))) - abs(x);
              float spike = smoothstep(0., .04, side) * step(-.2, root) * step(.0, tall - .06) * step(0., p.x) * step(p.x, len + .1);
              vec3 ice = mix(vec3(.05, .3, .72), vec3(.5, .93, 1.), smoothstep(-.1, .2, x) + root * .3) + pow(1. - min(1., side * 6.), 3.) * .7;
              col = mix(col, ice, spike);
              alpha = max(alpha, spike * .93);
            }
            // Ribbons of wind wrap the slide.
            float ribbon = 0.;
            for (int k = 0; k < 4; k++) {
              float f = float(k);
              float y = .9 + width * (.62 - f * .1) * sin(p.x * (1.1 + f * .43) - t * (9. + f * 2.) + f * 2.4) + .34 * (vnoise(vec3(p.x * 1.7 - t * 4., f * 5., 1.)) - .5);
              ribbon += exp(-abs(p.y - y) * (13. + f * 8.)) * (.35 + .65 * vnoise(vec3(p.x * 2.2 - t * 8., f, 3.)));
            }
            float mist = smoothstep(1.1, 0., abs(p.y - .86) / (width + .01)) * (.3 + .5 * vnoise(vec3(p.x * 3. + t * 6., p.y * 4., t)));
            vec2 drift = p * 9. + vec2(t * 5., t * 1.4);
            float flake = step(.93, hash1(vec3(floor(drift), 6.))) * smoothstep(.34, .1, length(fract(drift) - .5)) * step(p.y, 1.9);
            float gust = (ribbon * .9 + mist + flake * width) * smoothstep(-.4, .5, p.x) * step(0., nose) * (1. - out_);
            col = mix(vec3(.42, .87, 1.), col, alpha) + ribbon * .4 * (1. - out_);
            alpha = clamp(max(alpha, gust), 0., 1.);
          } else {
            float beat = floor(t * 26.);
            float core = 0., halo = 0.;
            for (int k = 0; k < 4; k++) {
              float f = float(k);
              float jag = zig(p.x * 2.6 + f * 7., beat + f) + .45 * zig(p.x * 7. + f, beat + f + 3.);
              float y = .88 + jag * (1.7 - .25 * f) * width + (f - 1.5) * .17 * width;
              float d = abs(p.y - y);
              core += smoothstep(.065, .02, d);
              halo += exp(-d * 9.);
            }
            // Forks earth themselves along the ground she crossed.
            float post = floor(p.x * 1.6);
            float strike = step(.45, hash1(vec3(post, beat, 8.)));
            float fx = abs(fract(p.x * 1.6) - .5 + .5 * zig(p.y * 5., beat + post));
            float fork = strike * (1. - air) * step(p.x, foot) * step(p.y, .9) * step(-.1, p.y);
            core += fork * smoothstep(.05, .015, fx);
            halo += fork * exp(-fx * 9.) * .6;
            float dim = smoothstep(-.4, .1, p.x) * smoothstep(0., .25, nose) * (1. - out_) * (.75 + .25 * hash1(vec3(beat, 1., 1.)));
            float head = exp(-3.2 * length(vec2(nose - .72, p.y - .9))) * 1.1;
            col = mix(vec3(.42, .1, 1.), vec3(1., .78, .08), clamp(halo * .5 - .1 + head, 0., 1.)) * 1.1;
            col = mix(col, vec3(1., .8, .16), clamp(core, 0., 1.));
            alpha = clamp(core + halo * .62 + head, 0., 1.) * dim;
          }
          if (alpha < .01) discard;
          gl_FragColor = vec4(col, alpha);
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.frustumCulled = false;
    this.visible = false;
  }
  update(s: Simulation, t: number) {
    const k = s.streak;
    const gone = k && k.end >= 0 ? (s.time - k.end) / fade : 0;
    this.visible = !!k && gone < 1;
    if (!k || !this.visible) return;
    const u = this.material.uniforms;
    u.from.value.set(k.from.x, k.from.y);
    u.to.value.set(k.to.x, k.to.y);
    u.flip.value = k.face;
    u.kind.value = kinds[k.element];
    u.t.value = t;
    u.air.value = +k.air;
    // Nothing stands on the open air past a ledge.
    u.foot.value = k.left ? k.foot : 1e3;
    u.out_.value = gone;
  }
}
