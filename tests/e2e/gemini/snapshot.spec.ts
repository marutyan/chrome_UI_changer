// 実際のgemini.google.comから保存したDOMのスナップショットで、GeminiのレイアウトをE2Eで確かめる手元専用のテスト。
// スナップショットは個人の会話から作るためリポジトリに入れない。環境変数UIC_SNAPSHOT_DIRに置き場所を渡したときだけ動き、なければskipする。
// 例: UIC_SNAPSHOT_DIR=/path/to/snapshots npx playwright test tests/e2e/gemini/snapshot.spec.ts
// 期待値は設計文書（docs/sites/gemini.md）のレイアウトモデルをこのファイルで書き直した式から求め、実装の定数は使わない。
import type { Page, TestInfo } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "../helpers/extension-test";
import { PopupPage } from "../helpers/popup-page";
import { serveFixturePages } from "../helpers/site-fixtures";
import { findExtensionMarks, openGeminiPage, readRootState, setGeminiEnabled, snapshotDom, waitForFrames } from "./gemini-page";

// Playwrightはnodeで動くため環境変数を読める。@types/nodeを追加しないため、使う部分だけを宣言する。
declare const process: { readonly env: Readonly<Record<string, string | undefined>> };

// スナップショットの置き場所。未設定なら全テストをskipする。
const SNAPSHOT_DIR = process.env["UIC_SNAPSHOT_DIR"];

// 読み込むスナップショットのファイル名。会話はコード・表を含む会話画面、新規チャットは/appの画面。
const SNAPSHOT_FILES = {
  conversation: "uic-snap-gemini-conversation-mixed.html",
  newChat: "uic-snap-gemini-newchat.html",
} as const;

// スナップショットを返すURL。会話IDは架空の値。サイドバーを閉じた状態は同じ会話を別のURLで返す。
const SNAPSHOT_URLS = {
  conversation: "https://gemini.google.com/app/0123456789abcdef",
  conversationSidebarClosed: "https://gemini.google.com/app/0123456789abcdef?uic-sidebar=closed",
  newChat: "https://gemini.google.com/app",
} as const;

// 2026年9月のGeminiのサイドバーの幅（開いた状態288px、閉じた状態52px）。補いのCSSで使う。
// 会話のスナップショットはサイドバーを開いた状態で撮っているため、閉じた状態は開いた幅の変数を52pxにして再現する。
const SIDEBAR_OPEN_PX = 288;
const SIDEBAR_CLOSED_PX = 52;

test.skip(SNAPSHOT_DIR === undefined, "UIC_SNAPSHOT_DIR が未設定のため、実DOMのスナップショットを使うテストを実行しない");

// スナップショットのHTMLを読む。ファイルがなければnull。
function readSnapshot(fileName: string): string | null {
  try {
    return readFileSync(resolve(SNAPSHOT_DIR ?? "", fileName), "utf8");
  } catch {
    return null;
  }
}

