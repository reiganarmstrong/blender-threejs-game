import { expect, test } from "@playwright/test";
import { Simulation, aegisTime } from "../src/game/Simulation";
import { phrase, type Basin, type Bells, type Hound, type Mirrors, type Pods, type Riddle, type Stars } from "../src/game/Riddles";
import { course, lasting, type RiddleKind } from "../src/game/level";

const dt = 1 / 120;
type Of<K extends RiddleKind> = Extract<Riddle, { kind: K }>;
// Puts her on the bank, then plays only through press and step.
class Player<K extends RiddleKind> {
  s = new Simulation();
  r: Of<K>;
  constructor(kind: K, dx = 0) {
    const r = this.s.riddles.all.find((r) => r.kind === kind)!;
    this.r = r as Of<K>;
    this.land(r.ledge, (r.ledge.x + r.ledge.end) / 2 + dx);
  }
  land(p: Riddle["ledge"], x: number) {
    const s = this.s;
    s.ground = p;
    s.x = x;
    s.y = s.floor(p);
    s.safe = { x, y: s.y, platform: p };
    s.dog.x = x - 1;
    s.dog.y = s.y;
  }
  wait(seconds: number, dir = 0, held = false) {
    for (let t = 0; t < seconds; t += dt) this.s.step(dt, dir, held);
  }
  until(done: () => boolean, dir = 0, held = false, limit = 12) {
    let ready = done();
    for (let t = 0; t < limit && !ready; t += dt, ready = done()) this.s.step(dt, dir, held);
    expect(ready).toBe(true);
  }
  walk(x: number) {
    const dir = Math.sign(x - this.s.x);
    if (dir) this.until(() => (this.s.x - x) * dir >= 0, dir);
    this.wait(0.12);
  }
  // Steer through the air towards x and rise to the height given for her feet.
  hop(x: number, y: number, done: () => boolean) {
    const s = this.s;
    s.press("jump");
    for (let t = 0; t < 2.5 && !done(); t += dt) {
      if (s.vy < 1 && s.y < y - 0.3 && s.double && !s.ground) s.press("jump");
      s.step(dt, Math.abs(x - s.x) > 0.12 ? Math.sign(x - s.x) : 0, true);
    }
    expect(done()).toBe(true);
  }
  swing() {
    this.s.press("attack");
    this.wait(0.45, 0, true);
  }
  collect() {
    const { r, s } = this;
    expect(r.solved).toBe(true);
    this.until(() => s.ground === r.ledge);
    this.wait(2.2);
    if (!r.taken) this.walk(r.gift.x);
    this.wait(0.1);
    expect(r.taken).toBe(true);
  }
}

test("every riddle appears once and holds a gift, and none of them blocks the way", () => {
  const s = new Simulation();
  expect(s.riddles.all.map((r) => r.kind).sort()).toEqual(["basin", "bells", "hound", "mirrors", "pods", "stars"]);
  expect(s.riddles.all.map((r) => r.boon).sort()).toEqual(["heart", "heartwood", "shield", "storm", "sun", "wings"]);
  for (const { kind, ledge } of s.riddles.all) {
    if (kind === "pods") continue;
    const p = new Player(kind);
    p.land(ledge, ledge.x + 1);
    p.until(() => p.s.x > ledge.end - 0.5, 1, false, 5);
    expect(p.s.hp).toBe(5);
    expect(p.r.solved).toBe(false);
  }
});

function ring(p: Player<"bells">, i: number) {
  const bell = (p.r as Bells).bells[i];
  p.walk(bell.x - 0.95 * (bell.x > p.s.x ? 1 : -1));
  p.s.step(dt, Math.sign(bell.x - p.s.x), false);
  if (bell.y - p.s.y > 2.2) {
    p.s.press("jump");
    p.wait(0.17, 0, true);
  }
  p.swing();
  p.until(() => !!p.s.ground);
}
test("the bells sing a phrase, forgive a wrong answer and open for the right one", () => {
  const p = new Player("bells", -3.8);
  const sung: string[] = [];
  p.s.emit = (fx) => fx.startsWith("note") && sung.push(fx);
  p.wait(2.6);
  expect(sung).toEqual(phrase.map((i) => "note" + i));
  ring(p, phrase[0]);
  expect(p.r.answered).toBe(1);
  ring(p, phrase[2]);
  expect(p.r.answered).toBe(0);
  expect(p.r.wrongAt).toBeGreaterThan(0);
  p.s.hp = 3;
  for (const i of phrase) ring(p, i);
  p.collect();
  expect(p.s.ward).toBe(true);
  expect(p.s.hp).toBe(4);
});

