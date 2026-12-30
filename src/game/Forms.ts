import { ElementMotion } from "./ElementMotion";
import * as T from "three";
import { palette, type Element, type Simulation } from "./Simulation";

const tips = {
  Ember: new T.Vector3(0, 0.97, 0.86),
  Frost: new T.Vector3(0, 0.87, 1.045),
  Volt: new T.Vector3(0, 0.786, 1.05),
  plain: new T.Vector3(-0.028, 0.726, 0.874),
};

// Sweep a single luminous seam through both posed silhouettes. The blade
// reveals from hilt to tip, even if the player swings during the change.
export class Forms {
  private motion: ElementMotion;
  private progress = { value: 1 };
  private floor = { value: 0 };
  private edge = { value: new T.Color() };
  private parts: Array<{
    mesh: T.Mesh;
    previous: T.Mesh;
    base: T.BufferGeometry;
    living: T.Material | T.Material[];
    normal: T.Material | T.Material[];
    sweep: T.Material;
    shapes: Record<Element, T.BufferGeometry>;
    ghosts: T.Mesh[];
  }> = [];
  readonly tip = new T.Vector3();

  private sweep(blade: boolean, incoming: boolean) {
    const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    material.customProgramCacheKey = () => "sweep" + blade + incoming;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.seam = this.progress;
      shader.uniforms.groundY = this.floor;
      shader.uniforms.glint = this.edge;
      shader.vertexShader =
        "varying float height; uniform float groundY;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
        height = ${
          blade
            ? "(dot(position.yz,vec2(.64,.768))+.32)/1.78"
            : "((modelMatrix * vec4(position,1.)).y-groundY+.28)/2.36"
        };`,
        );
      shader.fragmentShader =
        "varying float height; uniform float seam; uniform vec3 glint;\n" +
        shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `
          float d = height-seam;
          if (seam<1. && d ${incoming ? ">" : "<="} 0.) discard;
          if (seam<1.) outgoingLight += glint*3.*exp(-abs(d)*32.);
          #include <opaque_fragment>`,
        );
    };
    return material;
  }

  constructor(model: T.Group, dog: T.Object3D, stick: T.Object3D, ghosts: T.Object3D[]) {
    this.motion = new ElementMotion(dog, stick);
    for (const root of [dog, stick]) {
      const blade = root === stick;
      const old = this.sweep(blade, false);
      const next = this.sweep(blade, true);
      const meshes: T.Mesh[] = [];
      root.traverse((o) => {
        if (o instanceof T.Mesh && !(o instanceof T.InstancedMesh)) meshes.push(o);
      });
      for (const mesh of meshes) {
        const shape = (e: Element) => {
          const node = model.getObjectByName(e + mesh.name);
          if (!(node instanceof T.Mesh)) throw Error("Missing elemental mesh " + e + mesh.name);
          return node.geometry;
        };
        const previous = new T.Mesh(mesh.geometry, old);
        previous.visible = false;
        mesh.parent!.add(previous);
        this.parts.push({
          mesh,
          previous,
          base: mesh.geometry,
          normal: mesh.material,
          living: this.motion.material(mesh),
          sweep: next,
          shapes: { Ember: shape("Ember"), Frost: shape("Frost"), Volt: shape("Volt") },
          ghosts: blade ? [] : ghosts.map((g) => g.getObjectByName(mesh.name) as T.Mesh),
        });
      }
    }
  }
  // Each shape and material an infusion will bring in.
  spares() {
    return this.parts.flatMap((part) => [
      ...Object.values(part.shapes).map((shape) => new T.Mesh(shape, part.living)),
      new T.Mesh(part.base, part.sweep),
    ]);
  }
  update(s: Simulation, t: number, action: number) {
    const from = s.previousElement,
      to = s.element;
    const progress = T.MathUtils.smoothstep(s.time - s.changedAt, 0, 0.36);
    const wake = T.MathUtils.smoothstep(s.time - s.changedAt, 0.36, 0.5);
    this.motion.update(to, t, action, wake);
    this.progress.value = progress;
    this.floor.value = s.dog.y;
    this.edge.value.setHex(palette[to ?? from ?? "Frost"]);
    this.tip.copy(tips[from ?? "plain"]).lerp(tips[to ?? "plain"], progress);
    for (const part of this.parts) {
      const geometry = to ? part.shapes[to] : part.base;
      part.previous.visible = progress < 1;
      if (part.previous.visible) part.previous.geometry = from ? part.shapes[from] : part.base;
      part.mesh.geometry = geometry;
      part.mesh.material = progress < 1 ? part.sweep : to ? part.living : part.normal;
      for (const ghost of part.ghosts) ghost.geometry = geometry;
    }
  }
}
