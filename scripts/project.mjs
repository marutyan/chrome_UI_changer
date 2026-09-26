// buildとtestのscriptが共有するプロジェクト構成。
// サイトはルートのtsconfig.content.<id>.jsonから、単体テストはtsconfig.test.<name>.jsonから自動で見つけ、
// サイトやテストを足すときにscriptを編集しなくて済むようにする。
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));

const require = createRequire(import.meta.url);
const TSC_PATH = require.resolve("typescript/bin/tsc");

// ルート直下のファイル名から、パターンの1番目のグループを名前順に集める。
function collectNames(pattern) {
  return readdirSync(ROOT)
    .map((fileName) => pattern.exec(fileName)?.[1])
    .filter((name) => name !== undefined)
    .sort();
}

// tsconfig.content.<id>.jsonがあるサイトのidを返す。
export function discoverSiteIds() {
  return collectNames(/^tsconfig\.content\.([a-z0-9-]+)\.json$/);
}

// tsconfig.test.<name>.jsonがある単体テストの名前を返す。各tsconfigは.test-dist/<name>.test.jsへ出力する。
export function discoverTestNames() {
  return collectNames(/^tsconfig\.test\.([a-z0-9-]+)\.json$/);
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
