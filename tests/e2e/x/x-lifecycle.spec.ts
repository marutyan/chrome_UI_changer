// XのON/OFF、popupの状態表示、SPA遷移、無限スクロール、初回描画の遅れ、主カラムのない画面とモーダルのE2E。
import { expect, test } from "../helpers/extension-test";
import { PopupPage } from "../helpers/popup-page";
import {
  COLUMN_SELECTORS,
  X_PATHS,
  boxes,
  collectExtensionErrors,
  domSnapshot,
  expectLayoutMode,
  extensionMarks,
  fixtureCall,
  hasHorizontalScroll,
  openController,
  openX,
  serveXFixture,
  setXEnabled,
  settle,
} from "./x-fixture";
import type { Page } from "@playwright/test";

test.beforeEach(async ({ context }) => {
  await serveXFixture(context);
});

// main内のツイートのうち、uic-x-tweetが付いていないものの数。0ならタグ付けが追従している。
async function untaggedTweets(page: Page): Promise<number> {
  return page.locator('main article[data-testid="tweet"]:not(.uic-x-tweet)').count();
}

test("popupでOFFにすると元のDOM（属性・class・style）へ完全に戻り、ONで再び適用する", async ({ context, extensionId }) => {
  const controller = await openController(context, extensionId);
  await setXEnabled(controller, false);
  const page = await openX(context, controller, `https://x.com${X_PATHS.status}`, { width: 1920 });
  const errors = collectExtensionErrors(page);
  const pristine = await domSnapshot(page);
  expect(await extensionMarks(page)).toEqual([]);

  const popup = await PopupPage.open(context, extensionId, { currentTab: page });
  await expect(popup.siteRow("x")).toHaveAttribute("data-current", "true");
  await expect(popup.tabStatus).toHaveText("This tab: Standard layout");

  await popup.siteToggle("x").check();
  await expect(popup.tabStatus).toHaveText("This tab: Active");
  await expect(popup.tabStatus).toHaveAttribute("data-state", "active");
  await expectLayoutMode(page, "wide");
  expect(await extensionMarks(page)).toContain("DIV.uic-x-status-detail");

  await popup.siteToggle("x").uncheck();
  await expect(popup.tabStatus).toHaveText("This tab: Standard layout");
  await page.bringToFront();
  expect(await extensionMarks(page)).toEqual([]);
  expect(await domSnapshot(page)).toBe(pristine);

  await popup.siteToggle("x").check();
  await expect(popup.tabStatus).toHaveText("This tab: Active");
  await expectLayoutMode(page, "wide");
  expect(errors).toEqual([]);
});

test("popupは画面が狭いときに標準表示（window too narrow）と表示する", async ({ context, extensionId }) => {
  const controller = await openController(context, extensionId);
  const page = await openX(context, controller, `https://twitter.com${X_PATHS.home}`, { width: 1050 });
  await expectLayoutMode(page, "compact");
  const popup = await PopupPage.open(context, extensionId, { currentTab: page });
  await expect(popup.tabStatus).toHaveText("This tab: Standard layout (window too narrow)");
  await expect(popup.tabStatus).toHaveAttribute("data-state", "compact");
});

test("ON/OFFを素早く何度も切り替えても、OFFで痕跡が残らず、ONで監視が1つだけ働く", async ({ context, extensionId }) => {
  const controller = await openController(context, extensionId);
  await setXEnabled(controller, false);
  const page = await openX(context, controller, `https://x.com${X_PATHS.home}`, { width: 1920 });
  const errors = collectExtensionErrors(page);
  const pristine = await domSnapshot(page);

  // 保存を待たずに30回書き込み、変更通知を立て続けに届ける。最後はOFF。
  await controller.page.evaluate(async () => {
    const writes: Promise<void>[] = [];
    for (let index = 0; index < 30; index++) {
      writes.push(chrome.storage.local.set({ "layoutEnabled.x": index % 2 === 0 }));
    }
    writes.push(chrome.storage.local.set({ "layoutEnabled.x": false }));
    await Promise.all(writes);
  });
  await page.bringToFront();
  await expect.poll(() => extensionMarks(page)).toEqual([]);
  expect(await domSnapshot(page)).toBe(pristine);

  // OFFの間は監視もtimerも残っていない: DOM変更、遷移、リサイズの後も何も付かない。
  await fixtureCall(page, "appendCells", 3);
  await fixtureCall(page, "navigate", X_PATHS.status);
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.waitForTimeout(500);
  expect(await extensionMarks(page)).toEqual([]);

  await setXEnabled(controller, true);
  await expectLayoutMode(page, "wide");
  await fixtureCall(page, "appendCells", 3);
  await expect.poll(() => untaggedTweets(page)).toBe(0);
  expect(errors).toEqual([]);
});

