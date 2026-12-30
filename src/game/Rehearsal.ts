import * as T from "three";

const wing = 31; // A camera layer nothing else uses.
type Part = T.Mesh | T.Points | T.Sprite;

// Let the page paint, and wait for the graphics card to finish what it was given.
export async function settle(renderer: T.WebGLRenderer) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const limit = performance.now() + 4000;
  do await new Promise((done) => setTimeout(done, 4));
  while (fence && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED && !gl.isContextLost() && performance.now() < limit);
  gl.deleteSync(fence);
}

// Draw every shape and every kind of material once behind the title. Shaders finish compiling, and
// shapes and pictures reach the graphics card, on their first draw. Without this the first step of a
// run and the first sight of each set piece would stall. `spares` are parts that only appear later on.
export async function rehearse(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.Camera, spares: T.Object3D[]) {
  const extra = new T.Group();
  extra.add(...spares);
  scene.add(extra);
  renderer.compile(scene, camera);
  await settle(renderer);
  // Asking a program for its uniforms waits for its link, so ask in short turns.
  let turn = performance.now();
  for (const program of renderer.info.programs!) {
    program.getUniforms();
    if (performance.now() - turn < 60) continue;
    await settle(renderer);
    turn = performance.now();
  }

  const seen = new Set<unknown>();
  const batches: Part[][] = [];
  let weight = Infinity;
  scene.traverse((o) => {
    if (!(o instanceof T.Mesh || o instanceof T.Points || o instanceof T.Sprite)) return;
    const materials: T.Material[] = Array.isArray(o.material) ? o.material : [o.material];
    const looks = materials.map((m) => {
      const { currentProgram } = renderer.properties.get(m) as { currentProgram?: { id: number } };
      return [currentProgram?.id, m.blending, m.side, m.depthWrite, m.depthTest, o instanceof T.InstancedMesh].join();
    });
    if (seen.has(o.geometry) && looks.every((look) => seen.has(look))) return;
    for (const key of [o.geometry, ...looks]) seen.add(key);
    // Small batches keep the loading screen alive.
    const size = 1500 + (o.geometry.index ?? o.geometry.attributes.position).count;
    if ((weight += size) > 120_000) {
      weight = size;
      batches.push([]);
    }
    batches.at(-1)!.push(o);
  });

  const view = camera.clone();
  view.layers.set(wing);
  for (const batch of batches) {
    const undo: (() => void)[] = [];
    scene.traverse((o) => {
      if (!o.visible) {
        o.visible = true;
        undo.push(() => (o.visible = false));
      }
      if (o instanceof T.Light) o.layers.enable(wing);
    });
    for (const part of batch) {
      const { start, count } = part.geometry.drawRange, culled = part.frustumCulled;
      // One triangle is enough: the whole shape is still sent.
      part.geometry.setDrawRange(start, 3);
      part.frustumCulled = false;
      part.layers.enable(wing);
      undo.push(() => {
        part.geometry.setDrawRange(start, count);
        part.frustumCulled = culled;
        part.layers.disable(wing);
      });
    }
    // Only one corner pixel is touched, so the title stays on screen.
    offstage(renderer, () => renderer.render(scene, view));
    undo.reverse().forEach((f) => f());
    await settle(renderer);
  }
  scene.traverse((o) => o instanceof T.Light && o.layers.disable(wing));
  scene.remove(extra);
}

export function offstage(renderer: T.WebGLRenderer, draw: () => void) {
  renderer.setScissor(0, 0, 1, 1);
  renderer.setScissorTest(true);
  draw();
  renderer.setScissorTest(false);
}

// Counts the frames still waiting on the graphics card. A slow one would otherwise fall seconds
// behind, and answer each key press that much too late. A healthy one never has this many waiting.
export class Pace {
  private waiting: WebGLSync[] = [];
  private gl: WebGL2RenderingContext;
  constructor(renderer: T.WebGLRenderer) {
    this.gl = renderer.getContext() as WebGL2RenderingContext;
  }
  get behind() {
    const { gl, waiting } = this;
    while (waiting.length && (gl.isContextLost() || gl.getSyncParameter(waiting[0], gl.SYNC_STATUS) === gl.SIGNALED))
      gl.deleteSync(waiting.shift()!);
    return waiting.length >= 4;
  }
  mark() {
    const fence = this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    this.gl.flush();
    if (fence) this.waiting.push(fence);
  }
}
