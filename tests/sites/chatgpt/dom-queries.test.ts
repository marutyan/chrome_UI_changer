namespace ChatGptDomQueriesTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { h, asDocument, asElement, createConversationDocument, createTurn, FakeDocument } = ChatGptTestDom;
  const { findConversationMain, findComposer, findComposerFrame, findDirectChildUnder, ancestorsBelow } = UiChanger.ChatGpt;

  // mainだけを差し替えた最小のdocumentを作る。会話画面でない画面の判定に使う。
  function documentWithBody(...children: ChatGptTestDom.FakeElement[]): ChatGptTestDom.FakeDocument {
    return new FakeDocument(h("html", {}, h("body", {}, ...children)));
  }

  test("findConversationMain finds the main that contains conversation messages", () => {
    const { document, main } = createConversationDocument(createTurn("user", 1).turn);
    assert.equal(findConversationMain(asDocument(document)), asElement(main));
  });

  test("findConversationMain accepts a new chat that only has the composer", () => {
    const { document, main } = createConversationDocument();
    assert.equal(findConversationMain(asDocument(document)), asElement(main));
  });

  test("findConversationMain falls back to a form that contains the prompt input", () => {
    const byId = h("main", {}, h("form", {}, h("div", { id: "prompt-textarea" })));
    assert.equal(findConversationMain(asDocument(documentWithBody(byId))), asElement(byId));
    const byEditable = h("main", {}, h("form", {}, h("div", {}, h("div", { contenteditable: "true" }))));
    assert.equal(findConversationMain(asDocument(documentWithBody(byEditable))), asElement(byEditable));
  });

  test("findConversationMain ignores GPTs, library, login and settings pages", () => {
    const gpts = h("main", {}, h("h1"), h("form", { role: "search" }, h("input", { type: "search" })), h("a", { "data-testid": "gpt-card" }));
    const library = h("main", {}, h("h1"), h("figure", {}, h("img")));
    const login = h("main", {}, h("form", { action: "/auth/login" }, h("input", { type: "email" }), h("button")));
    // 設定はmainの外にdialogとして開く。mainには何もない。
    const settings = [h("main"), h("div", { role: "dialog" }, h("form", {}, h("textarea")))];
    // contenteditableでもformの外にあるものはComposerとみなさない。
    const editableOutsideForm = h("main", {}, h("div", { contenteditable: "true" }));
    for (const page of [[gpts], [library], [login], settings, [editableOutsideForm]]) {
      assert.equal(findConversationMain(asDocument(documentWithBody(...page))), null);
    }
  });

  test("findConversationMain skips messages outside main and still finds the composer main", () => {
    const main = h("main", {}, h("form", { "data-type": "unified-composer" }));
    const dialog = h("div", { role: "dialog" }, h("div", { "data-message-author-role": "user" }));
    assert.equal(findConversationMain(asDocument(documentWithBody(dialog, main))), asElement(main));
  });

  test("findComposer prefers the unified composer form", () => {
    const unified = h("form", { "data-type": "unified-composer" });
    const other = h("form", {}, h("div", { id: "prompt-textarea" }));
    const main = h("main", {}, other, unified);
    assert.equal(findComposer(asElement(main)), asElement(unified));
    assert.equal(findComposer(asElement(h("main", {}, other))), asElement(other));
    assert.equal(findComposer(asElement(h("main"))), null);
  });

  test("findComposerFrame climbs to the composer container and stops before the conversation", () => {
    const { main, composer, bottomContainer } = createConversationDocument(createTurn("user", 1).turn);
    assert.equal(findComposerFrame(asElement(main), asElement(composer)), asElement(bottomContainer));
  });

  test("findComposerFrame climbs at most five levels on a new chat", () => {
    const { main, composer, bottomContainer } = createConversationDocument();
    // 発言がないため#thread-bottom-containerの親（composer-parent）まで上る。
    assert.equal(findComposerFrame(asElement(main), asElement(composer)), asElement(bottomContainer.parentElement!));
  });

  test("findComposerFrame never returns main or an element outside main", () => {
    const composer = h("form", { "data-type": "unified-composer" });
    const main = h("main", {}, composer);
    assert.equal(findComposerFrame(asElement(main), asElement(composer)), null);

    const outside = h("form", { "data-type": "unified-composer" });
    h("div", {}, outside);
    assert.equal(findComposerFrame(asElement(main), asElement(outside)), null);
  });

  test("findDirectChildUnder returns the child of the ancestor that holds the descendant", () => {
    const { turn, frame, message } = createTurn("assistant", 1);
    assert.equal(findDirectChildUnder(asElement(turn), asElement(message)), asElement(frame));
    assert.equal(findDirectChildUnder(asElement(turn), asElement(frame)), asElement(frame));
    assert.equal(findDirectChildUnder(asElement(turn), asElement(h("div"))), null);
  });

  test("ancestorsBelow lists the elements between a descendant and its boundary", () => {
    const { frame, messages, column, message } = createTurn("assistant", 1);
    assert.deepEqual(ancestorsBelow(asElement(message), asElement(frame)), [asElement(column), asElement(messages)]);
    assert.deepEqual(ancestorsBelow(asElement(column), asElement(messages)), []);
  });

  test("ancestorsBelow returns nothing when the boundary is not an ancestor", () => {
    // 移行元は発言がturnの直下にあるとき、turnFrame（発言自身）を越えてhtmlまで印を付けていた。
    const message = h("div", { "data-message-author-role": "assistant" });
    const turn = h("article", {}, message);
    h("html", {}, h("body", {}, h("main", {}, turn)));
    assert.deepEqual(ancestorsBelow(asElement(message), asElement(message)), []);
  });
}
