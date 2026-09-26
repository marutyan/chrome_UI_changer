// 会話画面でないGeminiのページへレイアウトを誤適用しないことのE2E。
// 設定、Gem管理、サインインの画面はform、textarea、contenteditableを持つが、Geminiの会話や入力欄は持たない。
import { expect, test } from "../helpers/extension-test";
import { PopupPage } from "../helpers/popup-page";
import { GEMINI_URLS, findExtensionMarks, openGeminiPage, serveGeminiFixtures, snapshotDom, waitForFrames } from "./gemini-page";

test.beforeEach(async ({ context }) => {
  await serveGeminiFixtures(context);
});

for (const [name, url] of [
  ["settings", GEMINI_URLS.settings],
  ["Gem manager", GEMINI_URLS.gems],
  ["sign-in", GEMINI_URLS.signin],
] as const) {
  test(`the ${name} page is left untouched and reported as not supported`, async ({ context, extensionId }) => {
    const page = await openGeminiPage(context, extensionId, url);
    const before = await snapshotDom(page);
    expect(await findExtensionMarks(page)).toEqual([]);

    // DOMの変更とリサイズがあっても適用しない。
    await page.evaluate(() => document.body.append(document.createElement("section")));
    await page.setViewportSize({ width: 1600, height: 900 });
    await waitForFrames(page);
    expect(await findExtensionMarks(page)).toEqual([]);
    expect(await snapshotDom(page)).toEqual([...before, "section"]);

    const popup = await PopupPage.open(context, extensionId, { currentTab: page });
    await expect(popup.tabStatus).toHaveText("This tab: Page not supported");
    await expect(popup.tabStatus).toHaveAttribute("data-state", "unavailable");
  });
}
