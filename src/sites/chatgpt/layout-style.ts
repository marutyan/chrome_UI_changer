namespace UiChanger.ChatGpt {
  // 最初に書き込む前のstyle属性。撤去時に元の属性へ正確に戻すために持つ。
  interface OriginalStyle {
    // style属性の文字列。属性がなかった場合はnull。
    readonly attribute: string | null;
    // CSSOMでの内容。撤去後の内容と同じなら、ページ側は変更していないとみなして元の文字列へ戻す。
    readonly cssText: string;
  }

  // html要素へレイアウトの状態を書き込む。LAYOUT_MODE_ATTRIBUTEとCSS変数を付け、clearで元の状態へ戻す。
  // CSSの有効・無効はこの属性だけで切り替わるため、DOMへの書き込みのうちページ全体に効く部分をここへ閉じ込める。
  export class LayoutStyleWriter {
    // 前回書いた内容。同じ値の書き込みでstyle属性を変え続けないために使う。
    private lastWritten: string | null = null;
    private original: OriginalStyle | null = null;

    constructor(private readonly target: HTMLElement) {}

    // 寸法とcompact判定を書き込む。前回と同じ内容なら何もしない。
    apply(metrics: LayoutMetrics): void {
      const mode: LayoutMode = metrics.compact ? "compact" : "wide";
      const values: ReadonlyArray<readonly [string, string]> = [
        [LAYOUT_CSS_VARIABLES.gutter, `${metrics.gutterPx}px`],
        [LAYOUT_CSS_VARIABLES.textWidth, `${metrics.textWidthPx}px`],
        [LAYOUT_CSS_VARIABLES.canvasWidth, `${metrics.canvasWidthPx}px`],
      ];
      const written = `${mode};${values.map(([, value]) => value).join(";")}`;
      if (written === this.lastWritten) {
        return;
      }
      if (this.original === null) {
        this.original = { attribute: this.target.getAttribute("style"), cssText: this.target.style.cssText };
      }
      this.target.setAttribute(LAYOUT_MODE_ATTRIBUTE, mode);
      for (const [name, value] of values) {
        this.target.style.setProperty(name, value);
      }
      this.lastWritten = written;
    }

    // 属性とCSS変数を外す。書き込み前にstyle属性がなければ、空のstyle属性も残さない。
    clear(): void {
      this.target.removeAttribute(LAYOUT_MODE_ATTRIBUTE);
      for (const name of Object.values(LAYOUT_CSS_VARIABLES)) {
        this.target.style.removeProperty(name);
      }
      if (this.original !== null && this.target.style.cssText === this.original.cssText) {
        this.restoreStyleAttribute(this.original.attribute);
      }
      this.original = null;
      this.lastWritten = null;
    }

    // style属性を書き込み前の文字列へ戻す。
    private restoreStyleAttribute(attribute: string | null): void {
      if (attribute === null) {
        this.target.removeAttribute("style");
      } else if (this.target.getAttribute("style") !== attribute) {
        this.target.setAttribute("style", attribute);
      }
    }
  }
}
