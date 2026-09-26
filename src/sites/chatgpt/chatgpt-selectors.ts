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
    // assistant本文の入れ物。直下の子が段落、見出し、コード、表、数式などのブロックになる。
    contentRoot: '[data-markdown-text-style="assistant-message"]',
    // 要素自身がこれに当たれば横長ブロックとする。
    // [data-markdown-copy][data-theme]はコードブロック、[data-math-display="true"]はブロック数式、
    // [data-wide-block]と[data-wide-markdown-block]はChatGPT自身が横長として扱う表や画像の印。
    wideSelf:
      'pre, table, figure, img, svg, canvas, video, [role="table"], [data-wide-block], [data-wide-markdown-block], [data-markdown-copy][data-theme], [data-math-display="true"], .katex-display, [data-testid*="research" i], [data-testid*="tool" i]',
    // 子孫にこれを含めば横長ブロックとする。インラインのコードは<code>ではなくspanのため、コードブロックは外枠の属性で判定する。
    wideDescendant:
      'pre, table, figure, [role="table"], [data-wide-block], [data-wide-markdown-block], [data-markdown-copy][data-theme], [data-math-display="true"], .katex-display',
    // 直下の子がこれに当たれば横長ブロックとする。段落内のアイコン（button内のsvgなど）で全幅化しないよう、直下に限る。
    wideDirectChild: 'img, svg, canvas, video, [data-testid*="research" i], [data-testid*="tool" i]',
  } as const;
}
