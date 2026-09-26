// ChatGPTのレイアウトを、拡張を読み込んだChromiumでfixtureに適用し、要素の位置と幅を実測する。
// 期待値はfixtureの構造（サイドバー260px、会話の左右padding 24px、標準の会話幅48rem）から手で計算したpx値で書く。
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
  type HorizontalBox,
} from "./chatgpt-fixture";
import type { Page } from "@playwright/test";

// 本文幅で表示されるべきassistantのブロック。
const TEXT_BLOCKS = ["#long-paragraph", "#answer-long > h2", "#answer-long > ul", "#citation-paragraph", "#answer-long > blockquote"];
// 会話キャンバス幅で表示されるべきassistantのブロック。
const WIDE_BLOCKS = ["#code-block", "#table-container", "#image-paragraph", "#chart-figure", "#display-math"];
// 入力欄。
const COMPOSER = 'form[data-type="unified-composer"]';
// 長いuserの発言の吹き出し。
const USER_BUBBLE = ".user-message-bubble-color:has(#long-user-message)";

// 1つの画面幅での期待値。textとwideは左端と幅、userBubbleRightは吹き出しの右端（px）。
interface ExpectedLayout {
  readonly name: string;
  readonly viewport: number;
  readonly sidebarOpen: boolean;
  readonly text: { left: number; width: number };
  readonly wide: { left: number; width: number };
  readonly userBubbleRight: number;
}

const WIDE_LAYOUTS: readonly ExpectedLayout[] = [
  // main 1340px: 余白33.5px、キャンバス1273px、本文1200px。
  { name: "1600px with sidebar", viewport: 1600, sidebarOpen: true, text: { left: 330, width: 1200 }, wide: { left: 317.5, width: 1225 }, userBubbleRight: 1542.5 },
  // main 1940px: 余白48px、キャンバス1680px（上限）、本文1400px（上限）。
  { name: "2200px with sidebar", viewport: 2200, sidebarOpen: true, text: { left: 530, width: 1400 }, wide: { left: 414, width: 1632 }, userBubbleRight: 2046 },
  // main 1600px: 余白40px、キャンバス1520px、本文1280px。
  { name: "1600px without sidebar", viewport: 1600, sidebarOpen: false, text: { left: 160, width: 1280 }, wide: { left: 64, width: 1472 }, userBubbleRight: 1536 },
  // main 960px: compactにならない最小の幅。キャンバス912px、本文も912pxで、本文とキャンバスの内側が同じ幅になる。
  { name: "1220px with sidebar", viewport: 1220, sidebarOpen: true, text: { left: 308, width: 864 }, wide: { left: 308, width: 864 }, userBubbleRight: 1172 },
];

// 本文、横長ブロック、Composer、userの吹き出しが期待どおりに並んでいるかを確かめる。
async function expectLayout(page: Page, expected: ExpectedLayout): Promise<void> {
  for (const selector of TEXT_BLOCKS) {
    expectBox(await measure(page, selector), expected.text, `${expected.name} text ${selector}`);
  }
  for (const selector of WIDE_BLOCKS) {
    expectBox(await measure(page, selector), expected.wide, `${expected.name} wide ${selector}`);
  }
  expectBox(await measure(page, COMPOSER), expected.text, `${expected.name} composer`);
  const wideRight = expected.wide.left + expected.wide.width;
  expectBox(await measure(page, USER_BUBBLE), { right: expected.userBubbleRight }, `${expected.name} user bubble`);
  // userの吹き出しの右端は横長ブロックの右端とそろう。
  expect(Math.abs(expected.userBubbleRight - wideRight)).toBeLessThan(0.5);
}

