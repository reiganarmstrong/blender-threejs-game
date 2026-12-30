import * as T from "three";
import { coat, look, veil } from "./BossLook";

const { sin, max, floor } = Math;
const bones = 16;

// Where a hand is wanted. Places are in metres from his middle, before his size; angles are for the hand on
// the left of the screen, and the other mirrors them.
export interface Pose { x: number; y: number; z: number; pitch: number; yaw: number; roll: number; curl: number; spread: number }
type Channel = keyof Pose;
const channels: Channel[] = ["x", "y", "z", "pitch", "yaw", "roll", "curl", "spread"];

// Wisps of the dark that join each hand to him. A bent tube, bent in the shader.
const sleeve = (() => {
  const geometry = new T.CylinderGeometry(1, 1, 1, 14, 22, true).translate(0, 0.5, 0);
  geometry.deleteAttribute("normal");
  return geometry;
})();

class Hand {
  readonly mesh: T.SkinnedMesh;
  readonly arm: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
  readonly palm = new T.Vector3();
  private joints: T.Bone[];
  private now: Pose = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0, curl: 0.3, spread: 0.1 };
  private speed: Pose = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0, curl: 0, spread: 0 };
  private fingers = new Float32Array(5).fill(0.3);
  constructor(geometry: T.BufferGeometry, material: T.Material, root: T.Bone, private side: number, gone: { value: number }) {
    this.mesh = new T.SkinnedMesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.joints = [];
    root.traverse((o) => this.joints.push(o as T.Bone));
    this.mesh.add(root);
    this.mesh.bind(new T.Skeleton(this.joints));
    this.arm = new T.Mesh(sleeve, veil({ gone, a: { value: new T.Vector3() }, b: { value: new T.Vector3() }, c: { value: new T.Vector3() }, thick: { value: 1 } }, `
      uniform vec3 a, b, c; uniform float thick;
      varying vec2 at; varying vec3 n, eye;
      vec3 bend(float u) { return mix(mix(a, b, u), mix(b, c, u), u); }
      void main() {
        float u = position.y;
        vec3 along = normalize(bend(min(1., u + .02)) - bend(max(0., u - .02)) + vec3(.0001));
        vec3 side = normalize(cross(along, vec3(0., 0., 1.))), up = cross(side, along);
        float turn = atan(position.x, position.z);
        float r = thick * (.42 - .26 * u + .1 * sin(u * 9. - time * 3. + turn * 2.) * (1. - u) + .05 * sin(turn * 3. + u * 14. - time * 4.));
        n = side * position.x + up * position.z;
        at = vec2(turn, u);
        vec4 view = viewMatrix * vec4(bend(u) + n * r, 1.);
        n = mat3(viewMatrix) * n; eye = -view.xyz;
        gl_Position = projectionMatrix * view;
      }`, `
      varying vec2 at; varying vec3 n, eye;
      void main() {
        float strand = vnoise(vec3(sin(at.x) * 1.7 + at.y * 2.2, cos(at.x) * 1.7, at.y * 6. - time * 1.5));
        float fine = vnoise(vec3(sin(at.x) * 5. + at.y * 7., cos(at.x) * 5., at.y * 13. - time * 3.));
        float body = strand * .7 + fine * .4 - .3 + .24 * sin(3.14 * at.y) + .35 * smoothstep(.82, 1., at.y);
        float facing = abs(dot(normalize(n), normalize(eye)));
        float alpha = smoothstep(-.1, .2, body) * smoothstep(0., .45, facing) * smoothstep(0., .12, at.y) * (1. - gone);
        vec3 c = mix(vec3(.035, .012, .07), vec3(.008, .003, .02), gloom);
        float line = pow(1. - abs(strand - .5) * 2., 7.);
        gl_FragColor = vec4(c * alpha + (hue() * .5 + vec3(.1, .04, .26)) * line * fine * alpha * (.55 + .7 * surge) + vec3(.16, .08, .42) * (1. - facing) * alpha * (.4 + .6 * gloom), alpha * .92);
        #include <colorspace_fragment>
      }`));
    this.arm.frustumCulled = false;
  }
  pose(goal: Pose, dt: number, t: number, stiff: number, snap: boolean) {
    const { now, speed } = this;
    const h = dt / 3;
    for (let i = 0; i < 3; i++)
      for (const key of channels) {
        if (snap) {
          now[key] = goal[key];
          speed[key] = 0;
          continue;
        }
        // Loose enough to swing past and settle, tighter for a blow.
        speed[key] += ((goal[key] - now[key]) * stiff - speed[key] * 1.35 * Math.sqrt(stiff)) * h;
        now[key] += speed[key] * h;
      }
    const { mesh, side } = this;
    mesh.position.set(now.x, now.y, now.z);
    // Fast hands trail their fingertips.
    const lag = 0.035;
    mesh.rotation.set(now.pitch - speed.z * lag, side * (now.yaw * -1), side * -now.roll + speed.x * lag, "YXZ");
    mesh.scale.set(-side * 1.22, 1.22, 1.22);
    for (let f = 0; f < 5; f++) {
      // Each finger closes in its own time, so nothing moves like a rake.
      const drum = 0.07 * sin(t * 2.1 - f * 0.75) + 0.025 * sin(t * 5.3 + f * 2);
      const goalCurl = now.curl + drum + (f === 3 ? 0.08 : 0) - (f === 0 && now.curl < 0.6 ? 0.05 : 0);
      this.fingers[f] += (goalCurl - this.fingers[f]) * (snap ? 1 : 1 - Math.exp(-dt * (15 - f * 2)));
      const c = this.fingers[f];
      for (let j = 0; j < 3; j++) {
        const joint = this.joints[1 + f * 3 + j];
        if (f < 4) joint.rotation.set(c * [1, 1.25, 0.95][j] - 0.04, 0, j ? 0 : (f - 1.5) * -now.spread * 0.42);
        else joint.rotation.set(c * [0.5, 0.6, 0.55][j], 0, c * [0.55, 0.35, 0.3][j] - (j ? 0 : now.spread * 0.35));
      }
    }
  }
  // Reach from his shoulder, or from out of the dark.
  link(from: T.Vector3, size: number) {
    const { a, b, c, thick } = this.arm.material.uniforms;
    this.mesh.updateWorldMatrix(true, false);
    c.value.set(0, -0.12, 0).applyMatrix4(this.mesh.matrixWorld);
    this.palm.set(0, 0.5, 0.1).applyMatrix4(this.mesh.matrixWorld);
    const back = new T.Vector3(0, -1.5, 0).applyMatrix4(this.mesh.matrixWorld).sub(c.value);
    a.value.copy(from);
    b.value.copy(c.value).addScaledVector(back, 0.9);
    thick.value = size;
  }
  jolt(kick: Partial<Pose>) {
    for (const key of Object.keys(kick) as Channel[]) this.speed[key] += kick[key]!;
  }
}

