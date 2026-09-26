namespace UiChanger.ChatGpt {
  // どの要素へどのclassを付けるかの計画。DOMを変更せずに作り、ClassTaggerが実際のDOMへ反映する。
  // 判定と書き込みを分けることで、付与の内容を単体テストで確かめられ、不要になった印の撤去も差分で行える。
  export type TagPlan = ReadonlyMap<Element, ReadonlySet<LayoutClassName>>;

  // 会話画面のmainから付与計画を作る。会話列、入力欄の外枠、会話列の中のassistant本文の横長ブロックが対象になる。
  // 幅はChatGPTが会話列と外枠で宣言するCSS変数を置き換えて決めるため、ターン、発言、userの吹き出し、本文の段落には印を付けない。
  export function planLayoutTags(main: Element): TagPlan {
    const plan = new Map<Element, Set<LayoutClassName>>();
    const add = (element: Element, className: LayoutClassName): void => {
      const classes = plan.get(element) ?? new Set<LayoutClassName>();
      classes.add(className);
      plan.set(element, classes);
    };

    for (const column of findThreadColumns(main)) {
      add(column, LAYOUT_CLASSES.thread);
      for (const contentRoot of Array.from(column.querySelectorAll(CHATGPT_SELECTORS.contentRoot))) {
        for (const block of Array.from(contentRoot.children)) {
          if (classifyContentBlock(block) === "wide") {
            add(block, LAYOUT_CLASSES.wideBlock);
          }
        }
      }
    }
    const composerFrame = findComposerFrame(main);
    if (composerFrame !== null) {
      add(composerFrame, LAYOUT_CLASSES.composerFrame);
    }
    return plan;
  }
}
