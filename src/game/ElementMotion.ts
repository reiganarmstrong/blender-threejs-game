import * as T from "three";
import { glow } from "./World";
import type { Element } from "./Simulation";

const { sin, cos, PI } = Math;
const bladeAxis = new T.Vector3(0, 0.64, 0.768);
const across = new T.Vector3(0, 0.768, -0.64);

// All motion is in joint space. Only the tips flex, so the roots stay seated
// in the coat and the grip never moves relative to the girl's hand.
export class ElementMotion {
  private wake = { value: 0 };
  private clock = { value: 0 };
  private power = { value: 0 };
  private kind = { value: 0 };
  private reduced = matchMedia("(prefers-reduced-motion: reduce)");
  private traces: Trace[];
  private mist = Array.from({ length: 8 }, () => glow(0x8aedff, 1, 0));

  constructor(dog: T.Object3D, stick: T.Object3D) {
    this.traces = [new Trace(dog, false), new Trace(stick, true)];
    const muzzle = dog.getObjectByName("Muzzle")!;
    this.mist.forEach((puff, i) => (i < 4 ? muzzle : stick).add(puff));
  }

  material(mesh: T.Mesh) {
    const blade = mesh.name === "StickPaint";
    const tail = mesh.name === "TailPaint";
    if (!blade && !tail && mesh.name !== "HoundPaint") return mesh.material;
    const source = mesh.material as T.MeshStandardMaterial;
    const material = source.clone();
    material.customProgramCacheKey = () => "elementMotion" + mesh.name;
    material.onBeforeCompile = (shader, renderer) => {
      source.onBeforeCompile(shader, renderer);
      Object.assign(shader.uniforms, { wake: this.wake, motionTime: this.clock, surge: this.power, elementId: this.kind });
      const inputs = `
        uniform float wake, motionTime, surge, elementId;
        varying vec3 flowPoint;
        varying float flowMask;
      `;
      shader.vertexShader =
        inputs +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `
        #include <begin_vertex>
        flowPoint = position;
        float t = motionTime;
        float axis = dot(position.yz, vec2(.64,.768));
        float curl = dot(position.yz, vec2(.768,-.64));
        float amount = ${blade ? "smoothstep(.26,.65,axis)" : tail ? "smoothstep(.04,.4,length(position))" : "smoothstep(.78,1.2,position.y)"};
        flowMask = ${blade || tail ? "amount" : "max(amount,.7*smoothstep(.28,.36,abs(position.x)))"};
        float phase = position.z * 8. + position.y * 5. + position.x * 3.;
        float strength = wake * (1.+.45*surge) * amount;
        if (elementId < 1.5) {
          float wave = sin(t*7.-phase) + .42*sin(t*13.+position.z*17.);
          ${
            blade
              ? `
            transformed.yz += vec2(.768,-.64)*strength*(.068*wave*smoothstep(.02,.2,curl)+.018*sin(t*6.-axis*7.));
          `
              : `
            transformed.y += strength*(.084*wave+.035*sin(t*3.));
            transformed.z += strength*.065*sin(t*5.4-phase*1.4);
            transformed.x += strength*.04*cos(phase-t*6.);
          `
          }
        } else if (elementId < 2.5) {
          float grow = sin(3.*t+phase*.85);
          ${
            blade
              ? `
            transformed.yz += vec2(.64,.768)*.105*strength*grow*smoothstep(.105,.235,abs(curl));
          `
              : `
            transformed.y += strength*.083*grow;
            transformed.x += strength*.038*grow*sign(position.x);
          `
          }
        } else {
          float snap = pow(max(0.,sin(t*8.+sin(t*3.1))),10.);
          ${
            blade
              ? `
            transformed.yz += vec2(.768,-.64)*strength*.035*snap*sin(axis*12.);
          `
              : `
            float fin = wake * smoothstep(.14,.6,-position.z);
            transformed.y += fin*(.031*sin(5.*t+phase)+.085*snap);
            transformed.z -= fin*.06*snap;
          `
          }
        }`,
        );
      shader.fragmentShader =
        inputs +
        shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `
        vec3 p = flowPoint;
        float t = motionTime;
        float u = ${blade ? "dot(p.yz,vec2(.64,.768))" : "p.y-.66*p.z"};
        float energy = wake * flowMask*(.85+.72*surge);
        if (elementId < 1.5) {
          float heat = .5+.5*sin(13.*u-7.*t+1.5*sin(17.*p.z+4.*t));
          outgoingLight += energy*mix(vec3(.38,.014,.001),vec3(1.38,.46,.025),heat*heat);
        } else if (elementId < 2.5) {
          float glint = pow(.5+.5*cos(7.*u-3.7*t+2.*p.x),15.);
          outgoingLight += energy*(vec3(.005,.11,.23)+glint*vec3(.86,1.4,1.9));
        } else {
          float current = pow(.5+.5*sin(13.*u-17.*t+sin(t*7.)),7.);
          outgoingLight += energy * mix(vec3(.4,.11,1.),vec3(1.8,1.2,.14),smoothstep(.3,.8,vColor.r))*current;
        }
        #include <opaque_fragment>`,
        );
    };
    return material;
  }

  update(element: Element | null, t: number, action: number, wake: number) {
    this.wake.value = wake;
    this.clock.value = this.reduced.matches ? t * 0.35 : t;
    this.power.value = action;
    this.kind.value = element === "Ember" ? 1 : element === "Frost" ? 2 : 3;
    // Exhale in short clouds, with a second stream spilling down the cold edge.
    this.mist.forEach((puff, i) => {
      puff.visible = element === "Frost" && !this.reduced.matches;
      if (!puff.visible) return;
      const breath = i < 4;
      const age = breath ? ((t + 1.8 - i * 0.095) % 1.8) / 0.84 : (t * 0.87 + i * 0.25) % 1;
      if (age >= 1) {
        puff.visible = false;
        return;
      }
      const spread = 0.24 + age * 0.69;
      puff.scale.set(spread * 1.32, spread, 1);
      puff.material.opacity = wake * (0.46 + action * 0.21) * sin(PI * age);
      if (breath)
        puff.position.set(0.043 * sin(i + t), -0.2 - 0.05 * age + 0.06 * sin(5 * age + i), 0.5 + age * 0.62);
      else
        puff.position
          .copy(bladeAxis)
          .multiplyScalar(0.59 + 0.16 * (i - 4))
          .addScaledVector(across, -0.1 - age * 0.32);
    });
    for (const trace of this.traces) trace.update(this.reduced.matches ? null : element, t, action, wake);
  }
}

