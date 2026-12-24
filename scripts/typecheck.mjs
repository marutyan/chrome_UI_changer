// 全サイトのcontent script、popup、単体テスト、E2Eテストを出力なしで型検査する。
import { discoverSiteIds, runTsc } from "./project.mjs";

const projects = [
  ...discoverSiteIds().map((siteId) => `tsconfig.content.${siteId}.json`),
  "tsconfig.popup.json",
  "tsconfig.test.json",
  "tsconfig.e2e.json",
];
for (const project of projects) {
  runTsc(["-p", project, "--noEmit"]);
}
