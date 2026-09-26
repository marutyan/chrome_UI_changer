namespace ChatGptContentClassifierTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { h, asElement } = ChatGptTestDom;
  const { classifyContentBlock } = UiChanger.ChatGpt;

  // 要素を分類した結果を返す。
  function kind(element: ChatGptTestDom.FakeElement): UiChanger.ChatGpt.ContentBlockKind {
    return classifyContentBlock(asElement(element));
  }

  // 実画面と同じ入れ子のコードブロックを作る。本文の入れ物の直下には属性のないdivが来る。
  function codeBlock(): ChatGptTestDom.FakeElement {
    return h("div", {},
      h("div", { "data-markdown-copy": "", "data-theme": "dark", class: "relative w-full min-w-0 overflow-clip" },
        h("div", { "data-markdown-copy": "", class: "sticky" }),
        h("div", { dir: "ltr", class: "overflow-auto" }, h("code", { class: "whitespace-pre! block" })),
      ),
    );
  }

  test("paragraphs, headings, lists, quotes and rules are text blocks", () => {
    for (const tag of ["p", "h1", "h2", "h3", "ul", "ol", "blockquote", "hr", "details"]) {
      assert.equal(kind(h(tag)), "text", tag);
    }
  });

  test("inline code, inline math and icons inside a paragraph keep it a text block", () => {
    // インラインのコードは<code>ではなくdata-markdown-copyを持つspanで、data-themeを持たない。
    assert.equal(kind(h("p", { "data-markdown-han-text": "true" }, h("span", { "data-markdown-copy": "", class: "inline-markdown" }))), "text");
    assert.equal(kind(h("p", {}, h("span", { "data-math-display": "false", "data-math-source": "x" }, h("span", { class: "katex" })))), "text");
    assert.equal(kind(h("p", {}, h("span", {}, h("a", { "data-testid": "chatgpt-citation" }, h("img"))))), "text");
    assert.equal(kind(h("p", {}, h("button", { class: "citation" }, h("svg")))), "text");
  });

  test("code blocks, tables and display math of the current ChatGPT are wide blocks", () => {
    assert.equal(kind(codeBlock()), "wide");
    assert.equal(kind(codeBlock().children[0]!), "wide");
    assert.equal(
      kind(h("div", { "data-markdown-table": "true", "data-wide-block": "" }, h("div", {}, h("div", {}, h("table"))))),
      "wide",
    );
    assert.equal(kind(h("span", { "data-math-display": "true", class: "block" }, h("span", { class: "katex-display" }))), "wide");
    assert.equal(kind(h("div", { "data-wide-markdown-block": "" })), "wide");
  });

  test("plain code, tables, figures and media are wide blocks", () => {
    assert.equal(kind(h("pre")), "wide");
    assert.equal(kind(h("div", {}, h("pre"))), "wide");
    assert.equal(kind(h("div", {}, h("div", {}, h("table")))), "wide");
    assert.equal(kind(h("div", { role: "table" })), "wide");
    assert.equal(kind(h("figure")), "wide");
    assert.equal(kind(h("img")), "wide");
    assert.equal(kind(h("svg")), "wide");
    assert.equal(kind(h("canvas")), "wide");
    assert.equal(kind(h("video")), "wide");
    assert.equal(kind(h("p", {}, h("img"))), "wide");
    assert.equal(kind(h("span", { class: "katex-display" })), "wide");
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
    assert.equal(kind(h("ol", {}, h("li", {}, h("p"), codeBlock()))), "wide");
  });
}
