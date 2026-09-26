// ChatGPTのE2Eが共有する操作と測定。fixtureの配信は共通helperのserveFixturePagesを使う。
import { expect, type BrowserContext, type Page } from "@playwright/test";
import type { PopupPage } from "../helpers/popup-page";
import { openFixturePage, readFixtureFile, serveFixturePages } from "../helpers/site-fixtures";

// fixtureを返すURL。会話と新規チャットは同じHTMLで、パスが"/"なら新規チャット画面になる。
export const CHATGPT_URLS = {
  conversation: "https://chatgpt.com/c/fixture-conversation",
  newChat: "https://chatgpt.com/",
  gpts: "https://chatgpt.com/gpts",
  library: "https://chatgpt.com/library",
  login: "https://chatgpt.com/auth/login",
} as const;

// fixtureのHTML。
const CONVERSATION_HTML = readFixtureFile("tests/e2e/chatgpt/fixtures/conversation.html");
const NON_CONVERSATION_HTML = readFixtureFile("tests/e2e/chatgpt/fixtures/non-conversation-pages.html");

// ChatGPTの全fixture URLを配信する。
export async function serveChatGptFixtures(context: BrowserContext): Promise<void> {
  await serveFixturePages(context, {
    [CHATGPT_URLS.conversation]: CONVERSATION_HTML,
    [CHATGPT_URLS.newChat]: CONVERSATION_HTML,
    [CHATGPT_URLS.gpts]: NON_CONVERSATION_HTML,
    [CHATGPT_URLS.library]: NON_CONVERSATION_HTML,
    [CHATGPT_URLS.login]: NON_CONVERSATION_HTML,
  });
}

// 指定したウィンドウ幅（px）でfixtureを開く。高さは寸法に影響しないため固定する。
export async function openChatGpt(context: BrowserContext, url: string, width = 1600): Promise<Page> {
  const page = await openFixturePage(context, url);
  await page.setViewportSize({ width, height: 900 });
  return page;
}

// 画面上の横方向の位置と幅（px）。
export interface HorizontalBox {
  readonly left: number;
  readonly width: number;
  readonly right: number;
}

// 要素の横方向の位置と幅を測る。
export async function measure(page: Page, selector: string): Promise<HorizontalBox> {
  return page.locator(selector).first().evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { left: rect.left, width: rect.width, right: rect.right };
  });
}

// 測った位置と幅が期待値と一致するかを確かめる。LayoutUnitの丸めを許すため0.5px未満の差は同じとみなす。
export function expectBox(actual: HorizontalBox, expected: { left?: number; width?: number; right?: number }, label: string): void {
  for (const key of ["left", "width", "right"] as const) {
    const value = expected[key];
    if (value !== undefined) {
      expect(Math.abs(actual[key] - value), `${label} ${key}: ${actual[key]} should be ${value}`).toBeLessThan(0.5);
    }
  }
}

// html要素のレイアウト属性。付いていなければnull。
export async function layoutMode(page: Page): Promise<string | null> {
  return page.evaluate(() => document.documentElement.getAttribute("data-uic-chatgpt-layout"));
}

// レイアウト属性が期待値になるまで待つ。storageの変更通知とResizeObserverは非同期に届くため。
export async function expectLayoutMode(page: Page, mode: "wide" | "compact" | null): Promise<void> {
  await expect.poll(() => layoutMode(page)).toBe(mode);
}

// DOM全体の文字列。OFF後に元のDOMと属性、class、styleまで一致するかを比べる。
export async function documentSnapshot(page: Page): Promise<string> {
  return page.evaluate(() => document.documentElement.outerHTML);
}

// DOMに残った拡張の印（class、属性、CSS変数の名前）を返す。
export async function extensionTraces(page: Page, selector = "html"): Promise<string[]> {
  return page.locator(selector).first().evaluate((element) => element.outerHTML.match(/[\w-]*uic-chatgpt[\w-]*/g) ?? []);
}

// ページ全体とChatGPTのスクロール領域について、横にはみ出している量（px）を返す。0ならページの横スクロールは出ない。
export async function pageHorizontalOverflow(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() => {
    const overflow = (element: Element | null): number => (element === null ? 0 : element.scrollWidth - element.clientWidth);
    return {
      document: overflow(document.documentElement),
      body: overflow(document.body),
      main: overflow(document.querySelector("main")),
      scrollRoot: overflow(document.querySelector('[data-testid="conversation-scroll-root"]')),
    };
  });
}

// サイドバーを開閉する。ChatGPTと同じく、サイドバーの幅が変わることでmainの幅が変わる。
export async function setSidebarOpen(page: Page, open: boolean): Promise<void> {
  await page.evaluate((isOpen) => {
    document.getElementById("stage-slideover-sidebar")!.style.setProperty("--sidebar-width", isOpen ? "260px" : "0px");
  }, open);
}

// 次の描画まで待つ。MutationObserverからrequestAnimationFrameへ回した再計算が終わったことを保証する。
export async function waitForFrames(page: Page, frames = 2): Promise<void> {
  await page.evaluate(async (count) => {
    for (let index = 0; index < count; index++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  }, frames);
}

// popupのスイッチでChatGPTのON/OFFを切り替え、保存されるまで待つ。
export async function setChatGptEnabled(popup: PopupPage, enabled: boolean): Promise<void> {
  const toggle = popup.siteToggle("chatgpt");
  if (enabled) {
    await toggle.check();
  } else {
    await toggle.uncheck();
  }
  await expect.poll(async () => (await popup.readStoredValues())["layoutEnabled.chatgpt"]).toBe(enabled);
}

// fixtureの<template>の内容を、selectorで選んだ要素の中身と入れ替える。SPA遷移でReactが描き替える動きを再現する。
export async function replaceWithTemplate(page: Page, targetSelector: string, templateId: string, path?: string): Promise<void> {
  await page.evaluate(
    ({ target, template, nextPath }) => {
      if (nextPath !== undefined) {
        history.pushState({}, "", nextPath);
      }
      const content = (document.getElementById(template) as HTMLTemplateElement).content.cloneNode(true);
      document.querySelector(target)!.replaceChildren(content);
    },
    { target: targetSelector, template: templateId, nextPath: path },
  );
}
