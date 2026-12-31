import { shrines } from "./level.ts";
import type { Simulation } from "./Simulation.ts";

// The music of the trail. Seven tunes share one theme, a call that rises a fifth and then an octave.
// Each stretch between shrines gives it a tempo, a harmony and a groove of its own.
export type Voice = "pad" | "bass" | "bell" | "mallet" | "lead" | "kick" | "clap" | "hat" | "heart";
export interface Note {
  voice: Voice;
  hz: number;
  level: number;
  length: number; // Seconds.
  delay: number; // Seconds after the step.
}
export interface Mood {
  area: number;
  weary: number; // 0 when she is well, 1 on two hearts, 2 on the last one.
  drive: number; // 0 beside a riddle, 1 on the trail, 2 in a fight.
  sky: boolean; // Vines, winds and the great wheel.
}
interface Tune {
  name: string;
  bpm: number;
  key: number;
  scale: number[];
  steps: 12 | 16; // To the bar. Twelve steps swing in threes.
  chords: number[]; // A scale degree for each bar.
  tired?: number[]; // Chords for the minor, where the usual ones would sour.
  trim?: number; // Evens out the busier bands.
  // Four bars of melody, in scale degrees above the chord. A dot is a rest.
  lead: string[];
  figure: string; // The running accompaniment.
  figured: "bell" | "mallet";
  bass: string;
  kick: string;
  clap: string;
  hat: string;
}
const major = [0, 2, 4, 5, 7, 9, 11],
  lydian = [0, 2, 4, 6, 7, 9, 11],
  dorian = [0, 2, 3, 5, 7, 9, 10],
  mixolydian = [0, 2, 4, 5, 7, 9, 10],
  minor = [0, 2, 3, 5, 7, 8, 10];

export const tunes: Tune[] = [
  {
    // Bells over still water, with a light step.
    name: "Moonlit Moss Glade", bpm: 100, key: 146.83, scale: major, steps: 16, chords: [0, 4, 5, 3],
    lead: ["0 . 4 . 7 . . 9", "7 . 4 . 2 . . .", "0 . 4 . 7 . 9 .", "8 . 7 . 4 . . ."],
    figure: "0 4 7 4 9 7 4 7", figured: "bell",
    bass: "x.........x.....", kick: "x.......x.......", clap: "................", hat: "..x...x...x...x.",
  },
  {
    // Fat round mallets that bounce like the caps.
    name: "Sunken Spore Canopy", bpm: 112, key: 164.81, scale: dorian, steps: 16, chords: [0, 3, 0, 6],
    lead: ["0 . . 4 . . 7 .", "9 . 7 . 4 . . .", "0 . . 4 . . 7 9", "11 . 9 . 7 . 4 ."],
    figure: "0 . . 4 . . 7 . 2 . . 4 . 7 . .", figured: "mallet",
    bass: "x..x..x...x..x..", kick: "x.....x...x.....", clap: "....x.......x...", hat: "x.x.x.x.x.x.x.x.",
  },
  {
    // Deeper under the canopy: the same mushrooms, now with somewhere to be.
    name: "Canopy Deep", bpm: 122, key: 123.47, scale: minor, steps: 16, chords: [0, 5, 2, 6], trim: 0.86,
    lead: ["0 . 4 . 7 . . 8", "7 . . 4 2 . 4 .", "0 . 4 . 7 . . 9", "11 . 9 . 7 . 8 ."],
    figure: "0 4 7 9 7 4 0 4 7 9 11 9 7 4 2 4", figured: "bell",
    bass: "x..x..x.x..x..x.", kick: "x...x...x...x...", clap: "....x.......x...", hat: "..x...x...x...x.",
  },
  {
    // A waltz in the blossom, turning in slow threes.
    name: "Wisteria Hollow", bpm: 96, key: 98, scale: lydian, steps: 12, chords: [0, 1, 5, 4], tired: [0, 6, 5, 4],
    lead: ["0 . 4 7 . .", "9 . 8 7 . 4", "0 . 4 7 . 9", "11 . 9 7 . ."],
    figure: "0 4 7 9 7 4 0 4 7 11 9 7", figured: "bell",
    bass: "x.....x..x..", kick: "x.....x.....", clap: "...x.....x..", hat: "x.xx.xx.xx.x",
  },
  {
    // Up among the stars and lanterns, at a gallop.
    name: "Wisteria Heights", bpm: 128, key: 110, scale: mixolydian, steps: 16, chords: [0, 6, 3, 0], trim: 0.86,
    lead: ["0 . 4 7 . . 9 .", "8 . 7 4 . . 5 .", "0 . 4 7 . . 9 11", "14 . 11 9 . 7 . ."],
    figure: "0 . 4 7 0 . 4 7 2 . 4 9 2 . 7 9", figured: "mallet",
    bass: "x.xxx.xxx.xxx.xx", kick: "x...x...x...x...", clap: "....x.......x..x", hat: "x.xxx.xxx.xxx.xx",
  },
  {
    // Every creature on one bank, and smoke on the wind.
    name: "The Far Bank", bpm: 138, key: 146.83, scale: minor, steps: 16, chords: [0, 5, 3, 6], trim: 0.76,
    lead: ["0 . 4 . 7 . 7 8", "7 . 5 . 4 . 2 .", "0 . 4 . 7 . 9 .", "11 . 9 8 7 . 4 ."],
    figure: "0 7 4 7 0 7 4 8 0 7 4 7 9 7 4 2", figured: "mallet",
    bass: "x.xx..xx..xx..x.", kick: "x..x..x.x..x..x.", clap: "....x.......x...", hat: "x.xxx.xxx.xxx.xx",
  },
  {
    // The key his theme will be in. She sings it first, and wide open.
    name: "Emberwood", bpm: 116, key: 98, scale: dorian, steps: 16, chords: [0, 2, 6, 3],
    lead: ["0 . . 4 7 . . .", "9 . . 8 7 . 4 .", "0 . . 4 7 . . 9", "11 . . 14 11 . 9 ."],
    figure: "0 4 7 11 9 7 4 7 0 4 7 11 14 11 9 7", figured: "bell",
    bass: "x.....x.x.....x.", kick: "x.....x.x..x..x.", clap: "....x.......x...", hat: "..x.x.x...x.x.xx",
  },
];