test("moonlight reaches the flower only when all four leaves carry it", () => {
  const p = new Player("mirrors", -6.8);
  const r = p.r as Mirrors;
  const turn = (i: number, times: number) => {
    const l = r.leaves[i];
    for (let n = 0; n < times; n++) {
      const from = l.turn;
      p.walk(l.x - 0.9);
      p.s.step(dt, 1, false);
      if (l.y - p.s.y > 3) {
        p.s.press("jump");
        p.until(() => p.s.y > l.y - 2, 0, true);
      }
      p.swing();
      p.until(() => !!p.s.ground);
      expect(l.turn).toBe(from + 1);
    }
  };
  expect(r.path).toEqual([0]);
  turn(0, 2);
  p.wait(0.4);
  // Edge on, the second leaf lets the light through to the mossy knee.
  expect(r.path).toEqual([0]);
  turn(1, 1);
  turn(2, 2);
  p.wait(0.4);
  // The last leaf still throws it up into the canopy.
  expect(r.path).toEqual([0, 1, 2, 3]);
  p.wait(1);
  expect(r.solved).toBe(false);
  turn(3, 2);
  p.wait(1.2);
  expect(r.path).toEqual([0, 1, 2, 3]);
  p.collect();
  expect(p.s.aegis).toBe(true);
});

test("the spring melts, boils, snows and freezes, and only water carries the current", () => {
  const p = new Player("basin", -7);
  const { s } = p;
  const r = p.r as Basin;
  const borrow = (i: number) => {
    const pod = r.pods[i];
    p.walk(pod.x - 0.3 * Math.sign(pod.x - s.x));
    p.hop(pod.x, pod.y - 0.86, () => s.element === pod.element);
    p.until(() => !!s.ground);
  };
  const strike = (from = -1) => {
    p.walk(r.spring.x + from * 1.3);
    s.step(dt, -from, false);
    p.swing();
  };
  strike();
  expect(r.state).toBe("ice");
  borrow(2);
  strike(1);
  expect([r.state, r.solved]).toEqual(["ice", false]);
  borrow(0);
  strike();
  expect(r.state).toBe("water");
  p.wait(0.8);
  p.swing();
  expect(r.state).toBe("steam");
  p.wait(3);
  expect(r.state).toBe("ice");
  p.swing();
  expect(r.state).toBe("water");
  borrow(1);
  strike();
  expect(r.state).toBe("ice");
  borrow(0);
  // An infused dash works too.
  p.walk(r.spring.x - 2.2);
  s.step(dt, 1, false);
  s.press("dash");
  p.wait(0.5);
  expect(r.state).toBe("water");
  borrow(2);
  strike(1);
  p.collect();
  expect(s.storm).toBe(true);
});

test("stars join up in one flight and let go when she lands", () => {
  const p = new Player("stars", -7.6);
  const { s } = p;
  const r = p.r as Stars;
  const reach = (i: number) => p.hop(r.stars[i].x, r.stars[i].y - 0.86, () => r.thread.includes(i));
  reach(0);
  p.until(() => !!s.ground);
  p.wait(0.1);
  expect(r.thread).toEqual([]);
  p.walk(r.stars[0].x - 1);
  for (const i of [0, 1, 2, 3]) reach(i);
  reach(4);
  // The long way back needs the dash each star returns.
  s.press("jump");
  p.wait(0.42, -1, true);
  s.press("dash");
  p.wait(0.2, -1, true);
  p.until(() => r.solved, -1, true, 1);
  p.collect();
  expect(s.wings).toBe(true);
});

test("one cleave must cut all three pods, and a miss is ready again at once", () => {
  const p = new Player("pods", 1.4);
  const { s } = p;
  const r = p.r as Pods;
  s.face = 1;
  p.until(() => r.pods.some((q) => Math.abs(q.y - r.level) > 3.1));
  s.press("cleave");
  p.wait(1);
  expect(r.solved).toBe(false);
  expect(r.pods.every((q) => q.cut < 0)).toBe(true);
  p.wait(0.3);
  expect(s.cleaveCD).toBeLessThanOrEqual(0);
  // The whole trio swings through her reach together, over and over.
  for (let i = 0; i < 4 && !r.solved; i++) {
    const close = () => Math.max(...r.pods.map((q) => Math.abs(q.y - r.level)));
    let before = close();
    p.until(() => {
      const now = close(), closing = now < before;
      before = now;
      return closing && now < 3 && now > 2.4 && s.special <= 0 && s.cleaveCD <= 0;
    });
    s.press("cleave");
    p.wait(1.2);
  }
  expect(s.ground).toBe(r.ledge);
  s.hp = 2;
  p.collect();
  // A sixth heart, and every other one mended.
  expect([s.heartwood, s.hp, s.fullHp, s.ward]).toEqual([true, 6, 6, false]);
});

