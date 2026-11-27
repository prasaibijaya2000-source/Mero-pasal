import { createStandaloneViteConfig } from "./vite.standalone";

export default createStandaloneViteConfig({
  entryHtml: "pos.html",
  outDir: "dist-apps/pos",
});
