// popupの見た目と操作のE2E。拡張を読み込んだChromiumでpopupを開き、寸法、ロゴ、行とキーボードでの切り替え、
// 現在タブの強調、状態の点の色、ライト/ダークでの文字とスイッチのコントラスト、はみ出しがないことを実測する。
import type { Page } from "@playwright/test";
import { expect, test } from "../helpers/extension-test";
import { PopupPage } from "../helpers/popup-page";
import { minimalFixtureHtml, openFixturePage, serveFixturePages } from "../helpers/site-fixtures";

// スクリーンショットの保存先を環境変数で変えるために使う。@types/nodeを追加しないため、使う分だけを宣言する。
declare const process: { env: Record<string, string | undefined> };

const CHATGPT_URL = "https://chatgpt.com/c/fixture";

// popupの幅。Chromeはbodyの幅をpopupの幅にする。
const POPUP_WIDTH = 320;

// WCAGのコントラスト比の下限。文字は4.5:1、スイッチや点のような文字でない部品は3:1。
const TEXT_CONTRAST_MIN = 4.5;
const NON_TEXT_CONTRAST_MIN = 3;

test.beforeEach(async ({ context }) => {
  await serveFixturePages(context, { [CHATGPT_URL]: minimalFixtureHtml(CHATGPT_URL) });
});

// popupを実際のpopupと同じ幅の窓で開く。窓の幅をpopupの幅にそろえ、横スクロールが出るかを実測できるようにする。
async function openPopupAtPopupWidth(
  ...args: Parameters<typeof PopupPage.open>
): Promise<PopupPage> {
  const popup = await PopupPage.open(...args);
  await popup.page.setViewportSize({ width: POPUP_WIDTH, height: 400 });
  return popup;
}

// 色の文字列（rgb()またはrgba()）をRGBAの数値へ変える。getComputedStyleはトークンの16進数をこの形で返す。
function parseRgba(color: string): [number, number, number, number] {
  const match = /^rgba?\(([^)]+)\)$/.exec(color.trim());
  if (match?.[1] === undefined) {
    throw new Error(`Unsupported color format: ${color}`);
  }
  const [r = 0, g = 0, b = 0, a = 1] = match[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return [r, g, b, a];
}

// WCAG 2.xの相対輝度とコントラスト比。半透明の色は使っていないため、透明度は考えない。
function contrastRatio(foreground: string, background: string): number {
  const luminance = (color: string): number => {
    const [r, g, b] = parseRgba(color).map((channel) => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
  };
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05);
}

// popupの部品1つ分の実際の色。foregroundは文字色または部品の塗り、backgroundはその後ろに見えている背景色。
interface MeasuredColor {
  label: string;
  foreground: string;
  background: string;
}

// 文字（text）と、スイッチの溝（ON/OFF両方）とフッターの点（nonText）の色を集める。
// 背景は透明な要素を飛ばして、実際に見えている祖先の背景色を使う。
async function measureColors(page: Page): Promise<{ text: MeasuredColor[]; nonText: MeasuredColor[] }> {
  return page.evaluate(() => {
    const visibleBackground = (element: Element | null): string => {
      for (let current = element; current !== null; current = current.parentElement) {
        const color = getComputedStyle(current).backgroundColor;
        if (color !== "rgba(0, 0, 0, 0)" && color !== "transparent") {
          return color;
        }
      }
      return "rgb(255, 255, 255)";
    };
    const siteOf = (element: Element): string =>
      element.closest("[data-site-id]")?.getAttribute("data-site-id") ?? "popup";
    const textSelectors = [
      ".popup-title",
      ".popup-sub",
      "[data-site-id] .site-name",
      "[data-site-id] .site-host",
      '[data-site-id][data-current="true"] .site-badge',
      "#tab-status",
    ];
    const text = textSelectors.flatMap((selector) =>
      [...document.querySelectorAll(selector)].map((element) => ({
        label: `${selector} in ${siteOf(element)}`,
        foreground: getComputedStyle(element).color,
        background: visibleBackground(element),
      })),
    );
    const tracks = [...document.querySelectorAll("[data-site-id] .site-switch-track")].map((track) => {
      const checked = track.parentElement?.querySelector<HTMLInputElement>('input[data-field="toggle"]')?.checked;
      return {
        label: `switch ${checked === true ? "on" : "off"} in ${siteOf(track)}`,
        foreground: getComputedStyle(track).backgroundColor,
        background: visibleBackground(track.parentElement),
      };
    });
    const status = document.getElementById("tab-status");
    const dot =
      status === null
        ? []
        : [
            {
              label: "status dot",
              foreground: getComputedStyle(status, "::before").backgroundColor,
              background: visibleBackground(status),
            },
          ];
    return { text, nonText: [...tracks, ...dot] };
  });
}

