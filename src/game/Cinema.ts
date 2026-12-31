import * as T from "three";
import { arena } from "./level";
import { beats, type Act, toss } from "./Finale";
import { scripts } from "./Script";
import { pond } from "./Props";
import { spot, stands } from "./StoryView";
import { entrance } from "./Boss";
import type { Simulation } from "./Simulation";

const { smoothstep, lerp } = T.MathUtils;

// What the camera looks at, how many metres of height it takes in, and how far it has walked around.
export interface Pose { x: number; y: number; h: number; yaw: number; lift: number; z?: number }
// Where his face is and how large he is.
export interface Face { head: { x: number; y: number }; size: number }
interface Aim { s: Simulation; t: number; head: { x: number; y: number }; size: number; tall: boolean; play: Pose }
interface Shot {
  from: number;
  over: number; // Seconds to glide here from the last shot. Zero is a cut.
  // `w` is the least width that has to stay in view, whatever the shape of the screen.
  aim(a: Aim): { x: number; y: number; h: number; w: number; yaw?: number; lift?: number; z?: number };
}
const between = (s: Simulation, tall: boolean) => ({ x: (Math.min(s.x, s.boss.x - 3) + Math.max(s.x, s.boss.x + 1.5)) / 2, w: Math.max(9, Math.abs(s.boss.x - s.x) + (tall ? 5.4 : 8)) });
const ramp = (t: number, from: number, to: number, a: number, b: number) => lerp(a, b, smoothstep(t, from, to));

type Scene = "fetch" | "ledge" | "thorns" | "fire" | "thanks" | "confront" | "credits";
const { fetch: f, ledge, thorns, fire, thanks, confront: c, reunion: r } = scripts;
const F = f.at, C = c.at, R = r.at;
const home = arena + 12.6; // Where the two of them become one.
const arriving = ({ s, tall }: Aim) => ({ ...between(s, tall), y: 3.6, h: ramp(s.boss.arrival, 0, 2, 11.4, 10.4), lift: 0.05 });
// The three ways to look at an argument.
const him = (h = 5.4, w = 5.4): Shot["aim"] => ({ head, t }) => ({ x: head.x + 0.1, y: head.y + 0.05, h: h + 0.05 * Math.sin(t * 0.7), w, yaw: 0.12, lift: 0 });
const them = (h = 3.6, w = 4.1): Shot["aim"] => ({ s, t }) => ({ x: s.x + 0.05, y: s.y + 1.32, h: h + 0.03 * Math.sin(t * 0.6), w, yaw: -0.16, lift: 0.04 });
const both: Shot["aim"] = ({ s, tall }) => ({ ...between(s, tall), y: 3, h: 8.2, yaw: -0.05, lift: 0.01 });
const cut = (from: number, aim: Shot["aim"], over = 0): Shot => ({ from, over, aim });
const at = (x: number, y: number, h: number, w: number, more: { yaw?: number; lift?: number; z?: number } = {}): Shot["aim"] => () => ({ x, y, h, w, lift: 0.05, ...more });