// Where she stands decides the tune, so walking back brings the last one back too.
export function areaAt(x: number) {
  let area = 0;
  while (area < tunes.length - 1 && shrines[area + 1] && x >= shrines[area + 1].x) area++;
  return area;
}
export function moodOf(s: Simulation): Mood {
  const { hanging, gust } = s.pieces;
  const near = s.foes.some((f) => f.hp > 0 && Math.abs(f.x - s.x) < 9 && Math.abs(f.y - s.y) < 6);
  // Everyone lowers their voice for a scene, and the pond remembers the first tune of all.
  const { story } = s, before = story.within("confront", "ripple", "shaved");
  return {
    area: before ? 0 : areaAt(s.safe.x),
    weary: s.weary,
    drive: story.scene ? 0 : near ? 2 : s.riddles.frame ? 0 : 1,
    sky: !!hanging || !!gust || s.ground?.feature === "pad",
  };
}
export const stepsIn = (area: number) => tunes[area].steps;
// Her tune slows as she tires, though never so far that a fight loses its pulse.
export const stepTime = ({ area, weary }: Mood) =>
  (60 / tunes[area].bpm / (tunes[area].steps === 12 ? 3 : 4)) * [1, 1.1, 1.28][weary];

// Spread a written pattern evenly over the bar. Returns the degree due on this step, if any.
function read(pattern: string, step: number, steps: number) {
  const cells = pattern.split(" ");
  const cell = (step * cells.length) / steps;
  return Number.isInteger(cell) && cells[cell] !== "." ? Number(cells[cell]) : null;
}

