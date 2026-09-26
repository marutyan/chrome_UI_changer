namespace ChatGptTagPlanTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { h, asElement, serialize, createConversationDocument, createNewChatDocument, createTurn } = ChatGptTestDom;
  const { planLayoutTags } = UiChanger.ChatGpt;

  // 付与計画を「要素 → 付けるclass名の並び」の読みやすい形にする。
  function classesOf(plan: UiChanger.ChatGpt.TagPlan, element: ChatGptTestDom.FakeElement): string[] {
    return [...(plan.get(asElement(element)) ?? [])].sort();
  }

  test("plans the conversation column, the composer frame and the table frames", () => {
    const paragraph = h("p");
    const code = h("div", {}, h("div", { "data-markdown-copy": "", "data-theme": "dark" }, h("code")));
    const table = h("div", { "data-markdown-table": "true", "data-wide-block": "" }, h("table"));
    const assistant = createTurn("assistant", 2, paragraph, code, table);
    const user = createTurn("user", 1, h("div", { dir: "auto" }));
    const parts = createConversationDocument(user.turn, assistant.turn);

    const plan = planLayoutTags(asElement(parts.main));

    assert.deepEqual(classesOf(plan, parts.column), ["uic-chatgpt-thread"]);
    assert.deepEqual(classesOf(plan, parts.composerFrame), ["uic-chatgpt-composer-frame"]);
    assert.deepEqual(classesOf(plan, table), ["uic-chatgpt-table-frame"]);
    // 表の外枠以外の本文のブロック、ターン、吹き出し、入力欄には印を付けない。
    assert.equal(plan.size, 3);
    for (const untouched of [paragraph, code, table.children[0]!, assistant.turn, assistant.content, user.turn, user.content, parts.composer, parts.main]) {
      assert.deepEqual(classesOf(plan, untouched), []);
    }
  });

  test("tables outside the conversation column are not planned", () => {
    // 会話列の外（mainの中の別パネルなど）の表は列の幅に合わせない。
    const outsideTable = h("div", { "data-markdown-table": "true" }, h("table"));
    const parts = createConversationDocument(createTurn("assistant", 1, h("p")).turn);
    parts.main.append(h("aside", {}, outsideTable));

    assert.deepEqual(classesOf(planLayoutTags(asElement(parts.main)), outsideTable), []);
  });

  test("planning reads the DOM without changing it", () => {
    const parts = createConversationDocument(createTurn("assistant", 1, h("p")).turn);
    const before = serialize(parts.html);
    planLayoutTags(asElement(parts.main));
    assert.equal(serialize(parts.html), before);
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
