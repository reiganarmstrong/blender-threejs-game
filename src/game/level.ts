export const zones = ["Moonlit Moss Glade", "Sunken Spore Canopy", "Wisteria Hollow", "Emberwood"];
export const powers = ["Pup Boost", "Shadow Pounce", "Spirit Cleave", "Howl of the Branch"];
export const hints = [
  "Move right and jump with Space. I'll light the way.",
  "Jump again in the air. Yes, the dog can do that.",
  "Press Shift to dash through danger. Once per jump.",
  "Press K. Your hound charges the stick for a violet slash.",
  "Press L to stun exposed foes and clear shots.",
  "That's my face. Where did the rest of me go?",
];
export const intros = [
  "Bramble Skitterer! Swing with J. The dog hunts on sight.",
  "Spore Lantern! Jump and strike before it fires.",
  "Root Sentinel! Dash past its shield and hit the glowing seed on its back.",
  "Leafback! When it crouches, move past its landing spot.",
  "Orchid Moth! Step aside when it folds its wings.",
];
export type Kind = 0 | 1 | 2 | 3 | 4;
export const species = ["Skitter", "Lantern", "Sentinel", "Leafback", "Orchid"] as const;
export const hitCenter = [0.44, 2.85, 1, 0.42, 2.52];
export const windup = [0.49, 0.78, 1.08, 0.53, 0.69];
export const strikeTime = [0.37, 0.37, 0.64, 0.76, 1.06];
export interface Ledge {
  x: number;
  end: number;
  y: number;
  zone: number;
  foes: Kind[];
  thorns: boolean;
  gate: boolean;
  save: number;
  feature?: "spring" | "bough" | "lift" | "brittle";
  amplitude?: number;
  tip?: string;
  lights?: Lantern[];
  direction?: number;
  shaft?: number;
  ramp?: { start: number; rise: number };
  joined?: boolean;
  crown?: Ledge;
  trunkX?: number;
  exit?: Ledge;
  bloom?: boolean;
}
export const lanternContact = 0.39;
export const lanternReach = 2.45;
export const chest = 0.86;
export const lanternStride = 4.68;
interface LaunchArc {
  rise: number;
  exit: boolean;
}
export interface Lantern {
  right: LaunchArc;
  left: LaunchArc;
  x: number;
  y: number;
}
export const lights: Lantern[] = [];
export const altitude = (p: Ledge, t: number) => p.y + (p.amplitude ?? 0) * Math.sin(t * 1.93 + p.x);
export const course: Ledge[] = [];
export const sidePaths: Ledge[] = [];
export const shrines: Ledge[] = [];
let edge = -6;
let zone = 0;

