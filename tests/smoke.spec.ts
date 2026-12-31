import { expect, test, type Page } from "@playwright/test";

test("renders Blender GLB scene in Three.js with zero errors", async ({ page }) => {
  const errors: string[] = [];

  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      errors.push(`console.error: ${msg.text()}`);
    }
  });

  await page.goto("/");
  await page.waitForFunction(() => window.__GAME_DEBUG__?.ready === true, {
    timeout: 15_000,
  });

  const stats = await page.evaluate(() => window.__GAME_DEBUG__?.getSceneStats());
  expect(stats).toBeTruthy();
  expect(stats!.loadedModels).toContain("/assets/models/cast.glb");
  expect(stats!.loadedModels).toContain("/assets/models/forms.glb");
  expect(stats!.meshes).toBeGreaterThan(2);
  expect(stats!.triangles).toBeGreaterThan(50);

  // Verify the WebGL canvas actually drew non-uniform pixels
  const hasVisiblePixels = await page.evaluate(() => {
    const canvas = document.getElementById("game-canvas") as HTMLCanvasElement | null;
    if (!canvas) return false;
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) return false;
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    if (width === 0 || height === 0) return false;

    const pixels = new Uint8Array(4 * 16);
    gl.readPixels(Math.floor(width / 2), Math.floor(height / 2), 4, 4, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return pixels.some((v, idx) => idx % 4 !== 3 && v > 20);
  });

  expect(hasVisiblePixels).toBe(true);
  expect(errors).toEqual([]);
});

// Holding jump sends a scene away.
async function skipScene(page: Page) {
  await expect(page.locator("#skip")).toBeVisible();
  await page.keyboard.down("Space");
  // Software rendering can be slow, and the hold is counted in the game's own time.
  await expect(page.locator("#skip")).toBeHidden({ timeout: 25000 });
  await page.keyboard.up("Space");
}

test("starts, jumps, pauses, resumes, and restores a shrine", async ({ page }) => {
  test.setTimeout(90000);
  await page.goto("/");
  await page.getByRole("button", { name: "Controls" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Begin journey" }).click();
  await expect(page.locator("#hud")).toBeVisible();
  const state = () => page.evaluate(() => window.__GAME_DEBUG__!.getState());
  await skipScene(page);
  await page.keyboard.down("ArrowRight");
  await page.keyboard.down("Space");
  await expect.poll(async () => (await state()).y).toBeGreaterThan(0.1);
  await page.keyboard.up("Space");
  await page.keyboard.up("ArrowRight");
  await page.keyboard.press("Escape");
  expect((await state()).mode).toBe("paused");
  expect((await state()).x).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Resume" }).click();
  await page.keyboard.press("m");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeVisible();
  await page.evaluate(() => localStorage.setItem("friendship-stick-shrine-v1", "4"));
  await page.reload();
  await page.getByRole("button", { name: "Continue" }).click();
  expect((await state()).checkpoint).toBe(4);
  await expect(page.locator("#zone")).toHaveText("Wisteria Hollow");
  await page.keyboard.press("l");
  await expect(page.getByRole("button", { name: "Howl of the Branch" })).toHaveText(/[1-8]/);
});

test("boons come back with the shrine, and damaged or older saves still load", async ({ page }) => {
  test.setTimeout(90000);
  const saved = () => page.evaluate(() => localStorage.getItem("friendship-stick-boons-v1"));
  const load = async (shrine: string, boons: string | null) => {
    await page.evaluate(([shrine, boons]) => {
      localStorage.setItem("friendship-stick-shrine-v1", shrine!);
      if (boons === null) localStorage.removeItem("friendship-stick-boons-v1");
      else localStorage.setItem("friendship-stick-boons-v1", boons);
    }, [shrine, boons]);
    await page.reload();
    await page.getByRole("button", { name: "Continue" }).click();
  };
  const checkpoint = () => page.evaluate(() => window.__GAME_DEBUG__!.getState().checkpoint);
  const boons = page.locator(".boons i");
  const hearts = page.locator("#hearts");
  await page.goto("/");
  const won = JSON.stringify({ boons: ["storm", "heartwood"], solved: ["basin", "pods"] });
  await load("5", won);
  expect(await checkpoint()).toBe(5);
  await expect(boons).toHaveCount(2);
  await expect(hearts).toHaveAttribute("aria-label", "6 of 6 health");
  // A developer test starts bare and leaves the journey's boons alone.
  await page.keyboard.press("2");
  await expect(boons).toHaveCount(0);
  await expect(hearts).toHaveAttribute("aria-label", "5 of 5 health");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Return to journey" }).click();
  await expect(boons).toHaveCount(2);
  expect(await saved()).toBe(won);
  await load("4", '{"boons":["heart","crown",7,"wings"],"solved":"all"}');
  await expect(boons).toHaveCount(1);
  await load("4", "{oops");
  await expect(boons).toHaveCount(0);
  // The boss shrine was the sixth before boons were kept.
  await load("5", null);
  expect(await checkpoint()).toBe(6);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "New journey" }).click();
  expect(await checkpoint()).toBe(0);
  expect(JSON.parse((await saved())!)).toEqual({ boons: [], solved: [] });
});

