namespace UiChanger.ChatGpt {
  // どの要素へどのclassを付けるかの計画。DOMを変更せずに作り、ClassTaggerが実際のDOMへ反映する。
  // 判定と書き込みを分けることで、付与の内容を単体テストで確かめられ、不要になった印の撤去も差分で行える。
  export type TagPlan = ReadonlyMap<Element, ReadonlySet<LayoutClassName>>;

  // 会話画面のmainから付与計画を作る。会話列、入力欄の外枠、会話列の中の表の外枠が対象になる。
  // 幅はChatGPTが会話列と入力欄の外枠で宣言するCSS変数を置き換えて決める。表の外枠だけはChatGPTが内容の幅に固定するため、個別に印を付ける。
  // ターン、発言、ほかの本文のブロック、userの吹き出しには印を付けない。
  export function planLayoutTags(main: Element): TagPlan {
    const plan = new Map<Element, Set<LayoutClassName>>();
    for (const column of findThreadColumns(main)) {
      plan.set(column, new Set([LAYOUT_CLASSES.thread]));
      for (const tableFrame of findTableFrames(column)) {
        plan.set(tableFrame, new Set([LAYOUT_CLASSES.tableFrame]));
      }
    }
    const composerFrame = findComposerFrame(main);
    if (composerFrame !== null) {
      plan.set(composerFrame, new Set([LAYOUT_CLASSES.composerFrame]));
    }
    return plan;
  }
}
