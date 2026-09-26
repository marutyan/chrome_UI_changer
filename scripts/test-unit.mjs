// build済みのdist/を前提に、生成JavaScriptの構文確認と単体テストを行う。
// 単体テストはtsconfig.test.<name>.jsonごとに.test-dist/<name>.test.jsへまとめ、node:testで全部実行する。
import { existsSync, readdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { discoverTestNames, ROOT, run, runTsc } from "./project.mjs";

const testDist = join(ROOT, ".test-dist");
await rm(testDist, { recursive: true, force: true });

const testFiles = [];
for (const name of discoverTestNames()) {
  runTsc(["-p", `tsconfig.test.${name}.json`]);
  const outFile = join(testDist, `${name}.test.js`);
  if (!existsSync(outFile)) {
    throw new Error(`tsconfig.test.${name}.json must set outFile to .test-dist/${name}.test.js`);
  }
  testFiles.push(outFile);
}

const distScripts = readdirSync(join(ROOT, "dist")).filter((fileName) => fileName.endsWith(".js"));
for (const fileName of distScripts) {
  run(process.execPath, ["--check", join(ROOT, "dist", fileName)]);
}

run(process.execPath, ["--test", ...testFiles]);
