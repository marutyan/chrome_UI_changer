// 手元専用のE2E。chatgpt.comの実DOMを保存したスナップショットへ拡張を適用し、要素の位置と幅を実測する。
// スナップショットは個人の画面から取るためリポジトリへ入れない。UIC_SNAPSHOT_DIRにフォルダを渡したときだけ動き、ないときはskipする。
// スナップショットにはscriptがなくReactが動かないため、SPA遷移やストリーミングはfixtureのE2E（layout.spec.ts、lifecycle.spec.ts）で確かめる。
import { expect, test } from "../helpers/extension-test";
import { PopupPage } from "../helpers/popup-page";
import { openFixturePage, serveFixturePages } from "../helpers/site-fixtures";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  documentSnapshot,
  expectBox,
  expectLayoutMode,
  extensionTraces,
  measure,
  pageHorizontalOverflow,
  setChatGptEnabled,
  waitForFrames,
  type HorizontalBox,
} from "./chatgpt-fixture";
import type { BrowserContext, Page } from "@playwright/test";

// @types/nodeを追加しないため、ここで使う環境変数の読み取りだけを宣言する。
declare const process: { env: Record<string, string | undefined> };

// スナップショットのフォルダ。
const SNAPSHOT_DIR = process.env.UIC_SNAPSHOT_DIR;

// スナップショットの取得時の高さ（px）。<meta name="uic-snapshot">に記録された1456x812に合わせる。
const SNAPSHOT_HEIGHT = 812;

// 会話画面のスナップショットと、配信するURL。
const CONVERSATION_SNAPSHOTS = [
  { name: "code", file: "uic-snap-chatgpt-conversation-code.html", url: "https://chatgpt.com/c/snapshot-code" },
  { name: "math", file: "uic-snap-chatgpt-conversation-math.html", url: "https://chatgpt.com/c/snapshot-math" },
  { name: "table", file: "uic-snap-chatgpt-conversation-table.html", url: "https://chatgpt.com/c/snapshot-table" },
] as const;

// 新規チャット画面のスナップショット。パス"/"で配信する。
const NEW_CHAT_SNAPSHOT = { file: "uic-snap-chatgpt-newchat.html", url: "https://chatgpt.com/" } as const;

// 1つの画面幅での期待値（px）。textは本文、wideはコードとブロック数式、composerは入力欄のform、userRightは吹き出しの右端（本文の右端と同じ）。
// スナップショットはサイドバーを閉じた状態（幅52pxのレール）で、mainは左に1pxの枠線を持つ。会話の領域は左端53px、幅はウィンドウ幅 − 53px。
interface ExpectedLayout {
  readonly viewport: number;
  readonly mode: "wide" | "compact";
  readonly text: { left: number; width: number };
  readonly wide: { left: number; width: number };
  readonly composer: { left: number; width: number };
  readonly userRight: number;
}

// 期待値は docs/sites/chatgpt.md の式から手で計算した値。中心は 53 + 領域の幅 / 2。
const EXPECTED_LAYOUTS: readonly ExpectedLayout[] = [
  // 領域1403px: 余白35.08px、キャンバス1332.84px、本文1200px。中心754.5px。
  { viewport: 1456, mode: "wide", text: { left: 154.5, width: 1200 }, wide: { left: 88.08, width: 1332.84 }, composer: { left: 154.5, width: 1200 }, userRight: 1354.5 },
  // 領域1867px: キャンバス1680px（上限）、本文1400px（上限）。中心986.5px。
  { viewport: 1920, mode: "wide", text: { left: 286.5, width: 1400 }, wide: { left: 146.5, width: 1680 }, composer: { left: 286.5, width: 1400 }, userRight: 1686.5 },
  // 領域2507px: キャンバス1680px、本文1400px。中心1306.5px。
  { viewport: 2560, mode: "wide", text: { left: 606.5, width: 1400 }, wide: { left: 466.5, width: 1680 }, composer: { left: 606.5, width: 1400 }, userRight: 2006.5 },
  // 領域1047px: 余白26.18px、キャンバス994.64px。本文の下限1200pxより狭いため、本文もキャンバス幅になる。中心576.5px。
  { viewport: 1100, mode: "wide", text: { left: 79.18, width: 994.64 }, wide: { left: 79.18, width: 994.64 }, composer: { left: 79.18, width: 994.64 }, userRight: 1073.82 },
  // 領域847px: compact。ChatGPT標準の表示で、856px未満のためChatGPT自身が列を40rem（640px）に狭める。中心476.5px。
  { viewport: 900, mode: "compact", text: { left: 156.5, width: 640 }, wide: { left: 156.5, width: 640 }, composer: { left: 156.5, width: 640 }, userRight: 796.5 },
];

