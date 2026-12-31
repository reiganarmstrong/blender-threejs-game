import { CombatEffects, powerDisplay, styles } from "./CombatEffects";
import * as T from "three";
import { loadModel } from "./assets";
import { Title } from "./Title";
import { Cast } from "./Cast";
import { entrance } from "./Boss";
import { BossView } from "./BossView";
import { spare } from "./Eclipse";
import { colorsAt } from "./Forest";
import { Cinema, pace, whiteout, type Pose } from "./Cinema";
import { Speech } from "./Speech";
import { StoryView } from "./StoryView";
import { before, isAct, landed } from "./Story";
import type { Act, Actor } from "./Script";
import { compose, holdAbovePit } from "./Framing";
import { vistaSwell } from "./Monuments";
import { offstage, Pace, rehearse } from "./Rehearsal";
import { World } from "./World";
import { ForestAudio } from "./Audio";
import { arena, course, end, hints, lasting, powers, shrines, sidePaths, zones } from "./level";
import { bossHP, clamp, Simulation, type Effect, type Kept, type Move } from "./Simulation";
import { rounds } from "./Finale";

interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
}
const formsUrl = "/assets/models/forms.glb";
const modelUrl = "/assets/models/cast.glb";
const wondersUrl = "/assets/models/wonders.glb";
const radianceUrl = "/assets/models/radiance.glb";
const unhairedUrl = "/assets/models/unhaired.glb";
const vistasUrl = "/assets/models/vistas.glb";
const saveKey = "friendship-stick-shrine-v1";
const keptKey = "friendship-stick-boons-v1";
const toldKey = "friendship-stick-story-v1";
const finishedKey = "friendship-stick-finished-v1";
const step = 1 / 120;
// How hard each blow of the last showdown shakes the picture, in seconds of shaking.
const jolts: Partial<Record<Effect, number>> = { howl: 0.2, assemble: 0.16, reveal: 0.42, falter: 0.22, mane: 0.5, knock: 0.42, burst: 0.4, thorns: 0.3, clash: 0.36, sever: 0.55, erupt: 0.3, icicle: 0.14, slam: 0.2, drop: 0.3, plop: 0.12 };
const blows = { Ember: "#ff8a3a", Frost: "#7fe6ff", Volt: "#ffe04a", Dark: "#a77bff" };
const night = "M17 2A11 11 0 1 0 22 16A9 9 0 0 1 17 2Z";
const [dusk, sunrise] = [new T.Color(0xff2266), new T.Color(0xffd2a0)];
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
// Hurries whoever is talking.
const nexts = ["KeyE", "Enter"];
// The names on the buttons a player is holding: a controller's, or the ones on the glass.
const padNames: Record<string, string> = { Space: "A", Shift: "B", J: "X", K: "RB", L: "LB", "→": "stick" };
const touchNames: Record<string, string> = { Space: "Jump", Shift: "Dash", J: "Strike", K: "Cleave", L: "Howl", "→": "›" };
const touch = matchMedia("(pointer: coarse)");
const buttons = [
  "Space",
  "ShiftLeft",
  "KeyJ",
  "KeyE",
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
const stage = shrines.length; // The dev jump past the last shrine starts at the showdown.
const el = (id: string) => document.getElementById(id)!;
const developer = import.meta.env.DEV || new URLSearchParams(location.search).get("dev") === "1";
const picker = el("checkpoints") as HTMLDialogElement;
const help = el("help") as HTMLDialogElement;
const start = el("start") as HTMLButtonElement;
const audio = new ForestAudio();
const heading = document.querySelector("h1")!;
const fullTitle = heading.innerHTML;
const still = matchMedia("(prefers-reduced-motion: reduce)");
function checkpoint() {
  try {
    const index = Math.floor(Number(localStorage.getItem(saveKey)) || 0);
    // Saves from before boons were kept also predate the shrine past the moonwhale.
    const older = localStorage.getItem(keptKey) === null && index === 5;
    return clamp(index + +older, 0, shrines.length - 1);
  } catch {
    return 0;
  }
}
// Believe only the parts of a save that name something real.
function keepsakes(): Kept {
  let saved: Partial<Record<keyof Kept, unknown>> | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(keptKey) ?? "null");
  } catch {
    /* A damaged save only loses its boons. */
  }
  const known = <K,>(from: unknown, real: K[]) => real.filter((name) => Array.isArray(from) && from.includes(name));
  const riddles = [...course, ...sidePaths].flatMap((p) => (p.riddle ? [p.riddle.kind] : []));
  return { boons: known(saved?.boons, lasting), solved: known(saved?.solved, riddles) };
}

