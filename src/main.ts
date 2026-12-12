import "./style.css";
import { createGameApp, type GameDebugHandle } from "./game/GameApp";

declare global {
  interface Window {
    __GAME_DEBUG__?: GameDebugHandle;
  }
}

const canvas = document.getElementById("game-canvas") as HTMLCanvasElement | null;
const statusEl = document.getElementById("hud-status");

if (!canvas) {
  throw new Error("Missing #game-canvas element");
}

const app = createGameApp(canvas);
window.__GAME_DEBUG__ = app.getDebugHandle();

void app.init((message) => {
  if (statusEl) statusEl.textContent = message;
});
