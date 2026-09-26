// XのE2Eが共有する操作と実測。fixture（fixtures/x-app.html）をx.comとtwitter.comのURLで返し、
// 拡張の設定をpopupページ経由で切り替え、ページ内の寸法や拡張の痕跡を読む。
import type { BrowserContext, Page } from "@playwright/test";
import { expect } from "../helpers/extension-test";
import { PopupPage } from "../helpers/popup-page";
import { openFixturePage, readFixtureFile, serveFixturePages } from "../helpers/site-fixtures";

// Xのcontent scriptが注入される2つのorigin。
export const X_ORIGINS = ["https://x.com", "https://twitter.com"] as const;

// fixtureを返すパス。fixture自身のscriptがパスから画面の種類を決める。
export const X_PATHS = {
  home: "/home",
  homeManualRender: "/home?render=manual",
  // 主カラムとサイドバーがmain直下にある（包み要素がない）構造。
  homeFlat: "/home?layout=flat",
  login: "/i/flow/login",
  messages: "/messages",
  settings: "/settings/account",
  compose: "/compose/post",
  profile: "/fixture_user0",
  status: "/fixture_user0/status/1",
  photo: "/fixture_user0/status/1/photo/1",
  article: "/fixture_user0/article/1",
  search: "/search?q=fixture&src=typed_query",
} as const;

// 保存キー。共通基盤の保存形式をテスト側でも固定値として確かめる。
const X_SETTING_KEY = "layoutEnabled.x";

// 両originの全パスへfixture HTMLを返す。
export async function serveXFixture(context: BrowserContext): Promise<void> {
  const html = readFixtureFile("tests/e2e/x/fixtures/x-app.html");
  const pages: Record<string, string> = {};
  for (const origin of X_ORIGINS) {
    for (const path of Object.values(X_PATHS)) {
      pages[`${origin}${path}`] = html;
    }
  }
  await serveFixturePages(context, pages);
}

// 拡張の設定を操作するためのpopupページ。現在タブの表示は使わず、storageの書き込みと全タブへの状態問い合わせに使う。
export async function openController(context: BrowserContext, extensionId: string): Promise<PopupPage> {
  return PopupPage.open(context, extensionId);
}

// Xの設定をstorageへ直接書く。content scriptはchrome.storage.onChangedで再読込なしに切り替わる。
export async function setXEnabled(controller: PopupPage, enabled: boolean): Promise<void> {
  await controller.page.evaluate(
    ([key, value]) => chrome.storage.local.set({ [key]: value }),
    [X_SETTING_KEY, enabled] as const,
  );
}

// fixtureを開き、Xのcontent scriptが状態問い合わせへ応答するまで待つ（=設定の読み込みが終わった）。
export async function openX(
  context: BrowserContext,
  controller: PopupPage,
  url: string,
  viewport: { width: number; height?: number } = { width: 1920 },
): Promise<Page> {
  const page = await openFixturePage(context, url);
  await page.setViewportSize({ width: viewport.width, height: viewport.height ?? 1000 });
  await page.bringToFront();
  await expect
    .poll(async () => (await controller.requestStatusFromAllTabs()).filter((response) => response.siteId === "x").length)
    .toBe(1);
  await settle(page);
  return page;
}

// 2フレーム待ち、fixtureの仮想リストの積み直し（ResizeObserver）まで終わらせる。
export async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 50)));
      }),
  );
}

// 表示モード（html属性）。OFFや対象画面がないときはnull。
export async function layoutMode(page: Page): Promise<string | null> {
  return page.evaluate(() => document.documentElement.getAttribute("data-uic-x-layout"));
}

export async function expectLayoutMode(page: Page, mode: "wide" | "compact"): Promise<void> {
  await expect(page.locator("html")).toHaveAttribute("data-uic-x-enabled", "true");
  await expect(page.locator("html")).toHaveAttribute("data-uic-x-layout", mode);
}