const reel: Record<Act | "arrive" | "rest" | Scene, Shot[]> = {
  fetch: [
    // Follow the stick. Then follow what follows the stick.
    cut(0, ({ t, tall }) => ({ x: ramp(t, 0.35, 1.35, 0.7, tall ? 5.9 : 5), y: ramp(t, 0.3, 1.5, 1.35, 0.75), h: 4.7, w: tall ? 4.2 : 6 })),
    cut(F.wait, ({ t, tall }) => ({ x: tall ? 0.6 : 3, y: 1.15, h: ramp(t, F.wait, F.yelp, 4.6, 4.2), w: tall ? 3.6 : 7.6, lift: 0.04 })),
    cut(F.sneeze, at(6.3, 0.75, 3, 3.6)),
    cut(F.yelp, ({ t }) => ({ x: 0.35, y: 1.2, h: ramp(t, F.yelp, F.trot, 3, 2.7), w: 2.7, yaw: -0.12, lift: 0.03 })),
    cut(F.trot, ({ t, tall }) => ({ x: ramp(t, F.trot, F.stop, tall ? 4 : 3.6, tall ? 1.7 : 1.5), y: 1.2, h: 4.1, w: tall ? 4.2 : 5.6 })),
    cut(F.untangle, at(1.55, 1.15, 3.2, 3.7, { yaw: 0.1 }), 0.8),
    cut(F.search, at(1.45, 1.3, 3.3, 3.8, { yaw: 0.04 }), 0.9),
    cut(F.abandoned, at(2.2, 1.6, 2.3, 2.3, { yaw: 0.2, lift: 0.02 })),
    cut(F.why, at(1.35, 1.35, 3.1, 3.7, { yaw: -0.06 })),
    // Everything between here and there.
    cut(F.tree, ({ t, tall }) => ({ x: tall ? 6.4 : 8.6, y: ramp(t, F.tree, F.below, 3.3, 3.9), h: ramp(t, F.tree, F.below, 10.6, 11.4), w: tall ? 12.5 : 19, lift: 0.02 })),
    cut(F.below, at(1.4, 1.35, 3.1, 3.7, { yaw: 0.05 })),
    cut(F.ferns, ({ t, tall }) => ({ x: ramp(t, F.ferns, F.ferns + 1.4, tall ? 1.7 : 2.4, 4.7), y: ramp(t, F.ferns, F.ferns + 1.4, 1.1, 0.2), h: 4, w: tall ? 4 : 5.4 }), 0.8),
    cut(F.help, ({ tall }) => ({ x: tall ? 4.1 : 4.2, y: 0.25, h: 3.4, w: 4, yaw: 0.06 }), 0.9),
    cut(F.offer + 2.4, at(3.95, 0.2, 2.9, 3.5, { yaw: 0.12, lift: 0.06 }), 1.6),
    cut(F.fold, ({ t }) => ({ x: 4.05, y: ramp(t, F.fold, F.hush, 0.1, -0.05), h: ramp(t, F.fold, F.hush, 2.6, 2.1), w: 2.6, yaw: 0.14, lift: 0.08 }), 0.8),
    cut(F.sit, ({ t }) => ({ x: 4.05, y: 0.3, h: ramp(t, F.sit, f.length, 3.4, 4.2), w: 3.8, yaw: 0.02, lift: 0.05 }), 0.9),
  ],
  ledge: [
    cut(0, at(226.95, 4.95, 2.5, 2.9, { yaw: -0.1 })),
    cut(0.55, ({ tall }) => ({ x: tall ? 226.7 : 227.4, y: 4.3, h: 5.6, w: 5, yaw: 0.03 }), 0.8),
    cut(ledge.at.pinch, at(227.4, 5.35, 2.2, 2.4, { yaw: -0.14 })),
    cut(ledge.at.push, ({ tall }) => ({ x: tall ? 225.9 : 225.5, y: 3.4, h: 6.4, w: 6.6, lift: 0.03 }), 0.3),
    cut(ledge.at.check + 0.25, at(227.55, 5.4, 2.1, 2.3, { yaw: -0.1 }), 0.4),
  ],
  thorns: [
    cut(0, () => ({ ...near(2, 0.69, 0.75), h: 2.9, w: 3.8 })),
    cut(thorns.at.admire, () => ({ ...near(2, 0.63, 0.95), h: 3.6, w: 4.4 }), 0.7),
    // By the time we are back where we belong he is a small thing in the distance.
    cut(thorns.at.heel + 0.35, ({ play }) => ({ ...play, w: 0 })),
  ],
  fire: [
    cut(0, () => ({ ...near(5, 0.62, 1.15), h: 3.3, w: 3.5 })),
    cut(fire.at.crumple, () => ({ ...near(5, 0.62, 1.1), h: 2.6, w: 2.8 }), 0.4),
    cut(fire.at.spark + 0.3, () => ({ ...near(5, 0.62, 0.95), h: 3.7, w: 4 }), 0.5),
    cut(fire.at.smother + 0.4, () => ({ ...near(5, 0.62, 0.9), h: 5, w: 5.4 }), 0.8),
    cut(fire.at.wide, ({ t, play }) => ({ x: play.x + 0.6, y: play.y - 0.4, h: ramp(t, fire.at.wide, fire.length, play.h + 0.4, play.h + 1.6), w: 0 })),
  ],
  thanks: [
    cut(0, ({ s, tall }) => ({ x: s.x - (tall ? 0.95 : 0.55), y: s.y + 1.05, h: 3.5, w: tall ? 4.4 : 3.8, yaw: -0.05 }), 1),
    cut(thanks.at.thanks, ({ s, tall }) => ({ x: s.x - (tall ? 0.95 : 0.6), y: s.y + 1.12, h: 2.9, w: tall ? 4.1 : 3.4, yaw: 0.07 }), 1.2),
    cut(thanks.at.smile, ({ s, t, tall }) => ({ x: s.x - (tall ? 0.95 : 0.55), y: s.y + 1.05, h: ramp(t, thanks.at.smile, thanks.length, 2.6, 2.45), w: tall ? 4 : 3.1, yaw: 0.03 }), 0.9),
  ],
  confront: [
    cut(0, arriving, 0.9),
    // There it is: the face we have been travelling with.
    cut(entrance.powers + 0.4, him(6.6, 6.4), 1.5),
    cut(C.you, him(4.6, 4.8), 0.5),
    cut(C.hello, them()),
    cut(C.friends, him()),
    cut(C.did, them(3.3)),
    cut(C.dog, him(4.9)),
    cut(C.everyone, them()),
    cut(C.eyebrow, both),
    cut(C.tell, him(4.4, 4.6)),
    cut(C.sink, ({ s }) => ({ x: s.x + 0.6, y: s.y + 1.45, h: 2.3, w: 2.5, yaw: -0.1 })),
    // Morning, once.
    cut(C.ripple, ({ t }) => ({ x: pond.x, y: pond.y + ramp(t, C.ripple, C.comb, -0.5, 0.4), h: ramp(t, C.ripple, C.comb, 2.4, 3.7), w: 3.4, lift: 0.02 })),
    cut(C.finished, ({ t }) => ({ x: pond.x + 0.08, y: pond.y + 0.75, h: ramp(t, C.finished, C.grin, 2.9, 2.6), w: 2.5, lift: 0.02 }), 0.8),
    cut(C.grin, ({ t }) => ({ x: pond.x + 0.06, y: pond.y + 1.08, h: ramp(t, C.grin, C.birds, 1.9, 1.6), w: 1.8, lift: 0 })),
    cut(C.birds, at(pond.x + 4.05, pond.y + 2.5, 1.35, 1.9, { lift: 0 })),
    cut(C.laugh, at(pond.x, pond.y - 0.35, 4.9, 3.2, { lift: 0.02 })),
    cut(C.funny, at(pond.x, pond.y - 1.45, 3.1, 2.4, { lift: 0 }), 0.7),
    cut(C.feel, at(pond.x + 0.04, pond.y + 0.95, 2.5, 2.4, { lift: 0.02 })),
    cut(C.yank, at(pond.x + 0.5, pond.y + 0.95, 3.3, 3.4, { lift: 0.02 })),
    cut(C.sail, ({ t }) => ({ x: pond.x + ramp(t, C.sail, C.stare, 2.2, 7.2), y: pond.y + 1.9, h: 3.7, w: 3.2, lift: 0 }), 0.5),
    cut(C.stare, ({ tall }) => ({ x: pond.x + 0.06, y: pond.y + (tall ? 1.5 : 0.98), h: 2.3, w: 2.3, lift: 0 })),
    cut(C.keep, ({ t, tall }) => ({ x: pond.x + 0.06, y: pond.y + (tall ? 1.55 : 1.05), h: ramp(t, C.keep, C.keep + 0.5, 2.2, 1.65), w: 1.8, lift: 0 })),
    cut(C.shaved, them()),
    cut(C.walk, him()),
    cut(C.path, them(3.3)),
    cut(C.away, him(4.6, 5)),
    cut(C.waits, them(3.7)),
    cut(C.sorry, them(3), 1.2),
    cut(C.entire, him(5)),
    cut(C.face, them(3)),
    cut(C.twitch, him(3.9, 3.7)),
    cut(C.twitch + 0.85, them(2.9)),
    cut(C.snap, both, 0),
  ],
  // The hunt for one stick, from a comfortable distance.
  credits: [cut(0, ({ t, tall }) => ({ x: arena + (tall ? ramp(t, 2, 16, 10.5, 8.5) : 9), y: tall ? 1.5 : ramp(t, 0, 12, 2.6, 3), h: ramp(t, 0, 12, 7.4, 8.4), w: tall ? 9 : 17, lift: 0.04 }), 1.4)],
  // The title goes on the left, or on top.
  rest: [cut(0, ({ tall }) => (tall ? { x: arena + 11.8, y: 0.05, h: 7.4, w: 4.6, lift: 0.05 } : { x: arena + 10.3, y: 1.15, h: 4.2, w: 7.2, lift: 0.05 }))],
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
    // Over one shoulder. Go and find the end of it.
    { from: toss.at - 0.001, over: 0.35, aim: ({ s, head, tall }) => { const v = s.finale.vanity; return { x: head.x - 0.2 + ramp(v, 0.95, 2.4, 0, 10.5), y: head.y + ramp(v, 0, 0.8, 0.7, 1.1), h: ramp(v, 0, 1, 9.5, 8.2), w: tall ? 7 : 9, yaw: 0.06, lift: 0 }; } },
    // The smallest thing in the forest.
    { from: 5.4, over: 0, aim: ({ t, s }) => ({ x: s.x + 0.35, y: s.y + ramp(t, 5.4, 6.6, 1.35, 1.05), h: ramp(t, 5.4, 6.8, 5.6, 4.7), w: 3.7, yaw: -0.14, lift: 0.05 }) },
    { from: 6.7, over: 1.5, aim: ({ t, s }) => ({ x: s.x + 0.75, y: s.y + 1.75, h: ramp(t, 7, 8.4, 5.3, 4.8), w: 4.2, yaw: 0.2, lift: 0.02 }) },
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
    { from: 0, over: 1, aim: ({ s, t }) => ({ x: s.boss.x + 1, y: ramp(t, 0, 2, 3.4, 1.5), h: ramp(t, 0, 2.4, 10.5, 5.4), w: 5.4 }) },
    { from: R.plop + 0.1, over: 1.2, aim: ({ tall }) => ({ x: home + (tall ? 0.75 : 0.65), y: 1, h: 3.3, w: 3.9, yaw: 0.04, lift: 0.05 }) },
    { from: R.lick, over: 1, aim: () => ({ x: home + 0.4, y: 1, h: 2.7, w: 3, yaw: 0.1, lift: 0.05 }) },
    // The two of them, face to face.
    { from: R.out, over: 1, aim: ({ tall }) => ({ x: home + (tall ? 0.62 : 0.75), y: 1.22, h: 2.9, w: 2.9, yaw: -0.04, lift: 0.03 }) },
    { from: R.again, over: 1.6, aim: () => ({ x: home + 0.55, y: 1.25, h: 2.55, w: 2.5, yaw: -0.08, lift: 0.03 }) },
    { from: R.embrace, over: 1.4, aim: ({ t }) => ({ x: home + ramp(t, R.embrace, R.whole, 0.5, 0.08), y: 1.1, h: ramp(t, R.embrace, R.whole, 2.8, 2.45), w: 2.5, yaw: ramp(t, R.embrace, R.whole, -0.1, 0.14), lift: 0.04 }) },
    { from: R.sprout, over: 1, aim: () => ({ x: home + 0.05, y: 1.42, h: 1.85, w: 1.9, yaw: 0.1, lift: 0.05 }) },
    { from: R.groove, over: 1.3, aim: ({ tall }) => ({ x: home + 1.4, y: 1.1, h: 3.1, w: tall ? 3.9 : 4.4, lift: 0.04 }) },
    // Down to where the thumping is coming from.
    { from: R.thump, over: 0.8, aim: ({ tall }) => ({ x: home + 1.45, y: 0.85, h: 2.8, w: tall ? 3.8 : 4, lift: 0.03 }) },
    { from: R.nod, over: 1, aim: () => ({ x: home + 1.35, y: 1.05, h: 3, w: 4, lift: 0.04 }) },
    // Out and out, through a forest with the lights back on.
    { from: R.bolt, over: 1.4, aim: ({ t, tall }) => ({ x: home - (tall ? -0.4 : 2.6), y: ramp(t, R.bolt, r.length, 1.7, 3.1), h: ramp(t, R.bolt, r.length, 5.4, 9), w: tall ? 7.4 : 11, lift: 0.04 }) },
  ],
};
// Somebody on the quiet bank behind a shrine, this high off the moss.
const near = (n: 2 | 5, u: number, up: number) => {
  const p = spot(stands[n], u);
  return { x: p.x, y: p.y + up, z: p.z, lift: 0.05 };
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
    const f = s.finale, { story } = s;
    const scene = story.watching;
    this.bars = snap ? +scene : T.MathUtils.damp(this.bars, +scene, 5, dt);
    if (this.bars < 0.002) this.bars = 0;
    const arriving = !f.act && s.fighting && s.boss.action === "arrive";
    const act = story.scene ?? (s.won ? "rest" : (f.act ?? (arriving ? "arrive" : null)));
    // The everyday camera takes over again once there is something to play.
    const free = !act;
    if (free && !this.last) return play;
    const now = story.scene ? story.time : f.act ? f.time : s.boss.arrival;
    const shots = reel[act ?? "arrive"], index = free ? -1 : shots.filter((shot) => now >= shot.from).length - 1, shot = shots[Math.max(0, index)];
    const over = free ? 1.2 : shot.over;
    let aim = play;
    if (!free) {
      const { w, ...a } = shot.aim({ s, t: now, head, size, tall: aspect <= 5 / 4, play });
      // The bars take a little off the top and the bottom.
      aim = { yaw: 0, lift: 0.096, z: 0, ...a, h: Math.max(a.h, w / aspect) * (1 + 0.16 * +scene * +(aspect > 1)) };
    }
    const key = `${act}${index}`;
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
      aim = { x: lerp(a.x, aim.x, k), y: lerp(a.y, aim.y, k), h: a.h * (aim.h / a.h) ** k, yaw: lerp(a.yaw, aim.yaw, k), lift: lerp(a.lift, aim.lift, k), z: lerp(a.z ?? 0, aim.z ?? 0, k) };
    }
    if (free && !this.from) this.clear();
    else this.last = aim;
    return aim;
  }
}

// The whole picture goes white as the mane comes off, and the colour comes back out of it.
export const whiteout = (s: Simulation, { finale: f, story, won } = s) => (won ? (story.scene === "credits" ? smoothstep(story.time, scripts.credits.length - 0.45, scripts.credits.length - 0.05) : 1 - smoothstep(s.time - story.finishedAt, 0.1, 1.1)) : story.scene === "confront" ? Math.max(0, 0.85 - 1.6 * Math.abs(story.time - scripts.confront.at.ripple)) : f.act === "cut" ? smoothstep(f.time, beats.cut.white - 0.12, beats.cut.white + 0.28) * (1 - smoothstep(f.time, 4.45, 5.8)) : 0);
// Great blows hang in the air for a moment.
export function pace(s: Simulation) {
  const f = s.finale;
  if (s.story.rushing) return 8;
  if (s.story.scene) return 1;
  if (f.act === "cut") return f.time > 2.38 && f.time < 2.46 ? 0.2 : f.time >= 2.46 && f.time < 3.1 ? 0.7 : 1;
  if (s.time - f.struckAt < 0.1) return 0.2;
  return s.time - f.parryAt < 0.06 ? 0.25 : 1;
}
