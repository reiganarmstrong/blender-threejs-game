import * as T from "three";
import { noise } from "./ElementNoise";

// Shared look for the great set pieces. A vertex colour's alpha says how strongly that
// spot shines by itself, so bark, leaf and blossom draw together in one mesh.
export interface Shine {
  [name: string]: { value: unknown };
  time: { value: number };
  shine: { value: number };
  rim: { value: T.Color };
}
export const shine = (rim: number): Shine => ({ time: { value: 0 }, shine: { value: 1 }, rim: { value: new T.Color(rim) } });

// How the light moves over each of them. They all share one fragment shader and pick from it by number,
// as compiling one long shader is far quicker than compiling eight.
const brushes = {
  plain: "",
  breathe: "light *= .85 + .15 * sin(time * 4. - spot.y * 9.);",
  // Light wells up at the hub and travels out through the panes.
  pulse: "light *= .62 + .55 * pow(.5 + .5 * sin(length(spot.xy) * 1.5 - time * 1.3), 2.) + .12 * sin(time * 2. + atan(spot.y, spot.x) * 6.);",
  throat: "light *= .75 + .5 * smoothstep(-2., 0., spot.y);",
  // A slow pulse runs down the rivers of light from brow to fluke.
  rivers: "if (light > .5) light *= .62 + .75 * pow(.5 + .5 * sin(spot.x * .55 + time * 1.5 + spot.y), 3.) + .18 * sin(time * 3. + spot.x * 17.);",
  garden: "light *= .85 + .25 * sin(time * 1.6 + spot.x * 5. + spot.z * 3.);",
  bright: "light *= 1.15;",
  throb: "light *= .75 + .25 * sin(time * 3. + spot.y * 4.);",
};
// Turns a set of snippets into one chain that runs the one `pick` asks for.
export const choose = (pick: string, snippets: string[]) => snippets.map((code, i) => `if (${pick} < ${i}.5) { ${code} }`).join(" else ");

// `head` declares helpers. `bend` moves `transformed` and `turn` corrects `objectNormal`.
// `paint` names the brush that changes `light`, the glow of the fragment at `spot` in model space.
export function living(uniforms: Shine, { key = "", head = "", bend = "", turn = "", paint = "plain" as keyof typeof brushes, grain = 0.3, opacity = 1 } = {}) {
  const material = new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.78, side: T.DoubleSide, opacity, transparent: opacity < 1, depthWrite: opacity === 1,
  });
  material.customProgramCacheKey = () => "wonder-" + key;
  material.onBeforeCompile = (shader) => {
    // The grain is a setting, not a number in the shader, so pieces that differ only in it can share.
    Object.assign(shader.uniforms, uniforms, { grain: { value: grain }, brush: { value: Object.keys(brushes).indexOf(paint) } });
    shader.vertexShader = `varying vec3 spot; uniform float time;\n${head}\n` + shader.vertexShader
      .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>\n${turn}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nspot = position;\n${bend}`);
    shader.fragmentShader = `varying vec3 spot; uniform float time, shine, grain, brush; uniform vec3 rim;\n${noise}\n` + shader.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
        diffuseColor.rgb *= 1. + grain * (vnoise(spot * vec3(7., 3.4, 7.)) + .6 * vnoise(spot * 19.) - .8);`)
      .replace("#include <opaque_fragment>", `
        float light = vColor.a * shine;
        ${choose("brush", Object.values(brushes))}
        float edge = pow(1. - abs(dot(normalize(vViewPosition), normal)), 3.);
        outgoingLight += rim * edge * smoothstep(-.5, 1., normal.y + .4 * normal.x) * (1. - vColor.a);
        outgoingLight = mix(outgoingLight, vColor.rgb * 1.25, clamp(light, 0., 1.)) + vColor.rgb * max(0., light - 1.);
        #include <opaque_fragment>`);
  };
  return material;
}

export function piece(model: T.Object3D, name: string, material: T.Material) {
  const source = model.getObjectByName(name);
  if (!(source instanceof T.Mesh)) throw Error("Missing wonder " + name);
  const mesh = new T.Mesh<T.BufferGeometry, T.Material>(source.geometry, material);
  mesh.position.copy(source.position);
  return mesh;
}

// Loose petals, sparks and motes. Each is a point whose whole path lives in the vertex shader.
// `path` sets `world`, `size` in metres and the varyings `fade` and `spin`. `draw` sets `gl_FragColor` from `q`, -1 to 1.
export class Swarm extends T.Points<T.BufferGeometry, T.ShaderMaterial> {
  constructor(count: number, uniforms: Record<string, { value: unknown }>, path: string, draw: string, additive = true) {
    const seeds = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) seeds.set([(i * 0.61803) % 1, (i * 0.7548777 + 0.31) % 1, (i * 0.5698403 + 0.72) % 1], i * 3);
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.BufferAttribute(seeds, 3));
    const pixels = { value: 720 };
    super(geometry, new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: additive ? T.AdditiveBlending : T.NormalBlending,
      uniforms: { ...uniforms, pixels },
      vertexShader: `
        uniform float pixels;
        ${Object.entries(uniforms).map(([name, { value }]) => `uniform ${typeof value === "number" ? "float" : value instanceof T.Vector2 ? "vec2" : "vec3"} ${name};`).join("\n")}
        varying float fade, spin;
        varying vec3 seed;
        ${noise}
        void main() {
          seed = position;
          vec3 world = vec3(0.);
          float size = .1;
          fade = 1.; spin = 0.;
          ${path}
          vec4 view = viewMatrix * vec4(world, 1.);
          gl_Position = projectionMatrix * view;
          gl_PointSize = fade > .003 ? size * projectionMatrix[1][1] * pixels / max(.1, -view.z) : 0.;
        }`,
      fragmentShader: `
        varying float fade, spin;
        varying vec3 seed;
        ${noise}
        void main() {
          vec2 q = gl_PointCoord * 2. - 1.;
          q = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * q;
          ${draw}
          #include <colorspace_fragment>
        }`,
    }));
    this.frustumCulled = false;
    const buffer = new T.Vector2();
    this.onBeforeRender = (renderer) => { pixels.value = renderer.getDrawingBufferSize(buffer).y; };
  }
}
// A soft spark for swarms that carry light.
export const spark = (color: string) => `float d = dot(q, q);
  gl_FragColor = vec4(${color}, fade * (exp(-d * 5.) * .55 + exp(-d * 42.)) * smoothstep(1., .6, d));`;
// A creased petal, seen at whatever angle the wind has turned it.
export const petal = (dark: string, light: string) => `q.x *= 1.9 + sin(spin * 1.7);
  float w = .82 * (1. - q.y * q.y) * (.8 + .3 * q.y);
  if (abs(q.x) > w) discard;
  gl_FragColor = vec4(mix(${dark}, ${light}, .5 + .5 * q.y) * (.75 + .5 * smoothstep(0., .5, abs(q.x))), fade);`;
