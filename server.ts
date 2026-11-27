import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { createServer as createViteServer } from "vite";
import { createApiApp } from "./server/app";
import { ensureDatabaseSeeded } from "./server/db";
import { getLocalLanAddresses } from "./server/security";

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const IS_PROD = process.env.NODE_ENV === "production";

async function startServer() {
  await ensureDatabaseSeeded();
  const app = createApiApp(PORT);

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "mpa",
    });

    // Clean route mapping for separate web apps: /admin -> admin.html, /pos -> pos.html
    app.get(["/admin", "/admin/"], async (req, res, next) => {
      try {
        const rawHtml = fs.readFileSync(
          path.resolve(process.cwd(), "admin.html"),
          "utf-8"
        );
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ "Content-Type": "text/html" }).end(transformed);
      } catch (e) {
        next(e);
      }
    });

    app.get(["/pos", "/pos/"], async (req, res, next) => {
      try {
        const rawHtml = fs.readFileSync(
          path.resolve(process.cwd(), "pos.html"),
          "utf-8"
        );
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ "Content-Type": "text/html" }).end(transformed);
      } catch (e) {
        next(e);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get(["/admin", "/admin/*"], (_req, res) => {
      res.sendFile(path.join(distDir, "admin.html"));
    });
    app.get(["/pos", "/pos/*"], (_req, res) => {
      res.sendFile(path.join(distDir, "pos.html"));
    });
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, HOST, () => {
    const lanIps = getLocalLanAddresses();
    console.log(`\n[Shree Ganesh Mart LAN Server] Listening on http://${HOST}:${PORT}`);
    for (const iface of lanIps) {
      console.log(`  LAN (${iface.interfaceName}): http://${iface.address}:${PORT}`);
    }
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
