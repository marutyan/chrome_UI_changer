namespace GeminiConversationLocatorTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { el, asElement, FakeDocument, buildConversationDocument } = GeminiFakeDom;
  const Gemini = UiChanger.Gemini;

  // 偽物のdocumentを実装の引数の型へ変換する。
  function asRoot(document: GeminiFakeDom.FakeDocument): ParentNode {
    return document as unknown as ParentNode;
  }

  test("the conversation column is chat-window inside main, excluding the sidebar", () => {
    const page = buildConversationDocument();
    const found = Gemini.findConversationRegion(asRoot(page.document));
    assert.equal(found?.region, page.main);
    assert.equal(found?.column, page.chatWindow);
  });

  test("a new chat page with only the Gemini composer is a conversation page", () => {
    const document = new FakeDocument();
    const chatWindow = el("chat-window", {}, el("div", { class: "bottom-container" }, el("rich-textarea")));
    const main = document.body.append(el("main", {}, chatWindow));
    const found = Gemini.findConversationRegion(asRoot(document));
    assert.equal(found?.region, main);
    assert.equal(found?.column, chatWindow);
  });

  test("regression: a main element without conversation evidence is not applied", () => {
    // 移行元は証拠のない<main>をfallbackとして返し、設定画面などにもレイアウトを適用していた。
    const document = new FakeDocument();
    document.body.append(el("main", {}, el("h1"), el("p")));
    assert.equal(Gemini.findConversationRegion(asRoot(document)), null);
  });

  test("settings, Gem manager, and sign-in pages with generic forms are not conversation pages", () => {
    const pages = [
      el("main", {}, el("h1"), el("form", {}, el("input", { type: "checkbox" }), el("textarea"))),
      el("main", {}, el("div", { class: "gems-manager" }, el("form", {}, el("input"), el("textarea")))),
      el("main", {}, el("div", { contenteditable: "true", role: "textbox" })),
      el("div", {}, el("form", {}, el("input", { type: "email" }), el("button"))),
    ];
    for (const page of pages) {
      const document = new FakeDocument();
      document.body.append(page);
      assert.equal(Gemini.findConversationRegion(asRoot(document)), null, page.localName);
    }
  });

  test("without main, the parent of the conversation container becomes the region", () => {
    const document = new FakeDocument();
    const conversation = el("div", { class: "conversation-container" }, el("model-response"));
    const wrapper = document.body.append(el("div", { class: "app" }, conversation));
    const found = Gemini.findConversationRegion(asRoot(document));
    assert.equal(found?.region, wrapper);
    assert.equal(found?.column, wrapper);
  });

  test("the turn is the direct child of the conversation container or of the column", () => {
    const page = buildConversationDocument();
    assert.equal(Gemini.findTurnElement(asElement(page.chatWindow), asElement(page.modelResponse)), page.modelResponse);

    const message = el("model-response");
    const turn = el("div", { class: "wrapper" }, el("div", {}, message));
    const column = el("chat-window", {}, turn);
    assert.equal(Gemini.findTurnElement(asElement(column), asElement(message)), turn);
  });

  test("regression: ancestor collection stops at the turn instead of climbing to html", () => {
    // 移行元は止める要素が祖先にないとhtml要素まで目印を付け、OFF後も残していた。
    const message = el("model-response");
    const parent = el("div", {}, message);
    el("section", {}, parent);
    assert.deepEqual(Gemini.collectAncestorsUntil(asElement(parent), asElement(message)), []);
    assert.deepEqual(Gemini.collectAncestorsUntil(asElement(message), asElement(message)), []);

    const frame = el("div", {}, el("div", {}, el("div")));
    const inner = frame.children[0]?.children[0] ?? frame;
    assert.deepEqual(Gemini.collectAncestorsUntil(asElement(inner), asElement(frame)), [inner, frame.children[0]]);
  });

  test("regression: the composer is searched in priority order, not in document order", () => {
    // 応答の中のformが入力欄より前にあっても、.input-area-containerを入力欄にする。
    const inputArea = el("div", { class: "input-area-container" }, el("rich-textarea"));
    const column = el(
      "chat-window",
      {},
      el("div", { class: "conversation-container" }, el("model-response", {}, el("form", { class: "feedback" }))),
      el("form", { class: "unrelated" }),
      el("div", { class: "bottom-container" }, inputArea),
    );
    assert.equal(Gemini.findComposer(asElement(column)), inputArea);
  });

  test("forms inside messages are never the composer", () => {
    const column = el(
      "chat-window",
      {},
      el("div", { class: "conversation-container" }, el("model-response", {}, el("form"), el("textarea"))),
    );
    assert.equal(Gemini.findComposer(asElement(column)), null);
  });

  test("the composer falls back to the form or the parent around an input", () => {
    const form = el("form", {}, el("div", { contenteditable: "true", role: "textbox" }));
    const column = el("chat-window", {}, el("div", {}, form));
    assert.equal(Gemini.findComposer(asElement(column)), form);

    const inputWrapper = el("div", { class: "input-wrapper" }, el("textarea"));
    const columnWithoutForm = el("chat-window", {}, inputWrapper);
    assert.equal(Gemini.findComposer(asElement(columnWithoutForm)), inputWrapper);
  });

  test("the composer frame is input-container in the real DOM and the bottom container where one exists", () => {
    const page = buildConversationDocument();
    assert.equal(Gemini.findComposerFrame(asElement(page.chatWindow), asElement(page.composer)), page.inputContainer);

    // .bottom-containerがinput-containerを包む構造では、外側の.bottom-containerを枠にする。
    const composer = el("div", { class: "input-area-container" });
    const bottom = el("div", { class: "bottom-container" }, el("input-container", {}, composer));
    const column = el("chat-window", {}, el("div", { class: "conversation-container" }), bottom);
    assert.equal(Gemini.findComposerFrame(asElement(column), asElement(composer)), bottom);
  });

  test("regression: the frame stays at input-container while the chat history is not rendered yet", () => {
    // 実DOMのスナップショットでは、会話の履歴が描画される前の.chat-containerの子がinput-containerだけで、
    // 子が1つだけの包み要素を遡る処理が.chat-containerを枠にしていた。枠にすると後から描画される履歴ごと本文幅へ狭まる。
    const composer = el("div", { class: "input-area-container" });
    const inputContainer = el("input-container", {}, composer);
    const chatContainer = el("div", { class: "chat-container" }, inputContainer);
    const column = el("chat-window", {}, el("div", { class: "lm-glow" }), chatContainer);
    assert.equal(Gemini.findComposerFrame(asElement(column), asElement(composer)), inputContainer);
  });

  test("regression: without a known container the frame climbs only through single-child wrappers", () => {
    // 移行元はメッセージのない新規チャット画面で会話の列全体まで遡り、見出しごと本文幅へ狭めていた。
    const composer = el("div", { class: "input-area-container" });
    const wrapper = el("div", { class: "wrapper" }, el("div", { class: "input-shell" }, composer));
    const column = el("chat-window", {}, el("div", { class: "zero-state" }, el("h1")), wrapper);
    assert.equal(Gemini.findComposerFrame(asElement(column), asElement(composer)), wrapper);

    const direct = el("div", { class: "input-area-container" });
    const columnWithDirect = el("chat-window", {}, direct);
    assert.equal(Gemini.findComposerFrame(asElement(columnWithDirect), asElement(direct)), null);
  });

  test("nested message matches are not treated as separate messages", () => {
    const inner = el("div", { class: "model-response" });
    const outer = el("model-response", {}, inner);
    const column = el("chat-window", {}, el("div", { class: "conversation-container" }, outer));
    assert.deepEqual(Gemini.findMessages(asElement(column)), [outer]);
  });
}
