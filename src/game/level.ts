export const zones = ["Moonlit Moss Glade", "Sunken Spore Canopy", "Wisteria Hollow", "Emberwood"];
export const powers = ["Pup Boost", "Shadow Pounce", "Spirit Cleave", "Howl of the Branch"];
export const hints = [
  "Hold → and Space to jump. Tap Space again at the peak.",
  "Take the high fork for a golden heart. Sleeping flowers hold greater gifts.",
  "Jump twice, then Shift to cross the gap.",
  "Wait for the shield to commit, then dash behind it.",
  "Some things need holding down. Your hound is good at staying put.",
  "Every creature waits on the next bank. Beyond it the wood is burning.",
  "Break the shards, then attack the exposed head.",
];
export const names = ["Cinder Skitter", "Rime Lantern", "Root Sentinel", "Leafback", "Storm Orchid"];
export const intros = [
  "J cracks its crust. Leap past its charge, clear of the fire.",
  "K splits the ice. J swats icicles, or jump to strike.",
  "Shift through its windup, turn and hit the back seed.",
  "Dodge the leap. Strike when its shield drops.",
  "L breaks its GUARD. Dodge the marked bolt, strike when OPEN.",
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
  feature?: "spring" | "bough" | "lift" | "brittle" | "pad" | "whale";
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
  riddle?: { kind: RiddleKind; boon: Boon };
  // Set pieces that leave from this ledge and land on the next one in the course.
  swings?: Swing[];
  winds?: Wind[];
  wheel?: Wheel;
  voyage?: Voyage;
  // Moving ground only: where it leads, its last step, and how steeply it leans.
  landing?: Ledge;
  dx?: number;
  dy?: number;
  tilt?: number;
  chase?: { end: number }; // The Ember tide gives chase from here until x reaches `end`.
}
// Each riddle appears once and works unlike the others.
export type RiddleKind = "bells" | "mirrors" | "basin" | "stars" | "pods" | "hound";
export type Boon = "heart" | "shield" | "storm" | "wings" | "sun" | "heartwood";
// Won once and kept through death. The golden heart is the only gift she can spend.
export const lasting: Boon[] = ["shield", "storm", "wings", "sun", "heartwood"];
// A vine pendulum hung from (x, y). The girl grabs its flower at the free end.
export interface Swing { x: number; y: number; length: number; amp: number; speed: number; phase: number }
// A column of rising air. She floats up to `top`.
export interface Wind { x: number; width: number; bottom: number; top: number; period?: number }
// Broad leaves riding a great turning wheel around a hub.
export interface Wheel { x: number; y: number; radius: number; pads: number; width: number; speed: number }
// The moonwhale carries the pair from `from` to `to` (centre of her back), docking at height `y`.
// Each barb is a ball of thorns resting on her back as she passes under it.
export interface Voyage { from: number; to: number; y: number; width: number; barbs: { x: number; y: number }[] }
// The whale's height above her dock, as key points of a long swim. She levels out at each
// one, and thorns hang only over level stretches, so they always meet her back.
const swim = [
  [0, 0], [0.09, -1], [0.245, 3.2], [0.295, 3.2], [0.4, 1.4], [0.57, 10], [0.63, 10],
  [0.75, 4], [0.79, 4], [0.875, 5], [0.915, 5], [1, 0],
];
export function whaleAt(v: Voyage, sail: number) {
  let i = 1;
  while (i < swim.length - 1 && sail > swim[i][0]) i++;
  const [a, low] = swim[i - 1],
    [b, high] = swim[i];
  const t = Math.max(0, Math.min(1, (sail - a) / (b - a)));
  const length = v.to - v.from;
  return {
    x: v.from + length * sail,
    y: v.y + low + (high - low) * t * t * (3 - 2 * t),
    slope: ((high - low) * 6 * t * (1 - t)) / ((b - a) * length),
  };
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
    if (wideFork) first.riddle = { kind: "pods", boon: "heartwood" };
    else first.bloom = true;
    first.trunkX = cap.x + (wideFork ? 11.06 : 5.06);
    fork.tip = wideFork
      ? "Dash after your second jump to reach the sleeping flower."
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
// A riddle needs a broad, quiet bank. The flower that holds its gift sleeps in the middle.
function riddle(gap: number, y: number, width: number, kind: RiddleKind, boon: Boon) {
  path([gap, y, width]);
  course[course.length - 1].riddle = { kind, boon };
}
function vines(y: number, count: number) {
  const from = course[course.length - 1];
  from.tip = "Jump to the vine and hold on. Jump again as it swings forward.";
  // Each vine hangs a little further off and swings a little wider.
  from.swings = Array.from({ length: count }, (_, i) => ({
    x: edge + 3.6 + i * (6.6 + i * 0.35),
    y: from.y + 7.6 + ((y - from.y) * (i + 1)) / count,
    length: 5,
    amp: 0.62 + i * 0.08,
    speed: 2.1,
    phase: i * 1.3,
  }));
  edge = from.swings[count - 1].x + 5.4;
  branch(edge, y, 4.6);
  edge += 4.6;
}
function wheel(rise: number) {
  const from = course[course.length - 1];
  from.tip = "Step onto a leaf as it sweeps low. Leap off near the top.";
  const radius = 4.8;
  from.wheel = { x: edge + radius + 2.4, y: from.y + radius + 0.4, radius, pads: 6, width: 3, speed: 0.5 };
  edge = from.wheel.x + radius + 2.2;
  branch(edge, from.y + rise, 5);
  edge += 5;
}
function winds(rises: number[], y: number, period?: number) {
  const from = course[course.length - 1];
  from.tip = "Let the rising air carry you. Leap from one breath to the next.";
  from.winds = rises.map((rise, i) => ({
    x: edge + 3 + i * 6.2,
    width: 2.7,
    bottom: from.y - 5,
    top: from.y + rise,
    period: i ? period : undefined,
  }));
  edge += 3 + (rises.length - 1) * 6.2 + 4.6;
  branch(edge, y, 5);
  edge += 5;
}
function voyage(y: number, length: number) {
  const from = course[course.length - 1];
  from.tip = "Climb onto her back. She knows the way.";
  const width = 9;
  const start = edge + width / 2 + 0.3;
  from.voyage = {
    from: start,
    to: start + length,
    y: from.y - 0.1,
    width,
    barbs: [],
  };
  for (const sail of [0.27, 0.6, 0.77, 0.895]) {
    const at = whaleAt(from.voyage, sail);
    from.voyage.barbs.push({ x: at.x, y: at.y + 0.4 });
  }
  edge = start + length + width / 2 + 0.3;
  // The far bank keeps a shrine, so no fall beyond it costs the whole voyage.
  shrine(0, y, zone);
}
// A burning run. Every bough behind her falls into the tide.
type Bough = [gap: number, y: number, width: number, lift?: "vine" | "wind"];
function chase(rows: Bough[], exit: [number, number, number]) {
  const from = course[course.length - 1];
  from.tip = "The wood is burning. Run, and don't look back!";
  for (const [gap, y, width, lift] of rows) {
    const last = course[course.length - 1];
    if (lift === "vine") last.swings = [{ x: edge + 4, y: last.y + 7.7, length: 5, amp: 0.66, speed: 2.5, phase: 0 }];
    if (lift === "wind") last.winds = [{ x: edge + 2.9, width: 3, bottom: last.y - 5, top: y + 2 }];
    branch(edge + gap, y, width, "brittle");
    edge += gap + width;
  }
  path(exit);
  from.chase = { end: course[course.length - 1].x + 1.5 };
}
shrine(0, 0, 0);
path([1.4, 0.5, 5.5], [1.8, 1.2, 14, "bug", true]);
course[2].tip = "Hold Space, jump again at the peak, then Shift to dash right.";
path([8.3, 2.6, 12, "squid", true], [slope(3), 2, 11, "moth", true]);
crown(2, false);
path([2, 2.3, 5], [slope(2.4), 1.5, 9, "thorns"], [2.6, 2, 12, "frog", true]);
chimney(2, 7.2);
riddle(2.5, 2, 14, "bells", "heart");
path([2, 2, 5]);
crossing(4, 2, 1.4);
path([2, 3.8, 14, "sentinel", true], [2.6, 2, 5]);
shrine(2.6, 1, 1);
path([3, 4, 12, "pack"], [slope(3), 5, 5]);
crown(5, true);
path([3, 2, 9, "thorns"]);
riddle(3, 3, 16, "mirrors", "shield");
vines(4, 3);
path([3, 3, 14, "swarm", true]);
elevator(3);
path([4, 5, 13, "hunt", true]);
shrine(4.5, 4, 1);
path([7.6, 4, 12, "frog"], [slope(4), 3, 6], [5.3, 5.6, 14, "nest"]);
chimney(4, 11.2);
riddle(4, 5, 16, "basin", "storm");
path([3, 5, 5]);
wheel(8.4);
path([4, 9, 5]);
crossing(11, 3, 1.3);
path([7, 8, 15, "patrol", true]);
path([4, 4.5, 5]);
shrine(5, 1, 2);
path([4.7, 2, 13, "hunt"], [slope(5), 4, 16, "guard", true]);
winds([4.5, 8, 11.5], 12, 3.4);
path([4, 9, 5]);
crossing(7, 2, -1.64);
riddle(4, 6, 17, "stars", "wings");
path([6, 4, 8, "thorns"], [5, 6, 13, "patrol"]);
crown(6, true);
path([6, 4, 7, "thorns"], [slope(6.9), 3, 15, "grove", true]);
shrine(5.5, 1, 2);
riddle(4, 2, 17, "hound", "sun");
path([3, 3, 5]);
crossing(6, 3, 1.84);
path([5.8, 5, 14, "nest"], [7, 5, 7, "thorns"]);
chimney(5, 13.6);
path([8, 5, 15, "grove"]);
path([3, 6, 7]);
voyage(6, 104);
path([4, 4, 22, "gauntlet", true], [4, 4, 8]);
chase(
  [
    [3, 5, 6], [3.2, 6.4, 6], [3.6, 5.2, 7], [3.4, 7, 5.5], [9.6, 7.4, 6, "vine"], [3.6, 5.6, 6], [3.2, 7.4, 5],
    [6, 13, 6, "wind"], [4, 11, 6], [4.6, 9, 5.5], [3.6, 10.4, 5.5], [5, 7.4, 6],
  ],
  [4.4, 4, 9],
);
shrine(4, 0, 3);
export const arena = edge;
path([0, 0, 18]);
export const end = edge;
export const terrain = [...course, ...sidePaths];
export function nextLedge(p: Ledge) {
  return p.exit ?? p.landing ?? course[course.indexOf(p) + 1];
}

// Out of bounds is a fixed line through the world, well below the lowest footing near each x.
// Neither the camera nor the ledge she left moves it, so whatever lies in reach below stays in play.
export const fallDepth = 8.5;
const footing = terrain.map((p) => ({ x: p.x, end: p.end, y: p.y - (p.amplitude ?? 0) }));
for (const p of course) {
  // Set pieces and lanterns carry her over a gap, so the whole gap counts as footing.
  const next = nextLedge(p);
  if (p.voyage)
    for (let i = 0; i < 60; i++) {
      const { x, y } = whaleAt(p.voyage, i / 59);
      footing.push({ x: x - p.voyage.width / 2, end: x + p.voyage.width / 2, y });
    }
  else if (p.swings || p.winds || p.wheel || p.lights) footing.push({ x: p.end, end: next.x, y: Math.min(p.y, next.y) });
}
// The lowest footing she could still reach from x. Distant ground fades out gradually,
// so the line slopes from one area to the next and never jumps.
export function lowestFooting(x: number) {
  let low = Infinity;
  for (const f of footing) low = Math.min(low, f.y + 0.5 * Math.max(0, f.x - x - 6, x - f.end - 6));
  return low;
}
export const fallLine = (x: number) => lowestFooting(x) - fallDepth;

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
  if (p.shaft || p.x >= arena || p.feature === "lift" || p.feature === "pad") return 0;
  if (p.feature === "whale") return 0.7 * (sin(PI * u) - 1) + (p.tilt ?? 0) * (u - 0.5) * width;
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
  // A riddle's bank only rolls gently, so its pieces stay level and in reach.
  return (p.riddle ? 0.3 : Math.min(1.32, width * 0.135)) * sin(PI * u) ** 2 * (bow + 0.37 * sin(2 * PI * u));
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
