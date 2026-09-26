// XのレイアウトのE2E。拡張を読み込んだChromiumでfixtureの各列の幅と位置を実測し、
// 画面幅の往復、ヒステリシス、ツイート内部の寸法、横スクロールを確かめる。期待値の数値はリテラルで書く。
import { expect, test } from "../helpers/extension-test";
import {
  COLUMN_SELECTORS,
  X_ORIGINS,
  X_PATHS,
  boxes,
  collectExtensionErrors,
  expectLayoutMode,
  fixtureCall,
  hasHorizontalScroll,
  layoutMode,
  openController,
  openX,
  serveXFixture,
  setXEnabled,
  settle,
  tweetInternalSizes,
  type Box,
} from "./x-fixture";
import type { Page } from "@playwright/test";

test.beforeEach(async ({ context }) => {
  await serveXFixture(context);
});

// 列の矩形を読み、全部が見つかったことを確かめて返す。サイドバーは画面幅によってないことがある。
async function readColumns(page: Page): Promise<{ header: Box; navFixed: Box; main: Box; primary: Box; sidebar: Box | null }> {
  const { header, navFixed, main, primary, sidebar } = await boxes(page, COLUMN_SELECTORS);
  expect(header, "header").not.toBeNull();
  expect(navFixed, "nav").not.toBeNull();
  expect(main, "main").not.toBeNull();
  expect(primary, "primaryColumn").not.toBeNull();
  return { header: header!, navFixed: navFixed!, main: main!, primary: primary!, sidebar };
}

// 左ナビが主カラムへ重ならず、主カラムが左ナビの右隣に付いていることを確かめる。
function expectNavDocked(columns: { header: Box; navFixed: Box; primary: Box; main: Box }): void {
  expect(columns.navFixed.right).toBeLessThanOrEqual(columns.primary.left);
  expect(columns.header.right).toBe(columns.main.left);
  expect(columns.primary.left).toBe(columns.main.left);
}

// 画面幅を変え、拡張の再計測（ResizeObserver → フレーム）とfixtureの描き直しが終わるまで待つ。
async function resize(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 1000 });
  await settle(page);
}

for (const origin of X_ORIGINS) {
  test(`${origin}: wideで左ナビとサイドバー350pxを保ち、主カラムを伸ばし、重なりと横スクロールがない`, async ({
    context,
    extensionId,
  }) => {
    const controller = await openController(context, extensionId);
    const page = await openX(context, controller, `${origin}${X_PATHS.home}`, { width: 1920 });
    const errors = collectExtensionErrors(page);
    await expectLayoutMode(page, "wide");

    // 1920px: 左ナビ = ナビ列275px + 左margin 60px = 335px。
    // 主カラム = 1920 - 335 - 行の右余白20 - 30 - 350 = 1185px（Xのサイドバーのmargin-right 70pxはwideで0にする）。
    let columns = await readColumns(page);
    expect(columns.header.width).toBe(335);
    expect(columns.navFixed.width).toBe(275);
    expectNavDocked(columns);
    expect(columns.sidebar?.width).toBe(350);
    expect(columns.primary.width).toBe(1185);
    expect(columns.sidebar!.left - columns.primary.right).toBe(30);
    expect(columns.sidebar!.right).toBe(1900);
    // ホームのタイムラインはXの最大幅600pxの枠の中にあるが、枠ごと主カラムの幅いっぱい（左右の枠線1pxずつを除く）に広がる。
    const timeline = await boxes(page, {
      frame: '[data-fixture="timeline-frame"]',
      section: '[data-testid="primaryColumn"] section[role="region"]',
      tweet: '[data-testid="primaryColumn"] article[data-testid="tweet"]',
    });
    expect(timeline.frame?.width).toBe(1183);
    expect(timeline.section?.width).toBe(1183);
    expect(timeline.tweet?.width).toBe(1183);
    expect(await hasHorizontalScroll(page)).toBe(false);

    // 1200px: Xはナビを88px（左margin 0）にする。主カラム = 1200 - 88 - 20 - 30 - 350 = 712px。
    await resize(page, 1200);
    await expectLayoutMode(page, "wide");
    columns = await readColumns(page);
    expect(columns.header.width).toBe(88);
    expectNavDocked(columns);
    expect(columns.sidebar?.width).toBe(350);
    expect(columns.primary.width).toBe(712);
    expect(columns.sidebar!.left - columns.primary.right).toBe(30);
    expect(await hasHorizontalScroll(page)).toBe(false);

    // 900px（1000px以下）: サイドバーなしで主カラムを全幅（900 - 88 - 20 = 792px）にする。
    await resize(page, 900);
    await expectLayoutMode(page, "wide");
    columns = await readColumns(page);
    expect(columns.sidebar).toBeNull();
    expectNavDocked(columns);
    expect(columns.primary.width).toBe(792);
    expect(await hasHorizontalScroll(page)).toBe(false);

    // 1050px: 利用可能幅562pxでcompact。主カラムはXの標準の600px、サイドバーはXの290pxのまま。
    await resize(page, 1050);
    await expectLayoutMode(page, "compact");
    columns = await readColumns(page);
    expectNavDocked(columns);
    expect(columns.primary.width).toBe(600);
    expect(columns.sidebar?.width).toBe(290);
    expect(await hasHorizontalScroll(page)).toBe(false);
    expect(errors).toEqual([]);
  });
}

