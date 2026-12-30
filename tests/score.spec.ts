import { expect, test } from "@playwright/test";
import { areaAt, play, stepTime, stepsIn, tunes, type Mood, type Note } from "../src/game/Score";
import { shrines } from "../src/game/level";
import { Simulation } from "../src/game/Simulation";

const mood = (area: number, more: Partial<Mood> = {}): Mood => ({ area, weary: 0, drive: 1, sky: false, ...more });
const listen = (m: Mood, bars = 16) => {
  const notes: Note[] = [];
  for (let beat = 0; beat < bars * stepsIn(m.area); beat++) notes.push(...play(m, beat));
  return notes;
};
const count = (notes: Note[], ...voices: string[]) => notes.filter((n) => voices.includes(n.voice)).length;

test("every stretch between shrines has a tune of its own on the one shared call", () => {
  expect(tunes).toHaveLength(shrines.length);
  expect(shrines.map((p) => areaAt(p.x + 1))).toEqual(tunes.map((_, i) => i));
  for (const key of ["bpm", "figure", "bass"] as const) expect(new Set(tunes.map((t) => t[key])).size).toBe(tunes.length);
  for (const [i, tune] of tunes.entries()) {
    for (const line of [tune.bass, tune.kick, tune.clap, tune.hat]) expect(line, tune.name).toHaveLength(tune.steps);
    for (const line of [...tune.lead, tune.figure]) expect(Number.isInteger(tune.steps / line.split(" ").length), `${tune.name}: ${line}`).toBe(true);
    // Up a fifth, then an octave.
    expect(tune.lead[0].replace(/[. ]/g, "").slice(0, 3)).toBe("047");
    for (const weary of [0, 1, 2]) for (const drive of [0, 1, 2]) for (const sky of [false, true])
      expect(listen(mood(i, { weary, drive, sky })).filter((n) => !(n.hz > 30 && n.hz < (n.voice === "hat" ? 7000 : 3600) && n.level > 0 && n.length > 0))).toEqual([]);
  }
});

test("a tune thins and slows as she tires, and fights drive it on", () => {
  for (const i of tunes.keys()) {
    const [well, hurt, last] = [0, 1, 2].map((weary) => listen(mood(i, { weary })));
    expect(well.length).toBeGreaterThan(hurt.length);
    expect(hurt.length).toBeGreaterThan(last.length);
    expect(count(well, "heart")).toBe(0);
    expect(count(last, "heart")).toBeGreaterThan(count(hurt, "heart"));
    expect(count(last, "kick", "clap", "hat", "bass")).toBe(0);
    expect(count(last, "lead")).toBeGreaterThan(8);
    expect(count(listen(mood(i, { weary: 2, drive: 2 })), "kick")).toBeGreaterThan(0);
    expect(stepTime(mood(i, { weary: 2 }))).toBeGreaterThan(stepTime(mood(i, { weary: 1 })));
    expect(count(listen(mood(i, { drive: 2 })), "hat")).toBeGreaterThan(count(well, "hat"));
    expect(count(listen(mood(i, { drive: 0 })), "kick", "hat")).toBe(0);
  }
});

test("she tires on her last two hearts, and a golden heart is worth one", () => {
  const g = new Simulation();
  const at = (hp: number, ward = false) => (Object.assign(g, { hp, ward }), g.weary);
  expect([5, 4, 3, 2, 1].map((hp) => at(hp))).toEqual([0, 0, 0, 1, 2]);
  expect([at(2, true), at(1, true)]).toEqual([0, 1]);
});
