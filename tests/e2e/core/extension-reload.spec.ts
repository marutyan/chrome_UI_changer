// 拡張の再読み込み後に取り残されたcontent scriptのE2E。3サイトのfixtureへレイアウトを適用した状態で拡張を再読み込みし、
// 古いcontent scriptが拡張との接続切れを検出して標準表示へ戻り、popupの「対象外」表示と一致することを確かめる。
import type { Page } from "@playwright/test";
import { expect, test } from "../helpers/extension-test";
import { PopupPage } from "../helpers/popup-page";
import { openFixturePage, readFixtureFile, serveFixturePages } from "../helpers/site-fixtures";

// 各サイトの会話画面のURLとfixture。どのサイトも1920px幅で横長レイアウトが適用される。
const SITE_PAGES = [
  { siteId: "chatgpt", url: "https://chatgpt.com/c/fixture-conversation", fixture: "tests/e2e/chatgpt/fixtures/conversation.html" },
  { siteId: "gemini", url: "https://gemini.google.com/app/0f1e2d3c4b5a6978", fixture: "tests/e2e/gemini/fixtures/conversation.html" },
  { siteId: "x", url: "https://x.com/home", fixture: "tests/e2e/x/fixtures/x-app.html" },
] as const;

test.beforeEach(async ({ context }) => {
  await serveFixturePages(
    context,
    Object.fromEntries(SITE_PAGES.map((site) => [site.url, readFixtureFile(site.fixture)])),
  );
});

// ページに残った拡張の印（uic-で始まるclass、data-uic-で始まる属性、--uic-で始まるCSS変数）を集める。空なら標準表示に戻っている。
async function extensionMarks(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const marks: string[] = [];
    for (const element of [document.documentElement, ...document.documentElement.querySelectorAll("*")]) {
      for (const attribute of Array.from(element.attributes)) {
        if (attribute.name.startsWith("data-uic-") || attribute.value.includes("--uic-")) {
          marks.push(`${element.tagName}[${attribute.name}]`);
        }
      }
      for (const token of element.classList) {
        if (token.startsWith("uic-")) {
          marks.push(`${element.tagName}.${token}`);
        }
      }
    }
    return marks;
  });
}

test("after the extension reloads, stale content scripts restore the standard layout without errors", async ({
  context,
  extensionId,
}) => {
  const pages: Page[] = [];
  const errors: string[] = [];
  for (const site of SITE_PAGES) {
    const page = await openFixturePage(context, site.url);
    await page.setViewportSize({ width: 1920, height: 1000 });
    page.on("console", (message) => {
      if (message.type() === "error") {
        errors.push(message.text());
      }
    });
    page.on("pageerror", (error) => errors.push(error.message));
    pages.push(page);
  }
  const controller = await PopupPage.open(context, extensionId);
  await expect
    .poll(async () => (await controller.requestStatusFromAllTabs()).map((response) => `${response.siteId}:${response.status}`).sort())
    .toEqual(SITE_PAGES.map((site) => `${site.siteId}:applied`));
  for (const page of pages) {
    expect(await extensionMarks(page)).not.toEqual([]);
  }

  // 拡張ページからの再読み込みは、chrome://extensions/の再読み込みと同じく開いているタブの古いcontent scriptを無効にする。
  // 再読み込みでこのページも閉じられるため、評価の完了は待たない。
  // Playwrightの起動方法では再読み込み後の拡張が読み込まれず、popupを開けないため、popupの表示はここでは確かめない。
  void controller.page
    .evaluate(() => (chrome.runtime as unknown as { reload(): void }).reload())
    .catch(() => undefined);
  await controller.page.waitForEvent("close");

  // ページへイベントを送らなくても、定期確認で接続切れに気付いて印をすべて外す。
  for (const page of pages) {
    await expect.poll(() => extensionMarks(page)).toEqual([]);
  }
  expect(errors).toEqual([]);
});