// Leaves the hound on his stone and rides the leaf up to knock the seed onto it, one plain jump at a time.
function dropSeed(wings = false, move: "attack" | "cleave" = "attack") {
  const p = new Player("hound", -7);
  const { s } = p;
  const r = p.r as Hound;
  if (wings) s.bless("wings");
  // Running across the stone doesn't cost her his company.
  p.until(() => s.x > r.stone.x + 1.6, 1);
  expect(s.dog.stay).toBeNull();
  p.walk(r.stone.x);
  p.wait(0.8);
  expect(s.dog.stay).not.toBeNull();
  p.walk(r.lift.x - 2.2);
  p.wait(0.5);
  expect(r.pressed).toBe(true);
  // The leaf waits for her within one jump.
  expect(r.height).toBeCloseTo(1.5, 1);
  p.wait(1);
  s.press("jump");
  p.until(() => s.ground === r.deck, 1, true, 2);
  p.wait(0.4);
  p.walk(r.lift.x - 0.6);
  p.wait(0.05, 1);
  p.until(() => r.height > 5.4);
  s.press("jump");
  p.wait(move === "cleave" ? 0.1 : 0.36, 0, true);
  s.press(move);
  p.wait(0.6, 0, true);
  expect(r.seed.state).not.toBe("hung");
  p.until(() => s.ground === r.deck && r.seed.state === "leaf");
  return p;
}
test("a cleave from the raised leaf cuts the sun down too", () => {
  dropSeed(false, "cleave");
});

test("no cleave thrown from the bank reaches the sun", () => {
  for (let at = 0.1; at < 2.2; at += 0.05) {
    const p = new Player("hound", 3.2);
    const { s } = p;
    s.bless("wings");
    s.press("jump");
    let thrown = false;
    for (let t = 0; t < 3; t += dt) {
      if (s.vy < 0.5 && !s.ground && t < 1.6) s.press("jump");
      if (!thrown && t >= at) (thrown = true), s.press("cleave");
      s.step(dt, 0, true);
    }
    expect((p.r as Hound).seed.state).toBe("hung");
  }
});

test("the sun hangs out of reach from the bank, even with every jump she can have", () => {
  const p = new Player("hound", 4.5);
  const { s } = p;
  const r = p.r as Hound;
  s.bless("wings");
  let top = 0;
  s.press("jump");
  for (let t = 0; t < 3; t += dt) {
    if (s.vy < 0.5 && !s.ground) s.press("jump");
    if (Math.floor(t * 20) % 3 === 0) s.press(t < 1.5 ? "attack" : "cleave");
    s.step(dt, 0, true);
    top = Math.max(top, s.y - r.ledge.y);
  }
  expect(top).toBeGreaterThan(6);
  expect(r.seed.state).toBe("hung");
});

test("her second jump stays with the hound, and only wings add one while he sits", () => {
  for (const wings of [false, true]) {
    const p = new Player("hound", -5.2);
    const { s } = p;
    if (wings) s.bless("wings");
    const jumps = () => {
      const got: string[] = [];
      s.emit = (fx) => void (["jump", "boost", "wing"].includes(fx) && got.push(fx));
      for (let i = 0; i < 5; i++) {
        s.press("jump");
        p.wait(0.12, 0, true);
      }
      s.emit = () => {};
      return got;
    };
    p.wait(2);
    expect(s.dog.stay).not.toBeNull();
    p.walk(s.x + 3);
    const { x, y } = s.dog;
    expect(jumps()).toEqual(wings ? ["jump", "wing"] : ["jump"]);
    p.until(() => !!s.ground);
    s.press("cleave");
    p.wait(0.8);
    s.press("dash");
    p.wait(0.5);
    // Nothing she does short of a howl moves him.
    expect([s.dog.x, s.dog.y]).toEqual([x, y]);
    s.press("howl");
    p.wait(1.5);
    expect(s.dog.stay).toBeNull();
    expect(jumps()).toEqual(wings ? ["jump", "boost", "wing"] : ["jump", "boost"]);
  }
});

