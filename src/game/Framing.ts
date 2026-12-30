import { course, fallDepth, lowestFooting, nextLedge, shrines, whaleAt, type Ledge } from "./level";
import { clamp, type Simulation } from "./Simulation";

export interface Shot { x: number; y: number; h: number }

const smooth = (a: number, b: number, v: number) => {
  const k = clamp((v - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

interface Frame {
  from: number;
  to: number;
  ease: [number, number]; // Metres of trail over which the camera draws back, then returns.
  tall: number;
  aim(s: Simulation, half: number, shot: Shot): { x: number; y: number };
}
const frames: Frame[] = [];
const set = (p: Ledge, tall: number, aim: Frame["aim"], early = p.riddle ? 1 : 5) =>
  frames.push({ from: p.end - early, to: nextLedge(p).x + 1.2, ease: [early + 1.5, 6], tall, aim });

const run = course.find((p) => p.chase)!;
for (const p of course) {
  const next = nextLedge(p);
  // One shot covers the whole burning run, vines and winds included.
  if (p !== run && p.x > run.x && p.x < run.chase!.end) continue;
  if (p.swings) {
    const span = next.x - p.end;
    set(p, 14.5, (s) => ({
      // Glide along the row of vines instead of rocking with the one she holds.
      x: s.pieces.hanging ? mix(s.pieces.hanging.x + 2.6, s.x + 2.6, 0.3) : s.x + 2.6,
      y: mix(p.y, next.y, clamp((s.x - p.end) / span, 0, 1)) + 3.1 + clamp(s.y - p.y - 2, -4, 3) * 0.35,
    }));
  } else if (p.wheel) {
    const w = p.wheel;
    set(p, 17, (s) => ({ x: mix(s.x + 2, w.x + 0.8, 0.62), y: mix(s.y + 2, w.y - 0.2, 0.55) }), 6);
  } else if (p.winds) set(p, 15.5, (s) => ({ x: s.x + 3, y: s.y + 2.1 }));
  else if (p.voyage) {
    const swim = p.voyage;
    // Lead the whale and leave most of the picture to the sky.
    set(p, 19, (s) => ({ x: s.x + 4.4, y: mix(whaleAt(swim, clamp((s.x - swim.from) / (swim.to - swim.from), 0, 1)).y + 4.7, s.y + 4, 0.25) }), 7);
  } else if (p.chase) {
    const end = p.chase.end;
    frames.push({
      from: p.end - 3, to: end, ease: [6, 5], tall: 14,
      aim: (s, half, shot) => ({
        // Hold the fire at the left edge when it is close, and always leave room for the next bough.
        x: s.x + (s.pieces.tide ? clamp(s.pieces.tide.x + half - 2.4 - s.x, Math.min(2.2, half - 5.5), 3.2) : 2.8),
        y: shot.y + 0.5,
      }),
    });
  }
}
// Draw a quiet breath at each shrine, where a new part of the world first shows itself.
for (const p of shrines) {
  if (p.save === 0) continue;
  const middle = (p.x + p.end) / 2;
  frames.push({ from: middle - 1, to: middle + 1, ease: [7, 7], tall: 12.2 + p.save * 0.42, aim: (_s, _half, shot) => ({ x: shot.x, y: shot.y + 0.35 + p.save * 0.12 }) });
}

// Keep her in the picture through any drop, then stop above the out of bounds line and let her
// fall out of the bottom of it. By the time a fall costs a heart she is out of sight at every zoom.
const tilt = 0.522; // Share of the height that shows below the middle, as the camera looks slightly down.
const tallest = 2.5; // Boots to the top of the beret, with a little to spare.
export function holdAbovePit(s: Simulation, y: number, h: number) {
  y = Math.min(y, s.y + h * tilt - 1);
  const low = lowestFooting(s.x);
  const falling = smooth(1.5, fallDepth - 1, low - s.y);
  return mix(y, Math.max(y, low - fallDepth + tallest + h * tilt), falling);
}

// Bend the everyday framing toward each set piece as she nears it, and back again after.
export function compose(s: Simulation, shot: Shot, aspect: number): Shot {
  for (const f of frames) {
    const near = smooth(f.from - f.ease[0], f.from, s.x) * (1 - smooth(f.to, f.to + f.ease[1], s.x));
    if (!near) continue;
    const h = mix(shot.h, Math.max(shot.h, f.tall), near);
    const half = (h * aspect) / 2;
    const at = f.aim(s, half, shot);
    shot = {
      h,
      x: clamp(mix(shot.x, at.x, near), s.x - half + 3, s.x + half - 3),
      y: clamp(mix(shot.y, at.y, near), s.y + 2.6 - h / 2 + 0.6, s.y + h / 2 - 2),
    };
  }
  return shot;
}
