namespace UiChanger.ChatGpt {
  // 会話画面の主領域を探す。ターンまたは会話画面の入力欄を含むmainだけを返し、見つからなければnullを返す。
  // 新規チャット、設定、ライブラリ、GPT一覧、ログインなどの画面ではnullになり、拡張は何もしない。
  export function findConversationMain(root: ParentNode): HTMLElement | null {
    for (const main of Array.from(root.querySelectorAll<HTMLElement>(CHATGPT_SELECTORS.main))) {
      if (main.querySelector(CHATGPT_SELECTORS.turn) !== null || main.querySelector(CHATGPT_SELECTORS.threadComposer) !== null) {
        return main;
      }
    }
    return null;
  }

  // main内の会話列をすべて返す。会話列の幅を会話キャンバス幅にするために使う。
  export function findThreadColumns(main: Element): Element[] {
    return Array.from(main.querySelectorAll(CHATGPT_SELECTORS.threadColumn));
  }

  // 会話列の中の表の外枠をすべて返す。会話列の外（mainの中の別パネルなど）の表は返さない。
  export function findTableFrames(column: Element): Element[] {
    return Array.from(column.querySelectorAll(CHATGPT_SELECTORS.tableFrame));
  }

  // 会話画面の入力欄を含む外枠を探す。外枠がないか、mainそのものやmainの外にある場合はnullを返し、入力欄の幅を変えない。
  export function findComposerFrame(main: Element): Element | null {
    const composer = main.querySelector(CHATGPT_SELECTORS.threadComposer);
    const frame = composer?.closest(CHATGPT_SELECTORS.composerFrame) ?? null;
    if (frame === null || frame === main || !main.contains(frame)) {
      return null;
    }
    return frame;
  }
}
