import * as T from "three";
import { noise } from "./ElementNoise";
import { clamp, type Simulation } from "./Simulation";

const limit = 64;
const place = new T.Matrix4();

// Every fire that isn't part of a creature: scorched ground, burning foes and the
// burning girl. The noise runs in world space, so neighbouring fires merge.
export class Blaze extends T.InstancedMesh<T.PlaneGeometry, T.ShaderMaterial> {
  private strength = new T.InstancedBufferAttribute(new Float32Array(limit), 1).setUsage(T.DynamicDrawUsage);
  constructor() {
    super(
      new T.PlaneGeometry(1, 1).translate(0, 0.5, 0),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { t: { value: 0 } },
        vertexShader: `
        attribute float strength;
        varying vec2 p, w;
        varying float power;
        void main() {
          p = vec2(position.x, position.y);
          vec4 world = instanceMatrix * vec4(position, 1.);
          w = world.xy + world.z * 3.;
          power = strength;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
        fragmentShader: `
        uniform float t;
        varying vec2 p, w;
        varying float power;
        ${noise}
        void main() {
          float sway = (vnoise(vec3(w.x * 1.3, w.y * 1.1 - t * 2.6, 4.)) - .5) * .55 * p.y;
          float x = abs(p.x + sway);
          float n = vnoise(vec3(w.x * 3.4, w.y * 2.3 - t * 4.2, 1.)) * .62 + vnoise(vec3(w.x * 8., w.y * 5. - t * 7.5, t * .7)) * .38;
          // Broad at the root, torn into tongues that pinch off as they climb.
          float tongue = vnoise(vec3((w.x + sway * .6) * 4.6, t * 2.2, w.y * .8 - t * 1.6));
          float body = 1. - x * x * 4.2 - p.y * (2.5 - 1.9 * tongue);
          float heat = body * 1.85 - .3 + (n - .5) * 1.1 * smoothstep(-.1, .3, p.y) - (1. - power) * 1.6;
          heat -= smoothstep(.34, .5, abs(p.x)) * 1.4 + smoothstep(.7, 1., p.y) * 1.4 + smoothstep(.07, 0., p.y) * .5;
          float alpha = smoothstep(.04, .2, heat) * .96;
          if (alpha < .01) discard;
          gl_FragColor = vec4(fireRamp(clamp(heat * 1.15, 0., 1.)), alpha);
          #include <colorspace_fragment>
        }`,
      }),
      limit,
    );
    this.geometry.setAttribute("strength", this.strength);
    this.frustumCulled = false;
    this.count = 0;
  }
  private light(x: number, y: number, z: number, width: number, height: number, strength: number) {
    if (this.count >= limit || strength <= 0) return;
    this.strength.setX(this.count, strength);
    this.setMatrixAt(this.count++, place.makeScale(width, height, 1).setPosition(x, y, z));
  }
  // Tall behind the body and low in front, so the silhouette stays readable.
  private engulf(x: number, y: number, width: number, height: number, strength = 1) {
    this.light(x, y, -0.5, width * 1.5, height * 1.35, strength);
    this.light(x, y, 0.62, width, height * 0.36, strength);
  }
  update(s: Simulation, t: number) {
    this.count = 0;
    this.material.uniforms.t.value = t;
    for (const h of s.hazards) {
      if (h.element !== "Ember" || Math.abs(h.x - s.x) > 18) continue;
      const life = clamp((s.time - h.born) / 0.2, 0, 1) * clamp((h.until - s.time) / 0.4, 0, 1);
      this.light(h.x, h.y - 0.1, 0.35, 1.7, 1.15 + 0.25 * Math.sin(h.x * 9), life);
    }
    if (s.ailment.burnTicks) this.engulf(s.x, s.y - 0.05, 1.35, 1.7);
    for (const f of [...s.foes, s.boss])
      if (f.hp > 0 && f.burnTicks && Math.abs(f.x - s.x) < 17) this.engulf(f.x, f.y - 0.6, 1.7, 1.75);
    for (const hit of s.impacts) {
      const k = (s.time - hit.at) / 0.42;
      if (hit.element === "Ember" && k < 1) this.light(hit.x, hit.y - 0.7, 0.7, 1.5 + k, 1.5 + k, 1 - k * k);
    }
    this.instanceMatrix.needsUpdate = this.strength.needsUpdate = true;
  }
}
