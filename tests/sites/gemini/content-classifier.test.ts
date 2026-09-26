namespace GeminiContentClassifierTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { el, asElement } = GeminiFakeDom;
  const { findContentRoots } = UiChanger.Gemini;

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
