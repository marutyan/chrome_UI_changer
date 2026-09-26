namespace UiChanger.X {
  // resolveLayoutModeへ渡す実測値。
  export interface MeasuredLayout {
    readonly viewportWidthPx: number;
    // 左ナビの幅。非表示や未描画で0のときはundefined。
    readonly headerWidthPx: number | undefined;
    readonly hasSidebar: boolean;
  }

  // 実測に使うwindowの一部。単体テストで偽物を渡せるよう、windowを直接参照しない。
  export interface LayoutView {
    readonly innerWidth: number;
    getComputedStyle(element: Element): { readonly display: string };
  }

  // 実測で読むElementの寸法。offsetWidthはHTMLElementにしかないため、この形へ絞って読む。
  interface SizedElement {
    readonly offsetWidth: number;
  }

  // DOMから表示モードの判定に必要な寸法を読む。書き込みはしない。
  // 左ナビの幅はhtmlへ有効化属性を付けた後（CSSでheaderの伸長を止めた後）に読む必要がある。
  export function measureLayout(
    roots: LayoutRoots,
    view: LayoutView,
    documentElement: { readonly clientWidth: number },
  ): MeasuredLayout {
    const headerWidthPx = roots.header === null ? 0 : widthOf(roots.header);
    const sidebar = roots.sidebarColumn;
    return {
      // innerWidthが0になる環境ではdocumentElementの幅で代える。
      viewportWidthPx: view.innerWidth || documentElement.clientWidth,
      headerWidthPx: headerWidthPx > 0 ? headerWidthPx : undefined,
      hasSidebar: sidebar !== null && widthOf(sidebar) > 0 && view.getComputedStyle(sidebar).display !== "none",
    };
  }

  // 要素の描画幅（px）。
  function widthOf(element: Element): number {
    return (element as unknown as SizedElement).offsetWidth;
  }
}
