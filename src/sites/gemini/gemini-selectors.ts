namespace UiChanger.Gemini {
  // GeminiのDOMを探すselectorの単一情報源。Gemini更新で表示が効かなくなったら、まずここを確認する。
  // 意味を持つcustom element・属性を優先し、hash class、深いnth-child、表示文言には依存しない。

  // メイン領域。Geminiではサイドバーもこの中に入る。
  export const MAIN_SELECTOR = "main, [role='main']";

  // 会話の列（サイドバーを含まない）。幅の計測と、会話要素を探す範囲に使う。
  export const CHAT_WINDOW_SELECTOR = "chat-window";

  // Modelの応答メッセージ。
  export const ASSISTANT_SELECTOR = [
    "model-response",
    '[data-test-id="model-response"]',
    ".model-response",
    ".gemini-response",
  ].join(",");

  // Userの発言メッセージ。
  export const USER_SELECTOR = [
    "user-query",
    '[data-test-id="user-query"]',
    ".user-query",
    ".gemini-user-message",
  ].join(",");

  // ModelとUserの両方のメッセージ。
  export const MESSAGE_SELECTOR = `${ASSISTANT_SELECTOR},${USER_SELECTOR}`;

  // 1往復分の会話を包む要素のclass名。ターン境界の判定に使う。
  export const CONVERSATION_CONTAINER_CLASS = "conversation-container";
  export const CONVERSATION_CONTAINER_SELECTOR = `.${CONVERSATION_CONTAINER_CLASS}`;

  // メッセージからの祖先探索で、ここに当たったらその要素をターンとみなすselector。
  export const TURN_CONTAINER_SELECTOR = [
    "chat-window > *",
    ".conversation-container > *",
    '[class*="turn"]',
    '[data-test-id*="turn"]',
    "article",
  ].join(",");

  // 画面下部の入力欄一式を包む要素。入力欄の幅を決める枠として使う。
  export const BOTTOM_CONTAINER_SELECTOR = ".bottom-container";

  // 入力欄一式を包むGeminiの部品。2026年9月の実DOMには.bottom-containerがなく、これが入力欄の枠になる。
  // この外側の.chat-containerは会話の履歴も含むため、枠をここより外へ広げない。
  export const INPUT_CONTAINER_SELECTOR = "input-container";

  // 会話画面であることの証拠になる入力欄。一般的なform・textareaは設定画面などにもあるため証拠にしない。
  export const COMPOSER_EVIDENCE_SELECTOR = ".input-area-container, rich-textarea";

  // 入力欄の候補。querySelectorはselector listの順ではなく文書順で返すため、配列の順に1つずつ探す。
  export const COMPOSER_SELECTORS = [".input-area-container", ".bottom-container form", "form"] as const;

  // 入力欄の候補が見つからないときに、入力部品から入力欄を逆算するための候補。配列の順に探す。
  export const COMPOSER_INPUT_SELECTORS = [
    "rich-textarea",
    '[contenteditable="true"][role="textbox"]',
    '[contenteditable="true"]',
    "textarea",
  ] as const;

  // 入力部品から入力欄を逆算するときの到達先。
  export const COMPOSER_FROM_INPUT_SELECTOR = "form, .input-area-container";

  // 入力欄の内側で、入力欄と同じ幅に広げる要素。
  export const COMPOSER_INNER_SELECTOR = "input-area-v2, .input-area";

  // Userメッセージの吹き出し本体。
  export const USER_BUBBLE_SELECTOR = ".user-query-bubble-with-background";

  // Model応答のMarkdown本文の親。
  export const MARKDOWN_SELECTOR = [".markdown", ".markdown-main-panel", '[class~="markdown"]'].join(",");

  // Markdownが見つからないときに本文の親とみなす要素。
  export const EXPLICIT_CONTENT_ROOT_SELECTOR = [
    MARKDOWN_SELECTOR,
    "message-content",
    ".message-content",
    ".text-content",
    "[data-message-content]",
    '[class*="message-content"]',
  ].join(",");

  // 本文の親を推定するときに、本文らしさの点数を上げるブロック要素。
  export const SEMANTIC_BLOCK_SELECTOR = [
    "p",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "ul",
    "ol",
    "blockquote",
    "pre",
    "table",
    "figure",
    "details",
    "hr",
    "code-block",
  ].join(",");

  // ブロックの内側で、ブロックの幅へ合わせて内部スクロールさせる要素。
  export const BLOCK_INNER_SELECTOR = [
    "pre",
    "code-block",
    "table",
    '[role="table"]',
    ".table-block",
    ".table-block-component",
    ".horizontal-scroll-wrapper",
    ".katex-display",
  ].join(",");

  // ブロックの内側の表本体。列が多い表を内容に合わせて広げ、外側の枠でスクロールさせる。
  export const BLOCK_TABLE_SELECTOR = "table";

  // ブロックの内側で、Geminiが付ける最大幅と中央寄せの余白を外す、表の横スクロールの枠。
  // 2026年9月の実DOMでは、.table-contentと.table-footerの左右のpaddingで表を900px幅の中央に置いている。
  export const BLOCK_SCROLLER_SELECTOR = ".table-block, .horizontal-scroll-wrapper, .table-content, .table-footer";

  // ブロックの内側で、枠からはみ出さないよう縮める画像類。ボタンのアイコン（svg）は寸法を変えないよう含めない。
  export const BLOCK_MEDIA_SELECTOR = "img, figure, canvas";

  // Model応答の本文の親の外にある見出し欄、ボタン欄とその中身、思考過程の欄。
  // Geminiはどれも708px幅で中央に置く（2026年9月の実DOMのCSS）ため、本文の親と同じ左端と幅へ揃える。
  export const RESPONSE_CHROME_SELECTOR = [
    ".response-container-header",
    ".response-container-footer",
    ".response-footer",
    "message-actions",
    ".thoughts-container",
  ].join(",");
}
