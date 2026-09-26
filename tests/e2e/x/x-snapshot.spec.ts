// 実際のx.comから保存したDOMのスナップショットで、Xのレイアウトを実測する手元専用のE2E。
// スナップショットは個人のタイムラインから作るためリポジトリへ入れず、環境変数UIC_SNAPSHOT_DIRのフォルダから読む。
// 未設定なら全件skipする。スナップショットはscriptを含まず、Xの画面幅に応じた描き直し（ナビ275px⇄88pxなど）は起きない。
// そのため各幅の期待値は、保存時（2180px）のXの寸法（ナビ列275px+左margin 60px、サイドバー350px+右margin 70px）のまま計算する。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "../helpers/extension-test";
import { serveFixturePages } from "../helpers/site-fixtures";
import {
  boxes,
  collectExtensionErrors,
  domSnapshot,
  expectLayoutMode,
  extensionMarks,
  hasHorizontalScroll,
  layoutMode,
  openController,
  openX,
  setXEnabled,
  settle,
  type Box,
} from "./x-fixture";

declare const process: { env: Record<string, string | undefined> };

// スナップショットのフォルダ。未設定ならこのファイルのテストを動かさない。
const SNAPSHOT_DIR = process.env.UIC_SNAPSHOT_DIR;

// スナップショットを返すURL。ツイート詳細は拡張がパスの/status/で判定するため、そのパスで返す。
const SNAPSHOT_URLS = {
  home: "https://x.com/home",
  status: "https://x.com/snapshot_user/status/1",
} as const;

// URLごとのスナップショットのファイル名。
const SNAPSHOT_FILES: Record<keyof typeof SNAPSHOT_URLS, string> = {
  home: "uic-snap-x-home.html",
  status: "uic-snap-x-status.html",
};

// 主カラム直下のdivへ戻すaria-label。実際のXはここへ"Timeline: …"を付けるが、スナップショットは属性を消しているため、
// 配信するHTMLにだけ差し込む（ファイルは書き換えない）。sectionより外側で候補に一致する要素がある構造を再現するため。
const TIMELINE_LABELS: Record<keyof typeof SNAPSHOT_URLS, string> = {
  home: "Timeline: Your Home Timeline",
  status: "Timeline: Conversation",
};

// 主カラム直下のdiv（保存時の形は<div tabindex="0" …>）へaria-labelを差し込んだHTMLを返す。
// 見つからなければ例外にし、差し込めないまま進めない。
function withTimelineLabel(html: string, label: string): string {
  const pattern = /(data-testid="primaryColumn"><div) (tabindex="0")/;
  if (!pattern.test(html)) {
    throw new Error("スナップショットに主カラム直下のdiv[tabindex=0]がない");
  }
  return html.replace(pattern, `$1 aria-label="${label}" $2`);
}

// 実測する列。navは左ナビの列（header直下のdiv、Xが幅275pxと左margin 60pxを付ける）。
const SNAPSHOT_COLUMNS = {
  header: 'header[role="banner"]',
  nav: 'header[role="banner"] > div',
  main: 'main[role="main"]',
  primary: '[data-testid="primaryColumn"]',
  sidebar: '[data-testid="sidebarColumn"]',
  timeline: '[data-testid="primaryColumn"] section[role="region"]',
  tweet: '[data-testid="primaryColumn"] article[data-testid="tweet"]',
} as const;

// 画面幅ごとの期待値。上から順にリサイズするため、modeはヒステリシスを含めた順序どおりの結果になる。
// 判定: 利用可能幅 = 画面幅 - (左ナビ335 + 20) - (サイドバーあり ? 350 + 30 : 0)。wideからは590px未満、compactからは610px未満でcompact。
// wideの主カラム = 画面幅 - 左ナビ335 - 行の右余白20 - (サイドバーあり ? 30 + 350 : 0)。
interface WidthCase {
  readonly width: number;
  readonly mode: "wide" | "compact";
  readonly primaryWidth: number;
  // サイドバーの左端。1000px以下ではCSSが隠すためnull。
  readonly sidebarLeft: number | null;
}

const WIDTH_CASES: readonly WidthCase[] = [
  { width: 2180, mode: "wide", primaryWidth: 1445, sidebarLeft: 1810 }, // 利用可能幅1445px
  { width: 1920, mode: "wide", primaryWidth: 1185, sidebarLeft: 1550 }, // 1185px
  { width: 1456, mode: "wide", primaryWidth: 721, sidebarLeft: 1086 }, // 721px
  // 545px < 590px。compactではXの標準（主カラム600px、サイドバー350pxは主カラムの30px右）のまま。
  { width: 1280, mode: "compact", primaryWidth: 600, sidebarLeft: 965 },
  { width: 1100, mode: "compact", primaryWidth: 600, sidebarLeft: 965 }, // 365px
  // サイドバーをCSSが隠す: 1000 - 355 = 645px ≥ 610px。主カラム = 1000 - 335 - 20 = 645px。
  { width: 1000, mode: "wide", primaryWidth: 645, sidebarLeft: null },
  { width: 900, mode: "compact", primaryWidth: 600, sidebarLeft: null }, // 545px
];

