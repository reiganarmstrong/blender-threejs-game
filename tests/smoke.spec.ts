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
  expect(stats!.loadedModels).toContain("/assets/models/starter_beacon.glb");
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
    gl.readPixels(
      Math.floor(width / 2),
      Math.floor(height / 2),
      4,
      4,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      pixels
    );
    return pixels.some((v, idx) => idx % 4 !== 3 && v > 20);
  });

  expect(hasVisiblePixels).toBe(true);
  expect(errors).toEqual([]);
});
