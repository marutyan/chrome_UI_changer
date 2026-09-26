namespace GeminiContentClassifierTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { el, asElement } = GeminiFakeDom;
  const { classifyContentBlock, findContentRoots } = UiChanger.Gemini;

  // 分類結果を読みやすくするhelper。
  function kindOf(element: GeminiFakeDom.FakeElement): string {
    return classifyContentBlock(asElement(element));
  }

  test("code, tables, figures, math, and wrappers around them are wide", () => {
    assert.equal(kindOf(el("pre")), "wide");
    assert.equal(kindOf(el("code-block")), "wide");
    assert.equal(kindOf(el("table")), "wide");
    assert.equal(kindOf(el("figure")), "wide");
    assert.equal(kindOf(el("div", { role: "table" })), "wide");
    assert.equal(kindOf(el("div", { class: "math-block" }, el("span", { class: "katex-display" }))), "wide");
    assert.equal(kindOf(el("div", { class: "custom-wrapper" }, el("div", {}, el("code-block")))), "wide");
    assert.equal(kindOf(el("div", { class: "response-formatted-code-block-x" })), "wide");
    assert.equal(
      kindOf(
        el(
          "div",
          { class: "horizontal-scroll-wrapper" },
          el("div", { class: "table-block-component" }, el("table-block", {}, el("table"))),
        ),
      ),
      "wide",
    );
  });

  test("real DOM: a list holding a code block is wide, a list with inline code and link chips is text", () => {
    // 2026年9月の実DOMでは、箇条書きの項目の中にresponse-element > code-blockが入り、段落内のリンクもresponse-elementで包まれる。
    const listWithCode = el(
      "ul",
      {},
      el("li", {}, el("p", {}, el("b"))),
      el("li", {}, el("p"), el("response-element", { class: "no-md" }, el("code-block", {}, el("div", { class: "code-block" }, el("pre"))))),
    );
    assert.equal(kindOf(listWithCode), "wide");
    const listWithInline = el(
      "ol",
      {},
      el("li", {}, el("p", {}, el("response-element", { class: "no-md" }, el("link-block", {}, el("a"))))),
      el("li", {}, el("p", {}, el("code"), el("source-footnote", {}, el("sup")))),
    );
    assert.equal(kindOf(listWithInline), "text");
  });

  test("images and tool cards are wide only at the top two levels", () => {
    assert.equal(kindOf(el("img")), "wide");
    assert.equal(kindOf(el("p", {}, el("img"))), "wide");
    assert.equal(kindOf(el("p", {}, el("span", {}, el("img")))), "text");
    assert.equal(kindOf(el("div", { "data-testid": "search-tool-result" })), "wide");
    assert.equal(kindOf(el("div", { "data-test-id": "TOOL-card" })), "wide");
    assert.equal(kindOf(el("div", {}, el("div", { "data-testid": "deep-Research-card" }))), "wide");
  });

  test("prose and unknown elements fall back to text", () => {
    for (const tag of ["p", "h2", "ul", "ol", "blockquote", "hr", "div", "response-element"]) {
      assert.equal(kindOf(el(tag)), "text", tag);
    }
    assert.equal(kindOf(el("div", { class: "unknown-card" }, el("button"))), "text");
  });

  test("the markdown panel is the content root, not message-content", () => {
    const markdown = el("div", { class: "markdown markdown-main-panel" }, el("p"));
    const message = el("model-response", {}, el("message-content", {}, markdown));
    assert.deepEqual(findContentRoots(asElement(message)), [markdown]);
  });

  test("every top-level markdown panel in one message is a content root", () => {
    // 思考過程の欄と回答の2つのMarkdownを持つ応答。入れ子のMarkdownは外側だけを返す。
    const thoughts = el("div", { class: "markdown" }, el("p"));
    const nested = el("div", { class: "markdown" }, el("p"));
    const answer = el("div", { class: "markdown markdown-main-panel" }, el("p"), el("blockquote", {}, nested));
    const message = el(
      "model-response",
      {},
      el("model-thoughts", {}, el("message-content", {}, thoughts)),
      el("message-content", {}, answer),
    );
    assert.deepEqual(findContentRoots(asElement(message)), [thoughts, answer]);
  });

  test("message-content is used when there is no markdown panel", () => {
    const content = el("message-content", {}, el("p"), el("pre"));
    const message = el("model-response", {}, el("div", {}, content));
    assert.deepEqual(findContentRoots(asElement(message)), [content]);
  });

  test("the best scoring element is used when no known content root exists", () => {
    const body = el("section", {}, el("p"), el("p"), el("table"));
    const message = el("model-response", {}, el("div", { class: "header" }, el("button")), body);
    assert.deepEqual(findContentRoots(asElement(message)), [body]);
  });
}
