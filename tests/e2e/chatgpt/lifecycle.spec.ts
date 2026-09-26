// ChatGPTのON/OFF、SPA遷移、対象外の画面、popupの状態表示を、拡張を読み込んだChromiumで確かめる。
import { expect, test } from "../helpers/extension-test";
import { PopupPage } from "../helpers/popup-page";
import {
  CHATGPT_URLS,
  documentSnapshot,
  expectBox,
  expectLayoutMode,
  extensionTraces,
  measure,
  openChatGpt,
  replaceWithTemplate,
  serveChatGptFixtures,
  setChatGptEnabled,
  waitForFrames,
} from "./chatgpt-fixture";
import type { Page } from "@playwright/test";

// mainが1340px（ウィンドウ1600px、サイドバー260px）のときの会話列の内側の位置と幅。本文もコードもこの列にそろう。
// キャンバス = 1340 − 2 × 33.5 = 1273px、左端 = 260 + (1340 − 1273) / 2 = 293.5px。
const COLUMN_AT_1600 = { left: 293.5, width: 1273 };

// ページのconsoleエラーと未処理の例外を集める。content scriptの失敗もconsole.errorとして届く。
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

// popupのページからchrome.storageを直接書き、ON/OFFを待たずに連続で切り替える。最後の値がenabledになる。
async function toggleRapidly(popup: PopupPage, times: number, enabled: boolean): Promise<void> {
  await popup.page.evaluate(
    async ({ count, last }) => {
      const writes: Promise<void>[] = [];
      for (let index = 0; index < count; index++) {
        // 最後の書き込みがlastになるよう、偶奇で交互に切り替える。
        writes.push(chrome.storage.local.set({ "layoutEnabled.chatgpt": (count - 1 - index) % 2 === 0 ? last : !last }));
      }
      await Promise.all(writes);
    },
    { count: times, last: enabled },
  );
}

test.beforeEach(async ({ context }) => {
  await serveChatGptFixtures(context);
});

test("OFF from the popup restores the original DOM exactly and ON applies the layout again", async ({ context, extensionId }) => {
  // 先にOFFを保存してから開き、拡張が何もしていない元のDOMを記録する。
  const setup = await PopupPage.open(context, extensionId);
  await setChatGptEnabled(setup, false);
  const page = await openChatGpt(context, CHATGPT_URLS.conversation);
  const errors = collectErrors(page);
  const original = await documentSnapshot(page);
  expect(await extensionTraces(page)).toEqual([]);
  const standardText = await measure(page, "#long-paragraph");

  const popup = await PopupPage.open(context, extensionId, { currentTab: page });
  await setChatGptEnabled(popup, true);
  await expectLayoutMode(page, "wide");
  expect(await documentSnapshot(page)).not.toBe(original);
  expectBox(await measure(page, "#long-paragraph"), COLUMN_AT_1600, "text while ON");
  await expect(popup.tabStatus).toHaveText("This tab: Active");

  await setChatGptEnabled(popup, false);
  await expectLayoutMode(page, null);
  expect(await documentSnapshot(page)).toBe(original);
  expectBox(await measure(page, "#long-paragraph"), standardText, "text after OFF");
  await expect(popup.tabStatus).toHaveText("This tab: Standard layout");

  await setChatGptEnabled(popup, true);
  await expectLayoutMode(page, "wide");
  expectBox(await measure(page, "#long-paragraph"), COLUMN_AT_1600, "text after ON again");
  expectBox(await measure(page, "#code-block"), COLUMN_AT_1600, "code after ON again");
  expect(errors).toEqual([]);
});

