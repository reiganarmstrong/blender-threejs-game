/**
 * Headless visual capture script for Three.js scenes using Playwright.
 * Starts the Vite dev server, waits for the scene to load, captures
 * deterministic multi-angle screenshots to artifacts/screenshots/, and
 * fails if any console or page errors occur.
 */

import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";

const PORT = Number(process.env.CAPTURE_PORT ?? 5174);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const OUT_DIR = path.resolve("artifacts/screenshots");

const VIEWS = [
  { name: "hero" },
  { name: "closeup", position: [1.9, 1.87, 4.95], target: [-0.25, 1.28, 0] },
  { name: "top", position: [0.1, 7.5, 2.4], target: [-0.3, 0.8, 0] },
];

async function waitForServer(url, timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // keep polling
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for dev server at ${url}`);
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  const server = spawn("pnpm", ["exec", "vite", "--port", String(PORT), "--strictPort"], {
    stdio: "pipe",
    env: { ...process.env },
  });

  let serverStderr = "";
  server.stderr.on("data", (chunk) => {
    serverStderr += chunk.toString();
  });

  try {
    await waitForServer(BASE_URL);

    const browser = await chromium.launch({
      headless: true,
      args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
    });

    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      const errors = [];

      page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          errors.push(`console.error: ${msg.text()}`);
        }
      });

      await page.goto(BASE_URL, { waitUntil: "networkidle" });
      await page.waitForFunction(() => window.__GAME_DEBUG__?.ready === true, {
        timeout: 15_000,
      });

      await page.evaluate(() => window.__GAME_DEBUG__?.setTime(0.48));
      await page.screenshot({ path: path.join(OUT_DIR, "title.png") });
      await page.locator("#start").click();
      // Freeze animation time for deterministic captures
      await page.evaluate(() => window.__GAME_DEBUG__?.setTime(1.25));

      const stats = await page.evaluate(() => window.__GAME_DEBUG__?.getSceneStats());
      console.log("Scene stats:", JSON.stringify(stats));

      for (const view of VIEWS) {
        if (view.position) {
          await page
            .locator("#hud, #tools")
            .evaluateAll((nodes) => nodes.forEach((n) => (n.hidden = true)));
          await page.evaluate((pose) => window.__GAME_DEBUG__?.setCamera(pose), view);
        }
        await page.waitForTimeout(100);
        const outPath = path.join(OUT_DIR, `${view.name}.png`);
        await page.screenshot({ path: outPath });
        console.log(`Captured ${outPath}`);
      }

      if (errors.length > 0) {
        throw new Error(`Browser errors detected:\n${errors.join("\n")}`);
      }
    } finally {
      await browser.close();
    }
  } catch (err) {
    if (serverStderr) console.error("Vite stderr:", serverStderr);
    throw err;
  } finally {
    server.kill("SIGTERM");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