// ツイート内部でXが寸法を決める要素。拡張はこれらの寸法を上書きしてはならない。
const PHOTO_SELECTOR = '[data-testid="tweetPhoto"]';
const AVATAR_SELECTOR = '[data-testid^="UserAvatar-Container"]';

// 要素の幅と高さ（px）。
interface Size {
  readonly width: number;
  readonly height: number;
}

// 主カラム内の写真とアバターの寸法を、出現順に読む。
async function tweetMediaSizes(page: Page): Promise<{ photos: Size[]; avatars: Size[] }> {
  return page.evaluate(
    ([photoSelector, avatarSelector]) => {
      const primary = document.querySelector('[data-testid="primaryColumn"]')!;
      const read = (selector: string) =>
        Array.from(primary.querySelectorAll(selector), (element) => {
          const rect = element.getBoundingClientRect();
          return { width: rect.width, height: rect.height };
        });
      return { photos: read(photoSelector), avatars: read(avatarSelector) };
    },
    [PHOTO_SELECTOR, AVATAR_SELECTOR] as const,
  );
}

// 画面幅を変え、拡張の再計測（ResizeObserver → フレーム）が終わるまで待つ。
async function resize(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 1241 });
  await settle(page);
}

// OFFになったこと（html属性が外れたこと）を待つ。
async function expectLayoutOff(page: Page): Promise<void> {
  await expect(page.locator("html")).not.toHaveAttribute("data-uic-x-enabled", "true");
}

// 列の矩形を読み、左ナビ、main、主カラム、タイムラインが見つかったことを確かめて返す。
async function readColumns(page: Page): Promise<Record<keyof typeof SNAPSHOT_COLUMNS, Box | null>> {
  const columns = await boxes(page, SNAPSHOT_COLUMNS);
  for (const name of ["header", "nav", "main", "primary", "timeline", "tweet"] as const) {
    expect(columns[name], name).not.toBeNull();
  }
  return columns;
}

