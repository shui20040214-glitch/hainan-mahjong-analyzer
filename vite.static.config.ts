import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const localPath = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// An independent static build; the existing Sites/Worker build stays available.
export default defineConfig({
  root: localPath("./standalone/"),
  publicDir: localPath("./public/"),
  plugins: [react()],
  css: { postcss: localPath("./") },
  worker: { format: "es" },
  build: {
    outDir: localPath("./dist-static/"),
    emptyOutDir: true,
  },
});
