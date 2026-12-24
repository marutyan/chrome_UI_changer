// build済みのdist/を前提に、生成JavaScriptの構文確認と単体テストを行う。
// 単体テストは全サイト分をtsconfig.test.jsonで.test-dist/unit.test.jsの1ファイルへまとめ、node:testで実行する。
import { readdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { ROOT, run, runTsc } from "./project.mjs";

const testDist = join(ROOT, ".test-dist");
await rm(testDist, { recursive: true, force: true });
runTsc(["-p", "tsconfig.test.json"]);

const distScripts = readdirSync(join(ROOT, "dist")).filter((fileName) => fileName.endsWith(".js"));
for (const fileName of distScripts) {
  run(process.execPath, ["--check", join(ROOT, "dist", fileName)]);
}

run(process.execPath, ["--test", join(testDist, "unit.test.js")]);
