import * as T from "three";
import { addAt, glow, solid } from "./World";
import { dress, blink, wag, flowHair } from "./Cast";
import { Boy } from "./Acting";

const { sin, cos, PI } = Math;
function randomStream() {
  let seed = 18983;
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// A cut-paper skyline behind the little stage. Each layer uses the same seed on resize.
function valley(portrait: boolean) {
  const canvas = document.createElement("canvas");
  const w = (canvas.width = portrait ? 900 : 1920),
    h = (canvas.height = portrait ? 1700 : 1080);
  const ctx = canvas.getContext("2d")!;
  const rand = randomStream(),
    cx = w * (portrait ? 0.52 : 0.72),
    cy = h * (portrait ? 0.27 : 0.52);
  const sky = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 0.69);
  ["#9ae5ce", "#4ca8ae", "#29587c", "#162b4c", "#0e1b35", "#07152b"].forEach((c, i) =>
    sky.addColorStop(i / 5, c),
  );
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 470; i++) {
    const x = rand() * w,
      y = rand() * h * 0.81,
      r = 0.6 + rand() ** 6 * 3;
    ctx.fillStyle = "rgba(251,241,184," + (0.14 + rand() * 0.6) + ")";
    ctx.beginPath();
    ctx.arc(x, y, r * 0.6, 0, 2 * PI);
    ctx.fill();
    if (r > 3) {
      ctx.beginPath();
      ctx.moveTo(x - r * 1.6, y);
      ctx.lineTo(x, y - r * 0.43);
      ctx.lineTo(x + r * 1.6, y);
      ctx.lineTo(x, y + r * 0.43);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x, y - r * 2.3);
      ctx.lineTo(x - r * 0.46, y);
      ctx.lineTo(x, y + r * 2.3);
      ctx.lineTo(x + r * 0.46, y);
      ctx.fill();
    }
  }
  for (let layer = 0; layer < 5; layer++) {
    ctx.fillStyle = ["#32708c55", "#23547780", "#18385899", "#0e2541cd", "#091930"][layer];
    const horizon = h * (portrait ? 0.32 : 0.54) + layer * 83;
    ctx.beginPath();
    ctx.moveTo(-100, h);
    for (let x = -100; x < w + 100;) {
      const y = horizon + sin(x * 0.009 + layer) * 36 - Math.abs(x - cx) * 0.14;
      const size = (rand() ** 3 * 210 + 28) * (1 + layer * 0.24);
      const breadth = size * (0.08 + rand() * 0.12);
      ctx.lineTo(x - breadth, y);
      for (let dir = -1; dir <= 1; dir += 2) {
        for (let j = 0; j < 9; j++) {
          const k = (dir === -1 ? 9 - j : j + 1) / 9;
          ctx.lineTo(x + dir * breadth * k, y - size * (1 - k));
          ctx.lineTo(x + dir * breadth * k * 0.55, y - size * (1 - k));
        }
        if (dir < 0) ctx.lineTo(x, y - size);
      }
      x += breadth * 0.9;
    }
    ctx.lineTo(w + 100, h);
    ctx.fill();
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

export class Title {
  private scene = new T.Scene();
  private cam = new T.OrthographicCamera(-3, 3, 1.8, -1.8, 0.1, 28);
  private girl: T.Object3D;
  private dog: T.Object3D;
  private boy: Boy;
  private branch: T.Object3D;
  private rested = false;
  private motes = new T.Group();
  complete = false; // Somebody has seen the morning.
  private wisp = solid(new T.SphereGeometry(0.045, 24, 16), 0xfaffcf);
  private sky: T.Texture[] = [];
  private lamp = new T.PointLight(0x69ffdc, 0.6, 1.78);
  constructor(cast: T.Group) {
    const scene = this.scene;
    this.girl = dress(cast, "Wanderer");
    this.dog = dress(cast, "Hound");
    this.girl.position.x = -0.28;
    this.girl.rotation.y = -0.29;
    this.dog.position.set(1.037, 0.012, 0.095);
    this.dog.rotation.y = -1.06;
    this.girl.getObjectByName("Stick")!.rotation.set(-0.26, -0.24, 0.03);
    this.wisp.add(glow(0x36ffca, 0.83), glow(0x9affef, 0.36));
    this.boy = new Boy(cast);
    this.branch = dress(cast, "Branch");
    // Crosswise between his teeth.
    this.branch.position.set(-0.1, -0.13, 0.36);
    this.branch.quaternion.setFromUnitVectors(new T.Vector3(0, 0.64, 0.768), new T.Vector3(1, 0.05, -0.08).normalize());
    this.branch.scale.setScalar(0.84);
    this.branch.visible = false;
    this.dog.getObjectByName("Muzzle")!.add(this.branch);
    scene.add(this.boy, this.girl, this.dog, this.wisp, this.motes, this.lamp);
    const sun = new T.DirectionalLight(0xffdeb0, 2.09);
    sun.position.set(-3, 5, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, {
      left: -2.8,
      right: 2.8,
      top: 2.8,
      bottom: -2.8,
      near: 0.3,
      far: 14,
    });
    sun.shadow.normalBias = 0.013;
    sun.shadow.bias = -0.0005;
    sun.shadow.radius = 4;
    sun.shadow.camera.updateProjectionMatrix();
    const rim = new T.DirectionalLight(0x75eaff, 3.58);
    rim.position.set(2, 3, -4);
    scene.add(sun, rim, new T.HemisphereLight(0xd3e4ff, 0xa080a7, 1.63));
    const rand = randomStream();
    // One instanced batch for moss, river stones, petals and leaves.
    const stamps = new T.InstancedMesh(
      new T.SphereGeometry(1, 10, 8),
      new T.MeshStandardMaterial({ roughness: 0.86 }),
      2000,
    );
    const tmp = new T.Object3D();
    let count = 0;
    function stamp(
      col: number,
      x: number,
      y: number,
      z: number,
      a: number,
      b: number,
      c: number,
      tilt = 0,
    ) {
      tmp.position.set(x, y, z);
      tmp.scale.set(a, b, c);
      tmp.rotation.z = tilt;
      tmp.updateMatrix();
      stamps.setMatrixAt(count, tmp.matrix);
      stamps.setColorAt(count++, new T.Color(col));
    }
    stamp(0x182143, 0.34, -0.46, -0.1, 2.45, 0.427, 1.67);
    stamp(0x398570, 0.34, -0.235, -0.09, 2.34, 0.243, 1.49);
    for (let i = 0; i < 94; i++) {
      const a = i * 2.4,
        r = rand() * 0.5 + 0.58;
      const x = 0.34 + 1.94 * cos(a) * r,
        z = 1.16 * sin(a) * r - 0.12;
      stamp(
        [0x152c43, 0x1b4052, 0x142842][i % 3],
        x,
        -0.412,
        z,
        0.26 + rand() * 0.18,
        0.21 + rand() * 0.15,
        0.27,
        a,
      );
      stamp(
        [0x21604e, 0x296855, 0x327966, 0x459775][i % 4],
        x,
        -0.142,
        z,
        0.33,
        0.12 + rand() * 0.054,
        0.28,
      );
    }
    for (let i = 0; i < 115; i++) {
      const a = rand() * PI * 2,
        x = 0.34 + cos(a) * (1.61 + rand() * 0.64),
        z = sin(a) * (1.01 + rand() * 0.42);
      const tall = z < 0 ? 0.32 : 0.115;
      for (let j = -2; j <= 2; j++) {
        const h = tall * (0.46 + rand() * 0.9);
        stamp(
          [0x0a3d45, 0x197566, 0x55ab6d, 0x1f605b, 0x368f68][j + 2],
          x + j * h * 0.32,
          h * 0.34 - 0.044,
          z,
          h * 0.198,
          h * 0.93,
          h * 0.31,
          -j * 0.53,
        );
      }
      if (i % 4 === 0) {
        const size = rand() * 0.035 + 0.022;
        const height = tall + 0.034;
        stamp(0x34896b, x, height * 0.45, z, 0.008, height * 0.63, 0.009);
        for (let j = 0; j < 5; j++) {
          const v = j * PI * 0.4;
          stamp(
            [0xff8255, 0xffc951, 0xffeba9][i % 3],
            x + cos(v) * size,
            height + sin(v) * size,
            z,
            size * 0.57,
            size * 0.8,
            size * 0.46,
            v - PI / 2,
          );
        }
        stamp(0xff9e20, x, height, z + 0.017, size * 0.58, size * 0.58, size * 0.43);
      }
    }
    for (const side of [-1, 1]) {
      for (let j = 0; j < 4; j++) {
        const x = side * (1.36 + j * 0.18) + 0.36,
          z = -0.38 + rand() * 0.87,
          h = [0.19, 0.32, 0.486, 0.16][j];
        stamp(0xf4d29b, x, h * 0.38, z, 0.038, h * 0.55, 0.045, -0.12);
        stamp(0x14bcb5, x, h * 0.92, z, h * 0.5, h * 0.31, h * 0.49, -0.12);
        stamp(0x94fff2, x, h * 0.78, z, h * 0.466, 0.022, h * 0.47, -0.12);
        addAt(scene, glow(0x50ffce, 0.63, 0.58), x, h * 0.78, z + 0.11);
      }
    }
    stamps.count = count;
    stamps.receiveShadow = true;
    scene.add(stamps);
    for (const [x, z, width] of [
      [-0.27, 0, 1.38],
      [0.95, 0.12, 1.55],
      [-0.12, 0.08, 0.42],
      [-0.417, 0, 0.42],
      [0.56, 0.4, 0.71],
      [1.22, -0.07, 0.64],
    ]) {
      const shade = glow(0x020d21, 1);
      shade.material.blending = T.NormalBlending;
      shade.scale.set(width, 0.42 * width, 1);
      addAt(scene, shade, x, 0.03, z);
    }
    for (let i = 0; i < 64; i++) {
      const dot = solid(new T.SphereGeometry(0.009, 6, 4), i % 3 ? 0xffdc76 : 0x82ffe9);
      dot.add(glow(i % 3 ? 0xffae31 : 0x5afff2, 0.184, 0.94));
      this.motes.add(dot);
    }
  }
  // How they have looked ever since.
  private settle(t: number) {
    const { girl, dog, boy } = this, part = (of: T.Object3D, name: string) => of.getObjectByName(name)!;
    if (!this.rested) {
      this.rested = true;
      part(girl, "Stick").visible = false;
      this.branch.visible = boy.sprout.visible = true;
      girl.position.set(-0.52, -0.36, -0.1);
      girl.rotation.set(-0.05, 0.42, 0);
      for (const [way, side] of [["Near", 1], ["Far", -1]] as const) part(girl, way + "Leg").rotation.set(-1.44, 0, side * -0.1);
      dog.position.set(0.42, -0.36, 0.72);
      dog.rotation.y = 0.24;
      for (const side of [-1, 1]) {
        part(dog, "Fore" + side).rotation.set(-1.45, 0, side * 0.12);
        part(dog, "Hind" + side).rotation.set(-1.3, 0, side * 0.4);
      }
    }
    for (const [way, side] of [["Near", 1], ["Far", -1]] as const) part(girl, way + "Boot").rotation.x = 0.16 + 0.1 * sin(t * 2.2 + side);
    part(girl, "NearArm").rotation.set(0.42, 0, -0.3);
    part(girl, "FarArm").rotation.set(-0.7 + 0.05 * sin(t * 1.3), 0, -0.3);
    part(girl, "Head").rotation.set(0.05, 0.26 + 0.12 * sin(t * 0.55), 0.06 * sin(t * 0.8));
    const gnaw = sin(t * 11);
    part(dog, "Muzzle").rotation.set(0.12 + 0.08 * gnaw, 0.1, 0.18 * sin(t * 2.3));
    part(dog, "Jaw").rotation.x = 0.26 + 0.16 * gnaw;
    boy.strike({ x: 1.22, z: -0.16, yaw: -0.4, sit: 1, right: "low", left: [-0.35, 0.3, -0.4, -0.2], mood: sin(t * 0.7) > 0.55 ? "laugh" : "fond", gaze: [-0.5, -0.4], head: [0.05 + 0.02 * sin(t * 1.2), -0.16 + 0.1 * sin(t * 0.6), 0.05 * sin(t * 0.9)] }, t, 1 / 60);
  }
  draw(renderer: T.WebGLRenderer, aspect: number, t: number) {
    const upright = aspect <= 1.25;
    this.scene.background = this.sky[+upright] ??= valley(upright);
    const h = upright ? Math.max(5.72, 3.71 / aspect) : Math.max(3.21, 5.65 / aspect),
      w = h * aspect;
    const x = upright ? 0.22 : 0.23 - w * 0.218,
      y = upright ? 1.04 - h * 0.232 : 0.974;
    const cam = this.cam;
    cam.top = h / 2;
    cam.bottom = -h / 2;
    cam.left = -w / 2;
    cam.right = w / 2;
    cam.position.set(x, y + 1.59, 10);
    cam.lookAt(x, y, 0);
    cam.updateProjectionMatrix();
    const head = this.girl.getObjectByName("Head")!;
    head.rotation.set(
      -0.048 + 0.029 * sin(2 * t),
      0.043 + 0.126 * sin(t * 0.8),
      -0.042 + 0.042 * sin(t * 0.87),
    );
    this.girl.getObjectByName("NearArm")!.rotation.x = -0.096 + 0.041 * sin(2.1 * t);
    this.dog
      .getObjectByName("Muzzle")!
      .rotation.set(-0.23 + 0.05 * sin(t * 1.34), 0.51 + 0.19 * sin(0.9 * t), 0.103 * sin(1.9 * t));
    wag(this.dog, t, -1);
    flowHair(this.girl, t, 0.18, 0.04);
    blink(this.girl, this.dog, t);
    if (this.complete) this.settle(t);
    this.wisp.position.set(-1.12 + 0.141 * cos(1.5 * t), 2.13 + 0.119 * sin(1.87 * t), 0.6);
    this.lamp.position.copy(this.wisp.position);
    this.motes.children.forEach((o, i) => {
      o.position.set(
        0.23 + sin(71.8 * i) * (1.65 + 0.56 * cos(11 * i)) + 0.112 * sin(t + i),
        -0.28 + ((i * 1.73 + t * 0.079) % 3.85),
        -1.38 + 0.91 * cos(9 * i),
      );
      o.scale.setScalar(0.84 + 0.48 * sin(2.6 * t + 3.81 * i));
    });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.render(this.scene, cam);
    renderer.shadowMap.enabled = false;
  }
}
