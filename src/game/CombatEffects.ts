import { Vector3, type PerspectiveCamera } from "three";
import { gifts } from "./Boons";
import {
  clamp,
  guardClosed,
  howlRadius,
  shockDelay,
  waveTime,
  waveFade,
  type Element,
  type Item,
  type Simulation,
} from "./Simulation";


const { sin, cos, PI } = Math;
const tau = PI * 2;
export const styles = {
  Ember: {
    color: "#ff6326",
    light: "#ffdc65",
    label: "Burn",
    path: "M12 1C16 8 10 9 17 12Q19 10 18 7C30 25 0 28 5 12L8 9Q7 14 10 13C7 8 14 7 12 1Z",
  },
  Frost: {
    color: "#45dcff",
    light: "#d2ffff",
    label: "Freeze",
    path: "M12 1V23M8 4L12 7L16 4M8 20L12 17L16 20M2 6L22 18M2 18L22 6M3 10L7 9L6 5M18 19L17 15L21 14M3 14L7 15L6 19M18 5L17 9L21 10",
  },
  Volt: { color: "#ffd322", light: "#ffffaf", label: "Lightning", path: "M13 1H21L14 10H21L5 24L10 14H4Z" },
  Heart: {
    color: "#ff4579",
    light: "#ffe5ef",
    label: "Heal",
    path: "M12 22C-6 10 6-2 12 6C18-2 30 10 12 22Z",
  },
};
const glyphs = new Map(Object.values(styles).map((s) => [s.path, new Path2D(s.path)]));

export function powerDisplay(s: Simulation) {
  const e = s.element;
  const chips = s.kept.boons.map((boon) => {
    const { color, light, label, path } = gifts[boon];
    // The ring round the shield fills as its petals grow back.
    const grown = boon === "shield" ? Math.floor(s.petals * 24) / 24 : 1;
    return `<i class="${grown < 1 ? "budding" : ""}" style="--boon:${color};--light:${light};--grown:${grown * 100}%" role="img" aria-label="${label}${grown < 1 ? ", regrowing" : ""}"><svg viewBox="-1 -1 26 26" aria-hidden="true"><path d="${path}"/></svg></i>`;
  });
  const blessings = chips.length ? `<div class="boons">${chips.join("")}</div>` : "";
  if (!e) return blessings;
  const { color, path, label } = styles[e];
  return `<div class="infusion" style="--element:${color}">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}" fill="${e === "Frost" ? "none" : "currentColor"}"/></svg>
    <div>${e} +${e === "Ember" ? 2 : 1} · ${label}
    <div class="charges" aria-label="${s.charges} hits left">${Array.from({ length: 5 }, (_, i) => (i < s.charges ? "<i></i>" : "<i class='spent'></i>")).join("")}</div></div></div>${blessings}`;
}

