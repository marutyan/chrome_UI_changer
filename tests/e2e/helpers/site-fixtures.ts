// 実サイトのURLへローカルのfixture HTMLを返し、実サイトへ通信せずにcontent scriptを注入させるhelper。
import type { BrowserContext, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// URLごとに返すHTML。キーは完全なURL（例: "https://chatgpt.com/c/fixture"）。
export type FixturePages = Readonly<Record<string, string>>;

// context内のhttp(s)通信をすべて横取りし、登録したURLにはfixture HTMLを、それ以外には空の404を返す。
// chrome-extension://の要求は横取りしない。横取りするとpopupのjsとcssが読めなくなる。
export async function serveFixturePages(context: BrowserContext, pages: FixturePages): Promise<void> {
  await context.route(
    (url) => url.protocol === "https:" || url.protocol === "http:",
    async (route) => {
      const html = pages[route.request().url()];
      if (html === undefined) {
        await route.fulfill({ status: 404, contentType: "text/plain", body: "" });
        return;
      }
      await route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: html });
    },
  );
}

// 新しいタブでfixture URLを開く。content scriptはmanifestのmatchesとrun_at: document_idleに従って注入される。
export async function openFixturePage(context: BrowserContext, url: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(url);
  return page;
}

// リポジトリ直下からの相対パスでfixture HTMLを読む。サイトのfixtureはtests/e2e/<id>/fixtures/に置く。
export function readFixtureFile(pathFromRepositoryRoot: string): string {
  return readFileSync(resolve(__dirname, "../../..", pathFromRepositoryRoot), "utf8");
}

// 最小限のHTML。サイトの画面構造を必要としない共通基盤のE2Eで使う。
export function minimalFixtureHtml(title: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body><main></main></body></html>`;
}
