namespace UiChanger.ChatGpt {
  // 1要素へ拡張が付けているclassと、最初に付ける前のclass属性。撤去時に元の属性へ正確に戻すために持つ。
  interface AppliedTags {
    readonly classes: Set<LayoutClassName>;
    // 付与前のclass属性の文字列。属性がなかった場合はnull。
    readonly originalAttribute: string | null;
    // 付与前のclassの並び。撤去後の並びと同じなら、ページ側は変更していないとみなして元の文字列へ戻す。
    readonly originalTokens: string;
  }

  // 付与計画をDOMへ反映する。前回の反映との差分だけを付け外しし、計画から外れた要素の印を残さない。
  // 付与した要素を自分で覚えるため、SPA遷移やComposerの外枠の移動で古い要素に印が残らず、clearで全部を外せる。
  export class ClassTagger {
    private readonly applied = new Map<Element, AppliedTags>();

    // 計画にない印を外し、計画にある印を付ける。
    // classListのadd/removeは値が同じでもclass属性を書き直すため、付け外しが必要なときだけ呼び、毎フレームの再計算でDOMを書き換えない。
    apply(plan: TagPlan): void {
      for (const [element, record] of this.applied) {
        const planned = plan.get(element);
        for (const className of record.classes) {
          if (planned?.has(className) !== true) {
            if (element.classList.contains(className)) {
              element.classList.remove(className);
            }
            record.classes.delete(className);
          }
        }
        if (record.classes.size === 0) {
          this.restoreClassAttribute(element, record);
          this.applied.delete(element);
        }
      }

      for (const [element, classes] of plan) {
        let record = this.applied.get(element);
        if (record === undefined) {
          const originalAttribute = element.getAttribute("class");
          record = { classes: new Set(), originalAttribute, originalTokens: classTokens(element) };
          this.applied.set(element, record);
        }
        for (const className of classes) {
          if (!element.classList.contains(className)) {
            element.classList.add(className);
          }
          record.classes.add(className);
        }
      }
    }

    // 付けた印をすべて外し、class属性を付与前の文字列へ戻す。
    clear(): void {
      this.apply(new Map());
    }

    // 印を付けている要素の数。撤去漏れをテストで確かめるために使う。
    taggedElementCount(): number {
      return this.applied.size;
    }

    // classListの操作は空白を詰めたり空のclass属性を残したりするため、ページが変更していなければ元の文字列へ戻す。
    private restoreClassAttribute(element: Element, record: AppliedTags): void {
      if (classTokens(element) !== record.originalTokens) {
        return;
      }
      if (record.originalAttribute === null) {
        element.removeAttribute("class");
      } else if (element.getAttribute("class") !== record.originalAttribute) {
        element.setAttribute("class", record.originalAttribute);
      }
    }
  }

  // 要素のclassを順序どおりに空白1つで連結する。class属性の文字列の書き方の違いを無視して比べるために使う。
  function classTokens(element: Element): string {
    return Array.from(element.classList).join(" ");
  }
}
