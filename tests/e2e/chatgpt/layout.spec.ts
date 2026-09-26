// ChatGPTのレイアウトを、拡張を読み込んだChromiumでfixtureに適用し、要素の位置と幅を実測する。
// 期待値はfixtureの構造（サイドバー260px、会話列と入力欄の左右padding 16px、標準の会話幅48rem）から手で計算したpx値で書く。
import { expect, test } from "../helpers/extension-test";
import {
  CHATGPT_URLS,
  expectBox,
  expectLayoutMode,
  extensionTraces,
  measure,
  openChatGpt,
  pageHorizontalOverflow,
  replaceWithTemplate,
  serveChatGptFixtures,
  setSidebarOpen,
  waitForFrames,
} from "./chatgpt-fixture";
import type { Page } from "@playwright/test";

// 本文の列の幅で表示されるべき要素。assistant本文の段落、見出し、箇条書き、引用と、本文の外にある思考時間の表示と操作ボタン。
const TEXT_BLOCKS = [
  "#long-paragraph",
  "#heading",
  "#bullet-list",
  "#citation-paragraph",
  "#quote",
  "#activity-header",
  "#turn-actions-1",
];
// 会話キャンバス幅で表示されるべきassistantのブロック。
const WIDE_BLOCKS = ["#code-block", "#table-container", "#image-paragraph", "#display-math"];
// 入力欄。
const COMPOSER = "form[data-chatgpt-composer]";
// 右寄せで表示されるuserの発言。短い吹き出し、長い吹き出し、添付画像。
const USER_ITEMS = ["#user-bubble-1", "#long-user-bubble", "#user-attachments"];

// 1つの画面幅での期待値。textとwideは左端と幅、userRightはuserの発言の右端（px）。
interface ExpectedLayout {
  readonly name: string;
  readonly viewport: number;
  readonly sidebarOpen: boolean;
  readonly text: { left: number; width: number };
  readonly wide: { left: number; width: number };
  readonly userRight: number;
}

// 会話の領域の中心は サイドバー幅 + main幅 / 2。本文と横長ブロックはこの中心にそろう。
const WIDE_LAYOUTS: readonly ExpectedLayout[] = [
  // main 1340px: 余白33.5px、キャンバス1273px、本文1200px。中心930px。
  { name: "1600px with sidebar", viewport: 1600, sidebarOpen: true, text: { left: 330, width: 1200 }, wide: { left: 293.5, width: 1273 }, userRight: 1530 },
  // main 1940px: キャンバス1680px（上限）、本文1400px（上限）。中心1230px。
  { name: "2200px with sidebar", viewport: 2200, sidebarOpen: true, text: { left: 530, width: 1400 }, wide: { left: 390, width: 1680 }, userRight: 1930 },
  // main 1600px: 余白40px、キャンバス1520px、本文1280px。中心800px。
  { name: "1600px without sidebar", viewport: 1600, sidebarOpen: false, text: { left: 160, width: 1280 }, wide: { left: 40, width: 1520 }, userRight: 1440 },
  // main 960px: compactにならない最小の幅。キャンバス912px、本文も912pxで、本文とキャンバスが同じ幅になる。中心740px。
  { name: "1220px with sidebar", viewport: 1220, sidebarOpen: true, text: { left: 284, width: 912 }, wide: { left: 284, width: 912 }, userRight: 1196 },
];

// 本文、横長ブロック、入力欄、userの発言が期待どおりに並んでいるかを確かめる。
async function expectLayout(page: Page, expected: ExpectedLayout): Promise<void> {
  for (const selector of TEXT_BLOCKS) {
    expectBox(await measure(page, selector), expected.text, `${expected.name} text ${selector}`);
  }
  for (const selector of WIDE_BLOCKS) {
    expectBox(await measure(page, selector), expected.wide, `${expected.name} wide ${selector}`);
  }
  expectBox(await measure(page, COMPOSER), expected.text, `${expected.name} composer`);
  for (const selector of USER_ITEMS) {
    expectBox(await measure(page, selector), { right: expected.userRight }, `${expected.name} user ${selector}`);
  }
  // userの発言の右端は本文と入力欄の右端とそろう。
  expect(Math.abs(expected.userRight - (expected.text.left + expected.text.width))).toBeLessThan(0.5);
}