// Each row describes the gap, height above the glade, width and encounter.
const slope = (run: number) => ({ run });
const encounters = {
  bug: [0],
  squid: [1],
  sentinel: [2],
  frog: [3],
  moth: [4],
  pack: [0, 3],
  swarm: [1, 4],
  duo: [0, 1],
  hunt: [3, 4],
  guard: [0, 2],
  patrol: [3, 2],
  nest: [0, 3, 1],
  grove: [4, 0, 2],
  gauntlet: [3, 1, 0, 4, 2],
} satisfies Record<string, Kind[]>;
type Row = [number | { run: number }, number, number, (keyof typeof encounters | "thorns")?, boolean?];
function path(...rows: Row[]) {
  for (const [gap, y, width, encounter, gate = false] of rows) {
    const x = edge + (typeof gap === "number" ? gap : gap.run);
    if (typeof gap !== "number") {
      const from = course[course.length - 1];
      const rise = y - from.y;
      // Start steep ascents early to keep the dog's paws on the bank.
      from.ramp = { start: Math.min(edge, x - 2 * Math.abs(rise)), rise };
      from.end = x;
    }
    const foes = encounter && encounter !== "thorns" ? encounters[encounter] : [];
    edge = x + width;
    course.push({
      x,
      end: edge,
      joined: typeof gap !== "number",
      y,
      zone,
      foes,
      gate,
      thorns: encounter === "thorns",
      save: -1,
    });
  }
}
function shrine(gap: number, y: number, nextZone: number) {
  zone = nextZone;
  path([gap, y, shrines.length === 0 ? 14 : 12]);
  const platform = course[course.length - 1];
  platform.save = shrines.length;
  shrines.push(platform);
}
// Vertical rooms double back over their entrances. Narrow branches are one-way.
function branch(
  x: number,
  y: number,
  width: number,
  feature: Ledge["feature"] = "bough",
  direction = 1,
  route = course,
) {
  const p: Ledge = {
    x,
    end: x + width,
    y,
    zone,
    feature,
    direction,
    foes: [],
    save: -1,
    gate: false,
    thorns: false,
  };
  route.push(p);
  return p;
}
function crown(height: number, upper: boolean) {
  const base = edge;
  const reach = upper ? 6.1 : 4.54,
    rise = upper ? 3.12 : 1.62;
  const cap = branch(base + 1.36, height, 3.34, "spring");
  course[course.length - 2].tip = "Release right on the pink cap. Bounce straight up, then jump left.";
  branch(cap.x + 0.44, height + 4.68, 3.2, "bough", -1).crown = cap;
  branch(cap.x + 0.44 - reach, height + 4.68 + rise, 3.2).crown = cap;
  const high = height + 4.68 + 2 * rise;
  const fork = branch(cap.x + 0.44, high, 3.6);
  fork.crown = cap;
  branch(cap.x + 6, high - 0.66, 3.28, "brittle");
  branch(cap.x + 12, high - 2.61, 3.52, "brittle");
  edge = cap.x + 15.52;
  const rejoin = course.length;
  for (let y = high - 5.3; y > height + 0.6; y -= 2.65) {
    branch(edge + 2.21, y, 3.53);
    edge += 5.74;
  }
  if (upper) {
    // Both trails meet at the next sturdy tree. The wider fork in the hollow needs an air dash.
    const wideFork = zone === 2;
    const first = branch(cap.x + (wideFork ? 10.7 : 7.12), high + 3.12, 3.88, "bough", 1, sidePaths);
    first.bloom = true;
    first.trunkX = cap.x + (wideFork ? 11.06 : 5.06);
    fork.tip = wideFork
      ? "Dash after your second jump for the golden bloom."
      : "Double jump to the golden bloom, or follow the orange branches.";
    if (wideFork) first.exit = course[rejoin];
    else {
      const second = branch(cap.x + 13.17, high + 1.26, 3.3, "bough", 1, sidePaths);
      second.trunkX = cap.x + 16.79;
      first.exit = second;
      second.exit = course[rejoin];
    }
  }
}
function crossing(y: number, count: number, slope: number) {
  const from = course[course.length - 1];
  from.tip = "Hold jump near the edge. Meet the gold flame, then jump again.";
  from.lights = [];
  for (let i = 0; i < count; i++) {
    const height = from.y + 2.91 + i * slope;
    const exit = i === count - 1;
    const light = {
      x: edge + 1.96 + i * lanternStride,
      y: height,
      right: { exit, rise: exit ? y + chest - height : slope },
      left: { exit: i === 0, rise: i === 0 ? from.y + chest - height : -slope },
    };
    from.lights.push(light);
    lights.push(light);
  }
  const last = from.lights[count - 1];
  edge = last.x + 3.18;
  branch(edge, y, 5.41);
  edge += 5.41;
}
function elevator(height: number) {
  course[course.length - 1].tip = "Ride the blue branch up. Double jump near the top.";
  const lift = branch(edge + 3.27, height + 1.09, 4, "lift");
  lift.amplitude = 1.92;
  edge = lift.end + 2.48;
  branch(edge, height + 6.26, 4.4);
  edge += 7.18;
  branch(edge, height + 3.21, 3.64, "brittle");
  edge += 3.64;
}
function chimney(y: number, height: number) {
  path([2.3, y, 9]);
  const floor = course[course.length - 1];
  floor.shaft = height;
  floor.tip = "Jump against the amber bark. Tap jump at each wall to kick off.";
  branch(edge - 5.46, y + height, 9.16);
  edge += 3.7;
  for (let h = height - 2.7; h > 0.9; h -= 2.7) {
    branch(edge + 2.41, y + h, 3.15, h < 4 ? "bough" : "brittle");
    edge += 5.56;
  }
}
shrine(0, 0, 0);
path([1.4, 0.5, 5.5], [1.8, 1.2, 14, "bug", true]);
crown(1.2, false);
path([2, 2.3, 5], [slope(2.4), 1.5, 9, "thorns"], [2.3, 0, 12, "bug"], [slope(1.6), 1.4, 4]);
crossing(2.6, 1, 0);
path([2, 2.6, 5], [slope(2), 3.8, 8, "thorns"], [2.6, 3, 12, "frog"]);
chimney(2, 7.2);
path([2.5, 1.5, 4], [slope(2.35), 2.5, 5]);
crossing(4, 2, 1.4);
path([2, 3.8, 13, "pack", true], [2.6, 2, 5]);
shrine(2.6, 1, 1);
path([2.3, 4, 7, "bug"], [slope(3), 6.7, 6], [4.7, 5.7, 14, "squid", true], [slope(4.6), 4, 4]);
crown(4, true);
path([3, 1.3, 9, "thorns"], [4.4, 3, 12, "pack"]);
elevator(3);
path(
  [3.2, 5.9, 4],
  [slope(3.9), 8.4, 10, "moth"],
  [5.3, 6, 5],
  [slope(4.9), 4, 15, "nest"],
  [slope(4.5), 4, 4],
  [3.9, 6.8, 5],
  [5.3, 5.2, 13, "hunt", true],
);
shrine(4.5, 4, 1);
path(
  [7.6, 4, 9, "frog"],
  [slope(7.9), 3, 6],
  [5.3, 5.6, 13, "swarm"],
  [slope(6.7), 6, 7, "thorns"],
  [8.1, 4, 5],
  [slope(6.4), 2.3, 14, "nest"],
);
chimney(2.7, 11.2);
path([4, 5.1, 5]);
crossing(7.1, 3, 1.3);
path(
  [6.9, 6.3, 5],
  [slope(7.7), 5.5, 10, "thorns"],
  [7, 4, 14, "hunt", true],
  [6.7, 2.5, 5, "bug"],
  [slope(8.2), 1, 6],
);
shrine(5.6, 1, 2);
path([4.7, 2, 13, "hunt"], [slope(5), 4, 16, "sentinel", true], [6.6, 4, 5]);
elevator(4);
crossing(5, 2, -1.64);
path(
  [7.7, 2, 6],
  [slope(4), 4.8, 8, "thorns"],
  [7.8, 4, 15, "nest"],
  [slope(4.5), 6.3, 5],
  [slope(5.5), 7, 13, "patrol"],
);
crown(6, true);
path([7.8, 5, 5], [slope(6.6), 3, 14, "swarm"], [6, 4, 7, "thorns"], [slope(6.9), 3, 15, "grove", true]);
shrine(5.5, 1, 2);
path([4, 2, 15, "guard"], [slope(6.6), 3, 5]);
crossing(6, 3, 1.84);
path([5.8, 5, 14, "nest"], [7, 5, 6], [slope(7.8), 4, 7, "thorns"], [5, 6.6, 13, "patrol"]);
chimney(5, 13.6);
path([8, 5, 6], [slope(7), 3.5, 15, "grove"]);
elevator(3.5);
crossing(4, 4, -0.84);
path([6, 2, 6], [slope(4.6), 4.6, 5], [6.5, 4, 22, "gauntlet", true], [7, 2, 5]);
shrine(4, 0, 3);
export const arena = edge;
path([0, 0, 18]);
export const end = edge;
export const terrain = [...course, ...sidePaths];
export function nextLedge(p: Ledge) {
  return p.exit ?? course[course.indexOf(p) + 1];
}

