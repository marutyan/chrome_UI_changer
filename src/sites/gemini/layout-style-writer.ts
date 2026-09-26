namespace UiChanger.Gemini {
  // 属性とCSS変数の書き込み先。本番ではhtml要素を渡し、テストでは偽物を渡す。
  export interface StyleTarget {
    getAttribute(name: string): string | null;
    setAttribute(name: string, value: string): void;
    removeAttribute(name: string): void;
    hasAttribute(name: string): boolean;
    readonly style: {
      readonly length: number;
      getPropertyValue(property: string): string;
      setProperty(property: string, value: string): void;
      removeProperty(property: string): unknown;
    };
  }

  // html要素へ有効の目印、レイアウト種別、寸法のCSS変数を書き、不要になったらすべて外す。
  // 書く前に今のDOMの値と比べ、同じなら書かない。ページ側がhtml要素の属性やstyleを書き換えても、次の再計算で戻せる。
  export class LayoutStyleWriter {
    // 最初にCSS変数を書く前からstyle属性があったか。なかった場合は、変数を外した後に残る空のstyle属性も外す。
    private styleAttributeExisted: boolean | null = null;

    constructor(private readonly target: StyleTarget) {}

    // 有効の目印、レイアウト種別、寸法を書く。nullなら会話画面を測れないため、すべて外して標準表示にする。
    // 会話画面でないページのhtml要素には何も残さないよう、有効の目印も会話画面を測れた間だけ付ける。
    writeLayout(metrics: LayoutMetrics | null): void {
      if (metrics === null) {
        this.removeAttributes([ROOT_ATTRIBUTES.enabled, ROOT_ATTRIBUTES.layout]);
        this.removeVariables([CSS_VARIABLES.gutter, CSS_VARIABLES.textWidth, CSS_VARIABLES.canvasWidth]);
        return;
      }
      this.writeAttribute(ROOT_ATTRIBUTES.enabled, "true");
      this.writeAttribute(ROOT_ATTRIBUTES.layout, metrics.compact ? "compact" : "wide");
      this.writeVariable(CSS_VARIABLES.gutter, metrics.gutterPx);
      this.writeVariable(CSS_VARIABLES.textWidth, metrics.textWidthPx);
      this.writeVariable(CSS_VARIABLES.canvasWidth, metrics.canvasWidthPx);
    }

    // 入力欄を本文へ揃える値を書く。nullなら外し、CSSは移行元と同じ中央寄せの幅へ戻る。
    writeComposerAlignment(alignment: ComposerAlignment | null): void {
      if (alignment === null) {
        this.removeAttributes([ROOT_ATTRIBUTES.composer]);
        this.removeVariables([CSS_VARIABLES.composerInset, CSS_VARIABLES.composerWidth]);
        return;
      }
      this.writeAttribute(ROOT_ATTRIBUTES.composer, "aligned");
      this.writeVariable(CSS_VARIABLES.composerInset, alignment.insetPx);
      this.writeVariable(CSS_VARIABLES.composerWidth, alignment.widthPx);
    }

    // 書いた属性とCSS変数をすべて外す。
    clear(): void {
      this.removeAttributes(Object.values(ROOT_ATTRIBUTES));
      this.removeVariables(Object.values(CSS_VARIABLES));
    }

    // 属性を書く。今の値と同じなら書かない。
    private writeAttribute(name: string, value: string): void {
      if (this.target.getAttribute(name) !== value) {
        this.target.setAttribute(name, value);
      }
    }

    // 付いている属性だけを外す。
    private removeAttributes(names: readonly string[]): void {
      for (const name of names) {
        if (this.target.hasAttribute(name)) {
          this.target.removeAttribute(name);
        }
      }
    }

    // CSS変数へpx値を書く。今の値と同じなら書かない。
    private writeVariable(variable: string, valuePx: number): void {
      const value = `${valuePx}px`;
      if (this.target.style.getPropertyValue(variable) === value) {
        return;
      }
      if (this.styleAttributeExisted === null) {
        this.styleAttributeExisted = this.target.hasAttribute("style");
      }
      this.target.style.setProperty(variable, value);
    }

    // 付いているCSS変数だけを外し、空になったstyle属性を片付ける。
    private removeVariables(variables: readonly string[]): void {
      for (const variable of variables) {
        if (this.target.style.getPropertyValue(variable) !== "") {
          this.target.style.removeProperty(variable);
        }
      }
      this.removeEmptyStyleAttribute();
    }

    // CSS変数を書く前にstyle属性がなく、今は中身が空なら、ブラウザが残した空のstyle属性を外す。
    private removeEmptyStyleAttribute(): void {
      if (this.target.style.length !== 0) {
        return;
      }
      if (this.styleAttributeExisted === false) {
        this.target.removeAttribute("style");
      }
      this.styleAttributeExisted = null;
    }
  }
}
