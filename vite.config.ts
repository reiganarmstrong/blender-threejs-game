import { defineConfig } from "vite";

export default defineConfig({
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    allowedHosts: ["pc", "pc.tail2b6521.ts.net"],
  },
  build: {
    target: "es2022",
    sourcemap: true,
  },
});