export const branchReturn = 2.35;
const { sin, PI } = Math;
const fraction = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (n: number) => n * n * (3 - 2 * n);

// Sample the same cross section for contact, roots, ground cover and the walkable mesh.
// Local extrema at the joins keep transitions smooth in both travel directions.
export function relief(p: Ledge, x: number): number {
  const stop = p.ramp?.start ?? p.end;
  if (p.ramp && x > stop) return p.ramp.rise * smooth(fraction((x - stop) / (p.end - stop)));
  const width = stop - p.x;
  const u = fraction((x - p.x) / width);
  if (p.shaft || p.x >= arena || p.feature === "lift") return 0;
  if (p.feature === "spring") return -0.25 * (2 * u - 1) ** 2;
  if (p.feature)
    return (p.direction === -1 ? -1 : 1) * sin(p.x * 2.65) * 0.21 * (u * 2 - 1) + 0.14 * sin(PI * u);
  if (p.save >= 0) {
    const start = p.save === 0 ? 6 : 5;
    const d = u * width - start;
    if (d < 0) return 0.72 * smooth(-d / start);
    const k = d / (width - start);
    return -(p.save === 0 ? 1.24 : 0.82) * sin(PI * k) ** 2;
  }
  const bow = sin(p.x * 1.7) > 0 ? 1 : -1;
  return Math.min(1.32, width * 0.135) * sin(PI * u) ** 2 * (bow + 0.37 * sin(2 * PI * u));
}

export function grade(p: Ledge, x: number) {
  return (relief(p, x + 0.12) - relief(p, x - 0.12)) / 0.24;
}

// A companion can straddle a join while the player has already crossed it.
export function connectedGround(p: Ledge, x: number) {
  if (p.joined && x < p.x) return course[course.indexOf(p) - 1];
  if (p.ramp && x > p.end) return course[course.indexOf(p) + 1];
  return p;
}
