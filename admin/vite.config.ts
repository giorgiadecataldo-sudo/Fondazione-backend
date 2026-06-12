import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Relative asset URLs so the SAME built dist/ resolves whether served at
  // https://<STAGING_DOMAIN>/<slug>/admin/ (staging) or https://<domain>/admin/
  // (production). Router basename + magic-link redirect are derived at runtime
  // in src/lib/base.ts — together they make cutover a zero-rebuild nginx switch.
  base: "./",
  server: { port: 5173, host: "127.0.0.1" },
  build: { outDir: "dist", sourcemap: true },
});
