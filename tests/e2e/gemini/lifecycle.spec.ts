// GeminiのON/OFF、SPA遷移、DOMの追加と作り直し、popupの状態表示のE2E。
import { expect, test } from "../helpers/extension-test";
import { PopupPage } from "../helpers/popup-page";
import {
  GEMINI_URLS,
  boxOf,
  findExtensionMarks,
  openGeminiPage,
  readRootState,
  rolesOf,
  serveGeminiFixtures,
  setGeminiEnabled,
  snapshotDom,
  waitForFrames,
} from "./gemini-page";

test.beforeEach(async ({ context }) => {
  await serveGeminiFixtures(context);
});

test("turning the layout off restores the original DOM exactly, and on applies it again", async ({
  context,
  extensionId,
}) => {
  // 最初からOFFにしておき、拡張が何もしていない元のDOMと表示を記録する。
  const popup = await PopupPage.open(context, extensionId);
  await popup.siteToggle("gemini").uncheck();
  const page = await openGeminiPage(context, extensionId, GEMINI_URLS.conversation);
  const originalDom = await snapshotDom(page);
  const originalText = await boxOf(page, "#first-paragraph");
  const originalComposer = await boxOf(page, ".input-area-container");
  expect(await findExtensionMarks(page)).toEqual([]);

  await setGeminiEnabled(popup, true);
  await page.bringToFront();
  await waitForFrames(page);
  expect((await readRootState(page)).layout).toBe("wide");
  expect((await boxOf(page, "#first-paragraph")).width).toBe(1400);

  await setGeminiEnabled(popup, false);
  await page.bringToFront();
  await waitForFrames(page);
  expect(await findExtensionMarks(page)).toEqual([]);
  expect(await snapshotDom(page)).toEqual(originalDom);
  expect(await boxOf(page, "#first-paragraph")).toEqual(originalText);
  expect(await boxOf(page, ".input-area-container")).toEqual(originalComposer);

  // OFFの間はDOMが変わっても何も付けない（監視が外れている）。
  await page.evaluate(() => {
    const scroller = document.querySelector("infinite-scroller");
    const turn = document.querySelector("#turn-2")?.cloneNode(true) as HTMLElement;
    turn.id = "turn-added-while-off";
    scroller?.append(turn);
  });
  await page.setViewportSize({ width: 1500, height: 1000 });
  await waitForFrames(page);
  expect(await findExtensionMarks(page)).toEqual([]);

  await setGeminiEnabled(popup, true);
  await page.bringToFront();
  await waitForFrames(page);
  expect(await rolesOf(page, "#turn-added-while-off model-response")).toBe("turn turn-frame assistant-message");
});

test("rapid ON/OFF switching ends in a consistent state without errors", async ({ context, extensionId }) => {
  const page = await openGeminiPage(context, extensionId, GEMINI_URLS.conversation);
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  const popup = await PopupPage.open(context, extensionId);

  // 保存値を待たずに40回切り替える。最後の値はOFF。
  await popup.page.evaluate(async () => {
    const writes: Promise<void>[] = [];
    for (let index = 0; index < 40; index++) {
      writes.push(chrome.storage.local.set({ "layoutEnabled.gemini": index % 2 === 0 }));
    }
    await Promise.all(writes);
  });
  await expect.poll(async () => (await popup.requestStatusFromAllTabs())[0]?.enabled).toBe(false);
  await page.bringToFront();
  await waitForFrames(page);
  expect(await findExtensionMarks(page)).toEqual([]);

  await popup.page.evaluate(async () => {
    for (let index = 0; index < 21; index++) {
      await chrome.storage.local.set({ "layoutEnabled.gemini": index % 2 === 0 });
    }
  });
  await expect.poll(async () => (await popup.requestStatusFromAllTabs())[0]?.enabled).toBe(true);
  await page.bringToFront();
  await waitForFrames(page);
  expect((await readRootState(page)).layout).toBe("wide");
  expect(await boxOf(page, "#first-paragraph")).toEqual({ left: 156, right: 1556, width: 1400 });
  expect(errors).toEqual([]);
});

