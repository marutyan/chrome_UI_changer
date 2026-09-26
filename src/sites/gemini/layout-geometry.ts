namespace UiChanger.Gemini {
  // レイアウトの計算に必要な寸法をDOMから読む。書き込みはしない。テストでは偽物へ差し替える。
  export interface LayoutGeometry {
    // 要素の内側の幅（px）。表示されていなければ0。
    widthOf(element: Element): number;
    // 入力欄の基準の箱と本文の親の位置を読む。測れる本文の親がなければnull。
    readComposerAnchor(composer: Element, contentRoots: readonly Element[]): ComposerAnchor | null;
  }

  // 本番用の実装。clientWidth、getBoundingClientRect、getComputedStyleを使う。
  export const DOCUMENT_LAYOUT_GEOMETRY: LayoutGeometry = {
    widthOf: (element) => element.clientWidth,
    readComposerAnchor: (composer, contentRoots) => {
      const reference = readComposerReferenceBox(composer);
      const contentRect = findLastVisibleRect(contentRoots);
      if (reference === null || contentRect === null) {
        return null;
      }
      return {
        contentLeftPx: contentRect.left,
        contentWidthPx: contentRect.width,
        containerLeftPx: reference.leftPx,
        containerWidthPx: reference.widthPx,
      };
    },
  };

  // 入力欄のmargin-leftと幅が基準にする箱の左端と幅（viewport基準のpx）。
  interface ReferenceBox {
    leftPx: number;
    widthPx: number;
  }

  // 入力欄の位置の基準になる箱を返す。通常は親の内容領域（paddingとborderの内側）。
  // Geminiは新規チャット画面と入力欄の移動アニメーションの間、入力欄にposition: absoluteを付ける（2026年9月の実DOM）。
  // そのときの入力欄はleft: 0から始まるため、包含ブロック（offsetParent）のpadding領域を基準にする。親のpadding分ずれるのを防ぐ。
  function readComposerReferenceBox(composer: Element): ReferenceBox | null {
    const offsetParent = getComputedStyle(composer).position === "absolute" ? (composer as HTMLElement).offsetParent : null;
    if (offsetParent !== null && offsetParent !== undefined) {
      const rect = offsetParent.getBoundingClientRect();
      return { leftPx: rect.left + offsetParent.clientLeft, widthPx: offsetParent.clientWidth };
    }
    const container = composer.parentElement;
    if (container === null) {
      return null;
    }
    const style = getComputedStyle(container);
    const paddingLeft = parseFloat(style.paddingLeft) || 0;
    const paddingRight = parseFloat(style.paddingRight) || 0;
    const containerRect = container.getBoundingClientRect();
    return {
      leftPx: containerRect.left + container.clientLeft + paddingLeft,
      widthPx: container.clientWidth - paddingLeft - paddingRight,
    };
  }

  // 後ろから見て最初に幅を持つ要素の矩形を返す。思考過程の欄は回答より前に来るため、最新の回答の本文を優先する。
  function findLastVisibleRect(elements: readonly Element[]): DOMRect | null {
    for (let index = elements.length - 1; index >= 0; index--) {
      const rect = elements[index]?.getBoundingClientRect();
      if (rect !== undefined && rect.width > 0) {
        return rect;
      }
    }
    return null;
  }
}
