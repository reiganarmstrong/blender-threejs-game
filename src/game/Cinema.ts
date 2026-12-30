import * as T from "three";
import { arena } from "./level";
import { beats, type Act } from "./Finale";
import type { Simulation } from "./Simulation";

const { smoothstep, lerp } = T.MathUtils;

// What the camera looks at, how many metres of height it takes in, and how far it has walked around.
export interface Pose { x: number; y: number; h: number; yaw: number; lift: number }
// Where his face is and how large he is.
export interface Face { head: { x: number; y: number }; size: number }
interface Aim { s: Simulation; t: number; head: { x: number; y: number }; size: number; tall: boolean }
interface Shot {
  from: number;
  over: number; // Seconds to glide here from the last shot. Zero is a cut.
  // `w` is the least width that has to stay in view, whatever the shape of the screen.
  aim(a: Aim): { x: number; y: number; h: number; w: number; yaw?: number; lift?: number };
}
const between = (s: Simulation, tall: boolean) => ({ x: (Math.min(s.x, s.boss.x - 3) + Math.max(s.x, s.boss.x + 1.5)) / 2, w: Math.max(9, Math.abs(s.boss.x - s.x) + (tall ? 5.4 : 8)) });
const ramp = (t: number, from: number, to: number, a: number, b: number) => lerp(a, b, smoothstep(t, from, to));

const reel: Record<Act | "arrive", Shot[]> = {
  // She is still free to move, so both of them stay in the frame.
  arrive: [
    { from: 0, over: 0.8, aim: ({ s, t, tall }) => ({ ...between(s, tall), y: 3.6, h: ramp(t, 0, 2, 11.4, 10.4), lift: 0.05 }) },
    { from: 1.9, over: 1.5, aim: ({ s, t, tall }) => ({ ...between(s, tall), y: 3.5, h: ramp(t, 1.9, 3.6, 10.2, 8.8), lift: -0.01 }) },
  ],
  fall: [
    // He falters, all by himself in the frame.
    { from: 0, over: 0.7, aim: ({ t, head }) => ({ x: head.x - 0.5, y: head.y + 0.35, h: ramp(t, 0, 1.6, 8.4, 7), w: 5.6, yaw: 0.07 }) },
    // Then the whole wood, while it goes out.
    { from: 1.45, over: 0, aim: ({ t, tall }) => ({ x: arena + (tall ? 9.4 : 7), y: ramp(t, 1.4, 4, 5.9, 5.3), h: ramp(t, 1.4, 4, 17.5, 15.5), w: tall ? 14 : 22, lift: 0.03 }) },
    // From under his chin as the hair comes.
    { from: 3.7, over: 1.1, aim: ({ t, head }) => ({ x: head.x - 1.4, y: head.y + ramp(t, 4.2, 5.4, 0.4, 1.6), h: ramp(t, 4, 5.4, 9.5, 15.5), w: 10, yaw: -0.16, lift: -0.045 }) },
    // The smallest thing in the forest.
    { from: 5.4, over: 0, aim: ({ t, s }) => ({ x: s.x + 0.35, y: s.y + ramp(t, 5.4, 6.6, 1.35, 1.05), h: ramp(t, 5.4, 6.8, 5.6, 4.7), w: 3.7, yaw: -0.14, lift: 0.05 }) },
    { from: 6.7, over: 1.5, aim: ({ t, s }) => ({ x: s.x + 0.75, y: s.y + 1.1, h: ramp(t, 7, 8.4, 4.9, 4.4), w: 4.2, yaw: 0.2, lift: 0.02 }) },
    // One spark comes down out of all that black.
    { from: 8.15, over: 0.8, aim: ({ t, s }) => ({ x: s.x + 0.45, y: s.y + ramp(t, 8.3, 9.3, 2.6, 1.7), h: 6.9, w: 4.4, yaw: 0.06, lift: 0.03 }) },
    { from: 9.05, over: 1, aim: ({ t, s }) => ({ x: s.x + 0.5, y: s.y + 1.4, h: ramp(t, 9, 11.4, 4.6, 5.4), w: 4.2, yaw: ramp(t, 9, 11.6, -0.3, 0.26), lift: 0.03 }) },
    // Two small lights, and him.
    { from: 11.45, over: 0, aim: ({ t, s, head, tall }) => ({ x: tall ? (s.x + head.x) / 2 + 0.7 : s.x + 5, y: ramp(t, 11.4, 13, 3, 3.6) + 1.6 * +tall, h: ramp(t, 11.4, 13, 9.6, 11), w: tall ? head.x - s.x + 5.4 : 14, yaw: tall ? -0.12 : -0.3, lift: -0.012 }) },
  ],
  // Steady while there is something to dodge. Everything that matters stays in the frame.
  dark: [{ from: 0, over: 1.5, aim: ({ s, tall }) => (tall ? { x: Math.min(s.x + 6.8, arena + 9.6), y: 5.2, h: 13.4, w: 16.6 } : { x: arena + 8.5, y: 4.15, h: 13.4, w: 22 }) }],
  clash: [{ from: 0, over: 1.6, aim: ({ s, t, head, tall }) => {
    const span = head.x - s.x;
    return { x: s.x + span * (tall ? 0.5 : 0.56), y: 5, h: ramp(t, 0, 3, 13.6, 14.6), w: span + (tall ? 5.6 : 9), yaw: 0.05 * Math.sin(t * 0.5), lift: 0.035 };
  } }],
  cut: [
    // A tall screen has room above and below, so he stays in the picture there from the start.
    { from: 0, over: 0.45, aim: ({ s, head, tall }) => tall ? { x: (s.x + head.x) / 2 + 0.6, y: 5.2, h: 13, w: head.x - s.x + 5.2, lift: 0.01 } : ({ x: s.x + 0.2, y: s.y + 1.15, h: 4.9, w: 3.9, yaw: -0.2, lift: 0.01 }) },
    { from: 0.72, over: 0.5, aim: ({ s, t, head, tall }) => tall ? { x: (s.x + head.x) / 2 + 0.3, y: 5.2, h: 13, w: Math.max(11, head.x - s.x + 6), yaw: ramp(t, 0.7, 2.3, 0, 0.1), lift: 0 } : ({ x: s.x + ramp(t, 0.7, 2, 0.6, 1.6), y: s.y + ramp(t, 0.7, 2, 1.4, -0.4), h: ramp(t, 0.7, 2, 6.6, 12.5), w: ramp(t, 0.7, 2, 6, 10), yaw: ramp(t, 0.7, 2.3, -0.2, 0.2), lift: -0.02 }) },
    // Low and square on: the whole mane, the moon that goes through it, and what was underneath.
    { from: 2.22, over: 0, aim: ({ t, head, size }) => ({ x: head.x + ramp(t, 2.4, 3.2, 0.3, 0.9), y: head.y + ramp(t, 2.4, 3.3, 0.8, 1.05) * size, h: ramp(t, 2.3, 3.3, 13.2, 14), w: 11.5, yaw: 0.08, lift: 0.01 }) },
    { from: 4.2, over: 0, aim: () => ({ x: arena + 13.6, y: 3.2, h: 11, w: 9.5 }) },
  ],
  free: [
    { from: 0, over: 1, aim: ({ s, t }) => ({ x: s.boss.x + 1, y: ramp(t, 0, 2.2, 3.4, 1.7), h: ramp(t, 0, 2.4, 10.5, 6.4), w: 6.2 }) },
    { from: 2.5, over: 1.5, aim: ({ s, t, tall }) => ({ x: s.boss.x + (tall ? 1.3 : 0.75), y: 0.95, h: ramp(t, 3, 7, 4, 3.3), w: 4.2, yaw: ramp(t, 3, 7, -0.1, 0.1), lift: 0.05 }) },
    // One hair. It is enough.
    { from: 7, over: 1, aim: ({ s, t }) => ({ x: s.boss.x + ramp(t, 7.4, 8.8, 1.2, 1.35), y: 1.05, h: ramp(t, 7.4, 8.8, 3, 2.75), w: 4, yaw: 0.06, lift: 0.07 }) },
    { from: 9, over: 1.5, aim: ({ s }) => ({ x: s.boss.x + 1.2, y: 1.6, h: 6, w: 5.4 }) },
  ],
};

