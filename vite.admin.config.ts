import { createStandaloneViteConfig } from "./vite.standalone";

export default createStandaloneViteConfig({
  entryHtml: "admin.html",
  outDir: "dist-apps/admin",
});
