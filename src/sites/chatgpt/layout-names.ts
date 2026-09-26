namespace UiChanger.ChatGpt {
  // 拡張がChatGPTのDOMへ付けるclass名。付与、撤去、content.cssがこの名前を使い、CSSとの一致は単体テストで確かめる。
  // 名前をここだけに置き、付与箇所と撤去箇所で名前がずれないようにする。
  export const LAYOUT_CLASSES = {
    // ターンを並べる会話列。ChatGPTの列幅の変数を本文幅へ置き換える。
    thread: "uic-chatgpt-thread",
    // 入力欄を含む下部の外枠。会話列と同じく、ChatGPTの列幅の変数を本文幅へ置き換える。
    composerFrame: "uic-chatgpt-composer-frame",
    // 本文の列から左右へはみ出させ、会話キャンバス幅まで広げるコード、表、画像、数式など。
    wideBlock: "uic-chatgpt-wide-block",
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
    textWidth: "--uic-chatgpt-text-width",
    canvasWidth: "--uic-chatgpt-canvas-width",
  } as const;
}