export class Cinema {
  private key = "";
  private clock = 0;
  private from: Pose | null = null;
  private last: Pose | null = null;
  // The black bars, 0 to 1.
  bars = 0;
  clear() {
    this.key = "";
    this.from = this.last = null;
    this.bars = 0;
  }
  // `play` is where the everyday camera would stand. Scenes start from it and give it back.
  frame(s: Simulation, play: Pose, { head, size }: Face, aspect: number, dt: number, snap: boolean): Pose {
    const f = s.finale;
    const scene = f.scene;
    this.bars = snap ? +scene : T.MathUtils.damp(this.bars, +scene, 5, dt);
    if (this.bars < 0.002) this.bars = 0;
    const arriving = !f.act && s.fighting && s.boss.action === "arrive";
    if (!f.act && !arriving && !this.last) return play;
    // The everyday camera takes over again once the fight is on, and once the morning is won.
    const free = s.won || (!f.act && !arriving);
    const act = f.act ?? "arrive", now = f.act ? f.time : s.boss.arrival;
    const shots = reel[act], index = free ? -1 : shots.filter((shot) => now >= shot.from).length - 1, shot = shots[Math.max(0, index)];
    const over = s.won ? 2.8 : free ? 1.2 : shot.over;
    let aim = play;
    if (!free) {
      const { w, ...a } = shot.aim({ s, t: now, head, size, tall: aspect <= 5 / 4 });
      // The bars take a little off the top and the bottom.
      aim = { yaw: 0, lift: 0.096, ...a, h: Math.max(a.h, w / aspect) * (1 + 0.16 * +scene * +(aspect > 1)) };
    }
    const key = act + index;
    if (key !== this.key) {
      this.key = key;
      this.clock = 0;
      this.from = this.last ?? play;
      if (!over) this.from = null;
    }
    this.clock += dt;
    if (snap || (over && this.clock >= over)) this.from = null;
    if (this.from) {
      const k = smoothstep(this.clock / over, 0, 1), a = this.from;
      aim = { x: lerp(a.x, aim.x, k), y: lerp(a.y, aim.y, k), h: a.h * (aim.h / a.h) ** k, yaw: lerp(a.yaw, aim.yaw, k), lift: lerp(a.lift, aim.lift, k) };
    }
    if (free && !s.won && !this.from) this.clear();
    else this.last = aim;
    return aim;
  }
}

// The whole picture goes white as the mane comes off, and the colour comes back out of it.
export const whiteout = ({ finale: f }: Simulation) => (f.act === "cut" ? smoothstep(f.time, beats.cut.white - 0.12, beats.cut.white + 0.28) * (1 - smoothstep(f.time, 4.45, 5.8)) : 0);
// Great blows hang in the air for a moment.
export function pace(s: Simulation) {
  const f = s.finale;
  if (f.act === "cut") return f.time > 2.38 && f.time < 2.46 ? 0.2 : f.time >= 2.46 && f.time < 3.1 ? 0.7 : 1;
  if (s.time - f.struckAt < 0.1) return 0.2;
  return s.time - f.parryAt < 0.06 ? 0.25 : 1;
}
