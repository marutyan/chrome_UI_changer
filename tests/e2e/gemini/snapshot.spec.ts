// 実際のgemini.google.comから保存したDOMのスナップショットで、GeminiのレイアウトをE2Eで確かめる手元専用のテスト。
// スナップショットは個人の会話から作るためリポジトリに入れない。環境変数UIC_SNAPSHOT_DIRに置き場所を渡したときだけ動き、なければskipする。
// 例: UIC_SNAPSHOT_DIR=/path/to/snapshots npx playwright test tests/e2e/gemini/snapshot.spec.ts
// スナップショットは、Angularが部品ごとのCSSを当てるための属性（_nghost-…、_ngcontent-…）を残して保存したものを使う。
// 期待値は設計文書（docs/sites/gemini.md）の式から手で計算したリテラルで書き、実装の定数は使わない。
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

// 読み込むスナップショット。表、コード、箇条書きを含む会話画面で、サイドバーを閉じた状態（52px）で撮ったもの。
const SNAPSHOT_FILE = "uic-snap-gemini-conversation-ng.html";

// スナップショットを返すURL。会話IDは架空の値。
const SNAPSHOT_URL = "https://gemini.google.com/app/0123456789abcdef";

test.skip(SNAPSHOT_DIR === undefined, "UIC_SNAPSHOT_DIR が未設定のため、実DOMのスナップショットを使うテストを実行しない");

// スナップショットのHTMLを読む。ファイルがなければnull。
function readSnapshot(fileName: string): string | null {
  try {
    return readFileSync(resolve(SNAPSHOT_DIR ?? "", fileName), "utf8");
  } catch {
    return null;
  }
}

// スナップショットがAngularの属性（_nghost-、_ngcontent-）を保っていればtrue。
// 保っていないと部品に閉じたCSSが効かず、Geminiの実際の幅の決まり方を再現できないため、テストしない。
function hasAngularEncapsulation(html: string): boolean {
  return /\s_ng(content|host)-/.test(html.slice(html.indexOf("<body")));
}

// 撮影時に拡張のCSS変数を消した跡として、html要素に空白だけのstyle属性が残っている。
// 拡張はstyle属性を書き直すと空白を保てないため、OFF後のDOMの比較の前提として、撮影前と同じ「style属性なし」へ戻す。
function removeBlankRootStyle(html: string): string {
  return html.replace(/(<html\b[^>]*?)\sstyle="\s*"/, "$1");
}

const source = SNAPSHOT_DIR === undefined ? null : readSnapshot(SNAPSHOT_FILE);
const snapshot = source === null ? null : removeBlankRootStyle(source);

test.beforeEach(async ({ context }) => {
  await serveFixturePages(context, snapshot === null ? {} : { [SNAPSHOT_URL]: snapshot });
});

// 画面幅ごとの期待値。会話の列W=画面幅-サイドバー52px、余白=clamp(16, 2.5%W, 48)、キャンバス=min(W-2×余白, 1680)、
// キャンバスの左端=52 + (W - キャンバス) / 2。W<960はcompactでnull。1820pxは実機で観測した幅。
const EXPECTED: Readonly<Record<number, { gutter: string; left: number; width: number } | null>> = {
  1456: { gutter: "35.1px", left: 87.1, width: 1333.8 },
  1820: { gutter: "44.2px", left: 96.2, width: 1679.6 },
  1920: { gutter: "46.7px", left: 146, width: 1680 },
  2560: { gutter: "48px", left: 466, width: 1680 },
  1100: { gutter: "26.2px", left: 78.2, width: 995.6 },
  900: null,
};

// 矩形（viewport基準、小数第1位）。
interface Rect {
  left: number;
  right: number;
  width: number;
}

// 1つの画面の実測値。alignedはキャンバスと左端・幅がそろうべき要素の矩形を、名前ごとに持つ。
interface LayoutMeasure {
  columnWidth: number;
  aligned: Record<string, Rect>;
  userBubble: Rect | null;
  overflow: { page: number; column: number; history: number };
}

