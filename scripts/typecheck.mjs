// 全サイトのcontent script、popup、単体テスト、E2Eテストを出力なしで型検査する。
import { discoverSiteIds, discoverTestNames, runTsc } from "./project.mjs";

const projects = [
  ...discoverSiteIds().map((siteId) => `tsconfig.content.${siteId}.json`),
  "tsconfig.popup.json",
  ...discoverTestNames().map((name) => `tsconfig.test.${name}.json`),
  "tsconfig.e2e.json",
];
for (const project of projects) {
  runTsc(["-p", project, "--noEmit"]);
}
