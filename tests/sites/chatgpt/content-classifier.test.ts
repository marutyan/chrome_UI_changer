namespace ChatGptContentClassifierTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { h, asElement } = ChatGptTestDom;
  const { findContentRoot, classifyContentBlock } = UiChanger.ChatGpt;

  // 要素を分類した結果を返す。
  function kind(element: ChatGptTestDom.FakeElement): UiChanger.ChatGpt.ContentBlockKind {
    return classifyContentBlock(asElement(element));
  }

  test("findContentRoot prefers the markdown container", () => {
    const markdown = h("div", { class: "markdown prose w-full" }, h("p"));
    const message = h("div", { "data-message-author-role": "assistant" }, h("div", { class: "thinking" }, h("p")), h("div", {}, markdown));
    assert.equal(findContentRoot(asElement(message)), asElement(markdown));
  });

  test("findContentRoot accepts data-message-content", () => {
    const content = h("div", { "data-message-content": "" }, h("p"));
    const message = h("div", { "data-message-author-role": "assistant" }, content);
    assert.equal(findContentRoot(asElement(message)), asElement(content));
  });

  test("findContentRoot falls back to the div with the most semantic blocks", () => {
    const weak = h("div", {}, h("span"));
    const strong = h("div", {}, h("p"), h("h2"), h("div", {}, h("pre")));
    const message = h("div", { "data-message-author-role": "assistant" }, weak, h("div", {}, strong));
    assert.equal(findContentRoot(asElement(message)), asElement(strong));
  });

  test("findContentRoot falls back to the message itself when nothing looks like content", () => {
    const message = h("div", { "data-message-author-role": "assistant" }, h("span"));
    assert.equal(findContentRoot(asElement(message)), asElement(message));
  });

  test("paragraphs, headings, lists, quotes and rules are text blocks", () => {
    for (const tag of ["p", "h1", "h2", "h3", "ul", "ol", "blockquote", "hr", "details"]) {
      assert.equal(kind(h(tag)), "text", tag);
    }
  });

  test("inline icons inside a paragraph keep it a text block", () => {
    assert.equal(kind(h("p", {}, h("button", { class: "citation" }, h("svg")))), "text");
    assert.equal(kind(h("p", {}, h("span", {}, h("img")))), "text");
  });

  test("code, tables, figures, media and display math are wide blocks", () => {
    assert.equal(kind(h("pre")), "wide");
    assert.equal(kind(h("div", {}, h("pre"))), "wide");
    assert.equal(kind(h("div", { class: "_tableContainer_1rjym_1" }, h("div", { class: "_tableWrapper_1rjym_13" }, h("table")))), "wide");
    assert.equal(kind(h("div", { role: "table" })), "wide");
    assert.equal(kind(h("figure")), "wide");
    assert.equal(kind(h("img")), "wide");
    assert.equal(kind(h("svg")), "wide");
    assert.equal(kind(h("canvas")), "wide");
    assert.equal(kind(h("p", {}, h("img"))), "wide");
    assert.equal(kind(h("span", { class: "katex-display" })), "wide");
    assert.equal(kind(h("div", { class: "math math-display" }, h("span", { class: "katex-display" }))), "wide");
  });

  test("known research and tool cards are wide blocks regardless of letter case", () => {
    assert.equal(kind(h("div", { "data-testid": "Deep-Research-Result" })), "wide");
    assert.equal(kind(h("div", { "data-testid": "tool-output" })), "wide");
    assert.equal(kind(h("div", {}, h("div", { "data-testid": "research-card" }))), "wide");
  });

  test("unknown cards fall back to text blocks", () => {
    // 画像が2段以上深い未知のカードは、操作UIを誤って全幅にしないよう本文扱いにする（移行元と同じ）。
    assert.equal(kind(h("div", { class: "card" }, h("div", {}, h("img")))), "text");
    assert.equal(kind(h("div", { "data-testid": "suggestion-chip" }, h("button"))), "text");
  });

  test("a list that contains a code block is a wide block", () => {
    // 移行元と同じ判定。箇条書きの文章も会話キャンバス幅になる（docs/sites/chatgpt.mdの既知の制約）。
    assert.equal(kind(h("ol", {}, h("li", {}, h("p"), h("pre")))), "wide");
  });
}
