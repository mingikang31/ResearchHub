import path from "node:path";
import { createRequire } from "node:module";
import { defineConfig, normalizePath } from "vite";
import react from "@vitejs/plugin-react";
import { viteStaticCopy } from "vite-plugin-static-copy";

const require = createRequire(import.meta.url);
const pdfjsDistPath = path.dirname(require.resolve("pdfjs-dist/package.json"));
const cMapsDir = normalizePath(path.join(pdfjsDistPath, "cmaps"));
const standardFontsDir = normalizePath(path.join(pdfjsDistPath, "standard_fonts"));

export default defineConfig({
  // Relative asset URLs so the built index.html works when Electron loads it via file://.
  base: "./",
  plugins: [
    react(),
    viteStaticCopy({
      targets: [
        {
          src: `${cMapsDir}/**/*`,
          dest: "cmaps"
        },
        {
          src: `${standardFontsDir}/**/*`,
          dest: "standard_fonts"
        }
      ]
    })
  ],
  server: {
    port: 5173,
    strictPort: true
  },
  build: {
    outDir: "dist"
  }
});