// assistant本文のうち、本文幅で表示されるべきブロック。コードブロックを含む箇条書きは横長ブロックになるため除く。
const TEXT_BLOCKS =
  '[data-markdown-text-style="assistant-message"] > :is(p, h1, h2, h3, h4, blockquote, hr), [data-markdown-text-style="assistant-message"] > :is(ul, ol):not(:has([data-markdown-copy][data-theme]))';
// 会話キャンバス幅まで広がるべきブロック。コードブロックの外枠とブロック数式。
const WIDE_BLOCKS = '[data-markdown-text-style="assistant-message"] :is([data-markdown-copy][data-theme], [data-math-display="true"])';
// 表の外枠。ChatGPTは表の幅を内容に合わせるため、左端と上限だけを確かめる。
const TABLES = '[data-markdown-text-style="assistant-message"] > [data-markdown-table]';
const COMPOSER = "form[data-chatgpt-composer]";
const USER_BUBBLES = "[data-user-message-bubble]";

// 以前の版の拡張を入れたまま取得したスナップショットがあるため、配信前にその印（属性、CSS変数、class）を取り除く。
function withoutExtensionTraces(html: string): string {
  return html
    .replace(/ data-uic-chatgpt-layout="[^"]*"/g, "")
    .replace(/\s*--uic-chatgpt-[\w-]+:\s*[^;"]*;?/g, "")
    .replace(/ class="([^"]*)"/g, (_whole, classes: string) => {
      const kept = classes.split(" ").filter((token) => !token.startsWith("uic-chatgpt-"));
      return ` class="${kept.join(" ")}"`;
    });
}

// スナップショットを読み、拡張の印を取り除いたHTMLを返す。
function readSnapshot(file: string): string {
  const html = withoutExtensionTraces(readFileSync(resolve(SNAPSHOT_DIR!, file), "utf8"));
  expect(html.match(/uic-chatgpt/g) ?? [], file).toEqual([]);
  return html;
}

// スクリーンショットの保存先。CHATGPT_SCREENSHOT_DIRがあればそこへ、なければこのテストの出力フォルダへ保存する。
function screenshotPath(fileName: string): string {
  const directory = process.env.CHATGPT_SCREENSHOT_DIR;
  return directory === undefined ? test.info().outputPath(fileName) : `${directory}/${fileName}`;
}

// 最初の横長ブロックが画面の中央に来るようにスクロールしてからスクリーンショットを撮る。
// スナップショットはReactが動かず、幅を変えても仮想スクロールの高さが変わらないため、そのままでは空白だけが写ることがある。
async function screenshotAroundWideBlock(page: Page, fileName: string): Promise<void> {
  await page.locator(WIDE_BLOCKS).first().evaluate((element) => element.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: screenshotPath(fileName) });
}

// 指定した幅でスナップショットを開く。
async function openSnapshot(context: BrowserContext, url: string, width: number): Promise<Page> {
  const page = await openFixturePage(context, url);
  await page.setViewportSize({ width, height: SNAPSHOT_HEIGHT });
  return page;
}

// selectorに当たる全要素の横方向の位置と幅を測る。
async function measureAll(page: Page, selector: string): Promise<HorizontalBox[]> {
  return page.locator(selector).evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, width: rect.width, right: rect.right };
    }),
  );
}

// 本文、横長ブロック、表、入力欄、userの吹き出しが期待どおりに並んでいるかを確かめ、実測値を返す。
async function expectSnapshotLayout(page: Page, name: string, expected: ExpectedLayout): Promise<Record<string, HorizontalBox>> {
  const label = `${name} ${expected.viewport}px`;
  const texts = await measureAll(page, TEXT_BLOCKS);
  const wides = await measureAll(page, WIDE_BLOCKS);
  expect(texts.length, `${label} text blocks`).toBeGreaterThan(0);
  expect(wides.length, `${label} wide blocks`).toBeGreaterThan(0);
  texts.forEach((box, index) => expectBox(box, expected.text, `${label} text #${index}`));
  wides.forEach((box, index) => expectBox(box, expected.wide, `${label} wide #${index}`));

  const wideRight = expected.wide.left + expected.wide.width;
  for (const [index, box] of (await measureAll(page, TABLES)).entries()) {
    expectBox(box, { left: expected.wide.left }, `${label} table #${index}`);
    expect(box.right, `${label} table #${index} right`).toBeLessThanOrEqual(wideRight + 0.5);
  }

  const composer = await measure(page, COMPOSER);
  expectBox(composer, expected.composer, `${label} composer`);

  const bubbles = await measureAll(page, USER_BUBBLES);
  expect(bubbles.length, `${label} user bubbles`).toBeGreaterThan(0);
  bubbles.forEach((box, index) => {
    expectBox(box, { right: expected.userRight }, `${label} user bubble #${index}`);
    // 吹き出しの上限はChatGPTの指定どおり会話列の内側（本文幅）の70%。
    expect(box.width, `${label} user bubble #${index} width`).toBeLessThanOrEqual(expected.text.width * 0.7 + 0.5);
  });

  expect(await pageHorizontalOverflow(page), `${label} horizontal overflow`).toEqual({ document: 0, body: 0, main: 0, scrollRoot: 0 });
  return { text: texts[0]!, wide: wides[0]!, composer };
}