// ChatGPT標準の表示（compactとOFF）での位置と幅。mainの中央に48rem（768px）の列を置く。
function standardColumn(mainLeft: number, mainWidth: number): { left: number; width: number } {
  return { left: mainLeft + (mainWidth - 768) / 2, width: 768 };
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
  const shortBubble = await measure(page, '[data-message-id="m-user-1"] .user-message-bubble-color');
  const longBubble = await measure(page, USER_BUBBLE);
  expectBox(shortBubble, { right: 1542.5 }, "short user bubble");
  // 吹き出しの上限はChatGPTと同じく列の内側の70%（1225px × 0.7）。
  expectBox(longBubble, { width: 857.5 }, "long user bubble");
  // 吹き出しの中身には印を付けない。
  expect(await extensionTraces(page, '[data-message-author-role="user"]')).toEqual([]);
});

test("narrow windows fall back to the standard layout and switch back without oscillating", async ({ context }) => {
  const page = await openChatGpt(context, CHATGPT_URLS.conversation, 1219);
  await page.bringToFront();
  // main 959px: compactとしてChatGPT標準の表示に戻す。
  await expectLayoutMode(page, "compact");
  for (const selector of [...TEXT_BLOCKS, ...WIDE_BLOCKS, COMPOSER]) {
    expectBox(await measure(page, selector), standardColumn(260 + 24, 959 - 48), `compact ${selector}`);
  }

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

test("the page never scrolls sideways while code and tables keep their own scroll", async ({ context }) => {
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
      return { code: scrollable("#code-scroller"), table: scrollable("#table-container"), math: scrollable("#display-math .katex-display") };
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

  // 新しい発言の組を足し、回答のブロックを1フレームずつ追加する。ストリーミング中のDOMの増え方を再現する。
  await page.evaluate(async () => {
    const turns = document.getElementById("conversation-turns")!;
    const template = (document.getElementById("second-conversation-turns") as HTMLTemplateElement).content.cloneNode(true);
    turns.append(template);
    const answer = document.getElementById("second-answer")!;
    const blocks: HTMLElement[] = [
      Object.assign(document.createElement("p"), { id: "streamed-paragraph", textContent: "追加された段落です。".repeat(40) }),
      Object.assign(document.createElement("h3"), { id: "streamed-heading", textContent: "追加された見出し" }),
    ];
    const code = document.createElement("pre");
    code.id = "streamed-code";
    code.innerHTML = '<div class="overflow-y-auto p-4"><code class="whitespace-pre!">' + "x".repeat(400) + "</code></div>";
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

  // 追加のたびの再計算では、新しいブロックのclassだけを書き、分類済みの要素のclass属性は書き直さない。
  const rewrittenClasses = await page.evaluate(async () => {
    const targets: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        targets.push((record.target as Element).id || (record.target as Element).localName);
      }
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ["class"], subtree: true });
    document.getElementById("second-answer")!.append(Object.assign(document.createElement("p"), { id: "class-write-probe" }));
    for (let frame = 0; frame < 5; frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    observer.disconnect();
    return targets;
  });
  expect(rewrittenClasses).toEqual(["class-write-probe"]);
});

test("the first message of a new chat keeps the conversation at canvas width", async ({ context }) => {
  const page = await openChatGpt(context, CHATGPT_URLS.newChat);
  await page.bringToFront();
  await expectLayoutMode(page, "wide");
  const composerOnNewChat: HorizontalBox = await measure(page, COMPOSER);
  expectBox(composerOnNewChat, WIDE_LAYOUTS[0]!.text, "composer on a new chat");

  // 最初の送信で見出しが消え、発言が追加される。移行元はComposerの外枠の印が会話全体を含む要素に残り、会話が本文幅へ縮んでいた。
  await replaceWithTemplate(page, "#conversation-turns", "second-conversation-turns", "/c/fixture-new");
  await waitForFrames(page);

  expectBox(await measure(page, "#second-paragraph"), WIDE_LAYOUTS[0]!.text, "first answer text");
  expectBox(await measure(page, "#second-code"), WIDE_LAYOUTS[0]!.wide, "first answer code");
  expectBox(await measure(page, COMPOSER), WIDE_LAYOUTS[0]!.text, "composer after the first message");
  expect(await page.locator(".composer-parent").getAttribute("class")).toBe("composer-parent flex h-full flex-col focus-visible:outline-0");
});
