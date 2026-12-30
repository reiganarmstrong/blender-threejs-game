import * as T from "three";
import { noise } from "./ElementNoise";
import type { Simulation } from "./Simulation";
import { Swarm, petal } from "./Wonder";

// A wall of fire with real depth. Each sheet stands at its own distance with its own
// flames, and burning trunks show between them. The far sheets tower and curl over like
// a breaking wave. The near one stays behind the front, so it never hides the girl.
const sheets = [-8, -5.2, -2.9, -1.25, 1.35];

function wall(uniforms: Record<string, { value: unknown }>) {
  const position: number[] = [], index: number[] = [];
  sheets.forEach((z, i) => {
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) position.push(x + 2 * i, y, z);
    index.push(...[0, 1, 2, 2, 1, 3].map((j) => j + i * 4));
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  const mesh = new T.Mesh(geometry, new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: `
      uniform vec2 eye;
      uniform float front;
      uniform vec3 reach;
      varying vec2 p;
      varying float sheet, line;
      void main() {
        sheet = floor(position.x * .5 + .01);
        // Always a little larger than the screen, whether that is tall or wide.
        float away = 1. - position.z / reach.z;
        vec2 size = reach.xy * away;
        // Seen from the camera, every sheet breaks where the fire really is on the trail.
        line = eye.x + (front - eye.x) * away;
        float left = eye.x - size.x, right = max(left, min(eye.x + size.x, line + 8.));
        p = vec2(mix(left, right, position.x - sheet * 2.), eye.y + (position.y * 2. - 1.) * size.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, position.z, 1.);
      }`,
    fragmentShader: `
      uniform float ground, time, heat;
      varying vec2 p;
      varying float sheet, line;
      ${noise}
      void main() {
        float k = sheet / 4., s = sheet * 13.7;
        float up = p.y - ground;
        float speed = mix(.75, 1.25, k), scale = mix(.62, 1.15, k);
        // Long tongues lean ahead of the wall, licking up and forward.
        vec2 q = p * scale - vec2(time * 1.5, time * 2.5) * speed;
        q.x += up * .24;
        float roll = vnoise(vec3(q * vec2(.3, .42) + s, time * .32));
        float lick = vnoise(vec3(q.x * .95 + s, q.y * .62 + roll * 2.2, time * .55 + s));
        float fine = vnoise(vec3(q * vec2(2.5, .85) + roll * 2.6 + s, time * 1.1));
        float ash = vnoise(vec3(q * vec2(6.4, 2.1) + roll * 3. + s, time * 1.8));
        // The wave curls over well above her head. Around her the edge keeps to the line that burns.
        float crest = (1. - k) * (2.6 * smoothstep(3., 8.5, up) - 1.5 * smoothstep(8., 13., up));
        float tongue = (lick - .52) * mix(7.4, 3.6, k) + (roll - .5) * 3. + (fine - .5) * 1.5;
        tongue *= tongue > 0. ? mix(.28, 1., smoothstep(2.2, 6., up)) : 1.;
        float d = line + (sheet > 3.5 ? -.7 : .35) + crest - p.x + tongue;
        d -= (1. - heat) * (3.5 + 3. * roll);
        float body = clamp(d / 1.5, 0., 1.);
        // White at the breaking edge, then orange, then deep red smoke with veins of flame.
        float deep = smoothstep(.6, 5.5, d);
        float hot = .4 * body - .3 * deep + (fine - .5) * 1.05 + (ash - .5) * .6 + .34 * exp(-max(0., d) * .75);
        hot += .22 * smoothstep(.6, .95, lick) - .08 * (1. - k) - .22 * (1. - heat);
        vec3 c = fireRamp(clamp(hot, 0., 1.)) * mix(.5, 1., k);
        // The forest it has taken: black trunks, cracked with light.
        if (sheet < 2.5) {
          float w = p.x / mix(4.8, 3.1, k) + s + .1 * sin(p.y * .55 + s) + .05 * sin(p.y * 1.4);
          float trunk = abs(fract(w) - .5) - .055 - .05 * hash1(vec3(floor(w), s, 1.)) - .03 * exp(-max(0., up + 3.) * .3);
          float limb = abs(fract(w + (up + 2.) * .13 * sign(sin(floor(p.y * .2) + s))) - .5) - .018;
          float wood = smoothstep(.02, 0., min(trunk, limb)) * smoothstep(1.2, 3., d);
          float crack = smoothstep(.08, 0., abs(fine - .5)) * .8;
          c = mix(c, mix(vec3(.045, .008, .016), vec3(1., .22, .02), crack * .55), wood * .9);
        }
        float a = smoothstep(0., .42, d) * smoothstep(0., .35, heat);
        // Nearer sheets tear open behind their edge, so the fire has an inside.
        a *= 1. - .92 * step(1.5, sheet) * smoothstep(.34, .1, hot) * smoothstep(.5, 2.2, d);
        a *= 1. - .85 * step(1.5, sheet) * smoothstep(2.2, 6., d + 3. * (roll - .5));
        if (sheet > 3.5) {
          a *= smoothstep(6.5, 1., up + 4. * lick);
          // Red smoke dyes the bark and leaves the fire has already swallowed.
          float smoke = heat * .82 * smoothstep(-.4, 2.6, line - p.x + (roll - .5) * 4.) * (.75 + .5 * (fine - .5));
          c = mix(mix(vec3(.2, .022, .012), vec3(.85, .16, .015), smoothstep(.45, .9, roll) * .6), c, a);
          a = max(a, smoke);
        }
        if (a < .004) discard;
        gl_FragColor = vec4(c, a);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

// Heat that runs ahead of the fire over bark, leaves and air.
function haze(uniforms: Record<string, { value: unknown }>) {
  const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms,
    vertexShader: `
      uniform vec2 eye;
      uniform vec3 reach;
      varying vec2 p;
      void main() {
        p = eye + position.xy * 2. * reach.xy;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.7, 1.);
      }`,
    fragmentShader: `
      uniform float front, time, heat, ground;
      varying vec2 p;
      ${noise}
      void main() {
        float ahead = p.x - front;
        float shimmer = vnoise(vec3(p.x * .5 - time * .9, p.y * .7 - time * 1.4, time * .5));
        float a = exp(-max(0., ahead) * .3) * (.55 + .6 * shimmer) * (.7 + .5 * exp(-abs(p.y - ground) * .5));
        a *= smoothstep(-6., 0., ahead) * smoothstep(14., 5., ahead);
        gl_FragColor = vec4(vec3(1., .27, .05), a * heat * .3);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

export class EmberTide {
  private uniforms = {
    time: { value: 0 }, front: { value: 0 }, heat: { value: 0 }, ground: { value: 0 }, eye: { value: new T.Vector2() }, reach: { value: new T.Vector3() },
  };
  private root = new T.Group();
  // Always in the scene, because adding a light would rebuild every lit material mid-chase.
  private light = new T.PointLight(0xff6a1e, 0, 15, 1.4);
  constructor(scene: T.Scene) {
    const sparks = new Swarm(150, this.uniforms, `
      float life = 1.1 + 1.6 * seed.y;
      float k = fract(time / life + seed.x);
      float n = floor(time / life + seed.x);
      float a = fract(seed.z * 13. + n * .381);
      world = vec3(front - 3.2 + 3.6 * a + k * (2.2 + 5. * seed.y), eye.y + reach.y * (1.2 * fract(seed.y * 7. + n * .618) - .65) + k * (1.6 + 3.4 * seed.z), -3. + 4.6 * seed.z);
      world.xy += .35 * sin(vec2(time * 3.1, time * 2.3) + seed.xy * 30.) * k;
      size = (.09 + .15 * seed.z) * (1.2 - k);
      fade = heat * smoothstep(0., .1, k) * smoothstep(1., .45, k);`,
      `float d = dot(q, q);
      gl_FragColor = vec4(mix(vec3(1., .3, .03), vec3(1.3, .95, .45), exp(-d * 9.)), fade * (exp(-d * 4.) * .6 + exp(-d * 30.)) * smoothstep(1., .6, d));`);
    // Leaves torn from the canopy, lit from behind and still burning along one side.
    const leaves = new Swarm(38, this.uniforms, `
      float life = 3.2 + 2.4 * seed.y;
      float k = fract(time / life + seed.x);
      float n = floor(time / life + seed.x);
      world = vec3(front - 2. + 9. * fract(seed.z * 5. + n * .618) + k * 2.6 + .8 * sin(time * 1.7 + seed.y * 20.), eye.y + reach.y * (.75 - 1.5 * k), -2.2 + 3.6 * seed.z);
      size = .17 + .14 * seed.y; spin = time * (1.4 + seed.z) + seed.x * 30.;
      fade = heat * smoothstep(0., .1, k) * smoothstep(1., .85, k);`,
      `${petal("vec3(.16, .02, .03)", "vec3(.95, .3, .04)")}
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.3, .85, .25), smoothstep(.1, .5, q.x + .3 * sin(q.y * 9.)));`, false);
    this.root.add(wall(this.uniforms), leaves, sparks, haze(this.uniforms));
    this.root.visible = false;
    scene.add(this.root, this.light);
  }
  update(s: Simulation, x: number, y: number, t: number, reach: T.Vector3) {
    const tide = s.pieces.tide;
    this.light.intensity = 0;
    this.root.visible = !!tide && tide.x > x - 30;
    if (!tide) return;
    const u = this.uniforms;
    u.time.value = t;
    u.front.value = tide.x;
    u.heat.value = tide.heat;
    u.ground.value = s.safe.y;
    u.eye.value.set(x, y);
    u.reach.value.copy(reach);
    this.light.position.set(tide.x - 0.4, s.y + 1.4, 1.6);
    this.light.intensity = tide.heat * (46 + 9 * Math.sin(t * 11) + 6 * Math.sin(t * 17.3));
  }
}