export class BossHands {
  readonly hands: Hand[] = [];
  readonly gone = { value: 0 }; // They come before the rest of him.
  constructor(model: T.Object3D, parent: T.Object3D, world: T.Object3D) {
    const source = (model.getObjectByName("Hand") as T.Mesh).geometry;
    const geometry = source.clone();
    // The paint's alpha names the bone each vertex follows, and whether it glows.
    const paint = source.attributes.color, n = paint.count;
    const which = new Uint16Array(n * 4), weight = new Float32Array(n * 4), color = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const code = floor(paint.getW(i) * 40);
      which[i * 4] = floor(code / 2);
      weight[i * 4] = 1;
      color.set([paint.getX(i), paint.getY(i), paint.getZ(i), code % 2], i * 4);
    }
    geometry.setAttribute("skinIndex", new T.BufferAttribute(which, 4));
    geometry.setAttribute("skinWeight", new T.BufferAttribute(weight, 4));
    geometry.setAttribute("color", new T.BufferAttribute(color, 4));
    const material = coat({ key: "hand", kind: "hand", extra: { gone: this.gone } });
    const tree = model.getObjectByName("JointPalm")!;
    for (const side of [-1, 1]) {
      const grow = (o: T.Object3D): T.Bone => {
        const bone = new T.Bone();
        bone.position.copy(o.position);
        // Children come back from the file by name, which is also their order.
        for (const child of [...o.children].sort((a, b) => a.name.localeCompare(b.name))) bone.add(grow(child));
        return bone;
      };
      const hand = new Hand(geometry, material, grow(tree), side, this.gone);
      if (hand.mesh.skeleton.bones.length !== bones) throw Error("The hand has lost a joint");
      this.hands.push(hand);
      parent.add(hand.mesh);
      world.add(hand.arm);
    }
  }
  get visible() {
    return this.hands[0].mesh.visible;
  }
  set visible(shown: boolean) {
    for (const h of this.hands) h.mesh.visible = h.arm.visible = shown;
  }
}
export const rest = (side: number, over: Partial<Pose> = {}): Pose => ({ x: side * 2.55, y: -1.15, z: 0.3, pitch: 0.25, yaw: 0.15, roll: 0.42, curl: 0.3, spread: 0.12, ...over });
export const breathe = (t: number, side: number) => 0.09 * sin(t * 1.9 + side * 0.8) + max(0, look.surge.value) * 0.05 * sin(t * 31 + side);
