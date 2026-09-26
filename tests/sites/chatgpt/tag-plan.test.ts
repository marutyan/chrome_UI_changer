namespace ChatGptTagPlanTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { h, asElement, serialize, createConversationDocument, createTurn } = ChatGptTestDom;
  const { planLayoutTags } = UiChanger.ChatGpt;

  // 付与計画を「要素 → 付けるclass名の並び」の読みやすい形にする。
  function classesOf(plan: UiChanger.ChatGpt.TagPlan, element: ChatGptTestDom.FakeElement): string[] {
    return [...(plan.get(asElement(element)) ?? [])].sort();
  }

  test("plans turn, content and composer classes without touching the user bubble", () => {
    const markdown = h("div", { class: "markdown prose" });
    const paragraph = h("p", {}, h("button", { class: "citation" }, h("svg")));
    const codeWrapper = h("div", {}, h("pre"));
    markdown.append(paragraph, codeWrapper);
    const assistant = createTurn("assistant", 2, markdown);
    const bubble = h("div", { class: "user-message-bubble-color max-w-[var(--user-chat-width,70%)]" });
    const user = createTurn("user", 1, bubble);
    const parts = createConversationDocument(user.turn, assistant.turn);

    const plan = planLayoutTags(asElement(parts.main));

    assert.deepEqual(classesOf(plan, assistant.turn), ["uic-chatgpt-turn"]);
    assert.deepEqual(classesOf(plan, assistant.frame), ["uic-chatgpt-turn-frame"]);
    assert.deepEqual(classesOf(plan, assistant.messages), ["uic-chatgpt-width-path"]);
    assert.deepEqual(classesOf(plan, assistant.column), ["uic-chatgpt-width-path"]);
    assert.deepEqual(classesOf(plan, assistant.message), ["uic-chatgpt-assistant-message"]);
    assert.deepEqual(classesOf(plan, markdown), ["uic-chatgpt-content-root"]);
    assert.deepEqual(classesOf(plan, paragraph), ["uic-chatgpt-text-block"]);
    assert.deepEqual(classesOf(plan, codeWrapper), ["uic-chatgpt-wide-block"]);

    assert.deepEqual(classesOf(plan, user.turn), ["uic-chatgpt-turn"]);
    assert.deepEqual(classesOf(plan, user.frame), ["uic-chatgpt-turn-frame"]);
    assert.deepEqual(classesOf(plan, user.messages), ["uic-chatgpt-width-path"]);
    assert.deepEqual(classesOf(plan, user.message), []);
    assert.deepEqual(classesOf(plan, bubble), []);

    const composerPath = [...parts.bottomContainer.querySelectorAll("div")];
    assert.deepEqual(classesOf(plan, parts.composer), ["uic-chatgpt-composer"]);
    assert.deepEqual(classesOf(plan, parts.bottomContainer), ["uic-chatgpt-composer-frame"]);
    // #thread-bottom、余白のdiv、幅の上限のdiv、formの親の4つ。composer内のdivは含まない。
    for (const element of composerPath.slice(0, 4)) {
      assert.deepEqual(classesOf(plan, element), ["uic-chatgpt-composer-path"]);
    }
    for (const element of parts.composer.querySelectorAll("div")) {
      assert.deepEqual(classesOf(plan, element), []);
    }
    assert.deepEqual(classesOf(plan, parts.main), []);
  });

  test("planning reads the DOM without changing it", () => {
    const parts = createConversationDocument(createTurn("assistant", 1, h("div", { class: "markdown" }, h("p"))).turn);
    const before = serialize(parts.html);
    planLayoutTags(asElement(parts.main));
    assert.equal(serialize(parts.html), before);
  });

  test("a message placed directly under its turn does not tag main, body or html", () => {
    // 移行元はこの形でturnからhtmlまでの全祖先にwidth-pathを付け、main以上の幅を100%に固定していた。
    const message = h("div", { "data-message-author-role": "assistant" }, h("div", { class: "markdown" }, h("p")));
    const turn = h("article", { "data-testid": "conversation-turn-1" }, message);
    const main = h("main", {}, turn);
    const body = h("body", {}, main);
    const html = h("html", {}, body);

    const plan = planLayoutTags(asElement(main));

    assert.deepEqual(classesOf(plan, turn), ["uic-chatgpt-turn"]);
    assert.deepEqual(classesOf(plan, message), ["uic-chatgpt-assistant-message", "uic-chatgpt-turn-frame"]);
    for (const element of [main, body, html]) {
      assert.deepEqual(classesOf(plan, element), []);
    }
  });

  test("a composer placed directly under main is left untouched", () => {
    // 移行元はmain自身をcomposer-frameにし、mainの幅が本文幅へ縮んでいた。
    const composer = h("form", { "data-type": "unified-composer" });
    const main = h("main", {}, composer);
    h("html", {}, h("body", {}, main));

    const plan = planLayoutTags(asElement(main));

    assert.equal(plan.size, 0);
  });

  test("messages whose closest turn is outside main are skipped", () => {
    const message = h("div", { "data-message-author-role": "assistant" }, h("div", { class: "markdown" }, h("p")));
    const main = h("main", {}, h("div", {}, message));
    const outerArticle = h("article", {}, main);
    h("html", {}, h("body", {}, outerArticle));

    const plan = planLayoutTags(asElement(main));

    assert.equal(plan.size, 0);
  });

  test("a new chat plans only the composer", () => {
    const parts = createConversationDocument();
    const plan = planLayoutTags(asElement(parts.main));
    assert.deepEqual(classesOf(plan, parts.composer), ["uic-chatgpt-composer"]);
    assert.deepEqual(classesOf(plan, parts.bottomContainer.parentElement!), ["uic-chatgpt-composer-frame"]);
    assert.deepEqual(classesOf(plan, parts.bottomContainer), ["uic-chatgpt-composer-path"]);
  });
}