test("developer jumps preserve the live journey, saved shrine and full moveset", async ({
  page,
}) => {
  test.setTimeout(90000);
  const key = "friendship-stick-shrine-v1";
  await page.addInitScript((key) => localStorage.setItem(key, "1"), key);
  await page.goto("/");
  const state = () => page.evaluate(() => window.__GAME_DEBUG__!.getState());
  await page.getByRole("button", { name: "Continue" }).click();
  await page.keyboard.down("ArrowRight");
  const initial = await state();
  await expect.poll(async () => (await state()).x).toBeGreaterThan(initial.x);
  await page.keyboard.press("t");
  await page.keyboard.up("ArrowRight");
  const original = await state();
  const picker = page.getByRole("dialog", { name: "Test checkpoints" });
  await expect(picker).toBeVisible();
  expect(await state()).toEqual(original);
  await picker.getByRole("button", { name: /Trailhead/ }).click();
  expect(await state()).toMatchObject({ testing: true, checkpoint: 0, abilityLevel: 4 });
  await skipScene(page);
  await page.keyboard.press("k");
  await expect(page.getByRole("button", { name: "Spirit Cleave" })).toHaveText(/[1-5]/);
  await page.keyboard.press("7");
  expect(await state()).toMatchObject({ testing: true, checkpoint: 6, abilityLevel: 4 });
  await expect(page.locator("#zone")).toHaveText("Emberwood");
  await expect(page.getByRole("button", { name: "Spirit Cleave" })).toHaveText("K");
  await page.getByRole("button", { name: "Test checkpoints" }).click();
  await page.keyboard.press("2");
  expect(await state()).toMatchObject({ testing: true, checkpoint: 1, abilityLevel: 4 });
  await expect(page.locator("#skills button:visible")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Return to journey" }).click();
  // The journey resumes in real time, so the girl may have moved a frame's worth.
  const resumed = await state();
  expect(resumed).toMatchObject({ testing: original.testing, checkpoint: original.checkpoint, abilityLevel: original.abilityLevel, hp: original.hp });
  expect(Math.abs(resumed.x - original.x)).toBeLessThan(0.5);
  await page.keyboard.press("Escape");
  const paused = await state();
  expect(paused.mode).toBe("paused");
  await page.keyboard.press("3");
  expect(await state()).toMatchObject({ testing: true, mode: "playing", checkpoint: 2 });
  await page.keyboard.press("t");
  await picker.getByRole("button", { name: "Return to journey" }).click();
  expect(await state()).toEqual(paused);
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe("1");
});

test("the opening is told once, and a developer jump or a new journey is remembered correctly", async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 480, height: 270 });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (msg) => msg.type() === "error" && errors.push(msg.text()));
  const told = () => page.evaluate(() => JSON.parse(localStorage.getItem("friendship-stick-story-v1") ?? "[]") as string[]);
  const load = (key: string, value: string) => page.evaluate(([key, value]) => localStorage.setItem(key, value), [key, value]);
  await page.goto("/");
  await page.getByRole("button", { name: "Begin journey" }).click();
  // Somebody speaks, by name, and a tap moves along.
  await expect(page.locator("#subtitle")).toContainText("Girl", { timeout: 20000 });
  await expect(page.locator("#subtitle")).toContainText("What’ve you got?");
  await page.keyboard.press("e");
  await expect(page.locator("#subtitle")).toContainText("Spirit", { timeout: 15000 });
  await expect(page.locator("#subtitle")).toContainText("Could you get him to stop for a second?");
  // Pausing holds the line where it is.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.locator("#skip")).toBeVisible();
  await skipScene(page);
  await expect.poll(told).toEqual(["fetch"]);
  await page.reload();
  await page.getByRole("button", { name: /Continue|Begin journey/ }).click();
  await expect(page.locator("#hud")).toBeVisible();
  // A jump to the start tells it again, to the tester only.
  await load("friendship-stick-story-v1", '["fetch","cinder"]');
  await load("friendship-stick-shrine-v1", "3");
  await page.reload();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#skip")).toBeHidden();
  const known = await told();
  expect(known).toEqual(expect.arrayContaining(["fetch", "cinder"]));
  await page.keyboard.press("1");
  await skipScene(page);
  expect(await told()).toEqual(known);
  // A damaged record is no worse than an empty one.
  await load("friendship-stick-story-v1", '{"fetch":');
  await page.reload();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#hud")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "New journey" }).click();
  await expect(page.locator("#skip")).toBeVisible();
  expect(await told()).toEqual([]);
  expect(errors).toEqual([]);
});

test("a finished journey changes the title for good", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("friendship-stick-finished-v1", "1"));
  await page.reload();
  await page.waitForFunction(() => window.__GAME_DEBUG__?.ready === true);
  await page.getByRole("button", { name: "Begin journey" }).click();
  await expect(page.locator("#skip")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("friendship-stick-finished-v1"))).toBe("1");
});

test("a glimpse of him behind the shrine gives the camera back where it was", async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 320, height: 180 });
  await page.addInitScript(() => localStorage.setItem("friendship-stick-shrine-v1", "2"));
  await page.goto("/");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.keyboard.down("ArrowRight");
  await expect(page.locator("#skip")).toBeVisible({ timeout: 30000 });
  await page.keyboard.up("ArrowRight");
  // How far back it ever stands, from the scene until play has settled again.
  const furthest = await page.evaluate(() => new Promise<number>((done) => {
    let far = 0, after = 0;
    const watch = () => {
      far = Math.max(far, window.__GAME_DEBUG__!.getCamera()[2]);
      after = document.getElementById("skip")!.hidden ? after + 1 : 0;
      if (after > 40) done(far);
      else requestAnimationFrame(watch);
    };
    watch();
  }));
  expect(furthest).toBeLessThan(26);
});
