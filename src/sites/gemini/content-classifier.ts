namespace UiChanger.Gemini {
  // Model応答の本文の親（Markdown）を探す。本文の親の直下のブロックは、種類によらずすべて会話キャンバスの幅にする。
  // DOMを読むだけで書き込まない。付与はlayout-plan.tsとdom-tagger.tsが行う。

  // Modelメッセージ内の本文の親をすべて返す。
  // 思考過程の欄と回答のように1つのメッセージにMarkdownが複数あることがあるため、入れ子でないMarkdownをすべて対象にする。
  // Markdownがなければ明示的な本文要素、それもなければ本文らしさの点数が最も高い要素を1つ返す。
  export function findContentRoots(message: Element): Element[] {
    const markdownRoots = Array.from(message.querySelectorAll(MARKDOWN_SELECTOR)).filter(
      (candidate) => !hasAncestorMatching(candidate, message, MARKDOWN_SELECTOR),
    );
    if (markdownRoots.length > 0) {
      return markdownRoots;
    }

    const explicit = message.querySelector(EXPLICIT_CONTENT_ROOT_SELECTOR);
    if (explicit !== null) {
      return [explicit];
    }

    let bestCandidate: Element = message;
    let bestScore = scoreContentRoot(message);
    for (const candidate of message.querySelectorAll("div, section, article")) {
      const score = scoreContentRoot(candidate);
      if (score > bestScore) {
        bestCandidate = candidate;
        bestScore = score;
      }
    }
    return [bestCandidate];
  }

  // 直下の子に段落・見出し・コード・表などのブロックが多いほど高い点数を返す。
  function scoreContentRoot(candidate: Element): number {
    let score = 0;
    for (const child of candidate.children) {
      if (child.matches(SEMANTIC_BLOCK_SELECTOR)) {
        score += 2;
      } else if (child.querySelector(SEMANTIC_BLOCK_SELECTOR) !== null) {
        score += 1;
      }
    }
    return score;
  }
}