test("streamed responses are tagged as their blocks appear", async ({ context, extensionId }) => {
  const page = await openGeminiPage(context, extensionId, GEMINI_URLS.conversation);
  await page.evaluate(() => {
    const turn = document.querySelector("#turn-2")?.cloneNode(true) as HTMLElement;
    turn.id = "turn-streaming";
    turn.querySelectorAll("[data-uic-gemini]").forEach((element) => element.removeAttribute("data-uic-gemini"));
    const answer = turn.querySelector("#answer-2") as HTMLElement;
    answer.id = "answer-streaming";
    answer.replaceChildren();
    document.querySelector("infinite-scroller")?.append(turn);
  });
  await waitForFrames(page);
  expect(await rolesOf(page, "#answer-streaming")).toBe("content-root");

  // ストリーミング相当: 段落を足し、段落内の文字を足し、最後にコードブロックを足す。
  await page.evaluate(() => {
    const paragraph = document.createElement("p");
    paragraph.id = "streamed-paragraph";
    paragraph.textContent = "Streaming";
    document.querySelector("#answer-streaming")?.append(paragraph);
  });
  await waitForFrames(page);
  expect(await rolesOf(page, "#streamed-paragraph")).toBe("text-block");
  await page.evaluate(() => {
    document.querySelector("#streamed-paragraph")?.append(" text keeps arriving for this answer.");
    const code = document.createElement("code-block");
    code.id = "streamed-code";
    code.innerHTML = "<div class='code-block'><pre><code>print('streamed')</code></pre></div>";
    document.querySelector("#answer-streaming")?.append(code);
  });
  await waitForFrames(page);
  expect(await rolesOf(page, "#streamed-code")).toBe("wide-block");
  expect(await boxOf(page, "#streamed-paragraph")).toMatchObject({ left: 156, width: 1400 });
  expect(await boxOf(page, "#streamed-code")).toMatchObject({ left: 156, width: 1680 });
});

test("re-rendered elements are tagged again and class rewrites keep the layout", async ({ context, extensionId }) => {
  const page = await openGeminiPage(context, extensionId, GEMINI_URLS.conversation);
  // Angularの再描画の模擬1: 応答の要素を、目印のない新しい要素へ置き換える。
  await page.evaluate(() => {
    const response = document.querySelector("#turn-1 model-response") as HTMLElement;
    const fresh = response.cloneNode(true) as HTMLElement;
    fresh.querySelectorAll("[data-uic-gemini]").forEach((element) => element.removeAttribute("data-uic-gemini"));
    fresh.removeAttribute("data-uic-gemini");
    response.replaceWith(fresh);
  });
  await waitForFrames(page);
  expect(await rolesOf(page, "#first-paragraph")).toBe("text-block");
  expect(await boxOf(page, "#first-paragraph")).toEqual({ left: 156, right: 1556, width: 1400 });

  // 模擬2: class属性を書き換える。目印はclassではないため、幅は変わらない。
  await page.evaluate(() => {
    for (const selector of ["#first-paragraph", "#turn-1 model-response", ".input-area-container", "#code-1"]) {
      (document.querySelector(selector) as HTMLElement).className = "ng-star-inserted";
    }
  });
  await waitForFrames(page);
  expect(await boxOf(page, "#first-paragraph")).toEqual({ left: 156, right: 1556, width: 1400 });
  expect((await boxOf(page, "#code-1")).width).toBe(1680);

  // 模擬3: ページ側がhtml要素の属性とstyleを消す。次のDOM変更で書き戻す。
  await page.evaluate(() => {
    const html = document.documentElement;
    html.removeAttribute("style");
    html.removeAttribute("data-uic-gemini-layout");
    document.querySelector("infinite-scroller")?.append(document.createElement("div"));
  });
  await waitForFrames(page);
  expect(await readRootState(page)).toMatchObject({ layout: "wide", textWidth: "1400px", canvasWidth: "1680px" });
  expect(await boxOf(page, "#first-paragraph")).toEqual({ left: 156, right: 1556, width: 1400 });
});

