// dist/へChromeに読み込める拡張を作る。
// サイトごとにcontent-<id>.jsとcontent-<id>.cssを出し、popupとstatic/の中身をそのまま置く。
import { cp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { discoverSiteIds, ROOT, runTsc } from "./project.mjs";

const dist = join(ROOT, "dist");
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

for (const siteId of discoverSiteIds()) {
  runTsc(["-p", `tsconfig.content.${siteId}.json`]);
  await cp(join(ROOT, "src/sites", siteId, "content.css"), join(dist, `content-${siteId}.css`));
}

runTsc(["-p", "tsconfig.popup.json"]);
await Promise.all([
  cp(join(ROOT, "static"), dist, { recursive: true }),
  cp(join(ROOT, "src/popup/popup.html"), join(dist, "popup.html")),
  cp(join(ROOT, "src/popup/popup.css"), join(dist, "popup.css")),
]);