// 撮影時に拡張がONだったときの目印（data-uic-*属性とhtml要素のCSS変数）を外し、拡張を入れる前のDOMへ戻す。
// Geminiが付けたstyle属性は変えないよう、CSS変数はhtml要素の開始タグの中だけで外す。
function stripExtensionMarks(html: string): string {
  const withoutAttributes = html.replace(/\sdata-uic-[a-z-]+="[^"]*"/g, "");
  return withoutAttributes.replace(/<html\b[^>]*>/, (tag) =>
    tag.replace(/--uic-[a-z-]+:\s*[^;"]*;?\s*/g, "").replace(/\sstyle="\s*"/, ""),
  );
}

// スナップショットがAngularのカプセル化属性（_nghost-、_ngcontent-）を保っていればtrue。
// 保っていなければ、Geminiの部品に閉じたCSS（custom elementのdisplayやサイドバーの横並びなど）が効かない。
function hasAngularEncapsulation(html: string): boolean {
  return /\s_ng(content|host)-/.test(html.slice(html.indexOf("<body")));
}

// カプセル化属性のないスナップショットへ補うCSS。会話の列の幅を測れるよう、部品の箱、サイドバーの横並びと幅、
// 入力欄の包含ブロック（実際のinput-containerはposition: relative）だけを戻す。
// Geminiのstyle sheetの写しではなく、幅の経路にある部品をblockにする最小限の指定。:where()で詳細度を0にし、Gemini自身の規則を優先する。
// openSidebarWidthPxは、サイドバーの開いた幅の変数へ入れる値。
function layoutShim(openSidebarWidthPx: number): string {
  return `<style id="uic-snapshot-shim">
:where(chat-app, bard-sidenav-container, bard-sidenav, bard-sidenav-content, chat-window, chat-window-content, infinite-scroller,
  user-query, user-query-content, model-response, response-container, model-response-content, structured-content-container,
  message-content, code-block, table-block, input-container, input-area-v2, rich-textarea, hallucination-disclaimer) { display: block; }
bard-sidenav-container { display: flex; }
bard-sidenav { flex: none; overflow: hidden; --bard-sidenav-open-width: ${openSidebarWidthPx}px; --bard-sidenav-closed-width: ${SIDEBAR_CLOSED_PX}px; }
bard-sidenav-content { flex: 1 1 0; min-width: 0; }
input-container { position: relative; }
</style>`;
}

// 配信するHTMLを作る。カプセル化属性がないときだけ補いのCSSをheadの末尾へ入れる。
function prepareSnapshot(html: string, openSidebarWidthPx: number): { html: string; shimmed: boolean } {
  const stripped = stripExtensionMarks(html);
  if (hasAngularEncapsulation(stripped)) {
    return { html: stripped, shimmed: false };
  }
  return { html: stripped.replace("</head>", `${layoutShim(openSidebarWidthPx)}</head>`), shimmed: true };
}

const conversationSource = SNAPSHOT_DIR === undefined ? null : readSnapshot(SNAPSHOT_FILES.conversation);
const newChatSource = SNAPSHOT_DIR === undefined ? null : readSnapshot(SNAPSHOT_FILES.newChat);
const conversationSnapshot = conversationSource === null ? null : prepareSnapshot(conversationSource, SIDEBAR_OPEN_PX);
const conversationClosedSnapshot =
  conversationSource === null ? null : prepareSnapshot(conversationSource, SIDEBAR_CLOSED_PX);
const newChatSnapshot = newChatSource === null ? null : prepareSnapshot(newChatSource, SIDEBAR_OPEN_PX);

test.beforeEach(async ({ context }) => {
  const pages: Record<string, string> = {};
  if (conversationSnapshot !== null && conversationClosedSnapshot !== null) {
    pages[SNAPSHOT_URLS.conversation] = conversationSnapshot.html;
    pages[SNAPSHOT_URLS.conversationSidebarClosed] = conversationClosedSnapshot.html;
  }
  if (newChatSnapshot !== null) {
    pages[SNAPSHOT_URLS.newChat] = newChatSnapshot.html;
  }
  await serveFixturePages(context, pages);
});

// 設計文書のレイアウトモデル。列幅Wから余白・キャンバス・本文幅（px、小数第2位）を求める。
interface DesignMetrics {
  compact: boolean;
  gutter: number;
  canvas: number;
  text: number;
}

// 余白=clamp(16, 2.5%W, 48)、キャンバス=min(W-2×余白, 1680)、本文=min(キャンバス, clamp(1200, 80%W, 1400))、W<960でcompact。
function designFor(columnWidth: number): DesignMetrics {
  const round = (value: number): number => Math.round(value * 100) / 100;
  const clamp = (value: number, low: number, high: number): number => Math.min(Math.max(value, low), high);
  const gutter = round(clamp(columnWidth * 0.025, 16, 48));
  const canvas = round(Math.min(columnWidth - 2 * gutter, 1680));
  const text = round(Math.min(canvas, clamp(columnWidth * 0.8, 1200, 1400)));
  return { compact: columnWidth < 960, gutter, canvas, text };
}

// 矩形（viewport基準、小数第1位）。
interface Rect {
  left: number;
  right: number;
  width: number;
}

// 本文の親の直下の子1つ分。roleは拡張が付けた役割（text-block / wide-block）。OFFではnull。
interface ContentChild {
  tag: string;
  role: string | null;
  rect: Rect;
}

// 1つの画面の実測値。要素がなければnull。
interface LayoutMeasure {
  columnWidth: number;
  column: Rect;
  modelResponse: Rect | null;
  contentRoot: Rect | null;
  children: ContentChild[];
  userQuery: Rect | null;
  userBubble: Rect | null;
  composer: Rect | null;
  chatHistory: Rect | null;
  overflow: { page: number; column: number; history: number };
}

// 会話の列、応答、本文の各ブロック、Userの吹き出し、入力欄、横スクロールを実測する。
// 要素はGeminiのselectorで探し、ONとOFFで同じ要素を比べられるようにする。
async function measureLayout(page: Page): Promise<LayoutMeasure> {
  return page.evaluate(() => {
    const round = (value: number): number => Math.round(value * 10) / 10;
    const rectOf = (element: Element | null): Rect | null => {
      if (element === null) return null;
      const rect = element.getBoundingClientRect();
      return { left: round(rect.left), right: round(rect.right), width: round(rect.width) };
    };
    const overflowOf = (element: Element | null): number =>
      element === null ? 0 : element.scrollWidth - element.clientWidth;
    const column = document.querySelector("chat-window") as HTMLElement;
    const markdown = document.querySelector("model-response .markdown");
    const root = document.scrollingElement ?? document.documentElement;
    return {
      columnWidth: column.clientWidth,
      column: rectOf(column) as Rect,
      modelResponse: rectOf(document.querySelector("model-response")),
      contentRoot: rectOf(markdown),
      children: Array.from(markdown?.children ?? []).map((child) => ({
        tag: child.tagName.toLowerCase(),
        role: child.getAttribute("data-uic-gemini"),
        rect: rectOf(child) as Rect,
      })),
      userQuery: rectOf(document.querySelector("user-query")),
      userBubble: rectOf(document.querySelector(".user-query-bubble-with-background")),
      composer: rectOf(document.querySelector(".input-area-container")),
      chatHistory: rectOf(document.querySelector("#chat-history")),
      overflow: {
        page: root.scrollWidth - root.clientWidth,
        column: overflowOf(column),
        history: overflowOf(document.querySelector("#chat-history")),
      },
    };
  });
}

// 拡張をOFFにした状態でスナップショットを開き、拡張が何もしていないDOMと実測値を記録する。
async function openWithLayoutOff(
  context: Parameters<typeof PopupPage.open>[0],
  extensionId: string,
  url: string,
  viewport: { width: number; height: number },
): Promise<{ page: Page; popup: PopupPage; dom: string[]; measure: LayoutMeasure }> {
  const popup = await PopupPage.open(context, extensionId);
  await popup.siteToggle("gemini").uncheck();
  const page = await openGeminiPage(context, extensionId, url, viewport);
  expect(await findExtensionMarks(page)).toEqual([]);
  return { page, popup, dom: await snapshotDom(page), measure: await measureLayout(page) };
}

// popupからON/OFFを切り替え、ページの再計算が終わるまで待つ。
async function switchLayout(popup: PopupPage, page: Page, enabled: boolean): Promise<void> {
  await setGeminiEnabled(popup, enabled);
  await page.bringToFront();
  await waitForFrames(page);
}

// 全ページのスクリーンショットをテストの出力先へ保存し、報告に添付する。
// 既定のcaret: "hide"は入力欄へstyle属性を書き残し、OFF後のDOMの比較を崩すため、caretには触れさせない。
async function saveScreenshot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const path = testInfo.outputPath(name);
  await page.screenshot({ path, fullPage: true, caret: "initial" });
  await testInfo.attach(name, { path, contentType: "image/png" });
}

// wideのときの実測値が設計どおりかを確かめる。許容誤差はサブピクセルの丸め分（0.5px）。
// shimmedは補いのCSSを使ったか。補いのCSSではGeminiの吹き出しの規則が効かず、OFFの吹き出しは行の幅いっぱいになるため、標準の幅との比較を省く。
function expectDesignedLayout(
  measure: LayoutMeasure,
  design: DesignMetrics,
  baseline: LayoutMeasure,
  shimmed: boolean,
): void {
  const frame = measure.modelResponse as Rect;
  const contentRoot = measure.contentRoot as Rect;
  // 会話キャンバス: 列の中央に幅C。
  expect(frame.width).toBeCloseTo(design.canvas, 0);
  expect(frame.left - measure.column.left).toBeCloseTo((measure.columnWidth - design.canvas) / 2, 0);
  // 本文の親はキャンバスの左端から、キャンバス以下の幅。
  expect(contentRoot.left).toBeCloseTo(frame.left, 0);
  expect(contentRoot.width).toBeLessThanOrEqual(design.canvas + 0.5);

  expect(measure.children.length).toBeGreaterThan(0);
  const textBlocks = measure.children.filter((child) => child.role === "text-block");
  const wideBlocks = measure.children.filter((child) => child.role === "wide-block");
  // 本文の親の直下の子は、すべてtextかwideのどちらかになる。
  expect(textBlocks.length + wideBlocks.length).toBe(measure.children.length);
  for (const block of textBlocks) {
    expect(block.rect.width, `text ${block.tag}`).toBeCloseTo(Math.min(contentRoot.width, design.text), 0);
    expect(block.rect.left, `text ${block.tag}`).toBeCloseTo(contentRoot.left, 0);
  }
  for (const block of wideBlocks) {
    expect(block.rect.width, `wide ${block.tag}`).toBeCloseTo(contentRoot.width, 0);
    expect(block.rect.left, `wide ${block.tag}`).toBeCloseTo(contentRoot.left, 0);
  }

  // 入力欄は最後の本文ブロックと左端・幅がそろう。
  const lastText = textBlocks[textBlocks.length - 1]?.rect as Rect;
  const composer = measure.composer as Rect;
  expect(composer.left).toBeCloseTo(lastText.left, 0);
  expect(composer.width).toBeCloseTo(lastText.width, 0);

  // Userの吹き出しは標準の幅のまま、キャンバスの右端へ寄る。
  const userQuery = measure.userQuery as Rect;
  const bubble = measure.userBubble as Rect;
  expect(userQuery.width).toBeCloseTo(design.canvas, 0);
  expect(bubble.right).toBeCloseTo(userQuery.right, 0);
  expect(bubble.width).toBeLessThan(userQuery.width);
  if (!shimmed) {
    expect(bubble.width).toBeCloseTo((baseline.userBubble as Rect).width, 0);
  }
}

// 報告用に、実測値の要点を1行のJSONで出力する。
function logMeasure(label: string, measure: LayoutMeasure, rootState: Record<string, string | null>): void {
  const texts = measure.children.filter((child) => child.role === "text-block").map((child) => child.rect);
  const wides = measure.children
    .filter((child) => child.role === "wide-block")
    .map((child) => ({ tag: child.tag, ...child.rect }));
  console.log(
    `[gemini snapshot] ${label} ${JSON.stringify({
      columnWidth: measure.columnWidth,
      layout: rootState["layout"],
      composerState: rootState["composer"],
      vars: { gutter: rootState["gutter"], text: rootState["textWidth"], canvas: rootState["canvasWidth"] },
      modelResponse: measure.modelResponse,
      contentRoot: measure.contentRoot,
      firstText: texts[0] ?? null,
      wideBlocks: wides,
      composer: measure.composer,
      userQuery: measure.userQuery,
      userBubble: measure.userBubble,
      overflow: measure.overflow,
    })}`,
  );
}

// 会話画面を測る幅。サイドバーは撮影時と同じく開いた状態（288px）。1100pxと900pxでは列が960px未満になりcompactになる。
for (const width of [1456, 1920, 2560, 1100, 900]) {
  test(`real DOM snapshot: the conversation follows the layout design at ${width}px`, async ({ context, extensionId }, testInfo) => {
    test.skip(conversationSnapshot === null, `${SNAPSHOT_FILES.conversation} がない`);
    const viewport = { width, height: 900 };
    const off = await openWithLayoutOff(context, extensionId, SNAPSHOT_URLS.conversation, viewport);
    if (conversationSnapshot?.shimmed === true) {
      // 補いのCSSでは会話の列=画面幅-サイドバー288px。
      expect(off.measure.columnWidth).toBe(width - SIDEBAR_OPEN_PX);
    }
    const design = designFor(off.measure.columnWidth);
    if (width === 1920) await saveScreenshot(off.page, testInfo, "gemini-snapshot-1920-off.png");

    await switchLayout(off.popup, off.page, true);
    const on = await measureLayout(off.page);
    const rootState = await readRootState(off.page);
    logMeasure(`${width}px sidebar-open`, on, rootState);
    if (width === 1920) await saveScreenshot(off.page, testInfo, "gemini-snapshot-1920-on.png");

    if (design.compact) {
      // compact: 幅の上書きをせず、Geminiの標準表示のまま（横スクロールの有無もOFFと同じ）にする。
      expect(rootState).toMatchObject({ enabled: "true", layout: "compact", composer: null });
      expect(on.children.map((child) => child.rect)).toEqual(off.measure.children.map((child) => child.rect));
      expect(on.composer).toEqual(off.measure.composer);
      expect(on.userBubble).toEqual(off.measure.userBubble);
      expect(on.overflow).toEqual(off.measure.overflow);
    } else {
      expect(on.overflow).toEqual({ page: 0, column: 0, history: 0 });
      expect(rootState).toEqual({
        enabled: "true",
        layout: "wide",
        composer: "aligned",
        gutter: `${design.gutter}px`,
        textWidth: `${design.text}px`,
        canvasWidth: `${design.canvas}px`,
      });
      expectDesignedLayout(on, design, off.measure, conversationSnapshot?.shimmed === true);
    }

    // OFFで拡張を入れる前のDOMと表示へ完全に戻る。
    await switchLayout(off.popup, off.page, false);
    expect(await findExtensionMarks(off.page)).toEqual([]);
    expect(await snapshotDom(off.page)).toEqual(off.dom);
    expect(await measureLayout(off.page)).toEqual(off.measure);
  });
}

test("real DOM snapshot: with the sidebar closed, a 1100px window is wide", async ({ context, extensionId }) => {
  test.skip(conversationClosedSnapshot === null, `${SNAPSHOT_FILES.conversation} がない`);
  const off = await openWithLayoutOff(context, extensionId, SNAPSHOT_URLS.conversationSidebarClosed, {
    width: 1100,
    height: 900,
  });
  if (conversationClosedSnapshot?.shimmed === true) {
    expect(off.measure.columnWidth).toBe(1100 - SIDEBAR_CLOSED_PX);
  }
  const design = designFor(off.measure.columnWidth);
  expect(design.compact).toBe(false);

  await switchLayout(off.popup, off.page, true);
  const on = await measureLayout(off.page);
  const rootState = await readRootState(off.page);
  logMeasure("1100px sidebar-closed", on, rootState);
  expect(rootState).toMatchObject({ layout: "wide", composer: "aligned", textWidth: `${design.text}px` });
  expect(on.overflow).toEqual({ page: 0, column: 0, history: 0 });
  expectDesignedLayout(on, design, off.measure, conversationClosedSnapshot?.shimmed === true);

  await switchLayout(off.popup, off.page, false);
  expect(await snapshotDom(off.page)).toEqual(off.dom);
});

// 新規チャット画面。本文がないため入力欄は本文幅の枠の中央に置き、見出しなど入力欄以外の幅は変えない。
for (const width of [1920, 2560]) {
  test(`real DOM snapshot: the new chat page centers the composer at ${width}px`, async ({ context, extensionId }, testInfo) => {
    test.skip(newChatSnapshot === null, `${SNAPSHOT_FILES.newChat} がない`);
    const off = await openWithLayoutOff(context, extensionId, SNAPSHOT_URLS.newChat, { width, height: 1000 });
    const design = designFor(off.measure.columnWidth);
    if (width === 1920) await saveScreenshot(off.page, testInfo, "gemini-snapshot-newchat-1920-off.png");

    await switchLayout(off.popup, off.page, true);
    const on = await measureLayout(off.page);
    const rootState = await readRootState(off.page);
    logMeasure(`new chat ${width}px`, on, rootState);
    if (width === 1920) await saveScreenshot(off.page, testInfo, "gemini-snapshot-newchat-1920-on.png");

    expect(rootState).toMatchObject({ enabled: "true", layout: "wide", composer: null, textWidth: `${design.text}px` });
    // 入力欄の枠はinput-containerで、会話の履歴を含む.chat-containerは狭めない。
    expect(
      await off.page.evaluate(() =>
        Array.from(document.querySelectorAll("[data-uic-gemini]")).map(
          (element) => `${element.tagName.toLowerCase()} ${element.getAttribute("data-uic-gemini")}`,
        ),
      ),
    ).toEqual(["input-container composer-frame", "div composer", "input-area-v2 composer-inner", "div composer-inner"]);
    const composer = on.composer as Rect;
    expect(composer.width).toBeLessThanOrEqual(design.text + 0.5);
    expect(composer.left - on.column.left).toBeCloseTo(on.column.right - composer.right, 0);
    expect(on.chatHistory).toEqual(off.measure.chatHistory);
    expect(on.overflow).toEqual({ page: 0, column: 0, history: 0 });

    await switchLayout(off.popup, off.page, false);
    expect(await findExtensionMarks(off.page)).toEqual([]);
    expect(await snapshotDom(off.page)).toEqual(off.dom);
  });
}
