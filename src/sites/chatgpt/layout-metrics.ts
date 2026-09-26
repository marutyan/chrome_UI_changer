namespace UiChanger.ChatGpt {
  // main要素の幅から決まるレイアウトの寸法（px）。CSS変数とcompact判定の元になる。
  export interface LayoutMetrics {
    // 計算に使ったmainの幅。不正な値は0へそろえる。
    readonly mainWidthPx: number;
    // 会話キャンバスの左右に空ける余白。
    readonly gutterPx: number;
    // 段落などの本文とComposerの幅の上限。
    readonly textWidthPx: number;
    // コードや表など横長ブロックの幅の上限。
    readonly canvasWidthPx: number;
    // mainが狭く、ChatGPT標準の表示へ戻すときtrue。
    readonly compact: boolean;
  }

  // これより狭いmainではcompactとして幅の上書きをやめる（px）。
  const MIN_ACTIVE_WIDTH_PX = 960;
  // 左右余白はmain幅の2.5%を16〜48pxに収める。
  const GUTTER_RATIO = 0.025;
  const MIN_GUTTER_PX = 16;
  const MAX_GUTTER_PX = 48;
  // 本文幅の上限はmain幅の80%を1200〜1400pxに収める。
  const TEXT_CAP_RATIO = 0.8;
  const MIN_TEXT_CAP_PX = 1200;
  const MAX_TEXT_CAP_PX = 1400;
  // 会話キャンバスの最大幅（px）。
  const MAX_CANVAS_WIDTH_PX = 1680;

  // main幅から寸法を計算する純関数。移行元と同じ式を使う。
  // 余白 = clamp(16, 2.5% × W, 48)、キャンバス = min(W − 2 × 余白, 1680)、本文 = min(キャンバス, clamp(1200, 80% × W, 1400))。
  // 幅0、負数、NaN、Infinityは0として扱い、compactにして幅を上書きしない。
  export function calculateLayoutMetrics(mainWidthPx: number): LayoutMetrics {
    const safeWidth = Number.isFinite(mainWidthPx) && mainWidthPx > 0 ? mainWidthPx : 0;
    const gutterPx = roundPixel(clamp(safeWidth * GUTTER_RATIO, MIN_GUTTER_PX, MAX_GUTTER_PX));
    const canvasWidthPx = roundPixel(Math.max(0, Math.min(safeWidth - 2 * gutterPx, MAX_CANVAS_WIDTH_PX)));
    const textCapPx = clamp(safeWidth * TEXT_CAP_RATIO, MIN_TEXT_CAP_PX, MAX_TEXT_CAP_PX);
    const textWidthPx = roundPixel(Math.min(canvasWidthPx, textCapPx));

    return {
      mainWidthPx: roundPixel(safeWidth),
      gutterPx,
      textWidthPx,
      canvasWidthPx,
      compact: safeWidth < MIN_ACTIVE_WIDTH_PX,
    };
  }

  // valueをminimum以上maximum以下へ収める。
  function clamp(value: number, minimum: number, maximum: number): number {
    return Math.min(Math.max(value, minimum), maximum);
  }

  // CSS変数へ書く値を小数第2位までに丸める。わずかな幅の揺れで値が変わり続けないようにする。
  function roundPixel(value: number): number {
    return Math.round(value * 100) / 100;
  }
}
