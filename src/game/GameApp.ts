import * as T from "three";
import { loadModel } from "./assets";
import { Title } from "./Title";
import { Cast } from "./Cast";
import { colorsAt } from "./Forest";
import { World } from "./World";
import { ForestAudio } from "./Audio";
import { arena, end, hints, powers, shrines, zones } from "./level";
import { bossHP, clamp, Simulation, type Move } from "./Simulation";

interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
}
const modelUrl = "/assets/models/cast.glb";
const saveKey = "friendship-stick-shrine-v1";
const step = 1 / 120;
const keys: Record<string, Move> = {
  Space: "jump",
  KeyW: "jump",
  ArrowUp: "jump",
  ShiftLeft: "dash",
  ShiftRight: "dash",
  KeyJ: "attack",
  KeyZ: "attack",
  KeyK: "cleave",
  KeyX: "cleave",
  KeyL: "howl",
  KeyC: "howl",
};
const buttons = [
  "Space",
  "ShiftLeft",
  "KeyJ",
  "",
  "KeyL",
  "KeyK",
  "",
  "",
  "",
  "Escape",
  "",
  "",
  "",
  "",
  "ArrowLeft",
  "ArrowRight",
];
const el = (id: string) => document.getElementById(id)!;
const developer = import.meta.env.DEV || new URLSearchParams(location.search).get("dev") === "1";
const picker = el("checkpoints") as HTMLDialogElement;
const allAbilities = picker.querySelector<HTMLInputElement>('[value="all"]')!;
const help = el("help") as HTMLDialogElement;
const start = el("start") as HTMLButtonElement;
const audio = new ForestAudio();
const initialTitle = document.querySelector("h1")!;
function checkpoint() {
  try {
    return clamp(Math.floor(Number(localStorage.getItem(saveKey)) || 0), 0, shrines.length - 1);
  } catch {
    return 0;
  }
}

