namespace UiChanger.Gemini {
  // 役割の計画をDOMへ反映し、不要になった目印を外す。書き込むのはROLE_ATTRIBUTEの1属性だけにする。
  // 前回との差分だけを書き、ストリーミング中に毎フレーム同じ値を書き直さない。
  export class DomTagger {
    // 前回目印を付けた要素。DOMから外れた後に戻ってきた要素も片付けられるよう覚えておく。
    private tagged = new Set<Element>();

    // rootは文書全体の走査に使う。目印の撤去漏れを防ぐため、計画の範囲ではなく文書全体から古い目印を探す。
    constructor(private readonly root: ParentNode) {}

    // 計画どおりに目印を付け、計画にない要素の目印を外す。
    apply(plan: ReadonlyMap<Element, ReadonlySet<LayoutRole>>): void {
      const stale = this.collectTaggedElements();
      for (const [element, roles] of plan) {
        stale.delete(element);
        const value = serializeRoles(roles);
        if (value === "") {
          stale.add(element);
        } else if (element.getAttribute(ROLE_ATTRIBUTE) !== value) {
          element.setAttribute(ROLE_ATTRIBUTE, value);
        }
      }
      for (const element of stale) {
        element.removeAttribute(ROLE_ATTRIBUTE);
      }
      this.tagged = new Set(Array.from(plan.keys()).filter((element) => !stale.has(element)));
    }

    // 付けた目印をすべて外す。disableと、会話画面でなくなったときに呼ぶ。
    clear(): void {
      this.apply(new Map());
    }

    // 前回付けた要素と、文書内で目印を持つ要素を合わせて返す。
    private collectTaggedElements(): Set<Element> {
      const elements = new Set(this.tagged);
      for (const element of this.root.querySelectorAll(`[${ROLE_ATTRIBUTE}]`)) {
        elements.add(element);
      }
      return elements;
    }
  }
}
