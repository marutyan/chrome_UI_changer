namespace ChatGptClassTaggerTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { h, asElement, serialize } = ChatGptTestDom;
  const { ClassTagger } = UiChanger.ChatGpt;

  // テスト用の付与計画を作る。
  function plan(
    ...entries: Array<[ChatGptTestDom.FakeElement, UiChanger.ChatGpt.LayoutClassName[]]>
  ): UiChanger.ChatGpt.TagPlan {
    return new Map(entries.map(([element, classes]) => [asElement(element), new Set(classes)]));
  }

  test("apply adds planned classes and keeps the page's own classes", () => {
    const element = h("div", { class: "mx-auto flex" });
    const tagger = new ClassTagger();

    tagger.apply(plan([element, ["uic-chatgpt-turn", "uic-chatgpt-turn-frame"]]));

    assert.equal(element.getAttribute("class"), "mx-auto flex uic-chatgpt-turn uic-chatgpt-turn-frame");
    assert.equal(tagger.taggedElementCount(), 1);
  });

  test("applying the same plan again does not write the class attribute", () => {
    const element = h("p");
    let writes = 0;
    const setAttribute = element.setAttribute.bind(element);
    element.setAttribute = (name: string, value: string) => {
      writes++;
      setAttribute(name, value);
    };
    const tagger = new ClassTagger();
    tagger.apply(plan([element, ["uic-chatgpt-text-block"]]));
    const once = serialize(element);
    const writesAfterFirstApply = writes;

    tagger.apply(plan([element, ["uic-chatgpt-text-block"]]));

    assert.equal(serialize(element), once);
    assert.equal(writes, writesAfterFirstApply);
  });

  test("apply removes classes that are no longer planned", () => {
    // 新規チャットでは外枠がcomposer-parentになり、最初の送信後に#thread-bottom-containerへ移る。
    // 移行元は付け足すだけだったため、会話全体を含むcomposer-parentにcomposer-frameが残り、会話全体が本文幅へ縮んでいた。
    const composerParent = h("div", { role: "presentation", class: "composer-parent" });
    const bottomContainer = h("div", { id: "thread-bottom-container" });
    const tagger = new ClassTagger();
    tagger.apply(plan([composerParent, ["uic-chatgpt-composer-frame"]], [bottomContainer, ["uic-chatgpt-composer-path"]]));

    tagger.apply(plan([bottomContainer, ["uic-chatgpt-composer-frame"]]));

    assert.equal(composerParent.getAttribute("class"), "composer-parent");
    assert.equal(bottomContainer.getAttribute("class"), "uic-chatgpt-composer-frame");
    assert.equal(tagger.taggedElementCount(), 1);
  });

  test("clear restores the exact original class attributes", () => {
    const withoutClass = h("p");
    const irregular = h("div", { class: "mx-auto flex  max-w-(--thread-content-max-width) " });
    const empty = h("div", { class: "" });
    const root = h("div", {}, withoutClass, irregular, empty);
    const before = serialize(root);
    const tagger = new ClassTagger();
    tagger.apply(
      plan(
        [withoutClass, ["uic-chatgpt-text-block"]],
        [irregular, ["uic-chatgpt-width-path"]],
        [empty, ["uic-chatgpt-wide-block"]],
      ),
    );
    assert.notEqual(serialize(root), before);

    tagger.clear();

    // 移行元はclassList.removeだけだったため、class=""や空白を詰めたclass属性が残っていた。
    assert.equal(serialize(root), before);
    assert.equal(withoutClass.hasAttribute("class"), false);
    assert.equal(tagger.taggedElementCount(), 0);
  });

  test("clear keeps class changes the page made while the layout was active", () => {
    const element = h("div", { class: "markdown result-streaming" });
    const tagger = new ClassTagger();
    tagger.apply(plan([element, ["uic-chatgpt-content-root"]]));
    // ページが回答の完了時にclassを書き換えた状態を再現する。
    element.setAttribute("class", "markdown uic-chatgpt-content-root");

    tagger.clear();

    assert.equal(element.getAttribute("class"), "markdown");
  });

  test("apply puts back classes that the page overwrote", () => {
    const element = h("div", { class: "markdown" });
    const tagger = new ClassTagger();
    tagger.apply(plan([element, ["uic-chatgpt-content-root"]]));
    element.setAttribute("class", "markdown prose");

    tagger.apply(plan([element, ["uic-chatgpt-content-root"]]));

    assert.equal(element.getAttribute("class"), "markdown prose uic-chatgpt-content-root");
  });

  test("clear also cleans elements that were removed from the document", () => {
    const detached = h("p");
    h("div", {}, detached);
    const tagger = new ClassTagger();
    tagger.apply(plan([detached, ["uic-chatgpt-text-block"]]));
    detached.remove();

    tagger.clear();

    assert.equal(detached.hasAttribute("class"), false);
  });
}
