// GeminiのレイアウトのE2E。拡張を読み込んだChromiumでfixtureを開き、getBoundingClientRectで幅と位置を実測する。
// 期待値は設計文書の式（余白=clamp(16, 2.5%W, 48)、キャンバス=min(W-2×余白, 1680)、本文=min(キャンバス, clamp(1200, 80%W, 1400))）から
// 手で計算したリテラルで書く。Wは画面幅からサイドバー（閉じた状態72px、開いた状態308px）を引いた会話の列の幅。
// 2026年9月の実DOMと同じく、Model応答にアイコン欄はなく、本文の親（.markdown）はキャンバスと同じ幅になる。
import { expect, test } from "../helpers/extension-test";
import {
  GEMINI_URLS,
  boxOf,
  countLayoutWrites,
  openGeminiPage,
  readHorizontalOverflow,
  readRootState,
  serveGeminiFixtures,
  startCountingLayoutWrites,
  waitForFrames,
} from "./gemini-page";

test.beforeEach(async ({ context }) => {
  await serveGeminiFixtures(context);
});

test("a wide window gets 1400px text, 1680px canvas, and an aligned composer", async ({ context, extensionId }) => {
  const page = await openGeminiPage(context, extensionId, GEMINI_URLS.conversation);

  expect(await readRootState(page)).toEqual({
    enabled: "true",
    layout: "wide",
    composer: "aligned",
    gutter: "46.2px",
    textWidth: "1400px",
    canvasWidth: "1680px",
  });

  // 会話キャンバス: 列の左端72px + (1848 - 1680) / 2 = 156px。
  expect(await boxOf(page, "#turn-1 model-response")).toEqual({ left: 156, right: 1836, width: 1680 });
  // 本文ブロック: キャンバスの左端から幅1400px。Geminiの標準表示の708pxの中央寄せは外れる。
  for (const selector of ["#turn-1 h2", "#first-paragraph", "#turn-1 ul:not(#list-with-code)", "#citation-paragraph", "#last-paragraph"]) {
    expect(await boxOf(page, selector), selector).toEqual({ left: 156, right: 1556, width: 1400 });
  }
  // キャンバス幅ブロック: 本文の親の幅いっぱい（1680px）。項目の中にコードを持つ箇条書きも含む。
  for (const selector of ["#code-1", "#table-1", "#list-with-code", "#figure-1", "#math-1"]) {
    expect(await boxOf(page, selector), selector).toEqual({ left: 156, right: 1836, width: 1680 });
  }
  // 入力欄は本文ブロックと左端と幅がそろう。
  expect(await boxOf(page, ".input-area-container")).toEqual({ left: 156, right: 1556, width: 1400 });
  expect(await boxOf(page, ".input-area")).toEqual({ left: 156, right: 1556, width: 1400 });
});

test("user bubbles stay at their standard width and move to the right edge of the canvas", async ({
  context,
  extensionId,
}) => {
  const page = await openGeminiPage(context, extensionId, GEMINI_URLS.conversation, { width: 1000, height: 1000 });
  // 1000pxの画面は列が928pxでcompact。Geminiの標準表示の吹き出し幅を記録する。
  expect((await readRootState(page)).layout).toBe("compact");
  const standard = await boxOf(page, "#user-bubble-2");

  await page.setViewportSize({ width: 1920, height: 1000 });
  await waitForFrames(page);
  const wide = await boxOf(page, "#user-bubble-2");
  expect(wide.width).toBe(standard.width);
  expect(wide.right).toBe(1836);
  expect((await boxOf(page, "#turn-1 user-query-content")).right).toBe(1836);
});

test("code blocks and tables scroll inside themselves without scrolling the page", async ({ context, extensionId }) => {
  const page = await openGeminiPage(context, extensionId, GEMINI_URLS.conversation, { width: 1280, height: 900 });
  // 1280pxの画面: W=1208、余白30.2px、キャンバス=本文=本文の親=1147.6px。
  expect(await readRootState(page)).toMatchObject({ layout: "wide", textWidth: "1147.6px", canvasWidth: "1147.6px" });
  expect((await boxOf(page, "#table-1")).width).toBe(1147.6);

  const scrollers = await page.evaluate(() => {
    const measure = (selector: string) => {
      const element = document.querySelector(selector) as HTMLElement;
      return {
        overflowing: element.scrollWidth > element.clientWidth,
        overflowX: getComputedStyle(element).overflowX,
      };
    };
    return { pre: measure("#code-1 pre"), table: measure("#table-1 .table-block") };
  });
  expect(scrollers.pre).toEqual({ overflowing: true, overflowX: "auto" });
  expect(scrollers.table).toEqual({ overflowing: true, overflowX: "auto" });

  for (const width of [1920, 1440, 1280, 1032, 1031, 800]) {
    await page.setViewportSize({ width, height: 900 });
    await waitForFrames(page);
    expect(await readHorizontalOverflow(page), `viewport ${width}`).toEqual({ page: 0, history: 0 });
  }
});