const shard = new T.OctahedronGeometry();
const transform = new T.Object3D();
const point = new T.Vector3();
const last = new T.Vector3();
const up = new T.Vector3(0, 1, 0);
const direction = new T.Vector3();

// A single draw per joint for floating cinders, spiralling snow or a
// connected discharge. Each pulse travels between the actual blade/fin ends.
class Trace {
  private mesh = new T.InstancedMesh(
    shard,
    new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
    16,
  );
  constructor(
    parent: T.Object3D,
    private blade: boolean,
  ) {
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    parent.add(this.mesh);
  }
  update(element: Element | null, t: number, action: number, wake: number) {
    const mesh = this.mesh;
    const volt = element === "Volt";
    const cycle = t * 1.47 + 0.17 * sin(t * 3.4) + (this.blade ? 0.12 : 0);
    const phase = cycle % 1;
    mesh.visible = wake > 0 && !!element && (!volt || phase < 0.31 + action * 0.37);
    if (!mesh.visible) return;
    mesh.material.color.setHex(volt ? 0xffe77c : element === "Frost" ? 0x90efff : 0xff8321);
    mesh.material.opacity = wake * (volt ? 0.97 : 0.82);
    const n = mesh.count;
    for (let i = 0; i <= (volt ? n : n - 1); i++) {
      const u = i / n;
      const age = (t * (element === "Frost" ? 0.71 : 1.24) + i * 0.618) % 1;
      const seed = i * 2.4;
      let length = 0,
        width = 0,
        lateral = 0;
      if (volt) {
        const jitter = sin(i * 43 + Math.floor(t * 20) * 9) * sin(u * PI);
        length = 0.26 + 1.03 * u;
        width = 0.09 * sin(PI * u);
        lateral = (0.21 + 0.102 * jitter) * sin(u * PI);
        if (!this.blade)
          point.set(
            (Math.floor(cycle) % 2 ? 1 : -1) * 0.29,
            0.92 + 0.24 * sin(PI * u) + 0.12 * jitter,
            0.23 - 0.88 * u,
          );
      } else if (element === "Ember") {
        length = 0.46 + 0.67 * u;
        lateral = 0.14 + 0.42 * age + 0.065 * sin(seed + t * 5);
        width = 0.093 * cos(seed);
        if (!this.blade) point.set(0.19 * cos(seed), 1.02 + 0.65 * age, 0.18 - 0.68 * u - 0.24 * age);
      } else {
        const angle = age * 2 * PI + seed;
        length = 0.32 + age * 0.99;
        lateral = 0.25 * cos(angle);
        width = 0.24 * sin(angle);
        if (!this.blade) point.set(0.38 * cos(angle), 0.91 + 0.35 * sin(angle), 0.26 - age * 0.99);
      }
      if (this.blade) {
        point.copy(bladeAxis).multiplyScalar(length).addScaledVector(across, lateral);
        point.x = width;
      }
      if (volt) {
        if (i) {
          direction.subVectors(point, last);
          transform.position.lerpVectors(last, point, 0.5);
          const r = 0.018 + action * 0.008;
          transform.scale.set(r, direction.length() * 0.74, r);
          transform.quaternion.setFromUnitVectors(up, direction.normalize());
        }
        last.copy(point);
        if (!i) continue;
      } else {
        const r = (0.016 + 0.007 * sin(seed) + 0.008 * action) * sin(PI * age);
        transform.position.copy(point);
        transform.rotation.set(0, seed, element === "Ember" ? 0.16 * sin(seed + t) : age * PI);
        transform.scale.set(r, r * (element === "Ember" ? 2.8 : 1.8), r);
      }
      transform.updateMatrix();
      mesh.setMatrixAt(volt ? i - 1 : i, transform.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}