test.skip(SNAPSHOT_DIR === undefined, "UIC_SNAPSHOT_DIR is not set; the real-DOM snapshot tests run only on a local machine");

test.beforeEach(async ({ context }) => {
  const pages: Record<string, string> = { [NEW_CHAT_SNAPSHOT.url]: readSnapshot(NEW_CHAT_SNAPSHOT.file) };
  for (const snapshot of CONVERSATION_SNAPSHOTS) {
    pages[snapshot.url] = readSnapshot(snapshot.file);
  }
  await serveFixturePages(context, pages);
});

for (const snapshot of CONVERSATION_SNAPSHOTS) {
  test(`${snapshot.name}: text, wide blocks, composer and user bubbles line up at each window width`, async ({ context }) => {
    const page = await openSnapshot(context, snapshot.url, EXPECTED_LAYOUTS[0]!.viewport);
    await page.bringToFront();
    const measured: string[] = [];
    for (const expected of EXPECTED_LAYOUTS) {
      await page.setViewportSize({ width: expected.viewport, height: SNAPSHOT_HEIGHT });
      await expectLayoutMode(page, expected.mode);
      await waitForFrames(page);
      const boxes = await expectSnapshotLayout(page, snapshot.name, expected);
      measured.push(
        `${expected.viewport}px ${expected.mode}: ` +
          Object.entries(boxes)
            .map(([key, box]) => `${key} ${box.left.toFixed(2)}/${box.width.toFixed(2)}`)
            .join(", "),
      );
    }
    // 報告用に実測値を残す。
    test.info().annotations.push({ type: "measured", description: measured.join(" | ") });
  });

  test(`${snapshot.name}: OFF restores the original DOM exactly (1920px screenshots)`, async ({ context, extensionId }) => {
    const popup = await PopupPage.open(context, extensionId);
    await setChatGptEnabled(popup, false);
    const page = await openSnapshot(context, snapshot.url, 1920);
    // Playwrightのscreenshotはinputへ空のstyle属性を足すため、撮影してから元のDOMを記録する。
    await screenshotAroundWideBlock(page, `chatgpt-${snapshot.name}-1920-off.png`);
    const original = await documentSnapshot(page);
    expect(await extensionTraces(page)).toEqual([]);

    await setChatGptEnabled(popup, true);
    await page.bringToFront();
    await expectLayoutMode(page, "wide");
    await waitForFrames(page);
    await expectSnapshotLayout(page, snapshot.name, EXPECTED_LAYOUTS[1]!);
    await screenshotAroundWideBlock(page, `chatgpt-${snapshot.name}-1920-on.png`);

    await setChatGptEnabled(popup, false);
    await expectLayoutMode(page, null);
    await page.bringToFront();
    await waitForFrames(page);
    expect(await documentSnapshot(page)).toBe(original);
  });
}

test("new chat: the home screen is left exactly as it is", async ({ context, extensionId }) => {
  const setup = await PopupPage.open(context, extensionId);
  await setChatGptEnabled(setup, false);
  const page = await openSnapshot(context, NEW_CHAT_SNAPSHOT.url, 1920);
  const original = await documentSnapshot(page);

  await setChatGptEnabled(setup, true);
  await page.bringToFront();
  const popup = await PopupPage.open(context, extensionId, { currentTab: page });
  await expect(popup.tabStatus).toHaveText("This tab: Page not supported");
  await page.bringToFront();
  await waitForFrames(page, 3);
  expect(await documentSnapshot(page)).toBe(original);
  await expectLayoutMode(page, null);
});
