namespace UiChanger.ChatGpt {
  // 拡張がChatGPTのDOMへ付けるclass名。付与、撤去、content.cssがこの名前を使い、CSSとの一致は単体テストで確かめる。
  // 名前をここだけに置き、付与箇所と撤去箇所で名前がずれないようにする。
  export const LAYOUT_CLASSES = {
    // 会話の1発言分の外枠（article）。幅の上限を外す。
    turn: "uic-chatgpt-turn",
    // turn直下で、会話キャンバスの幅と中央寄せを受け持つ要素。
    turnFrame: "uic-chatgpt-turn-frame",
    // turnFrameから発言までの間にある、幅の上限を持つ中間要素。
    widthPath: "uic-chatgpt-width-path",
    assistantMessage: "uic-chatgpt-assistant-message",
    // assistantの本文ブロックを直下に持つ要素（通常は.markdown）。
    contentRoot: "uic-chatgpt-content-root",
    // 本文幅で表示する段落、見出し、箇条書きなど。
    textBlock: "uic-chatgpt-text-block",
    // 会話キャンバス幅で表示するコード、表、画像、数式など。
    wideBlock: "uic-chatgpt-wide-block",
    // Composerの外側で、会話キャンバスの幅と中央寄せを受け持つ要素。
    composerFrame: "uic-chatgpt-composer-frame",
    // composerFrameからComposerまでの間にある中間要素。
    composerPath: "uic-chatgpt-composer-path",
    // 入力欄のform。本文と同じ幅で中央へ置く。
    composer: "uic-chatgpt-composer",
  } as const;

  // 拡張が付けるclass名のどれか。付与計画の型に使い、一覧にない名前を付けられないようにする。
  export type LayoutClassName = (typeof LAYOUT_CLASSES)[keyof typeof LAYOUT_CLASSES];

  // html要素へ付ける属性。会話画面を特定できた間だけ付き、値は"wide"か"compact"。
  // content.cssの全規則は"wide"のときだけ効くため、属性がない間とcompactの間はChatGPT標準の表示になる。
  export const LAYOUT_MODE_ATTRIBUTE = "data-uic-chatgpt-layout";

  // LAYOUT_MODE_ATTRIBUTEの値。
  export type LayoutMode = "wide" | "compact";

  // html要素のinline styleへ書くCSS変数名。値はcalculateLayoutMetricsの結果（px）。
  export const LAYOUT_CSS_VARIABLES = {
    gutter: "--uic-chatgpt-gutter",
    textWidth: "--uic-chatgpt-text-width",
    canvasWidth: "--uic-chatgpt-canvas-width",
  } as const;
}