test("SPA遷移（ホーム→詳細→プロフィール→検索→設定→DM→ホーム）に追従する", async ({ context, extensionId }) => {
  const controller = await openController(context, extensionId);
  const page = await openX(context, controller, `https://x.com${X_PATHS.home}`, { width: 1920 });
  const errors = collectExtensionErrors(page);
  await expectLayoutMode(page, "wide");
  const primary = page.locator('[data-testid="primaryColumn"]');

  // 主カラムとサイドバーがある画面: 適用し、ツイートを全部タグ付けし、重なりと横スクロールがない。
  const expectTimelinePage = async (label: string) => {
    await expectLayoutMode(page, "wide");
    await expect.poll(() => untaggedTweets(page), label).toBe(0);
    const { navFixed, primary: primaryBox, sidebar } = await boxes(page, COLUMN_SELECTORS);
    expect(navFixed!.right, label).toBeLessThanOrEqual(primaryBox!.left);
    expect(sidebar?.width, label).toBe(350);
    expect(sidebar!.left - primaryBox!.right, label).toBe(30);
    expect(await hasHorizontalScroll(page), label).toBe(false);
  };

  await fixtureCall(page, "navigate", X_PATHS.status);
  await expect(primary).toHaveClass(/uic-x-status-detail/);
  await expectTimelinePage("status");

  await fixtureCall(page, "navigate", X_PATHS.profile);
  await expect(primary).not.toHaveClass(/uic-x-status-detail/);
  await expectTimelinePage("profile");
  expect((await boxes(page, { avatar: '[data-testid="UserAvatar-Container-fixture_user0"]' })).avatar?.width).toBe(134);

  await fixtureCall(page, "navigate", X_PATHS.search);
  await expectTimelinePage("search");

  // 設定: サイドバーがなく、詳細のsectionはXの600pxのまま、主カラムだけが伸びる。
  await fixtureCall(page, "navigate", X_PATHS.settings);
  await expect(page.locator('[data-testid="sidebarColumn"]')).toHaveCount(0);
  await expectLayoutMode(page, "wide");
  const settings = await boxes(page, { primary: COLUMN_SELECTORS.primary, detail: '[data-fixture="settings-detail"]' });
  expect(settings.detail?.width).toBe(600);
  expect(settings.detail!.left - settings.primary!.right).toBe(30);
  expect(await hasHorizontalScroll(page)).toBe(false);

  // DM: 主カラムがないため、何も付けない（標準表示）。
  await fixtureCall(page, "navigate", X_PATHS.messages);
  await expect.poll(() => extensionMarks(page)).toEqual([]);
  const dmPopup = await PopupPage.open(context, extensionId, { currentTab: page });
  await expect(dmPopup.tabStatus).toHaveText("This tab: Page not supported");
  await dmPopup.page.close();
  await page.bringToFront();

  await fixtureCall(page, "navigate", X_PATHS.home);
  await expect(page.locator('[data-testid="primaryColumn"]')).not.toHaveClass(/uic-x-status-detail/);
  await expectTimelinePage("home");
  expect(errors).toEqual([]);
});

