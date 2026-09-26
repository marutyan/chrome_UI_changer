namespace UiChanger.ChatGpt {
  // どの要素へどのclassを付けるかの計画。DOMを変更せずに作り、ClassTaggerが実際のDOMへ反映する。
  // 判定と書き込みを分けることで、付与の内容を単体テストで確かめられ、不要になった印の撤去も差分で行える。
  export type TagPlan = ReadonlyMap<Element, ReadonlySet<LayoutClassName>>;

  // 会話画面のmainから付与計画を作る。発言のturn、Composer、assistant本文のブロックが対象になる。
  export function planLayoutTags(main: Element): TagPlan {
    const plan = new Map<Element, Set<LayoutClassName>>();
    const add = (element: Element, className: LayoutClassName): void => {
      const classes = plan.get(element) ?? new Set<LayoutClassName>();
      classes.add(className);
      plan.set(element, classes);
    };

    for (const message of Array.from(main.querySelectorAll(CHATGPT_SELECTORS.message))) {
      planMessage(main, message, add);
    }
    planComposer(main, add);
    return plan;
  }

  // 付与計画へ1件足す関数。planLayoutTagsの内部で部品ごとの処理から使う。
  type AddTag = (element: Element, className: LayoutClassName) => void;

  // 1つの発言について、turn、turnFrame、その間の要素、assistantなら本文ブロックの印を計画する。
  // userの吹き出し自体には印を付けず、ChatGPT標準の吹き出し幅と右寄せを保つ。
  function planMessage(main: Element, message: Element, add: AddTag): void {
    const turn = message.closest(CHATGPT_SELECTORS.turn);
    if (turn === null || !main.contains(turn)) {
      return;
    }
    const frame = findDirectChildUnder(turn, message);
    if (frame === null) {
      return;
    }
    add(turn, LAYOUT_CLASSES.turn);
    add(frame, LAYOUT_CLASSES.turnFrame);
    for (const element of ancestorsBelow(message, frame)) {
      add(element, LAYOUT_CLASSES.widthPath);
    }
    if (message.getAttribute(MESSAGE_ROLE_ATTRIBUTE) === "assistant") {
      add(message, LAYOUT_CLASSES.assistantMessage);
      planAssistantContent(message, add);
    }
  }

  // assistant本文の入れ物と、その直下の各ブロックをtextまたはwideとして計画する。
  function planAssistantContent(message: Element, add: AddTag): void {
    const root = findContentRoot(message);
    add(root, LAYOUT_CLASSES.contentRoot);
    for (const block of Array.from(root.children)) {
      add(block, classifyContentBlock(block) === "wide" ? LAYOUT_CLASSES.wideBlock : LAYOUT_CLASSES.textBlock);
    }
  }

  // Composer、その外枠、その間の要素を計画する。外枠を安全に決められないときはComposerにも印を付けない。
  function planComposer(main: Element, add: AddTag): void {
    const composer = findComposer(main);
    if (composer === null) {
      return;
    }
    const frame = findComposerFrame(main, composer);
    if (frame === null) {
      return;
    }
    add(composer, LAYOUT_CLASSES.composer);
    add(frame, LAYOUT_CLASSES.composerFrame);
    for (const element of ancestorsBelow(composer, frame)) {
      add(element, LAYOUT_CLASSES.composerPath);
    }
  }
}
