// Shrink GLBs after Blender has exported them: node scripts/pack-models.mjs <model.glb>...
// Positions keep about a millimetre, normals and colours a little more than a screen can show, and
// meshopt compresses the rest. Shapes stay in metres, because the shaders read them directly.
// The untouched export goes to artifacts/models/, for looking at in Blender.
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { MeshoptEncoder as encoder } from "meshoptimizer";

const extension = "EXT_meshopt_compression";
const BYTE = 5120, UBYTE = 5121, SHORT = 5122, USHORT = 5123, UINT = 5125, FLOAT = 5126;
const arrays = { [BYTE]: Int8Array, [UBYTE]: Uint8Array, [SHORT]: Int16Array, [USHORT]: Uint16Array, [UINT]: Uint32Array, [FLOAT]: Float32Array };
const widths = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const bytes = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

const encodings = {
  // The middle line of each lock and petal in the dawn form, which they grow along.
  _SPINE: (v, n) => encodings.POSITION(v, n),
  POSITION: (v, n) => ({ data: encoder.encodeFilterExp(v, n, 12, 14), stride: 12, filter: "EXPONENTIAL", componentType: FLOAT, type: "VEC3" }),
  NORMAL(v, n) {
    const padded = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) padded.set([...v.subarray(i * 3, i * 3 + 3), 1], i * 4);
    return { data: encoder.encodeFilterOct(padded, n, 8, 10), stride: 8, filter: "OCTAHEDRAL", componentType: SHORT, normalized: true, type: "VEC3" };
  },
  // Eight bits for masks. Painted colours are linear, so their darks need twelve.
  COLOR_0(v, n, masks) {
    const data = masks ? Uint8Array.from(v, (c) => Math.round(c * 255)) : Uint16Array.from(v, (c) => Math.round(c * 4095) * 16);
    return { data: bytes(data), stride: masks ? 4 : 8, componentType: masks ? UBYTE : USHORT, normalized: true, type: "VEC4" };
  },
  TEXCOORD_0(v, n) {
    return { data: bytes(Uint16Array.from(v, (c) => Math.round(Math.min(1, Math.max(0, c)) * 65535))), stride: 4, componentType: USHORT, normalized: true, type: "VEC2" };
  },
};

function pack(file) {
  const jsonLength = file.readUInt32LE(12);
  const doc = JSON.parse(file.toString("utf8", 20, 20 + jsonLength));
  if (doc.extensionsUsed?.includes(extension)) return null;
  const binary = 28 + jsonLength;
  const read = (index) => {
    const a = doc.accessors[index], view = doc.bufferViews[a.bufferView];
    if (view.byteStride || a.sparse) throw Error("Expected a plain Blender export");
    const at = binary + (view.byteOffset ?? 0) + (a.byteOffset ?? 0), length = a.count * widths[a.type];
    const Type = arrays[a.componentType];
    const values = new Type(file.buffer.slice(file.byteOffset + at, file.byteOffset + at + length * Type.BYTES_PER_ELEMENT));
    return a.normalized ? Float32Array.from(values, (v) => v / (2 ** (8 * Type.BYTES_PER_ELEMENT) - 1)) : values;
  };
  const accessors = [], bufferViews = [], chunks = [];
  let packed = 0, plain = 0;
  const store = (data, count, stride, mode, target, accessor, filter) => {
    const chunk = encoder.encodeGltfBuffer(data, count, stride, mode);
    bufferViews.push({
      buffer: 1, byteOffset: plain, byteLength: count * stride, target,
      ...(mode === "ATTRIBUTES" && { byteStride: stride }),
      extensions: { [extension]: { buffer: 0, byteOffset: packed, byteLength: chunk.length, byteStride: stride, count, mode, ...(filter && { filter }) } },
    });
    chunks.push(chunk, new Uint8Array(-chunk.length & 3));
    packed += (chunk.length + 3) & ~3;
    plain += (count * stride + 3) & ~3;
    return accessors.push({ bufferView: bufferViews.length - 1, count, ...accessor }) - 1;
  };
  for (const { primitives } of doc.meshes)
    for (const p of primitives) {
      if (p.targets) throw Error("Morph targets are not supported");
      const count = doc.accessors[p.attributes.POSITION].count;
      // Order triangles and vertices the way the graphics card reads them, which also packs best.
      const indices = Uint32Array.from(read(p.indices));
      const [remap, used] = encoder.reorderMesh(indices, true, false);
      for (const [name, index] of Object.entries(p.attributes)) {
        const width = widths[doc.accessors[index].type], old = read(index), values = new Float32Array(used * width);
        for (let i = 0; i < count; i++) if (remap[i] < used) values.set(old.subarray(i * width, (i + 1) * width), remap[i] * width);
        const { data, stride, filter, ...accessor } = encodings[name](values, used, "TEXCOORD_0" in p.attributes);
        if (name === "POSITION") {
          const { min, max } = doc.accessors[index];
          Object.assign(accessor, { min, max });
        }
        p.attributes[name] = store(data, used, stride, "ATTRIBUTES", 34962, accessor, filter);
      }
      const small = used <= 65535;
      p.indices = store(bytes(small ? Uint16Array.from(indices) : indices), indices.length, small ? 2 : 4, "TRIANGLES", 34963, { componentType: small ? USHORT : UINT, type: "SCALAR" });
    }
  const extensions = [extension, "KHR_mesh_quantization"];
  Object.assign(doc, {
    accessors, bufferViews, extensionsUsed: extensions, extensionsRequired: extensions,
    buffers: [{ byteLength: packed }, { byteLength: plain, extensions: { [extension]: { fallback: true } } }],
  });
  let json = Buffer.from(JSON.stringify(doc));
  json = Buffer.concat([json, Buffer.alloc(-json.length & 3, " ")]);
  const head = Buffer.alloc(20), body = Buffer.alloc(8);
  head.write("glTF");
  [2, 28 + json.length + packed, json.length, 0x4e4f534a].forEach((v, i) => head.writeUInt32LE(v, 4 + i * 4));
  body.writeUInt32LE(packed, 0);
  body.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, json, body, ...chunks]);
}

await encoder.ready;
await mkdir("artifacts/models", { recursive: true });
for (const path of process.argv.slice(2)) {
  const before = await readFile(path), after = pack(before);
  if (!after) {
    console.log(path, "is already packed");
    continue;
  }
  await copyFile(path, "artifacts/models/" + basename(path));
  await writeFile(path, after);
  console.log(path, (before.length / 1e6).toFixed(2), "MB ->", (after.length / 1e6).toFixed(2), "MB");
}
