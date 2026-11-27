import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { createServer as createViteServer } from "vite";
import { createApiApp } from "./server/app";
import { getLocalLanAddresses } from "./server/security";

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const IS_PROD = process.env.NODE_ENV === "production";
const API_ONLY = String(process.env.API_ONLY || "false").toLowerCase() === "true";

async function startServer() {
  const app = createApiApp(PORT);

  if (API_ONLY) {
    app.get("/", (_req, res) => {
      res.json({
        service: "Mart POS Shared Backend API",
        status: "online",
        endpoints: {
          health: "/api/health",
          saas: "/api/saas/*",
          auth: "/api/auth/*",
          store: "/api/products, /api/sales, /api/purchases, /api/returns, /api/vendors, /api/expenses",
        },
      });
    });
  } else if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "mpa",
    });

    const serveHtml = (file: string) => {
      return async (
        req: express.Request,
        res: express.Response,
        next: express.NextFunction
      ) => {
        try {
          const rawHtml = fs.readFileSync(path.resolve(process.cwd(), file), "utf-8");
          const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
          res.status(200).set({ "Content-Type": "text/html" }).end(transformed);
        } catch (e) {
          next(e);
        }
      };
    };

    app.get(["/admin", "/admin/"], serveHtml("admin.html"));
    app.get(["/pos", "/pos/"], serveHtml("pos.html"));
    app.get(["/saas", "/saas/"], serveHtml("saas.html"));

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
    app.get(["/saas", "/saas/*"], (_req, res) => {
      res.sendFile(path.join(distDir, "saas.html"));
    });
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, HOST, () => {
    const lanIps = getLocalLanAddresses();
    console.log(
      `\n[Mart POS ${API_ONLY ? "Shared API Server" : "SaaS Server"}] Listening on http://${HOST}:${PORT}`
    );
    for (const iface of lanIps) {
      console.log(`  Interface (${iface.interfaceName}): http://${iface.address}:${PORT}`);
    }
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
