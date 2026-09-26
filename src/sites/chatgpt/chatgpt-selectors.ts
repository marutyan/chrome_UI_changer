namespace UiChanger.ChatGpt {
  // ChatGPTの画面を読み取るselector。ChatGPTのDOMに依存する文字列をここへ集め、画面更新時の保守箇所を1つにする。
  // 意味を持つ属性、意味要素、安定したclassの順に優先する。方針はdocs/sites/chatgpt.mdに書く。
  export const CHATGPT_SELECTORS = {
    // 会話画面の主領域。
    main: "main",
    // assistantまたはuserの発言。
    message: '[data-message-author-role="assistant"], [data-message-author-role="user"]',
    // 発言を包む1ターン分の外枠。
    turn: '[data-testid^="conversation-turn-"], article',
    // 入力欄のform。
    composerForm: 'form[data-type="unified-composer"]',
    // composerFormが見つからないときに、formを祖先から探すための入力要素。
    composerInput: '#prompt-textarea, [contenteditable="true"]',
    // assistant本文の入れ物として明示的に分かる要素。
    contentRoot: "[data-message-content], .markdown",
    // 本文の入れ物を推定するときに、直下にあれば本文らしいと判断する要素。
    semanticBlock: "p, h1, h2, h3, h4, h5, h6, ul, ol, blockquote, pre, table, figure, details, hr",
    // 要素自身がこれに当たれば横長ブロックとする。
    wideSelf:
      'pre, table, figure, img, svg, canvas, [role="table"], .katex-display, [data-testid*="research" i], [data-testid*="tool" i]',
    // 子孫にこれを含めば横長ブロックとする。
    wideDescendant: 'pre, table, figure, [role="table"], .katex-display',
    // 直下の子がこれに当たれば横長ブロックとする。段落内のアイコン（button内のsvgなど）で全幅化しないよう、直下に限る。
    wideDirectChild: 'img, svg, canvas, [data-testid*="research" i], [data-testid*="tool" i]',
  } as const;

  // 発言者を表す属性。値は"assistant"または"user"。
  export const MESSAGE_ROLE_ATTRIBUTE = "data-message-author-role";
}
