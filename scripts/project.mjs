// buildとtestのscriptが共有するプロジェクト構成。
// サイトはルートのtsconfig.content.<id>.jsonから自動で見つけ、サイトを足すときにscriptを編集しなくて済むようにする。
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));

const require = createRequire(import.meta.url);
const TSC_PATH = require.resolve("typescript/bin/tsc");

// tsconfig.content.<id>.jsonがあるサイトのidを名前順に返す。buildと型検査が対象のサイトを決めるために使う。
export function discoverSiteIds() {
  return readdirSync(ROOT)
    .map((fileName) => /^tsconfig\.content\.([a-z0-9-]+)\.json$/.exec(fileName)?.[1])
    .filter((siteId) => siteId !== undefined)
    .sort();
}

// コマンドを実行し、失敗したら終了コードを付けて例外にする。
export function run(command, args) {
  const result = spawnSync(command, args, { cwd: ROOT, stdio: "inherit" });
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status ?? result.signal}): ${command} ${args.join(" ")}`);
  }
}

// プロジェクトに入っているTypeScriptのtscを実行する。
export function runTsc(args) {
  run(process.execPath, [TSC_PATH, ...args]);
}
