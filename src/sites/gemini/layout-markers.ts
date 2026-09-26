namespace UiChanger.Gemini {
  // 拡張がGeminiのDOMへ付ける目印の単一情報源。content.cssはここにある名前だけを参照する。
  // Geminiのclass属性はAngularの再描画で書き換わることがあるため、目印はclassではなく専用のdata属性に置く。

  // 各要素へ付ける役割の属性名。値は役割名の空白区切りで、CSSは[data-uic-gemini~="役割"]で参照する。
  export const ROLE_ATTRIBUTE = "data-uic-gemini";

  // レイアウト上の役割の一覧。並び順は属性値へ書き出す順序になり、同じ役割集合なら常に同じ文字列になる。
  export const LAYOUT_ROLES = [
    // ターンの親からchat-windowの手前までの祖先。会話キャンバスを狭めないよう全幅にする。
    "conversation-path",
    // 1回の発言を包む要素と、User発言のターン（右寄せにする）。
    "turn",
    "user-turn",
    // ターン内で会話キャンバス幅を持つ要素。
    "turn-frame",
    // turn-frameからメッセージ要素までの間の要素。
    "width-path",
    "assistant-message",
    "user-message",
    // Userメッセージから吹き出しまでの間の要素と、吹き出し本体。
    "user-path",
    "user-bubble",
    // Model応答の本文の親と、その直下のブロック。文章、コード、表、数式、画像をすべて会話キャンバスの幅にする。
    "content-root",
    "block",
    // ブロック内のコード・表・数式、表本体、横スクロールの枠、画像類。ブロックの幅いっぱいに広げる。
    "block-inner",
    "block-table",
    "block-scroller",
    "block-media",
    // 本文の親の外にある応答の見出し欄、ボタン欄、思考過程の欄。本文と同じ左端と幅へ揃える。
    "response-chrome",
    // 入力欄、その幅を決める枠、枠から入力欄までの間の要素、入力欄の内側。
    "composer",
    "composer-frame",
    "composer-path",
    "composer-inner",
  ] as const;

  // 役割名の型。LAYOUT_ROLESから導き、CSSと実装で使う名前を1か所に保つ。
  export type LayoutRole = (typeof LAYOUT_ROLES)[number];

  // html要素へ付ける属性。CSSの全規則はenabledとlayout="wide"の両方が付いたときだけ効く。
  export const ROOT_ATTRIBUTES = {
    // ONで、会話画面の幅を測れた間だけ"true"。
    enabled: "data-uic-gemini-enabled",
    // 対象画面の幅を測れた間だけ"wide"または"compact"。
    layout: "data-uic-gemini-layout",
    // 入力欄を本文の親の左端と幅へ揃える値を測れた間だけ"aligned"。
    composer: "data-uic-gemini-composer",
  } as const;

  // html要素のstyleへ書くCSS変数。値はすべてpx。
  export const CSS_VARIABLES = {
    gutter: "--uic-gemini-gutter",
    canvasWidth: "--uic-gemini-canvas-width",
    // 入力欄の基準の箱の左端から本文の親の左端までの距離。
    composerInset: "--uic-gemini-composer-inset",
    composerWidth: "--uic-gemini-composer-width",
  } as const;

  // 役割の集合を属性値へ変換する。LAYOUT_ROLESの順で並べ、同じ集合なら同じ文字列にして不要な書き込みを避ける。
  export function serializeRoles(roles: ReadonlySet<LayoutRole>): string {
    return LAYOUT_ROLES.filter((role) => roles.has(role)).join(" ");
  }
}
