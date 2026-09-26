namespace UiChanger.ChatGpt {
  // assistant本文の1ブロックの種類。"text"は本文の列の幅のまま、"wide"は会話キャンバス幅まで広げて表示する。
  export type ContentBlockKind = "text" | "wide";

  // 本文ブロックを分類する。DOMを読むだけで変更しない。未知の要素は本文扱いにし、操作UIなどを誤って全幅にしない。
  export function classifyContentBlock(block: Element): ContentBlockKind {
    return isWideContent(block) ? "wide" : "text";
  }

  // 横長ブロックかを判定する。要素自身、子孫、直下の子の3段階で判定する。
  function isWideContent(element: Element): boolean {
    return (
      element.matches(CHATGPT_SELECTORS.wideSelf) ||
      element.querySelector(CHATGPT_SELECTORS.wideDescendant) !== null ||
      Array.from(element.children).some((child) => child.matches(CHATGPT_SELECTORS.wideDirectChild))
    );
  }
}
