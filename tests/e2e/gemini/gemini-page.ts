// GeminiのE2Eで共有する、fixtureのURL、ページの計測、DOMの記録。共通helper（../helpers/）の上に置くGemini専用の部品。
import type { BrowserContext, Page } from "@playwright/test";
import { expect } from "../helpers/extension-test";
import { PopupPage } from "../helpers/popup-page";
import { openFixturePage, readFixtureFile, serveFixturePages } from "../helpers/site-fixtures";

// fixtureを返すURL。会話IDなどは架空の値。
export const GEMINI_URLS = {
  conversation: "https://gemini.google.com/app/0f1e2d3c4b5a6978",
  settings: "https://gemini.google.com/saved-info",
  gems: "https://gemini.google.com/gems/view",
  signin: "https://gemini.google.com/",
} as const;

// fixtureの画面幅。1920pxの画面ではサイドバー（72px）を除いた会話の列が1848pxになる。
export const WIDE_VIEWPORT = { width: 1920, height: 1000 } as const;

// 全fixtureを登録する。
export async function serveGeminiFixtures(context: BrowserContext): Promise<void> {
  await serveFixturePages(context, {
    [GEMINI_URLS.conversation]: readFixtureFile("tests/e2e/gemini/fixtures/conversation.html"),
    [GEMINI_URLS.settings]: readFixtureFile("tests/e2e/gemini/fixtures/settings.html"),
    [GEMINI_URLS.gems]: readFixtureFile("tests/e2e/gemini/fixtures/gems.html"),
    [GEMINI_URLS.signin]: readFixtureFile("tests/e2e/gemini/fixtures/signin.html"),
  });
}

// fixtureを開き、content scriptが状態問い合わせへ応答するまで待つ。応答すれば設定の読み込みと最初の適用が終わっている。
export async function openGeminiPage(
  context: BrowserContext,
  extensionId: string,
  url: string,
  viewport: { width: number; height: number } = WIDE_VIEWPORT,
): Promise<Page> {
  const page = await openFixturePage(context, url);
  await page.setViewportSize(viewport);
  const probe = await PopupPage.open(context, extensionId);
  await expect
    .poll(async () => (await probe.requestStatusFromAllTabs()).some((response) => response.siteId === "gemini"))
    .toBe(true);
  await probe.page.close();
  await page.bringToFront();
  await waitForFrames(page);
  return page;
}

// ページで数フレーム進める。rAFで間引かれた再計算が終わるのを待つために使う。
export async function waitForFrames(page: Page, frames = 3): Promise<void> {
  await page.evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        const step = (remaining: number): void => {
          if (remaining === 0) {
            resolve();
            return;
          }
          requestAnimationFrame(() => step(remaining - 1));
        };
        step(count);
      }),
    frames,
  );
}

// 要素の左端と幅（px、小数第1位）。
export interface Box {
  left: number;
  right: number;
  width: number;
}

// selectorに一致する最初の要素の矩形を返す。
export async function boxOf(page: Page, selector: string): Promise<Box> {
  return page.evaluate((target) => {
    const element = document.querySelector(target);
    if (element === null) {
      throw new Error(`${target} not found`);
    }
    const rect = element.getBoundingClientRect();
    const round = (value: number): number => Math.round(value * 10) / 10;
    return { left: round(rect.left), right: round(rect.right), width: round(rect.width) };
  }, selector);
}

// html要素の拡張の属性とCSS変数。
export async function readRootState(page: Page): Promise<Record<string, string | null>> {
  return page.evaluate(() => {
    const html = document.documentElement;
    const variable = (name: string): string | null => html.style.getPropertyValue(name) || null;
    return {
      enabled: html.getAttribute("data-uic-gemini-enabled"),
      layout: html.getAttribute("data-uic-gemini-layout"),
      composer: html.getAttribute("data-uic-gemini-composer"),
      gutter: variable("--uic-gemini-gutter"),
      textWidth: variable("--uic-gemini-text-width"),
      canvasWidth: variable("--uic-gemini-canvas-width"),
    };
  });
}

// selectorに一致する要素の役割。
export async function rolesOf(page: Page, selector: string): Promise<string | null> {
  return page.locator(selector).first().getAttribute("data-uic-gemini");
}

// 文書内の全要素の属性（class、style、data属性を含む）を文字列で記録する。OFF後に元のDOMへ戻ったかの比較に使う。
export async function snapshotDom(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll("*")).map((element) => {
      const attributes = Array.from(element.attributes)
        .map((attribute) => `${attribute.name}="${attribute.value}"`)
        .sort();
      return [element.tagName.toLowerCase(), ...attributes].join(" ");
    }),
  );
}

// 拡張が付けた属性またはCSS変数を持つ要素を返す。空なら撤去漏れなし。
export async function findExtensionMarks(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const marks: string[] = [];
    for (const element of Array.from(document.querySelectorAll("*"))) {
      for (const attribute of Array.from(element.attributes)) {
        if (attribute.name.startsWith("data-uic-gemini") || attribute.value.includes("--uic-gemini")) {
          marks.push(`${element.tagName.toLowerCase()} ${attribute.name}`);
        }
      }
    }
    return marks;
  });
}

// ページ全体と会話のスクロール領域に横スクロールが出ていないかを返す。
export async function readHorizontalOverflow(page: Page): Promise<{ page: number; history: number }> {
  return page.evaluate(() => {
    const root = document.scrollingElement ?? document.documentElement;
    const history = document.querySelector(".chat-history-scroll-container");
    return {
      page: root.scrollWidth - root.clientWidth,
      history: history === null ? 0 : history.scrollWidth - history.clientWidth,
    };
  });
}

// html要素と役割の属性の書き換えを数え始める。書き換えが止まらない（振動している）ことの検出に使う。
export async function startCountingLayoutWrites(page: Page): Promise<void> {
  await page.evaluate(() => {
    const target = window as unknown as { layoutWrites: number; layoutObserver?: MutationObserver };
    target.layoutObserver?.disconnect();
    target.layoutWrites = 0;
    target.layoutObserver = new MutationObserver((records) => {
      target.layoutWrites += records.length;
    });
    target.layoutObserver.observe(document.documentElement, {
      attributes: true,
      subtree: true,
      attributeFilter: ["data-uic-gemini", "data-uic-gemini-layout", "data-uic-gemini-composer", "style"],
    });
  });
}

// startCountingLayoutWritesからの書き換え回数。
export async function countLayoutWrites(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { layoutWrites: number }).layoutWrites);
}

// popupのGeminiのスイッチを切り替え、content scriptへ届いたことを状態問い合わせで確かめる。
export async function setGeminiEnabled(popup: PopupPage, enabled: boolean): Promise<void> {
  if (enabled) {
    await popup.siteToggle("gemini").check();
  } else {
    await popup.siteToggle("gemini").uncheck();
  }
  await expect
    .poll(async () => (await popup.requestStatusFromAllTabs()).every((response) => response.enabled === enabled))
    .toBe(true);
}