test("1000px以下のCSSは、Xがサイドバーを残していても隠す", async ({ context, extensionId }) => {
  const controller = await openController(context, extensionId);
  const page = await openX(context, controller, `https://x.com${X_PATHS.home}`, { width: 1920 });
  await resize(page, 1000);
  const sidebar = page.locator('[data-testid="sidebarColumn"]');
  // fixtureは1000px以上でサイドバーを描く。拡張のCSSはmax-width: 1000pxで隠す。
  await expect(sidebar).toHaveCount(1);
  await expect(sidebar).toBeHidden();
  await expectLayoutMode(page, "wide");
  const columns = await readColumns(page);
  expect(columns.primary.width).toBe(1000 - 88 - 20);
  expect(await hasHorizontalScroll(page)).toBe(false);
});

test("画面幅を往復してもヒステリシスどおりにwide/compactを切り替える", async ({ context, extensionId }) => {
  const controller = await openController(context, extensionId);
  const page = await openX(context, controller, `https://x.com${X_PATHS.home}`, { width: 1280 });
  // 初回はcompactから判定する。左ナビ335px（ナビ列275px + 左margin 60px）: 利用可能幅 1280 - 735 = 545px < 610px。
  const steps: [number, "wide" | "compact"][] = [
    [1280, "compact"],
    [1350, "wide"], // 615px
    [1330, "wide"], // 595px ≥ 590px（wideを維持）
    [1320, "compact"], // 585px
    [1340, "compact"], // 605px < 610px（compactを維持）
    [1050, "compact"], // ナビ88px: 562px
    [1090, "compact"], // 602px < 610px（compactを維持）
    [1100, "wide"], // 612px
    [1085, "wide"], // 597px ≥ 590px（wideを維持）
    [1075, "compact"], // 587px
    [900, "wide"], // サイドバーなし: 792px
    [1920, "wide"],
  ];
  for (const [width, mode] of steps) {
    await resize(page, width);
    await expectLayoutMode(page, mode);
    expect(await hasHorizontalScroll(page), `${width}px`).toBe(false);
    const columns = await readColumns(page);
    expect(columns.navFixed.right, `${width}px`).toBeLessThanOrEqual(columns.primary.left);
  }
});

test("境界付近の画面幅で、属性が振動しない（サイドバーの幅がモードで変わっても）", async ({ context, extensionId }) => {
  const controller = await openController(context, extensionId);
  for (const width of [1050, 1080, 1280]) {
    const page = await openX(context, controller, `https://x.com${X_PATHS.home}`, { width });
    const modeBefore = await layoutMode(page);
    // html属性の書き換えを数える。
    await page.evaluate(() => {
      const counter = { changes: 0 };
      (window as unknown as { layoutChanges: typeof counter }).layoutChanges = counter;
      new MutationObserver(() => counter.changes++).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-uic-x-layout"],
      });
    });
    // 再計測の契機（セル追加、同じ幅へのリサイズ）を繰り返す。
    for (let round = 0; round < 3; round++) {
      await fixtureCall(page, "appendCells", 2);
      await resize(page, width);
      await page.waitForTimeout(250);
    }
    expect(await page.evaluate(() => (window as unknown as { layoutChanges: { changes: number } }).layoutChanges.changes), `${width}px`).toBe(0);
    expect(await layoutMode(page)).toBe(modeBefore);
    await page.close();
  }
});

test("左ナビの幅だけが遅れて変わっても再計測する", async ({ context, extensionId }) => {
  const controller = await openController(context, extensionId);
  const page = await openX(context, controller, `https://x.com${X_PATHS.home}`, { width: 1280 });
  await expectLayoutMode(page, "compact");
  // Xがリサイズの後でナビを88pxへ描き直す場合。リサイズ直後の実測ではナビがまだ275px。
  await fixtureCall(page, "setNavRenderDelay", 300);
  await page.setViewportSize({ width: 1200, height: 1000 });
  await expect(page.locator('[data-fixture="nav-column"]')).toHaveCSS("width", "88px");
  // ナビ88px: 利用可能幅 1200 - 488 = 712px。
  await expectLayoutMode(page, "wide");
});

