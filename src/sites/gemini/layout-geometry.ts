namespace UiChanger.Gemini {
  // レイアウトの計算に必要な寸法をDOMから読む。書き込みはしない。テストでは偽物へ差し替える。
  export interface LayoutGeometry {
    // 要素の内側の幅（px）。表示されていなければ0。
    widthOf(element: Element): number;
    // 入力欄の親と本文ブロックの位置を読む。測れる本文ブロックがなければnull。
    readComposerAnchor(composer: Element, textBlocks: readonly Element[]): ComposerAnchor | null;
  }

  // 本番用の実装。clientWidth、getBoundingClientRect、getComputedStyleを使う。
  export const DOCUMENT_LAYOUT_GEOMETRY: LayoutGeometry = {
    widthOf: (element) => element.clientWidth,
    readComposerAnchor: (composer, textBlocks) => {
      const container = composer.parentElement;
      const textRect = findLastVisibleRect(textBlocks);
      if (container === null || textRect === null) {
        return null;
      }
      const style = getComputedStyle(container);
      const paddingLeft = parseFloat(style.paddingLeft) || 0;
      const paddingRight = parseFloat(style.paddingRight) || 0;
      const containerRect = container.getBoundingClientRect();
      return {
        textLeftPx: textRect.left,
        textWidthPx: textRect.width,
        containerLeftPx: containerRect.left + container.clientLeft + paddingLeft,
        containerWidthPx: container.clientWidth - paddingLeft - paddingRight,
      };
    },
  };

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
