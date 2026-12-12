import { Color, MathUtils } from "three";
import { shrines } from "./level";

// The edge of each forest follows the trail, including when backtracking.
// Begin several jumps before a new shrine and finish just beyond its arch.
const changes = shrines.filter((p, i) => i > 0 && p.zone !== shrines[i - 1].zone);
export const fadeLength = 41;
export function forestAt(x: number) {
  const next = changes.find(p => x < p.x + 9);
  if (!next) return {from: changes.length, to: changes.length, start: x, blend: 0};
  const start = next.x + 9 - fadeLength;
  return {from: next.zone - 1, to: next.zone, start, blend: MathUtils.smoothstep(x, start, start + fadeLength)};
}

export const forests = [
  // Deep bark, lit bark, shaded leaf, moss, new leaf, mist, flower, glow, rim
  [0x0c1736,0x416473,0x074358,0x119b87,0x9cffe0,0x1f97bd,0x31aea2,0x63fff1,0x72fff4],
  [0x1b133a,0x805274,0x49316b,0x9e61b3,0xffbf8e,0x846cb3,0xc6876f,0xffd677,0xffb990],
  [0x1c113d,0x704b98,0x4b257f,0x9956dc,0xf4bdff,0x996cd2,0x956cef,0xf2aeff,0xdaabff],
  [0x270e29,0x903849,0x751e41,0xd43c3e,0xffb051,0xb44759,0xd35237,0xffbc54,0xff8954],
].map(row => row.map(c => new Color(c)));

export function colorsAt(x: number) {
  const {from,to,blend} = forestAt(x);
  if (!blend) return forests[from];
  // Blend the hue in RGB but keep saturation and lightness on their own path,
  // so the grass never washes out to grey halfway between two forests.
  const a = {h: 0, s: 0, l: 0}, b = {h: 0, s: 0, l: 0}, mix = {h: 0, s: 0, l: 0};
  return forests[from].map((c, i) => {
    const out = c.clone().lerp(forests[to][i], blend);
    c.getHSL(a); forests[to][i].getHSL(b); out.getHSL(mix);
    return out.setHSL(mix.h, MathUtils.lerp(a.s, b.s, blend), MathUtils.lerp(a.l, b.l, blend));
  });
}
