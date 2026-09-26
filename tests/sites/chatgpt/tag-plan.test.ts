namespace ChatGptTagPlanTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { h, asElement, serialize, createConversationDocument, createNewChatDocument, createTurn } = ChatGptTestDom;
  const { planLayoutTags } = UiChanger.ChatGpt;

  // 付与計画を「要素 → 付けるclass名の並び」の読みやすい形にする。
  function classesOf(plan: UiChanger.ChatGpt.TagPlan, element: ChatGptTestDom.FakeElement): string[] {
    return [...(plan.get(asElement(element)) ?? [])].sort();
  }

  // 実画面と同じ入れ子のコードブロックを作る。
  function codeBlock(): ChatGptTestDom.FakeElement {
    return h("div", {}, h("div", { "data-markdown-copy": "", "data-theme": "dark" }, h("div", { class: "overflow-auto" }, h("code"))));
  }

  test("plans the column, the composer frame and only the wide blocks of assistant answers", () => {
    const paragraph = h("p", {}, h("span", { "data-markdown-copy": "", class: "inline-markdown" }));
    const heading = h("h2");
    const code = codeBlock();
    const table = h("div", { "data-markdown-table": "true", "data-wide-block": "" }, h("div", {}, h("table")));
    const math = h("span", { "data-math-display": "true" }, h("span", { class: "katex-display" }));
    const assistant = createTurn("assistant", 2, paragraph, heading, code, table, math);
    const user = createTurn("user", 1, h("div", { dir: "auto" }));
    const parts = createConversationDocument(user.turn, assistant.turn);

    const plan = planLayoutTags(asElement(parts.main));

    assert.deepEqual(classesOf(plan, parts.column), ["uic-chatgpt-thread"]);
    assert.deepEqual(classesOf(plan, parts.composerFrame), ["uic-chatgpt-composer-frame"]);
    for (const wide of [code, table, math]) {
      assert.deepEqual(classesOf(plan, wide), ["uic-chatgpt-wide-block"]);
    }
    // 計画に入るのは会話列、外枠、横長ブロック3つだけ。段落、見出し、ターン、吹き出し、入力欄には印を付けない。
    assert.equal(plan.size, 5);
    for (const untouched of [paragraph, heading, assistant.turn, assistant.content, user.turn, user.content, parts.composer, parts.main]) {
      assert.deepEqual(classesOf(plan, untouched), []);
    }
  });

  test("planning reads the DOM without changing it", () => {
    const parts = createConversationDocument(createTurn("assistant", 1, h("p"), codeBlock()).turn);
    const before = serialize(parts.html);
    planLayoutTags(asElement(parts.main));
    assert.equal(serialize(parts.html), before);
  });

  test("assistant answers outside the conversation column are not classified", () => {
    // 会話列の外（mainの中の別パネルなど）にある本文の入れ物は、会話キャンバスへ広げない。
    const outsideCode = codeBlock();
    const parts = createConversationDocument(createTurn("assistant", 1, h("p")).turn);
    parts.main.append(h("aside", {}, h("div", { "data-markdown-text-style": "assistant-message" }, outsideCode)));

    const plan = planLayoutTags(asElement(parts.main));

    assert.deepEqual(classesOf(plan, outsideCode), []);
  });

  test("a conversation that is still loading plans the column and the composer frame", () => {
    const parts = createConversationDocument();
    const plan = planLayoutTags(asElement(parts.main));
    assert.deepEqual(classesOf(plan, parts.column), ["uic-chatgpt-thread"]);
    assert.deepEqual(classesOf(plan, parts.composerFrame), ["uic-chatgpt-composer-frame"]);
  });

  test("a composer without its footer frame is left untouched", () => {
    const composer = h("form", { "data-composer-placement": "thread", "data-chatgpt-composer": "" });
    const main = h("main", {}, composer);
    h("html", {}, h("body", {}, main));

    assert.equal(planLayoutTags(asElement(main)).size, 0);
  });

  test("the new chat home screen plans nothing", () => {
    assert.equal(planLayoutTags(asElement(createNewChatDocument().main)).size, 0);
  });
}