test.beforeEach(async ({ context }) => {
  await serveChatGptFixtures(context);
});

test("text, wide blocks, composer and user messages line up at each window and sidebar width", async ({ context }) => {
  const page = await openChatGpt(context, CHATGPT_URLS.conversation);
  await page.bringToFront();
  for (const expected of WIDE_LAYOUTS) {
    await setSidebarOpen(page, expected.sidebarOpen);
    await page.setViewportSize({ width: expected.viewport, height: 900 });
    await expectLayoutMode(page, "wide");
    await expect.poll(async () => (await measure(page, "#long-paragraph")).width, expected.name).toBeCloseTo(expected.text.width, 0);
    await expectLayout(page, expected);
  }
});

test("user bubbles stay right-aligned and keep the standard bubble ratio", async ({ context }) => {
  const page = await openChatGpt(context, CHATGPT_URLS.conversation, 1600);
  await expectLayoutMode(page, "wide");
  // 吹き出しの上限はChatGPTと同じく会話列の内側（本文幅）の70%（1200px × 0.7）。
  expectBox(await measure(page, "#long-user-bubble"), { width: 840, right: 1530 }, "long user bubble");
  // userの発言には印を付けない。
  expect(await extensionTraces(page, '[data-chatgpt-search-unit-key="t-2:0:user"]')).toEqual([]);
});