export class GameApp {
  private scene = new T.Scene();
  private cam = new T.PerspectiveCamera(38, 1, 0.1, 150);
  private renderer: T.WebGLRenderer;
  private world = new World(this.scene);
  private cast!: Cast;
  private title!: Title;
  private menuTime = 0;
  private state = new Simulation();
  private mode: "menu" | "playing" | "paused" | "ending" | "victory" = "menu";
  private ready = false;
  private error: string | null = null;
  private previous = 0;
  private manual: number | null = null;
  private ending = 0;
  private pressed = new Set<string>();
  private pad = new Set<string>();
  private center = new T.Vector2(3, 2.55);
  private hitstop = 0;
  private shake = 0;
  private rim = new T.DirectionalLight(0x72fff4, 3.4);
  private uiKey = "";
  private stored = checkpoint();
  private testing = false;
  private suspended?: { state: Simulation; paused: boolean };
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    const key = new T.DirectionalLight(0xffe1be, 2.16);
    key.position.set(5, 8, 5);
    this.rim.position.set(-3, 6, -6);
    this.scene.add(key, this.rim, new T.HemisphereLight(0xc5dcff, 0xa890bc, 1.74));
    this.resize();
    window.addEventListener("resize", this.resize);
  }
  private resize = () => {
    this.cam.aspect = innerWidth / innerHeight;
    this.cam.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.setSize(innerWidth, innerHeight);
    if (this.ready) this.draw(0, true);
  };
  async init() {
    try {
      const model = await loadModel(modelUrl, { alignBaseToZero: false });
      this.title = new Title(model.scene);
      this.cast = new Cast(this.scene, model.scene, this.state);
      this.listen();
      this.draw(0, true);
      this.ready = true;
      this.menu();
      requestAnimationFrame(this.tick);
    } catch (e) {
      this.error = String(e);
      console.error(e);
      start.textContent = "Could not load game";
    }
  }
  private menu() {
    const paused = this.mode === "paused",
      won = this.mode === "victory",
      home = this.mode === "menu";
    el("menu").hidden = !(paused || won || home);
    el("hud").hidden = home || paused || won;
    el("pause").hidden = this.mode !== "playing";
    el("menu").classList.toggle("compact", !home);
    if (!home) initialTitle.textContent = won ? "Dawn returns" : "Paused";
    el("summary").hidden = home;
    el("summary").textContent = won ? "“" + this.state.line + "”" : zones[this.state.zone];
    start.disabled = false;
    start.querySelector("span")!.textContent = paused
      ? "Resume"
      : won
        ? "Play again"
        : this.stored
          ? "Continue"
          : "Begin journey";
    el("new").hidden = this.testing || won || (!paused && !this.stored);
    el("leave-test").hidden = el("return").hidden = !this.testing;
    el("testing").hidden = !developer || this.mode === "ending";
    el("testing").classList.toggle("active", this.testing);
    this.updateTestLabel();
  }
  private updateTestLabel() {
    el("testing").querySelector("span")!.textContent = this.testing
      ? `Test ${this.state.save + 1}/${shrines.length}`
      : "Test";
  }
  private save(index: number) {
    if (this.testing) return;
    this.stored = index;
    try {
      localStorage.setItem(saveKey, String(index));
    } catch {
      /* Session-only saves still work. */
    }
  }
  private play(reset = false) {
    if (!this.ready || help.open || picker.open || this.mode === "ending") return;
    if (this.mode !== "paused" || reset) {
      if (this.testing) {
        this.startRun(this.state.save, this.state.allAbilities);
        return;
      }
      if (reset) this.save(0);
      this.startRun(this.stored);
      return;
    }
    this.resume();
  }
  private startRun(index: number, unlock = false) {
    const s = (this.state = new Simulation(index, unlock));
    if (this.testing) {
      s.title = zones[s.zone];
      s.line = unlock
        ? "All abilities ready. Double jump, Shift to dash, K and L for specials."
        : hints[index];
      s.messageTime = 2.5;
    } else if (index) {
      s.title = zones[s.zone];
      s.line = hints[index];
    }
    this.cast.clear();
    s.emit = (type, x, y) => {
      this.cast.burst(type, x, y);
      audio.effect(type);
      if (type === "hurt") {
        // A short freeze and a kick of the camera give each hit some weight.
        this.hitstop = 0.075;
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches) this.shake = 0.34;
      }
      if (type === "howl" && !matchMedia("(prefers-reduced-motion: reduce)").matches) this.shake = Math.max(this.shake, 0.2);
      if (type === "save") {
        this.save(s.save);
        this.updateTestLabel();
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
          el("hud").animate([{ backgroundColor: "#b7fff566" }, { backgroundColor: "transparent" }], {
            duration: 830,
          });
      }
      if (type === "win") {
        this.mode = "ending";
        this.ending = 2;
        this.save(0);
      }
    };
    this.resume();
  }
  private resume(paused = false) {
    this.pressed.clear();
    this.mode = paused ? "paused" : "playing";
    this.manual = null;
    this.previous = performance.now();
    this.menu();
    audio.start();
    this.draw(0, true);
  }
  private togglePicker() {
    if (picker.open) {
      picker.close();
      return;
    }
    this.pressed.clear();
    const current = this.mode === "menu" ? this.stored : this.state.save;
    const rows = Array.from(el("shrines").children) as HTMLButtonElement[];
    rows.forEach((row, i) => row.setAttribute("aria-current", String(i === current)));
    picker.showModal();
    rows[current].focus();
  }
  private testCheckpoint(index: number) {
    if (!this.testing && (this.mode === "playing" || this.mode === "paused"))
      this.suspended = { state: this.state, paused: this.mode === "paused" };
    this.testing = true;
    picker.close();
    this.startRun(index, allAbilities.checked);
  }
  private leaveTest() {
    picker.close();
    this.testing = false;
    if (!this.suspended) {
      this.startRun(this.stored);
      return;
    }
    const { state, paused } = this.suspended;
    this.state = state;
    this.suspended = undefined;
    this.cast.clear();
    this.resume(paused);
  }
  private setupTesting() {
    el("testing").onclick = () => this.togglePicker();
    el("leave-test").onclick = el("return").onclick = () => this.leaveTest();
    shrines.forEach((shrine, i) => {
      const row = document.createElement("button");
      row.setAttribute("aria-keyshortcuts", String(i + 1));
      const key = document.createElement("kbd");
      key.textContent = String(i + 1);
      const name = document.createElement("span");
      name.textContent = zones[shrine.zone];
      const detail = document.createElement("small");
      detail.textContent = i === 0 ? "Trailhead" : (powers[i - 1] ?? "Boss fight");
      row.append(key, name, detail);
      row.onclick = () => this.testCheckpoint(i);
      el("shrines").append(row);
    });
  }
  private pause() {
    if (this.mode === "playing") {
      this.mode = "paused";
      this.pressed.clear();
      this.menu();
    } else if (this.mode === "paused") this.play();
  }
  private mute() {
    audio.toggle();
    el("audio")
      .querySelector("use")!
      .setAttribute("href", audio.muted ? "#mute" : "#sound");
    const label = audio.muted ? "Unmute" : "Mute";
    el("audio").setAttribute("aria-label", label);
    el("audio").title = label + " (M)";
  }
  private input(code: string, down: boolean) {
    if (!down) {
      this.pressed.delete(code);
      return;
    }
    if (picker.open) return;
    if (help.open) {
      if (code === "Escape") help.close();
      return;
    }
    if (code === "KeyM") {
      this.mute();
      return;
    }
    if (code === "KeyF") {
      el("full").click();
      return;
    }
    if (code === "Escape") {
      this.pause();
      return;
    }
    if (this.mode !== "playing") {
      if (code === "Enter" || code === "Space") this.play();
      return;
    }
    this.pressed.add(code);
    if (keys[code]) this.state.press(keys[code]);
  }
  private listen() {
    if (developer) this.setupTesting();
    start.onclick = () => this.play();
    el("pause").onclick = () => this.pause();
    el("new").onclick = () => this.play(true);
    el("controls").onclick = () => help.showModal();
    el("audio").onclick = () => this.mute();
    el("full").hidden = !document.fullscreenEnabled;
    el("full").onclick = () =>
      void (
        document.fullscreenElement
          ? document.exitFullscreen()
          : document.documentElement.requestFullscreen()
      ).catch(() => {});
    window.addEventListener("keydown", (e) => {
      if (help.open || e.ctrlKey || e.metaKey || e.altKey) return;
      if (developer && this.mode !== "ending" && !e.shiftKey) {
        const index = Number(e.key) - 1;
        if (e.code === "KeyT" || (Number.isInteger(index) && index >= 0 && index < shrines.length)) {
          e.preventDefault();
          if (!e.repeat) {
            if (e.code === "KeyT") this.togglePicker();
            else this.testCheckpoint(index);
          }
          return;
        }
      }
      if (picker.open) return;
      if (
        e.target instanceof HTMLButtonElement &&
        e.target.matches(":focus-visible") &&
        (e.code === "Space" || e.code === "Enter") &&
        this.mode !== "playing"
      )
        return;
      if (keys[e.code] || e.code.startsWith("Arrow")) e.preventDefault();
      if (!e.repeat) this.input(e.code, true);
    });
    window.addEventListener("keyup", (e) => this.input(e.code, false));
    window.addEventListener("blur", () => {
      if (this.mode === "playing") this.pause();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.mode === "playing") this.pause();
    });
    for (const [i, code] of ["ShiftLeft", "KeyK", "KeyL"].entries()) {
      const b = document.createElement("button");
      b.dataset.key = code;
      b.title = powers[i + 1];
      b.setAttribute("aria-label", b.title);
      b.innerHTML = "<span></span>";
      el("skills").append(b);
    }
    document.querySelectorAll<HTMLButtonElement>("[data-key]").forEach((b) => {
      b.onpointerdown = (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        this.input(b.dataset.key!, true);
      };
      b.onlostpointercapture = () => this.input(b.dataset.key!, false);
    });
  }
  private gamepad() {
    const pad = navigator.getGamepads?.().find(Boolean);
    const next = new Set<string>();
    if (pad) {
      pad.buttons.forEach((b, i) => {
        if (b.pressed && buttons[i]) next.add(buttons[i]);
      });
      if (axisDirection(pad.axes[0]) > 0) next.add("ArrowRight");
      if (axisDirection(pad.axes[0]) < 0) next.add("ArrowLeft");
    }
    for (const key of this.pad) if (!next.has(key)) this.input(key, false);
    for (const key of next) if (!this.pad.has(key)) this.input(key, true);
    this.pad = next;
  }
  private tick = (now: number) => {
    requestAnimationFrame(this.tick);
    this.gamepad();
    const dt = clamp((now - this.previous) / 1000, 0, 0.1);
    this.previous = now;
    if (this.manual !== null || picker.open) return;
    if (this.mode === "menu") {
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
        this.menuTime += dt;
        this.draw(dt);
      }
    } else if (this.mode === "ending") {
      this.ending -= dt;
      this.draw(dt);
      if (this.ending <= 0) {
        this.mode = "victory";
        this.menu();
      }
    } else if (this.mode === "playing") {
      const down = (...names: string[]) => names.some((name) => this.pressed.has(name));
      const dir = +down("KeyD", "ArrowRight") - +down("KeyA", "ArrowLeft");
      // Advance by the frame's real elapsed time, in substeps no longer than `step`.
      // Snapping to fixed steps made every frame move a different amount.
      if (this.hitstop > 0) this.hitstop -= dt;
      else {
        const held = down("Space", "KeyW", "ArrowUp");
        for (let left = dt; left > 1e-6; ) {
          const h = Math.min(step, left);
          this.state.step(h, dir, held);
          left -= h;
        }
      }
      audio.ambient(this.state.fighting);
      this.draw(dt);
    }
  };
  private draw(dt: number, snap = false) {
    const s = this.state,
      t = this.manual ?? s.time + (s.won ? 2 - this.ending : 0);
    if (this.mode === "menu") {
      this.title.draw(this.renderer, this.cam.aspect, this.manual ?? this.menuTime);
      return;
    }
    const wide = s.fighting;
    const p = s.safe.platform,
      next = s.next;
    // Ease down as the pair approach a high trail exit, keeping both feet and landing in view.
    const drop = p.exit ? Math.max(0, p.y - p.exit.y) : 0;
    const descent = drop > 4 ? T.MathUtils.smoothstep(s.x, p.x, p.end - 0.83) : 0;
    const climbing = p.feature || next?.feature || p.lights || s.caught;
    const h = Math.max(
      !wide && climbing ? 13.45 + descent * 2.4 : s.save > 0 && !wide ? 11.45 : 10.6,
      (wide ? 20 : 16.3) / this.cam.aspect,
    );
    const distance = h / (2 * Math.tan(T.MathUtils.degToRad(this.cam.fov / 2)));
    const look = p.shaft ? 0.14 : p.direction === -1 ? -1.62 : 2.84;
    const x = wide
      ? (arena + end) / 2
      : Math.min(s.x + look, end - Math.min(11, (h * this.cam.aspect) / 2) + 0.4);
    const slope = next ? clamp(next.y - s.safe.y, -5, 5) * clamp((s.x - p.end + 6) / 5, 0, 1) : 0;
    const followY = wide
      ? 2.3
      : p.shaft
        ? s.y + 2.23
        : s.caught || s.flight > 0
          ? s.y + 1.88
          : climbing
            ? s.safe.y + 1.83 + (s.y - s.safe.y) * 0.72 + slope * 0.45
            : s.safe.y + 2.26 + clamp((s.y - s.safe.y) * 0.36, -1.3, 1.52) + Math.min(0, slope) * 0.54;
    const landingView = p.y - drop * 0.54 + Math.max(0, s.y - p.y) + Math.min(0, s.y - p.y) * 0.27;
    const y = T.MathUtils.lerp(followY, landingView, descent);
    const offset = this.center.distanceTo(new T.Vector2(x, y));
    this.center.lerp(new T.Vector2(x, y), snap || offset > 13 ? 1 : 1 - Math.exp(-dt * 8.8));
    // A fall only costs a heart once the girl has left the bottom of the screen.
    s.viewFloor = this.center.y - h / 2;
    const z = snap ? distance : T.MathUtils.lerp(this.cam.position.z, distance, 1 - Math.exp(-dt * 5));
    this.shake = Math.max(0, this.shake - dt);
    const jolt = this.shake * this.shake * 2.2;
    const sx = jolt * Math.sin(t * 71),
      sy = jolt * Math.sin(t * 59 + 1.3);
    this.cam.position.set(this.center.x + sx, this.center.y + z * 0.096 + sy, z);
    this.cam.lookAt(this.center.x + sx * 0.6, this.center.y + sy * 0.6, 0);
    if (s.boss.hp <= bossHP / 2) this.rim.color.setHex(0xff2266);
    else this.rim.color.copy(colorsAt(this.center.x)[8]);
    this.world.draw(s, this.center.x, this.center.y, this.cam.aspect, t, z);
    this.cast.draw(s, t, dt);
    this.renderer.render(this.scene, this.cam);
    this.hud();
  }
  private hud() {
    const s = this.state;
    const key = [
      s.save,
      s.zone,
      s.hp,
      s.ward,
      s.messageTime > 0,
      s.title,
      s.line,
      s.fighting,
      s.boss.hp,
      s.won,
    ].join("/");
    if (this.uiKey !== key) {
      this.uiKey = key;
      el("zone").textContent = zones[s.zone];
      el("hearts").innerHTML =
        "<i>♥</i>".repeat(s.hp) +
        '<i class="empty">♥</i>'.repeat(5 - s.hp) +
        (s.ward ? '<i class="ward">♥</i>' : "");
      el("hearts").setAttribute("aria-label", s.hp + " of 5 health" + (s.ward ? ", one golden heart" : ""));
      el("dialogue").hidden = s.messageTime <= 0;
      el("dialogue").querySelector("strong")!.textContent = s.title;
      el("dialogue").querySelector("span")!.textContent = s.line;
      el("boss").hidden = !s.fighting || s.won;
      el("boss").querySelector("i")!.style.width = (100 * s.boss.hp) / bossHP + "%";
    }
    [s.dashCD, s.cleaveCD, s.howlCD].forEach((n, i) => {
      const b = el("skills").children[i] as HTMLElement;
      b.hidden = s.abilityLevel < i + 2;
      if (b.hidden) return;
      const spent = i === 0 && !s.airDash && !s.ground;
      b.style.setProperty("--ready", 100 * (spent ? 0 : 1 - clamp(n / [0.52, 5, 8][i], 0, 1)) + "%");
      const label = spent ? "—" : n > 0 ? String(Math.ceil(n)) : ["Shift", "K", "L"][i];
      if (b.textContent !== label) b.firstChild!.textContent = label;
    });
  }
  getDebugHandle() {
    const self = this;
    return {
      get ready() {
        return self.ready;
      },
      get error() {
        return self.error;
      },
      setTime: (t: number) => {
        this.manual = t;
        this.draw(0, true);
      },
      setCamera: (pose: CameraPose) => {
        this.cam.position.set(...pose.position);
        this.cam.lookAt(...pose.target);
        this.renderer.render(this.scene, this.cam);
      },
      getSceneStats: () => {
        let meshes = 0,
          triangles = 0;
        this.scene.traverse((o) => {
          if (o instanceof T.Mesh) {
            meshes++;
            triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
          }
        });
        return { meshes, triangles: Math.round(triangles), loadedModels: this.ready ? [modelUrl] : [] };
      },
      getState: () => ({
        mode: this.mode,
        x: this.state.x,
        y: this.state.y,
        hp: this.state.hp,
        checkpoint: this.state.save,
        testing: this.testing,
        abilityLevel: this.state.abilityLevel,
      }),
    };
  }
}
function axisDirection(v: number) {
  return Math.abs(v) > 0.29 ? Math.sign(v) : 0;
}
export type GameDebugHandle = ReturnType<GameApp["getDebugHandle"]>;
