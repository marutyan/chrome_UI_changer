namespace UiChanger.X {
  // タグ付け計画に従って要素のclassを付け外しする。DOMへの書き込みはclassList（と空になったclass属性の削除）だけ。
  // 付けた要素を覚えておき、計画から外れた要素（SPA遷移で役割が変わった要素、DOMから外れた要素を含む）からは外す。
  export class ClassTagger {
    // classごとに、いま付けている要素。
    private readonly tagged = new Map<XClassName, Set<Element>>();
    // 付ける前にclass属性を持っていなかった要素。外して空になったらclass属性ごと消し、元のDOMへ戻す。
    private readonly createdClassAttribute = new WeakSet<Element>();

    // 計画どおりの状態にする。計画にない要素から先に外し、その後に付ける。
    apply(plan: TagPlan): void {
      for (const className of ALL_CLASS_NAMES) {
        const wanted = new Set(plan.get(className) ?? []);
        const current = this.tagged.get(className) ?? new Set<Element>();
        for (const element of current) {
          if (!wanted.has(element)) {
            this.removeClass(element, className);
          }
        }
        for (const element of wanted) {
          this.addClass(element, className);
        }
        this.tagged.set(className, wanted);
      }
    }

    // 付けたclassをすべて外す。disableと、対象画面がなくなったときに呼ぶ。
    clear(): void {
      this.apply(new Map());
    }

    private addClass(element: Element, className: XClassName): void {
      if (!element.hasAttribute("class")) {
        this.createdClassAttribute.add(element);
      }
      element.classList.add(className);
    }

    private removeClass(element: Element, className: XClassName): void {
      element.classList.remove(className);
      if (element.classList.length === 0 && this.createdClassAttribute.has(element)) {
        element.removeAttribute("class");
        this.createdClassAttribute.delete(element);
      }
    }
  }
}