// ページ全体を走査し、拡張が付けるclass（uic-x-）とhtml属性（data-uic-x-）を集める。空なら何も残っていない。
export async function extensionMarks(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const marks: string[] = [];
    for (const element of [document.documentElement, ...document.documentElement.querySelectorAll("*")]) {
      for (const attribute of element.getAttributeNames()) {
        if (attribute.startsWith("data-uic-x-")) {
          marks.push(`${element.tagName}[${attribute}]`);
        }
      }
      for (const token of element.classList) {
        if (token.startsWith("uic-x-")) {
          marks.push(`${element.tagName}.${token}`);
        }
      }
    }
    return marks;
  });
}

// DOM全体の文字列。OFFへ戻したときに元のDOM（属性、class、styleを含む）と一致するかを比べる。
export async function domSnapshot(page: Page): Promise<string> {
  await settle(page);
  return page.evaluate(() => document.documentElement.outerHTML);
}

// 画面上の矩形（px）。
export interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

// selectorごとに最初の要素の矩形を読む。見つからない、または表示されていなければnull。
export async function boxes<Name extends string>(
  page: Page,
  selectors: Readonly<Record<Name, string>>,
): Promise<Record<Name, Box | null>> {
  return page.evaluate((entries) => {
    const result: Record<string, Box | null> = {};
    for (const [name, selector] of Object.entries(entries)) {
      const element = document.querySelector(selector);
      const rect = element?.getBoundingClientRect();
      result[name] =
        rect === undefined || rect.width === 0
          ? null
          : { left: rect.left, right: rect.right, top: rect.top, width: rect.width, height: rect.height };
    }
    return result;
  }, selectors as Record<string, string>) as Promise<Record<Name, Box | null>>;
}

// Xのレイアウトの主要な列。
export const COLUMN_SELECTORS = {
  header: 'header[role="banner"]',
  navFixed: '[data-fixture="nav-fixed"]',
  main: 'main[role="main"]',
  primary: '[data-testid="primaryColumn"]',
  sidebar: '[data-testid="sidebarColumn"]',
} as const;

// ツイート内部の要素。Xが寸法を決める要素で、拡張は上書きしてはならない。
export const TWEET_INTERNAL_SELECTORS = [
  '[data-fixture="media-photo-box"]',
  '[data-testid="tweetPhoto"]',
  '[data-testid^="UserAvatar-Container"]',
  '[data-fixture="thread-line"]',
  '[data-testid="videoPlayer"]',
  '[data-testid="card.wrapper"]',
  '[data-testid="card.layoutLarge.media"]',
  '[data-fixture="quote"]',
] as const;

// 主カラム内のツイート内部の要素の寸法を、selectorと出現順で名前を付けて読む。
export async function tweetInternalSizes(page: Page): Promise<Record<string, { width: number; height: number }>> {
  return page.evaluate((selectors) => {
    const sizes: Record<string, { width: number; height: number }> = {};
    const primary = document.querySelector('[data-testid="primaryColumn"]');
    for (const selector of selectors) {
      primary?.querySelectorAll(selector).forEach((element, index) => {
        const rect = element.getBoundingClientRect();
        sizes[`${selector}#${index}`] = { width: rect.width, height: rect.height };
      });
    }
    return sizes;
  }, TWEET_INTERNAL_SELECTORS as readonly string[]);
}

// 横スクロールが出ていないか（ページ全体の幅がビューポートに収まっているか）。
export async function hasHorizontalScroll(page: Page): Promise<boolean> {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth > document.documentElement.clientWidth ||
      document.body.scrollWidth > document.documentElement.clientWidth,
  );
}

// fixtureの操作（SPA遷移、セル追加など）を呼ぶ。
export async function fixtureCall(page: Page, method: string, ...args: unknown[]): Promise<void> {
  await page.evaluate(
    ([name, values]) => {
      const app = (window as unknown as { fixtureApp: Record<string, (...params: unknown[]) => void> }).fixtureApp;
      app[name]!(...values);
    },
    [method, args] as const,
  );
}

// ページのconsoleとscriptの例外のうち、拡張が出したものを集める。
export function collectExtensionErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("[UI Changer]")) {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}