// 会話の列の幅、そろうべき要素の矩形、Userの吹き出し、横スクロールを実測する。
// 要素はGeminiのselectorで探し、ONとOFFで同じ要素を比べられるようにする。
// 箇条書きの項目の中のコードブロックは、項目の字下げの分だけ内側にあるため対象にしない。
async function measureLayout(page: Page): Promise<LayoutMeasure> {
  return page.evaluate(() => {
    const round = (value: number): number => Math.round(value * 10) / 10;
    const rectOf = (element: Element): Rect => {
      const rect = element.getBoundingClientRect();
      return { left: round(rect.left), right: round(rect.right), width: round(rect.width) };
    };
    const aligned: Record<string, Rect> = {};
    const add = (name: string, element: Element | null): void => {
      if (element !== null) aligned[name] = rectOf(element);
    };
    const response = document.querySelector("model-response");
    const markdown = response?.querySelector(".markdown") ?? null;
    add("model-response", response);
    add("markdown", markdown);
    Array.from(markdown?.children ?? []).forEach((child, index) =>
      add(`block ${index} ${child.tagName.toLowerCase()}`, child),
    );
    for (const selector of [
      ".response-container-header",
      ".response-container-footer",
      ".response-footer",
      "message-actions",
      ".table-content",
      "table",
    ]) {
      add(selector, response?.querySelector(selector) ?? null);
    }
    add(".input-area-container", document.querySelector(".input-area-container"));
    add("input-area-v2", document.querySelector("input-area-v2"));

    const column = document.querySelector("chat-window") as HTMLElement;
    const history = document.querySelector("#chat-history");
    const root = document.scrollingElement ?? document.documentElement;
    const bubble = document.querySelector(".user-query-bubble-with-background");
    return {
      columnWidth: column.clientWidth,
      aligned,
      userBubble: bubble === null ? null : rectOf(bubble),
      overflow: {
        page: root.scrollWidth - root.clientWidth,
        column: column.scrollWidth - column.clientWidth,
        history: history === null ? 0 : history.scrollWidth - history.clientWidth,
      },
    };
  });
}

// 拡張をOFFにした状態でスナップショットを開き、拡張が何もしていないDOMと実測値を記録する。
async function openWithLayoutOff(
  context: Parameters<typeof PopupPage.open>[0],
  extensionId: string,
  viewport: { width: number; height: number },
): Promise<{ page: Page; popup: PopupPage; dom: string[]; measure: LayoutMeasure }> {
  const popup = await PopupPage.open(context, extensionId);
  await popup.siteToggle("gemini").uncheck();
  const page = await openGeminiPage(context, extensionId, SNAPSHOT_URL, viewport);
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

for (const width of [1456, 1820, 1920, 2560, 1100, 900]) {
  test(`real DOM snapshot: blocks, the table, the composer, and the buttons share one canvas at ${width}px`, async (
    { context, extensionId },
    testInfo,
  ) => {
    test.skip(snapshot === null, `${SNAPSHOT_FILE} がない`);
    test.skip(snapshot !== null && !hasAngularEncapsulation(snapshot), `${SNAPSHOT_FILE} にAngularの属性がない`);
    const expected = EXPECTED[width] ?? null;
    const off = await openWithLayoutOff(context, extensionId, { width, height: 1015 });
    expect(off.measure.columnWidth).toBe(width - 52);
    if (width === 1920) await saveScreenshot(off.page, testInfo, "gemini-snapshot-1920-off.png");

    await switchLayout(off.popup, off.page, true);
    const on = await measureLayout(off.page);
    const rootState = await readRootState(off.page);
    console.log(`[gemini snapshot] ${width}px ${JSON.stringify({ rootState, ...on })}`);
    if (width === 1920) await saveScreenshot(off.page, testInfo, "gemini-snapshot-1920-on.png");

    if (expected === null) {
      // compact: 幅の上書きをせず、Geminiの標準表示のままにする。
      expect(rootState).toMatchObject({ enabled: "true", layout: "compact", composer: null });
      expect(on).toEqual(off.measure);
    } else {
      expect(rootState).toEqual({
        enabled: "true",
        layout: "wide",
        composer: "aligned",
        gutter: expected.gutter,
        canvasWidth: `${expected.width}px`,
      });
      // 本文の各ブロック（見出し、段落、箇条書き、表）、表の中身、見出し欄とボタン欄、入力欄が、キャンバスと同じ左端と幅になる。
      expect(Object.keys(on.aligned).length).toBeGreaterThan(10);
      for (const [name, rect] of Object.entries(on.aligned)) {
        expect(rect.left, `${name} left`).toBeCloseTo(expected.left, 0);
        expect(rect.width, `${name} width`).toBeCloseTo(expected.width, 0);
      }
      // Userの吹き出しは標準の幅のまま、右端をキャンバスの右端へ寄せる。
      const bubble = on.userBubble as Rect;
      expect(bubble.right).toBeCloseTo(expected.left + expected.width, 0);
      expect(bubble.width).toBeCloseTo((off.measure.userBubble as Rect).width, 0);
      expect(on.overflow).toEqual({ page: 0, column: 0, history: 0 });
    }

    // OFFで拡張を入れる前のDOMと表示へ完全に戻る。
    await switchLayout(off.popup, off.page, false);
    expect(await findExtensionMarks(off.page)).toEqual([]);
    expect(await snapshotDom(off.page)).toEqual(off.dom);
    expect(await measureLayout(off.page)).toEqual(off.measure);
  });
}