test("a riddle's hint stays up beside it, returns with her, and goes once it is solved", () => {
  for (const { kind } of new Simulation().riddles.all) {
    const p = new Player(kind);
    const { s } = p;
    // A shrine's words don't talk over it.
    s.say("Spirit Shrine", "", 5);
    p.wait(0.1);
    expect(s.messageTime).toBeLessThanOrEqual(0);
    expect(s.riddles.hint, kind).not.toBeNull();
    p.wait(9);
    expect(s.messageTime).toBeLessThan(0);
    expect(s.riddles.hint, kind).not.toBeNull();
    p.land(course[0], 0);
    expect(s.riddles.hint).toBeNull();
    p.land(p.r.ledge, p.r.flower.x);
    expect(s.riddles.hint, kind).not.toBeNull();
    p.r.recall(false);
    expect(s.riddles.hint).toBeNull();
  }
});

test("the hound holds the stone, and calling him home brings the sun down", () => {
  for (const wings of [false, true]) {
    const p = dropSeed(wings);
    const { s } = p;
    const r = p.r as Hound;
    expect(s.riddles.hint![1]).toContain("L calls");
    p.until(() => s.howlCD <= 0);
    s.press("howl");
    p.wait(4);
    expect(s.dog.stay).toBeNull();
    expect(r.height).toBeLessThan(0.3);
    p.collect();
    expect(s.sun).toBe(true);
  }
});

test("walking away from the hound's leaf brings him along but doesn't solve it", () => {
  const p = dropSeed();
  const { s } = p;
  const r = p.r as Hound;
  s.x += 21;
  p.wait(0.1);
  expect(s.dog.stay).toBeNull();
  p.land(course.find((c) => c.x > r.flower.x + 27)!, r.flower.x + 30);
  p.wait(1);
  expect(r.solved).toBe(false);
  // The seed hangs in its place again for another try.
  expect(r.seed.state).toBe("hung");
  expect(r.seed.y).toBeCloseTo(r.ledge.y + 9.7, 0);
});

test("walking back to the waiting hound frees him too", () => {
  const p = dropSeed();
  const { s } = p;
  const r = p.r as Hound;
  p.until(() => s.ground === r.ledge, -1);
  expect(s.dog.stay).not.toBeNull();
  p.walk(r.stone.x - 0.6);
  expect(s.dog.stay).toBeNull();
  p.walk(r.stone.x - 4);
  p.until(() => r.solved);
  p.collect();
  expect(s.sun).toBe(true);
});

test("howled off his stone too soon, the hound sits again if she stays on it", () => {
  const p = new Player("hound", -5.2);
  const { s } = p;
  p.wait(1);
  s.press("howl");
  p.wait(1);
  expect(s.dog.stay).toBeNull();
  p.wait(3);
  expect(s.dog.stay).not.toBeNull();
});

test("the hound comes along to the bank before, so she has both jumps there", () => {
  const p = new Player("hound", -5.2);
  const { s } = p;
  p.wait(1);
  expect(s.dog.stay).not.toBeNull();
  const back = course[course.indexOf(p.r.ledge) - 1];
  s.ground = back;
  s.x = back.end - 1;
  s.y = s.floor(back);
  p.wait(0.05);
  expect(s.dog.stay).toBeNull();
  expect(s.pup).toBe(true);
});

test("the hound keeps his stone through a fall", () => {
  const p = new Player("hound", -5.2);
  const { s } = p;
  p.wait(1);
  const at = s.dog.stay!.x;
  s.ground = null;
  s.y -= 30;
  p.wait(0.5);
  expect(s.hp).toBe(4);
  expect(s.dog.stay?.x).toBe(at);
  expect((p.r as Hound).pressed).toBe(true);
});

test("a waiting hound comes along when she leaves", () => {
  const p = new Player("hound", -5.2);
  p.wait(1);
  expect(p.s.dog.stay).not.toBeNull();
  p.s.x += 21;
  p.wait(0.1);
  expect(p.s.dog.stay).toBeNull();
});

