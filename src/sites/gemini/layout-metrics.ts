namespace UiChanger.Gemini {
  // 会話の列の幅から決まるレイアウトの寸法。すべてpx。
  export interface LayoutMetrics {
    mainWidthPx: number;
    gutterPx: number;
    textWidthPx: number;
    canvasWidthPx: number;
    // 列が狭く、幅の上書きを止めて標準表示にする状態。
    compact: boolean;
  }

  // この幅未満の列ではcompactとして標準表示に戻す。
  export const MIN_ACTIVE_WIDTH_PX = 960;
  // 左右余白は列幅の2.5%を16〜48pxに収める。
  const GUTTER_RATIO = 0.025;
  const MIN_GUTTER_PX = 16;
  const MAX_GUTTER_PX = 48;
  // 本文幅の上限は列幅の80%を1200〜1400pxに収める。
  const TEXT_CAP_RATIO = 0.8;
  const MIN_TEXT_CAP_PX = 1200;
  const MAX_TEXT_CAP_PX = 1400;
  // 会話キャンバス（コード・表・画像の幅）の上限。
  const MAX_CANVAS_WIDTH_PX = 1680;

  // 列幅Wから寸法を計算する。余白=clamp(16, 2.5%W, 48)、キャンバス=min(W-2×余白, 1680)、本文=min(キャンバス, clamp(1200, 80%W, 1400))。
  // 数値でない値や0以下の幅は0として扱い、compactにする。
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

  // 入力欄を揃えるために実測した位置と幅。すべてviewport基準のpx。
  export interface ComposerAnchor {
    // 本文ブロックの左端と幅。
    textLeftPx: number;
    textWidthPx: number;
    // 入力欄の親要素の内容領域（paddingとborderの内側）の左端と幅。
    containerLeftPx: number;
    containerWidthPx: number;
  }

  // 入力欄へ書く位置と幅。insetは親の内容領域の左端からの距離。
  export interface ComposerAlignment {
    insetPx: number;
    widthPx: number;
  }

  // 実測値から、入力欄の左端と幅を本文ブロックへ揃える値を計算する。
  // 親からはみ出してページ全体の横スクロールを作らないよう、親の内容領域の中へ収める。収められないときはnull。
  export function calculateComposerAlignment(anchor: ComposerAnchor): ComposerAlignment | null {
    const values = [anchor.textLeftPx, anchor.textWidthPx, anchor.containerLeftPx, anchor.containerWidthPx];
    if (!values.every(Number.isFinite) || anchor.textWidthPx <= 0 || anchor.containerWidthPx <= 0) {
      return null;
    }
    const insetPx = clamp(anchor.textLeftPx - anchor.containerLeftPx, 0, anchor.containerWidthPx);
    const widthPx = Math.min(anchor.textWidthPx, anchor.containerWidthPx - insetPx);
    if (widthPx <= 0) {
      return null;
    }
    return { insetPx: roundPixel(insetPx), widthPx: roundPixel(widthPx) };
  }

  // valueをminimum以上maximum以下へ収める。
  function clamp(value: number, minimum: number, maximum: number): number {
    return Math.min(Math.max(value, minimum), maximum);
  }

  // 小数第2位へ丸める。サブピクセルの揺れで毎回違う値を書かないようにする。
  function roundPixel(value: number): number {
    return Math.round(value * 100) / 100;
  }
}
