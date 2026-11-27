import { createStandaloneViteConfig } from "./vite.standalone";

export default createStandaloneViteConfig({
  entryHtml: "saas.html",
  outDir: "dist-apps/saas",
});