test("the leaf aegis takes one hit of any kind, then regrows; a pit ignores it", () => {
  const s = new Simulation();
  const foe = s.foes.find((f) => f.kind === 0)!;
  s.bless("shield");
  for (let i = 0; i < 120; i++) s.step(dt, 0, false);
  expect(s.petals).toBe(1);
  const x = s.x;
  s.hazards.push({ x: s.x, y: s.y, element: "Ember", born: s.time, at: s.time, until: s.time + 0.05 });
  for (let i = 0; i < 30; i++) s.step(dt, 0, false);
  expect(s.hp).toBe(5);
  expect(s.x).toBe(x);
  expect(s.ailment.burnTicks).toBe(0);
  expect(s.petals).toBeLessThan(0.1);
  s.immune = 0;
  s.shots.push({ x: s.x + 0.4, y: s.y + 1, vx: -5, vy: 0, wave: false, life: 1 });
  for (let i = 0; i < 30; i++) s.step(dt, 0, false);
  expect(s.hp).toBe(4);
  for (let t = 0; t < aegisTime; t += dt) s.step(dt, 0, false);
  expect(s.petals).toBe(1);
  // Contact.
  s.ground = foe.home;
  s.x = foe.x;
  s.y = s.floor(foe.home);
  s.step(dt, 0, false);
  expect(s.hp).toBe(4);
  expect(s.petals).toBeLessThan(1);
  for (let t = 0; t < aegisTime + 3; t += dt) {
    foe.hp = 0;
    s.step(dt, 0, false);
  }
  expect(s.petals).toBe(1);
  s.ground = null;
  s.y = s.safe.y - 20;
  s.step(dt, 0, false);
  expect(s.hp).toBe(3);
  expect(s.petals).toBe(1);
});

test("wings add exactly one jump to each flight", () => {
  const jumps = (s: Simulation) => {
    let n = 0;
    s.emit = (fx) => void (["jump", "boost", "wing"].includes(fx) && n++);
    for (let i = 0; i < 5; i++) {
      s.press("jump");
      for (let k = 0; k < 14; k++) s.step(dt, 0, true);
    }
    return n;
  };
  const s = new Simulation();
  expect(jumps(s)).toBe(2);
  const winged = new Simulation();
  winged.bless("wings");
  expect(jumps(winged)).toBe(3);
  for (let i = 0; i < 300; i++) winged.step(dt, 0, false);
  expect(jumps(winged)).toBe(3);
});

const solve = (s: Simulation, ...kinds: RiddleKind[]) => {
  for (const r of s.riddles.all) if (kinds.includes(r.kind)) r.recall(true);
};
const fall = (s: Simulation) => {
  s.ground = null;
  s.y -= 40;
  s.step(dt, 0, false);
};
test("boons and their riddles outlast the last heart, while a golden heart is spent", () => {
  const s = new Simulation(3);
  for (const boon of lasting) s.bless(boon);
  s.bless("heart");
  solve(s, "bells", "mirrors", "pods");
  s.infuse("Ember", s.x, s.y);
  s.aegisAt = s.time;
  fall(s);
  expect(s.ward).toBe(false);
  s.hp = 1;
  s.immune = 0;
  fall(s);
  expect(s.kept.boons).toEqual(lasting);
  expect([s.hp, s.petals, s.element, s.save]).toEqual([6, 1, null, 3]);
  // The bells' heart can be won again. What was never solved starts over.
  expect(s.riddles.all.filter((r) => r.solved).map((r) => r.kind).sort()).toEqual(["mirrors", "pods"]);
});

test("a run from a saved shrine starts with what she had won", () => {
  const s = new Simulation(3);
  s.bless("shield");
  s.bless("heartwood");
  solve(s, "mirrors", "pods", "bells");
  // Solved, but its gift is still in the flower.
  for (const r of s.riddles.all) if (r.kind === "stars") r.recall(false);
  const next = new Simulation(4, JSON.parse(JSON.stringify(s.kept)));
  const words: string[] = [];
  next.emit = (fx) => words.push(fx);
  for (let i = 0; i < 60; i++) next.step(dt, 0, false);
  expect(next.kept.boons).toEqual(["shield", "heartwood"]);
  expect([next.hp, next.petals]).toEqual([6, 1]);
  const by = (kind: RiddleKind) => next.riddles.all.find((r) => r.kind === kind)!;
  expect([by("mirrors").taken, by("pods").taken, by("bells").solved]).toEqual([true, true, false]);
  expect([by("stars").solved, by("stars").taken]).toEqual([true, false]);
  expect((by("mirrors") as Mirrors).path).toEqual([0, 1, 2, 3]);
  expect(words).not.toContain("solve");
  expect(new Simulation(4).kept).toEqual({ boons: [], solved: [] });
});

test("a second golden heart mends her instead, and says so", () => {
  const s = new Simulation();
  s.hp = 2;
  const first = s.bless("heart");
  expect([s.ward, s.hp]).toEqual([true, 3]);
  const second = s.bless("heart");
  expect([s.ward, s.hp]).toEqual([true, 5]);
  expect(second).not.toBe(first);
  expect(second).toContain("mends every heart");
  expect(s.bless("heart")).not.toContain("mends");
});