test("rapid ON/OFF switching settles on the last value without leftovers or errors", async ({ context, extensionId }) => {
  const setup = await PopupPage.open(context, extensionId);
  await setChatGptEnabled(setup, false);
  const page = await openChatGpt(context, CHATGPT_URLS.conversation);
  const errors = collectErrors(page);
  const original = await documentSnapshot(page);

  await toggleRapidly(setup, 31, true);
  await page.bringToFront();
  await expectLayoutMode(page, "wide");
  await waitForFrames(page);
  expectBox(await measure(page, "#long-paragraph"), COLUMN_AT_1600, "text after rapid switching");
  // 監視が1つだけ動いていれば、Reactが足した会話列が次のフレームで1回だけ印を付けられる。
  await page.evaluate(() => {
    const column = Object.assign(document.createElement("div"), { id: "after-rapid" });
    column.setAttribute("data-thread-user-message-navigation-content", "true");
    document.querySelector(".thread-content")!.append(column);
  });
  await waitForFrames(page);
  expect(await page.locator("#after-rapid").getAttribute("class")).toBe("uic-chatgpt-thread");

  await page.evaluate(() => document.getElementById("after-rapid")!.remove());
  await toggleRapidly(setup, 30, false);
  await expectLayoutMode(page, null);
  await page.bringToFront();
  await waitForFrames(page);
  expect(await documentSnapshot(page)).toBe(original);
  // OFFの後は監視が止まっており、DOMが変わっても印は付かない。
  await page.evaluate(() => {
    const column = Object.assign(document.createElement("div"), { id: "after-off" });
    column.setAttribute("data-thread-user-message-navigation-content", "true");
    document.querySelector(".thread-content")!.append(column);
  });
  await waitForFrames(page, 3);
  expect(await extensionTraces(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test("SPA navigation follows conversations, leaves no marks on other pages, and follows a replaced main", async ({ context }) => {
  const page = await openChatGpt(context, CHATGPT_URLS.conversation);
  await page.bringToFront();
  const errors = collectErrors(page);
  await expectLayoutMode(page, "wide");
  const conversationMain = await page.evaluate(() => document.querySelector("main")!.innerHTML);

  // 別の会話へ移る。Reactが会話の一覧を描き替える動きを再現する。
  await replaceWithTemplate(page, "#conversation-turns", "second-conversation-turns", "/c/fixture-second");
  await waitForFrames(page);
  expectBox(await measure(page, "#second-paragraph"), COLUMN_AT_1600, "second conversation text");
  expectBox(await measure(page, "#second-code"), COLUMN_AT_1600, "second conversation code");

  // GPT一覧へ移る。mainの中身がターンも会話画面の入力欄もない画面に替わる。
  await replaceWithTemplate(page, "main", "gpts-main-content", "/gpts");
  await expectLayoutMode(page, null);
  expect(await extensionTraces(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.getAttribute("style"))).toBe("color-scheme: dark;");

  // 会話へ戻る。
  await page.evaluate((html) => {
    history.pushState({}, "", "/c/fixture-conversation");
    document.querySelector("main")!.innerHTML = html;
  }, conversationMain.replace(/ ?uic-chatgpt-[\w-]+/g, ""));
  await expectLayoutMode(page, "wide");
  await waitForFrames(page);
  expectBox(await measure(page, "#long-paragraph"), COLUMN_AT_1600, "text after coming back");

  // main要素ごと新しい要素に替わった後も、ウィンドウ幅の変化に追従する。
  await page.evaluate(() => {
    const oldMain = document.querySelector("main")!;
    const newMain = oldMain.cloneNode(true) as HTMLElement;
    oldMain.replaceWith(newMain);
  });
  await waitForFrames(page);
  await page.setViewportSize({ width: 1200, height: 900 });
  await expectLayoutMode(page, "compact");
  await page.setViewportSize({ width: 2200, height: 900 });
  await expectLayoutMode(page, "wide");
  await expect.poll(async () => (await measure(page, "#long-paragraph")).width).toBeCloseTo(1680, 0);
  expect(errors).toEqual([]);
});

test("pages without a conversation are left exactly as they are", async ({ context, extensionId }) => {
  const setup = await PopupPage.open(context, extensionId);
  for (const url of [CHATGPT_URLS.newChat, CHATGPT_URLS.gpts, CHATGPT_URLS.library, CHATGPT_URLS.login]) {
    await setChatGptEnabled(setup, false);
    const page = await openChatGpt(context, url);
    const original = await documentSnapshot(page);

    await setChatGptEnabled(setup, true);
    await page.bringToFront();
    await waitForFrames(page, 3);

    expect(await documentSnapshot(page), url).toBe(original);
    const popup = await PopupPage.open(context, extensionId, { currentTab: page });
    await expect(popup.tabStatus, url).toHaveText("This tab: Page not supported");
    await popup.page.close();
    await page.close();
  }
});

test("the settings dialog opened over a conversation is not changed", async ({ context }) => {
  const page = await openChatGpt(context, CHATGPT_URLS.conversation);
  await page.bringToFront();
  await expectLayoutMode(page, "wide");

  await page.evaluate(() => {
    history.pushState({}, "", "/c/fixture-conversation#settings/Personalization");
    const dialog = (document.getElementById("settings-dialog") as HTMLTemplateElement).content.cloneNode(true);
    document.body.append(dialog);
  });
  await waitForFrames(page);

  expect(await extensionTraces(page, "#settings-dialog")).toEqual([]);
  const withLayout = await measure(page, "#settings-dialog");
  await page.evaluate(() => document.documentElement.removeAttribute("data-uic-chatgpt-layout"));
  const withoutLayout = await measure(page, "#settings-dialog");
  expect(withLayout).toEqual(withoutLayout);
});

test("popup shows Active, window too narrow, and Page not supported for this tab", async ({ context, extensionId }) => {
  const page = await openChatGpt(context, CHATGPT_URLS.conversation, 1600);
  let popup = await PopupPage.open(context, extensionId, { currentTab: page });
  await expect(popup.tabStatus).toHaveText("This tab: Active");
  await expect(popup.tabStatus).toHaveAttribute("data-state", "active");
  await popup.page.close();

  await page.bringToFront();
  await page.setViewportSize({ width: 1200, height: 900 });
  await expectLayoutMode(page, "compact");
  popup = await PopupPage.open(context, extensionId, { currentTab: page });
  await expect(popup.tabStatus).toHaveText("This tab: Standard layout (window too narrow)");
  await expect(popup.tabStatus).toHaveAttribute("data-state", "compact");
  await popup.page.close();

  await page.bringToFront();
  await page.setViewportSize({ width: 1600, height: 900 });
  await replaceWithTemplate(page, "main", "gpts-main-content", "/gpts");
  await expectLayoutMode(page, null);
  popup = await PopupPage.open(context, extensionId, { currentTab: page });
  await expect(popup.tabStatus).toHaveText("This tab: Page not supported");
  await expect(popup.tabStatus).toHaveAttribute("data-state", "unavailable");
});
