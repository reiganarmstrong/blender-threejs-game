import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

// The larger models arrive packed by scripts/pack-models.mjs.
const gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export interface LoadedModel {
  scene: THREE.Group;
  gltf: GLTF;
  size: THREE.Vector3;
}

/**
 * Loads a glTF/GLB asset exported from Blender, enables shadow casting/receiving
 * on all meshes, and aligns its base to y = 0 centered on X/Z.
 */
export async function loadModel(
  url: string,
  options: { alignBaseToZero?: boolean } = {}
): Promise<LoadedModel> {
  const gltf = await gltfLoader.loadAsync(url);
  const root = new THREE.Group();
  root.name = `model:${url}`;
  root.add(gltf.scene);

  gltf.scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  const box = new THREE.Box3().setFromObject(gltf.scene);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  if (options.alignBaseToZero !== false) {
    gltf.scene.position.x -= center.x;
    gltf.scene.position.z -= center.z;
    gltf.scene.position.y -= box.min.y;
  }

  return { scene: root, gltf, size };
}