test("window resizes follow the layout model and switch to compact below a 960px column", async ({
  context,
  extensionId,
}) => {
  const page = await openGeminiPage(context, extensionId, GEMINI_URLS.conversation, { width: 1440, height: 900 });
  // 1440pxの画面: W=1368、余白34.2px、キャンバス1299.6px、本文1200px。
  expect(await readRootState(page)).toMatchObject({
    layout: "wide",
    gutter: "34.2px",
    textWidth: "1200px",
    canvasWidth: "1299.6px",
  });
  expect(await boxOf(page, "#turn-1 model-response")).toEqual({ left: 106.2, right: 1405.8, width: 1299.6 });
  expect((await boxOf(page, "#first-paragraph")).width).toBe(1200);
  expect((await boxOf(page, "#code-1")).width).toBe(1299.6);

  // 1032pxの画面: W=960でwide。余白24px、キャンバス=本文=912px。
  await page.setViewportSize({ width: 1032, height: 900 });
  await waitForFrames(page);
  expect(await readRootState(page)).toMatchObject({ layout: "wide", textWidth: "912px", canvasWidth: "912px" });
  expect((await boxOf(page, "#first-paragraph")).width).toBe(912);

  // 1031pxの画面: W=959でcompact。Geminiの標準表示（本文の各ブロック708px、入力欄660px）に戻る。
  await page.setViewportSize({ width: 1031, height: 900 });
  await waitForFrames(page);
  expect((await readRootState(page)).layout).toBe("compact");
  expect((await boxOf(page, "#first-paragraph")).width).toBe(708);
  expect((await boxOf(page, ".input-area-container")).width).toBe(660);

  await page.setViewportSize({ width: 1920, height: 900 });
  await waitForFrames(page);
  expect(await readRootState(page)).toMatchObject({ layout: "wide", textWidth: "1400px" });
});

test("the layout stays still on both sides of the compact threshold", async ({ context, extensionId }) => {
  const page = await openGeminiPage(context, extensionId, GEMINI_URLS.conversation, { width: 1032, height: 900 });
  for (const width of [1032, 1031, 1033, 1030]) {
    await page.setViewportSize({ width, height: 900 });
    await waitForFrames(page);
    await startCountingLayoutWrites(page);
    await waitForFrames(page, 20);
    expect(await countLayoutWrites(page), `viewport ${width}`).toBe(0);
    expect((await readRootState(page)).layout, `viewport ${width}`).toBe(width >= 1032 ? "wide" : "compact");
  }
});

test("opening and closing the sidebar resizes the canvas", async ({ context, extensionId }) => {
  const page = await openGeminiPage(context, extensionId, GEMINI_URLS.conversation);
  await page.click("#fixture-sidebar-toggle");
  await waitForFrames(page);
  // サイドバーを開くと列は1920 - 308 = 1612px。余白40.3px、キャンバス1531.4px、本文1289.6px。
  expect(await readRootState(page)).toMatchObject({
    layout: "wide",
    gutter: "40.3px",
    textWidth: "1289.6px",
    canvasWidth: "1531.4px",
  });
  expect(await boxOf(page, "#turn-1 model-response")).toEqual({ left: 348.3, right: 1879.7, width: 1531.4 });
  expect((await boxOf(page, "#first-paragraph")).width).toBe(1289.6);
  expect((await boxOf(page, "#code-1")).width).toBe(1531.4);
  const text = await boxOf(page, "#first-paragraph");
  const composer = await boxOf(page, ".input-area-container");
  expect(composer.left).toBeCloseTo(text.left, 0);
  expect(composer.width).toBeCloseTo(text.width, 0);

  await page.click("#fixture-sidebar-toggle");
  await waitForFrames(page);
  expect(await readRootState(page)).toMatchObject({ textWidth: "1400px", canvasWidth: "1680px" });
  expect(await boxOf(page, ".input-area-container")).toEqual({ left: 156, right: 1556, width: 1400 });
});

test("an absolutely positioned composer still lines up with the text", async ({ context, extensionId }) => {
  // Geminiは新規チャット画面と入力欄の移動アニメーションの間、.input-area-containerへposition: absoluteを付ける（2026年9月の実DOM）。
  // absoluteの入力欄はinput-containerのpadding（左右16px）の外側から始まるため、親の内容領域を基準にすると16px左へずれる。
  const page = await openGeminiPage(context, extensionId, GEMINI_URLS.conversation);
  await page.evaluate(() => {
    (document.querySelector(".input-area-container") as HTMLElement).style.position = "absolute";
    document.querySelector("infinite-scroller")?.append(document.createElement("div"));
  });
  await waitForFrames(page);
  expect((await readRootState(page)).composer).toBe("aligned");
  expect(await boxOf(page, ".input-area-container")).toEqual({ left: 156, right: 1556, width: 1400 });
});