// The scenes and jokes this journey has already been through.
function history(): Act[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(toldKey) ?? "[]");
    return Array.isArray(saved) ? saved.filter(isAct) : [];
  } catch {
    return [];
  }
}
function everFinished() {
  try {
    return localStorage.getItem(finishedKey) === "1";
  } catch {
    return false;
  }
}

export class GameApp {
  private scene = new T.Scene();
  private hold = 0; // How far the camera is kept from following a fall.
  private slack = 0;
  private falling = false;
  private cam = new T.PerspectiveCamera(38, 1, 0.1, 150);
  private renderer: T.WebGLRenderer;
  private pace: Pace;
  private world = new World(this.scene);
  private cast!: Cast;
  private boss = new BossView();
  private staging!: StoryView;
  private speech = new Speech();
  private combat = new CombatEffects();
  private title!: Title;
  private menuTime = 0;
  private state = new Simulation();
  private mode: "menu" | "playing" | "paused" | "victory" = "menu";
  private ready = false;
  private error: string | null = null;
  private previous = 0;
  private manual: number | null = null;
  private pressed = new Set<string>();
  private pad = new Set<string>();
  private center = new T.Vector2(3, 2.55);
  private quest: Simulation["riddles"]["frame"] = null;
  private focus = 0;
  private hitstop = 0;
  private shake = 0;
  private rim = new T.DirectionalLight(0x72fff4, 3.4);
  private uiKey = "";
  private stored = checkpoint();
  private kept: Kept | undefined = this.stored ? keepsakes() : undefined;
  private told: Act[] = history();
  private finished = everFinished();
  // How far back the everyday camera stands. Scenes move the camera itself, and must never feed back into this.
  private distance = 20;
  private struck = new Set<string>(); // Keys that went down since the last frame.
  private testing = false;
  private late = false; // This test starts at the showdown.
  private cinema = new Cinema();
  private white = 0;
  private named = Infinity; // When his name went up.
  private head = new T.Vector3();
  private suspended?: { state: Simulation; paused: boolean };
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.pace = new Pace(this.renderer);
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
    if (this.title) this.draw(0, true);
  };
  async init() {
    try {
      const [model, forms, vistas, wonders, radiance, unhaired] = await Promise.all([modelUrl, formsUrl, vistasUrl, wondersUrl, radianceUrl, unhairedUrl].map(url => loadModel(url, { alignBaseToZero: false })));
      this.title = new Title(model.scene);
      this.title.complete = this.finished;
      this.world.pieces.load(wonders.scene);
      this.world.vista.load(vistas.scene);
      this.cast = new Cast(this.scene, model.scene, forms.scene, this.state);
      this.cast.radiate(radiance.scene);
      this.boss.load(unhaired.scene);
      this.scene.add(spare(this.boss));
      this.staging = new StoryView(this.scene, model.scene, this.world);
      this.listen();
      this.draw(0, true);
      await this.warm();
      this.ready = true;
      this.menu();
      requestAnimationFrame(this.tick);
    } catch (e) {
      this.error = String(e);
      console.error(e);
      start.textContent = "Could not load game";
    }
  }
  // Do the slow first-time work behind the title, while the button still says it is loading.
  private async warm() {
    const breath = () => new Promise((done) => setTimeout(done));
    // The title is still being drawn on the graphics card. Grow the riddles and banks meanwhile.
    for (const plant of this.world.plantings()) {
      await breath();
      plant();
    }
    await breath();
    // Stand at the shrine the run will start from, so its banks are already there.
    this.state = new Simulation(this.stored, this.kept);
    this.mode = "playing";
    offstage(this.renderer, () => this.draw(0, true));
    this.mode = "menu";
    for (const picture of await this.world.pictures) this.renderer.initTexture(picture);
    await rehearse(this.renderer, this.scene, this.cam, [...this.world.spares(), ...this.cast.spares(), ...this.boss.spares(), ...this.staging.spares()]);
  }
  private menu() {
    const paused = this.mode === "paused",
      won = this.mode === "victory",
      home = this.mode === "menu";
    el("menu").hidden = !(paused || won || home);
    el("hud").hidden = home || paused || won;
    el("pause").hidden = this.mode !== "playing";
    el("menu").classList.toggle("compact", paused);
    el("menu").classList.toggle("won", won);
    if (paused) heading.textContent = "Paused";
    else heading.innerHTML = fullTitle;
    el("summary").hidden = !paused;
    el("summary").textContent = zones[this.state.zone];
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
    el("testing").hidden = !developer;
    el("testing").classList.toggle("active", this.testing);
    this.updateTestLabel();
  }
  private updateTestLabel() {
    el("testing").querySelector("span")!.textContent = this.testing
      ? `Test ${this.late ? stage + 1 : this.state.save + 1}/${stage + 1}`
      : "Test";
  }
  // Without anything to keep, the next run is a new journey.
  private save(index: number, kept?: Kept) {
    if (this.testing) return;
    this.stored = index;
    this.kept = kept;
    // Nothing kept, nothing told.
    if (!kept) this.remember([]);
    try {
      localStorage.setItem(saveKey, String(index));
      localStorage.setItem(keptKey, JSON.stringify(kept ?? { boons: [], solved: [] }));
    } catch {
      /* Session-only saves still work. */
    }
  }
  private remember(told: Act[]) {
    this.told = told;
    try {
      localStorage.setItem(toldKey, JSON.stringify(told));
    } catch {
      /* She remembers until the page is closed. */
    }
  }
  private play(reset = false) {
    if (!this.ready || help.open || picker.open) return;
    if (this.mode !== "paused" || reset) {
      if (this.testing) {
        this.startRun(this.state.save);
        return;
      }
      if (reset) this.save(0);
      this.startRun(this.stored);
      return;
    }
    this.resume();
  }
  private startRun(index: number) {
    const s = (this.state = new Simulation(index, this.testing ? undefined : this.kept));
    if (this.testing && this.late) s.finale.begin();
    if (this.testing && !this.late) {
      s.title = zones[s.zone];
      s.line = hints[index];
      s.messageTime = 2.5;
    } else if (index && !this.testing) {
      s.title = zones[s.zone];
      s.line = hints[index];
    }
    // A new journey starts from the first scene. Anyone waking at a shrine has lived through the way there.
    if (!index && !this.testing) this.remember([]);
    s.story.start([...before(index), ...(this.testing ? [] : this.told), ...(this.testing && this.late ? (["thanks", "confront"] as const) : [])]);
    this.clean();
    this.named = Infinity;
    s.emit = (type, x, y) => {
      this.cast.burst(type, x, y, s.element);
      audio.effect(type);
      if (type === "hurt") {
        // A short freeze and a kick of the camera give each hit some weight.
        this.hitstop = 0.075;
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches) this.shake = 0.34;
      }
      if (type === "reveal" && !s.boss.brisk) this.named = s.time;
      if (jolts[type] && !matchMedia("(prefers-reduced-motion: reduce)").matches) this.shake = Math.max(this.shake, jolts[type]);
      if (type === "bloom" || type === "heartwood") this.save(s.save, s.kept);
      if (type === "save") {
        this.save(s.save, s.kept);
        this.updateTestLabel();
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
          el("hud").animate([{ backgroundColor: "#b7fff566" }, { backgroundColor: "transparent" }], {
            duration: 830,
          });
      }
      if (type === "win" && !this.testing) {
        this.save(0);
        this.finished = this.title.complete = true;
        try {
          localStorage.setItem(finishedKey, "1");
        } catch {
          /* The morning still lasts until the page is closed. */
        }
      }
    };
    this.resume();
  }
  private clean() {
    this.cast.clear();
    this.boss.reset();
    this.cinema.clear();
    this.speech.clear();
  }
  private resume(paused = false) {
    this.pressed.clear();
    this.mode = paused ? "paused" : "playing";
    this.manual = null;
    this.previous = performance.now();
    this.menu();
    if (paused) audio.rest();
    else audio.start();
    this.draw(0, true);
  }
  private togglePicker() {
    if (picker.open) {
      picker.close();
      return;
    }
    this.pressed.clear();
    const current = this.mode === "menu" ? this.stored : this.testing && this.late ? stage : this.state.save;
    const rows = Array.from(el("shrines").children) as HTMLButtonElement[];
    rows.forEach((row, i) => row.setAttribute("aria-current", String(i === current)));
    picker.showModal();
    rows[current].focus();
  }
  private testCheckpoint(index: number) {
    if (!this.testing && (this.mode === "playing" || this.mode === "paused"))
      this.suspended = { state: this.state, paused: this.mode === "paused" };
    this.testing = true;
    this.late = index === stage;
    picker.close();
    this.startRun(Math.min(index, stage - 1));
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
    this.clean();
    this.resume(paused);
  }
  private setupTesting() {
    el("testing").onclick = () => this.togglePicker();
    el("leave-test").onclick = el("return").onclick = () => this.leaveTest();
    [...shrines, shrines[stage - 1]].forEach((shrine, i) => {
      const row = document.createElement("button");
      row.setAttribute("aria-keyshortcuts", String(i + 1));
      const key = document.createElement("kbd");
      key.textContent = String(i + 1);
      const name = document.createElement("span");
      name.textContent = i === stage ? "Showdown" : zones[shrine.zone];
      const detail = document.createElement("small");
      detail.textContent = i === 0 ? "Trailhead" : ["", "High fork", "Wall climb", "Shield grove", "Moonwhale", "Ember tide", "Boss fight", "The last dark"][i];
      row.append(key, name, detail);
      row.onclick = () => this.testCheckpoint(i);
      el("shrines").append(row);
    });
  }
  private pause() {
    if (this.mode === "playing") {
      this.mode = "paused";
      this.pressed.clear();
      audio.rest();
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
      // Quicker than a frame is still a tap.
      if (this.struck.delete(code) && keys[code] === "jump" && this.mode === "playing" && this.state.story.watching) this.state.story.tap();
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
    this.struck.add(code);
    if (nexts.includes(code)) this.state.story.tap();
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
      if (developer && !e.shiftKey) {
        const index = Number(e.key) - 1;
        if (e.code === "KeyT" || (Number.isInteger(index) && index >= 0 && index <= stage)) {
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
    el("bubble").onpointerdown = (e) => {
      e.preventDefault();
      this.state.story.tap();
    };
    // While a scene plays, the whole picture is the button.
    const picture = el("game-canvas");
    picture.onpointerdown = (e) => {
      if (this.mode !== "playing" || !this.state.story.watching) return;
      e.preventDefault();
      picture.setPointerCapture(e.pointerId);
      this.input("Space", true);
    };
    picture.onlostpointercapture = () => this.input("Space", false);
    document.querySelectorAll<HTMLButtonElement>("[data-key]").forEach((b) => {
      b.onpointerdown = (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        this.input(b.dataset.key!, true);
      };
      b.onlostpointercapture = () => this.input(b.dataset.key!, false);
    });
  }
  private controller = false;
  private gamepad() {
    const pad = navigator.getGamepads?.().find(Boolean);
    this.controller = !!pad;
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
    if (this.pace.behind) return;
    const dt = clamp((now - this.previous) / 1000, 0, 0.1);
    this.previous = now;
    if (this.manual !== null || picker.open) return;
    if (this.mode === "menu") {
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
        this.menuTime += dt;
        this.draw(dt);
      }
    } else if (this.mode === "victory") {
      // The three of them and the morning keep moving behind the title.
      if (still.matches) return;
      this.advance(dt);
      audio.ambient(this.state);
      this.draw(dt);
    } else if (this.mode === "playing") {
      const down = (...names: string[]) => names.some((name) => this.pressed.has(name));
      const dir = +down("KeyD", "ArrowRight") - +down("KeyA", "ArrowLeft");
      this.state.finale.holding = down("KeyJ", "KeyZ", "KeyK", "KeyX", "KeyL", "KeyC");
      if (this.hitstop > 0) this.hitstop -= dt;
      else this.advance(dt * pace(this.state), dir, down("Space", "KeyW", "ArrowUp"));
      this.struck.clear();
      const { story } = this.state;
      if (!this.testing && story.told && story.told.size !== this.told.length && !this.state.won) this.remember([...story.told]);
      audio.ambient(this.state);
      if (story.finished) {
        this.mode = "victory";
        this.menu();
        this.staging.settle();
      }
      this.draw(dt);
    }
  };
  // Advance by the frame's real elapsed time, in substeps no longer than `step`.
  // Snapping to fixed steps made every frame move a different amount.
  private advance(dt: number, dir = 0, held = false) {
    for (let left = dt; left > 1e-6; ) {
      const h = Math.min(step, left);
      const { story } = this.state, hurried = story.rushing;
      this.state.step(h, dir, held);
      left -= h;
      // A tap stops exactly where the next line begins.
      if (hurried && !story.rushing) break;
    }
  }
  private draw(dt: number, snap = false) {
    const s = this.state,
      t = this.manual ?? s.time;
    if (this.mode === "menu") {
      this.title.draw(this.renderer, this.cam.aspect, this.manual ?? this.menuTime);
      this.pace.mark();
      return;
    }
    const wide = s.fighting;
    const p = s.safe.platform,
      next = s.next;
    // Ease down as the pair approach a high trail exit, keeping both feet and landing in view.
    const drop = p.exit ? Math.max(0, p.y - p.exit.y) : 0;
    const descent = drop > 4 ? T.MathUtils.smoothstep(s.x, p.x, p.end - 0.83) : 0;
    const climbing = p.feature || next?.feature || p.lights || s.caught;
    // Each shrine she wakes opens the view a little further.
    // It draws back as the World Tree burns higher, then opens on the whole of it for the morning.
    const swell = vistaSwell.value;
    const reveal = T.MathUtils.smoothstep(s.dawn, 0.7, 5.8);
    // The actors keep up when a scene is hurried along.
    const hurry = s.story.rushing ? 8 : 1;
    const h = Math.max(
      wide ? 12.8 + 2.6 * swell + 5 * reveal : climbing ? 13.45 + descent * 2.4 : 10.6 + Math.min(1, s.save) * 0.75 + s.save * 0.12,
      // A tall screen comes closer for the morning, or it would see under the bank.
      (s.won ? 13 : wide ? 20 : 16.3) / this.cam.aspect,
    );
    const look = p.shaft ? 0.14 : p.direction === -1 ? -1.62 : 2.84;
    const x = wide
      ? (arena + end) / 2
      : Math.min(s.x + look, end - Math.min(11, (h * this.cam.aspect) / 2) + 0.4);
    const slope = next ? clamp(next.y - s.safe.y, -5, 5) * clamp((s.x - p.end + 6) / 5, 0, 1) : 0;
    const followY = wide
      ? 3.25 + 1.3 * swell + 2.6 * reveal
      : p.shaft
        ? s.y + 2.23
        : s.caught || s.flight > 0
          ? s.y + 1.88
          : climbing
            ? s.safe.y + 1.83 + (s.y - s.safe.y) * 0.72 + slope * 0.45
            : s.safe.y + 2.26 + clamp((s.y - s.safe.y) * 0.36, -1.3, 1.52) + Math.min(0, slope) * 0.54;
    const landingView = p.y - drop * 0.54 + Math.max(0, s.y - p.y) + Math.min(0, s.y - p.y) * 0.27;
    let view = { x, y: T.MathUtils.lerp(followY, landingView, descent), h };
    // Settle on a riddle and leave it again without a jolt.
    const quest = wide ? null : s.riddles.frame;
    if (quest) this.quest = quest;
    this.focus = snap ? +!!quest : T.MathUtils.damp(this.focus, +!!quest, 4.5, dt);
    if (this.quest && this.focus > 0.002) {
      const tall = Math.max(this.quest.height, 16.3 / this.cam.aspect);
      // Rest on the middle of the puzzle, unless a narrow screen has to keep up with her.
      const slack = (tall * this.cam.aspect) / 2 - 3.2;
      view = {
        x: T.MathUtils.lerp(x, clamp(this.quest.x + (s.x - this.quest.x) * 0.3, s.x - slack, s.x + slack), this.focus),
        y: T.MathUtils.lerp(view.y, this.quest.y, this.focus),
        h: T.MathUtils.lerp(h, tall, this.focus),
      };
    }
    if (!wide) view = compose(s, view, this.cam.aspect);
    const distance = view.h / (2 * Math.tan(T.MathUtils.degToRad(this.cam.fov / 2)));
    const offset = this.center.distanceTo(new T.Vector2(view.x, view.y));
    this.center.lerp(new T.Vector2(view.x, view.y), snap || offset > 13 ? 1 : 1 - Math.exp(-dt * 8.8));
    const z = (this.distance = snap ? distance : T.MathUtils.lerp(this.distance, distance, 1 - Math.exp(-dt * 3.4)));
    this.shake = Math.max(0, this.shake - dt);
    const clash = s.finale.act === "clash" && s.finale.time > 1.2 && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const jolt = this.shake * this.shake * 2.2 + (clash ? 0.012 + 0.03 * s.finale.effort : 0);
    const sx = jolt * Math.sin(t * 71),
      sy = jolt * Math.sin(t * 59 + 1.3);
    const zoom = 2 * Math.tan(T.MathUtils.degToRad(this.cam.fov / 2));
    // The hold rides on top of the everyday framing. Once she is back on her feet, what is left of it eases off.
    const hold = wide ? 0 : holdAbovePit(s, this.center.y, z * zoom) - this.center.y;
    const landed = !!s.ground && this.falling;
    this.falling = !s.ground;
    this.slack = snap || offset > 13 ? 0 : (landed ? this.hold - hold : this.slack) * Math.exp(-dt * 8.8);
    this.hold = hold + this.slack;
    const face = { head: this.head.set(s.boss.x, s.boss.y, 0), size: 1.2 * s.finale.swell };
    const shot = this.cinema.frame(s, { x: this.center.x, y: this.center.y + this.hold, h: z * zoom, yaw: 0, lift: 0.096 }, face, this.cam.aspect, dt * hurry, snap);
    this.look(shot, sx, sy);
    this.rim.color.copy(colorsAt(this.center.x)[8]).lerp(dusk, this.world.vista.dusk).lerp(sunrise, reveal);
    this.staging.update(s, t, dt * hurry, shot.x);
    this.world.draw(s, shot.x, shot.y, this.cam.aspect, t, shot.h / zoom);
    this.cast.draw(s, t, dt * hurry);
    this.boss.draw(s, t, dt * hurry);
    this.world.eclipse.update(s, t, face.head, face.size);
    this.renderer.render(this.scene, this.cam);
    this.pace.mark();
    this.combat.draw(s, this.cam, t);
    this.speech.update(s, this.cam, this.whereabouts, this.controller ? "Y" : touch.matches ? "×" : "E");
    this.hud();
  }
  // Just over somebody's head.
  private whereabouts = (who: Actor, to: T.Vector3) => {
    const s = this.state;
    // Two heads close together: whoever speaks, their words go over both.
    if (s.story.aside && (who === "Girl" || who === "Spirit")) {
      const above = this.cast.crown("girl", to)?.y ?? -Infinity, over = this.cast.crown("spirit", to)?.y ?? -Infinity;
      const spot = this.cast.crown(who === "Girl" ? "girl" : "spirit", to);
      return spot && spot.setY(Math.max(above, over));
    }
    if (who === "Girl") return this.cast.crown("girl", to);
    if (who === "Dog") return this.cast.crown("dog", to);
    if (who === "Spirit") return this.cast.crown("spirit", to);
    if (who === "Boy" || landed(s) || s.story.within("confront", "ripple", "shaved")) return this.staging.crown(to);
    return to.set(s.boss.x, s.boss.y + 1.5, 0);
  };
  // Stand the camera where this shot wants it.
  private look({ x, y, h, yaw, lift, z: deep = 0 }: Pose, sx: number, sy: number) {
    const z = h / (2 * Math.tan(T.MathUtils.degToRad(this.cam.fov / 2)));
    this.cam.position.set(x + sx + z * Math.sin(yaw), Math.max(0.35, y + z * lift + sy), deep + z * Math.cos(yaw));
    this.cam.lookAt(x + sx * 0.6, y + sy * 0.6, deep);
  }
  private hud() {
    const s = this.state, f = s.finale;
    const arriving = s.boss.action === "arrive" && !f.act && s.boss.arrival < entrance.name;
    const introducing = s.fighting && !f.act && s.time >= this.named && s.time - this.named < 2.8;
    // A riddle's hint fills every silence until it is solved.
    const hint = s.messageTime > 0 ? null : s.riddles.hint;
    const [title, line] = hint ?? [s.title, s.line];
    const { watching } = s.story;
    const key = [
      this.controller, touch.matches, s.charges, s.element, s.storm, s.sun, s.wings, s.heartwood, s.aegis && Math.floor(s.petals * 24),
      s.save,
      s.zone,
      s.hp,
      s.ward,
      s.weary,
      s.messageTime > 0,
      s.pieces.voyage,
      title,
      line,
      !!hint,
      s.fighting,
      s.boss.hp,
      s.boss.power,
      f.act,
      arriving,
      introducing,
      f.lit,
      s.won,
      watching,
    ].join("/");
    if (this.uiKey !== key) {
      this.uiKey = key;
      el("zone").textContent = zones[s.zone];
      el("hearts").innerHTML =
        "<i>♥</i>".repeat(s.hp) +
        '<i class="empty">♥</i>'.repeat(s.fullHp - s.hp) +
        (s.ward ? '<i class="ward">♥</i>' : "");
      el("hearts").setAttribute("aria-label", s.hp + " of " + s.fullHp + " health" + (s.ward ? ", one golden heart" : ""));
      el("hud").dataset.weary = String(s.weary);
      el("power").innerHTML = powerDisplay(s);
      el("skills").style.setProperty("--infusion", s.element ? styles[s.element].color : "");
      // Lessons wait for the story to finish, and the clash has a prompt of its own.
      el("hint").hidden = (s.messageTime <= 0 && !hint) || f.act === "clash" || watching;
      // Out of the way while the whale swims below.
      el("hint").classList.toggle("high", s.pieces.voyage === "sailing");
      el("hint").querySelector("strong")!.textContent = title;
      const names = this.controller ? padNames : touch.matches ? touchNames : {};
      el("hint").querySelector("span")!.replaceChildren(
        ...line.split(/\b(Space|Shift|J|K|L)\b|(→)/).filter(Boolean).map((word) => {
          if (!names[word]) return word;
          const key = document.createElement("kbd");
          key.textContent = names[word];
          return key;
        }),
      );
      const boss = el("boss"), { power } = s.boss;
      el("hud").classList.toggle("scene", watching || s.won);
      el("hud").classList.toggle("pushing", f.act === "clash");
      boss.hidden = !s.fighting || s.won || arriving;
      el("reveal").hidden = !introducing;
      boss.dataset.act = f.act ?? "fight";
      boss.style.setProperty("--power", blows[power]);
      el("boss-power").setAttribute("d", power === "Dark" ? night : styles[power].path);
      el("boss-power").setAttribute("fill", power === "Frost" ? "none" : "currentColor");
      el("boss-hp").textContent = f.act ? "" : power;
      boss.querySelector("b")!.style.width = (100 * s.boss.hp) / bossHP + "%";
      // Three locks of night, burned away one round at a time.
      el("locks").setAttribute("aria-label", `${rounds - f.lit} of ${rounds} locks of darkness left`);
      Array.from(el("locks").children).forEach((lock, i) => lock.classList.toggle("lit", i < f.lit));
      const strike = this.controller ? "X" : touch.matches ? "Strike" : "J";
      el("clash").hidden = f.act !== "clash";
      el("clash").querySelector("kbd")!.textContent = strike;
      el("skip").hidden = !watching && !(arriving && !s.boss.brisk);
      const go = document.createElement("kbd");
      go.textContent = this.controller ? "A" : "Space";
      const verb = (word: string) => (touch.matches && !this.controller ? [word] : [word + " ", go.cloneNode(true)]);
      el("skip").firstElementChild!.replaceChildren(...(watching && s.story.reel ? [...verb("Tap"), " to go on · hold to skip"] : [...verb("Hold"), " to skip"]));
    }
    const hud = el("hud").style;
    hud.setProperty("--bars", String(this.cinema.bars));
    hud.setProperty("--skip", (s.story.skipping || f.skipping || s.boss.skipping) * 100 + "%");
    hud.setProperty("--push", String(f.push));
    hud.setProperty("--effort", String(f.effort));
    // Nothing fades while the picture holds still.
    const white = this.mode === "victory" && still.matches ? 0 : whiteout(s);
    if (white !== this.white) {
      el("white").hidden = !white;
      el("white").style.setProperty("--white", String((this.white = white)));
    }
    [s.dashCD, s.cleaveCD, s.howlCD].forEach((n, i) => {
      const b = el("skills").children[i] as HTMLElement;
      const spent = i === 0 && !s.airDash && !s.ground;
      b.style.setProperty("--ready", 100 * (spent ? 0 : 1 - clamp(n / [0.52, 5, 8][i], 0, 1)) + "%");
      const label = spent ? "—" : n > 0 ? String(Math.ceil(n)) : touch.matches ? ["Dash", "Cleave", "Howl"][i] : ["Shift", "K", "L"][i];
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
      getCamera: () => self.cam.position.toArray(),
      setTime: (t: number) => {
        this.manual = t;
        this.draw(0, true);
      },
      setCamera: (pose: CameraPose) => {
        this.cam.position.set(...pose.position);
        this.cam.lookAt(...pose.target);
        this.renderer.render(this.scene, this.cam);
        this.combat.draw(this.state, this.cam, this.manual ?? this.state.time);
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
        return { meshes, triangles: Math.round(triangles), loadedModels: this.ready ? [modelUrl, formsUrl, vistasUrl, wondersUrl, radianceUrl, unhairedUrl] : [] };
      },
      getState: () => ({
        mode: this.mode,
        x: this.state.x,
        y: this.state.y,
        view: { x: this.center.x, y: this.center.y + this.hold, h: 2 * this.cam.position.z * Math.tan(T.MathUtils.degToRad(this.cam.fov / 2)) },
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
