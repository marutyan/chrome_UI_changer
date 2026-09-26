// build済みのdist/を読み込んだChromiumでE2Eを動かすためのPlaywright fixture。
// specはこのファイルのtestとexpectを使う。contextとpageは拡張を読み込んだpersistent contextのものになる。
import { test as base, chromium, expect, type BrowserContext } from "@playwright/test";
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";

// 読み込む拡張のフォルダ。IDの計算にはsymlinkを解決した絶対パスが必要になる。
export const EXTENSION_DIR = realpathSync(resolve(__dirname, "../../../dist"));

// 展開済み拡張のIDをフォルダの絶対パスから計算する。
// Chromeはmanifestにkeyがない展開済み拡張のIDを、パスのSHA-256の先頭32桁の16進数を"a"から"p"へ置き換えて作る。
// service workerを持たない拡張ではPlaywrightからIDを読めないため、この方法を使う。
export function extensionIdFromPath(extensionDir: string): string {
  const hex = createHash("sha256").update(extensionDir).digest("hex").slice(0, 32);
  return [...hex].map((digit) => String.fromCharCode("a".charCodeAt(0) + parseInt(digit, 16))).join("");
}

// specへ渡すfixture。contextはPlaywright標準のものを拡張入りへ置き換える。
interface ExtensionFixtures {
  context: BrowserContext;
  extensionId: string;
}

export const test = base.extend<ExtensionFixtures>({
  // 拡張はpersistent contextでしか読み込めない。headlessで拡張を動かすにはheadless shellではなくchannel "chromium"が必要になる。
  context: async ({ headless }, use) => {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      headless,
      args: [`--disable-extensions-except=${EXTENSION_DIR}`, `--load-extension=${EXTENSION_DIR}`],
    });
    await use(context);
    await context.close();
  },
  extensionId: async ({}, use) => {
    await use(extensionIdFromPath(EXTENSION_DIR));
  },
});

export { expect };