test.describe("実DOMのスナップショット", () => {
  test.skip(SNAPSHOT_DIR === undefined, "UIC_SNAPSHOT_DIRが未設定のため、実DOMのスナップショットを使うE2Eを動かさない");

  test.beforeEach(async ({ context }) => {
    const pages: Record<string, string> = {};
    for (const [name, url] of Object.entries(SNAPSHOT_URLS) as [keyof typeof SNAPSHOT_URLS, string][]) {
      pages[url] = withTimelineLabel(readFileSync(resolve(SNAPSHOT_DIR!, SNAPSHOT_FILES[name]), "utf8"), TIMELINE_LABELS[name]);
    }
    await serveFixturePages(context, pages);
  });

  test("ホーム: 各画面幅で列の位置と幅、wide/compact、ツイート内の寸法、横スクロール、OFFでの復元を実測する", async ({
    context,
    extensionId,
  }) => {
    const controller = await openController(context, extensionId);
    await setXEnabled(controller, false);
    const page = await openX(context, controller, SNAPSHOT_URLS.home, { width: 2180, height: 1241 });
    const errors = collectExtensionErrors(page);
    const original = await domSnapshot(page);
    await expect(page.locator('[data-testid="primaryColumn"] > div[aria-label*="Timeline"]')).toHaveCount(1);

    // OFFの寸法を各幅で読む。スナップショットはXの描き直しがないため、幅によらずXの2180px時の寸法になる。
    const offSizes = new Map<number, { photos: Size[]; avatars: Size[] }>();
    for (const { width } of WIDTH_CASES) {
      await resize(page, width);
      offSizes.set(width, await tweetMediaSizes(page));
    }
    const offAtWidest = offSizes.get(2180)!;
    // スナップショットには動画の写真枠2件（1件は本文列、1件はカードのカルーセル内）と、多数のアバターがある。
    expect(offAtWidest.photos.length).toBe(2);
    expect(offAtWidest.avatars.length).toBeGreaterThan(10);

    await resize(page, 2180);
    await setXEnabled(controller, true);
    await expectLayoutMode(page, "wide");
    await settle(page);

    for (const { width, mode, primaryWidth, sidebarLeft } of WIDTH_CASES) {
      await resize(page, width);
      await expectLayoutMode(page, mode);
      const columns = await readColumns(page);
      const header = columns.header!;
      const nav = columns.nav!;
      const primary = columns.primary!;

      // 左ナビはXのナビ列（275px + 左margin 60px）の幅のまま左端に付き、主カラムはその右隣から始まる。
      expect({ left: header.left, width: header.width }, `${width}px header`).toEqual({ left: 0, width: 335 });
      expect({ left: nav.left, width: nav.width }, `${width}px nav`).toEqual({ left: 60, width: 275 });
      expect(nav.left + nav.width, `${width}px nav/primary`).toBeLessThanOrEqual(primary.left);
      expect(columns.main!.left, `${width}px main`).toBe(335);
      expect({ left: primary.left, width: primary.width }, `${width}px primary`).toEqual({ left: 335, width: primaryWidth });

      // タイムラインとツイートは主カラムの幅いっぱい（左右の枠線1pxずつを除く）。
      expect(columns.timeline!.width, `${width}px timeline`).toBe(primaryWidth - 2);
      expect(columns.tweet!.width, `${width}px tweet`).toBe(primaryWidth - 2);

      if (sidebarLeft === null) {
        expect(columns.sidebar, `${width}px sidebar`).toBeNull();
      } else {
        const sidebar = columns.sidebar!;
        expect({ left: sidebar.left, width: sidebar.width }, `${width}px sidebar`).toEqual({ left: sidebarLeft, width: 350 });
        expect(sidebar.left - (primary.left + primary.width), `${width}px gap`).toBe(30);
        if (mode === "wide") {
          // wideでは右端の余白が行のpadding 20pxだけになる（Xのmargin-right 70pxと包み3段分のpaddingが残らない）。
          expect(width - (sidebar.left + sidebar.width), `${width}px right gutter`).toBe(20);
        }
      }

      expect(await hasHorizontalScroll(page), `${width}px horizontal scroll`).toBe(false);

      // アバターはどの幅でもOFFと同じ。写真はcompactではOFFと同じ。
      // wideでは、Xがinlineのmax-widthで決める本文列の写真枠はOFFと同じで、
      // カードのカルーセル内の枠はXのCSS（padding-bottom 66%とaspect-ratio）で本文列に合わせて伸び、縦横比を保つ。
      const off = offSizes.get(width)!;
      const on = await tweetMediaSizes(page);
      expect(on.avatars, `${width}px avatars`).toEqual(off.avatars);
      expect(on.photos.length, `${width}px photos`).toBe(off.photos.length);
      if (mode === "compact") {
        expect(on.photos, `${width}px photos`).toEqual(off.photos);
      } else {
        expect(on.photos[0], `${width}px photo in the text column`).toEqual(off.photos[0]);
        const cardPhoto = on.photos[1]!;
        const offCardPhoto = off.photos[1]!;
        expect(cardPhoto.width, `${width}px card photo`).toBeGreaterThanOrEqual(offCardPhoto.width);
        // Xのaspect-ratioは枠線1pxの外枠に付くため、写真枠の縦横比は枠線の左右上下2px分を足して比べる。
        const frameRatio = (size: Size) => (size.height + 2) / (size.width + 2);
        expect(frameRatio(cardPhoto), `${width}px card photo ratio`).toBeCloseTo(frameRatio(offCardPhoto), 3);
      }
    }

    // OFFでDOM（属性、class、style）が完全に元へ戻る。
    await resize(page, 2180);
    await setXEnabled(controller, false);
    await expectLayoutOff(page);
    expect(await extensionMarks(page)).toEqual([]);
    expect(await domSnapshot(page)).toBe(original);
    expect(await layoutMode(page)).toBeNull();
    expect(errors).toEqual([]);
  });

  test("ツイート詳細: 主カラムが伸び、status-detailが付き、アバターの寸法とDOMの復元がOFFと一致する", async ({
    context,
    extensionId,
  }) => {
    const controller = await openController(context, extensionId);
    await setXEnabled(controller, false);
    const page = await openX(context, controller, SNAPSHOT_URLS.status, { width: 2180, height: 1241 });
    const original = await domSnapshot(page);
    const offSizes = await tweetMediaSizes(page);

    await setXEnabled(controller, true);
    await expectLayoutMode(page, "wide");
    await settle(page);
    await expect(page.locator('[data-testid="primaryColumn"]')).toHaveClass(/uic-x-status-detail/);

    // ホームと同じ骨格のため、主カラムとサイドバーの位置はホームと同じになる。
    for (const [width, primaryWidth, sidebarLeft] of [
      [2180, 1445, 1810],
      [1456, 721, 1086],
    ] as const) {
      await resize(page, width);
      await expectLayoutMode(page, "wide");
      const columns = await readColumns(page);
      expect({ left: columns.primary!.left, width: columns.primary!.width }, `${width}px primary`).toEqual({
        left: 335,
        width: primaryWidth,
      });
      expect(columns.timeline!.width, `${width}px timeline`).toBe(primaryWidth - 2);
      expect({ left: columns.sidebar!.left, width: columns.sidebar!.width }, `${width}px sidebar`).toEqual({
        left: sidebarLeft,
        width: 350,
      });
      expect(await hasHorizontalScroll(page), `${width}px horizontal scroll`).toBe(false);
      expect((await tweetMediaSizes(page)).avatars, `${width}px avatars`).toEqual(offSizes.avatars);
    }

    await resize(page, 2180);
    await setXEnabled(controller, false);
    await expectLayoutOff(page);
    expect(await extensionMarks(page)).toEqual([]);
    expect(await domSnapshot(page)).toBe(original);
  });
});
