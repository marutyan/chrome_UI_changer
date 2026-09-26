namespace GeminiLayoutPlanTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { el, asElement, required, buildConversationDocument } = GeminiFakeDom;
  const Gemini = UiChanger.Gemini;

  // 計画の中の1要素の役割を、LAYOUT_ROLESの順の配列で返す。
  function planned(plan: UiChanger.Gemini.LayoutPlan, element: GeminiFakeDom.FakeElement): string[] {
    const roles = plan.roles.get(asElement(element));
    return roles === undefined ? [] : Gemini.serializeRoles(roles).split(" ");
  }

  test("tags model-response, user-query, the conversation container, and the composer", () => {
    // 移行元テストの構造（ターンをdiv.turnで包む形）を移植したもの。
    const main = el("main");
    const conversation = main.append(el("div", { class: "conversation-container" }));
    const userTurn = conversation.append(el("div", { class: "turn" }));
    const userMessage = userTurn.append(el("user-query"));
    userMessage.append(el("div", { class: "user-query-bubble-with-background" }));
    const modelTurn = conversation.append(el("div", { class: "turn" }));
    const modelMessage = modelTurn.append(el("model-response"));
    const content = modelMessage.append(el("message-content"));
    const paragraph = content.append(el("p"));
    const pre = content.append(el("pre"));
    const codeBlock = content.append(el("code-block"));
    const table = content.append(el("table"));
    const bottom = main.append(el("div", { class: "bottom-container" }));
    const inputArea = bottom.append(el("div", { class: "input-area-container" }));
    inputArea.append(el("form")).append(el("rich-textarea"));

    const plan = Gemini.buildLayoutPlan(asElement(main));
    assert.equal(plan.composer, inputArea);

    assert.deepEqual(planned(plan, conversation), ["conversation-path"]);
    assert.deepEqual(planned(plan, userTurn), ["turn", "user-turn"]);
    assert.deepEqual(planned(plan, userMessage), ["turn-frame", "user-message"]);
    assert.deepEqual(planned(plan, modelTurn), ["turn"]);
    assert.deepEqual(planned(plan, modelMessage), ["turn-frame", "assistant-message"]);
    assert.deepEqual(planned(plan, content), ["content-root"]);
    // 文章、コード、表は区別せず、すべて同じブロックの役割になる。
    for (const block of [paragraph, pre, codeBlock, table]) {
      assert.deepEqual(planned(plan, block), ["block"], block.localName);
    }
    assert.deepEqual(planned(plan, bottom), ["composer-frame"]);
    assert.deepEqual(planned(plan, inputArea), ["composer"]);
    assert.deepEqual(plan.contentRoots, [content]);
  });

  test("tags the Gemini markdown content root, its blocks, and the table scrollers inside a table wrapper", () => {
    // Geminiは1回の発言ごとにconversation-containerを作り、model-responseをその直下に置く。
    const main = el("main");
    const userConversation = main.append(el("div", { class: "conversation-container" }));
    userConversation.append(el("div", { class: "turn" })).append(el("user-query"));
    const modelConversation = main.append(el("div", { class: "conversation-container" }));
    const modelResponse = modelConversation.append(el("model-response"));
    const messageContent = modelResponse.append(el("message-content"));
    const markdown = messageContent.append(el("div", { class: "markdown markdown-main-panel" }));
    const firstParagraph = markdown.append(el("p"));
    const tableWrapper = markdown.append(el("div", { class: "horizontal-scroll-wrapper" }));
    const tableComponent = tableWrapper.append(el("div", { class: "table-block-component" }));
    const tableBlock = tableComponent
      .append(el("response-element"))
      .append(el("table-block"))
      .append(el("div", { class: "table-block new-table-style" }));
    // 実DOMでは.table-contentと.table-footerの左右のpaddingで表を中央に置いている。
    const tableContent = tableBlock.append(el("div", { class: "table-content" }));
    const table = tableContent.append(el("table"));
    const tableFooter = tableBlock.append(el("div", { class: "table-footer" }));
    const secondParagraph = markdown.append(el("p"));

    const plan = Gemini.buildLayoutPlan(asElement(main));
    assert.deepEqual(planned(plan, userConversation), ["conversation-path"]);
    assert.deepEqual(planned(plan, modelConversation), ["conversation-path"]);
    assert.deepEqual(planned(plan, markdown), ["content-root"]);
    assert.deepEqual(planned(plan, messageContent), []);
    assert.deepEqual(planned(plan, firstParagraph), ["block"]);
    assert.deepEqual(planned(plan, tableWrapper), ["block"]);
    assert.deepEqual(planned(plan, secondParagraph), ["block"]);
    assert.deepEqual(planned(plan, tableComponent), ["block-inner"]);
    assert.deepEqual(planned(plan, tableBlock), ["block-inner", "block-scroller"]);
    assert.deepEqual(planned(plan, tableContent), ["block-scroller"]);
    assert.deepEqual(planned(plan, tableFooter), ["block-scroller"]);
    assert.deepEqual(planned(plan, table), ["block-inner", "block-table"]);
    assert.deepEqual(plan.contentRoots, [markdown]);
  });

  test("regression: a message directly under the container tags nothing above the column", () => {
    // 移行元はメッセージ自身がターンのとき、幅の経路の目印をhtml要素まで付けていた。
    const page = buildConversationDocument();
    const plan = Gemini.buildLayoutPlan(asElement(page.chatWindow));
    assert.deepEqual(planned(plan, page.modelResponse), ["turn", "turn-frame", "assistant-message"]);
    assert.deepEqual(planned(plan, page.conversation), ["conversation-path"]);
    assert.deepEqual(planned(plan, page.scroller), ["conversation-path"]);
    for (const element of [page.chatWindow, page.main, page.document.body, page.document.documentElement]) {
      assert.deepEqual(planned(plan, element), [], element.localName);
    }
  });

  test("regression: the plan is stable after tagging a nested turn", () => {
    // 移行元は付けたclass名（gcuic-turn-frame）が[class*="turn"]に一致し、再計算のたびにターンが1段ずつ内側へずれていた。
    const message = el("model-response", {}, el("message-content", {}, el("p")));
    const inner = el("div", { class: "inner" }, message);
    const outer = el("div", { class: "outer" }, inner);
    const column = el("chat-window", {}, el("div", { class: "conversation-container" }, outer));
    const document = new GeminiFakeDom.FakeDocument();
    document.body.append(column);
    const tagger = new Gemini.DomTagger(document as unknown as ParentNode);

    const first = Gemini.buildLayoutPlan(asElement(column));
    tagger.apply(first.roles);
    const second = Gemini.buildLayoutPlan(asElement(column));

    assert.deepEqual(planned(second, outer), ["turn"]);
    assert.deepEqual(planned(second, inner), ["turn-frame"]);
    assert.deepEqual(planned(second, message), ["assistant-message"]);
    assert.deepEqual(
      [...second.roles.entries()].map(([element, roles]) => [element, Gemini.serializeRoles(roles)]),
      [...first.roles.entries()].map(([element, roles]) => [element, Gemini.serializeRoles(roles)]),
    );
  });

  test("the elements between the turn frame and the message widen to the frame", () => {
    const message = el("model-response");
    const middle = el("div", { class: "middle" }, message);
    const frame = el("div", { class: "frame" }, middle);
    const turn = el("div", { class: "turn" }, frame);
    const column = el("chat-window", {}, el("div", { class: "conversation-container" }, turn));
    const plan = Gemini.buildLayoutPlan(asElement(column));
    assert.deepEqual(planned(plan, turn), ["turn"]);
    assert.deepEqual(planned(plan, frame), ["turn-frame"]);
    assert.deepEqual(planned(plan, middle), ["width-path"]);
  });

  test("the user bubble and the elements above it are marked for right alignment", () => {
    const page = buildConversationDocument();
    const plan = Gemini.buildLayoutPlan(asElement(page.chatWindow));
    const bubbleParent = required(page.bubble.parentElement);
    const content = required(bubbleParent.parentElement);
    assert.deepEqual(planned(plan, page.userQuery), ["turn", "user-turn", "turn-frame", "user-message"]);
    assert.deepEqual(planned(plan, page.bubble), ["user-bubble"]);
    assert.deepEqual(planned(plan, bubbleParent), ["user-path"]);
    assert.deepEqual(planned(plan, content), ["user-path"]);
  });

  test("a user message without a known bubble keeps the migrated behavior", () => {
    const message = el("user-query", {}, el("div", {}, el("p")));
    const column = el("chat-window", {}, el("div", { class: "conversation-container" }, message));
    const plan = Gemini.buildLayoutPlan(asElement(column));
    assert.deepEqual(planned(plan, message), ["turn", "user-turn", "turn-frame", "user-message"]);
    assert.equal(plan.roles.size, 2);
  });

  test("images inside blocks are marked to fit the block, icon svgs are not", () => {
    const image = el("img");
    const figure = el("figure", {}, image);
    const favicon = el("img");
    const icon = el("svg");
    const citation = el("p", {}, el("span", {}, favicon), el("button", {}, icon));
    const markdown = el("div", { class: "markdown" }, figure, citation);
    const column = el("chat-window", {}, el("div", { class: "conversation-container" }, el("model-response", {}, markdown)));
    const plan = Gemini.buildLayoutPlan(asElement(column));
    assert.deepEqual(planned(plan, figure), ["block"]);
    assert.deepEqual(planned(plan, image), ["block-media"]);
    assert.deepEqual(planned(plan, citation), ["block"]);
    assert.deepEqual(planned(plan, favicon), ["block-media"]);
    assert.deepEqual(planned(plan, icon), []);
  });

  test("the response header and footer outside the markdown are aligned with it", () => {
    // Geminiは応答の見出し欄とボタン欄を708px幅で中央に置く。本文の親と同じ左端へ揃えるための役割。
    const page = buildConversationDocument();
    const plan = Gemini.buildLayoutPlan(asElement(page.chatWindow));
    const footer = required(page.modelResponse.querySelector(".response-container-footer"));
    assert.deepEqual(planned(plan, footer), ["response-chrome"]);
    // ボタンの並び（message-actions）もGeminiが708pxで中央に置くため、同じ役割にする。
    assert.deepEqual(planned(plan, required(footer.children[0])), ["response-chrome"]);
    assert.deepEqual(plan.contentRoots, [page.markdown]);
  });

  test("the composer, its frame, and its inner input area are marked", () => {
    // 実DOMでは入力欄（.input-area-container）がinput-containerの直下にあるため、枠との間の経路はない。
    const page = buildConversationDocument();
    const plan = Gemini.buildLayoutPlan(asElement(page.chatWindow));
    const fieldset = required(page.composer.children[0]);
    const inputAreaV2 = required(fieldset.children[0]);
    const inputArea = required(inputAreaV2.children[0]);
    const chatContainer = required(page.inputContainer.parentElement);
    assert.equal(plan.composer, page.composer);
    assert.deepEqual(planned(plan, page.inputContainer), ["composer-frame"]);
    assert.deepEqual(planned(plan, page.composer), ["composer"]);
    assert.deepEqual(planned(plan, fieldset), []);
    assert.deepEqual(planned(plan, inputAreaV2), ["composer-inner"]);
    assert.deepEqual(planned(plan, inputArea), ["composer-inner"]);
    assert.deepEqual(planned(plan, chatContainer), ["conversation-path"]);
  });

  test("the composer path covers the wrappers between a bottom container and the composer", () => {
    const composer = el("div", { class: "input-area-container" }, el("rich-textarea"));
    const inputContainer = el("input-container", {}, composer);
    const bottom = el("div", { class: "bottom-container" }, inputContainer);
    const column = el("chat-window", {}, el("div", { class: "conversation-container" }, el("model-response")), bottom);
    const plan = Gemini.buildLayoutPlan(asElement(column));
    assert.deepEqual(planned(plan, bottom), ["composer-frame"]);
    assert.deepEqual(planned(plan, inputContainer), ["composer-path"]);
    assert.deepEqual(planned(plan, composer), ["composer"]);
  });
}
