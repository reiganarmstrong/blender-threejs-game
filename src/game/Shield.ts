import * as T from "three";
import { noise } from "./ElementNoise";
import { clamp } from "./Simulation";

const sphere = new T.SphereGeometry(1, 32, 20);
const looks = { leaf: 0, storm: 1 };

// Shown exactly while a foe is impervious. Opening bursts it outward for a moment.
export class Shield extends T.Mesh<T.SphereGeometry, T.ShaderMaterial> {
  readonly size = new T.Vector3(1, 1, 1);
  private closure = 1;
  constructor(look: keyof typeof looks) {
    super(
      sphere,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { flash: { value: 0 }, t: { value: 0 }, up: { value: 1 }, look: { value: looks[look] } },
        vertexShader: `
        varying vec3 n, q;
        void main() {
          q = position;
          n = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
        fragmentShader: `
        varying vec3 n, q;
        uniform float flash, t, up, look;
        ${noise}
        void main() {
          float rim = pow(1. - abs(normalize(n).z), 1.8);
          vec3 col;
          float alpha;
          if (look < .5) {
            // Overlapping golden-green leaf scales with bright veins.
            vec2 g = vec2(atan(q.x, q.z) * 2.2, asin(clamp(q.y, -1., 1.)) * 3.2);
            g.x += .5 * mod(floor(g.y), 2.);
            vec2 c = vec2(fract(g.x) - .5, fract(g.y));
            float edge = abs(abs(c.x) - .5 * sqrt(clamp(1. - c.y, 0., 1.)));
            float line = 1. - smoothstep(.02, .075, edge);
            float vein = (1. - smoothstep(.01, .04, abs(c.x))) * step(c.y, .8);
            float shine = smoothstep(.85, 1., sin(q.y * 3. + q.x * 1.5 - t * 2.4));
            col = mix(vec3(.3, .75, .08), vec3(1., .86, .25), clamp(rim + line * .6 + shine * .5, 0., 1.)) + flash * .5;
            alpha = .13 + rim * 1.05 + line * .5 + vein * .2 + shine * .16 + flash * .4;
          } else {
            // A cage of static: violet rim with bright filaments that jump to new paths.
            float beat = floor(t * 9.);
            float arc = 1. - smoothstep(0., .022, abs(vnoise(q * 3.4 + vec3(beat * 1.3, t * .5, beat)) + .3 * vnoise(q * 13. + beat) - .65));
            col = mix(vec3(.3, .12, 1.), vec3(.72, .62, 1.), rim + flash * .6) + arc * vec3(.8, .75, .2);
            alpha = .07 + rim * 1.15 + arc * .75 + flash * .32;
          }
          gl_FragColor = vec4(col, min(alpha, 1.) * up);
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.name = "Shield";
  }
  update(closed: boolean, flash: number, t: number, dt: number) {
    this.closure = clamp(this.closure + (closed ? dt / 0.12 : -dt / 0.16), 0, 1);
    this.visible = this.closure > 0;
    this.scale.copy(this.size).multiplyScalar(closed ? 0.8 + 0.2 * this.closure : 1 + 0.3 * (1 - this.closure));
    const u = this.material.uniforms;
    u.flash.value = Math.max(0, flash);
    u.t.value = t;
    u.up.value = this.closure;
  }
}
