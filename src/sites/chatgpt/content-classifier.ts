namespace UiChanger.ChatGpt {
  // assistant本文の1ブロックの種類。"text"は本文幅、"wide"は会話キャンバス幅で表示する。
  export type ContentBlockKind = "text" | "wide";

  // assistantの発言から本文ブロックを直下に持つ要素を探す。DOMを読むだけで変更しない。
  // 明示的な入れ物（.markdownなど）を優先し、なければ本文らしい子を最も多く持つdivを選ぶ。どれも本文らしくなければ発言自身を返す。
  export function findContentRoot(message: Element): Element {
    const explicit = message.querySelector(CHATGPT_SELECTORS.contentRoot);
    if (explicit !== null) {
      return explicit;
    }

    let bestCandidate = message;
    let bestScore = scoreContentRoot(message);
    for (const candidate of Array.from(message.querySelectorAll("div"))) {
      const score = scoreContentRoot(candidate);
      if (score > bestScore) {
        bestCandidate = candidate;
        bestScore = score;
      }
    }
    return bestCandidate;
  }

  // 本文ブロックを分類する。未知の要素は本文扱いにし、操作UIなどを誤って全幅にしない。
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

  // 本文の入れ物らしさの点数。直下の意味要素と横長ブロックに2点、意味要素を子孫に含む子に1点を与える。
  function scoreContentRoot(candidate: Element): number {
    let score = 0;
    for (const child of Array.from(candidate.children)) {
      if (child.matches(CHATGPT_SELECTORS.semanticBlock)) {
        score += 2;
      } else if (child.querySelector(CHATGPT_SELECTORS.semanticBlock) !== null) {
        score += 1;
      }
      if (isWideContent(child)) {
        score += 2;
      }
    }
    return score;
  }
}
