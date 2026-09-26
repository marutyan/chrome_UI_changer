namespace UiChanger.ChatGpt {
  // ChatGPTの画面を読み取るselector。ChatGPTのDOMに依存する文字列をここへ集め、画面更新時の保守箇所を1つにする。
  // 2026年9月の実DOMで確認した構造に合わせる。意味を持つ属性、意味要素、安定したclassの順に優先する。方針はdocs/sites/chatgpt.mdに書く。
  export const CHATGPT_SELECTORS = {
    // 会話画面の主領域。
    main: "main",
    // 会話の1ターン。会話画面かどうかの判定に使う。
    turn: "[data-turn-key]",
    // 会話画面の入力欄。新規チャットの入力欄はdata-composer-placement="home"になり、対象にしない。
    threadComposer: 'form[data-chatgpt-composer][data-composer-placement="thread"]',
    // ターンを並べる会話列。ChatGPTはこの要素で--thread-content-max-widthを宣言し、列の幅を決める。
    threadColumn: "[data-thread-user-message-navigation-content]",
    // 入力欄を含む下部の外枠。会話列と同じく--thread-content-max-widthを宣言し、入力欄の幅を決める。
    composerFrame: '[data-pip-obstacle="thread-footer"]',
    // assistant本文の表の外枠。ChatGPTはこの枠を内容の幅（width: fit-content）にする。
    tableFrame: "[data-markdown-table]",
  } as const;
}