test("無限スクロールで追加されたセルのツイートもタグ付けする", async ({ context, extensionId }) => {
  const controller = await openController(context, extensionId);
  const page = await openX(context, controller, `https://x.com${X_PATHS.home}`, { width: 1920 });
  await expectLayoutMode(page, "wide");
  expect(await untaggedTweets(page)).toBe(0);
  for (let round = 0; round < 3; round++) {
    await fixtureCall(page, "appendCells", 5);
    await page.mouse.wheel(0, 3000);
  }
  expect(await page.locator("main article[data-testid=tweet]").count()).toBe(25);
  await expect.poll(() => untaggedTweets(page)).toBe(0);
  expect(await hasHorizontalScroll(page)).toBe(false);
});

test("サイドバーが消えたり戻ったりしても表示モードが追従する", async ({ context, extensionId }) => {
  const controller = await openController(context, extensionId);
  const page = await openX(context, controller, `https://x.com${X_PATHS.home}`, { width: 1050 });
  await expectLayoutMode(page, "compact");
  await fixtureCall(page, "setSidebarHidden", true);
  // サイドバーなし: 利用可能幅 1050 - 108 = 942px。
  await expectLayoutMode(page, "wide");
  await fixtureCall(page, "setSidebarHidden", false);
  await expectLayoutMode(page, "compact");
});

test("content scriptの開始後にアプリ全体が1回で描画されても適用する", async ({ context, extensionId }) => {
  const controller = await openController(context, extensionId);
  const page = await openX(context, controller, `https://x.com${X_PATHS.homeManualRender}`, { width: 1920 });
  // 読み込み中の画面（mainも主カラムもない）では何もしない。
  expect(await extensionMarks(page)).toEqual([]);
  await fixtureCall(page, "renderApp");
  await expectLayoutMode(page, "wide");
  await expect.poll(() => untaggedTweets(page)).toBe(0);
});

test("ログイン画面とDMを直接開いても何も付けない", async ({ context, extensionId }) => {
  const controller = await openController(context, extensionId);
  for (const path of [X_PATHS.login, X_PATHS.messages]) {
    const page = await openX(context, controller, `https://x.com${path}`, { width: 1920 });
    await page.waitForTimeout(300);
    expect(await extensionMarks(page), path).toEqual([]);
    const [response] = (await controller.requestStatusFromAllTabs()).filter((item) => item.siteId === "x");
    expect(response, path).toEqual({ siteId: "x", enabled: true, status: "unavailable" });
    await page.close();
  }
});

test("投稿作成と画像ビューアのモーダルの寸法をOFF時と同じに保つ", async ({ context, extensionId }) => {
  const controller = await openController(context, extensionId);
  const modals: { path: string; selectors: Record<string, string> }[] = [
    {
      path: X_PATHS.compose,
      selectors: {
        dialog: '[data-fixture="compose-dialog"]',
        textarea: '#layers [data-testid="tweetTextarea_0"]',
        toolbar: '#layers [data-testid="toolBar"]',
        avatar: '#layers [data-testid^="UserAvatar-Container"]',
      },
    },
    {
      path: X_PATHS.photo,
      selectors: {
        dialog: '[data-fixture="photo-dialog"]',
        image: '[data-fixture="photo-viewer-image"]',
        panel: '[data-fixture="photo-side-panel"]',
        tweet: '[data-fixture="photo-side-panel"] article',
        actions: '[data-fixture="photo-side-panel"] [role="group"]',
      },
    },
  ];
  for (const modal of modals) {
    await setXEnabled(controller, false);
    const page = await openX(context, controller, `https://x.com${modal.path}`, { width: 1920 });
    const off = await boxes(page, modal.selectors);
    for (const [name, box] of Object.entries(off)) {
      expect(box, `${modal.path} ${name}`).not.toBeNull();
    }
    await setXEnabled(controller, true);
    // 背後のタイムラインには適用する。
    await expectLayoutMode(page, "wide");
    await settle(page);
    expect(await boxes(page, modal.selectors), modal.path).toEqual(off);
    expect(await hasHorizontalScroll(page), modal.path).toBe(false);
    await page.close();
  }
});
