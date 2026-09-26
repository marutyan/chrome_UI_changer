namespace UiChanger.Gemini {
  // Model応答の本文を本文幅ブロック（text）とキャンバス幅ブロック（wide）へ分ける判定。
  // DOMを読むだけで書き込まない。付与はlayout-plan.tsとdom-tagger.tsが行う。

  // 要素自身がwide blockに当たるかを判定するselector。
  const WIDE_SELF_SELECTOR = [...WIDE_DESCENDANT_TARGETS, ...WIDE_DIRECT_CHILD_TARGETS].join(",");

  // 深さを問わず含めばwide blockにするselector。
  const WIDE_DESCENDANT_SELECTOR = WIDE_DESCENDANT_TARGETS.join(",");

  // 直接の子にあるときだけwide blockにするselector。
  const WIDE_DIRECT_CHILD_SELECTOR = WIDE_DIRECT_CHILD_TARGETS.map((selector) => `:scope > ${selector}`).join(",");

  // 本文の親の直下の子をどちらの幅で表示するか。
  export type ContentBlockKind = "text" | "wide";

  // 本文の親の直下の子を分類する。未知の要素は、操作UIを誤って全幅にしないようtextにする。
  export function classifyContentBlock(element: Element): ContentBlockKind {
    return isWideContent(element) ? "wide" : "text";
  }

  // コード・表・画像・数式・既知の大型カードを含む要素ならtrue。
  export function isWideContent(element: Element): boolean {
    return (
      element.matches(WIDE_SELF_SELECTOR) ||
      element.querySelector(WIDE_DESCENDANT_SELECTOR) !== null ||
      element.querySelector(WIDE_DIRECT_CHILD_SELECTOR) !== null
    );
  }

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

  // 直下の子に本文ブロックやwide blockが多いほど高い点数を返す。
  function scoreContentRoot(candidate: Element): number {
    let score = 0;
    for (const child of candidate.children) {
      if (child.matches(SEMANTIC_BLOCK_SELECTOR)) {
        score += 2;
      } else if (child.querySelector(SEMANTIC_BLOCK_SELECTOR) !== null) {
        score += 1;
      }
      if (isWideContent(child)) {
        score += 2;
      }
    }
    return score;
  }
}
