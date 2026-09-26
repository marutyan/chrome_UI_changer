namespace UiChanger.X {
  // Xのレイアウトの表示モード。wideは中央タイムラインを広げ、compactはXの標準幅（最大600px）に戻す。
  export type LayoutMode = "wide" | "compact";

  // モード判定の入力。DOMから実測した値と、直前のモードを渡す。
  export interface ResolveLayoutModeOptions {
    // 直前がwideか。ヒステリシスのしきい値を選ぶために使う。
    currentlyWide?: boolean | undefined;
    // 左ナビ（header[role="banner"]）の実測幅。未計測ならundefined。
    headerWidthPx?: number | undefined;
    // 右サイドバーが表示されているか。省略時は表示ありとみなす。
    hasSidebar?: boolean | undefined;
  }

  // wideのときcontent.cssが右サイドバーへ固定する幅（px）。content.cssの--uic-x-sidebar-widthと同じ値にする。
  export const SIDEBAR_WIDTH_PX = 350;

  // タイムラインと右サイドバーの間の余白（px）。content.cssの--uic-x-gapと同じ値にする。
  export const GAP_PX = 30;

  // 左ナビの実測幅へ足す余白（px）。
  export const PADDING_PX = 20;

  // wideからcompactへ移るタイムライン利用可能幅（px）。これ未満でcompactにする。
  export const COMPACT_ENTER_TIMELINE_PX = 590;

  // compactからwideへ移るタイムライン利用可能幅（px）。これ以上でwideにする。
  // COMPACT_ENTER_TIMELINE_PXとの差20pxがヒステリシスの幅になり、境界付近でモードが振動するのを防ぐ。
  export const COMPACT_EXIT_TIMELINE_PX = 610;

  // ビューポート幅と実測値から表示モードを決める純関数。DOMを読まない。
  // 右サイドバーの幅は実測値ではなく、wideのときCSSが固定するSIDEBAR_WIDTH_PXを使う。
  // Xの自然な幅（compact時）を使うと、モードを変えるたびに入力が変わり、ヒステリシスの幅を超えて振動するため。
  export function resolveLayoutMode(
    viewportWidthPx: number,
    options: ResolveLayoutModeOptions = {},
  ): LayoutMode {
    // NaN、負数、Infinityは0として扱い、compactへ倒す。
    const safeViewportPx = Number.isFinite(viewportWidthPx) && viewportWidthPx > 0 ? viewportWidthPx : 0;
    const currentlyWide = options.currentlyWide === true;
    const hasSidebar = options.hasSidebar !== false;
    const headerPx =
      typeof options.headerWidthPx === "number" && options.headerWidthPx > 0
        ? options.headerWidthPx + PADDING_PX
        : 0;

    const availableTimelinePx = safeViewportPx - headerPx - (hasSidebar ? SIDEBAR_WIDTH_PX + GAP_PX : 0);
    const thresholdPx = currentlyWide ? COMPACT_ENTER_TIMELINE_PX : COMPACT_EXIT_TIMELINE_PX;
    return availableTimelinePx < thresholdPx ? "compact" : "wide";
  }
}
