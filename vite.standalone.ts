import fs from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export function createStandaloneViteConfig(params: {
  entryHtml: "saas.html" | "pos.html" | "admin.html";
  outDir: string;
}) {
  const { entryHtml, outDir } = params;

  return defineConfig({
    plugins: [
      react(),
      tailwindcss(),
      {
        name: `standalone-dev-rewrite-${entryHtml}`,
        configureServer(server) {
          server.middlewares.use((req, _res, next) => {
            if (req.url === "/" || req.url?.startsWith("/?")) {
              const query = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
              req.url = `/${entryHtml}${query}`;
            }
            next();
          });
        },
      },
      {
        name: `standalone-html-index-${entryHtml}`,
        apply: "build",
        closeBundle(error?: Error) {
          if (error) return;
          const resolvedOut = path.resolve(__dirname, outDir);
          const builtHtml = path.join(resolvedOut, entryHtml);
          const targetIndex = path.join(resolvedOut, "index.html");
          if (fs.existsSync(builtHtml)) {
            fs.renameSync(builtHtml, targetIndex);
          }
          const srcAssets = path.resolve(__dirname, "src/assets");
          const distAssets = path.join(resolvedOut, "src/assets");
          if (fs.existsSync(resolvedOut) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "."),
      },
    },
    build: {
      outDir,
      emptyOutDir: true,
      rollupOptions: {
        input: path.resolve(__dirname, entryHtml),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== "true",
      watch: process.env.DISABLE_HMR === "true" ? null : {},
    },
  });
}