// popupのCSSトークンを実際の色（rgb()）へ解決する。点の色の期待値をCSSの値から取り、値を重複して書かないために使う。
async function resolveToken(page: Page, token: string): Promise<string> {
  return page.evaluate((name) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${name})`;
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, token);
}

// スクリーンショットの保存先。POPUP_SCREENSHOT_DIRがあればそこへ、なければこのテストの出力フォルダへ保存する。
function screenshotPath(fileName: string): string {
  const directory = process.env.POPUP_SCREENSHOT_DIR;
  return directory === undefined ? test.info().outputPath(fileName) : `${directory}/${fileName}`;
}

test("popup is 320px wide with the header, three logo rows, and no clipped text", async ({
  context,
  extensionId,
}) => {
  const popup = await openPopupAtPopupWidth(context, extensionId);
  const { page } = popup;

  await expect(page.locator(".popup-title")).toHaveText("UI Changer");
  await expect(page.locator(".popup-sub")).toHaveText("Wide layouts for large screens");
  expect(await page.evaluate(() => document.body.getBoundingClientRect().width)).toBe(POPUP_WIDTH);

  // 見出しのアイコンと、各行のロゴが読み込まれている。ロゴはSITE_DEFINITIONSのlogoPathを指す。
  const images = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLImageElement>(".popup-icon, [data-site-id] img[data-field='logo']")].map(
      (image) => ({ src: image.getAttribute("src"), loaded: image.complete && image.naturalWidth > 0 }),
    ),
  );
  expect(images).toEqual([
    { src: "icons/app-icon.svg", loaded: true },
    { src: "icons/sites/openai.svg", loaded: true },
    { src: "icons/sites/googlegemini.svg", loaded: true },
    { src: "icons/sites/x.svg", loaded: true },
  ]);

  // 横スクロールがなく、どの文字も自分の箱とpopupの幅からはみ出していない。
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    const bodyRight = document.body.getBoundingClientRect().right;
    const clipped = [
      ...document.querySelectorAll<HTMLElement>(
        ".popup-title, .popup-sub, .site-row-label, .site-name, .site-host, .site-badge, #tab-status",
      ),
    ]
      .filter((element) => element.getClientRects().length > 0)
      .filter(
        (element) =>
          element.scrollWidth > element.clientWidth || element.getBoundingClientRect().right > bodyRight,
      )
      .map((element) => element.className || element.id);
    return { pageScrolls: root.scrollWidth > root.clientWidth, clipped };
  });
  expect(overflow).toEqual({ pageScrolls: false, clipped: [] });
});

test("manifest icons load at their declared pixel sizes", async ({ context, extensionId }) => {
  const popup = await PopupPage.open(context, extensionId);
  const sizes = await popup.page.evaluate(async () => {
    const { icons } = (await (await fetch("manifest.json")).json()) as { icons: Record<string, string> };
    return Promise.all(
      Object.entries(icons).map(async ([size, path]) => {
        const image = new Image();
        image.src = path;
        await image.decode();
        return [size, image.naturalWidth, image.naturalHeight];
      }),
    );
  });
  expect(sizes).toEqual([
    ["16", 16, 16],
    ["32", 32, 32],
    ["48", 48, 48],
    ["128", 128, 128],
  ]);
});

test("clicking anywhere on a row toggles the site and saves it", async ({ context, extensionId }) => {
  const popup = await openPopupAtPopupWidth(context, extensionId);
  const row = popup.siteRow("gemini");

  await row.locator(".site-name").click();
  await expect(popup.siteToggle("gemini")).not.toBeChecked();
  await expect.poll(() => popup.readStoredValues()).toEqual({ "layoutEnabled.gemini": false });

  await row.locator(".site-logo-tile").click();
  await expect(popup.siteToggle("gemini")).toBeChecked();
  await expect.poll(() => popup.readStoredValues()).toEqual({ "layoutEnabled.gemini": true });

  await row.locator(".site-host").click();
  await expect(popup.siteToggle("gemini")).not.toBeChecked();
  await expect(popup.siteToggle("chatgpt")).toBeChecked();
  await expect(popup.siteToggle("x")).toBeChecked();
});

test("switches are reachable with Tab, show a focus ring, and toggle with Space", async ({
  context,
  extensionId,
}) => {
  const popup = await openPopupAtPopupWidth(context, extensionId);
  const { page } = popup;

  await page.keyboard.press("Tab");
  await expect(popup.siteToggle("chatgpt")).toBeFocused();
  const ring = await popup
    .siteRow("chatgpt")
    .locator(".site-switch-track")
    .evaluate((track) => getComputedStyle(track).outlineStyle);
  expect(ring).toBe("solid");

  await page.keyboard.press("Space");
  await expect(popup.siteToggle("chatgpt")).not.toBeChecked();
  await expect.poll(() => popup.readStoredValues()).toEqual({ "layoutEnabled.chatgpt": false });

  await page.keyboard.press("Tab");
  await expect(popup.siteToggle("gemini")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(popup.siteToggle("gemini")).not.toBeChecked();
  await expect
    .poll(() => popup.readStoredValues())
    .toEqual({ "layoutEnabled.chatgpt": false, "layoutEnabled.gemini": false });
});

test("the current tab's row is tinted and shows the This tab badge", async ({ context, extensionId }) => {
  const sitePage = await openFixturePage(context, CHATGPT_URL);
  const popup = await openPopupAtPopupWidth(context, extensionId, { currentTab: sitePage });

  await expect(popup.siteRow("chatgpt")).toHaveAttribute("data-current", "true");
  await expect(popup.siteRow("chatgpt").locator(".site-badge")).toBeVisible();
  await expect(popup.siteRow("chatgpt").locator(".site-badge")).toHaveText("This tab");
  for (const siteId of ["gemini", "x"]) {
    await expect(popup.siteRow(siteId).locator(".site-badge")).toBeHidden();
  }
  // バッジは行のラベル（スイッチの読み上げ名）に含まれ、現在タブのサイトであることが支援技術にも伝わる。
  await expect(popup.page.getByRole("switch", { name: /ChatGPT\s+This tab/ })).toBeVisible();

  const backgrounds = await popup.page.evaluate(() =>
    [...document.querySelectorAll("[data-site-id] .site-row-label")].map(
      (label) => getComputedStyle(label).backgroundColor,
    ),
  );
  expect(backgrounds[0]).toBe(await resolveToken(popup.page, "--accent-soft"));
  expect(backgrounds.slice(1)).toEqual(["rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0)"]);
});

test("the footer dot color follows data-state", async ({ context, extensionId }) => {
  const popup = await PopupPage.open(context, extensionId);
  const { page } = popup;
  // 仮実装のサイトではactiveとcompactを実際に作れないため、#tab-statusのdata-stateを直接変えてCSSの対応だけを確かめる。
  const expectedToken: Record<string, string> = {
    checking: "--off",
    active: "--on",
    standard: "--off",
    compact: "--warn",
    unavailable: "--off",
    unsupported: "--off",
  };
  for (const [state, token] of Object.entries(expectedToken)) {
    const dotColor = await popup.tabStatus.evaluate((status, value) => {
      status.dataset.state = value;
      return getComputedStyle(status, "::before").backgroundColor;
    }, state);
    expect(dotColor, `dot color for ${state}`).toBe(await resolveToken(page, token));
  }
  // 点の色は3種類に分かれている。
  const distinct = new Set(await Promise.all(["--on", "--off", "--warn"].map((token) => resolveToken(page, token))));
  expect(distinct.size).toBe(3);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`text and switches keep readable contrast in ${colorScheme} mode`, async ({ context, extensionId }) => {
    const sitePage = await openFixturePage(context, CHATGPT_URL);
    const popup = await openPopupAtPopupWidth(context, extensionId, { currentTab: sitePage });
    const { page } = popup;
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    // ON/OFF両方のスイッチを測るため、1行だけOFFにする。
    await popup.siteToggle("gemini").uncheck();
    await expect(popup.tabStatus).toHaveText("This tab: Page not supported");

    const scheme = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
    expect(scheme).toBe(colorScheme);

    const colors = await measureColors(page);
    for (const { label, foreground, background } of colors.text) {
      expect(contrastRatio(foreground, background), `${label}: ${foreground} on ${background}`).toBeGreaterThanOrEqual(
        TEXT_CONTRAST_MIN,
      );
    }
    for (const { label, foreground, background } of colors.nonText) {
      expect(contrastRatio(foreground, background), `${label}: ${foreground} on ${background}`).toBeGreaterThanOrEqual(
        NON_TEXT_CONTRAST_MIN,
      );
    }

    // 直前のクリックで残るhoverの色を写さないよう、ポインタを行のない見出しの左上へ動かしてから撮る。
    await page.mouse.move(0, 0);
    await page.locator("body").screenshot({ path: screenshotPath(`popup-${colorScheme}.png`) });
  });
}

test("switch animation is turned off when reduced motion is requested", async ({ context, extensionId }) => {
  const popup = await PopupPage.open(context, extensionId);
  const durations = async (): Promise<string[]> =>
    popup
      .siteRow("chatgpt")
      .locator(".site-switch-track")
      .evaluate((track) => [
        getComputedStyle(track).transitionDuration,
        getComputedStyle(track, "::after").transitionDuration,
      ]);
  await popup.page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await durations()).toEqual(["0.15s", "0.15s"]);
  await popup.page.emulateMedia({ reducedMotion: "reduce" });
  expect(await durations()).toEqual(["0s", "0s"]);
});