// Draw in camera-projected coordinates so bars stay upright through dives and squash poses.
export class CombatEffects {
  private c = document.querySelector<HTMLCanvasElement>("#combat")!.getContext("2d")!;
  private projected = new Vector3();
  private reduced = matchMedia("(prefers-reduced-motion: reduce)");
  private glow(x: number, y: number, r: number, color: string) {
    const c = this.c;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color + "bb");
    g.addColorStop(0.42, color + "52");
    g.addColorStop(1, color + "00");
    c.fillStyle = g;
    c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  private bolt(x: number, y: number, dx: number, dy: number, t: number, width = 1) {
    const c = this.c;
    c.beginPath();
    c.moveTo(x, y);
    for (let i = 1; i <= 9; i++) {
      const u = i / 9,
        k = sin(u * PI) * sin(i * 17 + Math.floor(t * 19) * 4) * 0.13;
      c.lineTo(x + dx * u - dy * k, y + dy * u + dx * k);
    }
    for (const [w, color] of [
      [7, "#884aff88"],
      [3.6, "#ffca11"],
      [1.6, "#ffffed"],
    ] as const) {
      c.lineWidth = w * width;
      c.strokeStyle = color;
      c.stroke();
    }
  }
  // Local origin is the base. The flame curls upward, the ice shard has two lit facets.
  private plume(e: Element, x: number, y: number, size: number, angle: number, t: number) {
    const c = this.c;
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(size / 32, size / 32);
    if (e === "Volt") this.bolt(0, 0, 0, -32, t, 1.35);
    else if (e === "Ember") {
      const bend = sin(t * 11) * 10;
      for (const color of ["#ff390ad9", "#ff9c14", "#fff6a3"]) {
        c.beginPath();
        c.moveTo(0, 2);
        c.bezierCurveTo(-19, -5, bend + 5, -19, bend, -35);
        c.bezierCurveTo(bend + 15, -13, 14, -4, 0, 2);
        c.fillStyle = color;
        c.fill();
        c.scale(0.61, 0.72);
      }
    } else {
      c.beginPath();
      c.moveTo(-6, -5);
      c.lineTo(1, -34);
      c.lineTo(7, -9);
      c.lineTo(1, 1);
      c.closePath();
      c.fillStyle = "#2ea2f6db";
      c.fill();
      c.lineWidth = 1.3;
      c.strokeStyle = "#acfbff";
      c.stroke();
      c.beginPath();
      c.moveTo(-6, -5);
      c.lineTo(1, -34);
      c.lineTo(0, -10);
      c.closePath();
      c.fillStyle = "#e5ffff";
      c.fill();
    }
    c.restore();
  }
  private aura(e: Element, x: number, y: number, r: number, t: number) {
    const c = this.c;
    const { color } = styles[e];
    this.glow(x, y, r * 1.7, color);
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4 + t * 2;
      const k = (i / 7 + t * 1.25) % 1;
      if (e === "Volt") {
        if (i % 2 === 0)
          this.bolt(
            x + r * cos(a),
            y + r * sin(a),
            r * (cos(a + 1.6) - cos(a)),
            r * (sin(a + 1.6) - sin(a)),
            t + i,
            0.72,
          );
      } else if (e === "Frost") {
        c.beginPath();
        c.ellipse(x, y + (k - 0.5) * r * 1.75, r * (1 + k * 0.5), r * 0.35, -0.26, a, a + 2.6);
        c.strokeStyle = i % 2 ? "#cefaffcc" : "#47caffaa";
        c.lineWidth = 1.6;
        c.stroke();
        this.plume(e, x + r * cos(a) * 0.75, y + r * sin(a) * 0.68, r * 0.64, a + PI / 2, t);
      } else {
        this.plume(e, x + r * cos(a) * 0.7, y + r * 0.25, r * (1.1 + sin(a) * 0.48), cos(a) * 0.42, t + i);
        c.fillStyle = "#fff6a3";
        c.fillRect(x + cos(a) * r, y - 2 * r * k, 2.5, 3.5);
      }
    }
  }
  private item(item: Item, x: number, y: number, t: number) {
    const c = this.c;
    const { color, light, path } = styles[item];
    if (item !== "Heart") this.aura(item, x, y, 26, t);
    else this.glow(x, y, 42, color);
    c.save();
    c.translate(x, y);
    c.fillStyle = "#07152a";
    c.strokeStyle = color;
    c.lineWidth = 2.5;
    c.beginPath();
    c.arc(0, 0, 20, 0, tau);
    c.fill();
    c.stroke();
    c.strokeStyle = light;
    c.lineWidth = 1;
    c.beginPath();
    c.arc(0, 0, 23, t * 2, t * 2 + PI);
    c.stroke();
    c.translate(-14, -14);
    c.scale(14 / 12, 14 / 12);
    c.lineWidth = 1.7;
    c.strokeStyle = light;
    c.fillStyle = color;
    const glyph = glyphs.get(path)!;
    if (item !== "Frost") c.fill(glyph);
    c.stroke(glyph);
    c.restore();
  }
  private text(label: string, x: number, y: number, size: number, color: string) {
    const c = this.c;
    c.font = "900 " + size + "px system-ui,sans-serif";
    c.textAlign = "center";
    c.lineWidth = 4;
    c.strokeStyle = "#051122";
    c.strokeText(label, x, y);
    c.fillStyle = color;
    c.fillText(label, x, y);
  }
  // Scorched ground, marked lightning and whatever the girl is suffering from.
  private hazards(s: Simulation, point: (x: number, y: number, z?: number) => { x: number; y: number }, t: number) {
    const c = this.c;
    for (const h of s.hazards) {
      // The boss's lightning is drawn with the rest of his attacks.
      if (Math.abs(h.x - s.x) > 18 || (s.fighting && h.element === "Volt")) continue;
      const p = point(h.x, h.y, 0.35);
      if (h.element === "Ember") {
        // Blaze draws the flames. This is the light they throw.
        const rise = clamp((s.time - h.born) / 0.2, 0, 1) * clamp((h.until - s.time) / 0.4, 0, 1);
        this.glow(p.x, p.y - 8, 34 * rise + 1, styles.Ember.color);
      } else if (s.time < h.at) {
        // The ring closes on the moment of impact.
        const k = clamp((s.time - h.born) / (h.at - h.born), 0, 1);
        this.glow(p.x, p.y, 46, "#8f4dff");
        c.lineWidth = 3;
        for (const [r, color] of [[40, "#ffd322"], [40 + 62 * (1 - k), "#ffffd0"]] as const) {
          c.beginPath();
          c.ellipse(p.x, p.y, r, r * 0.27, 0, 0, tau);
          c.strokeStyle = color;
          c.stroke();
        }
        c.globalAlpha = 0.25 + 0.5 * k;
        this.bolt(p.x + 30 * sin(t * 31), p.y, -22 * sin(t * 19), -70 - 60 * k, t, 0.5);
        c.globalAlpha = 1;
      } else {
        this.glow(p.x, p.y - 20, 105, styles.Volt.color);
        this.bolt(p.x, p.y, 34, -440, t, 3);
        this.bolt(p.x, p.y, -52, -430, t + 3, 1.5);
        for (const side of [-1, 1]) this.bolt(p.x, p.y, side * 62, -9, t + side, 1);
      }
    }
    const a = s.ailment;
    const p = point(s.x, s.y + 0.85, 0.4);
    if (a.burnTicks) this.glow(p.x, p.y + 20, 60, styles.Ember.color);
    if (a.shockAt) {
      const k = clamp((a.shockAt - s.time) / shockDelay, 0, 1);
      this.aura("Volt", p.x, p.y, 36, t);
      c.beginPath();
      c.arc(p.x, p.y, 44 + 60 * k, 0, tau);
      c.lineWidth = 2.5;
      c.strokeStyle = "#ffffd0";
      c.stroke();
    }
  }
  draw(s: Simulation, camera: PerspectiveCamera, t: number) {
    const c = this.c,
      canvas = c.canvas;
    const dpr = Math.min(devicePixelRatio, 1.75);
    const w = Math.round(innerWidth * dpr),
      h = Math.round(innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, w, h);
    const u = (h * camera.projectionMatrix.elements[5]) / (2 * camera.position.z * 64);
    c.scale(u, u);
    c.lineCap = c.lineJoin = "round";
    const point = (x: number, y: number, z = 0) => {
      const v = this.projected.set(x, y, z).project(camera);
      return { x: ((1 + v.x) * w) / (2 * u), y: ((1 - v.y) * h) / (2 * u) };
    };
    for (const d of s.drops) {
      if (Math.abs(d.x - s.x) > 18) continue;
      const age = s.time - (d.born ?? -1);
      const p = point(d.x, d.y + 0.1 * sin(t * 4) + 0.52 * sin(PI * Math.min(1, age / 0.32)), 0.48);
      this.item(d.item, p.x, p.y, t);
    }
    const wave = s.wave;
    if (wave?.element) {
      c.globalAlpha = clamp(1 - (wave.age - waveTime) / waveFade, 0, 1);
      const open = clamp(wave.age / 0.105, 0, 1);
      const height = 0.24 + 0.76 * open;
      for (let i = -9; i <= 9; i++) {
        const k = i / 9;
        const p = point(
          wave.x + wave.face * (wave.distance - 1.44 * k * k),
          wave.y + height * 2.14 * k,
          0.64,
        );
        this.plume(
          wave.element,
          p.x,
          p.y,
          height * (13 + 28 * (1 - k * k) + 6 * sin(i * 21 + t * 15)),
          -wave.face * (PI / 2 + k * 0.92),
          t + i,
        );
      }
      c.globalAlpha = 1;
    }
    this.hazards(s, point, t);
    for (const pulse of s.pulses) {
      const k = (s.time - pulse.at) / 0.8;
      const p = point(pulse.x, pulse.y, 0.5);
      const r = (pulse.howl ? howlRadius * 64 : 143) * (1 - (1 - k) ** 3);
      const { color, light } = styles[pulse.element];
      c.save();
      if (!pulse.howl) {
        // Pass the pickup ring behind the hound's face during the reveal.
        const head = point(s.dog.x + 0.55 * s.dog.face, s.dog.y + 0.94, 0.4);
        c.beginPath();
        c.rect(0, 0, w / u, h / u);
        c.moveTo(head.x + 31, head.y);
        c.ellipse(head.x, head.y, 31, 25, 0, 0, tau);
        c.clip("evenodd");
      }
      c.globalAlpha = (1 - k * k) * (this.reduced.matches ? 0.45 : 1);
      c.save();
      c.globalAlpha *= pulse.howl ? 0.6 : 0.32;
      if (!pulse.howl) this.glow(p.x, p.y, Math.max(1, r * 0.85), color);
      if (pulse.element === "Frost") {
        // The leading edge carries ice, with a separate spiral of wind falling behind.
        for (let j = 0; j < 7; j++) {
          const a = j * 2.4 + 6 * k;
          c.beginPath();
          c.ellipse(p.x, p.y + (j - 3) * r * 0.14, r * (1.35 - j * 0.08), r * 0.24, -0.26, a, a + 2.4);
          c.strokeStyle = j % 2 ? "#ecffff" : "#7de8ff99";
          c.lineWidth = j % 2 ? 1.8 : 5;
          c.stroke();
        }
      }
      c.restore();
      for (let i = 0; i < 36; i++) {
        const a = (i * tau) / 36 + k * 0.54;
        const x = p.x + r * cos(a),
          y = p.y + r * sin(a);
        if (pulse.element === "Volt")
          this.bolt(x, y, r * (cos(a + tau / 36) - cos(a)), r * (sin(a + tau / 36) - sin(a)), t + i, 1.4);
        else
          this.plume(pulse.element, x, y, (25 + 17 * sin(i * 17)) * (1 - k * 0.65), a + PI / 2 + 0.6, t + i);
        if (i % 6 === 0) {
          c.strokeStyle = i % 12 ? color : light;
          c.lineWidth = i % 12 ? 5 : 2;
          c.beginPath();
          c.arc(p.x, p.y, r * (1 - i / 120), a + 3 * k, a + 3 * k + 1.95);
          c.stroke();
        }
      }
      c.restore();
    }
    const scale = clamp(dpr / u, 1, 1.7);
    const heightFor = [104, 96, 124, 62, 96];
    for (const f of [...s.foes, s.boss]) {
      if (f.hp <= 0 || Math.abs(f.x - s.x) > 17 || (f === s.boss && !s.fighting)) continue;
      const p = point(f.x, f.y);
      if (f.burnTicks) this.glow(p.x, p.y + 12, 64, styles.Ember.color);
      if (f.shockAt) this.aura("Volt", p.x, p.y, 38, t);
      if (f.frozenUntil > s.time) this.aura("Frost", p.x, p.y, 40, t);
      if (!("kind" in f)) continue;
      c.save();
      c.translate(p.x, p.y - heightFor[f.kind]);
      c.scale(scale, scale);
      const x = 0,
        y = 0;
      const width = 78;
      c.fillStyle = "#081125";
      c.fillRect(x - width / 2 - 2, y - 2, width + 4, 13);
      c.fillStyle = "#592a42";
      c.fillRect(x - width / 2, y, width, 9);
      const lost = s.impacts.reduce(
        (sum, i) => sum + (i.target === f ? i.amount * clamp(1 - (s.time - i.at - 0.16) * 2.7, 0, 1) : 0),
        0,
      );
      c.fillStyle = "#fff4bb";
      c.fillRect(x - width / 2, y, width * Math.min(1, (f.hp + lost) / f.max), 9);
      c.fillStyle = f.block > 0 ? "#94cdff" : "#ff6259";
      c.fillRect(x - width / 2, y, (width * f.hp) / f.max, 9);
      c.fillStyle = "#081125";
      for (let i = 1; i < f.max; i++) c.fillRect(x - width / 2 + (width * i) / f.max - 0.7, y, 1.4, 9);
      const guarded = guardClosed(f);
      const state = f.kind === 4 || f.kind === 3 ? (guarded ? "GUARD  " : "OPEN  ") : "";
      this.text(state + f.hp + "/" + f.max, x, y - 6, 13, state && !guarded ? "#81ffca" : "#fff7e4");
      c.restore();
    }
    for (const hit of s.impacts) {
      const k = s.time - hit.at;
      const p = point(hit.x, hit.y);
      const el = hit.element;
      if (el && k < 0.42) {
        c.globalAlpha = 1 - k / 0.42;
        if (el === "Ember") this.glow(p.x, p.y, 45 + 100 * k, styles.Ember.color);
        else this.aura(el, p.x, p.y, 25 + 64 * k, t);
        if (el === "Volt" && (hit.secondary || !hit.target.hp)) this.bolt(p.x, p.y, 26, -340, t, 2);
      }
      c.globalAlpha = clamp((1 - k) * 3, 0, 1);
      // Rise above the bar, staggering rapid hits across three lanes.
      const target = hit.target;
      const rise = "kind" in target ? heightFor[target.kind] : 85;
      const offset = ((Math.floor(hit.at * 10) % 3) - 1) * 33;
      c.save();
      c.translate(p.x + offset * scale, Math.max(34 * scale, p.y - rise - (30 + 61 * k) * scale));
      c.scale(scale, scale);
      this.text(
        hit.amount ? String(hit.amount) : el ? styles[el].label.toUpperCase() : "BLOCK",
        0,
        0,
        hit.amount || el ? (hit.secondary ? 22 : 31) + 9 * Math.exp(-k * 12) : 17,
        el ? styles[el].light : hit.amount ? "#fff9dc" : "#9ddfff",
      );
      c.restore();
      c.globalAlpha = 1;
    }
  }
}
