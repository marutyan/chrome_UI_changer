namespace UiChanger.X {
  // html要素へ付ける有効化属性とモード属性の書き込みだけを担う。content.cssはこの2つの属性でだけ有効になる。
  export class DocumentLayoutState {
    constructor(private readonly element: Element) {}

    // CSSを有効にする。左ナビの幅はこの後に実測する（CSSがheaderの伸長を止めた後の幅を読むため）。
    setEnabled(): void {
      this.element.setAttribute(HTML_ATTRIBUTES.ENABLED, "true");
    }

    setLayoutMode(mode: LayoutMode): void {
      this.element.setAttribute(HTML_ATTRIBUTES.LAYOUT, mode);
    }

    // 付けた属性をすべて外し、Xの標準表示へ戻す。
    clear(): void {
      this.element.removeAttribute(HTML_ATTRIBUTES.ENABLED);
      this.element.removeAttribute(HTML_ATTRIBUTES.LAYOUT);
    }
  }
}