test("ツイート内の写真・動画・カード・引用・アバター・連結線の寸法を上書きしない", async ({ context, extensionId }) => {
  const controller = await openController(context, extensionId);
  await setXEnabled(controller, false);
  const page = await openX(context, controller, `https://x.com${X_PATHS.home}`, { width: 1050 });

  // compact（主カラムはOFFと同じ600px）では、ツイート内部のすべての寸法がOFFと一致する。
  const offCompact = await tweetInternalSizes(page);
  expect(Object.keys(offCompact).length).toBeGreaterThan(20);
  await setXEnabled(controller, true);
  await expectLayoutMode(page, "compact");
  await settle(page);
  expect(await tweetInternalSizes(page)).toEqual(offCompact);

  // wideでは、Xがpxで決めた寸法（写真の箱、アバター40px・引用24px、連結線2px）がOFFと一致し、
  // 本文列に合わせて伸びる要素（動画、カード、引用の枠）は潰れずに縦横比を保つ。
  await setXEnabled(controller, false);
  await resize(page, 1920);
  const offWide = await tweetInternalSizes(page);
  await setXEnabled(controller, true);
  await expectLayoutMode(page, "wide");
  await settle(page);
  const onWide = await tweetInternalSizes(page);
  expect(Object.keys(onWide).sort()).toEqual(Object.keys(offWide).sort());
  for (const [key, off] of Object.entries(offWide)) {
    const on = onWide[key]!;
    if (key.startsWith('[data-fixture="media-photo-box"]') || key.startsWith('[data-testid="tweetPhoto"]')) {
      expect(on, key).toEqual({ width: 382.5, height: 510 });
    } else if (key.startsWith('[data-testid^="UserAvatar-Container"]')) {
      expect(on, key).toEqual(off);
      expect([40, 24]).toContain(on.width);
    } else if (key.startsWith('[data-fixture="thread-line"]')) {
      expect(on.width, key).toBe(2);
    } else {
      expect(on.width, key).toBeGreaterThan(off.width);
      if (key.startsWith('[data-testid="videoPlayer"]')) {
        expect(on.height / on.width, key).toBeCloseTo(0.5625, 2);
      }
      if (key.startsWith('[data-testid="card.layoutLarge.media"]')) {
        expect(on.height / on.width, key).toBeCloseTo(0.52356, 2);
      }
    }
  }
});

test("長文記事は950pxまで広げ、ツイート詳細の主カラムは伸ばしたままにする", async ({ context, extensionId }) => {
  const controller = await openController(context, extensionId);
  const page = await openX(context, controller, `https://x.com${X_PATHS.article}`, { width: 1920 });
  await expectLayoutMode(page, "wide");
  const article = page.locator('[data-testid="twitter-article"]');
  await expect(article).toHaveClass(/uic-x-article/);
  expect((await article.boundingBox())?.width).toBe(950);
  expect(await page.locator(".uic-x-article-content").count()).toBe(3);
  expect(await hasHorizontalScroll(page)).toBe(false);

  await fixtureCall(page, "navigate", X_PATHS.status);
  await expect(page.locator('[data-testid="primaryColumn"]')).toHaveClass(/uic-x-status-detail/);
  expect((await readColumns(page)).primary.width).toBe(1185);
});

test("主カラムとサイドバーがmain直下にある構造でも、それらへ包み要素用の横並び・gap・paddingを当てない", async ({
  context,
  extensionId,
}) => {
  const controller = await openController(context, extensionId);
  await setXEnabled(controller, false);
  const page = await openX(context, controller, `https://x.com${X_PATHS.homeFlat}`, { width: 1920 });
  // 包み要素の規則が当てる性質を、主カラムとサイドバーについて読む。
  const readWrapperStyles = () =>
    page.evaluate(() =>
      Object.fromEntries(
        ['[data-testid="primaryColumn"]', '[data-testid="sidebarColumn"]'].map((selector) => {
          const style = getComputedStyle(document.querySelector(selector)!);
          return [
            selector,
            {
              display: style.display,
              flexDirection: style.flexDirection,
              columnGap: style.columnGap,
              paddingRight: style.paddingRight,
              justifyContent: style.justifyContent,
            },
          ];
        }),
      ),
    );
  const off = await readWrapperStyles();
  expect(off['[data-testid="primaryColumn"]']?.flexDirection).toBe("column");

  await setXEnabled(controller, true);
  await expectLayoutMode(page, "wide");
  await settle(page);
  expect(await page.locator(".uic-x-main-wrapper").count()).toBe(0);
  expect(await readWrapperStyles()).toEqual(off);

  // 描画の実測: 主カラムの中身は縦に積まれ、タイムラインは主カラムの幅いっぱい（左右の枠線1pxずつを除く）。
  const layout = await boxes(page, {
    primary: COLUMN_SELECTORS.primary,
    sidebar: COLUMN_SELECTORS.sidebar,
    sticky: '[data-fixture="sticky-header"]',
    composer: '[data-fixture="inline-composer"]',
    timeline: '[data-testid="primaryColumn"] section[role="region"]',
  });
  expect(layout.composer!.top).toBeGreaterThanOrEqual(layout.sticky!.top + layout.sticky!.height);
  expect(layout.timeline!.top).toBeGreaterThanOrEqual(layout.composer!.top + layout.composer!.height);
  expect(layout.timeline!.width).toBe(layout.primary!.width - 2);
  expect(layout.primary!.width).toBeGreaterThan(600);
  expect(layout.sidebar?.width).toBe(350);
  expect(await hasHorizontalScroll(page)).toBe(false);
});
