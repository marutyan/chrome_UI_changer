namespace UiChanger.ChatGpt {
  // Composerから外側へ最大何段までたどってcomposerFrameを探すか。移行元と同じ値で、
  // ChatGPTではformから入力欄全体の外枠（#thread-bottom-container）まで4段ある。
  const COMPOSER_FRAME_MAX_CLIMB = 5;

  // 会話画面の主領域を探す。発言またはComposerを含むmainだけを返し、見つからなければnullを返す。
  // 設定、ライブラリ、GPT一覧、ログインなどの画面ではnullになり、拡張は何もしない。
  export function findConversationMain(root: ParentNode): HTMLElement | null {
    for (const main of Array.from(root.querySelectorAll<HTMLElement>(CHATGPT_SELECTORS.main))) {
      if (main.querySelector(CHATGPT_SELECTORS.message) !== null || findComposer(main) !== null) {
        return main;
      }
    }
    return null;
  }

  // root内の入力欄のformを探す。専用のformを優先し、なければ入力要素の祖先のformを使う。
  export function findComposer(root: ParentNode): Element | null {
    const primary = root.querySelector(CHATGPT_SELECTORS.composerForm);
    if (primary !== null) {
      return primary;
    }
    return root.querySelector(CHATGPT_SELECTORS.composerInput)?.closest("form") ?? null;
  }

  // Composerの外枠を探す。発言を含む要素とmainの手前で止め、Composer周りの要素だけを返す。
  // composerの親がmainそのものなど、mainより内側に外枠を置けない場合はnullを返し、Composerの幅を変えない。
  export function findComposerFrame(main: Element, composer: Element): Element | null {
    const composerParent = composer.parentElement;
    if (composerParent === null || composerParent === main || !main.contains(composerParent)) {
      return null;
    }
    let frame: Element = composerParent;
    for (let climbed = 0; climbed < COMPOSER_FRAME_MAX_CLIMB; climbed++) {
      const parent: Element | null = frame.parentElement;
      if (parent === null || parent === main || parent.querySelector(CHATGPT_SELECTORS.message) !== null) {
        break;
      }
      frame = parent;
    }
    return frame;
  }

  // ancestorの子のうち、descendantを含む要素を返す。descendantがancestorの子孫でなければnullを返す。
  // turn直下のturnFrameを決めるために使う。
  export function findDirectChildUnder(ancestor: Element, descendant: Element): Element | null {
    let current: Element | null = descendant;
    while (current !== null && current.parentElement !== ancestor) {
      current = current.parentElement;
    }
    return current;
  }

  // descendantの親からboundaryの手前までの祖先を、内側から順に返す。
  // boundaryがdescendantの祖先でない場合は空配列を返し、boundaryの外（main、body、html）まで印を付けないようにする。
  export function ancestorsBelow(descendant: Element, boundary: Element): Element[] {
    const path: Element[] = [];
    let current = descendant.parentElement;
    while (current !== null && current !== boundary) {
      path.push(current);
      current = current.parentElement;
    }
    return current === boundary ? path : [];
  }
}