test("narrow windows fall back to the standard layout and switch back without oscillating", async ({ context }) => {
  const page = await openChatGpt(context, CHATGPT_URLS.conversation, 1219);
  await page.bringToFront();
  // main 959px: compactとしてChatGPT標準の表示に戻す。48rem（768px）の列がmainの中央に来る。
  await expectLayoutMode(page, "compact");
  const standard = { left: 260 + (959 - 768) / 2, width: 768 };
  for (const selector of [...TEXT_BLOCKS, "#code-block", "#image-paragraph", "#display-math", COMPOSER]) {
    expectBox(await measure(page, selector), standard, `compact ${selector}`);
  }
  // ChatGPT標準の表は列の右へはみ出してよい。上限は 50cqi + 50% − 40px = 479.5 + 384 − 40 = 823.5px。
  expectBox(await measure(page, "#table-container"), { left: standard.left, width: 823.5 }, "compact table");

  for (const [viewport, mode] of [
    [1220, "wide"],
    [1219, "compact"],
    [1220, "wide"],
  ] as const) {
    await page.setViewportSize({ width: viewport, height: 900 });
    await expectLayoutMode(page, mode);
    // 境界の幅で落ち着いた後、html要素の属性とstyleが書き換わり続けないことを確かめる。
    const rewrites = await page.evaluate(async () => {
      let count = 0;
      const observer = new MutationObserver((records) => (count += records.length));
      observer.observe(document.documentElement, { attributes: true });
      for (let frame = 0; frame < 30; frame++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      observer.disconnect();
      return count;
    });
    expect(rewrites, `html rewrites at ${viewport}px`).toBe(0);
  }
  await expectLayout(page, WIDE_LAYOUTS[3]!);
});

test("the page never scrolls sideways while code, tables and math keep their own scroll", async ({ context }) => {
  const page = await openChatGpt(context, CHATGPT_URLS.conversation);
  await page.bringToFront();
  for (const viewport of [1220, 1600, 2200]) {
    await page.setViewportSize({ width: viewport, height: 900 });
    await expectLayoutMode(page, "wide");
    await waitForFrames(page);
    expect(await pageHorizontalOverflow(page), `${viewport}px`).toEqual({ document: 0, body: 0, main: 0, scrollRoot: 0 });

    const inner = await page.evaluate(() => {
      const scrollable = (selector: string) => {
        const element = document.querySelector(selector)!;
        element.scrollLeft = 120;
        return { overflow: element.scrollWidth - element.clientWidth, scrolled: element.scrollLeft };
      };
      return { code: scrollable("#code-scroller"), table: scrollable("#table-scroller"), math: scrollable("#display-math .katex-display") };
    });
    for (const [name, result] of Object.entries(inner)) {
      expect(result.overflow, `${name} overflow at ${viewport}px`).toBeGreaterThan(0);
      expect(result.scrolled, `${name} scrollLeft at ${viewport}px`).toBeGreaterThan(0);
    }
  }
});

test("blocks streamed into an answer and new turns get the same widths", async ({ context }) => {
  const page = await openChatGpt(context, CHATGPT_URLS.conversation);
  await page.bringToFront();
  await expectLayoutMode(page, "wide");

  // 新しいターンを足し、回答のブロックを1フレームずつ追加する。ストリーミング中のDOMの増え方を再現する。
  await page.evaluate(async () => {
    const turns = document.getElementById("conversation-turns")!;
    const template = (document.getElementById("second-conversation-turns") as HTMLTemplateElement).content.cloneNode(true);
    turns.append(template);
    const answer = document.getElementById("second-answer")!;
    const blocks: HTMLElement[] = [
      Object.assign(document.createElement("p"), { id: "streamed-paragraph", textContent: "追加された段落です。".repeat(40) }),
      Object.assign(document.createElement("h3"), { id: "streamed-heading", textContent: "追加された見出し" }),
    ];
    const code = document.createElement("div");
    code.innerHTML =
      '<div class="code-surface relative w-full min-w-0 overflow-clip" data-markdown-copy="code" data-theme="dark" id="streamed-code">' +
      '<div class="overflow-auto" dir="ltr"><code class="whitespace-pre! block">' + "x".repeat(400) + "</code></div></div>";
    blocks.push(code);
    for (const block of blocks) {
      answer.append(block);
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  });
  await waitForFrames(page);

  const expected = WIDE_LAYOUTS[0]!;
  for (const selector of ["#second-paragraph", "#streamed-paragraph", "#streamed-heading"]) {
    expectBox(await measure(page, selector), expected.text, `streamed text ${selector}`);
  }
  for (const selector of ["#second-code", "#streamed-code"]) {
    expectBox(await measure(page, selector), expected.wide, `streamed wide ${selector}`);
  }
  expect(await pageHorizontalOverflow(page)).toEqual({ document: 0, body: 0, main: 0, scrollRoot: 0 });

  // 追加のたびの再計算では、新しい横長ブロックのclassだけを書き、段落や分類済みの要素のclass属性は書き直さない。
  const rewrittenClasses = await page.evaluate(async () => {
    const targets: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        targets.push((record.target as Element).id || (record.target as Element).localName);
      }
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ["class"], subtree: true });
    const answer = document.getElementById("second-answer")!;
    answer.append(Object.assign(document.createElement("p"), { id: "paragraph-probe", textContent: "段落" }));
    const code = Object.assign(document.createElement("div"), { id: "class-write-probe" });
    code.innerHTML = '<div data-markdown-copy="code" data-theme="dark"><code>probe</code></div>';
    answer.append(code);
    for (let frame = 0; frame < 5; frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    observer.disconnect();
    return targets;
  });
  expect(rewrittenClasses).toEqual(["class-write-probe"]);
});

test("the new chat screen is left as it is and the first message applies the layout", async ({ context }) => {
  const page = await openChatGpt(context, CHATGPT_URLS.newChat);
  await page.bringToFront();
  await waitForFrames(page, 3);
  await expectLayoutMode(page, null);
  expect(await extensionTraces(page)).toEqual([]);
  // 新規チャットの入力欄はChatGPTの指定どおり42rem（672px）で、main（1340px）の中央に置かれる。
  expectBox(await measure(page, "#home-composer"), { left: 260 + (1340 - 672) / 2, width: 672 }, "home composer");

  // 最初の送信で、Reactがmainの中身を会話画面へ描き替える。
  await replaceWithTemplate(page, "main", "conversation-main", "/c/fixture-new");
  await expectLayoutMode(page, "wide");
  await waitForFrames(page);

  const expected = WIDE_LAYOUTS[0]!;
  expectBox(await measure(page, "#long-paragraph"), expected.text, "first answer text");
  expectBox(await measure(page, "#code-block"), expected.wide, "first answer code");
  expectBox(await measure(page, COMPOSER), expected.text, "composer after the first message");
});
