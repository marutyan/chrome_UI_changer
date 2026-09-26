// 共通基盤のE2E。サイトの画面構造に依存せず、拡張の読み込み、content scriptの応答、popupの保存と状態表示を確かめる。
import { expect, test } from "../helpers/extension-test";
import { PopupPage } from "../helpers/popup-page";
import { minimalFixtureHtml, openFixturePage, serveFixturePages } from "../helpers/site-fixtures";

// サイトごとのfixture URLと、そのURLで応答すべきサイト。twitter.comはXのcontent scriptが担当する。
const SITE_URLS = [
  { url: "https://chatgpt.com/c/fixture", siteId: "chatgpt" },
  { url: "https://gemini.google.com/app/fixture", siteId: "gemini" },
  { url: "https://x.com/home", siteId: "x" },
  { url: "https://twitter.com/home", siteId: "x" },
] as const;

// どのサイトにも当てはまらないURL。content scriptが注入されないことを確かめる。
const UNSUPPORTED_URL = "https://example.com/";

test.beforeEach(async ({ context }) => {
  await serveFixturePages(
    context,
    Object.fromEntries(
      [...SITE_URLS.map((site) => site.url), UNSUPPORTED_URL].map((url) => [url, minimalFixtureHtml(url)]),
    ),
  );
});

test("each site's content script is injected only on its URLs and answers status requests", async ({
  context,
  extensionId,
}) => {
  for (const site of SITE_URLS) {
    await openFixturePage(context, site.url);
  }
  await openFixturePage(context, UNSUPPORTED_URL);
  const popup = await PopupPage.open(context, extensionId);

  const responses = await popup.requestStatusFromAllTabs();
  expect(responses.map((response) => response.siteId).sort()).toEqual(
    SITE_URLS.map((site) => site.siteId).sort(),
  );
  // fixtureは最小限のHTMLで各サイトの対象画面を含まないため、既定のONでも"unavailable"を返す。
  for (const response of responses) {
    expect(response).toMatchObject({ enabled: true, status: "unavailable" });
  }
});

test("popup lists the three sites and saves ON/OFF per site", async ({ context, extensionId }) => {
  const popup = await PopupPage.open(context, extensionId);

  await expect(popup.siteRows).toHaveCount(3);
  await expect(popup.siteRow("chatgpt")).toContainText("ChatGPT");
  await expect(popup.siteRow("chatgpt")).toContainText("chatgpt.com");
  await expect(popup.siteRow("gemini")).toContainText("gemini.google.com");
  await expect(popup.siteRow("x")).toContainText("x.com / twitter.com");
  for (const siteId of ["chatgpt", "gemini", "x"]) {
    await expect(popup.siteToggle(siteId)).toBeChecked();
  }
  await expect(popup.tabStatus).toHaveText("This tab is not a supported site");

  await popup.siteToggle("gemini").uncheck();
  await expect.poll(() => popup.readStoredValues()).toEqual({ "layoutEnabled.gemini": false });

  const reopened = await PopupPage.open(context, extensionId);
  await expect(reopened.siteToggle("chatgpt")).toBeChecked();
  await expect(reopened.siteToggle("gemini")).not.toBeChecked();
  await expect(reopened.siteToggle("x")).toBeChecked();
});

test("popup reports the current site tab and switches it without reloading the page", async ({
  context,
  extensionId,
}) => {
  const sitePage = await openFixturePage(context, "https://chatgpt.com/c/fixture");
  const popup = await PopupPage.open(context, extensionId, { currentTab: sitePage });

  await expect(popup.tabStatus).toHaveText("This tab: Page not supported");
  await expect(popup.tabStatus).toHaveAttribute("data-state", "unavailable");
  await expect(popup.siteRow("chatgpt")).toHaveAttribute("data-current", "true");
  await expect(popup.siteRow("x")).not.toHaveAttribute("data-current", "true");

  // タブの再読み込みを検出するため、ページ側のwindowへ目印を置く。
  await sitePage.evaluate(() => {
    (window as unknown as { fixtureMarker: string }).fixtureMarker = "kept";
  });

  await popup.siteToggle("chatgpt").uncheck();
  await expect(popup.tabStatus).toHaveText("This tab: Standard layout");
  await expect(popup.tabStatus).toHaveAttribute("data-state", "standard");

  await popup.siteToggle("chatgpt").check();
  await expect(popup.tabStatus).toHaveText("This tab: Page not supported");
  expect(await sitePage.evaluate(() => (window as unknown as { fixtureMarker?: string }).fixtureMarker)).toBe(
    "kept",
  );
});