test("SPA navigation follows other conversations, a new chat, and a non-conversation page", async ({
  context,
  extensionId,
}) => {
  const page = await openGeminiPage(context, extensionId, GEMINI_URLS.conversation);

  await page.evaluate(() => (window as unknown as { fixtureNavigate(id: string, path: string): void }).fixtureNavigate(
    "tpl-conversation-b",
    "/app/1a2b3c4d5e6f7089",
  ));
  await waitForFrames(page);
  expect(page.url()).toBe("https://gemini.google.com/app/1a2b3c4d5e6f7089");
  expect(await rolesOf(page, "#paragraph-b1")).toBe("text-block");
  expect(await rolesOf(page, "#code-b1")).toBe("wide-block");
  expect(await boxOf(page, "#paragraph-b1")).toMatchObject({ left: 156, width: 1400 });
  expect(await boxOf(page, "#code-b1")).toMatchObject({ left: 156, width: 1680 });
  expect(await boxOf(page, ".input-area-container")).toEqual({ left: 156, right: 1556, width: 1400 });
  // 差し替わったchat-windowのリサイズにも追従する。1440pxの画面では本文1200px。
  await page.setViewportSize({ width: 1440, height: 1000 });
  await waitForFrames(page);
  expect((await boxOf(page, "#paragraph-b1")).width).toBe(1200);
  await page.setViewportSize({ width: 1920, height: 1000 });
  await waitForFrames(page);
  // 目印は新しい会話の中だけにある。
  expect(
    await page.evaluate(() =>
      Array.from(document.querySelectorAll("[data-uic-gemini]")).every((element) => element.closest("chat-window") !== null),
    ),
  ).toBe(true);

  // 新規チャット: 本文がないため入力欄は移行元と同じ中央寄せ。枠（input-container）=min(1848 - 92.4, 1400)=1400pxで左端296px、
  // 枠の左右のpadding 16pxの内側（1368px）で入力欄=min(1368 - 92.4, 1400)=1275.6px、左端=296 + 16 + 46.2=358.2px。
  await page.evaluate(() => (window as unknown as { fixtureNavigate(id: string, path: string): void }).fixtureNavigate(
    "tpl-new-chat",
    "/app",
  ));
  await waitForFrames(page);
  expect(await readRootState(page)).toMatchObject({ layout: "wide", composer: null });
  expect(await boxOf(page, ".input-area-container")).toEqual({ left: 358.2, right: 1633.8, width: 1275.6 });
  expect(await boxOf(page, ".zero-state-container")).toMatchObject({ left: 72, width: 1848 });

  // 会話画面でないページ: 目印、属性、寸法をすべて外す。
  await page.evaluate(() => (window as unknown as { fixtureNavigate(id: string, path: string): void }).fixtureNavigate(
    "tpl-gems",
    "/gems/view",
  ));
  await waitForFrames(page);
  expect(await findExtensionMarks(page)).toEqual([]);
  const popup = await PopupPage.open(context, extensionId, { currentTab: page });
  await expect(popup.tabStatus).toHaveText("This tab: Page not supported");
  await popup.page.close();

  await page.bringToFront();
  await page.evaluate(() => (window as unknown as { fixtureNavigate(id: string, path: string): void }).fixtureNavigate(
    "tpl-conversation-b",
    "/app/1a2b3c4d5e6f7089",
  ));
  await waitForFrames(page);
  expect(await boxOf(page, "#paragraph-b1")).toMatchObject({ left: 156, width: 1400 });
});

test("the popup reports Active, window too narrow, and Standard layout for a Gemini tab", async ({
  context,
  extensionId,
}) => {
  const page = await openGeminiPage(context, extensionId, GEMINI_URLS.conversation);
  const popup = await PopupPage.open(context, extensionId, { currentTab: page });
  await expect(popup.tabStatus).toHaveText("This tab: Active");
  await expect(popup.tabStatus).toHaveAttribute("data-state", "active");
  await expect(popup.siteRow("gemini")).toHaveAttribute("data-current", "true");

  await popup.siteToggle("gemini").uncheck();
  await expect(popup.tabStatus).toHaveText("This tab: Standard layout");
  await popup.page.close();

  await page.setViewportSize({ width: 1000, height: 900 });
  const narrowPopup = await PopupPage.open(context, extensionId, { currentTab: page });
  await narrowPopup.siteToggle("gemini").check();
  await expect(narrowPopup.tabStatus).toHaveText("This tab: Standard layout (window too narrow)");
  await expect(narrowPopup.tabStatus).toHaveAttribute("data-state", "compact");
});
