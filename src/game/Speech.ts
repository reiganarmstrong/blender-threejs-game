import * as T from "three";
import { clamp, type Simulation } from "./Simulation";
import { type Actor, type Icon } from "./Script";

const el = (id: string) => document.getElementById(id)!;
const inks: Record<Actor, string> = { Girl: "#ffd98a", Spirit: "#7dffe0", "Bald Boy": "#ffb48f", Boy: "#a8f5b4", Dog: "#ffc9a3" };
// Drawn for this story: his own face, swoop of hair and all, and a handful of pen marks.
const face = (mouth: string, eyes: string, more = "") =>
  `<path class="glow" d="M11 37C8 20 19 9 34 10c15 0 23 11 21 26-2 13-11 20-22 20S13 50 11 37Z"/><path class="hair" d="M9 33C5 17 17 4 35 6c14 1 22 10 21 23-6-3-9-8-11-13-7 9-19 12-29 10-3 1-5 4-7 7Z"/><path d="${eyes}"/><path d="${mouth}"/>${more}`;
const drawings: Record<Icon, string> = {
  pensive: face("M28 47q5-3 10 0", "M19 33q5 5 10 1M37 34q5 4 10-1M18 27q5-4 9-3M39 24q5-1 9 3"),
  crying: face("M27 49q6-6 12 0", "M18 35q5-5 10 0M38 35q5-5 10 0M18 29q4-1 8-5M40 24q4 4 8 5", '<path class="tear" d="M23 38c-5 7-6 12-1 14 5 0 6-5 1-14ZM43 38c5 7 6 12 1 14-5 0-6-5-1-14Z"/>'),
  sweat: '<path class="tear" d="M36 8C22 26 17 34 20 43c3 10 19 12 25 3 6-10-2-23-9-38Z"/><path d="M27 41q2 6 8 6"/>',
  anger: '<path class="heat" d="M27 8q2 17-17 18M39 8q0 17 16 17M27 56q1-17-17-17M39 56q0-17 16-18"/>',
  question: '<path class="gold" d="M20 22C21 8 45 7 45 22c0 11-13 10-13 22"/><circle class="dot" cx="32" cy="54" r="3.6"/>',
  heart: '<path class="love" d="M32 54C13 41 7 30 11 20c4-11 17-10 21 1 5-11 18-11 21 0 3 11-4 21-21 33Z"/>',
  notice: '<path class="gold" d="M32 8v26M13 15l10 19M51 15 41 34"/><circle class="dot" cx="32" cy="48" r="3.6"/>',
};
// Everybody here made something.
const cards: [number, string, string][] = [
  [0.9, "Made by", "Reagan Armstrong"],
  [5.4, "With help from", "Claude"],
  [9.9, "Grown in", "Blender and Three.js"],
  [14.4, "And the Friendship Stick", "as itself"],
];
const shown = 3.7;
const iconFor = 1.9;

/** What people say, and what they only show. Named subtitles in a scene, bubbles over their heads in play. */
export class Speech {
  private line = "";
  private icon = "";
  private card = -1;
  private wide = 0;
  private high = 0;
  private at = new T.Vector3();
  clear() {
    this.line = this.icon = "";
    this.card = -1;
    for (const id of ["subtitle", "bubble", "icon", "credits"]) el(id).hidden = true;
  }
  update(s: Simulation, cam: T.Camera, where: (who: Actor, to: T.Vector3) => T.Vector3 | null, dismiss: string) {
    const { story } = s, { beat, reel } = story;
    const said = beat?.say, key = said ? `${reel ? "scene" : "play"}/${beat.name}/${said[1]}` : "";
    const subtitle = el("subtitle"), bubble = el("bubble");
    if (key !== this.line) {
      this.line = key;
      subtitle.hidden = !said || !reel;
      bubble.hidden = !said || !!reel;
      if (said) {
        const box = reel ? subtitle : bubble;
        box.style.setProperty("--ink", inks[said[0]]);
        box.querySelector("strong")!.textContent = said[0];
        box.querySelector("span")!.textContent = said[1];
        if (!reel) {
          this.wide = bubble.offsetWidth;
          this.high = bubble.offsetHeight;
        }
      }
    }
    if (!bubble.hidden && said) {
      bubble.querySelector("kbd")!.textContent = dismiss;
      const spot = this.project(said[0], cam, where);
      if (spot) {
        // Over the speaker's head, and never off the page or across the hearts.
        const half = this.wide / 2 + 10, x = clamp(spot.x, half, innerWidth - half), y = clamp(spot.y - 16, this.high + 74, innerHeight - 90);
        bubble.style.transform = `translate(${(x - this.wide / 2).toFixed(1)}px, ${(y - this.high).toFixed(1)}px)`;
        bubble.style.setProperty("--tail", clamp(spot.x - x, 26 - this.wide / 2, this.wide / 2 - 26).toFixed(1) + "px");
      }
    }
    const now = reel?.time ?? story.clock;
    const drawn = beat?.icon && now - beat.at < iconFor ? beat.icon : null, mark = el("icon");
    const sign = drawn ? `${beat!.name}/${drawn[1]}` : "";
    if (sign !== this.icon) {
      this.icon = sign;
      mark.hidden = !drawn;
      if (drawn) {
        mark.innerHTML = `<svg viewBox="0 0 64 64" aria-label="${drawn[0]}: ${drawn[1]}">${drawings[drawn[1]]}</svg>`;
        mark.dataset.icon = drawn[1];
      }
    }
    if (drawn) {
      const spot = this.project(drawn[0], cam, where);
      const margin = innerHeight * 0.1 + mark.offsetHeight;
      // Its owner may have left the picture.
      mark.hidden = !spot || spot.x < 0 || spot.x > innerWidth;
      if (spot) mark.style.transform = `translate(${clamp(spot.x, 40, innerWidth - 40).toFixed(1)}px, ${Math.max(margin, spot.y - 6).toFixed(1)}px)`;
    }
    const roll = story.scene === "credits" ? cards.findIndex(([from]) => story.time >= from && story.time < from + shown) : -1;
    if (roll !== this.card) {
      this.card = roll;
      const credits = el("credits");
      credits.hidden = roll < 0;
      if (roll >= 0) {
        credits.querySelector("span")!.textContent = cards[roll][1];
        credits.querySelector("strong")!.textContent = cards[roll][2];
        // Start the fade again for each card.
        credits.replaceChildren(...Array.from(credits.children, (o) => o.cloneNode(true)));
      }
    }
  }
  private project(who: Actor, cam: T.Camera, where: (who: Actor, to: T.Vector3) => T.Vector3 | null) {
    const at = where(who, this.at)?.project(cam);
    return at && { x: ((at.x + 1) / 2) * innerWidth, y: ((1 - at.y) / 2) * innerHeight };
  }
}
