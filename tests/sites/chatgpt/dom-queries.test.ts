namespace ChatGptDomQueriesTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { h, asDocument, asElement, createConversationDocument, createNewChatDocument, createTurn, FakeDocument } = ChatGptTestDom;
  const { findConversationMain, findThreadColumns, findTableFrames, findComposerFrame } = UiChanger.ChatGpt;

  // mainだけを差し替えた最小のdocumentを作る。会話画面でない画面の判定に使う。
  function documentWithBody(...children: ChatGptTestDom.FakeElement[]): ChatGptTestDom.FakeDocument {
    return new FakeDocument(h("html", {}, h("body", {}, ...children)));
  }

  // 会話画面の入力欄のformを作る。
  function threadComposer(): ChatGptTestDom.FakeElement {
    return h("form", { "data-composer-placement": "thread", "data-chatgpt-composer": "" });
  }

  test("findConversationMain finds the main that contains conversation turns", () => {
    const { document, main } = createConversationDocument(createTurn("user", 1).turn);
    assert.equal(findConversationMain(asDocument(document)), asElement(main));
  });

  test("findConversationMain accepts a conversation whose turns are not rendered yet", () => {
    // 会話を開いた直後はターンより先に入力欄が描かれる。
    const { document, main } = createConversationDocument();
    assert.equal(findConversationMain(asDocument(document)), asElement(main));
  });

  test("findConversationMain ignores the new chat home screen", () => {
    const { document } = createNewChatDocument();
    assert.equal(findConversationMain(asDocument(document)), null);
  });

  test("findConversationMain ignores GPTs, library, login and settings pages", () => {
    const gpts = h("main", {}, h("h1"), h("form", { role: "search" }, h("input", { type: "search" })), h("a", { "data-testid": "gpt-card" }));
    const library = h("main", {}, h("h1"), h("figure", {}, h("img")));
    const login = h("main", {}, h("form", { action: "/auth/login" }, h("input", { type: "email" }), h("button")));
    // 設定はmainの外にdialogとして開く。mainには何もない。
    const settings = [h("main"), h("div", { role: "dialog" }, h("form", {}, h("textarea")))];
    // 入力欄の属性を持たない編集領域は会話画面の入力欄とみなさない。
    const editable = h("main", {}, h("form", {}, h("div", { contenteditable: "true" })));
    for (const page of [[gpts], [library], [login], settings, [editable]]) {
      assert.equal(findConversationMain(asDocument(documentWithBody(...page))), null);
    }
  });

  test("findConversationMain skips turns outside main and still finds the composer main", () => {
    const main = h("main", {}, threadComposer());
    const dialog = h("div", { role: "dialog" }, h("div", { "data-turn-key": "outside" }));
    assert.equal(findConversationMain(asDocument(documentWithBody(dialog, main))), asElement(main));
  });

  test("findThreadColumns returns the conversation columns inside main", () => {
    const { main, column } = createConversationDocument(createTurn("assistant", 1).turn);
    assert.deepEqual(findThreadColumns(asElement(main)), [asElement(column)]);
    assert.deepEqual(findThreadColumns(asElement(h("main", {}, threadComposer()))), []);
  });

  test("findTableFrames returns the table frames inside the column", () => {
    const short = h("div", { "data-markdown-table": "true", "data-wide-block": "" }, h("table"));
    const long = h("div", { "data-markdown-table": "true" }, h("div", {}, h("table")));
    const { column } = createConversationDocument(createTurn("assistant", 1, h("p"), short, long).turn);
    assert.deepEqual(findTableFrames(asElement(column)), [asElement(short), asElement(long)]);
    assert.deepEqual(findTableFrames(asElement(h("div", {}, h("table")))), []);
  });

  test("findComposerFrame returns the footer that holds the conversation composer", () => {
    const { main, composerFrame } = createConversationDocument(createTurn("user", 1).turn);
    assert.equal(findComposerFrame(asElement(main)), asElement(composerFrame));
  });

  test("findComposerFrame ignores the home composer and composers without the footer", () => {
    assert.equal(findComposerFrame(asElement(createNewChatDocument().main)), null);
    assert.equal(findComposerFrame(asElement(h("main", {}, h("div", {}, threadComposer())))), null);
  });

  test("findComposerFrame never returns main or an element outside main", () => {
    const frameAsMain = h("main", { "data-pip-obstacle": "thread-footer" }, threadComposer());
    assert.equal(findComposerFrame(asElement(frameAsMain)), null);

    const main = h("main", {}, threadComposer());
    h("div", { "data-pip-obstacle": "thread-footer" }, main);
    assert.equal(findComposerFrame(asElement(main)), null);
  });
}