// Every note that starts on one step. `beat` counts steps since the tune began.
export function play(mood: Mood, beat: number): Note[] {
  const { area, weary, drive, sky } = mood;
  const tune = tunes[area];
  const { steps } = tune;
  const step = beat % steps;
  const bar = Math.floor(beat / steps);
  // Sixteen bars: the call, the call with the full band, a breath, then the call an octave up.
  const verse = Math.floor(bar / 4) % 4;
  const breath = verse === 2 && drive < 2;
  // A tired verse borrows the minor. The melody is the same one, seen in a dimmer light.
  const scale = weary ? minor : tune.scale;
  const root = ((weary && tune.tired) || tune.chords)[bar % 4];
  const pitch = (degree: number) => {
    const at = degree + root;
    return tune.key * 2 ** ((scale[((at % 7) + 7) % 7] + 12 * Math.floor(at / 7)) / 12);
  };
  const notes: Note[] = [];
  const add = (voice: Voice, hz: number, level: number, length: number, delay = 0) => notes.push({ voice, hz, level: level * (tune.trim ?? 1) * (weary === 1 ? 0.9 : 1), length, delay });
  const on = (pattern: string) => pattern[step] === "x";
  const time = stepTime(mood);
  // Low chords stay low, whatever degree they stand on.
  const low = pitch(0) / (pitch(0) > 175 ? 2 : 1);

  if (step === 0) {
    const voicing = weary === 2 ? [0, 4, 7] : weary ? [0, 4, 7, 9] : breath || drive === 0 ? [0, 4, 8, 9, 11] : [0, 4, 7, 9, 11];
    const budget = weary === 2 ? 0.17 : 0.19;
    for (const d of voicing) add("pad", (pitch(d) * low) / pitch(0), budget / voicing.length, time * steps * 1.5);
  }
  // Bass and drums fall away as she tires. In a fight a soft pulse always stays.
  const band = weary === 2 ? 0 : weary ? 0.6 : drive === 0 ? 0 : breath ? 0.45 : drive === 2 ? 1.12 : 0.9;
  if (band && on(tune.bass)) add("bass", low / (low > 90 ? 2 : 1), 0.13 * band, Math.min(0.42, time * 3));
  if (band && !breath && on(tune.kick)) add("kick", 112, 0.15 * band, 0.24);
  if (weary === 2 && drive === 2 && step % (steps / 2) === 0) add("kick", 100, 0.1, 0.26);
  if (!weary && !breath && drive) {
    if (on(tune.clap)) add("clap", 1900, 0.075 * band, 0.13);
    if (on(tune.hat) || (drive === 2 && step % 2 === 1)) add("hat", 6200, (step % 4 ? 0.022 : 0.032) * band, 0.045);
    // The band rolls into each new verse.
    if (bar % 4 === 3 && step >= steps * 0.75) add("hat", 4200, 0.03 + 0.035 * ((step / steps - 0.75) * 4), 0.06);
  }
  if (weary && step % (weary === 2 ? steps / 2 : steps) === 0) add("heart", 64, weary === 2 ? 0.16 : 0.1, 0.24);

  // The figure thins out until only every fourth note is left.
  const degree = read(tune.figure, step, steps);
  if (degree !== null && step % [1, 2, 4][weary] === 0) {
    const high = sky || breath;
    const level = (tune.figured === "mallet" ? 0.036 : 0.03) * (high ? 0.85 : 1) * (weary ? 0.85 : 1);
    add(tune.figured, pitch(degree) * (pitch(0) < 175 ? 2 : 1) * (high ? 2 : 1), level, weary ? 1.1 : 0.5);
  }
  // The call. Riddles and the breath only leave its first notes hanging in the air.
  const call = read(tune.lead[bar % 4], step, steps);
  const partial = (breath || drive === 0 || weary === 2) && bar % 2 === 1;
  if (call !== null && !partial) {
    const hz = pitch(call) * (pitch(0) < 130 ? 2 : 1) * (weary === 2 ? 0.5 : 1);
    add("lead", hz, weary ? 0.05 : drive === 0 ? 0.044 : 0.056, weary ? 2.2 : 1.3);
    if (!weary && verse === 3) add("lead", hz * 2, 0.022, 1);
    // From the second forest on, something answers from between the trees.
    if (!weary && area > 0 && verse === 1 && drive) add("lead", pitch(call - 3) * (pitch(0) < 130 ? 2 : 1), 0.02, 1.2, time * 2);
  }
  return notes;
}
