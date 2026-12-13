import { expect, test } from "@playwright/test";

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

test("starts, jumps, pauses, resumes, and restores a shrine", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Controls" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Begin journey" }).click();
  await expect(page.locator("#hud")).toBeVisible();
  const state = () => page.evaluate(() => window.__GAME_DEBUG__!.getState());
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

test("developer jumps preserve the live journey, saved shrine and regular ability limits", async ({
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
  await expect(picker.getByRole("radio", { name: "All abilities" })).toBeChecked();
  expect(await state()).toEqual(original);
  await picker.getByRole("button", { name: /Trailhead/ }).click();
  expect(await state()).toMatchObject({ testing: true, checkpoint: 0, abilityLevel: 4 });
  await page.keyboard.press("k");
  await expect(page.getByRole("button", { name: "Spirit Cleave" })).toHaveText(/[1-5]/);
  await page.keyboard.press("6");
  expect(await state()).toMatchObject({ testing: true, checkpoint: 5, abilityLevel: 4 });
  await expect(page.locator("#zone")).toHaveText("Emberwood");
  await expect(page.getByRole("button", { name: "Spirit Cleave" })).toHaveText("K");
  await page.getByRole("button", { name: "Test checkpoints" }).click();
  await picker.getByText("Checkpoint abilities").click();
  await page.keyboard.press("2");
  expect(await state()).toMatchObject({ testing: true, checkpoint: 1, abilityLevel: 1 });
  await expect(page.locator("#skills button:visible")).toHaveCount(0);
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
