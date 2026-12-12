/// <reference types="vite/client" />
import "./style.css";
import { GameApp, type GameDebugHandle } from "./game/GameApp";

declare global {
  interface Window {
    __GAME_DEBUG__?: GameDebugHandle;
  }
}

const app = new GameApp(document.querySelector("canvas")!);
window.__GAME_DEBUG__ = app.getDebugHandle();
void app.init();
