import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { loadModel } from "./assets";

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
}

export interface GameDebugHandle {
  ready: boolean;
  error: string | null;
  setCamera: (pose: CameraPose) => void;
  setTime: (seconds: number) => void;
  getSceneStats: () => {
    meshes: number;
    triangles: number;
    loadedModels: string[];
  };
}

export class GameApp {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly clock = new THREE.Clock();

  private beaconRoot: THREE.Object3D | null = null;
  private crystalBaseY = 0;
  private loadedModels: string[] = [];
  private manualTime: number | null = null;
  private rafId: number | null = null;
  private ready = false;
  private error: string | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0d1426);
    this.scene.fog = new THREE.FogExp2(0x0d1426, 0.035);

    this.camera = new THREE.PerspectiveCamera(
      45,
      window.innerWidth / window.innerHeight,
      0.1,
      200
    );
    this.camera.position.set(4.5, 3.2, 5.2);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.target.set(0, 1.2, 0);
    this.controls.update();

    this.setupLighting();
    this.setupEnvironment();

    window.addEventListener("resize", this.handleResize);
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xa5c8ff, 0x1e293b, 0.85);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.2);
    keyLight.position.set(6, 10, 5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 30;
    const d = 8;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rimLight.position.set(-6, 4, -5);
    this.scene.add(rimLight);
  }

  private setupEnvironment(): void {
    const groundGeo = new THREE.CircleGeometry(18, 64);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x172033,
      roughness: 0.85,
      metalness: 0.1,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const grid = new THREE.GridHelper(20, 20, 0x334155, 0x1e293b);
    grid.position.y = 0.005;
    this.scene.add(grid);
  }

  async init(onStatus?: (message: string) => void): Promise<void> {
    try {
      onStatus?.("Loading Blender asset...");
      const modelUrl = "/assets/models/starter_beacon.glb";
      const loaded = await loadModel(modelUrl);
      this.beaconRoot = loaded.scene;
      const crystal = this.beaconRoot.getObjectByName("BeaconCrystal");
      if (crystal) {
        this.crystalBaseY = crystal.position.y;
      }
      this.scene.add(loaded.scene);
      this.loadedModels.push(modelUrl);

      this.ready = true;
      onStatus?.("Ready — drag to orbit, scroll to zoom");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.error = msg;
      onStatus?.(`Error: ${msg}`);
      console.error("Failed to initialize GameApp:", err);
    }

    this.startLoop();
  }

  private startLoop(): void {
    const tick = () => {
      this.rafId = requestAnimationFrame(tick);
      const elapsed =
        this.manualTime !== null ? this.manualTime : this.clock.getElapsedTime();
      this.update(elapsed);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    tick();
  }

  private update(elapsed: number): void {
    if (!this.beaconRoot) return;
    const crystal = this.beaconRoot.getObjectByName("BeaconCrystal");
    if (crystal) {
      crystal.rotation.y = elapsed * 0.8;
      crystal.position.y = this.crystalBaseY + Math.sin(elapsed * 2.0) * 0.08;
    }
    const ring = this.beaconRoot.getObjectByName("BeaconRing");
    if (ring) {
      ring.rotation.y = -elapsed * 0.45;
    }
  }

  private handleResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };

  getDebugHandle(): GameDebugHandle {
    const self = this;
    return {
      get ready() {
        return self.ready;
      },
      get error() {
        return self.error;
      },
      setCamera: (pose: CameraPose) => {
        this.camera.position.set(...pose.position);
        this.controls.target.set(...pose.target);
        this.controls.update();
        this.renderer.render(this.scene, this.camera);
      },
      setTime: (seconds: number) => {
        this.manualTime = seconds;
        this.update(seconds);
        this.renderer.render(this.scene, this.camera);
      },
      getSceneStats: () => {
        let meshes = 0;
        let triangles = 0;
        this.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            meshes += 1;
            const geom = obj.geometry;
            if (geom.index) {
              triangles += geom.index.count / 3;
            } else if (geom.attributes.position) {
              triangles += geom.attributes.position.count / 3;
            }
          }
        });
        return {
          meshes,
          triangles: Math.round(triangles),
          loadedModels: [...this.loadedModels],
        };
      },
    };
  }

  dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.handleResize);
    this.controls.dispose();
    this.renderer.dispose();
  }
}

export function createGameApp(canvas: HTMLCanvasElement): GameApp {
  return new GameApp(canvas);
}
